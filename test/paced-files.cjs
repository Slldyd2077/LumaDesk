'use strict'

// This adapter is imported by the disposable test bootstrap only. Delay
// real source reads. Never synthesize data, receipts, activity or clocks.
const {setTimeout:delay}=require('node:timers/promises')
function pace(folder,stats){
  const query=folder.query
  const starts=new Map()
  folder.query=async function(message,...args){
    const {job,op,offset}=message
    let result
    const plan=starts.get(job)
    if(op==='read' && plan){
      // The application serializes reads in the order they enter query().
      // Delaying each request independently can invert that order if the
      // renderer catches up after a stall. Preserve the same enqueue order
      // while retaining the original wall-clock schedule for every offset.
      const turn=plan.tail.then(async()=>{
        const wait=plan.started+offset*plan.duration/plan.bytes-performance.now()
        if(wait>0)await delay(wait)
        return query(message,...args)
      })
      plan.tail=turn.then(()=>{},()=>{})
      result=await turn
    }else result=await query(message,...args)
    if(result.error && ['read','write','readStart','writeStart','finish'].includes(op)){
      const errors=stats.transferErrors||=[]
      if(errors.length<6)errors.push({job,op,offset,error:result.error})
    }
    if(op==='readStart'&&!result.error && stats.paceMs>0 && result.size>0)
      starts.set(job,{bytes:result.size,started:performance.now(),duration:stats.paceMs,tail:Promise.resolve()})
    if(op==='abort'||op==='finish')starts.delete(job)
    if((op==='write'&&result.received>offset)||(op==='read'&&result.bytes?.length)){
      const measurements=stats.transfers||=(Object.create(null))
      const row=measurements[job]||={op,first:Date.now(),mono:performance.now(),count:0,bytes:0}
      row.count++
      row.bytes=op==='read'?offset+result.bytes.length:result.received
      row.elapsed=Math.floor(performance.now()-row.mono)
      row.last=Date.now()
    }
    return result
  }
  return folder
}
module.exports={pace}
