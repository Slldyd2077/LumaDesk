'use strict'

// Consent and session state live on each simulated device independently.
// There is deliberately no IPC, network, filesystem or OS input adapter here.
const P=require('./proofs.cjs')
const {check}=P
const {channel}=require('../../ui/protocol.js')
const offerTTL=300000, challengeTTL=15000
const opposite=role=>role==='host'?'viewer':'host'
const owner=actor=>check(actor==='owner','owner')
const copy=structuredClone
const clean=value=>typeof value==='string' && value.length>0 && value.length<=64 &&
  !/[\p{Cc}\p{Cf}]/u.test(value) && value.trim()===value
function fields(value,...keys) {
  check(value && Object.getPrototypeOf(value)===Object.prototype &&
    Object.keys(value).length===keys.length && keys.every(k=>Object.hasOwn(value,k)))
}
function identity(peer) {
  fields(peer,'name','platform','publicKey')
  check(clean(peer.name) && ['win32','darwin'].includes(peer.platform))
  P.load(peer.publicKey)
}
function validateOffer(offer,now) {
  fields(offer,'host','ticket','expires','screens','access','agent')
  identity(offer.host)
  check(P.token(offer.ticket) && Number.isSafeInteger(offer.expires) &&
    offer.expires>now && offer.expires<=now+offerTTL,'expired')
  check(['view','control'].includes(offer.access) && typeof offer.agent==='boolean','scope')
  const screens=offer.screens
  check(Array.isArray(screens) && screens.length>=1 && screens.length<=4,'scope')
  for (const item of screens) {
    fields(item,'id','name','width','height','scale')
    check(clean(item.id) && clean(item.name) && [item.width,item.height,item.scale].every(n=>
      Number.isSafeInteger(n) && n>0 && n<=65536),'scope')
  }
  check(new Set(screens.map(s=>s.id)).size===screens.length,'scope')
}
function summary(grant) {
  const {offer,viewer}=grant
  const brief=p=>({name:p.name,platform:p.platform,fingerprint:P.fingerprint(p.publicKey)})
  return {host:brief(offer.host),viewer:brief(viewer),access:offer.access,agent:offer.agent,
    screens:offer.screens.map(({name,width,height,scale})=>({name,width,height,scale}))}
}
function peer(grant,role) { return role==='host'?grant.offer.host:grant.viewer }
function checkConsent(grant,id,approvals) {
  check(P.digest('grant',grant)===id,'identity')
  for (const role of ['host','viewer']) {
    P.authenticate(peer(grant,role).publicKey,'approve',{id,role},approvals[role])
  }
}

