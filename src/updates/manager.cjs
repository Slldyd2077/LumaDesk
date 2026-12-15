'use strict'
const catalog=require('./catalog.cjs')
const errors=new Set(['busy','source','unsupported','signature','integrity','network','manifest','timeout','space',
  'canceled','changed','activity','backup','install','storage','permission','rollback','interrupted','unavailable'])
const reason=e=>errors.has(e?.message)?e.message:'unavailable'

// This manager runs only in the main process. A renderer can choose a
// channel but cannot provide a package, release metadata or installer path.
function updater(io,feed=catalog){
  const {version,platform}=io
  const state={current:version,platform,installed:io.installed,channel:'preview',phase:'idle',received:0}
  let operation,stage,asset,closed=false,dispatch=false,prior
  const allowed=()=>!closed&&!dispatch&&io.idle()
  function publish(fields){
    Object.assign(state,fields)
    if(!closed)io.changed({...state})
  }
  const snapshot=()=>({...state})
  async function status(){
    if(!operation&&!dispatch){
      const r=await io.previous().catch(()=>({outcome:'unconfirmed'}))
      if(!operation&&!dispatch){
        prior=r
        state.outcome=r?.outcome||null
        state.rollback=r?.canRestore?r.previous:null
      }
    }
    return snapshot()
  }
  async function discard(){
    if(!stage)return
    const old=stage
    stage=null
    await io.discard(old)
  }
  async function run(op,channel){
    if(op==='status')return status()
    if(op==='cancel'){
      if(!dispatch && operation && ['checking','downloading','verifying'].includes(state.phase))
        operation.abort(Error('canceled'))
      if(allowed() && !operation && stage && state.verified){
        operation=new AbortController()
        try{
          await discard()
          publish({phase:'available',received:0,verified:false,signature:null,error:null})
        }finally{operation=null}
      }
      return snapshot()
    }
    if(!allowed()||operation)throw Error('busy')
    const task=operation=new AbortController()
    const {signal}=task
    const guard=()=>{
      signal.throwIfAborted()
      if(!allowed())throw Error('activity')
    }
    const timer=setTimeout(()=>task.abort(Error('timeout')),op==='check'?45000:900000)
    try{
      if(op==='check'){
        feed.pin(channel)
        await discard()
        asset=null
        publish({phase:'checking',channel,received:0,candidate:null,verified:false,signature:null,error:null})
        const result=await feed.catalog(channel,platform,signal)
        guard()
        asset=result
        const phase=!result?'empty':feed.compare(result.version,version)>0?'available':
          result.version===version?'current':'ahead'
        publish({candidate:asset,phase})
      }else if(op==='download'){
        if(!io.installed)throw Error('unsupported')
        if(!asset || feed.compare(asset.version,version)<=0 || stage)throw Error('changed')
        publish({phase:'downloading',received:0,error:null,signature:null,verified:false})
        stage=await io.prepare(asset)
        guard()
        let last=0
        const onBytes=n=>{
          guard()
          const now=Date.now()
          if(now-last<130 && n!==asset.size)return
          last=now
          publish({received:n})
        }
        const file=await feed.download(stage.dir,asset,onBytes,signal)
        guard()
        publish({phase:'verifying'})
        const signature=await io.inspect(file,asset)
        guard()
        if(signature!==asset.signature)throw Error('signature')
        publish({phase:'verified',signature,verified:true})
      }else if(op==='install'||op==='rollback'){
        const rollback=op==='rollback'
        if(!io.installed||!io.foreground())throw Error('permission')
        if(rollback){
          if(!prior?.canRestore || state.rollback!==prior.previous)throw Error('rollback')
        }else if(!asset||!stage||!state.verified||state.signature!==asset.signature||
          feed.compare(asset.version,version)<=0)throw Error('changed')
        const request=rollback?{op,previous:prior,version}:{op,asset,stage,version}
        if(!await io.confirm(request))return snapshot()
        guard()
        if(!io.foreground())throw Error('activity')
        publish({phase:'preparing',error:null})
        // A download can stay on disk between review and consent. Verify
        // the same release metadata and bytes again before any handoff.
        if(!rollback){
          const fresh=await feed.catalog(asset.channel,platform,signal)
          if(!fresh||fresh.sha256!==asset.sha256||fresh.tag!==asset.tag||fresh.size!==asset.size)throw Error('changed')
          await feed.verify(stage.file,asset,signal)
        }
        guard()
        const launch=await io.authorize(request,signal)
        guard()
        if(!io.foreground())throw Error('activity')
        dispatch=true
        try{await launch()}catch(e){dispatch=false;throw e}
        stage=null
        publish({phase:'handoff',verified:false})
        io.quit()
      }else if(op==='show'){
        if(!stage || !state.verified)throw Error('unavailable')
        await feed.verify(stage.file,asset,signal)
        guard()
        io.reveal(stage.file)
      }else throw Error('unsupported')
    }catch(e){
      const failure=reason(signal.aborted?signal.reason:e)
      if(op==='download'||op==='install'&&!['activity','permission'].includes(failure)||
         op==='show'&&failure==='integrity')await discard().catch(()=>{})
      publish({phase:'error',error:failure,verified:!!stage&&!!state.verified})
    }finally{
      clearTimeout(timer)
      operation=null
    }
    return snapshot()
  }
  return {run,status,get busy(){return !!operation||dispatch},
    stop(){closed=true;operation?.abort(Error('canceled'));if(!dispatch&&!operation)void discard().catch(()=>{})}}
}
module.exports={updater,reason}
