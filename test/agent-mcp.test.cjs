'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {PassThrough}=require('node:stream')
const {setImmediate:yieldTurn}=require('node:timers/promises')
const {randomBytes}=require('node:crypto')
const {serve}=require('../src/agent/stdio.cjs')
const {connector,credential,inherited}=require('../src/agent/local.cjs')
const {api}=require('../src/agent/tools.cjs')
const id=()=>randomBytes(32).toString('base64url')
const record=(method,params={},id)=>JSON.stringify({jsonrpc:'2.0',method,params,id})+'\n'
const handshake=record('initialize',{protocolVersion:'2025-11-25',clientInfo:{name:'Editor\u202e 客户端'}},1)+record('notifications/initialized')
function transport(call){
  const input=new PassThrough(),output=new PassThrough(),replies=[]
  const box={name:'',ended:0,input,output,replies}
  output.on('data',raw=>replies.push(JSON.parse(raw)))
  box.server=serve({input,output,version:'0.8.0',hello:name=>box.name=name,call,ended:()=>box.ended++})
  return box
}
test('MCP frames UTF-8 lines, rejects replays and malformed requests and never leaks exceptions',async()=>{
  const t=transport(async()=>{throw Error('private')})
  t.input.write(record('tools/list',{},0))
  for(const byte of Buffer.from(handshake))t.input.write(Buffer.of(byte))
  t.input.write(record('tools/list',{},2)+record('tools/list',{},2)+record('not-available',{},3))
  t.input.write(Buffer.of(0xc1,0x80,10))
  t.input.write(record('tools/call',{name:'list_devices'},'four'))
  await yieldTurn()
  assert.equal(t.name,'Editor 客户端')
  assert.deepEqual(t.replies.map(v=>v.error?.code||v.result?.tools?.length||v.id),[-32002,1,22,-32600,-32601,-32700,-32603])
  assert.ok(!JSON.stringify(t.replies).includes('private'))
  t.input.end()
  await yieldTurn()
  t.server.close()
  assert.equal(t.ended,1)
})
test('MCP backpressure, oversized frames and cancellation all stay bounded',async()=>{
  const tasks=[]
  const t=transport(()=>new Promise(done=>tasks.push(done)))
  t.input.write(handshake)
  for(let i=2;i<=7;i++){
    t.input.write(record('tools/call',{name:'get_frame_status'},i))
    t.input.write(record('notifications/cancelled',{requestId:i}))
  }
  t.input.write(record('tools/call',{name:'get_frame_status'},8))
  assert.equal(tasks.length,6)
  assert.equal(t.replies.at(-1).error.code,-32001)
  for(const finish of tasks)finish({ok:true})
  await yieldTurn()
  assert.equal(t.replies.length,2)
  t.input.write(Buffer.alloc(65536,123));t.input.write('1\n')
  assert.equal(t.ended,1)
  const flood=transport()
  flood.input.write('not JSON\n'.repeat(81))
  assert.equal(flood.ended,1)
  const blocked=transport()
  blocked.output.pause()
  blocked.input.write(handshake)
  for(let i=2;i<300&&!blocked.ended;i++)blocked.input.write(record('tools/list',{},i))
  assert.equal(blocked.ended,1)
  assert.equal(inherited({isTTY:true,fd:1}),false)
  assert.equal(inherited({}),false)
  const fs=require('node:fs'),fd=fs.openSync(__filename,'r')
  try{assert.equal(inherited({fd}),false)}finally{fs.closeSync(fd)}
})
function sandbox(){
  const input=new PassThrough(),output=new PassThrough()
  const row={role:'guest',id:id(),grantId:id(),grant:{guest:{},host:{scope:{agent:true,control:true,inspection:{},find:true,transfer:true,screens:[]}}}}
  const opts={now:1,locked:false,visible:true,focused:true,accept:true,alive:true,
    identity:{pid:55,path:'/approved/Editor',display:'Editor',start:'1'},stops:0}
  const d={
    rows:new Map([[row.id,row]]),pending:new Map(),sessions:new Map(),
    record:key=>d.rows.get(key),snapshot:()=>({fingerprint:'ABCD',name:'Spruce'}),
    stop:r=>{opts.stops++;d.sessions.delete(r.id);d.pending.delete(r.id)}
  }
  const devices={directory:d,agent:async(op,key,_slot,c)=>{
    if(op==='list'){
      if(opts.beforeRead)await opts.beforeRead()
      return [{id:row.id,online:true,canConnect:true,remote:row.grant.host.scope},
        {id:id(),name:'withheld'}]
    }
    if(op==='connect'){
      d.pending.set(row.id,{row,clientKey:c.key})
      return {connecting:true}
    }
    throw Error('invalid')
  }}
  const pipe=connector({devices,version:'0.8.0',tools:api(devices),now:()=>opts.now,inherited:()=>true,
    notify:()=>{},identity:async()=>opts.identity,alive:()=>opts.alive,locked:()=>opts.locked,visible:()=>opts.visible,
    foreground:()=>opts.focused,idle:()=>!d.sessions.size&&!d.pending.size,canDial:()=>true,
    confirm:async x=>{opts.prompt=x.detail;if(opts.prompting)opts.prompting();return opts.accept}})
  pipe.start(input,output)
  input.write(handshake)
  const device={deviceId:row.id}
  const grant=(more=[])=>pipe.approve({id:row.id,minutes:15,scopes:['read','connect',...more]})
  const launch=()=>{
    const s={row,clientKey:d.pending.get(row.id).clientKey,origin:'agent',active:true,id:id()}
    d.sessions.set(row.id,s);d.pending.clear()
    pipe.bind(s)
    return s
  }
  return {pipe,row,device,d,opts,input,grant,launch,devices}
}
test('local permission is explicit and narrower than the existing independent agent grant',async()=>{
  const {pipe,grant,row,opts}=sandbox()
  await yieldTurn()
  assert.equal((await pipe.call('list_devices',{})).error,'NOT_ALLOWED')
  assert.ok(!pipe.state().authorized)
  for(const scopes of [['input'],['transfer'],['read'],['admin'],['terminal'],['clipboard']])
    await assert.rejects(grant(scopes),/scope/)
  for(const minutes of [0,1,90,Infinity,'15'])
    assert.throws(()=>credential({device:row,requested:['read','connect'],now:0,minutes}))
  row.grant.host.scope.agent=false
  await assert.rejects(grant(),/agent/)
  row.grant.host.scope.agent=true
  opts.accept=false
  await assert.rejects(grant(),/canceled/)
  opts.accept=true
  opts.prompting=()=>opts.identity={...opts.identity,start:'2'}
  await assert.rejects(grant(),/canceled/)
  assert.ok(opts.prompt.includes('/approved/Editor'))
  assert.equal(pipe.state().authorized,false)
  pipe.close()
})
test('abort during native review, lock, hidden app, expiry, device change, and EOF discard access',async()=>{
  for(const key of ['locked','visible','alive','revoked','paused','keyError','grantId','now','eof']){
    const {pipe,grant,device,row,opts,launch,input}=sandbox()
    await yieldTurn()
    await grant(['find'])
    assert.equal((await pipe.call('list_devices',{})).value.devices.length,1)
    assert.equal((await pipe.call('find_file',{side:'local'})).error,'NOT_ALLOWED')
    assert.equal((await pipe.call('get_focused_control',{})).error,'NOT_ALLOWED')
    const attempts=await Promise.all([pipe.call('connect_device',device),pipe.call('connect_device',device)])
    assert.ok(attempts[0].ok)
    assert.equal(attempts[1].error,'BUSY')
    launch()
    assert.equal(pipe.state().connected,true)
    if(key==='eof'){input.end();await yieldTurn()}
    else if(key==='grantId')row.grantId=id()
    else if(key==='now')opts.now+=900000
    else if(['visible','alive'].includes(key))opts[key]=false
    else if(key==='locked')opts.locked=true
    else row[key]=true
    assert.equal((await pipe.call('list_devices',{})).error,'NOT_ALLOWED',key)
    assert.equal(opts.stops,1,key)
    assert.ok(!pipe.state().authorized)
    pipe.close()
  }
  const {pipe,opts,grant}=sandbox()
  await yieldTurn()
  opts.prompting=()=>pipe.close()
  await assert.rejects(grant(),/canceled/)
  assert.ok(!pipe.state().authorized)
})
test('expiry while awaiting a call, declined dialing, takeover and unrelated sessions stay isolated',async()=>{
  for(const action of ['expires','rejected','foreign','local']){
    const {d,pipe,row,device,opts,grant,launch}=sandbox()
    await yieldTurn()
    await grant()
    if(action==='expires'){
      opts.beforeRead=()=>opts.now+=900000
      assert.equal((await pipe.call('connect_device',device)).error,'NOT_ALLOWED')
      assert.equal(d.pending.size,0)
    }else{
      await pipe.call('connect_device',device)
      if(action==='rejected')d.pending.clear()
      else{
        const s=launch()
        if(action==='foreign')s.clientKey=id()
        else pipe.local(s.id)
      }
      assert.equal((await pipe.call('list_devices',{})).error,'NOT_ALLOWED')
      assert.equal(opts.stops,0)
      if(action!=='rejected')assert.ok(d.sessions.has(row.id))
    }
    pipe.close()
  }
})

