'use strict'
const fs=require('node:fs/promises')
const {join}=require('node:path')
const {randomUUID}=require('node:crypto')
const {validVersion,compare}=require('./catalog.cjs')

function valid(note){
  return !!note && note.schema===3 && typeof note.id==='string' && /^[0-9a-f]{32}$/.test(note.id) &&
    validVersion(note.before)&&validVersion(note.after)&&compare(note.before,note.after)<0 &&
    typeof note.priorHash==='string' && /^[a-f0-9]{64}$/.test(note.priorHash)
}
async function read(file){
  const stat=await fs.lstat(file).catch(()=>null)
  if(!stat?.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size>4096)return
  try{
    const value=JSON.parse(await fs.readFile(file,'utf8'))
    if(valid(value))return value
  }catch{}
}
async function replace(file,note){
  if(!valid(note))throw Error('integrity')
  const tmp=file+'.'+randomUUID()
  const handle=await fs.open(tmp,'wx',0o600)
  try{await handle.writeFile(JSON.stringify(note));await handle.sync()}
  finally{await handle.close()}
  await fs.rename(tmp,file)
}

// Never overwrite a known recovery path on the basis of download, user
// consent, helper startup or a canceled installer. Promotion happens only
// in a running, verified copy of the new version.
function journal(home,inspect){
  const prior=join(home,'last-update.json')
  const pending=join(home,'pending-update.json')
  let serial=Promise.resolve()
  function order(fn){
    const next=serial.then(fn)
    serial=next.catch(()=>{})
    return next
  }
  function stage(note){return order(()=>replace(pending,note))}
  function current(version){
    return order(async()=>{
      const next=await read(pending)
      const last=await read(prior)
      let report
      if(next){
        report=await inspect(next,version).catch(()=>null)
        if(report?.outcome==='installed' && report.canRestore && next.after===version){
          await replace(prior,next)
          await fs.unlink(pending).catch(()=>{})
          return report
        }
      }
      const restored=last?await inspect(last,version).catch(()=>null):null
      if(!next)return restored
      if(restored?.canRestore){
        return {...restored,outcome:report?.outcome==='recovered'?'recovered':'unconfirmed'}
      }
      return report || {outcome:'unconfirmed',canRestore:false}
    })
  }
  return {stage,current}
}
module.exports={journal,valid}
