'use strict'
// Playwright normally closes fd 0. Retain an ordinary inherited pipe for
// the isolated Electron instance. No test transport or TCP control port.
const cp=require('node:child_process'),spawn=cp.spawn
const {join}=require('node:path')
const win=process.platform==='win32'
const fixture=join(__dirname,'..','dist','mcp-test.exe')
if(win){
  require('node:fs').mkdirSync(join(__dirname,'..','dist'),{recursive:true})
  cp.execFileSync(join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),
    ['/nologo','/main:PipeFixture','/platform:x64','/target:exe','/r:System.Core.dll','/out:'+fixture,
      join(__dirname,'mcp-runner.cs'),join(__dirname,'..','native','Mcp.cs')],{stdio:'inherit',windowsHide:true})
}
const assert=require('node:assert/strict')
const {createInterface}=require('node:readline')
const {randomBytes}=require('node:crypto')
const {setTimeout:wait}=require('node:timers/promises')
cp.spawn=function(command,args,options){
  // On Windows Playwright normally adds cmd.exe as an intermediate
  // parent. Use the Windows console adapter as the direct child of the
  // client. Only the development fixture accepts Playwright's arguments.
  const electron=require('electron')
  if(process.platform==='win32' && options?.shell && command.startsWith('"'+electron+'" ') &&
     command.includes('"--mcp-stdio"') && options.env?.LUMA_DRY_RUN==='1'){
    const fields=[...command.matchAll(/"([^"]*)"/g)]
    assert.equal(fields.map(m=>m[0]).join(' '),command)
    assert.equal(fields[0][1],electron)
    command=electron
    args=fields.slice(1).map(m=>m[1])
    options={...options,shell:false}
  }
  if(command===electron&&args.includes('--mcp-stdio')){
    assert.ok(options.env.LUMA_DRY_RUN==='1'&&options.env.LUMA_TEST_ROOT)
    options.stdio[0]='pipe'
    if(win)return spawn(fixture,[electron,...args],options)
  }
  return spawn(command,args,options)
}
const {lab,pair,dump}=require('./device-desktop.cjs')
const {until}=require('./trust-fixtures.cjs')
process.env.LUMA_FOCUS_FIXTURE='1'
function pipe(child){
  const answers=new Map(),input=child.stdin,lines=createInterface({input:child.stdout})
  const faults=[]
  lines.on('line',line=>{
    try{
      const reply=JSON.parse(line)
      const accept=answers.get(reply.id)
      assert.equal(reply.jsonrpc,'2.0')
      answers.delete(reply.id)
      accept(reply)
    }catch{faults.push('unexpected stdout')}
  })
  let serial=0
  function send(method,params={},notice=false){
    const id=++serial
    const msg=JSON.stringify({jsonrpc:'2.0',method,params,...notice?{}:{id}})+'\n'
    if(notice){input.write(msg);return}
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{answers.delete(id);reject(Error('No reply to '+method))},23000)
      answers.set(id,r=>{clearTimeout(timer);resolve(r)})
      input.write(msg)
    })
  }
  async function call(name,args={}){
    const {result,error}=await send('tools/call',{name,arguments:args})
    assert.ok(result,error?.message)
    const api=JSON.parse(result.content[0].text)
    assert.equal(result.isError,!api.ok)
    assert.equal(api.version,1)
    return api.ok?api.value:{error:api.error}
  }
  const cancelable=(name,args)=>{
    const id=++serial
    const params={name,arguments:args}
    input.write(JSON.stringify({jsonrpc:'2.0',method:'tools/call',id,params})+'\n')
    return ()=>send('notifications/cancelled',{requestId:id},true)
  }
  return {send,call,cancelable,faults,finish:()=>input.end()}
}
async function run(){
  const env=lab()
  const app=process.platform==='darwin'?'textedit':'notepad'
  try{
    const h=await env.boot('Studio',{lang:'en'})
    const v=await env.boot('Pilot',{lang:'zh',dark:true,focus:true,mcp:true,take:'pipe'})
    const p=v.page
    const status=()=>p.evaluate(async()=>(await desk.mcp('status')).value)
    assert.equal((await status()).available,false)
    assert.equal((await h.page.evaluate(()=>desk.mcp('status'))).value.available,false)
    assert.ok(v.app.process().stdin,'No standard input for the isolated Electron child')
    const parent=await v.app.evaluate(()=>process.ppid)
    assert.equal(parent,win?v.app.process().pid:process.pid)
    const {send,call,cancelable,faults,finish}=pipe(v.app.process())
    assert.equal((await send('tools/list')).error.code,-32002)
    const init=await send('initialize',{protocolVersion:'2025-11-25',capabilities:{},
      clientInfo:{name:'Editor 助手',version:'1'}})
    assert.equal(init.result.protocolVersion,'2025-11-25')
    send('notifications/initialized',{},true)
    await until(async()=>(await status()).available,9000)
    assert.equal((await status()).pid,process.pid)
    assert.equal((await send('tools/list')).result.tools.length,22)
    assert.equal((await call('list_devices')).error,'NOT_ALLOWED')
    const deviceId=await pair(h,v,{inspection:{apps:[app],activate:true,verify:true}})
    const device={deviceId}
    const inspect=()=>call('get_device_status',device)
    const toggle=async on=>v.app.evaluate((_e,on)=>globalThis.labState.allow=on,on)
    assert.ok((await p.evaluate(id=>desk.mcp('approve',{id,minutes:15,scopes:['read','connect']}),deviceId)).error)
    await p.click('#devicePreferences')
    await p.click('#mcpTab')
    await p.selectOption('#mcpDevice',deviceId)
    assert.equal(await p.isEnabled('#mcpInput'),false)
    assert.equal(await p.isEnabled('#mcpFiles'),false)
    await p.check('#mcpInspect');await p.check('#mcpInput')
    await p.selectOption('#mcpMinutes','30')
    await v.shot('10-request')
    await toggle(false)
    const notices=(await v.meta()).notices
    await p.click('#mcpConsent')
    await until(async()=>(await v.meta()).notices>notices)
    assert.equal((await call('list_devices')).error,'NOT_ALLOWED')
    await toggle(true)
    await p.click('#mcpConsent')
    await p.waitForSelector('#mcpRevoke:visible')
    const granted=await status()
    assert.ok(granted.authorized&&granted.seconds<=1800&&granted.seconds>1750)
    assert.deepEqual(granted.scopes,['read','connect','inspect','input'])
    assert.equal((await call('connect_device',device)).error,'BUSY')
    await v.shot('11-granted')
    await p.click('#mcpRevoke')
    await until(async()=>!(await status()).authorized)
    assert.equal((await call('list_devices')).error,'NOT_ALLOWED')
    await p.check('#mcpInspect');await p.check('#mcpInput')
    await p.click('#mcpConsent')
    await p.waitForSelector('#mcpRevoke:visible')
    await p.click('#exitPreferences')
    assert.equal((await call('list_devices')).devices.length,1)
    assert.equal((await call('get_device_status',{deviceId:randomBytes(32).toString('base64url')})).error,'NOT_ALLOWED')
    assert.equal((await call('connect_device',device)).pending,true)
    await v.live()
    await until(async()=>(await inspect()).sessionId)
    const session={...device,sessionId:(await inspect()).sessionId}
    const view=()=>call('get_session_status',session)
    const target=async()=>{const {display,generation}=await view();return {...session,display,generation}}
    assert.equal((await call('connect_device',device)).error,'BUSY')
    assert.equal((await p.evaluate(id=>LumaDeskAgent.get_device_status({deviceId:id}),deviceId)).value.sessionId,null)
    assert.equal((await p.evaluate(s=>LumaDeskAgent.disconnect_device(s),session)).error,'SESSION_CHANGED')
    assert.ok((await p.evaluate(id=>LumaDeskAgent.select(id,2),deviceId)).error)
    assert.equal((await call('get_focused_control',await target())).error,'LOCAL_HANDOFF_REQUIRED')
    assert.equal((await call('select_display',{...session,display:2})).error,'LOCAL_HANDOFF_REQUIRED')
    assert.equal((await view()).display,1)
    assert.equal((await call('find_file',{...await target(),query:'Report',side:'remote'})).error,'NOT_ALLOWED')
    await p.click('#shortcuts')
    await p.click('#useTools')
    await p.waitForSelector('#viewer[data-input-owner=tools][data-feed=live]')
    await require('./agent-target.cjs').ready(view,session)
    const selected=await call('select_display',{...session,display:2})
    assert.ok(selected.presented&&selected.display===2,JSON.stringify(selected))
    const confirmed=await require('./agent-target.cjs').ready(view,session)
    assert.equal(confirmed.generation,selected.generation)
    const bound=await target()
    assert.equal(bound.display,2)
    const checked=await call('get_focused_control',bound)
    assert.ok(checked.focusId,JSON.stringify(checked))
    // Stall only the test main-process IPC boundary, then cancel before
    // permission to write is committed. No OS editor or input is touched.
    await v.app.evaluate(()=>{
      const original=labDirectory.action.bind(labDirectory)
      labDirectory.action=async(op,body)=>{
        if(op==='claim-command'){
          labDirectory.action=original
          await new Promise(done=>{globalThis.resumeClaim=done;labState.claimHeld=true})
        }
        return original(op,body)
      }
    })
    const cancel=cancelable('send_text',{...bound,text:'Must not arrive',focusId:checked.focusId})
    await until(async()=>(await v.meta()).claimHeld)
    cancel()
    await until(()=>v.app.evaluate(()=>[...labDirectory.agentRequests.values()].some(r=>r.task.signal.aborted)))
    await v.app.evaluate(()=>globalThis.resumeClaim())
    await until(()=>v.app.evaluate(()=>labDirectory.agentRequests.size===0))
    assert.equal((await h.meta()).actions,0)
    await wait(110)
    const next=await call('get_focused_control',bound)
    const result=await call('send_text',{...bound,text:'LumaDesk test  确认',focusId:next.focusId})
    assert.ok(result.verified&&result.newFrame,JSON.stringify(result))
    await v.shot('12-tools')
    await v.app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.emit(
      'before-input-event',{preventDefault(){}},{type:'keyDown',code:'F6'}))
    await p.waitForSelector('#viewer[data-feed=local]')
    await until(async()=>!(await status()).authorized)
    assert.equal((await inspect()).error,'NOT_ALLOWED')
    assert.equal((await call('send_text',{...bound,text:'ignored',focusId:checked.focusId})).error,'NOT_ALLOWED')
    assert.equal((await h.meta()).actions,1)
    await p.click('#resume');await v.live()
    assert.equal((await inspect()).error,'NOT_ALLOWED')
    await p.click('#stop')
    await v.home();await h.home();await v.waitOnline()
    for(const stop of ['cancel','render','expire']){
      await v.app.evaluate((_e,stop)=>{labState.mcpNow=stop==='render'?1000:null},stop)
      await p.click('#devicePreferences')
      await p.click('#mcpTab')
      await p.selectOption('#mcpDevice',deviceId)
      await p.click('#mcpConsent')
      await p.waitForSelector('#mcpRevoke:visible')
      await p.click('#exitPreferences')
      assert.ok((await call('connect_device',device)).pending)
      await v.live()
      await until(async()=>(await inspect()).sessionId)
      const current={...device,sessionId:(await inspect()).sessionId}
      await p.click('#shortcuts');await p.click('#useTools')
      await p.waitForSelector('#viewer[data-input-owner=tools][data-feed=live]')
      const active=await require('./agent-target.cjs').ready(()=>call('get_session_status',current),current)
      const other=active.display===1?2:1
      await p.evaluate(stop=>{
        const original=Surfaces.request
        window.routePackets=[]
        window.lateRender=false
        window.finishPark=null
        Surfaces.request=async(s,item)=>{
          Surfaces.request=(next,display,allowed)=>{
            Surfaces.request=original
            if(stop==='render'){
              // Deliberately block this isolated synthetic renderer between
              // receiving attach confirmation and sending the next packet.
              const start=performance.now()
              while(performance.now()-start<360){}
              window.lateRender=true
            }
            return original(next,display,allowed)
          }
          const send=s.ordered.send.bind(s.ordered)
          s.ordered.send=raw=>{
            if(typeof raw==='string' && raw.includes('"select"')){
              const event=JSON.parse(raw)
              if(event.type==='select')routePackets.push(event.slot)
            }
            return send(raw)
          }
          await original(s,item)
          if(item===null)await new Promise(done=>{window.finishPark=done})
        }
      },stop)
      const changed={...current,display:other}
      const cancelSwitch=stop==='cancel'?cancelable('select_display',changed):null
      const expired=stop!=='cancel'?call('select_display',changed):null
      await p.waitForFunction(()=>!!window.finishPark)
      if(cancelSwitch){
        cancelSwitch()
        await until(()=>v.app.evaluate(()=>[...labDirectory.agentRequests.values()].some(r=>r.task.signal.aborted)))
      }else if(stop==='render'){
        await v.app.evaluate(()=>{labState.mcpNow=900800})
      }else{
        await v.app.evaluate(()=>{labState.mcpAdvance=16*60*1000})
      }
      await p.evaluate(()=>window.finishPark())
      if(expired)assert.equal((await expired).error,'UNCONFIRMED')
      await until(async()=>!(await status()).authorized)
      await wait(150)
      assert.deepEqual(await p.evaluate(()=>window.routePackets),[null],stop)
      assert.equal((await h.meta()).actions,1)
      if(stop==='render')assert.ok(await p.evaluate(()=>window.lateRender))
      if(stop!=='expire'){
        await p.waitForSelector('#viewer[data-feed=local] #resume')
        await p.click('#resume')
        await v.live()
        assert.deepEqual(await p.evaluate(()=>window.routePackets),[null,active.display])
        await p.click('#stop')
      }
      await v.home();await h.home();await v.waitOnline()
    }
    await p.click('#language');await p.emulateMedia({colorScheme:'light'})
    await p.click('#devicePreferences')
    await p.click('#mcpTab')
    await p.selectOption('#mcpDevice',deviceId)
    await v.shot('13-en')
    assert.equal(await p.isChecked('#mcpInput'),false)
    await p.click('#mcpConsent')
    await p.waitForSelector('#mcpRevoke:visible')
    await p.click('#exitPreferences')
    assert.ok((await call('connect_device',device)).pending)
    await v.live()
    assert.equal((await call('get_focused_control',await target())).error,'NOT_ALLOWED')
    finish()
    await until(async()=>!(await status()).available)
    await h.home()
    await wait(100)
    assert.deepEqual(h.errors.concat(v.errors,faults),[])
    console.log('MCP stdio checked: inherited streams, identity, native denial, scopes, one call, origin isolation, guarded text, F6 and EOF')
  }catch(e){await dump(env.apps.values());throw e}
  finally{await env.cleanup();cp.spawn=spawn}
}
run().catch(e=>{console.error(e.stack?.slice(0,950));process.exitCode=1})
