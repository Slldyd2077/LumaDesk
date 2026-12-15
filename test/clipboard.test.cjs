'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const P=require('../ui/exchange-policy.js')
const {createClipboard,clipboardIO,fingerprint}=require('../src/clipboard.cjs')
const {clean}=require('../ui/stats.js')
test('clipboard starts closed, requires opposite directional grants and treats images independently',()=>{
  assert.deepEqual(P.grant(),{mode:'off',automatic:false})
  for(const raw of [{mode:'media'},{mode:'all',automatic:true},{mode:'send',automatic:1},{mode:'off',automatic:true}]){
    assert.deepEqual(P.grant(raw),P.grant())
  }
  assert.deepEqual(P.directions('send','send'),{push:false,pull:false,images:false})
  assert.deepEqual(P.directions('receive','send'),{push:false,pull:true,images:false})
  assert.deepEqual(P.directions('media','text'),{push:true,pull:true,images:false})
  assert.ok(P.directions('media','media').images)
  assert.ok(!P.permits('off','read','text'))
  assert.ok(!P.permits('send','write','text'))
  assert.ok(!P.permits('receive','read','text'))
  assert.ok(!P.permits('media','write','html'))
})
test('the clipboard gate checks identity, slot, generation, liveness, automatic mode and integrity',()=>{
  let value='Hello',reads=0,writes=0
  const gate=createClipboard(()=>clipboardIO({
    availableFormats:()=>['text/plain'],readText(){reads++;return value},writeText(s){writes++;value=s}
  }))
  const state={slot:1,generation:5,token:'current',policy:{mode:'text',automatic:false}}
  gate.setViewer(state)
  const scope={online:true,viewerRoute:true}
  const v='LumaDesk test  中文输入测试\n\n  AaBbCc 🌞'
  const bytes=Buffer.from(v)
  const command={...state,op:'write',kind:'text',bytes,hash:fingerprint('text',bytes)}
  for(const bad of [{slot:3},{generation:4},{token:'previous'},{automatic:true},{hash:'bad'},{kind:'png'}]){
    assert.ok(gate.perform(scope,{...command,...bad}).error)
  }
  assert.ok(gate.perform({...scope,online:false},command).error)
  assert.equal(writes+reads,0)
  assert.equal(gate.perform(scope,command).saved,true)
  assert.equal(value,v)
  state.policy.automatic=true
  assert.ok(gate.perform(scope,{...command,op:'read',automatic:true}).unchanged)
  gate.setViewer(null)
  assert.ok(gate.perform(scope,command).error)
  assert.equal(writes,1)
  assert.deepEqual(clean({...command,clipboard:v,text:v}),{})
})
test('sensitive formats and malformed or long values are rejected before sharing',()=>{
  const io=clipboardIO({availableFormats:()=>['text/plain','org.nspasteboard.ConcealedType'],
    readText(){assert.fail('Protected data was read')}})
  assert.equal(io.read('text').error,'sensitive')
  for(const s of ['lumadesk://pair/#example','-----BEGIN PRIVATE KEY-----','password=sample','api_key: secret',
    'a'.repeat(1048577),'a\0b','\ud800'])assert.equal(P.safeText(s),false)
  assert.equal(P.pngSize(new Uint8Array(40)),null)
  assert.ok(P.safeText('D:\\项目文件\\测试版本 02\\说明.txt'))
})
