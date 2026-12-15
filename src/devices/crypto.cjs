'use strict'

// Protocol v2 has its own domain. The renderer never receives an identity
// key, presence key, saved folder path from the peer or a reusable ticket.
const { generateKeyPairSync, createHash, createPublicKey, createPrivateKey, sign, verify,
  randomBytes, diffieHellman, hkdfSync, createHmac, timingSafeEqual, createCipheriv, createDecipheriv } = require('node:crypto')
const prefix='lumadesk/trust/2/'
function check(valid,code='invalid') {
  if (!valid) throw Object.assign(new Error(code),{code})
}
const nonce=()=>randomBytes(32).toString('base64url')
const token=v=>typeof v==='string' && /^[A-Za-z0-9_-]{43}$/.test(v) && Buffer.from(v,'base64url').toString('base64url')===v
function exact(o,fields) {
  check(o && Object.getPrototypeOf(o)===Object.prototype && Object.keys(o).length===fields.length &&
    fields.every(k=>Object.hasOwn(o,k)))
}
function canonical(v,depth=0) {
  check(depth<=10)
  if (Array.isArray(v)) return v.map(x=>canonical(x,depth+1))
  if (v && typeof v==='object') {
    check(Object.getPrototypeOf(v)===Object.prototype)
    return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k],depth+1)]))
  }
  check(v===null || typeof v==='boolean' || typeof v==='string' || Number.isSafeInteger(v))
  return v
}
const bytes=(name,data)=>Buffer.from(JSON.stringify([prefix+name,canonical(data)]))
const hash=(name,data)=>createHash('sha256').update(bytes(name,data)).digest('base64url')
const mac=(key,name,value)=>createHmac('sha256',key).update(bytes(name,value)).digest('base64url')
function confirm(value,expected){
  check(token(value) && timingSafeEqual(Buffer.from(value),Buffer.from(expected)),'identity')
}
const pub=key=>createPublicKey(key).export({format:'der',type:'spki'}).toString('base64url')
const generate=(kind='ed25519')=>generateKeyPairSync(kind).privateKey
const encode=key=>key.export({format:'der',type:'pkcs8'}).toString('base64url')
function key(value,kind,secret=false){
  check(typeof value==='string' && value.length<=128,'identity')
  try {
    const spec={key:Buffer.from(value,'base64url'),format:'der',type:secret?'pkcs8':'spki'}
    const out=secret?createPrivateKey(spec):createPublicKey(spec)
    const round=secret?encode(out):out.export({format:'der',type:'spki'}).toString('base64url')
    check(out.asymmetricKeyType===kind && round===value,'identity')
    return out
  } catch { check(false,'identity') }
}
const fingerprint=signing=>Buffer.from(hash('device',signing),'base64url').toString('hex')
  .slice(0,32).toUpperCase().match(/.{4}/g).join(' ')
const signature=(signing,context,data)=>sign(null,bytes(context,data),signing).toString('base64url')
function verifyProof(publicKey,context,data,sig){
  check(typeof sig==='string' && /^[A-Za-z0-9_-]{86}$/.test(sig) &&
    Buffer.from(sig,'base64url').toString('base64url')===sig &&
    verify(null,bytes(context,data),key(publicKey,'ed25519'),Buffer.from(sig,'base64url')),'identity')
}
function expand(secret,salt,info) {
  return Buffer.from(hkdfSync('sha256',secret,Buffer.from(salt,'base64url'),prefix+info,32))
}
function agree(privateKey,theirs,salt,info) {
  const shared=diffieHellman({privateKey,publicKey:key(theirs,'x25519')})
  try { return expand(shared,salt,info) } finally { shared.fill(0) }
}
function seal(secret,context,data) {
  const iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',secret,iv)
  cipher.setAAD(Buffer.from(prefix+context))
  const input=Buffer.from(JSON.stringify(data))
  try {
    const content=Buffer.concat([cipher.update(input),cipher.final()])
    return Buffer.concat([iv,cipher.getAuthTag(),content])
  } finally { input.fill(0) }
}
function open(secret,context,buf) {
  check(buf.length>28 && buf.length<=65536,'integrity')
  const cipher=createDecipheriv('aes-256-gcm',secret,buf.subarray(0,12))
  cipher.setAAD(Buffer.from(prefix+context))
  cipher.setAuthTag(buf.subarray(12,28))
  const plain=Buffer.concat([cipher.update(buf.subarray(28)),cipher.final()])
  try {return JSON.parse(plain.toString('utf8'))} finally {plain.fill(0)}
}
function generateIdentity(){
  return {sign:generate(),box:generate('x25519'),data:randomBytes(32)}
}
function transportKey(id,service) {
  // Each service sees its own routing public key. It is never a device
  // identity or an authorization to view, control or inspect a device.
  const seed=expand(id.data,hash('server',service),'inbox-key')
  try {
    return createPrivateKey({key:Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),seed]),
      format:'der',type:'pkcs8'})
  } finally { seed.fill(0) }
}
module.exports={check,exact,nonce,token,hash,mac,confirm,pub,generate,encode,key,fingerprint,
  signature,verifyProof,agree,expand,seal,open,generateIdentity,transportKey}
