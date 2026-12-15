'use strict'

const fs=require('node:fs/promises')
const path=require('node:path')
const {randomUUID}=require('node:crypto')
const {sameFile}=require('./transfer-checkpoints.cjs')

const maximum=1024
const batch=12
const fail=error=>({error})

// Build the source snapshot before creating a single destination. No
// relative path sent over the wire is ever resolved as an OS path.
// Destination children refer to the parent's opaque grant-local token.
function tree({root,lookup,publish,checked,valid,portable}){
  let plan
  function item(file,info) {
    return {id:randomUUID(),file,info,directory:info.isDirectory(),modified:Number(info.mtimeMs),
      relative:path.relative(root,file).split(path.sep).join('/')}
  }
  function wire(entry){
    return {id:entry.id,directory:entry.directory,relative:entry.relative,modified:entry.modified,
      size:entry.directory?0:Number(entry.info.size)}
  }
  async function snapshot(id,current) {
    const selected=lookup(id)
    if(!selected?.directory)return fail('expired')
    if(!portable(path.basename(selected.file)))return fail('name')
    const dirs=[selected],records=[{...wire(selected),parent:null}]
    let skipped=0,seen=0
    const until=performance.now()+16000
    for(const parent of dirs){
      if(!current())return fail('expired')
      if(!sameFile(parent.info,await checked(parent.file)))return fail('changed')
      const entries=await fs.opendir(parent.file)
      for await(const child of entries){
        if(!current())return fail('expired')
        if(++seen>20000 || performance.now()>=until)return fail('limit')
        if(child.name.startsWith('.lumadesk-transfer-'))continue
        if(!portable(child.name) || child.isSymbolicLink() || !child.isFile() && !child.isDirectory()){
          skipped++
          continue
        }
        const file=path.join(parent.file,child.name)
        const info=await checked(file).catch(()=>null)
        if(!info || !info.isFile() && !info.isDirectory() || info.isFile() && info.nlink!==1n){
          skipped++
          continue
        }
        const entry=item(file,info)
        if(records.length>=maximum || Buffer.byteLength(entry.relative)>1500 ||
            entry.relative.split('/').length>32)return fail('limit')
        if(entry.directory)dirs.push(entry)
        records.push({...wire(publish(entry)),parent:parent.id})
      }
      if(!sameFile(parent.info,await checked(parent.file)))return fail('changed')
    }
    if(!current() || !await valid())return fail('expired')
    plan={id:randomUUID(),records,skipped}
    return page(plan.id,0)
  }
  function page(id,offset) {
    if(!plan||id!==plan.id)return fail('expired')
    if(!Number.isInteger(offset)||offset<0||offset>=plan.records.length||offset%batch)return fail('query')
    return {plan:plan.id,offset,rows:plan.records.slice(offset,offset+batch),total:plan.records.length,skipped:plan.skipped}
  }
  async function makeFolder({directory,name},current){
    if(!portable(name))return fail('name')
    const select=directory==null?null:lookup(directory)
    if(directory!=null && !select?.directory)return fail('expired')
    const dir=select?.file||root
    const before=await checked(dir)
    if(!before?.isDirectory() || select&&!sameFile(select.info,before))return fail('changed')
    const file=path.join(dir,name)
    const rel=path.relative(root,file)
    if(Buffer.byteLength(rel)>1500||rel.split(path.sep).length>32)return fail('limit')
    if(!await valid() || !sameFile(before,await checked(dir)) || !current())return fail('expired')
    let existing=false
    try{await fs.mkdir(file,{mode:0o700})}
    catch(e){if(e.code!=='EEXIST')throw e;existing=true}
    const info=await checked(file)
    if(!info?.isDirectory())return fail('exists')
    if(!sameFile(before,await checked(dir))||!await valid()||!current())return fail('changed')
    return {folder:publish(item(file,info)).id,existing}
  }
  async function dropped(files,current) {
    if(!Array.isArray(files)||!files.length||files.length>100)return fail('query')
    const rows=[]
    for(const file of files){
      if(!current() || typeof file!=='string' || !path.isAbsolute(file) ||
         file!==path.normalize(file) || file===root)return fail('denied')
      const relative=path.relative(root,file)
      if(!relative || relative.split(path.sep).some(s=>!portable(s)) ||
         relative.split(path.sep).length>32 || Buffer.byteLength(relative)>1500)return fail('denied')
      const info=await checked(file)
      if(!info || !info.isDirectory() && !(info.isFile() && info.nlink===1n))return fail('denied')
      rows.push(item(file,info))
    }
    if(!await valid()||!current())return fail('expired')
    return {rows:rows.map(entry=>wire(publish(entry)))}
  }
  return {snapshot,page,makeFolder,dropped,clear(){plan=null}}
}
module.exports={tree,maximum}
