'use strict'

// Review-only protocol primitives. This module never opens a transport.
const { generateKeyPairSync, createHash, createPublicKey, createPrivateKey, sign, verify,
  randomBytes, diffieHellman, hkdfSync, createHmac, timingSafeEqual } = require('node:crypto')
const prefix='lumadesk-simulation/1/'
const check=(ok,reason='invalid')=>{ if (!ok) throw Error(reason) }
const nonce=()=>randomBytes(32).toString('base64url')
const token=s=>typeof s==='string' && /^[A-Za-z0-9_-]{43}$/.test(s)
function encode(value) {
  if (Array.isArray(value)) return value.map(encode)
  if (value && typeof value==='object') {
    check(Object.getPrototypeOf(value)===Object.prototype)
    return Object.fromEntries(Object.keys(value).sort().map(k=>[k,encode(value[k])]))
  }
  check(typeof value==='string'||typeof value==='boolean'||Number.isSafeInteger(value))
  return value
}
const bytes=(name,payload)=>Buffer.from(JSON.stringify([prefix+name,encode(payload)]))
const digest=(name,payload)=>createHash('sha256').update(bytes(name,payload)).digest('base64url')
const keyPair=(type='ed25519')=>generateKeyPairSync(type)
const publicPart=key=>key.export({format:'der',type:'spki'}).toString('base64url')
const secretPart=key=>key.export({format:'der',type:'pkcs8'}).toString('base64url')
function load(data,privateKey=false,kind='ed25519') {
  check(typeof data==='string' && data.length>0 && data.length<=128)
  try {
    const key=Buffer.from(data,'base64url')
    const result=privateKey?createPrivateKey({key,format:'der',type:'pkcs8'}):createPublicKey({key,format:'der',type:'spki'})
    check(result.asymmetricKeyType===kind && (privateKey?secretPart(result):publicPart(result))===data)
    return result
  } catch { throw Error('identity') }
}
const signature=(key,kind,body)=>sign(null,bytes(kind,body),key).toString('base64url')
function authenticate(pub,kind,body,proof) {
  check(typeof proof==='string' && /^[a-zA-Z0-9_-]{86}$/.test(proof) &&
    verify(null,bytes(kind,body),load(pub),Buffer.from(proof,'base64url')),'identity')
}
function derive(ours,theirs,session) {
  const shared=diffieHellman({privateKey:ours,publicKey:load(theirs,false,'x25519')})
  try {
    return Buffer.from(hkdfSync('sha256',shared,Buffer.from(session,'base64url'),prefix+'session',32))
  } finally { shared.fill(0) }
}
function confirmation(secret,id) {
  return createHmac('sha256',secret).update(bytes('ready',id)).digest('base64url')
}
function confirmed(secret,id,proof) {
  check(token(proof) && timingSafeEqual(Buffer.from(confirmation(secret,id)),Buffer.from(proof)),'identity')
}
function code(id) {
  const n=Buffer.from(digest('compare',id),'base64url').readUInt32BE(0) % 1000000
  return String(n).padStart(6,'0')
}
function fingerprint(pub) {
  const hex=createHash('sha256').update(Buffer.from(pub,'base64url')).digest('hex')
  return hex.slice(0,24).toUpperCase().match(/.{4}/g).join(' ')
}
module.exports={check,nonce,token,digest,keyPair,publicPart,secretPart,load,signature,authenticate,derive,confirmation,confirmed,code,fingerprint}
