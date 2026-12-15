'use strict'

// Two GitHub-hosted disposable machines exchange only one-use public keys
// via artifacts from the same trusted run. The invitation and comparison
// code stay inside the authenticated test control channel. No real displays,
// OS input, user identities or local profiles are involved in this test.
const {join,resolve}=require('node:path')
const fs=require('node:fs')
const assert=require('node:assert/strict')
const {setTimeout:delay}=require('node:timers/promises')
const C=require('../src/devices/crypto.cjs')
const {online,publicService}=require('../src/devices/transport.cjs')
const {lab}=require('./device-desktop.cjs')
const e=process.env
assert.ok(e.RUNNER_ENVIRONMENT==='github-hosted'&&e.GITHUB_ACTIONS==='true'&&e.GITHUB_EVENT_NAME==='workflow_dispatch')
assert.ok(['darwin','win32'].includes(process.platform))
const first=process.platform==='win32'
const local=first?'Windows':'Mac',other=first?'Mac':'Windows'
const run=[e.GITHUB_RUN_ID,e.GITHUB_RUN_ATTEMPT,e.GITHUB_SHA].join('/')
const file=join(e.RUNNER_TEMP,'luma-bootstrap-'+process.platform)
const dest=resolve('dist','cross')
fs.mkdirSync(dest,{recursive:true})
function init(){
  const box=C.generate('x25519'),sign=C.generate()
  fs.writeFileSync(file,JSON.stringify({box:C.encode(box),sign:C.encode(sign)}),{flag:'wx',mode:0o600})
  fs.writeFileSync(join(dest,'public.json'),JSON.stringify({box:C.pub(box),sign:C.pub(sign),run,name:local}))
}
function control(){
  const keys=JSON.parse(fs.readFileSync(file,'utf8'))
  fs.rmSync(file)
  const peer=JSON.parse(fs.readFileSync(join(dest,'peer','public.json'),'utf8'))
  assert.ok(peer.run===run && peer.name===other)
  const secret=C.agree(C.key(keys.box,'x25519',true),peer.box,C.hash('cross',run),'test-only')
  const tx=C.mac(secret,'direction',local).slice(0,22)
  const rx=C.mac(secret,'direction',other).slice(0,22)
  const mine={},theirs={}
  let socket,stop=false,ready=false,closedAt=0
  const send=()=>{
    if(!ready||stop)return
    const packet=tx+'.'+C.seal(secret,tx,mine).toString('base64url')
    if(!socket.send(peer.sign,packet))throw Error('bootstrap')
  }
  function start(){
    socket=online({server:publicService,sign:C.key(keys.sign,'ed25519',true),
      onReady(){ready=true;send()},
      onClose(){ready=false;closedAt=Date.now()},
      onMessage(wire){
        if(!wire.startsWith(rx+'.'))return
        const data=C.open(secret,rx,Buffer.from(wire.slice(23),'base64url'))
        for(const [key,value] of Object.entries(data))if(/^[a-zA-Z0-9]{1,24}$/.test(key))theirs[key]=value
      }})
  }
  start()
  const ticker=setInterval(()=>{
    if(!ready && closedAt && Date.now()-closedAt>3000){closedAt=0;start()}
    else send()
  },1700)
  return {
    async sync(key,value=true){
      mine[key]=value
      send()
      const expiry=Date.now()+85000
      while(!Object.hasOwn(theirs,key)) {
        if(theirs.failed || Date.now()>expiry)throw Error('sync')
        await delay(110)
      }
      send()
      return theirs[key]
    },
    failed(){mine.failed=true;send()},
    close(){stop=true;clearInterval(ticker);socket.close();secret.fill(0)}
  }
}
async function trial(){
  const env=lab()
  let bus,stage='boot',current
  const result={platform:process.platform,version:require('../package.json').version,checks:{}}
  try{
    let app=current=await env.boot(local,{lang:'en'})
    let p=app.page
    bus=control()
    stage='ready'
    check(await bus.sync('ready',other)===local)
    stage='invitation'
    let link=true
    if(first){
      await p.click('#network')
      await p.check('#public')
      await p.click('#settings button.primary')
      await p.click('#newDevice');await p.click('#pairCreate')
      await p.waitForSelector('#ticketValue')
      link=await p.inputValue('#ticketValue')
    }
    const remote=await bus.sync('invitation',link)
    if(!first){
      await p.click('#newDevice')
      await p.fill('#pairLink',remote);await p.click('#pairJoin')
    }
    stage='consent'
    await p.waitForSelector('#pairMyName',{timeout:40000})
    await p.fill('#pairMyName',local)
    await p.check('#pairIncoming')
    await p.check('#pairControl')
    await p.click('#pairNext')
    await p.waitForSelector('#pairCompare',{timeout:35000})
    const code=await p.textContent('#pairCode')
    check(await bus.sync('compare',code)===code)
    await p.check('#pairCompare');await p.click('#pairApprove')
    await app.home()
    await app.waitOnline()
    check(await p.evaluate(()=>captureCount)===0)
    result.checks.paired=true
    stage='restart'
    const id=(await app.snap()).rows[0].id
    await bus.sync('paired')
    await app.close()
    await bus.sync('out')
    const boot=performance.now()
    app=current=await env.boot(local,{lang:'en'})
    await app.page.evaluate(()=>{
      const d=window.connectionLog=[]
      const put=(kind,value)=>{if(d.length<160)d.push({ms:Math.round(performance.now()),kind,value})}
      const old=shell.set
      shell.set=(state,data)=>{put('phase',state);return old(state,data)}
      const Native=window.RTCPeerConnection
      window.RTCPeerConnection=class extends Native{
        constructor(...args){
          super(...args)
          for(const name of ['connectionState','iceConnectionState','iceGatheringState','signalingState']){
            this.addEventListener(name.toLowerCase()+'change',()=>put(name,this[name]))
          }
          this.addEventListener('icecandidate',ev=>{if(ev.candidate)put('candidateType',ev.candidate.type)})
          this.addEventListener('icecandidateerror',ev=>put('candidateError',ev.errorCode))
          // Keep addresses, ports, foundations, credentials and SDP out of runner logs.
          for(const time of [1200,4500,9500,13500])setTimeout(async()=>{
            if(this.signalingState==='closed')return
            const stats=await this.getStats()
            const pairs=[]
            for(const v of stats.values())if(v.type==='candidate-pair')pairs.push([
              stats.get(v.localCandidateId)?.candidateType,stats.get(v.remoteCandidateId)?.candidateType,
              v.state,v.requestsSent,v.responsesReceived,v.requestsReceived,v.responsesSent
            ])
            put('pairs',pairs.slice(0,12))
          },time)
        }
        async addIceCandidate(c){
          await super.addIceCandidate(c)
          const ice=new RTCIceCandidate(c)
          put('added',ice.type==='host'&&ice.address?.endsWith('.local')?'mdns':ice.type)
        }
      }
      const row=()=>[...document.querySelectorAll('#deviceHome .deviceRow')].map(r=>r.dataset.status).join()
      new MutationObserver(()=>put('availability',row())).observe(document.getElementById('deviceHome'),{
        subtree:true,attributeFilter:['data-status']})
    })
    p=app.page
    await app.waitOnline()
    check((await app.snap()).rows[0].id===id)
    result.checks.restartedMs=Math.round(performance.now()-boot)
    await bus.sync('again')
    result.routes=[]
    for (const round of [1,2,3]){
      const viewer=round===1?!first:first
      stage=viewer?'dial-'+round:'host-'+round
      await app.waitOnline()
      await p.evaluate(()=>{window.connectionLog.splice(0);window.captureCount=0;window.peerForTest=null})
      await app.app.evaluate(()=>{globalThis.lumaTraces.length=0})
      await bus.sync('start'+round)
      const t=performance.now()
      if(viewer){
        await app.row(other).locator('.deviceConnect').click()
        stage='await-viewer-'+round
        await app.wait(()=>document.querySelector('#viewer[data-feed=live]') ||
          document.body.dataset.state==='home'&&window.connectionLog?.some(item=>item.kind==='connectionState'&&item.value==='failed'),30000)
        if(await p.getAttribute('body','data-state')==='home')throw Error('ice')
        const startMs=Math.round(performance.now()-t)
        const box=await p.locator('#video').boundingBox()
        await p.mouse.click(box.x+box.width/2,box.y+box.height/2)
        await delay(2600)
        const route=await p.evaluate(()=>document.getElementById('stats').textContent.match(/P2P|TURN/)?.[0]||'unknown')
        result.checks.viewer={startMs,route}
        result.routes.push({round,viewer:true,startMs,route})
      }else{
        await p.waitForSelector('body[data-state=sharing]',{timeout:34000})
        stage='await-capture-'+round
        await app.wait(()=>captureCount===1)
        check((await app.meta()).notices===0)
        const end=Date.now()+12000
        while(!(await app.trace()).some(x=>x.type==='button' && x.down)){
          if(Date.now()>end)throw Error('trace')
          await delay(80)
        }
        result.checks.host={approvedScreens:1,trace:true}
        result.routes.push({round,viewer:false})
      }
      const telemetry=await p.evaluate(()=>window.connectionLog.slice())
      result.routes.at(-1).trace=telemetry
      await bus.sync('live'+round)
      if(viewer)await p.click('#stop')
      await app.home()
      await app.waitOnline()
      await bus.sync('stopped'+round)
    }
    stage='unpair'
    if(first){
      await app.row(other).locator('.deviceMore').click()
      await p.click('#revokeDevice')
    }
    await app.wait(()=>!!document.querySelector('[data-status=revoked]'))
    result.checks.revoked=true
    await bus.sync('revoked')
    await delay(2000)
    result.passed=true
  }catch(err){
    result.failedAt=stage
    result.error=['sync','trace','bootstrap','ice'].includes(err.message)?err.message:err.name
    try{bus?.failed()}catch{}
    process.exitCode=1
  }finally{
    bus?.close()
    if(current) {
      result.trace=await current.page.evaluate(()=>({activity:window.connectionLog||[],captures:window.captureCount,
        scene:document.body.dataset.state,feed:document.getElementById('viewer').dataset.feed})).catch(()=>null)
      result.client=await current.app.evaluate(()=>{
        const d=globalThis.labDirectory.directory
        return {pending:d.pending.size,active:d.sessions.size,displaysQueried:globalThis.labState.screenCount,
          status:d.list().map(r=>[r.status,r.error,r.here]),socket:d.bus?.counters()}
      }).catch(()=>null)
    }
    await env.cleanup()
    fs.writeFileSync(join(dest,'summary.json'),JSON.stringify(result,null,2))
    console.log('Isolated peer trial',result)
  }
}
function check(value){if(!value)throw Error('unexpected result')}
if(process.argv[2]==='init')init()
else trial().catch(e=>{console.error(e.name);process.exitCode=1})
