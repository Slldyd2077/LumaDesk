'use strict'

// The connection is already authenticated. Use a distinct, reliable data
// channel with a bounded window so file payloads never queue on input.
const Files = (() => {
  const CHUNK = 32768
  const maxPayload = 48 * 1024
  const phases = new Set(['complete','canceled','failed','skipped','folder'])
  const fault = code => Object.assign(Error(code), {code})
  function encode(id, value) {
    if (value.bytes === undefined) return JSON.stringify({id,value})
    if (!(value.bytes instanceof Uint8Array) || !value.bytes.length || value.bytes.length > CHUNK) throw fault('invalid')
    const extended=value.op==='write' && value.version===2
    const start=extended?25:17
    const buffer = new ArrayBuffer(start+value.bytes.length)
    const view = new DataView(buffer)
    view.setUint8(0,extended?3:value.op==='write'?1:2)
    if(extended){
      if(!Number.isInteger(value.slot)||value.slot<1||value.slot>128||
         !Number.isInteger(value.generation)||value.generation<1||value.generation>0xffffffff)throw fault('expired')
      view.setUint32(17,value.slot)
      view.setUint32(21,value.generation)
    }
    view.setUint32(1,id)
    view.setUint32(5,value.job || 0)
    view.setFloat64(9,value.offset || 0)
    new Uint8Array(buffer,start).set(value.bytes)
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
      if (!(data instanceof ArrayBuffer) || data.byteLength<=17 || data.byteLength>CHUNK+25) throw fault('invalid')
      const view = new DataView(data)
      const type=view.getUint8(0),start=type===3?25:17
      if((host?type!==1&&type!==3:type!==2)||data.byteLength<=start||data.byteLength>CHUNK+start)throw fault('invalid')
      id=view.getUint32(1)
      const bytes=new Uint8Array(data,start)
      value=host?{op:'write',job:view.getUint32(5),offset:view.getFloat64(9),bytes}:{bytes}
      if(type===3){value.slot=view.getUint32(17);value.generation=view.getUint32(21)}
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
        const verify=['finish','readPrefix','writeStart'].includes(value.op)
        const timer=setTimeout(()=>finish({error:'timeout'}),verify?150000:30000)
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

  const terminal=job=>phases.has(job.state)
  const maxJobs=2048
  class Queue {
    constructor(local,remote,redraw,windowSize=()=>4){
      Object.assign(this,{local,remote,redraw,windowSize})
      this.jobs=[]
      this.counter=0
    }
    pending(push,item,directory=null){
      return this.jobs.some(j=>!terminal(j) && j.push===push &&
        j.item.relative===item.relative && j.directory===directory)
    }
    make(push,item,directory,destination,parent){
      return {job:++this.counter,push,item,directory,destination,parent,
        size:item.directory?0:item.size,received:0,state:'queued'}
    }
    enqueue(push,item,directory=null,destination=''){
      return this.batch(push,[item],directory,destination)>0
    }
    batch(push,items,directory=null,destination=''){
      if(this.closed||!Array.isArray(items)||items.length>100||this.jobs.length+items.length>maxJobs)return 0
      let added=0
      for(const item of items){
        if(!item || this.pending(push,item,directory))continue
        this.jobs.push(this.make(push,item,directory,destination))
        added++
      }
      if(added){this.redraw();this.pump()}
      return added
    }
    change(job,state){job.state=state;this.redraw()}
    pause(job){
      if(!['queued','running','starting'].includes(job.state))return
      job.paused=true
      this.change(job,'paused')
    }
    resume(job){
      if(!job.paused||job.canceled||this.closed)return
      job.paused=false
      job.rate=null
      this.change(job,this.current===job?'running':'queued')
      job.wake?.()
      this.pump()
    }
    cancel(job){
      if(terminal(job)||job.state==='verifying')return
      job.canceled=true
      job.paused=false
      job.wake?.()
      this.change(job,this.current===job?'canceling':'canceled')
      if(job.item.directory)for(const child of this.jobs)if(child.parent===job)this.cancel(child)
    }
    retry(job,conflict,rename){
      if(this.closed || job.state!=='failed' || !this.jobs.includes(job) ||
         this.pending(job.push,job.item,job.directory))return false
      if(job.parent && !job.parent.folder)return false
      if(conflict==='skip'){this.change(job,'skipped');return true}
      if(conflict==='replace' && job.push)return false
      if(conflict==='rename' && !rename)return false
      Object.assign(job,{conflict,rename,received:0,error:null,paused:false,canceled:false,rate:null,speed:0,
        digest:null,savedId:null,resumed:0,actualName:null})
      this.change(job,'queued')
      this.pump()
      return true
    }
    pauseAll(){for(const job of this.jobs)this.pause(job)}
    resumeAll(){for(const job of this.jobs)this.resume(job)}
    cancelAll(){for(const job of this.jobs)this.cancel(job)}
    clear(){this.jobs=this.jobs.filter(j=>!terminal(j));this.redraw()}
    close(preserve=false){
      this.closed=true
      this.preserve=preserve
      this.cancelAll()
    }
    async expand(job,call,read,resumePoint){
      let plan,total,skipped=0
      const rows=[],entries=new Map()
      do{
        await resumePoint()
        const data=plan?await call(read,'treePage',{plan,offset:rows.length}):await call(read,'tree',{id:job.item.id})
        if(!Number.isSafeInteger(data.total)||data.total<1||data.total>1024||
           this.jobs.length+data.total-1>maxJobs)throw fault('limit')
        if(!Array.isArray(data.rows)||!data.rows.length||data.rows.length>12||data.offset!==rows.length||
           typeof data.plan!=='string'||data.plan.length>64||plan && (data.plan!==plan||data.total!==total)||
           !Number.isInteger(data.skipped)||data.skipped<0)throw fault('invalid')
        plan=data.plan;total=data.total;skipped=data.skipped
        for(const item of data.rows){
          if(!item || typeof item.id!=='string'||item.id.length>64||typeof item.directory!=='boolean' ||
             typeof item.relative!=='string'||item.relative.length>1500||entries.has(item.id)||
             !Number.isSafeInteger(item.size)||item.size<0||rows.length>=total)throw fault('invalid')
          if(!rows.length){
            if(item.id!==job.item.id||item.relative!==job.item.relative||!item.directory||item.parent!==null)throw fault('changed')
          }else{
            const parent=entries.get(item.parent)
            if(!parent?.directory||item.relative.split('/').slice(0,-1).join('/')!==parent.relative)throw fault('invalid')
          }
          const part=item.relative.split('/').at(-1)
          if(!part||part.startsWith('.')||/[\\\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(part))throw fault('invalid')
          entries.set(item.id,item);rows.push(item)
        }
      }while(rows.length<total)
      return {items:rows.slice(1),skipped}
    }
    acknowledge(job,received){
      job.received=received
      const now=performance.now()
      if(!job.rate)job.rate=[now,received]
      const [start,from]=job.rate
      if(now-start>=350){
        const current=1000*(received-from)/(now-start)
        job.speed=job.speed ? .6*current+.4*job.speed : current
        job.rate=[now,received]
      }
      this.redraw()
    }
    async pump(){
      if(this.current||this.closed)return
      const job=this.jobs.find(j=>j.state==='queued' && (!j.parent || terminal(j.parent)))
      if(!job)return
      this.current=job
      this.change(job,'starting')
      const read=job.push?this.local:this.remote
      const write=job.push?this.remote:this.local
      const call=async(side,op,params)=>{
        const r=await side({op,job:job.job,...params})
        if(r?.error)throw fault(r.error)
        if(!r)throw fault('offline')
        return r
      }
      const resumePoint=async()=>{
        while(job.paused&&!job.canceled&&!this.closed){
          await new Promise(resolve=>{job.wake=resolve})
          job.wake=null
        }
        if(job.canceled||this.closed)throw fault('canceled')
      }
      try{
        await resumePoint()
        if(job.parent&&!job.parent.folder)throw fault('parent')
        const directory=job.parent?.folder||job.directory
        const sourceName=job.item.relative.split('/').at(-1)
        const name=job.conflict==='rename'?job.rename:sourceName
        if(job.item.directory){
          const list=job.parent?null:await this.expand(job,call,read,resumePoint)
          await resumePoint()
          const result=await call(write,'mkdir',{name,directory})
          if(!result.folder||typeof result.folder!=='string'||result.folder.length>64)throw fault('invalid')
          job.folder=result.folder
          job.existing=result.existing===true
          if(list){
            const parents=new Map([[job.item.id,job]])
            job.skipped=list.skipped
            for(const item of list.items){
              const parent=parents.get(item.parent)
              const dest=job.destination+' / '+item.relative.slice(job.item.relative.lastIndexOf('/')+1,item.relative.lastIndexOf('/'))
              const child=this.make(job.push,item,null,dest,parent)
              if(job.paused)this.pause(child)
              if(job.canceled)this.cancel(child)
              this.jobs.push(child)
              if(item.directory)parents.set(item.id,child)
            }
          }
          this.change(job,'folder')
          return
        }
        const meta=await call(read,'readStart',{id:job.item.id})
        if(meta.size!==job.size || !Number.isSafeInteger(meta.size) || meta.size<0 ||
           meta.name!==sourceName)throw fault('changed')
        await resumePoint()
        const prepared=await call(write,'writeStart',{size:meta.size,name,directory,
          stamp:meta.stamp,conflict:job.conflict})
        if(prepared.skipped){
          await call(read,'abort')
          this.change(job,'skipped')
          return
        }
        if(!prepared.ready)throw fault('invalid')
        let offset=0
        if(prepared.offset!==undefined){
          if(!meta.stamp || !Number.isSafeInteger(prepared.offset)||prepared.offset<1||prepared.offset>meta.size)
            throw fault('integrity')
          await resumePoint()
          const prefix=await call(read,'readPrefix',{offset:prepared.offset,proof:prepared.proof})
          if(prefix.offset!==prepared.offset)throw fault('integrity')
          offset=job.received=job.resumed=prefix.offset
        }
        await resumePoint()
        job.actualName=prepared.name||name
        job.rate=[performance.now(),offset]
        this.change(job,'running')
        // Bounded sliding window. Disk reads overlap the preceding writes
        // without placing file chunks on the input channel. Only the oldest
        // write receipt advances the visible contiguous prefix.
        const reads=[],writes=[]
        const checked=promise=>promise.then(value=>({value}),error=>({error}))
        while(offset<meta.size || reads.length || writes.length){
          await resumePoint()
          const window=Math.min(6,Math.max(1,this.windowSize()))
          while(offset<meta.size && reads.length+writes.length<window){
            reads.push({offset,pending:checked(call(read,'read',{offset}))})
            offset+=CHUNK
          }
          if(writes.length && (!reads.length || writes.length>=Math.ceil(window/2))){
            const {end,pending}=writes.shift()
            const result=await pending
            if(result.error)throw result.error
            if(result.value.received!==end)throw fault('integrity')
            this.acknowledge(job,end)
            if(window===1)await new Promise(resolve=>setTimeout(resolve,8))
          }else if(reads.length){
            const part=reads.shift()
            const result=await part.pending
            if(result.error)throw result.error
            const {bytes}=result.value
            if(!(bytes instanceof Uint8Array)||bytes.length!==Math.min(CHUNK,meta.size-part.offset))throw fault('integrity')
            await resumePoint()
            writes.push({end:part.offset+bytes.length,pending:checked(call(write,'write',{offset:part.offset,bytes}))})
          }
        }
        await resumePoint()
        this.change(job,'verifying')
        const source=await call(read,'finish')
        if(!/^[0-9a-f]{64}$/.test(source.digest)||source.size!==meta.size)throw fault('integrity')
        if(this.closed)throw fault('offline')
        const receipt=await call(write,'finish',{digest:source.digest})
        if(!receipt.saved||receipt.digest!==source.digest||receipt.size!==meta.size||
           receipt.name!==undefined&&receipt.name!==job.actualName)throw fault('integrity')
        job.digest=receipt.digest
        job.savedId=receipt.savedId
        job.previous=receipt.previous
        this.change(job,'complete')
      }catch(err){
        if(!this.preserve && !job.item.directory)await Promise.allSettled([call(read,'abort'),call(write,'abort')])
        job.error=err.code||'io'
        this.change(job,job.canceled?'canceled':'failed')
      }finally{
        this.current=null
        if(!this.closed)this.pump()
      }
    }
  }
  return {channel,Queue,terminal,encode,decode,CHUNK}
})()
if(typeof module!=='undefined')module.exports=Files
