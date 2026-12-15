'use strict'

const raw=process.versions.electron?require('original-fs'):require('node:fs')
const fs=raw.promises
const {join,dirname,basename,relative,resolve,isAbsolute,sep}=require('node:path')
const {homedir}=require('node:os')
const {randomUUID,randomBytes,createHash}=require('node:crypto')
const {execFile,spawn}=require('node:child_process')
const {promisify}=require('node:util')
const run=promisify(execFile)
const {validVersion,verify}=require('./catalog.cjs')
const {binary}=require('../../native/location.cjs')
const mac=process.platform==='darwin'
const folder=id=>'.lumadesk-update-'+id
const flag=(ok,code='changed')=>{if(!ok)throw Error(code)}
const regular=async p=>{
  const info=await fs.lstat(p)
  return info.isFile() && !info.isSymbolicLink() && info.nlink===1
}
const plain=async p=>{
  const info=await fs.lstat(p)
  return info.isDirectory() && !info.isSymbolicLink() && !relative(p,await fs.realpath(p))
}
const idValid=id=>typeof id==='string'&&/^[0-9a-f]{32}$/.test(id)
const digestValid=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x)
const sha=async file=>{
  const digest=createHash('sha256')
  for await(const data of raw.createReadStream(file))digest.update(data)
  return digest.digest('hex')
}
const inside=(a,b)=>{
  const diff=relative(a,b)
  return diff!=='..'&&!diff.startsWith('..'+sep)&&!isAbsolute(diff)
}

