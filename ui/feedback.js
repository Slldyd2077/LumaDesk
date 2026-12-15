'use strict'

// All durations use one endpoint's monotonic clock. We do not align the
// machines' wall clocks or interpret a new video frame as an app result.
const Feedback=(()=>{
  const stages=['first','live','still','encoding','receiving','decoding','rendering','paused','offline','switching','checking']
  const statuses=['initiated','sent','received','posted','focus-blocked','unconfirmed','failed']
  const blocked=new Set(['encoding','receiving','decoding','rendering','paused','offline','switching','first'])
  const delta=(value,old)=>Number.isFinite(value)&&Number.isFinite(old)&&value>=old?value-old:null
  function inspect(state,reading,now) {
    const old=state.last
    const gap=old?now-old.at:0
    state.last={...reading,at:now}
    const reset=!old || gap>6500 || gap<0
    function result(name){
      state.stage=name
      if(!blocked.has(name))state.since=undefined
      else state.since??=now
      const output={frameState:name,freezeCurrentMs:state.since===undefined?0:Math.max(0,now-state.since)}
      return {...output,blocked:blocked.has(name),refresh:name==='checking'||name==='receiving'||name==='rendering'}
    }
    if(reading.interrupted)return result('offline')
    if(reading.switching)return result('switching')
    if(reading.paused || reading.sourceLive===false)return result('paused')
    if(!reading.hasFirst)return result('first')
    if(reset){state.cause=null;return result('live')}
    const shown=delta(reading.presentationTotal,old.presentationTotal)
    const decoded=delta(reading.decodedTotal,old.decodedTotal)
    const incoming=delta(reading.receivedTotal,old.receivedTotal)
    const encoded=delta(reading.encodedTotal,old.encodedTotal)
    const source=delta(reading.sourceTotal,old.sourceTotal)
    const sent=delta(reading.sentTotal,old.sentTotal)
    // A still source can legally send nothing indefinitely. A contradiction
    // between consecutive stages, not elapsed time, prompts a refresh.
    let reason
    if(shown===0 && decoded>0)reason='rendering'
    else if(decoded===0 && incoming>0)reason='decoding'
    else if(incoming===0 && (sent>0 || (sent===null && encoded>0)))reason='receiving'
    else if(encoded===0 && source>3 && reading.active)reason='encoding'
    if(shown>0){state.cause=null;return result('live')}
    if(reason) {
      if(state.cause===reason || blocked.has(state.cause) && blocked.has(state.stage)){
        state.cause=reason
        return result(reason)
      }
      state.cause=reason
      return result('checking')
    }
    if(blocked.has(state.stage) && state.stage!=='first')return result(state.stage)
    state.cause=null
    return result(shown===0?'still':'live')
  }
  function quantiles(values){
    if(!values?.length)return {}
    const a=[...values].sort((a,b)=>a-b)
    const q=p=>a[Math.ceil(p*a.length)-1]
    return {p50:q(.5),p95:q(.95),p99:q(.99)}
  }
  function event(record,n,at,stamp) {
    const old=record.outcome
    const current=record.outcome={id:n,at,state:'initiated',observed:false}
    if(Number.isFinite(stamp) && at>=stamp && at-stamp<60000)current.localInputMs=at-stamp
    if(old && old.state==='sent')record.unanswered=(record.unanswered||0)+1
    return current
  }
  function sent(mark,when){
    mark.state='sent'
    mark.dataSendMs=when-mark.at
  }
  function ack(record,msg,when){
    const op=record.outcome
    if(!op || msg.receipt!==op.id || !['sent','received'].includes(op.state))return
    if(msg.type==='received'){
      op.receiptRttMs=when-op.at
      op.state='received'
    }else if(['posted','focus-blocked'].includes(msg.type)){
      op.state=msg.type
      op.ackAt=when
      if(Number.isFinite(msg.nativeMs) && msg.nativeMs>=0 && msg.nativeMs<=30000)op.nativeMs=msg.nativeMs
      if(Number.isFinite(msg.hostMs) && msg.hostMs>=0 && msg.hostMs<=30000)op.hostRoundMs=msg.hostMs
    }
  }
  function observe(record,metadata) {
    const op=record.outcome
    if(!op || op.observed || metadata.presentationTime<op.at || !Number.isFinite(metadata.expectedDisplayTime))return
    op.observed=true
    op.next=metadata.expectedDisplayTime-op.at
  }
  function read(record,now){
    const op=record?.outcome
    if(!op)return {}
    if(now-op.at>=5000 && ['sent','received'].includes(op.state))op.state='unconfirmed'
    return {inputState:op.state,frameAfterInput:op.observed,localInputMs:op.localInputMs,dataSendMs:op.dataSendMs,
      inputReceiveAckMs:op.receiptRttMs,nativeMs:op.nativeMs,inputToNextMs:op.next,
      inputAgeMs:now-op.at,inputHostRoundMs:op.hostRoundMs}
  }
  return {inspect,event,sent,ack,observe,read,quantiles,stages,statuses,blocked}
})()
if(typeof module!=='undefined')module.exports=Feedback
else window.Feedback=Feedback
