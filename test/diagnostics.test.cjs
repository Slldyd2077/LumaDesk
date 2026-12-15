'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {summarize}=require('../scripts/diagnostics.cjs')
test('diagnostic summary keeps idle frames, selected sample ages, missing values and measured resolution transitions',()=>{
  const report={schema:1,viewer:'0.3.3',host:'0.3.2',hostOS:'win32',viewerOS:'darwin',samples:[
    {ageMs:1000,presentedFps:0,receivedWidth:2560,receivedHeight:1600,networkRttMs:1,codec:'VP8'},
    {ageMs:2400,presentedFps:12,targetMbps:1.2,availableMbps:2.4,rateCapMbps:16,receivedWidth:1280,receivedHeight:800,adjustment:'motion-budget'},
    {ageMs:4000,presentedFps:40,receivedWidth:1280,receivedHeight:800,route:'P2P',lostPackets:0},
    {ageMs:5500,presentedFps:48,networkRttMs:7,decodeMs:3},
    {ageMs:7000,receivedWidth:2560,receivedHeight:1600,adjustment:'still'}
  ]}
  const all=summarize(report)
  assert.equal(all.samples,5)
  assert.equal(all.intervalsAtLeast30,2)
  assert.deepEqual(all.fps.presentedFps,{samples:4,min:0,p50:12,p95:48,max:48})
  assert.equal(all.timingsMs.networkRttMs.samples,2)
  assert.equal(all.timingsMs.inputAckMs,null)
  assert.equal(all.transport.targetMbps.p50,1.2)
  assert.equal(all.transport.availableMbps.p50,2.4)
  assert.equal(all.transport.rateCapMbps.p50,16)
  assert.deepEqual(all.sizes.map(s=>s.size),['2560x1600','1280x800','2560x1600'])
  const active=summarize(report,4,5.5)
  assert.equal(active.samples,2)
  assert.equal(active.fps.presentedFps.p50,40)
  assert.deepEqual(active.routes,['P2P'])
  assert.equal(active.host,'0.3.2')
  assert.throws(()=>summarize(report,10),/empty/)
  assert.throws(()=>summarize(report,3,1),/invalid/)
})
test('diagnostic analyzer rejects unbounded input and never forwards arbitrary peer strings',()=>{
  const sample={ageMs:3,route:'secret',credential:'secret',codec:'secret',name:'secret',input:'secret'}
  const short={schema:1,viewer:'secret',samples:[sample]}
  const report=summarize(short)
  assert.equal(report.intervalsAtLeast30,null)
  assert.ok(!JSON.stringify(report).includes('secret'))
  assert.throws(()=>summarize({...short,samples:Array(121).fill(sample)}))
  assert.throws(()=>summarize({...short, samples:[sample,{ageMs:2}]}),/monotonic/)
})
