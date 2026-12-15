'use strict'

const {_electron}=require('playwright')
const {mkdtempSync,mkdirSync,writeFileSync,rmSync,realpathSync}=require('node:fs')
const {join,resolve}=require('node:path')
const {tmpdir}=require('node:os')
const {randomInt,randomBytes}=require('node:crypto')
const {setTimeout:delay}=require('node:timers/promises')
const assert=require('node:assert/strict')
const pkg=require('../package.json')
const output=process.env.LUMA_DEVICE_ART
const shared=process.env.LUMA_TEST_PUBLIC_DEVICES==='1'
function lab(){
  const base=mkdtempSync(join(realpathSync(tmpdir()),'luma-paired-'))
  let port=String(randomInt(50000,61000))
  let reserved=false
  async function reservePort(){
    if(reserved)return
    // Ask the OS for a free UDP port. Windows runners may reserve large
    // portions of the dynamic port range for virtualization.
    const socket=require('node:dgram').createSocket('udp4')
    try{
      await new Promise((resolve,reject)=>{
        socket.once('error',reject)
        socket.bind(0,'0.0.0.0',resolve)
      })
      port=String(socket.address().port)
      reserved=true
    }finally{socket.close()}
  }
  const folder=join(base,'entry')
  mkdirSync(folder)
  writeFileSync(join(folder,'package.json'),JSON.stringify({name:'isolated-lumadesk',version:pkg.version,main:'entry.cjs'}))
  const entry=JSON.stringify(require.resolve('./device-bootstrap.cjs'))
  writeFileSync(join(folder,'entry.cjs'),'try{require('+entry+')}catch(e){console.error("Isolated boot",e.name,e.code,e.stack?.split("\\n").find(line=>line.includes("device-bootstrap.cjs:")));process.exit(1)}')
  const keys=new Map(),apps=new Map()
  async function quit(id){
    const item=apps.get(id)
    if(!item)return
    await item.app.close()
    apps.delete(id)
    if(item.video && output && item.take && process.env.LUMA_NO_RECORDER!=='1')await item.video.saveAs(join(output,id+'-'+item.take+'.webm'))
  }
  async function boot(id,options={}){
    await quit(id)
    if(process.platform==='win32')await reservePort()
    if(!keys.has(id))keys.set(id,randomBytes(32).toString('base64url'))
    const profile=join(base,id)
    mkdirSync(profile,{recursive:true,mode:0o700})
    if(output)mkdirSync(output,{recursive:true})
    const app=await _electron.launch({
      executablePath:require('electron'),timeout:30000,
      args:['--user-data-dir='+profile,'--disable-background-timer-throttling','--disable-backgrounding-occluded-windows',
        '--disable-renderer-backgrounding',...options.mcp?['--mcp-stdio']:[],folder],
      env:{...process.env,LUMA_DRY_RUN:'1',LUMA_LAB_PORT:port,LUMA_ISOLATED_KEY:keys.get(id),LUMA_TEST_ROOT:base},
      ...(output&&options.take&&process.env.LUMA_NO_RECORDER!=='1'?{recordVideo:{dir:output,size:{width:1000,height:648}}}:{})
    })
    const item={app,id,profile,take:options.take}
    apps.set(id,item)
    const p=item.page=await app.firstWindow()
    item.video=p.video()
    if(process.env.LUMA_TEST_OS_VAULT==='1'){
      assert.ok(process.env.RUNNER_ENVIRONMENT==='github-hosted' && process.env.GITHUB_ACTIONS==='true')
      const ready=await app.evaluate(async({safeStorage})=>safeStorage.isAsyncEncryptionAvailable())
      assert.equal(ready,true,'System encryption was unavailable during isolated account startup')
    }
    p.setDefaultTimeout(16000)
    const errors=item.errors=[]
    p.on('pageerror',e=>{errors.push(e.name+' '+e.message.slice(0,110));console.log('UI exception',errors.at(-1))})
    if(process.env.GITHUB_ACTIONS==='true' && process.env.RUNNER_ENVIRONMENT==='github-hosted')
      await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].showInactive())
    await p.waitForFunction(()=>window.LumaDeskAgent && window.shell && window.desk)
    await p.waitForFunction(()=>!document.getElementById('newDevice').hidden)
    if(options.focus){
      // Enable focus inside a hidden, isolated test renderer only. Do not
      // activate an application window on the developer's desktop.
      const cdp=await p.context().newCDPSession(p)
      await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:true})
    }
    if(options.lang && await p.evaluate(()=>shell.lang)!==options.lang)await p.click('#language')
    await p.emulateMedia({colorScheme:options.dark?'dark':'light'})
    await p.evaluate(id=>{
      window.captureCount=0
      const Native=window.RTCPeerConnection
      window.RTCPeerConnection=class extends Native{
        constructor(...args){super(...args);window.peerForTest=this}
      }
      navigator.mediaDevices.getDisplayMedia=async()=>{
        const slot=++window.captureCount
        const canvas=document.createElement('canvas')
        canvas.width=960;canvas.height=540
        const ctx=canvas.getContext('2d'),stream=canvas.captureStream(24)
        const tick=setInterval(()=>{
          if(stream.getVideoTracks()[0].readyState==='ended')return clearInterval(tick)
          ctx.fillStyle=slot%2?'#203656':'#18584e'
          ctx.fillRect(0,0,960,540)
          ctx.fillStyle='#f3f7fd';ctx.fillRect(110,75,740,390)
          ctx.fillStyle='#162C49';ctx.font='600 32px system-ui'
          ctx.fillText(id+'   /   '+(slot%2?'Notebook':'Studio'),160,155)
          ctx.font='19px system-ui'
          ctx.fillText('LumaDesk     ·     Device session',160,207)
          ctx.fillStyle='#94b6dc';for(const y of [250,295,340])ctx.fillRect(160,y,490,8)
          ctx.fillStyle='#235db1';ctx.fillRect(160+Math.floor(Date.now()/10)%550,399,34,8)
          ctx.fillStyle=slot%2?'#FF0000':'#00FF00';ctx.fillRect(0,0,32,32)
        },42)
        return stream
      }
    },id)
    item.shot=async name=>{
      if(!output)return
      await delay(280)
      await p.screenshot({path:join(output,id+'-'+name+'.png'),scale:'css'})
      await delay(440)
    }
    item.snap=()=>p.evaluate(async()=>(await desk.device('list')).value)
    item.trace=()=>app.evaluate(()=>globalThis.lumaTraces.map(t=>({type:t.type,display:t.display,down:t.down})))
    item.meta=()=>app.evaluate(()=>({...globalThis.labState}))
    item.row=other=>p.locator('#deviceHome .deviceRow').filter({hasText:other})
    item.live=()=>p.waitForSelector('#viewer[data-feed=live]',{timeout:30000})
    item.wait=async(test,timeout=17000)=>p.waitForFunction(test,undefined,{timeout})
    item.waitOnline=()=>item.wait(()=>!!document.querySelector('#deviceHome [data-status=online] .deviceConnect:enabled'))
    item.home=()=>item.wait(()=>!document.getElementById('deviceHome').hidden)
    item.close=()=>quit(id)
    return item
  }
  async function cleanup(){
    for(const id of [...apps.keys()])await quit(id).catch(()=>{})
    rmSync(base,{recursive:true,force:true,maxRetries:5})
  }
  // Synthetic database seeding for capacity/layout tests, never packaged.
  function testProfile(id) {
    assert.ok(!apps.has(id) && !keys.has(id))
    const secret=randomBytes(32)
    keys.set(id,secret.toString('base64url'))
    const C=require('../src/devices/crypto.cjs')
    const {DeviceStore}=require('../src/devices/store.cjs')
    return new DeviceStore(join(base,id,'device-library'),{
      grants:require('./device-test-ring.cjs')(join(base,id,'test-credentials')),
      protect:async v=>C.seal(secret,'temporary-profile',v),
      recover:async b=>C.open(secret,'temporary-profile',b)
    })
  }
  return {base,boot,quit,cleanup,apps,testProfile,port:Number(port)}
}

