'use strict'

const C=require('./crypto.cjs')
const {endpoint}=require('../../ui/protocol.js')
const {check,exact,token}=C
const roles=['host','guest']
const opposite=role=>role==='host'?'guest':'host'
const names=['computer','desktop','notebook','macbook','mini','imac']
const clean=(s,max=48)=>typeof s==='string' && s.isWellFormed() && s.length>0 && [...s].length<=max &&
  s.trim()===s && !/[\p{Cc}\p{Cf}]/u.test(s)
function checkVersion(s){
  check(typeof s==='string' && /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(s),'version')
}
function validateServer(server){
  check(server==='lan' || (typeof server==='string' && server.startsWith('wss://') && endpoint(server)===server),'service')
}
function display(item){
  exact(item,['key','slot','label','width','height','scale'])
  check(token(item.key) && Number.isInteger(item.slot) && item.slot>=1 && item.slot<=128 &&
    (item.label===''||clean(item.label,64)) &&
    [item.width,item.height,item.scale].every(v=>Number.isInteger(v) && v>0 && v<65536),'display')
}
function scope(v) {
  if(v===null)return null
  const fields=['screens','control','agent','find','transfer','folder']
  if(Object.hasOwn(v,'clipboard')){
    fields.push('clipboard')
    const clip=require('../../ui/exchange-policy.js').grant(v.clipboard)
    check(clip.mode!=='off' && clip.mode===v.clipboard.mode && clip.automatic===v.clipboard.automatic,'scope')
  }
  if(Object.hasOwn(v,'inspection')){
    fields.push('inspection')
    check(v.control && require('../../ui/inspection.js').valid(v.inspection),'scope')
  }
  exact(v,fields)
  check(Array.isArray(v.screens) && v.screens.length>=1 && v.screens.length<=4,'scope')
  v.screens.forEach(display)
  check(new Set(v.screens.map(s=>s.key)).size===v.screens.length &&
        new Set(v.screens.map(s=>s.slot)).size===v.screens.length,'scope')
  check([v.control,v.agent,v.find,v.transfer].every(x=>typeof x==='boolean'),'scope')
  check(!v.transfer || v.find,'scope')
  check(v.find ? v.control && clean(v.folder,255) : v.folder===null,'scope')
  return v
}
function checkProposal(card) {
  exact(card,['v','role','binding','server','nonce','name','type','platform','version','sign','box','inbox','call','agent','scope'])
  check(card.v===2 && roles.includes(card.role),'version')
  check(token(card.nonce) && token(card.binding) && clean(card.name) && names.includes(card.type) &&
    ['darwin','win32'].includes(card.platform),'identity')
  validateServer(card.server)
  checkVersion(card.version)
  C.key(card.sign,'ed25519')
  C.key(card.box,'x25519')
  C.key(card.inbox,'ed25519')
  C.key(card.call,'ed25519')
  C.key(card.agent,'ed25519')
  check(new Set([card.sign,card.call,card.agent,card.inbox]).size===4,'identity')
  scope(card.scope)
  if(card.scope?.inspection)check(require('../../ui/inspection.js').valid(card.scope.inspection,card.platform),'scope')
}
function validateGrant(grant){
  exact(grant,roles)
  const {host,guest}=grant
  for (const role of roles) {
    checkProposal(grant[role])
    check(grant[role].role===role,'direction')
  }
  check(host.binding===guest.binding && host.server===guest.server && host.sign!==guest.sign &&
    host.box!==guest.box && host.inbox!==guest.inbox && host.nonce!==guest.nonce,'identity')
  check(host.scope||guest.scope,'scope')
  return C.hash('grant',grant)
}
const deviceId=card=>C.hash('device',card.sign)
const short=card=>({name:card.name,platform:card.platform,type:card.type,version:card.version,
  fingerprint:C.fingerprint(card.sign),scope:card.scope})