class Authority {
  #vault
  #pending
  #handshake
  #session
  #seen=new Map()
  #now
  #screens
  #onEnd
  #info
  #online=true
  #locked=false
  constructor({name,platform,screens,vault,now=Date.now,onEnd=()=>{}}) {
    check(clean(name)&&['darwin','win32'].includes(platform))
    this.#info={name,platform}
    this.#screens=copy(screens)
    this.#vault=vault
    this.#now=now
    this.#onEnd=onEnd
  }
  #ready(){
    check(this.#online,'offline')
    check(!this.#locked,'locked')
    if (this.#pending?.offer.expires<=this.#now()) this.cancelPair()
    if (this.#handshake?.expires<=this.#now()) this.disconnect()
    if (this.#session?.until<=this.#now()) this.disconnect()
  }
  #idle(){
    this.#ready()
    check(!this.#pending && !this.#handshake && !this.#session,'busy')
  }
  #validateScreens(offer) {
    check(offer.screens.every(approved=>this.#screens.filter(screen=>screen.id===approved.id).length===1 &&
      this.#screens.some(screen=>P.digest('display',screen)===P.digest('display',approved))),'display')
  }
  #newIdentity(){
    const {privateKey,publicKey}=P.keyPair()
    return {key:privateKey,info:{...this.#info,publicKey:P.publicPart(publicKey)}}
  }
  invite(actor,{ids,access,agent}) {
    owner(actor)
    this.#idle()
    check(Array.isArray(ids) && ids.every(id=>this.#screens.some(s=>s.id===id)),'scope')
    const {key,info}=this.#newIdentity()
    const offer={host:info,ticket:P.nonce(),expires:this.#now()+offerTTL,access,agent,
      screens:copy(ids.map(id=>this.#screens.find(s=>s.id===id)))}
    validateOffer(offer,this.#now())
    this.#validateScreens(offer)
    this.#pending={role:'host',offer,key}
    return copy(offer)
  }
  requestPair(actor,invitation) {
    owner(actor)
    this.#idle()
    const offer=copy(invitation)
    validateOffer(offer,this.#now())
    const {key,info:viewer}=this.#newIdentity()
    const grant={offer,viewer,nonce:P.nonce()}
    const id=P.digest('grant',grant)
    check(!this.#vault.read(id),'replayed')
    this.#pending={role:'viewer',key,offer,grant,id}
    return {viewer:copy(viewer),nonce:grant.nonce,proof:P.signature(key,'pair-request',id)}
  }
  reviewRequest(message) {
    this.#ready()
    const p=this.#pending
    check(p?.role==='host' && !p.grant,'expired')
    fields(message,'viewer','nonce','proof')
    identity(message.viewer)
    check(P.token(message.nonce) && message.viewer.publicKey!==p.offer.host.publicKey,'identity')
    const grant={offer:p.offer,viewer:copy(message.viewer),nonce:message.nonce}
    const id=P.digest('grant',grant)
    P.authenticate(message.viewer.publicKey,'pair-request',id,message.proof)
    check(!this.#vault.read(id),'replayed')
    Object.assign(p,{grant,id})
  }
  pending(){
    const p=this.#pending
    if (!p) return null
    if (p.offer.expires<=this.#now()) { this.cancelPair(); return null }
    const common={role:p.role,expires:p.offer.expires,approved:!!p.proof}
    return p.grant ? {...common,...summary(p.grant),code:P.code(p.id)} : common
  }
  approve(actor,comparison) {
    owner(actor)
    this.#ready()
    const p=this.#pending
    check(p?.grant && !p.proof,'expired')
    if (comparison!==P.code(p.id)) { this.cancelPair(); throw Error('mismatch') }
    if (p.role==='host') this.#validateScreens(p.offer)
    p.proof=P.signature(p.key,'approve',{role:p.role,id:p.id})
    return p.proof
  }
  accept(approvals) {
    this.#ready()
    const p=this.#pending
    check(p?.proof && approvals[p.role]===p.proof,'consent')
    if (p.role==='host') this.#validateScreens(p.offer)
    checkConsent(p.grant,p.id,approvals)
    check(!this.#vault.read(p.id),'replayed')
    this.#vault.save(p.id,{grant:p.grant,role:p.role,key:P.secretPart(p.key),
      approvals,paused:false,pairedAt:this.#now(),lastConnected:0})
    this.cancelPair()
    return p.id
  }
  cancelPair(){this.#pending=undefined}
  list(){
    if(this.#locked) return []
    return this.#vault.ids().flatMap(id=>{
      const r=this.#vault.read(id)
      if (r.revoked) return []
      checkConsent(r.grant,id,r.approvals)
      let displayMatches=true
      if (r.role==='host') {
        try { this.#validateScreens(r.grant.offer) } catch { displayMatches=false }
      }
      return [{id,role:r.role,...summary(r.grant),paused:r.paused,pairedAt:r.pairedAt,
        lastConnected:r.lastConnected,displayMatches}]
    })
  }
  #valid(id,role,origin) {
    this.#ready()
    const r=this.#vault.read(id)
    check(r && !r.revoked,'revoked')
    check(r.role===role,'direction')
    check(!r.paused,'paused')
    checkConsent(r.grant,id,r.approvals)
    check(origin==='ui' || (origin==='agent' && r.grant.offer.agent),'agent')
    if(role==='host') this.#validateScreens(r.grant.offer)
    return r
  }
  pause(actor,id,paused=true) {
    owner(actor)
    check(typeof paused==='boolean' && !this.#locked,'locked')
    const r=this.#vault.read(id)
    check(r && !r.revoked,'revoked')
    if (paused) this.disconnect(id)
    else this.#idle()
    this.#vault.save(id,{...r,paused})
  }
  revoke(actor,id){
    owner(actor)
    check(!this.#locked,'locked')
    this.disconnect(id)
    const r=this.#vault.read(id)
    check(r && !r.revoked,'revoked')
    const role=r.role
    const revoked={id,role,proof:P.signature(P.load(r.key,true),'revoke',{id,role})}
    this.#vault.save(id,{revoked})
    return revoked
  }
  notices(){
    if (!this.#online || this.#locked) return []
    return this.#vault.ids().flatMap(id=>this.#vault.read(id).revoked||[])
  }
  receiveRevocation(notice){
    this.#ready()
    fields(notice,'id','role','proof')
    const {id,role,proof}=notice
    const r=this.#vault.read(id)
    if (!r || r.revoked) return false
    check(role===opposite(r.role),'direction')
    P.authenticate(peer(r.grant,role).publicKey,'revoke',{id,role},proof)
    this.disconnect(id)
    this.#vault.remove(id)
    return true
  }
  setAvailable({online=this.#online,locked=this.#locked,screens=this.#screens}) {
    check(typeof online==='boolean' && typeof locked==='boolean')
    const changed=P.digest('screens',screens)!==P.digest('screens',this.#screens)
    this.#screens=copy(screens)
    this.#online=online
    this.#locked=locked
    if (!online || locked || changed) {this.cancelPair(); this.disconnect()}
  }

  // A signed request is insufficient to start a session. Only the device
  // holding the viewer key can answer the host's fresh challenge.
  connect(id,origin) {
    this.#idle()
    const r=this.#valid(id,'viewer',origin)
    const keys=P.keyPair('x25519')
    const hello={id,origin,nonce:P.nonce(),ephemeral:P.publicPart(keys.publicKey)}
    this.#handshake={...hello,key:keys.privateKey,hash:P.digest('hello',hello),expires:this.#now()+challengeTTL}
    return {hello,proof:P.signature(P.load(r.key,true),'hello',hello)}
  }
  challenge(request) {
    this.#idle()
    fields(request,'hello','proof')
    const {hello}=request
    fields(hello,'id','origin','nonce','ephemeral')
    const {id,origin}=hello
    const r=this.#valid(id,'host',origin)
    P.authenticate(r.grant.viewer.publicKey,'hello',hello,request.proof)
    check(P.token(hello.nonce),'identity')
    P.load(hello.ephemeral,false,'x25519')
    for (const [key,until] of this.#seen) if (until<=this.#now()) this.#seen.delete(key)
    check(!this.#seen.has(hello.nonce),'replayed')
    check(this.#seen.size<64,'busy')
    this.#seen.set(hello.nonce,this.#now()+challengeTTL)
    const keys=P.keyPair('x25519')
    const challenge={hash:P.digest('hello',hello),nonce:P.nonce(),ephemeral:P.publicPart(keys.publicKey)}
    this.#handshake={id,origin,key:keys.privateKey,other:hello.ephemeral,
      session:P.digest('session',challenge),expires:this.#now()+challengeTTL}
    return {challenge,proof:P.signature(P.load(r.key,true),'challenge',challenge)}
  }
  respond(message) {
    this.#ready()
    const h=this.#handshake
    check(h?.hash && !h.session,'expired')
    const r=this.#valid(h.id,'viewer',h.origin)
    fields(message,'challenge','proof')
    const {challenge}=message
    fields(challenge,'hash','nonce','ephemeral')
    check(challenge.hash===h.hash && P.token(challenge.nonce),'replayed')
    P.authenticate(r.grant.offer.host.publicKey,'challenge',challenge,message.proof)
    const session=P.digest('session',challenge)
    h.secret=P.derive(h.key,challenge.ephemeral,session)
    h.session=session
    return {session,proof:P.signature(P.load(r.key,true),'finish',session)}
  }
  finish(answer) {
    this.#ready()
    const h=this.#handshake
    check(h?.other && h.session===answer?.session,'expired')
    const r=this.#valid(h.id,'host',h.origin)
    P.authenticate(r.grant.viewer.publicKey,'finish',h.session,answer.proof)
    const key=P.derive(h.key,h.other,h.session)
    try {
      const receipt=P.confirmation(key,h.session)
      this.#activate(r,key)
      return receipt
    } finally { key.fill(0) }
  }
  connected(receipt) {
    this.#ready()
    const h=this.#handshake
    check(h?.secret,'expired')
    const r=this.#valid(h.id,'viewer',h.origin)
    P.confirmed(h.secret,h.session,receipt)
    try { this.#activate(r,h.secret) } finally { h.secret.fill(0) }
  }
  #activate(record,key){
    const {id,session,origin}=this.#handshake
    const at=this.#now()
    this.#vault.save(id,{...record,lastConnected:at})
    this.#session={id,session,origin,role:record.role,until:at+4*3600000,
      cipher:channel(key.toString('base64url'),record.role==='host')}
    this.#handshake=undefined
  }
  disconnect(id) {
    if(!id || this.#handshake?.id===id) {
      this.#handshake?.secret?.fill(0)
      this.#handshake=undefined
    }
    if(this.#session && (!id || this.#session.id===id)) {
      const current=this.#session.session
      this.#session=undefined
      this.#onEnd(current)
    }
  }
  active(){
    if(this.#session?.until<=this.#now()) this.disconnect()
    const s=this.#session
    return s ? {id:s.id,session:s.session,role:s.role,origin:s.origin} : null
  }
  #live(role,s,control=true){
    check(s && s===this.#session && s.role===role,'expired')
    const r=this.#valid(s.id,role,s.origin)
    check(s===this.#session,'expired')
    if(control) check(r.grant.offer.access==='control','view')
    return r.grant.offer
  }
  // The loopback test binds one offer and one answer to the new handshake.
  // No secret key or network description is exposed by the UI preload.
  async sealDescription(description) {
    const s=this.#session
    check(s && !s.sent,'expired')
    this.#live(s.role,s,false)
    check(s.role==='host' || s.received,'direction')
    check(description?.type===(s.role==='host'?'offer':'answer') &&
      typeof description.sdp==='string' && description.sdp.length<=48000,'invalid')
    s.sent=true
    const sealed=await (await s.cipher).pack({session:s.session,description})
    this.#live(s.role,s,false)
    return sealed
  }
  async openDescription(sealed) {
    const s=this.#session
    check(s && !s.received,'expired')
    this.#live(s.role,s,false)
    check(s.role==='viewer' || s.sent,'direction')
    s.received=true
    try {
      const message=await (await s.cipher).unpack(sealed)
      this.#live(s.role,s,false)
      const {description}=message
      check(message.session===s.session && description?.type===(s.role==='host'?'answer':'offer') &&
        typeof description.sdp==='string' && description.sdp.length<=48000,'identity')
      return description
    } catch {
      if (this.#session===s) this.disconnect()
      throw Error('integrity')
    }
  }
  // Only an inert mock document can consume these actions. Never connect
  // this review path to native input, app launch or file operations.
  async send(action) {
    const s=this.#session
    this.#live('viewer',s)
    const cipher=await s.cipher
    this.#live('viewer',s)
    const packet=await cipher.pack({session:s.session,action})
    this.#live('viewer',s)
    return packet
  }
  async receive(data) {
    const s=this.#session
    this.#live('host',s)
    let message
    try { message=await (await s.cipher).unpack(data) }
    catch {
      if (this.#session===s) this.disconnect()
      throw Error('integrity')
    }
    const scope=this.#live('host',s)
    check(message.session===s.session,'expired')
    const event=message.action
    fields(event,'op','screen','value')
    check(event.op==='sample' && typeof event.value==='string' && event.value.length<=256,'scope')
    check(Number.isSafeInteger(event.screen) && event.screen>=0 && event.screen<scope.screens.length,'display')
    return {screen:event.screen,value:event.value}
  }
}
module.exports={Authority,offerTTL,challengeTTL}