test('canceling in the same inherited chunk prevents dialing, even before list resolves',async()=>{
  const {pipe,input,grant,device,d}=sandbox()
  await yieldTurn()
  await grant()
  input.write(record('tools/call',{name:'connect_device',arguments:device},7)+
    record('notifications/cancelled',{requestId:7}))
  await yieldTurn()
  assert.equal(d.pending.size,0)
  assert.equal(pipe.state().authorized,true)
  assert.equal((await pipe.call('connect_device',device)).value.pending,true)
  pipe.close()
})
test('a delayed renderer cannot spend an expired lease, replay a claim, or retry an uncertain post',async()=>{
  const {DesktopDevices}=require('../src/devices/runtime.cjs')
  for(const action of ['expiry','abort','after','once','near']){
    const {devices,pipe,opts,grant,row,device,launch}=sandbox()
    await yieldTurn()
    await grant(['inspect','input'])
    await pipe.call('connect_device',device)
    const session=launch()
    const signal=new AbortController()
    row.grant.host.scope.screens=[{slot:1}]
    let message,posted=0,canceled=false
    const runtime=Object.assign(Object.create(DesktopDevices.prototype),{
      directory:devices.directory,agentRequests:new Map(),
      io:{locked:()=>false,send:m=>{if(m.type==='agent')message=m;else if(m.type==='cancel-command')canceled=true}}
    })
    devices.forward=runtime.forward.bind(runtime)
    if(action==='near')opts.now=899991
    const pending=pipe.call('send_text',{...device,sessionId:session.id,display:1,generation:1,
      focusId:id(),text:'test'},signal.signal)
    await yieldTurn()
    assert.ok(message.guarded)
    const claim=()=>runtime.action('claim-command',{id:message.id,key:message.key})
    assert.equal(await runtime.action('claim-command',{id:id(),key:message.key}),false)
    if(action==='near')assert.ok(message.deadline<=Date.now()+11)
    if(action==='expiry')opts.now+=900050
    if(action==='abort')signal.abort()
    const ticket=await claim()
    if(ticket){
      posted++
      assert.equal(await claim(),false)
      if(action==='after')opts.now+=900010
    }
    runtime.answer({key:message.key,result:ticket?{posted:true}:{error:'canceled'}})
    const response=await pending
    if(action==='after')assert.equal(response.error,'UNCONFIRMED')
    else if(action==='once')assert.ok(response.ok)
    else assert.ok(!response.ok)
    assert.equal(posted,['once','after'].includes(action)?1:0)
    assert.equal(canceled,action==='abort')
    assert.equal(await claim(),false)
    pipe.close()
  }
})
