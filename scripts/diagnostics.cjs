'use strict'

// Read locally exported numeric data only. No filenames, clipboard content,
// addresses, invitations, raw JSON or guessed root causes in the output.
const fs = require('node:fs')
const {report} = require('../ui/stats.js')
function distribution(rows,key) {
  const v=rows.map(s=>s[key]).filter(Number.isFinite).sort((a,b)=>a-b)
  if (!v.length) return null
  const rank=p=>v[Math.ceil(v.length*p)-1]
  return {samples:v.length,min:v[0],p50:rank(0.5),p95:rank(0.95),max:v.at(-1)}
}
function summarize(data,from=0,to=Infinity) {
  if (data?.schema!==1 || !Array.isArray(data.samples) || data.samples.length>120 ||
      !Number.isFinite(from) || from<0 || !(to>from)) throw Error('invalid_report_or_range')
  const safe=report(data)
  const rows=safe.samples.filter(s=>Number.isFinite(s.ageMs) && s.ageMs>=from*1000 && s.ageMs<=to*1000)
  if (!rows.length) throw Error('empty_interval')
  const pick=keys=>Object.fromEntries(keys.map(k=>[k,distribution(rows,k)]))
  const values=k=>Array.from(new Set(rows.map(r=>r[k]).filter(v=>v!==undefined)))
  const sizes=[]
  for (const [i,r] of rows.entries()) {
    if (i && r.ageMs<rows[i-1].ageMs) throw Error('non_monotonic')
    if (!(r.receivedWidth && r.receivedHeight)) continue
    const size=r.receivedWidth+'x'+r.receivedHeight
    if (sizes.at(-1)?.size!==size) sizes.push({ageMs:r.ageMs,size,reason:r.reason,adjustment:r.adjustment})
  }
  const displayed=rows.filter(s=>Number.isFinite(s.presentedFps))
  return {
    schema:1, viewer:safe.viewer,viewerOS:safe.viewerOS,host:safe.host,hostOS:safe.hostOS,
    samples:rows.length,firstSampleMs:rows[0].ageMs,lastSampleMs:rows.at(-1).ageMs,
    routes:values('route'),codecs:values('codec'),modes:values('mode'),fastPlayout:values('fastPlayout'),
    fps:pick(['sourceFps','encodedFps','sentFps','receiveFps','decodedFps','presentedFps']),
    intervalsAtLeast30:displayed.length?displayed.filter(s=>s.presentedFps>=30).length:null,
    timingsMs:pick(['encodeMs','sendQueueMs','networkRttMs','jitterMs','bufferMs','decodeMs',
      'processingMs','compositorMs','localInputMs','dataSendMs','inputReceiveAckMs','nativeMs','freezeCurrentMs','gapP50Ms','gapP95Ms','gapP99Ms','maxFrameGapMs','inputAckMs','inputQueueMs','nextFrameMs','captureToDisplayMs']),
    transport:pick(['targetMbps','availableMbps','rateCapMbps','sendMbps','receiveMbps','packetLossPct','decoderDrops','playbackDrops','freezes']),
    sizes, interpretation:'Per-interval statistics. Idle frames included. The next frame may precede the result of the action.'
  }
}
module.exports={summarize}
if (require.main===module) {
  try {
    const [file,start,end,...extra]=process.argv.slice(2)
    if(!file || extra.length || (start!==undefined && !start.trim()) ||
       (end!==undefined && !Number.isFinite(Number(end)))) throw Error()
    const info=fs.lstatSync(file)
    if (!info.isFile() || info.size>2*1024*1024) throw Error()
    const raw=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''))
    const result=summarize(raw,start===undefined?0:Number(start),end===undefined?Infinity:Number(end))
    console.log(JSON.stringify(result,null,2))
  } catch {
    console.error('Expected a local LumaDesk report and an interval with samples. Use node scripts/diagnostics.cjs report.json [fromSeconds] [toSeconds].')
    process.exitCode=1
  }
}
