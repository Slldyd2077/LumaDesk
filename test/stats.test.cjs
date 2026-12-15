'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const V = require('../ui/stats.js')
const Quality = require('../ui/quality.js')
const Surfaces = require('../ui/surfaces.js')
const { literalText } = require('../ui/controls.js')

function report(n) {
  return new Map([
    ['source',{id:'source',timestamp:n*2000,width:2560,height:1440,frames:n*60}],
    ['encoder',{id:'encoder',mid:'1',type:'outbound-rtp',kind:'video',transportId:'t',mediaSourceId:'source',
      codecId:'codec',timestamp:n*2000,framesEncoded:n*48,framesSent:n*46,packetsSent:n*1000,
      bytesSent:n*2000000,frameWidth:1707,frameHeight:960,totalEncodeTime:n*.48,totalPacketSendDelay:n*4,
      powerEfficientEncoder:false,qualityLimitationReason:'cpu',qualityLimitationResolutionChanges:1}],
    ['other',{id:'other',mid:'3',type:'inbound-rtp',kind:'video',framesPerSecond:2}],
    ['receiver',{id:'receiver',mid:'1',type:'inbound-rtp',kind:'video',timestamp:n*2000,transportId:'t',codecId:'codec',
      bytesReceived:n*1500000,framesReceived:n*46,framesDecoded:n*44,framesDropped:n*2,
      jitterBufferDelay:n*4.4,jitterBufferEmittedCount:n*44,totalDecodeTime:n*.132,
      totalProcessingDelay:n*4.532,packetsLost:n*10,packetsReceived:n*990,totalFreezesDuration:n*.8,freezeCount:n,
      frameWidth:1707,frameHeight:960}],
    ['codec',{mimeType:'video/VP9'}],['t',{type:'transport',selectedCandidatePairId:'pair'}],
    ['pair',{currentRoundTripTime:.006,localCandidateId:'local',remoteCandidateId:'remote'}],
    ['local',{candidateType:'host',address:'private'}],['remote',{candidateType:'srflx'}]
  ])
}
test('separate the selected MID, interval rates, packet delay, jitter buffer and decode timing', () => {
  const state = {}
  const item = {transceiver:{mid:'1'},track:{getSettings:()=>({frameRate:30})},
    quality:{level:3,applied:{maxFramerate:20,maxBitrate:2400000,scaleResolutionDownBy:1.5}}}
  const first = V.tx(report(1),item,state)
  assert.equal(first.encodeMs,undefined)
  const tx = V.tx(report(2),item,state)
  assert.equal(tx.sourceFps,30)
  assert.equal(tx.encodedFps,24)
  assert.equal(tx.sentFps,23)
  assert.equal(tx.encodeMs,10)
  assert.equal(tx.sendQueueMs,4)
  assert.equal(tx.captureGap,12)
  assert.equal(tx.sendMbps,8)
  assert.equal(tx.reason,'cpu')
  assert.equal(tx.scale,1.5)
  assert.equal(tx.hardwareEncode,false)
  V.rx(report(1),'1',state)
  const rx = V.rx(report(2),'1',state)
  assert.equal(rx.networkRttMs,6)
  assert.equal(rx.receiveFps,23)
  assert.equal(rx.decodedFps,22)
  assert.equal(rx.codec,'VP9')
  assert.equal(rx.decoderDrops,2)
  assert.equal(rx.packetLossPct,1)
  assert.equal(rx.bufferMs,100)
  assert.equal(rx.decodeMs,3)
  assert.equal(rx.processingMs,103)
  assert.equal(rx.freezeMs,800)
  assert.equal(rx.route,'P2P')
  assert.equal(V.rx(report(1),'1',state).decodedFps,undefined)
  assert.equal(V.rx(report(1),'4',{}).decodedFps,undefined)
})
test('diagnostic exports whitelist measurements, never arbitrary labels, names, IPs or typed content', () => {
  const report = V.report({viewer:'0.2.1',host:'malicious',hostOS:'darwin',username:'secret',
    samples:Array(135).fill({route:'private',codec:'fake',input:'secret',clipboard:'secret',
      address:'127.0.0.1',encoder:'secret',text:'LumaDesk test',receivedWidth:2560,decoderDrops:-1})})
  assert.equal(report.samples.length,120)
  assert.deepEqual(report.samples.at(-1),{receivedWidth:2560,encoder:'other'})
  assert.ok(!JSON.stringify(report).match(/secret|127\.|malicious|LumaDesk test/))
})
test('static or full-rate content does not cascade down a stale limitation flag', () => {
  const s = {}
  for (let i=0;i<12;i++) {
    Quality.adapt(s,{reason:'cpu',sourceFps:1,encodedFps:1,encodedFrames:0},30)
    Quality.adapt(s,{reason:'bandwidth',sourceFps:30,encodedFps:29,encodedFrames:44},30)
  }
  assert.equal(s.level,0)
  for (let i=0;i<6;i++) Quality.adapt(s,{reason:'cpu',sourceFps:30,encodedFps:10,encodedFrames:12},30)
  assert.equal(s.level,3)
  assert.equal(s.adjustment,'cpu')
  assert.equal(Math.round(2560/Quality.limits('detail',3,2560).scaleResolutionDownBy),1440)
  assert.equal(Quality.limits('detail',3,2560).maxFramerate,24)
  assert.deepEqual(Quality.limits('interactive',0,2560,{mbps:8,fps:30}),{
    maxFramerate:30,maxBitrate:8000000,scaleResolutionDownBy:1
  })
})
test('an inactive RTP encoding blocks input even when the capture track claims to be live', () => {
  const sender = {track:{readyState:'live',enabled:true,muted:false},getParameters:()=>({encodings:[{active:false}]})}
  assert.equal(Surfaces.live({sender}),false)
  sender.getParameters = () => ({encodings:[{active:true}]})
  assert.equal(Surfaces.live({sender}),true)
})
test('literal mode preserves spaces, case, emoji and backslashes but leaves shortcuts alone', () => {
  const text = 'LumaDesk test  D:\\中文 文件\\🌞.txt'
  assert.equal(Array.from(text,key=>literalText({key,down:true},new Map())).join(''),text)
  for (const key of ['Backspace','Delete','Process','Dead','\n']) assert.equal(literalText({key,down:true},new Map()),undefined)
  for (const code of ['ControlLeft','MetaRight','AltLeft']) {
    assert.equal(literalText({key:'a',down:true},new Map([[code,code]])),undefined)
  }
})

test('a new display never inherits the previous video element frame total', () => {
  let callback
  const video={requestVideoFrameCallback(fn) {callback=fn;return 1},cancelVideoFrameCallback(){}}
  const r = {}
  const stop = V.watch(video,r,()=>true)
  for (const n of [9001,9002,9005,1]) callback(performance.now(),{presentedFrames:n})
  assert.equal(V.presentation(video,r).presentationTotal,6)
  stop()
  V.watch(video,r,()=>true)
  callback(performance.now(),{presentedFrames:19000})
  assert.equal(V.presentation(video,r).presentationTotal,1)
  assert.deepEqual(V.clean({fastPlayout:true,secret:'do not log'}),{fastPlayout:true})
})
