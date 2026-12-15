'use strict'

const test=require('node:test')
const assert=require('node:assert/strict')
const {randomBytes}=require('node:crypto')
const {spawnSync}=require('node:child_process')
const {Authority,offerTTL,challengeTTL}=require('../review/devices/authority.cjs')
const {Simulator,virtualDevices}=require('../review/devices/simulator.cjs')
const {MemoryVault}=require('../review/devices/vault.cjs')

function fixture(hostIndex=1,grants={}) {
  let time=100000
  const now=()=>time
  const v=new MemoryVault(),h=new MemoryVault()
  const hostInfo=virtualDevices[hostIndex],viewerInfo=virtualDevices[1-hostIndex]
  const make=(info,vault)=>new Authority({...info,vault,now})
  const viewer=make(viewerInfo,v),host=make(hostInfo,h)
  const scope={ids:[hostInfo.screens[0].id],access:'control',agent:false,...grants}
  const invite=()=>host.invite('owner',scope)
  const start=()=>{
    const request=viewer.requestPair('owner',invite())
    host.reviewRequest(request)
    assert.equal(host.pending().code,viewer.pending().code)
    assert.equal(host.pending().host.fingerprint,viewer.pending().host.fingerprint)
    return request
  }
  const pair=()=>{
    start()
    const approvals={host:host.approve('owner',host.pending().code),viewer:viewer.approve('owner',viewer.pending().code)}
    const id=host.accept(approvals)
    assert.equal(viewer.accept(approvals),id)
    return id
  }
  return {host,viewer,v,h,start,pair,scope,hostInfo,invite,tick:dt=>{time+=dt}}
}
function session(viewer,host,id,origin='ui') {
  const hello=viewer.connect(id,origin)
  const challenge=host.challenge(hello)
  const proof=viewer.respond(challenge)
  viewer.connected(host.finish(proof))
  assert.equal(host.active().session,viewer.active().session)
  return {hello,challenge,proof}
}

test('no trust on launch, one-sided approval, mismatched codes, rejection or expired tickets',()=>{
  const {host,viewer,v,h,start,tick}=fixture()
  assert.equal(v.size+h.size,0)
  const first=start()
  assert.throws(()=>host.reviewRequest(first),/expired/)
  assert.throws(()=>host.approve('agent',host.pending().code),/owner/)
  const approved=host.approve('owner',host.pending().code)
  assert.throws(()=>host.accept({host:approved}),/identity/)
  assert.throws(()=>viewer.approve('owner','different'),/mismatch/)
  host.cancelPair()
  assert.equal(h.size+v.size,0)
  start()
  viewer.cancelPair()
  host.cancelPair()
  start()
  tick(offerTTL)
  assert.throws(()=>host.approve('owner','000000'),/expired/)
  assert.equal(viewer.pending(),null)
  assert.equal(h.size+v.size,0)
})

test('the comparison binds both identities, display list, permissions and direction',()=>{
  const {viewer,host,scope,invite}=fixture()
  for(const op of ['change access','allow agent','change screen','change name']) {
    const original=invite()
    if (op==='change access') original.access='view'
    if (op==='allow agent') original.agent=true
    if (op==='change screen') original.screens[0].width=1280
    if (op==='change name') original.host.name='A different host'
    const message=viewer.requestPair('owner',original)
    assert.throws(()=>host.reviewRequest(message),/identity/)
    host.cancelPair();viewer.cancelPair()
  }
  assert.throws(()=>host.invite('owner',{...scope,ids:[]}),/scope/)
  assert.throws(()=>host.invite('owner',{...scope,ids:['unapproved']}),/scope/)
  assert.throws(()=>host.invite('agent',scope),/owner/)
})

for(const i of [0,1]) test('mutual authentication works with simulated '+virtualDevices[i].platform+' host',async()=>{
  const {host,viewer,pair,invite}=fixture(i)
  const id=pair()
  assert.equal(host.active(),null)
  assert.throws(()=>host.connect(id,'ui'),/direction/)
  assert.throws(()=>viewer.connect(id,'agent'),/agent/)
  const {hello,proof}=session(viewer,host,id)
  assert.throws(invite,/busy/)
  assert.throws(()=>host.finish(proof),/expired/)
  assert.throws(()=>viewer.connect(id,'ui'),/busy/)
  const action={op:'sample',screen:0,value:'LumaDesk test\r\n项目 🌞'}
  const packet=await viewer.send(action)
  assert.ok(!packet.includes('LumaDesk test'))
  assert.deepEqual(await host.receive(packet),{screen:0,value:action.value})
  const prev=host.active().session
  await assert.rejects(host.receive(packet),/integrity/)
  assert.equal(host.active(),null)
  viewer.disconnect();host.disconnect()
  assert.throws(()=>host.challenge(hello),/replayed/)
  session(viewer,host,id)
  assert.notEqual(host.active().session,prev)
  await assert.rejects(host.receive(packet),/integrity/)
  assert.equal(host.active(),null)
  viewer.disconnect()
  session(viewer,host,id)
  await assert.rejects(host.receive(await viewer.send({...action,screen:1})),/display/)
  await assert.rejects(host.receive(await viewer.send({...action,op:'file'})),/scope/)
})