function checkRow(row){
  if(row.tomb){
    check(deviceId(row.peer)===row.id && token(row.grantId),'identity')
    validateServer(row.peer.server)
    C.verifyProof(row.local,'revoke',row.grantId,row.proof)
    return
  }
  check(roles.includes(row.role) && row.grantId===validateGrant(row.grant),'identity')
  check(row.grant[row.role].sign===row.local && deviceId(remote(row))===row.id,'identity')
  exact(row.proofs,roles)
  for(const role of roles)C.verifyProof(row.grant[role].sign,'consent',{grant:row.grantId,role},row.proofs[role])
  check(typeof row.paused==='boolean' && typeof row.revoked==='boolean','scope')
}
const remote=row=>row.tomb?row.peer:row.grant[opposite(row.role)]
const local=row=>row.grant[row.role]
function permission(row,origin,hosting) {
  check(row && !row.tomb && !row.revoked,'revoked')
  check(!row.keyError,'vault')
  check(!row.paused,'paused')
  const access=(hosting?local(row):remote(row)).scope
  check(access,'direction')
  check(origin==='ui' || (origin==='agent' && access.agent),'agent')
  return access
}
class Pair {
  constructor({identity,role,binding,server,expires,platform,version,now=Date.now}) {
    validateServer(server)
    check(roles.includes(role) && token(binding) && Number.isSafeInteger(expires) &&
      expires<=now()+310000 && expires>now(),'expired')
    this.identity=identity||C.generateIdentity()
    this.call=C.generate();this.agent=C.generate()
    Object.assign(this,{role,binding,server,expires,platform,version,now})
  }
  alive(){
    check(!this.closed && this.now()<this.expires,'expired')
  }
  propose({name,type,rights,folder}){
    this.alive()
    check(!this.mine,'busy')
    const {identity,role,binding,server,platform,version}=this
    const card={v:2,role,binding,server,platform,version,nonce:C.nonce(),name,type,
      sign:C.pub(identity.sign),box:C.pub(identity.box),call:C.pub(this.call),agent:C.pub(this.agent),inbox:C.pub(C.transportKey(identity,server)),scope:rights}
    checkProposal(card)
    check(!rights?.find || (folder && rights.folder===folder.name),'folder')
    this.folder=rights?.find?folder:null
    this.mine=structuredClone(card)
    // Neither card (particularly its random nonce) may be shown before
    // the other side has committed to a single immutable proposal.
    return {digest:C.hash('proposal-lock',card)}
  }
  lock(commitment){
    this.alive()
    exact(commitment,['digest'])
    check(!this.locked && token(commitment.digest),'replayed')
    this.locked=commitment.digest
  }
  reveal(){
    this.alive()
    check(this.locked && this.mine && !this.opened,'consent')
    this.opened=true
    return {card:structuredClone(this.mine),proof:C.signature(this.identity.sign,'proposal',this.mine)}
  }
  receive({card,proof}){
    this.alive()
    check(this.opened && this.mine && this.locked && !this.other,'consent')
    check(card?.role===opposite(this.role),'direction')
    check(C.hash('proposal-lock',card)===this.locked,'identity')
    checkProposal(card)
    check(card.server===this.server && card.binding===this.binding &&
      card.sign!==C.pub(this.identity.sign),'identity')
    C.verifyProof(card.sign,'proposal',card,proof)
    this.other=structuredClone(card)
  }
  review(){
    this.alive()
    if(!this.mine||!this.other)return null
    const role=this.role
    const grant={[role]:this.mine,[opposite(role)]:this.other}
    const id=this.id=validateGrant(grant)
    this.grant=grant
    const code=String(Buffer.from(C.hash('compare',id),'base64url').readUIntBE(0,6)%100000000).padStart(8,'0')
    return {code,id,role,local:short(this.mine),peer:short(this.other),server:this.server,expires:this.expires}
  }
  approve(code){
    this.alive()
    check(!this.proof && this.id && this.review().code===code,'consent')
    this.proof=C.signature(this.identity.sign,'consent',{grant:this.id,role:this.role})
    return {id:this.id,proof:this.proof}
  }
  accept({id,proof}){
    this.alive()
    check(this.id && id===this.id && !this.remoteProof,'consent')
    C.verifyProof(this.other.sign,'consent',{grant:id,role:opposite(this.role)},proof)
    this.remoteProof=proof
  }
  record(){
    this.alive()
    check(this.proof && this.remoteProof,'consent')
    const row={local:this.mine.sign,role:this.role,id:deviceId(this.other),grant:this.grant,grantId:this.id,
      proofs:{[this.role]:this.proof,[opposite(this.role)]:this.remoteProof},paused:false,revoked:false,
      folder:this.folder,alias:'',type:this.other.type,pairedAt:this.now(),lastConnected:0,lastOnline:0,
      pinned:false,order:this.now(),lastScreen:null,quality:'detail'}
    checkRow(row)
    return structuredClone(row)
  }
}
function notice(identity,row){
  const {sign,box,inbox,server}=remote(row)
  return {id:row.id,local:row.local,tomb:true,grantId:row.grantId,peer:{sign,box,inbox,server},
    proof:C.signature(identity.sign,'revoke',row.grantId)}
}
module.exports={Pair,checkRow,clean,names,checkVersion,validateServer,scope,local,remote,deviceId,short,permission,notice}