async function pair(a,b,opts={}){
  const h=a.page,v=b.page
  const initial=(await b.snap()).rows.length
  if(shared) {
    await h.click('#network');await h.check('#public')
    await h.click('#settings button.primary')
  }
  if(opts.temporary){
    await h.click('#host')
    await h.waitForSelector('#ticketValue')
    await v.fill('#invite',await h.inputValue('#ticketValue'))
    await v.click('#join')
    await h.click('#pairInstead')
  }else{
    await h.click('#newDevice')
    await h.click('#pairCreate')
    await h.waitForSelector('#ticketValue')
    await v.click('#newDevice')
    await v.fill('#pairLink',await h.inputValue('#ticketValue'))
    await v.click('#pairJoin')
  }
  await h.waitForSelector('#pairMyName')
  await v.waitForSelector('#pairMyName')
  assert.equal(await h.isChecked('#pairIncoming'),false)
  await h.check('#pairIncoming')
  assert.equal(await h.isChecked('#pairAgent'),false)
  assert.equal(await h.isChecked('#pairControl'),false)
  assert.equal(await v.isChecked('#pairIncoming'),false)
  await h.fill('#pairMyName',a.id)
  await v.fill('#pairMyName',b.id)
  if(opts.control!==false)await h.check('#pairControl')
  if(opts.agent!==false)await h.check('#pairAgent')
  if(opts.multi!==false)await h.check('#pairScreens input[value="2"]')
  if(opts.folder){
    await a.app.evaluate((_e,path)=>globalThis.labState.folder=path,opts.folder)
    await h.check('#pairFind')
    await h.click('#pairFolder')
    await h.waitForSelector('#pairFolderPath:not(:empty)')
    if(opts.transfer)await h.check('#pairTransfer')
  }
  if(opts.inspection){
    await h.click('#inspectGrant summary')
    for(const app of opts.inspection.apps)await h.check('#inspect-'+app)
    if(opts.inspection.verify)await h.check('#inspect-verify')
    if(opts.inspection.activate)await h.check('#inspect-activate')
  }
  if(opts.clip){
    await h.selectOption('#pairClip',opts.clip)
    if(opts.sync)await h.check('#pairAutoClip')
  }
  if(opts.reverse)await v.check('#pairIncoming')
  await a.shot('01-consent')
  await h.click('#pairNext');await v.click('#pairNext')
  await h.waitForSelector('#pairCompare');await v.waitForSelector('#pairCompare')
  assert.equal(await h.textContent('#pairCode'),await v.textContent('#pairCode'))
  assert.equal(await h.isDisabled('#pairApprove'),true)
  await b.shot('02-review')
  await v.check('#pairCompare');await v.click('#pairApprove')
  await v.waitForSelector('#pairCompare:disabled')
  assert.equal((await b.snap()).rows.length,initial)
  assert.equal((await a.snap()).rows.some(r=>r.name===b.id && !r.revoked),false)
  await h.check('#pairCompare');await h.click('#pairApprove')
  await a.home();await b.home()
  await b.row(a.id).locator('.deviceConnect:enabled').waitFor({timeout:22000})
  assert.equal(await h.evaluate(()=>captureCount),0)
  assert.equal(await v.evaluate(()=>captureCount),0)
  assert.deepEqual(await a.trace(),[])
  await b.shot('03-library')
  return (await b.snap()).rows.find(r=>r.original===a.id).id
}
async function dump(items){
  for(const {id,page,errors,app} of items) {
    if(!page){console.error(id,'No renderer was created');continue}
    const summary=await page.evaluate(()=>({state:document.body.dataset.state,dialogs:Array.from(document.querySelectorAll('dialog[open]'),d=>d.id),
      visible:['pairError','pairNotice','libraryState','notice','guide','deviceInfoNote'].map(name=>[name,document.getElementById(name)?.textContent?.slice(0,90)]),
      pc:window.peerForTest?.connectionState,ice:window.peerForTest?.iceConnectionState,captures:window.captureCount,
      rows:Array.from(document.querySelectorAll('.deviceRow'),r=>r.dataset.status),feed:document.getElementById('viewer').dataset.feed})).catch(()=>null)
    const stage=await app.evaluate(()=>[globalThis.labTestError||'none',globalThis.labDirectory?.directory?.list()?.map(x=>[x.status,x.error])]).catch(()=>'ended')
    console.error(id,summary,errors,stage)
  }
}
async function main(){
  const env=lab()
  const started=Date.now()
  try{
    let a=await env.boot('Atlas',{lang:'zh'})
    let b=await env.boot('Studio',{lang:'zh',dark:true,take:'pair'})
    const id=await pair(a,b,{reverse:true})
    console.log('Paired independent scopes without capture')
    await a.close();await b.close()
    console.log('Both clients exited')
    const start=Date.now()
    a=await env.boot('Atlas',{lang:'zh'})
    b=await env.boot('Studio',{lang:'zh',dark:true,take:'connect'})
    await b.waitOnline()
    console.log('Client restart to verified online',Date.now()-start,'ms')
    const before=await a.meta()
    await b.row('Atlas').locator('.deviceConnect').click()
    await b.live()
    assert.equal((await a.meta()).notices,before.notices)
    assert.equal(await a.page.evaluate(()=>captureCount),2)
    assert.equal(await b.page.locator('#screens .tile').count(),2)
    assert.equal(await b.page.locator('#screens [data-slot="3"]').count(),0)
    await b.shot('04-connected')
    await b.page.locator('#screens [data-slot="2"]').click()
    await b.wait(()=>document.getElementById('target').textContent.includes('Studio') && document.getElementById('viewer').dataset.feed==='live')
    await b.shot('05-selected')
    await b.page.click('#stop')
    await b.home();await a.home()
    await b.waitOnline()
    assert.equal((await b.snap()).rows[0].lastScreen!==null,true)
    assert.equal((await b.snap()).rows[0].lastConnected>0,true)
    console.log('One click, two displays, no repeated prompt, normal disconnect retained grant')
    const permission=await a.page.evaluate(()=>LumaDeskAgent.list())
    assert.equal(permission.value.length,0)
    const agentId=await b.page.evaluate(async()=>(await LumaDeskAgent.list()).value[0].id)
    assert.equal(agentId,id)
    assert.ok((await b.page.evaluate(id=>LumaDeskAgent.connect(id),id)).value.connecting)
    await b.live()
    assert.equal(await b.page.getAttribute('#screens .tile[aria-pressed=true]','data-slot'),'2')
    await b.page.evaluate(id=>LumaDeskAgent.select(id,1),id)
    await b.wait(()=>document.querySelector('#screens .tile[aria-pressed=true]')?.dataset.slot==='1' &&
      document.getElementById('viewer').dataset.feed==='live')
    await a.app.evaluate(()=>globalThis.labDirectory.emergency())
    await b.home();await a.home()
    await b.wait(()=>!!document.querySelector('#deviceHome [data-status=paused]'))
    await b.shot('06-paused')
    assert.ok((await b.page.evaluate(id=>LumaDeskAgent.connect(id),id)).error)
    await a.row('Studio').locator('.deviceMore').click()
    await a.page.click('#pauseDevice')
    await a.page.waitForFunction(()=>document.getElementById('pauseDevice').textContent.includes('暂停'))
    await a.page.keyboard.press('Escape')
    await b.waitOnline()
    console.log('Agent-only grants, restored screen, emergency pause, owner resume passed')
    await a.close()
    await b.wait(()=>!!document.querySelector('#deviceHome [data-status=offline]'),30000)
    await b.shot('07-offline')
    await b.row('Atlas').locator('.deviceMore').click()
    await b.page.fill('#renameDevice','Atlas · Office')
    await b.page.click('#pinDevice')
    await b.page.click('#saveDevice')
    await b.page.waitForSelector('#favorites .deviceRow')
    a=await env.boot('Atlas',{lang:'zh'})
    await b.waitOnline()
    assert.equal((await b.snap()).rows[0].pinned,true)
    await b.shot('08-online')
    await a.row('Studio').locator('.deviceConnect').click()
    await a.live()
    assert.equal(await a.page.isHidden('#type'),true)
    await a.page.click('#stop')
    await a.home();await b.home()
    console.log('Offline rename, pin, restored online and reverse view-only passed')
    await a.close()
    await b.row('Atlas').locator('.deviceMore').click()
    await b.page.click('#revokeDevice')
    await b.wait(()=>!!document.querySelector('[data-status=revoked]'))
    a=await env.boot('Atlas',{lang:'zh'})
    await a.wait(()=>!!document.querySelector('[data-status=revoked]'))
    await b.shot('09-revoked')
    assert.equal((await b.page.evaluate(()=>LumaDeskAgent.list())).value.length,0)
    assert.deepEqual(a.errors.concat(b.errors),[])
    console.log('Offline revocation synchronized, disconnected peers stayed unpaired. Duration',Date.now()-started,'ms')
  } catch(e){await dump(env.apps.values());throw e}
  finally{await env.cleanup()}
}
if(require.main===module)main().catch(e=>{console.error(e.stack?.split('\n').slice(0,9).join('\n'));process.exitCode=1})
module.exports={lab,pair,dump}
