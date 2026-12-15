'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {setTimeout:delay}=require('node:timers/promises')
globalThis.Luma=require('../ui/protocol.js')
const R=require('../ui/recovery.js')

function links({intercept=(_,m)=>m,sameKey=true,allow=()=>true,ttl=1000}={}){
  const secret=Luma.random(32)
  const events=[]
  const peers={}
  const packets=[]
  for(const role of ['viewer','host']){
    const other=role==='host'?'viewer':'host'
    peers[role]=R.create({role,slot:()=>1,generation:()=>7,binding:'synthetic',
      key:R.key(sameKey||role==='viewer'?secret:Luma.random(32)),connected:()=>true,
      allow:()=>allow(role),freeze:async()=>events.push(role+' stop'),ready:async()=>events.push(role+' verified'),
      fail:()=>events.push(role+' failed'),ttl,
      send:m=>{
        packets.push({role,...m})
        const candidate=intercept(role,m)
        if(candidate)queueMicrotask(()=>peers[other].receive(candidate))
      }})
  }
  return {peers,events,packets,stop:()=>Object.values(peers).forEach(p=>p.stop())}
}
async function waitFor(fn){
  const end=performance.now()+2200
  while(!fn()&&performance.now()<end)await delay(8)
  assert.ok(fn())
}
test('recovery requires both roles, fresh secrets, the previous slot and the current epoch',async t=>{
  const p=links();t.after(p.stop)
  p.peers.viewer.start()
  await waitFor(()=>p.events.includes('viewer verified'))
  assert.deepEqual(p.events,['viewer stop','host stop','host verified','viewer verified'])
  const wrong=links({sameKey:false});t.after(wrong.stop)
  wrong.peers.host.start()
  await waitFor(()=>wrong.events.some(x=>x.endsWith('failed')))
  assert.ok(!wrong.events.some(x=>x.endsWith('verified')))
  const old=p.packets.find(x=>x.op==='proof')
  const again=links({intercept:(role,m)=>role==='viewer'&&m.op==='proof'?{...m,proof:old.proof}:m})
  t.after(again.stop)
  again.peers.viewer.start()
  await waitFor(()=>again.events.includes('host failed'))
  assert.ok(!again.events.some(x=>x.endsWith('verified')))
})
test('a paused grant, a changed target or a silent connection never restore input',async t=>{
  for(const input of [
    {allow:role=>role!=='host'},
    {intercept:(_r,m)=>({...m,slot:2})},
    {intercept:(_r,m)=>({...m,generation:6})},
    {intercept:()=>null}
  ]){
    const p=links({...input,ttl:90});t.after(p.stop)
    p.peers.viewer.start()
    await waitFor(()=>p.events.some(x=>x.endsWith('failed')))
    assert.ok(!p.events.some(x=>x.endsWith('verified')))
  }
})
test('closing while authorization is pending invalidates its completion',async()=>{
  let resume
  const wait=new Promise(resolve=>{resume=resolve})
  const p=links({allow:()=>wait})
  p.peers.host.start()
  await waitFor(()=>p.events.length===2)
  p.stop();resume(true)
  await delay(35)
  assert.ok(!p.events.some(x=>x.endsWith('verified')))
})