// The receipt covers the physical distribution including unpacked native
// helpers. Do not traverse symlinked subtrees, even inside an app bundle.
async function fingerprint(root,signal){
  flag(await plain(root))
  const digest=createHash('sha256')
  async function scan(dir){
    const names=await fs.readdir(dir)
    for(const name of names.sort()){
      signal?.throwIfAborted()
      const file=join(dir,name),info=await fs.lstat(file)
      const key=relative(root,file).split(sep).join('/')
      let data
      if(info.isSymbolicLink()){
        flag(mac && inside(root,await fs.realpath(file)))
        const to=await fs.readlink(file)
        flag(!isAbsolute(to)&&inside(root,resolve(dir,to)))
        data=['link',to]
      }else if(info.isDirectory()){
        await scan(file)
        data=['dir']
      }else{
        flag(info.isFile())
        data=['file',info.size,await sha(file)]
      }
      digest.update(JSON.stringify([key,...data])+'\n')
    }
  }
  await scan(root)
  return digest.digest('hex')
}
function validArchiveEntries(names){
  const prefix='LumaDesk-darwin-arm64/'
  return names.length>0&&names.length<5000&&names.every(name=>name.startsWith(prefix) &&
    !/[\x00-\x1f\\:]|\/\//.test(name) && name.split('/').every(v=>v!=='.'&&v!=='..'))
}
async function macCheck(bundle,version){
  flag(await plain(bundle) && await regular(join(bundle,'Contents','MacOS','LumaDesk')),'signature')
  const value=async key=>(await run('/usr/bin/plutil',['-extract',key,'raw',join(bundle,'Contents','Info.plist')])).stdout.trim()
  flag(await value('CFBundleIdentifier')==='io.github.slldyd2077.lumadesk'&&
    await value('CFBundleShortVersionString')===version,'signature')
  await run('/usr/bin/codesign',['--verify','--deep','--strict',bundle],{timeout:60000})
  const {stderr}=await run('/usr/bin/codesign',['-dv','--verbose=4',bundle])
  const code=stderr.match(/^CDHash=([0-9a-f]{40,64})$/m)?.[1]
  flag(/^Signature=adhoc$/m.test(stderr)&&code,'signature')
  return code
}
async function inspectMac(file,asset){
  const parent=dirname(file)
  const {stdout}=await run('/usr/bin/unzip',['-Z1',file],{maxBuffer:2*1024*1024,timeout:30000})
  flag(validArchiveEntries(stdout.replace(/\n$/,'').split('\n')),'integrity')
  const dest=join(parent,'review')
  await fs.mkdir(dest,{mode:0o700})
  // Node's HTTP client is not a browser download manager. Apply a quarantine
  // mark to the staged package and app. Never remove or suppress Gatekeeper.
  const mark='0081;'+Math.floor(Date.now()/1000).toString(16)+';LumaDesk;'+randomUUID().toUpperCase()
  await run('/usr/bin/xattr',['-w','com.apple.quarantine',mark,file])
  await run('/usr/bin/ditto',['-x','-k',file,dest],{timeout:120000})
  const bundle=join(dest,'LumaDesk-darwin-arm64','LumaDesk.app')
  flag(await plain(bundle),'integrity')
  await run('/usr/bin/xattr',['-w','com.apple.quarantine',mark,bundle])
  return macCheck(bundle,asset.version)
}
async function inspectWindows(file){
  flag(basename(file)==='LumaDesk-Setup-x64.exe' && await regular(file))
  // Preserve Windows attachment handling and the normal installer UI.
  await fs.writeFile(file+':Zone.Identifier','[ZoneTransfer]\r\nZoneId=3\r\n')
  const ps=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  const script="$ErrorActionPreference='Stop'; (Get-AuthenticodeSignature -LiteralPath '.\\LumaDesk-Setup-x64.exe').Status.ToString()"
  const {stdout}=await run(ps,['-NoProfile','-NonInteractive','-Command',script],{
    cwd:dirname(file),windowsHide:true,timeout:30000})
  flag(stdout.trim()==='NotSigned','signature')
  return 'unsigned'
}
function outcome(note,version,last){
  if(!note || !idValid(note.id) || !validVersion(note.before) || !validVersion(note.after) ||
     !digestValid(note.priorHash) || note.schema!==3)return null
  const verified=version===note.after && last==='installed'
  const prior=version===note.before
  const restored=prior && last==='restored'
  const failed=prior && last==='recovered'
  return {id:note.id,previous:note.before,priorHash:note.priorHash,
    outcome:verified?'installed':restored?'restored':failed?'recovered':'unconfirmed',
    canRestore:verified && note.before!==note.after}
}
function installer({app,enabled,confirm,changed,idle,foreground,reveal}){
  const version=app.getVersion()
  const platform=mac&&process.arch==='arm64'?'macos_arm64':
    process.platform==='win32'&&process.arch==='x64'?'windows_x64':'unsupported'
  const parent=mac?join(homedir(),'Applications'):join(process.env.LOCALAPPDATA||'','Programs')
  const target=join(parent,mac?'LumaDesk.app':'LumaDesk')
  const expected=mac?join(target,'Contents','MacOS','LumaDesk'):join(target,'LumaDesk.exe')
  const installed=!!(enabled && app.isPackaged && platform!=='unsupported' &&
    !relative(expected,process.execPath) && !relative(app.getPath('exe'),expected))
  const home=app.getPath('userData')
  const journal=join(home,'last-update.json')
  const backup=dir=>join(dir,mac?'Previous.app':'Previous')
  const directory=id=>{flag(idValid(id));return join(parent,folder(id))}
  const targetOK=async()=>installed && await plain(parent) && await plain(target) && await regular(expected)
  const previous=async()=>{
    if(!installed||!await regular(journal).catch(()=>false))return null
    const note=JSON.parse(await fs.readFile(journal,'utf8'))
    const dir=directory(note.id)
    flag(await plain(dir))
    const result=join(dir,'outcome')
    const last=await regular(result).catch(()=>false)?(await fs.readFile(result,'utf8')).trim():''
    const info=outcome(note,version,last)
    if(info?.canRestore)info.canRestore=await plain(backup(dir)).catch(()=>false)
    return info
  }
  let live
  async function prepare(asset){
    flag(await targetOK(),'unsupported')
    flag(!live,'busy')
    const id=randomBytes(16).toString('hex'),dir=directory(id)
    await fs.mkdir(dir,{mode:0o700})
    live={id,dir,file:join(dir,asset.file)}
    return live
  }
  async function discard(stage){
    if(!stage||live!==stage)return
    live=null
    if(stage.locked || directory(stage.id)!==stage.dir || !await plain(stage.dir))return
    // Only an unpublished, in-memory staging directory can be removed.
    if(await fs.lstat(backup(stage.dir)).then(()=>true,()=>false))return
    await fs.rm(stage.dir,{recursive:true,force:true,maxRetries:3})
  }
  async function inspect(file,asset){
    flag(live?.file===file&&await plain(live.dir))
    if(mac){
      live.code=await inspectMac(file,asset)
      return 'ad-hoc'
    }
    return inspectWindows(file)
  }
  async function authorize(request,signal){
    flag(await targetOK(),'unsupported')
    const back=request.op==='rollback'
    const id=back?request.previous.id:request.stage.id
    const dir=directory(id)
    flag(await plain(dir))
    let next,proof,note
    if(back){
      const prior=await previous()
      flag(prior?.canRestore && prior.id===id && prior.priorHash===request.previous.priorHash,'rollback')
      flag(await fingerprint(backup(dir),signal)===prior.priorHash,'backup')
      next=prior.previous
      proof=mac?await macCheck(backup(dir),next):prior.priorHash
    }else{
      const {asset,stage}=request
      flag(stage===live && dir===stage.dir)
      next=asset.version
      await verify(stage.file,asset,signal)
      if(mac){
        proof=await macCheck(join(dir,'review','LumaDesk-darwin-arm64','LumaDesk.app'),next)
        flag(proof===stage.code,'integrity')
      }else{
        await inspectWindows(stage.file)
        proof=asset.sha256
      }
      note={id,before:version,after:next,priorHash:await fingerprint(target,signal),schema:3}
    }
    const helper=binary('update')
    const name=join(dir,'handoff-'+randomUUID()+(mac?'':'.exe'))
    flag(await regular(helper))
    await fs.copyFile(helper,name,raw.constants.COPYFILE_EXCL)
    flag(await sha(name)===await sha(helper),'integrity')
    if(mac)await fs.chmod(name,0o700)
    signal.throwIfAborted()
    return ()=>new Promise((resolve,reject)=>{
      // A successful spawn is not a readiness receipt. Ask the native helper
      // to validate the parent and destination before committing to quit.
      const child=spawn(name,[request.op,id,version,next,proof,String(process.pid)],{
        cwd:dir,detached:true,stdio:['pipe','pipe','ignore'],windowsHide:true})
      let settled=false
      const timer=setTimeout(()=>finish(Error('timeout')),30000)
      function finish(error){
        if(settled)return
        settled=true
        clearTimeout(timer)
        if(error){child.stdin.end();reject(error)}
        else{
          if(live)live.locked=true
          child.unref()
          child.stdout.destroy()
          resolve()
        }
      }
      const failed=()=>finish(Error('install'))
      child.once('error',failed)
      child.once('exit',failed)
      child.stdin.on('error',failed)
      child.stdout.once('data',async data=>{
        if(settled||data.toString().trim()!=='ready')return failed()
        try{
          flag(idle() && foreground(),'activity')
          if(note){
            const temporary=journal+'.'+randomUUID()
            await fs.writeFile(temporary,JSON.stringify(note),{flag:'wx',mode:0o600})
            await fs.rename(temporary,journal)
          }
          if(settled)return
          signal.throwIfAborted()
          flag(idle() && foreground(),'activity')
          child.stdin.end('apply\\n',()=>finish())
        }catch(e){finish(e)}
      })
    })
  }
  return {platform,version,installed,previous,prepare,inspect,discard,authorize,confirm,changed,
    idle,foreground,reveal,quit:()=>app.quit()}
}
module.exports={installer,validArchiveEntries,macCheck,inspectWindows,inspectMac,fingerprint,outcome}
