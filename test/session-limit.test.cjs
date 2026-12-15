'use strict'
const assert=require('node:assert/strict')
const {test}=require('node:test')
const {sessionLimit,callLimit,idleLimit,warning}=require('../src/session-limit.cjs')
function fixture(control=true,allowContinue=true){
  let now=0
  const messages=[],expired=[]
  const lease=sessionLimit({control,allowContinue,clock:()=>now,signal:s=>messages.push(s),expire:reason=>expired.push(reason)})
  return {lease,messages,expired,at(value){now=value;return lease.tick()}}
}
test('file traffic and network heartbeats never silently reset idle or lifetime limits',()=>{
  const f=fixture()
  f.at(0);f.at(idleLimit-warning-1)
  assert.ok(!f.messages.some(Boolean))
  f.at(idleLimit-warning)
  assert.equal(f.messages.at(-1).seconds,120)
  assert.equal(f.lease.acknowledge('invalid'),false)
  f.at(idleLimit-1)
  const token=f.messages.at(-1).token
  assert.equal(f.at(idleLimit),false)
  assert.equal(f.lease.acknowledge(token),false)
  assert.equal(f.lease.touch(),false)
  assert.deepEqual(f.expired,['idle'])
})
test('a local action can extend idle time exactly once per request and never beyond four hours',()=>{
  const f=fixture()
  f.at(idleLimit-warning)
  const {token}=f.messages.at(-1)
  assert.ok(f.lease.acknowledge(token))
  assert.equal(f.messages.at(-1),null)
  assert.equal(f.lease.acknowledge(token),false)
  for(let i=2;i<=8;i++){
    assert.ok(f.at(i*(idleLimit-warning)))
    assert.ok(f.lease.touch())
  }
  assert.ok(f.at(callLimit-warning))
  assert.ok(f.messages.at(-1).hard)
  assert.equal(f.lease.acknowledge(token),false)
  assert.equal(f.at(callLimit),false)
  assert.deepEqual(f.expired,['limit'])
})
test('view-only and old clients cannot extend a call, a closed session cannot issue a new prompt',()=>{
  const v=fixture(false,true)
  assert.ok(v.at(idleLimit))
  v.at(callLimit-warning)
  assert.equal(v.messages.at(-1).token,null)
  assert.equal(v.lease.acknowledge(null),false)
  const old=fixture(true,false)
  old.at(idleLimit-warning)
  assert.equal(old.messages.at(-1).token,undefined)
  old.lease.close()
  assert.equal(old.at(idleLimit),false)
  assert.equal(old.expired.length,0)
})
