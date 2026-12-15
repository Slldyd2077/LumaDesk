'use strict'
const fs = require('node:fs/promises')
const { constants } = require('node:fs')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const chunkBytes = 32768
const failure = error => ({ error })
const same = (a,b) => !!(a && b && a.dev === b.dev && a.ino === b.ino)
const regular = (a,b) => same(a,b) && b.isFile() && a.size === b.size && a.mtimeNs === b.mtimeNs
const portable = name => typeof name === 'string' && Buffer.byteLength(name) <= 255 &&
  !/^[. ]|[. ]$|[\x00-\x1f\x7f-\x9f\\/:*?"<>|\u202a-\u202e\u2066-\u2069]/.test(name) &&
  !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)|^(?:desktop\.ini|autorun\.inf)$/i.test(name) &&
  name.length > 0
const ioError = error => error.code === 'EEXIST' ? 'exists' :
  ['ENOSPC','EDQUOT'].includes(error.code) ? 'space' : ['EACCES','EPERM','EROFS'].includes(error.code) ? 'access' : 'io'

// One serialized stream in either direction per explicitly selected folder.
// Local blobs are never loaded wholesale and a filename is never executed.
function transfers({root, checked, lookup, valid}) {
  let stream, chain = Promise.resolve(), pending = 0, closed = false
  async function discard() {
    const job = stream
    stream = undefined
    if (!job) return
    if (job.handle) await job.handle.close().catch(() => {})
    if (job.temp) {
      const info = await fs.lstat(job.temp,{bigint:true}).catch(() => null)
      if (same(info,job.staged)) await fs.unlink(job.temp).catch(() => {})
    }
  }
  async function begin(request, current) {
    if (stream) return failure('busy')
    if (!Number.isSafeInteger(request.job) || request.job < 1) return failure('query')
    if (!await valid() || closed || !current()) return failure('expired')
    const base = { job:request.job, offset:0, hash:createHash('sha256') }
    if (request.op === 'readStart') {
      const item = lookup(request.id)
      if (!item || !regular(item.info,await checked(item.file)) || item.info.nlink > 1n) return failure('changed')
      const handle = await fs.open(item.file,constants.O_RDONLY | (constants.O_NOFOLLOW || 0))
      stream = { ...base, handle, item, size:Number(item.info.size) }
      const actual = await handle.stat({bigint:true})
      if (!regular(item.info,actual) || !Number.isSafeInteger(stream.size) || closed || !current()) {
        await discard()
        return failure('changed')
      }
      return { name:path.basename(item.file),size:stream.size }
    }
    const {name, size} = request
    if (!portable(name) || !Number.isSafeInteger(size) || size < 0) return failure('name')
    const entry = request.directory == null ? null : lookup(request.directory)
    if (request.directory != null && !entry?.directory) return failure('expired')
    const dir = entry ? entry.file : root
    const parent = await checked(dir)
    if (!parent?.isDirectory() || (entry && !same(entry.info,parent))) return failure('changed')
    const target = path.join(dir,name)
    try { await fs.lstat(target); return failure('exists') }
    catch (error) { if (error.code !== 'ENOENT') throw error }
    const volume = await fs.statfs(dir,{bigint:true})
    if (volume.bavail*volume.bsize < BigInt(size)) return failure('space')
    if (closed || !current() || !same(parent,await checked(dir))) return failure('expired')
    const temp = path.join(dir,'.lumadesk-transfer-'+randomUUID()+'.part')
    const handle = await fs.open(temp,'wx',0o600)
    stream = { ...base, handle, temp, parent, dir, target, size }
    stream.staged = await handle.stat({bigint:true})
    if (!same(stream.staged,await checked(temp))) { await discard(); return failure('changed') }
    return { ready:true }
  }
  async function perform(request,current) {
    if (closed || !current()) return failure('expired')
    if (request.op === 'readStart' || request.op === 'writeStart') return begin(request,current)
    const job = stream
    if (!job || job.job !== request.job) return failure('expired')
    if (request.op === 'abort') { await discard(); return {aborted:true} }
    if (!job.temp && request.op === 'read') {
      if (job.offset !== request.offset || job.offset >= job.size) return failure('offset')
      const data = Buffer.alloc(Math.min(chunkBytes,job.size-job.offset))
      const {bytesRead} = await job.handle.read(data,0,data.length,job.offset)
      if (bytesRead !== data.length || closed || !current()) return failure('changed')
      job.hash.update(data)
      job.offset += bytesRead
      return {bytes:data}
    }
    if (job.temp && request.op === 'write') {
      const data = request.bytes
      if (!(data instanceof Uint8Array) || data.length === 0 || data.length > chunkBytes ||
          request.offset !== job.offset || data.length > job.size-job.offset) return failure('offset')
      const {bytesWritten} = await job.handle.write(data,0,data.length,job.offset)
      if (bytesWritten !== data.length) return failure('io')
      job.offset += data.length
      job.hash.update(data)
      return {received:job.offset}
    }
    if (request.op !== 'finish' || job.offset !== job.size) return failure('incomplete')
    const digest = job.hash.digest('hex')
    if (!job.temp) {
      const info = await job.handle.stat({bigint:true})
      if (!regular(job.item.info,info) || !regular(info,await checked(job.item.file)) ||
          closed || !current() || !await valid()) return failure('changed')
      await discard()
      return {digest, size:job.offset}
    }
    if (request.digest !== digest) return failure('integrity')
    await job.handle.sync()
    const written = await job.handle.stat({bigint:true})
    await job.handle.close()
    job.handle = null
    if (Number(written.size) !== job.size || written.nlink !== 1n || !same(job.staged,written) ||
        !await valid() || !same(job.parent,await checked(job.dir)) || !regular(written,await checked(job.temp)) ||
        closed || !current()) return failure('changed')
    // Publish without clobbering a file that appeared while receiving.
    // Hard links atomically reserve the final name on NTFS and APFS.
    try { await fs.link(job.temp,job.target) }
    catch (err) {
      if (!['ENOTSUP','EOPNOTSUPP','ENOSYS'].includes(err.code)) throw err
      await fs.copyFile(job.temp,job.target,constants.COPYFILE_EXCL)
    }
    const saved = await checked(job.target)
    if (!saved?.isFile() || Number(saved.size) !== job.size) return failure('io')
    await discard()
    return {saved:true,digest,size:job.size}
  }
  function request(message,current) {
    if (pending >= 16) return Promise.resolve(failure('busy'))
    pending++
    const task = chain.then(async () => {
      let result
      try { result = await perform(message,current) } catch (error) { result = failure(ioError(error)) }
      if (result.error && stream && stream.job === message.job && !['expired','busy'].includes(result.error)) await discard()
      pending--
      return result
    })
    chain = task.catch(() => {})
    return task
  }
  return { request, close() { closed=true; return chain.then(discard) } }
}
module.exports = {transfers,portable,chunkBytes}
