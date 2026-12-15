'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {hostClipboard}=require('../src/clipboard-consent.cjs')
const {createClipboard,clipboardIO}=require('../src/clipboard.cjs')
const {routeInputs}=require('../src/displays.cjs')
const {setImmediate:next}=require('node:timers/promises')

async function fixture(automatic=false){
  let now=1000,seen,reads=0,open=0,current=true
  const owner={token:'session',slot:1,generation:2,policy:{mode:'send',automatic}}
  const request={token:'session',slot:1,generation:2,op:'read',kind:'text',automatic:false}
  const gate=createClipboard(()=>({read:kind=>{reads++;return {kind,bytes:Buffer.from('two words')}}}))
  const route=routeInputs({grants:[{slot:1},{slot:2}],control:true,open:()=>{
    open++;return {send:()=>true,close:async()=>{open--}}
  }})
  await route.select(1,2)
  const access=hostClipboard({owner,gate,route,now:()=>now,valid:()=>current,notify:s=>{seen=s}})
  const set=sync=>access.mode({...request,policy:{mode:'receive',automatic:sync}})
  set(false)
  return {access,owner,gate,request,route,set,advance:ms=>{now+=ms},expire:()=>{current=false},
    state:()=>seen,reads:()=>reads,open:()=>open}
}
test('repeated nonautomatic requests cannot pull host data without a separate one-use local decision',async()=>{
  const f=await fixture()
  assert.equal(f.gate.perform({owner:f.owner,online:true},f.request).error,'permission')
  const result=f.access.perform(f.request)
  await next()
  const id=f.state().ask.id
  assert.equal(f.open(),0)
  assert.equal(f.route.send({...f.request,type:'button'}),false)
  assert.equal(f.access.allow(id),false)
  for(let n=0;n<11;n++){
    f.advance(200)
    assert.equal((await f.access.perform(f.request)).error,'busy')
  }
  assert.equal(f.reads(),0)
  assert.equal(f.access.allow('wrong'),false)
  assert.equal(f.access.allow(id),true)
  assert.equal(f.access.allow(id),false)
  assert.equal((await result).bytes.toString(),'two words')
  assert.equal(f.reads(),1)
  assert.equal(f.open(),1)
  assert.equal(f.state().reads,1)
  assert.equal((await f.access.perform(f.request)).error,'busy')
  f.set(true)
  assert.equal(f.state().automatic,false)
  assert.ok((await f.access.perform({...f.request,automatic:true})).error)
  f.advance(4000)
  const second=f.access.perform(f.request)
  await next()
  assert.notEqual(f.state().ask.id,id)
  f.access.decline()
  assert.ok((await second).error)
  assert.equal(f.reads(),1)
})
test('decline, screen change, disabling, lock and session closure invalidate every pending request',async()=>{
  for(const action of ['decline','switch','close','change','lock','timeout']){
    const f=await fixture()
    const result=f.access.perform(f.request)
    await next()
    const id=f.state().ask.id
    f.advance(600)
    if(action==='decline')f.access.decline()
    if(action==='change')f.set(false)
    if(action==='close')f.access.close()
    if(action==='lock')f.expire()
    if(action==='timeout')f.advance(20000)
    if(action==='switch'){
      f.access.reset()
      await f.route.select(2,3)
      assert.equal(f.route.matches(1,2),false)
    }
    assert.equal(f.access.allow(id),false)
    f.access.reset()
    assert.ok((await result).error)
    assert.equal(f.reads(),0)
    assert.equal(f.open(),1)
    await f.route.close()
  }
})
test('only a matching automatic grant and actual activation can sync, unchanged data stays in main',async()=>{
  const f=await fixture(true)
  const auto={...f.request,automatic:true}
  assert.ok((await f.access.perform(auto)).error)
  f.set(true)
  assert.equal(f.state().automatic,true)
  assert.ok((await f.access.perform(auto)).bytes)
  f.owner.last={}
  const same=await f.access.perform(auto)
  assert.ok(same.unchanged && !same.bytes)
  f.access.close()
  assert.equal(f.state().mode,'off')
  assert.ok((await f.access.perform(auto)).error)
})
test('declared private formats also protect the existing clipboard from replacement',()=>{
  const clip=clipboardIO({availableFormats:()=>['text/plain'],has:f=>f.includes('TransientType'),
    writeText(){assert.fail('protected clipboard was replaced')}})
  assert.equal(clip.write('text',Buffer.from('trial')).error,'sensitive')
})
