'use strict'

// The connection is already authenticated. Use a distinct, reliable data
// channel with a bounded window so file payloads never queue on input.
const Files = (() => {
  const CHUNK = 32768
  const maxPayload = 48 * 1024
  const phases = new Set(['complete','canceled','failed'])
  const fault = code => Object.assign(Error(code), {code})
  function encode(id, value) {
    if (value.bytes === undefined) return JSON.stringify({id,value})
    if (!(value.bytes instanceof Uint8Array) || !value.bytes.length || value.bytes.length > CHUNK) throw fault('invalid')
    const buffer = new ArrayBuffer(17+value.bytes.length)
    const view = new DataView(buffer)
    view.setUint8(0,value.op === 'write' ? 1 : 2)
    view.setUint32(1,id)
    view.setUint32(5,value.job || 0)
    view.setFloat64(9,value.offset || 0)
    new Uint8Array(buffer,17).set(value.bytes)
    return buffer
  }
  function decode(data,host) {
    let id, value
    if (typeof data === 'string') {
      if (data.length > maxPayload) throw fault('invalid')
      const message = JSON.parse(data)
      id = message.id
      value = message.value
      if (!value || typeof value !== 'object' || Array.isArray(value) || value.bytes !== undefined) throw fault('invalid')
    } else {
      if (!(data instanceof ArrayBuffer) || data.byteLength<=17 || data.byteLength>CHUNK+17) throw fault('invalid')
      const view = new DataView(data)
      if (view.getUint8(0) !== (host ? 1 : 2)) throw fault('invalid')
      id = view.getUint32(1)
      const bytes = new Uint8Array(data,17)
      value = host ? {op:'write',job:view.getUint32(5),offset:view.getFloat64(9),bytes} : {bytes}
    }
    if (!Number.isSafeInteger(id) || id<1 || id>0xffffffff) throw fault('invalid')
    return {id,value}
  }
  function channel(pc,host,receive,onEnd) {
    const dc = pc.createDataChannel('files',{ negotiated:true, id:2, ordered:true })
    dc.binaryType = 'arraybuffer'
    const pending = new Map()
    let seq=0, last=0, inFlight=0, closed=false
    function close() {
      if (closed) return
      closed=true
      for (const p of pending.values()) p.finish({error:'offline'})
      pending.clear()
      dc.close()
      onEnd?.()
    }
    function send(id,value) {
      if (closed || dc.readyState !== 'open') throw fault('offline')
      if (dc.bufferedAmount > 512*1024) throw fault('busy')
      dc.send(encode(id,value))
    }
    dc.onclose = dc.onerror = close
    dc.onmessage = async ({data}) => {
      if (closed) return
      try {
        const {id,value} = decode(data,host)
        if (!host) { pending.get(id)?.finish(value); return }
        if (id<=last || ++inFlight>12) return close()
        last=id
        try {
          const result = await receive(value)
          if (!closed) send(id,result)
        } finally { inFlight-- }
      } catch { close() }
    }
    function request(value) {
      if (host || closed) return Promise.resolve({error:'offline'})
      if (pending.size>=10) return Promise.resolve({error:'busy'})
      const id = ++seq
      return new Promise(resolve => {
        const timer=setTimeout(() => finish({error:'timeout'}),30000)
        function finish(result) {
          clearTimeout(timer)
          pending.delete(id)
          resolve(result)
        }
        pending.set(id,{finish})
        try { send(id,value) } catch (e) { finish({error:e.code || 'offline'}) }
      })
    }
    return {request,close}
  }

  class Queue {
    constructor(local,remote,redraw,windowSize = () => 4) {
      Object.assign(this,{local,remote,redraw,windowSize})
      this.jobs=[]
      this.counter=0
    }
    pending(push,item,directory=null) {
      return this.jobs.some(j=>!phases.has(j.state) && j.push===push &&
        j.item.relative===item.relative && j.directory===directory)
    }
    enqueue(push,item,directory=null,destination='') {
      if (this.closed || item.directory || this.jobs.length>=100) return false
      if (this.pending(push,item,directory)) return false
      const job = {job:++this.counter,push,item,directory,destination,size:item.size,received:0,state:'queued'}
      this.jobs.push(job)
      this.redraw()
      this.pump()
      return true
    }
    change(job,state) { job.state=state; this.redraw() }
    pause(job) {
      if (!['queued','running','starting'].includes(job.state)) return
      job.paused=true
      this.change(job,'paused')
    }
    resume(job) {
      if (!job.paused || job.canceled) return
      job.paused=false
      this.change(job,this.current===job ? 'running' : 'queued')
      job.wake?.()
      this.pump()
    }
    cancel(job) {
      if (phases.has(job.state) || job.state==='verifying') return
      job.canceled=true
      job.paused=false
      job.wake?.()
      this.change(job,this.current===job ? 'canceling':'canceled')
    }
    pauseAll() { for (const job of this.jobs) this.pause(job) }
    clear() { this.jobs=this.jobs.filter(j=>!phases.has(j.state)); this.redraw() }
    close() {
      this.closed=true
      for (const job of this.jobs) this.cancel(job)
    }
    async pump() {
      if (this.current || this.closed) return
      const job = this.jobs.find(j=>j.state==='queued')
      if (!job) return
      this.current=job
      this.change(job,'starting')
      const read = job.push ? this.local : this.remote
      const write = job.push ? this.remote : this.local
      const call = async (side,op,params) => {
        const r=await side({op,job:job.job,...params})
        if (r?.error) throw fault(r.error)
        if (!r) throw fault('offline')
        return r
      }
      const resumePoint=async () => {
        while (job.paused && !job.canceled && !this.closed) {
          await new Promise(resolve=>{job.wake=resolve})
          job.wake=null
        }
        if (job.canceled || this.closed) throw fault('canceled')
      }
      try {
        const meta=await call(read,'readStart',{id:job.item.id})
        if (meta.size!==job.size || !Number.isSafeInteger(meta.size) || meta.size<0 ||
            meta.name!==job.item.relative.split('/').at(-1)) throw fault('changed')
        await resumePoint()
        await call(write,'writeStart',{size:meta.size,name:meta.name,directory:job.directory})
        await resumePoint()
        this.change(job,'running')
        let offset=0
        while (offset<meta.size) {
          await resumePoint()
          const offsets=[]
          const window=Math.min(6,Math.max(1,this.windowSize()))
          while (offsets.length<window && offset<meta.size) { offsets.push(offset); offset+=CHUNK }
          const blocks=await Promise.all(offsets.map(position=>call(read,'read',{offset:position})))
          await resumePoint()
          const replies=await Promise.all(blocks.map(({bytes},i)=>{
            if (!(bytes instanceof Uint8Array) || bytes.length!==Math.min(CHUNK,meta.size-offsets[i])) throw fault('integrity')
            return call(write,'write',{offset:offsets[i],bytes})
          }))
          for(let i=0;i<replies.length;i++) {
            if (replies[i].received!==offsets[i]+blocks[i].bytes.length) throw fault('integrity')
            job.received=replies[i].received
          }
          this.redraw()
          if (window===1) await new Promise(resolve=>setTimeout(resolve,8))
        }
        await resumePoint()
        this.change(job,'verifying')
        const source=await call(read,'finish')
        if (!/^[0-9a-f]{64}$/.test(source.digest) || source.size!==meta.size) throw fault('integrity')
        const receipt=await call(write,'finish',{digest:source.digest})
        if (!receipt.saved || receipt.digest!==source.digest || receipt.size!==meta.size) throw fault('integrity')
        job.digest=receipt.digest
        this.change(job,'complete')
      } catch (err) {
        await Promise.allSettled([call(read,'abort'),call(write,'abort')])
        job.error=err.code || 'io'
        this.change(job,job.canceled ? 'canceled' : 'failed')
      } finally {
        this.current=null
        if (!this.closed) this.pump()
      }
    }
  }
  return { channel, Queue, encode, decode, CHUNK }
})()
if (typeof module !== 'undefined') module.exports = Files
