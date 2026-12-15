'use strict'

// Only the isolated test application's entry point imports this file. The
// actual client, its IPC, SQL storage, discovery and WebRTC code run unmodified.
const {app,dialog}=require('electron')
const {join,resolve}=require('node:path')
const {tmpdir}=require('node:os')
const fs=require('node:fs')
const assert=require('node:assert/strict')
const base=process.env.LUMA_TEST_ROOT
assert.equal(process.env.LUMA_DRY_RUN,'1')
// macOS may canonicalize /var to /private/var before Electron starts.
const real=value=>fs.realpathSync(value)
assert.ok(base && real(base).startsWith(real(tmpdir())+require('node:path').sep+'luma-paired-'))
assert.ok(real(app.getPath('userData')).startsWith(real(base)+require('node:path').sep))
const source=process.env.LUMA_TEST_SOURCE||join(__dirname,'..')
const root=join(source,'src')
require('node:os').hostname=()=>require('node:path').basename(app.getPath('userData'))
const C=require(join(root,'devices/crypto.cjs'))
const key=Buffer.from(process.env.LUMA_ISOLATED_KEY,'base64url')
assert.equal(key.length,32)
delete process.env.LUMA_ISOLATED_KEY
const store=require(join(root,'devices/store.cjs'))
if(process.env.LUMA_TEST_OS_VAULT!=='1'){
  store.systemVault=()=>({
    grants:require('./device-test-ring.cjs')(join(app.getPath('userData'),'test-credentials')),
    protect:async s=>C.seal(key,'temporary-profile',s),
    recover:async b=>C.open(key,'temporary-profile',b)
  })
}else {
  assert.ok(process.env.GITHUB_ACTIONS==='true' && process.env.RUNNER_ENVIRONMENT==='github-hosted')
  // Exercise two isolated devices in a single OS account. Initialize one
  // provider at a time, like separate computer startups. No credentials or
  // OS operations are allowed here outside an ephemeral hosted runner.
  const system=store.systemVault
  store.systemVault=safeStorage=>{
    const vault=system(safeStorage)
    for(const op of ['protect','recover']){
      const run=vault[op]
      vault[op]=async(...args)=>{
        try{return await run(...args)}
        catch(e){globalThis.labTestError=op+' '+e.name;throw e}
      }
    }
    for(const op of ['set','read','remove']){
      const run=vault.grants[op]
      vault.grants[op]=async(...args)=>{
        try{return await run(...args)}
        catch(e){globalThis.labTestError='grant '+op+' '+e.name;throw e}
      }
    }
    return vault
  }
}
const network=require(join(root,'devices/transport.cjs'))
const open=network.open
const port=Number(process.env.LUMA_LAB_PORT)
assert.ok(Number.isInteger(port)&&port>=1024&&port<=65535)
const stats=globalThis.labState={folderQueries:0,inputStarts:0,notices:0,allow:true,drop:false,msgCount:0,
  bytes:0,sockets:0,screenCount:0,realVault:process.env.LUMA_TEST_OS_VAULT==='1'}
