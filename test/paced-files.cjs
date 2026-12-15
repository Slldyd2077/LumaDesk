'use strict'

// This adapter is imported by the disposable test bootstrap only. Delay
// real source reads. Never synthesize data, receipts, activity or clocks.
const {setTimeout:delay}=require('node:timers/promises')
function pace(folder,stats){
  const query=folder.query
  const starts=new Map()
  folder.query=async function(message,...args){
    const {job,op,offset}=message
    if(op==='read' && starts.has(job)){
      const {started,bytes,duration}=starts.get(job)
      const wait=started+offset*duration/bytes-performance.now()
      if(wait>0)await delay(wait)
    }
    const result=await query(message,...args)
    if(op==='readStart'&&!result.error && stats.paceMs>0 && result.size>0)
      starts.set(job,{bytes:result.size,started:performance.now(),duration:stats.paceMs})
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