test('signature substitution, replay, mid-handshake suspension and delayed acceptance are rejected',()=>{
  const {viewer,host,pair,tick}=fixture()
  const id=pair()
  const hello=viewer.connect(id,'ui')
  assert.throws(()=>host.challenge({...hello,proof:'x'.repeat(86)}),/identity/)
  const challenge=host.challenge(hello)
  const mutation=structuredClone(challenge)
  mutation.challenge.nonce=hello.hello.nonce
  assert.throws(()=>viewer.respond(mutation),/identity/)
  const stale=viewer.respond(challenge)
  host.pause('owner',id)
  assert.throws(()=>host.finish(stale),/expired/)
  host.pause('owner',id,false)
  viewer.disconnect()
  const second=host.challenge(viewer.connect(id,'ui'))
  assert.throws(()=>host.finish(stale),/expired/)
  const proof=viewer.respond(second)
  tick(challengeTTL)
  assert.throws(()=>host.finish(proof),/expired/)
  assert.equal(host.active(),null)
})

test('view-only and an unapproved or changed screen never permit input',async()=>{
  const {viewer,host,pair,hostInfo}=fixture(1,{access:'view'})
  const id=pair()
  session(viewer,host,id)
  await assert.rejects(viewer.send({op:'sample',screen:0,value:'x'}),/view/)
  host.setAvailable({screens:hostInfo.screens.slice(1)})
  assert.equal(host.active(),null)
  assert.equal(host.list()[0].displayMatches,false)
  viewer.disconnect()
  assert.throws(()=>host.challenge(viewer.connect(id,'ui')),/display/)
  assert.equal(host.active(),null)
})

test('revocation blocks in-flight work and survives an outage without retaining the signing key',async()=>{
  const {viewer,host,pair,h,v}=fixture()
  const id=pair()
  session(viewer,host,id)
  const sent=await viewer.send({op:'sample',screen:0,value:'no'})
  const processing=host.receive(sent)
  const notice=host.revoke('owner',id)
  await assert.rejects(processing,/expired/)
  assert.deepEqual(Object.keys(h.read(id)),['revoked'])
  assert.equal(host.active(),null)
  assert.throws(()=>viewer.receiveRevocation({...notice,proof:'A'.repeat(86)}),/identity/)
  assert.ok(viewer.receiveRevocation(notice))
  assert.equal(viewer.receiveRevocation(notice),false)
  assert.equal(viewer.active(),null)
  assert.equal(v.size,0)
  assert.throws(()=>viewer.connect(id,'ui'),/revoked/)
})

test('sealed mock vault survives a fresh Node process without writing credentials to disk',()=>{
  const backing=new Map(), secret=randomBytes(32)
  const vault=new MemoryVault(backing,secret)
  const host=new Authority({...virtualDevices[1],vault})
  const viewer=new Authority({...virtualDevices[0],vault:new MemoryVault()})
  const offer=host.invite('owner',{ids:['atlas-one'],access:'view',agent:false})
  host.reviewRequest(viewer.requestPair('owner',offer))
  const proof={viewer:viewer.approve('owner',viewer.pending().code),host:host.approve('owner',host.pending().code)}
  const id=host.accept(proof)
  viewer.accept(proof)
  host.pause('owner',id)
  assert.equal(backing.size,1)
  const blob=backing.get(id)
  assert.ok(!blob.includes(Buffer.from('Orchid')))
  const script=`
    const {MemoryVault}=require('./review/devices/vault.cjs')
    const {Authority}=require('./review/devices/authority.cjs')
    const {virtualDevices}=require('./review/devices/simulator.cjs')
    const {id,blob,secret}=JSON.parse(require('node:fs').readFileSync(0,'utf8'))
    const vault=new MemoryVault(new Map([[id,Buffer.from(blob,'base64')]]),Buffer.from(secret,'base64'))
    const device=new Authority({...virtualDevices[1],vault})
    const [row]=device.list()
    process.stdout.write(JSON.stringify([row.paused,row.access,row.viewer.name,!!device.active()]))
  `
  const child=spawnSync(process.execPath,['-e',script],{cwd:require('node:path').join(__dirname,'..'),
    input:JSON.stringify({id,blob:blob.toString('base64'),secret:secret.toString('base64')}),encoding:'utf8'})
  assert.equal(child.status,0)
  assert.deepEqual(JSON.parse(child.stdout),[true,'view','Orchid',false])
  assert.throws(()=>new MemoryVault(backing,randomBytes(32)).read(id),/vault/)
  blob[blob.length-1]^=1
  assert.throws(()=>host.list(),/vault/)
  vault.destroy()
})

