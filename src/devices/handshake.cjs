'use strict'

const C=require('./crypto.cjs')
const G=require('./grant.cjs')
const {endpoint}=require('../../ui/protocol.js')
const {check,exact}=C
const timeout=15000
function signing(card,agent){return agent?card.agent:card.call}
function fresh(row,origin,host,now) {
  G.permission(row,origin,host)
  return {row,origin,host,key:C.generate('x25519'),until:now+timeout}
}
function outgoing(identity,row,origin,now){
  const pending=fresh(row,origin,false,now)
  const body={grant:row.grantId,origin,nonce:C.nonce(),key:C.pub(pending.key)}
  pending.hash=C.hash('dial',body)
  pending.packet={k:'dial',body,sig:C.signature(signing(identity,origin==='agent'),'dial',body)}
  return pending
}
function incoming(identity,row,request,now){
  const {body,sig}=request
  exact(body,['grant','origin','nonce','key'])
  check(body.grant===row.grantId && C.token(body.nonce),'identity')
  C.verifyProof(signing(G.remote(row),body.origin==='agent'),'dial',body,sig)
  const pending=fresh(row,body.origin,true,now)
  pending.hash=C.hash('dial',body)
  const challenge={dial:pending.hash,key:C.pub(pending.key),nonce:C.nonce()}
  pending.session=C.hash('session',challenge)
  pending.secret=C.agree(pending.key,body.key,pending.session,'call')
  pending.packet={k:'challenge',body:challenge,sig:C.signature(identity.call,'challenge',challenge)}
  pending.key=null
  return pending
}
function valid(p,now,host){
  check(p && p.host===host && now<p.until && !p.closed,'expired')
  return G.permission(p.row,p.origin,host)
}
function respond(identity,p,message,now){
  valid(p,now,false)
  check(p.key && !p.session,'replayed')
  const {body,sig}=message
  exact(body,['dial','key','nonce'])
  check(body.dial===p.hash && C.token(body.nonce),'identity')
  C.verifyProof(G.remote(p.row).call,'challenge',body,sig)
  const id=C.hash('session',body)
  p.secret=C.agree(p.key,body.key,id,'call')
  p.key=null
  p.session=id
  p.packet={k:'finish',id,sig:C.signature(signing(identity,p.origin==='agent'),'finish',id),proof:C.mac(p.secret,'finish',id)}
}
function finish(p,message,now){
  valid(p,now,true)
  check(!p.verified && p.session===message.id,'replayed')
  C.verifyProof(signing(G.remote(p.row),p.origin==='agent'),'finish',p.session,message.sig)
  C.confirm(message.proof,C.mac(p.secret,'finish',p.session))
  p.verified=true
  p.packet=null
}
function ready(p,server,now){
  valid(p,now,true)
  check(p.verified && !p.packet && p.secret,'expired')
  const fields={id:p.session,server}
  p.packet={k:'ready',...fields,proof:C.mac(p.secret,'ready',fields)}
}
function connected(p,message,now){
  valid(p,now,false)
  const {id,server,proof}=message
  check(p.secret && p.session===id && !p.verified,'expired')
  C.confirm(proof,C.mac(p.secret,'ready',{id,server}))
  const original=G.remote(p.row).server
  check(endpoint(server)===server && (original==='lan'?server.startsWith('ws:'):server===original),'service')
  p.verified=true
  p.packet=null
}
function ticket(p,now){
  valid(p,now,p.host)
  check(p.verified && p.secret && !p.used,'expired')
  p.used=true
  return p.secret.toString('base64url')
}
function clear(p){
  p.closed=true
  p.key=p.packet=null
  p.secret?.fill(0)
  p.secret=null
}
module.exports={outgoing,incoming,respond,finish,ready,connected,ticket,clear,valid,timeout}
