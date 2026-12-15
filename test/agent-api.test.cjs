'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {list,operations,validate,api}=require('../src/agent/tools.cjs')
const {randomBytes}=require('node:crypto')
const token=()=>randomBytes(32).toString('base64url')
const deviceId=token(),sessionId=token()
const target={deviceId,sessionId,display:1,generation:2}
test('all 22 named tools have closed schemas and reject owner and ambient authority fields',()=>{
  assert.equal(list().length,22)
  for(const op of list()){
    assert.equal(op.inputSchema.additionalProperties,false)
    for(const name of ['origin','password','root','grant','url','path','approve','force','overwrite','command']){
      assert.ok(!Object.hasOwn(op.inputSchema.properties,name))
      assert.throws(()=>validate(op.name,{[name]:'unexpected'}))
    }
  }
  for(const name of ['open_terminal','grant_device','approve','file_read','clipboard','__proto__','constructor'])
    assert.throws(()=>validate(name,{}))
  assert.equal(validate('get_session_status',{deviceId,sessionId}),'read')
  for(const missing of ['sessionId','generation','display','deviceId']){
    const req={...target,shortcut:'copy',focusId:token()}
    delete req[missing]
    assert.throws(()=>validate('send_shortcut',req))
  }
  for(const text of ['x'.repeat(4097),'bad\0','\udfff'])
    assert.throws(()=>validate('send_text',{...target,focusId:token(),text}))
  assert.throws(()=>validate('send_shortcut',{...target,focusId:token(),shortcut:'shell'}))
  assert.throws(()=>validate('find_file',{...target,side:'remote',query:'../private'}))
  assert.equal(validate('find_file',{...target,side:'remote',query:'项目.txt'}),'find')
  assert.ok(!Object.hasOwn(operations,'paste_text'))
})
function fixture(){
  const scope={agent:true,screens:[{slot:1,label:'Office',width:960,height:540,scale:100}],
    control:true,transfer:true,find:true}
  const row={id:deviceId,role:'guest',local:'self',grant:{host:{scope},guest:{}},name:'Office'}
  const call={id:sessionId,active:true,row,host:false,origin:'agent'}
  const devices={directory:{sessions:new Map([[deviceId,call]])},
    agent:async op=>{
      if(op==='list')return [{...row,name:'Office',remote:scope,session:sessionId,online:true,status:'connected',server:'private',fingerprint:'check'}]
      if(op==='disconnect')return {disconnected:true}
      throw Error('invalid')
    },
    forward:async()=>({success:true,secret:'sample',encodedFps:42})}
  return {devices,scope,row,call,tools:api(devices)}
}
test('the active grant, origin, direction and client identity are all checked again',async()=>{
  const {tools,call,scope,devices}=fixture()
  const {value}=await tools.run('list_devices',{})
  assert.equal(value.devices[0].deviceId,deviceId)
  assert.equal(value.devices[0].server,undefined)
  assert.equal(value.devices[0].grant,undefined)
  const s={deviceId,sessionId}
  const info=await tools.run('get_diagnostics',s)
  assert.deepEqual(info.value,{sample:{encodedFps:42}})
  assert.equal((await tools.run('get_foreground_application',target)).error,'NOT_ALLOWED')
  assert.equal((await tools.run('send_text',{...target,focusId:token(),text:'ok'})).error,'NOT_ALLOWED')
  for(const bad of [{active:false},{host:true},{origin:'ui'},{id:token()}]){
    devices.directory.sessions.set(deviceId,{...call,...bad})
    assert.equal((await tools.run('disconnect_device',s)).error,'SESSION_CHANGED')
  }
  devices.directory.sessions.set(deviceId,call)
  const remote={deviceId,sessionId,key:'client',active:true,scopes:new Set(['read'])}
  assert.equal((await tools.run('disconnect_device',s,remote)).error,'NOT_ALLOWED')
  scope.transfer=false
  assert.equal((await tools.run('send_file',{...target,fileId:token()})).error,'NOT_ALLOWED')
  devices.forward=async()=>{devices.directory.sessions.clear();return {success:true}}
  assert.equal((await tools.run('get_session_status',s)).error,'SESSION_CHANGED')
  assert.equal((await tools.run('list_devices',{}, {...remote,active:false})).error,'NOT_ALLOWED')
})

test('revoking a caller while its device list is pending prevents disclosure',async()=>{
  const {tools,devices}=fixture()
  const caller={deviceId,active:true,scopes:new Set(['read'])}
  const list=devices.agent
  devices.agent=async(...args)=>{const rows=await list(...args);caller.active=false;return rows}
  const reply=await tools.run('list_devices',{},caller)
  assert.equal(reply.error,'NOT_ALLOWED')
  assert.equal(reply.value,undefined)
})
