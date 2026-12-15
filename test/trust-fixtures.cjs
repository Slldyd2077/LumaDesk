'use strict'
// Test-only adapter. No system vault, user profile or real device identity.
const {join}=require('node:path')
const {tmpdir}=require('node:os')
const fs=require('node:fs')
const {setTimeout:delay}=require('node:timers/promises')
const {DeviceStore}=require('../src/devices/store.cjs')
const C=require('../src/devices/crypto.cjs')
const {Pair}=require('../src/devices/grant.cjs')
const {Directory}=require('../src/devices/directory.cjs')
const {open:openTransport}=require('../src/devices/transport.cjs')
function newGrantStore(){
  const items=new Map()
  return {set:(id,value)=>items.set(id,Buffer.from(value)),read:ids=>new Map(ids.map(id=>[id,items.get(id)])),
    remove:id=>items.delete(id)}
}
function vault(key=C.nonce()){
  const bytes=Buffer.from(key,'base64url')
  return {grants:newGrantStore(),protect:async v=>C.seal(bytes,'test-vault',v),recover:async v=>C.open(bytes,'test-vault',v)}
}
const screen={slot:1,label:'Panel',width:1920,height:1080,scale:100,key:C.nonce()}
const rights=(options={})=>({screens:[screen],control:false,find:false,transfer:false,agent:false,folder:null,...options})
function exchange(left,right,{server='lan',allow=rights(),reverse=null,name='Desk',platform='win32',at=Date.now,initial}={}){
  const binding=C.nonce()
  const build=(d,role)=>new Pair({identity:d.store.identity,role,binding,server,version:'0.5.0',
    platform:role==='host'?platform:'darwin',now:at,expires:at()+240000})
  const a=build(left,'host'),b=build(right,'guest')
  const l=a.propose({name,type:'desktop',rights:allow})
  const r=b.propose({name:'Viewer',type:'macbook',rights:reverse})
  if(initial)return [a,b,l,r]
  a.lock(r);b.lock(l)
  const leftCard=a.reveal(),rightCard=b.reveal()
  a.receive(rightCard);b.receive(leftCard)
  const ra=a.review(),rb=b.review()
  const one=a.approve(rb.code),two=b.approve(ra.code)
  a.accept(two);b.accept(one)
  return [a,b]
}
async function pair(a,b,opts){
  const [l,r]=exchange(a,b,opts)
  return [await a.commit(l,()=>true),await b.commit(r,()=>true)]
}
async function until(check,timeout=5500){
  const end=Date.now()+timeout
  do{if(await check())return;await delay(20)}while(Date.now()<end)
  throw Error('Timed out')
}
function wire(){
  const map=new Map()
  const state={packets:[],service:true}
  Object.assign(state,{
    open(opts){
      const id=C.pub(opts.sign)
      map.set(id,opts)
      if(state.service)opts.onReady()
      else opts.onClose()
      return {send(to,msg){
        if(!state.service)return false
        if(state.packets.length<200)state.packets.push(msg)
        if(!state.drop)queueMicrotask(()=>map.get(to)?.onMessage(msg))
        return true
      },close(){if(map.get(id)===opts)map.delete(id);opts.onClose()}}
    },
    lose(){state.service=false;for(const ch of map.values())ch.onClose();map.clear()},
    inject(to,msg){map.get(to)?.onMessage(msg)}
  })
  return state
}
function harness(config={}){
  const root=fs.mkdtempSync(join(tmpdir(),'lumadesk-directory-'))
  const network=config.wire||wire(),stores=new Map(),devices=new Map()
  const started=[],ended=[]
  const opts={open:network.open,...config}
  async function boot(name,override={}){
    if(devices.has(name))shut(name)
    if(!stores.has(name))stores.set(name,vault())
    const store=new DeviceStore(join(root,name),stores.get(name))
    const context={address:'127.0.0.1',online:true}
    const device=new Directory({store,network:()=>context,...opts,start:spec=>started.push({name,spec}),
      end:(s,why)=>ended.push([name,s.id,why]),...override})
    device.context=context
    devices.set(name,device)
    await device.load()
    return device
  }
  function shut(name){
    const s=devices.get(name)
    devices.delete(name)
    s?.close()
  }
  function close(){
    for(const name of [...devices.keys()])shut(name)
    fs.rmSync(root,{recursive:true,force:true,maxRetries:4})
  }
  return {root,boot,shut,close,started,ended,network,stores,devices}
}
module.exports={vault,screen,rights,exchange,pair,until,wire,harness,openTransport}
