'use strict'

// Simulation only. No files, OS keychain, browser storage or user profile.
// The fixture owns the backing store across simulated process restarts.
const { randomBytes, createCipheriv, createDecipheriv } = require('node:crypto')

class MemoryVault {
  #key
  #data
  constructor(backing = new Map(), simulatedKey) {
    this.#data = backing
    this.#key = simulatedKey
  }
  get size() { return this.#data.size }
  ids() { return Array.from(this.#data.keys()) }
  read(id) {
    const blob=this.#data.get(id)
    if (!blob) return undefined
    try {
      const decipher=createDecipheriv('aes-256-gcm',this.#key,blob.subarray(0,12))
      decipher.setAAD(Buffer.from('lumadesk-review/v1/'+id))
      decipher.setAuthTag(blob.subarray(12,28))
      const clear=Buffer.concat([decipher.update(blob.subarray(28)),decipher.final()])
      try { return JSON.parse(clear.toString('utf8')) } finally { clear.fill(0) }
    } catch { throw Error('vault') }
  }
  save(id,value) {
    this.#key ||= randomBytes(32)
    const iv=randomBytes(12)
    const cipher=createCipheriv('aes-256-gcm',this.#key,iv)
    cipher.setAAD(Buffer.from('lumadesk-review/v1/'+id))
    const clear=Buffer.from(JSON.stringify(value))
    try {
      const body=Buffer.concat([cipher.update(clear),cipher.final()])
      this.#data.set(id,Buffer.concat([iv,cipher.getAuthTag(),body]))
    } finally { clear.fill(0) }
  }
  remove(id) { this.#data.delete(id) }
  destroy() {
    this.#data.clear()
    this.#key?.fill(0)
    this.#key=undefined
  }
}
module.exports={MemoryVault}
