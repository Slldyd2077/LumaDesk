'use strict'

// Each renderer has its own time origin. Bracket its monotonic timestamp
// between two reads on the test controller. Do not assume symmetric IPC.
async function sample(page,count=16) {
  const session=await page.context().newCDPSession(page)
  const expression="performance.timeOrigin+performance.now()"
  let lower=-Infinity,upper=Infinity
  for(let i=0;i<count;i++) {
    const send=performance.now()
    const {result:{value:measured}}=await session.send('Runtime.evaluate',{expression})
    const receive=performance.now()
    // Account for Chromium's timer quantization.
    lower=Math.max(lower,measured-receive-.2)
    upper=Math.min(upper,measured-send+.2)
  }
  await session.detach()
  return [lower,upper]
}
async function observe(host,viewer) {
  const h=await sample(host),v=await sample(viewer)
  if(h[0]>h[1]||v[0]>v[1])return null
  return [h[0]-v[1],h[1]-v[0]]
}
const round=value=>Number(value.toFixed(3))
function measure(raw,before,after,summary) {
  if(!raw.length||!raw.every(Number.isFinite))throw Error('No valid input timing samples')
  const rawMinMs=round(Math.min(...raw)),rawMaxMs=round(Math.max(...raw))
  const bounds={samples:raw.length,rawMinMs,rawMaxMs,negativeRaw:raw.filter(value=>value<0).length}
  if(!before||!after||before[0]>after[1]||after[0]>before[1])return {bounds,estimate:null,error:'unstable-clock'}
  const lo=Math.min(before[0],after[0]),hi=Math.max(before[1],after[1])
  const center=(lo+hi)/2,uncertainty=(hi-lo)/2
  Object.assign(bounds,{hostMinusViewerMs:round(center),uncertaintyMs:round(uncertainty)})
  if(Math.min(...raw)<lo)throw Error('Received before dispatch outside measured clock bounds: '+JSON.stringify(bounds))
  const adjusted=raw.map(value=>value-center)
  if(uncertainty>2||adjusted.some(ms=>ms<0))return {bounds,estimate:null,error:'below-clock-resolution'}
  return {bounds,estimate:summary(adjusted)}
}
module.exports={observe,measure}