async function setup(sim,agent=true) {
  const act=(i,op,extra={})=>sim.owner(i,{op,...extra})
  await act(1,'invite',{screens:[0,1],control:true,agent})
  await act(0,'request')
  const code=sim.state().devices[0].pending.code
  await act(0,'approve',{code,compared:true})
  assert.equal(sim.state().devices[0].grants.length,0)
  await act(1,'approve',{code,compared:true})
  return sim.state().devices[0].grants[0].id
}
test('single-click after restart, no automatic replay on recovery and distinct UI and agent connections',async()=>{
  const sim=new Simulator()
  const id=await setup(sim)
  for(const i of [0,1]) await sim.owner(i,{op:'restart'})
  await sim.owner(1,{op:'online'})
  await assert.rejects(sim.agent(0,{op:'connect',id}),/offline/)
  await sim.owner(1,{op:'online'})
  assert.equal(sim.state().inSession,false)
  let state=await sim.owner(0,{op:'connect',id})
  let request={op:'sample',id,epoch:state.devices[0].session.epoch,screen:0,value:'test'}
  await assert.rejects(sim.agent(0,request),/agent/)
  await assert.rejects(sim.agent(0,{...request,op:'disconnect'}),/agent/)
  await sim.owner(0,{...request,op:'disconnect'})
  state=await sim.agent(0,{op:'connect',id})
  await assert.rejects(sim.agent(0,request),/expired/)
  request.epoch=state.devices[0].session.epoch
  await sim.agent(0,{...request,op:'select',target:1})
  await assert.rejects(sim.agent(0,request),/expired/)
  request.epoch=sim.state().devices[0].session.epoch
  await assert.rejects(sim.agent(0,request),/display/)
  await sim.agent(0,{...request,screen:1})
  await sim.owner(1,{op:'stop',id,epoch:request.epoch})
  await assert.rejects(sim.agent(0,{op:'connect',id}),/paused/)
  await assert.rejects(sim.agent(1,{op:'resume',id}),/owner/)
  await sim.owner(1,{op:'restart'})
  assert.equal(sim.state().devices[0].grants[0].status,'peerPaused')
  await sim.owner(1,{op:'resume',id})
  await sim.agent(0,{op:'connect',id})
  await sim.owner(1,{op:'locked'})
  assert.equal(sim.state().inSession,false)
  await assert.rejects(sim.agent(0,{op:'connect',id}),/locked/)
  await sim.owner(1,{op:'locked'})
  await sim.owner(0,{op:'online'})
  await sim.owner(1,{op:'revoke',id})
  await sim.owner(1,{op:'restart'})
  assert.equal(sim.state().devices[0].grants.length,1)
  await sim.owner(0,{op:'online'})
  assert.equal(sim.state().devices[0].grants.length,0)
  await assert.rejects(sim.agent(0,{op:'connect',id}),/revoked/)
  sim.destroy()
})

test('agents cannot approve a pairing or use a grant reserved for people',async()=>{
  const sim=new Simulator()
  for(const op of ['invite','approve','request','resume','online','locked','restart','revoke','cancel']) {
    await assert.rejects(sim.agent(1,{op}),/owner/)
  }
  const id=await setup(sim,false)
  await assert.rejects(sim.agent(0,{op:'connect',id}),/agent/)
  assert.ok(!/privateKey|publicKey|proof|ticket|secret|cipher|nonce/.test(JSON.stringify(sim.state())))
  sim.destroy()
})

test('switching away and back invalidates the first selected target even on the same session',async()=>{
  const sim=new Simulator()
  const id=await setup(sim)
  let state=await sim.owner(0,{op:'connect',id})
  const first=state.devices[0].session.epoch
  state=await sim.owner(0,{op:'select',id,epoch:first,screen:0,target:1})
  state=await sim.owner(0,{op:'select',id,epoch:state.devices[0].session.epoch,screen:1,target:0})
  assert.notEqual(first,state.devices[0].session.epoch)
  await assert.rejects(sim.owner(0,{op:'sample',id,epoch:first,screen:0,value:'late'}),/expired/)
  assert.equal(sim.state().devices[1].session.value,'')
  sim.destroy()
})

test('no signaling before a new session, no stale description after a reconnect',async()=>{
  const {host,viewer,pair}=fixture()
  const id=pair()
  const offer={type:'offer',sdp:'a=synthetic'}
  await assert.rejects(host.sealDescription(offer),/expired/)
  session(viewer,host,id)
  const old=await host.sealDescription(offer)
  await assert.rejects(host.sealDescription(offer),/expired/)
  host.disconnect();viewer.disconnect()
  session(viewer,host,id)
  await assert.rejects(viewer.openDescription(old),/integrity/)
  assert.equal(viewer.active(),null)
})
