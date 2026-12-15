'use strict'

// A host-owned, in-memory grant. The peer supplies a name or an opaque
// result ID. It never supplies an operating-system path.
const fs = require('node:fs/promises')
const path = require('node:path')
const {transfers,portable} = require('./transfers.cjs')
const {tree} = require('./transfer-tree.cjs')
const {sameFile,unchanged}=require('./transfer-checkpoints.cjs')
const { randomUUID } = require('node:crypto')

const pageSize = 6
const limit = 120
const disallowed = /[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/
const normalize = value => value.normalize('NFC').toLowerCase()
const same = sameFile
const stat = file => fs.lstat(file,{bigint:true})
const denied = code => ({error:code})
function term(value) {
  if (typeof value !== 'string' || disallowed.test(value) || /[/\\:*?"<>|]/.test(value)) return null
  const text = value.trim()
  if (!text || text === '.' || text === '..' || text.length > 180) return null
  return normalize(text)
}
function within(root, candidate) {
  const rel = path.relative(root,candidate)
  return rel !== '..' && !rel.startsWith('..'+path.sep) && !path.isAbsolute(rel)
}

async function openFolder(chosen,{transfer=false,space}={}) {
  if (typeof chosen !== 'string' || !path.isAbsolute(chosen)) throw Error('Choose a folder')
  const original = await stat(chosen)
  if (!original.isDirectory() || original.isSymbolicLink()) throw Error('Choose a real folder')
  const root = await fs.realpath(chosen)
  if (root === path.parse(root).root) throw Error('Choose a folder within this volume')
  const identity = await stat(root)
  if (!same(original,identity)) throw Error('Folder changed')
  const name = path.basename(root)
  if (disallowed.test(name) || !name) throw Error('Invalid folder name')
  let generation = 0, closed = false, running = false, cache = null, lastRequest = -Infinity
  const token = randomUUID()
  const published = new Map()
  function publish(item) {
    if (published.size >= 4096) published.delete(published.keys().next().value)
    published.set(item.id,item)
    return item
  }
  const context={root,checked,lookup:id=>published.get(id),valid:rootIsValid,publish,portable,space}
  const plans=transfer?tree(context):null
  const io=transfer?transfers({...context,receipt:(file,info)=>
    publish({file,info,id:randomUUID(),saved:true}).id}):null
  async function rootIsValid() {
    const now = await stat(root)
    return now.isDirectory() && !now.isSymbolicLink() && same(identity,now) && await fs.realpath(root) === root
  }
  async function checked(file) {
    if (!within(root,file) || !await rootIsValid()) return null
    const parts=path.relative(root,file).split(path.sep)
    let parent=root
    for(const part of parts.slice(0,-1)){
      parent=path.join(parent,part)
      const dir=await stat(parent)
      if(!dir.isDirectory() || dir.isSymbolicLink() || dir.dev!==identity.dev)return null
    }
    const info = await stat(file)
    if (info.isSymbolicLink() || info.dev !== identity.dev) return null
    // Reject junctions, remounted trees, and aliases anywhere along the path.
    const real = await fs.realpath(file)
    return within(root,real) && path.relative(real,file) === '' ? info : null
  }
  function reset() {
    generation++
    cache = null
  }
  async function scan(query,current,browse=false,directory,sort,descending=false) {
    const q = browse ? '' : term(query)
    if (!browse && !q) return denied('query')
    const parent = directory == null ? null : published.get(directory)
    if (directory != null && (!parent?.directory || !transfer)) return denied('expired')
    const base = parent ? parent.file : root
    if (parent && !same(parent.info,await checked(base) || {})) return denied('changed')
    reset()
    const round = generation
    const active = () => !closed && round === generation && current()
    const matches = []
    const folders = [base]
    const end = performance.now()+4000
    let seen = 0, skipped = 0, partial = false
    // Iterating incrementally bounds memory even for a large user directory.
    for (let i=0; i<folders.length && !partial; i++) {
      if (!active()) return denied('expired')
      const dir = folders[i]
      try {
        const before = await checked(dir)
        if (!before?.isDirectory()) { skipped++; continue }
        const entries = await fs.opendir(dir)
        for await (const item of entries) {
          if (!active()) return denied('expired')
          if (++seen > 20000 || performance.now() > end) { partial = true; break }
          if (disallowed.test(item.name) || item.isSymbolicLink()) { skipped++; continue }
          const file = path.join(dir,item.name)
          if (item.name.startsWith('.lumadesk-transfer-') || item.name.startsWith('.')) continue
          if (!browse && item.isDirectory()) { folders.push(file); continue }
          if (!item.isFile() && !item.isDirectory()) continue
          const normalized = normalize(item.name)
          const pos = normalized.indexOf(q)
          if (pos === -1) continue
          const relative = path.relative(root,file)
          if (Buffer.byteLength(relative) > 1500) { skipped++; continue }
          let info
          try { info = await checked(file) } catch { skipped++; continue }
          if (!info || (!info.isFile() && !info.isDirectory()) || (info.isFile() && info.nlink > 1n)) { skipped++; continue }
          const rank = normalized === q ? 0 : pos === 0 ? 1 : 2
          matches.push({ id:randomUUID(), file, rank:info.isDirectory() ? -1 : rank, directory:info.isDirectory(), info,
            relative:relative.split(path.sep).join('/'), modified:Number(info.mtimeMs) })
          if (matches.length >= limit) { partial = true; break }
        }
        const after = await checked(dir)
        if (!after || !same(before,after)) return denied('changed')
      } catch {
        if (i === 0) return denied('access')
        skipped++
      }
    }
    if (!await rootIsValid() || !active()) return denied('expired')
    const key=['modified','size','type','name'].includes(sort)?sort:null
    const metric=m=>key==='size'?Number(m.info.size):key==='modified'?m.modified:
      key==='type'?normalize(path.extname(m.file)):normalize(m.relative)
    matches.sort((a,b)=>{
      if(a.directory!==b.directory)return a.directory?-1:1
      if(!key)return a.rank-b.rank || a.relative.localeCompare(b.relative)
      const x=metric(a),y=metric(b)
      return (descending===true?-1:1)*(typeof x==='number'?x-y:x.localeCompare(y)) || a.relative.localeCompare(b.relative)
    })
    cache = { matches, partial, skipped, search:randomUUID() }
    return page(0,cache.search)
  }
  function page(index, search) {
    if (!cache || search !== cache.search) return denied('expired')
    if (!Number.isSafeInteger(index) || index<0 || index >= Math.max(1,Math.ceil(cache.matches.length/pageSize))) return denied('query')
    const rows = cache.matches.slice(index*pageSize,index*pageSize+pageSize)
      .map(item => {
        const {id,relative,modified,directory,info} = publish(item)
        return {id,relative,modified,directory,size:directory ? undefined : Number(info.size)}
      })
    return { rows, search, index, pages:Math.ceil(cache.matches.length/pageSize), total:cache.matches.length,
      partial:cache.partial, skipped:cache.skipped }
  }
  async function query(message, current, reveal) {
    if (closed || !current()) return denied('expired')
    if (['readStart','writeStart','readPrefix','read','write','abort','finish'].includes(message?.op)) {
      return io ? io.request(message,current) : denied('denied')
    }
    if (running) return denied('busy')
    running = true
    const round = generation
    try {
      if (!await rootIsValid()) return denied('changed')
      if (closed || !current() || round !== generation) return denied('expired')
      const active=()=>!closed && current() && round===generation
      if(['tree','treePage','mkdir','showSaved'].includes(message.op)&&!transfer)return denied('denied')
      switch (message.op) {
        case 'tree':return await plans.snapshot(message.id,active)
        case 'treePage':return plans.page(message.plan,message.offset)
        case 'mkdir':return await plans.makeFolder(message,active)
        case 'showSaved':{
          const saved=published.get(message.id)
          if(!saved?.saved)return denied('expired')
          if(!unchanged(saved.info,await checked(saved.file))||!active())return denied('changed')
          reveal(saved.file)
          return {requested:true,id:message.id}
        }
        case 'list':
          if (!transfer) return denied('denied')
          return await scan('',current,true,message.directory,message.sort,message.descending)
        case 'find': {
          const now = performance.now()
          if (now - lastRequest < 300) return denied('busy')
          lastRequest = now
          return await scan(message.query,current,false,message.directory,message.sort,message.descending)
        }
        case 'page': return page(message.index,message.search)
        case 'reveal': {
          if (!cache || cache.search !== message.search) return denied('expired')
          const item = cache.matches.find(m => m.id === message.id)
          if (!item) return denied('expired')
          const info = await checked(item.file).catch(() => null)
          if (!info?.isFile() || !same(item.info,info) || item.info.mtimeNs !== info.mtimeNs ||
              item.info.size !== info.size || !await rootIsValid()) return denied('changed')
          if (closed || !current() || round !== generation) return denied('expired')
          // The only permitted side effect is a request to highlight a file.
          // Do not open the file, pass it to a command, or read its contents.
          reveal(item.file)
          return { requested:true, id:item.id }
        }
        default: return denied('query')
      }
    } catch { return denied('access') }
    finally { running = false }
  }
  return { name, token, transfer, query, reset, stillValid:rootIsValid,
    sameRoot:other => other.hasIdentity(identity), hasIdentity:other=>same(identity,other),
    configure(options){if(!closed)io?.configure(options)},
    async drop(files,current){
      if(!plans||closed||!current())return denied('denied')
      try{return await plans.dropped(files,()=>!closed&&current())}catch{return denied('access')}
    },
    close(save=false){closed=true;reset();plans?.clear();published.clear();return io?.close(save)} }
}
module.exports = { openFolder, term, within }