network.open=options=>{
  assert.ok(options.server==='lan' || process.env.LUMA_TEST_PUBLIC_DEVICES==='1')
  assert.equal(options.address,'127.0.0.1')
  stats.sockets++
  const io=open({...options,localPort:port,onMessage:msg=>{
    if(!stats.drop){stats.bytes+=msg.length;stats.msgCount++;options.onMessage(msg)}
  },onClose:()=>{stats.sockets--;options.onClose()}})
  return {close:()=>io.close(),send(to,envelope){
    if(stats.drop)return false
    stats.bytes+=envelope.length
    return io.send(to,envelope)
  }}
}
dialog.showMessageBox=async(_win,opts)=>{
  assert.equal(opts.defaultId,0)
  assert.equal(opts.cancelId,0)
  stats.notices++
  return {response:stats.allow?1:0}
}
dialog.showOpenDialog=async()=>({canceled:!stats.folder,filePaths:stats.folder?[stats.folder]:[]})
const input=require(join(source,'native/index.cjs'))
const openInput=input.createInput
input.createInput=(...args)=>{
  stats.inputStarts++
  const current=openInput(...args)
  if(process.env.LUMA_FOCUS_FIXTURE==='1')current.assist=require('./focus-fixture.cjs').synthetic(stats)
  return current
}
const scope=require(join(root,'folder.cjs'))
const openFolder=scope.openFolder
scope.openFolder=async(...args)=>{
  stats.folderQueries++
  const folder=await openFolder(...args)
  return process.env.LUMA_PACED_FILES==='1'?require('./paced-files.cjs').pace(folder,stats):folder
}
// Per-process data only. Even simulated failures never consult or alter
// the test operator's system clipboard.
const clip={text:'',image:null,formats:['text/plain'],reads:0,writes:0}
globalThis.clipForTest=clip
const nativeImage=require('electron').nativeImage
if(fs.existsSync(join(root,'clipboard.cjs')))globalThis.lumaTestClipboard=require(join(root,'clipboard.cjs')).clipboardIO({
  availableFormats:()=>clip.formats,
  readText(){clip.reads++;return clip.text},
  writeText(value){clip.writes++;clip.text=value;clip.image=null;clip.formats=['text/plain']},
  readImage(){clip.reads++;return clip.image?nativeImage.createFromBuffer(Buffer.from(clip.image)):nativeImage.createEmpty()},
  writeImage(img){clip.writes++;clip.image=img.toPNG();clip.text='';clip.formats=['image/png']}
},nativeImage)
if(fs.existsSync(join(root,'clipboard-consent.cjs'))){
  const moduleUnderTest=require(join(root,'clipboard-consent.cjs'))
  const makeAccess=moduleUnderTest.hostClipboard
  moduleUnderTest.hostClipboard=options=>{
    const publish=options.notify
    const access=makeAccess({...options,notify:info=>{globalThis.stripState=info;publish(info)}})
    globalThis.testConsent=access
    return access
  }
}
if(process.env.LUMA_PACED_FILES!=='1' && fs.existsSync(join(root,'session-limit.cjs'))){
  const policy=require(join(root,'session-limit.cjs'))
  const limit=policy.sessionLimit
  policy.sessionLimit=options=>{
    const start=Date.now()
    const timer=limit({...options,clock:()=>Date.now()+stats.advanceMs})
    const tick=timer.tick
    timer.tick=()=>{
      const ok=tick()
      if(!ok)stats.expiredAt=Date.now()+stats.advanceMs-start
      return ok
    }
    return timer
  }
  stats.advanceMs=0
}
if(process.argv.includes('--mcp-stdio') && fs.existsSync(join(root,'agent/local.cjs'))){
  const mod=require(join(root,'agent/local.cjs'))
  const channel=mod.channel
  mod.channel=app=>channel(app,join(__dirname,"..","dist","mcp-test.exe"))
  const original=mod.connector
  mod.connector=io=>original({...io,foreground:()=>true,visible:()=>true,now:()=>stats.mcpNow??(performance.now()+(stats.mcpAdvance||0))})
}
const {DesktopDevices}=require(join(root,'devices/runtime.cjs'))
require(join(root,'devices/runtime.cjs')).DesktopDevices=class IsolatedDesktop extends DesktopDevices{
  constructor(io){
    const network=io.network
    const original=io.inventory
    io.network=()=>({...network(),online:stats.network!==false})
    io.inventory=()=>{stats.screenCount++;return original()}
    if(process.env.LUMA_TEST_MOCK_PLATFORMS==='1'){
      const original=io.locked
      io.locked=()=>!!stats.locked||original()
    }
    super(io)
    globalThis.labDirectory=this
  }
}
require(join(root,'main.cjs'))
if(globalThis.lumaDisplays){
  const monitors=[1,2,3].map((n,i)=>({id:n,label:['Notebook','Studio','Private'][i],rotation:0,
    scaleFactor:1,bounds:{x:960*i,y:0,width:960,height:540},workArea:{x:960*i,y:20,width:960,height:520}}))
  globalThis.lumaDisplays.getAllDisplays=()=>monitors.filter(m=>m.id!==stats.excluded)
  globalThis.lumaDisplays.getPrimaryDisplay=()=>monitors[0]
}
