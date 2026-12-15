'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { prefer, sample, adapt, tune, limits } = require('../ui/quality.js')

function track() {
  return { getSettings: () => ({ width: 3840, height: 2160, frameRate: 60 }) }
}

async function negotiate(encode) {
  const codecs = ['VP8', 'rtx', 'H264', 'H264', 'VP9', 'red'].map((name, index) => ({
    mimeType: 'video/' + name, index
  }))
  const source = track()
  let result
  const selected = await prefer({ setCodecPreferences: list => { result = list } }, source, 'detail', {
    navigator: { mediaCapabilities: { encodingInfo: encode } },
    RTCRtpSender: { getCapabilities: () => ({ codecs }) }
  })
  assert.equal(source.contentHint, 'detail')
  assert.deepEqual(result.map(c => c.index).sort(), [0, 1, 2, 3, 4, 5])
  return { selected, order: result.map(c => c.index) }
}

test('codec probes use capture dimensions, preserve repair codecs and prefer efficient H.264', async () => {
  const calls = []
  const { selected, order } = await negotiate(async config => {
    calls.push(config)
    return { supported: true, smooth: true, powerEfficient: true }
  })
  assert.equal(selected, 'video/H264')
  assert.deepEqual(order, [2, 3, 0, 1, 4, 5])
  assert.equal(calls.length, 3)
  assert.deepEqual(calls[0], { type: 'webrtc', video: {
    contentType: 'video/h264', width: 3840, height: 2160, bitrate: 16000000, framerate: 60
  } })
})

test('prefer an efficient alternative, then software VP8, then a conservative fallback', async () => {
  const efficient = await negotiate(async ({ video }) => ({
    supported: true, smooth: true, powerEfficient: video.contentType === 'video/vp9'
  }))
  assert.equal(efficient.selected, 'video/VP9')
  const software = await negotiate(async () => ({ supported: true, smooth: true, powerEfficient: false }))
  assert.equal(software.selected, 'video/VP8')
  const missing = await negotiate(undefined)
  assert.equal(missing.selected, 'video/H264')
  const denied = await negotiate(async () => { throw Error('Unavailable') })
  assert.equal(denied.selected, 'video/H264')
  assert.equal(await prefer({}, track(), 'detail', {}), null)
})

test('adapt slowly to CPU or bandwidth limits and recover one step after four good intervals', () => {
  for (const pressure of [{ reason: 'cpu' }, { reason: 'bandwidth' }, { encodeMs: 31 }, { loss: 0.03 }, { queueMs: 60 }]) {
    const state = {}
    const observe = metrics => adapt(state, metrics, 30)
    assert.equal(observe(pressure), 0)
    assert.equal(observe(pressure), 1)
    assert.equal(observe({ loss: 0.1 }), 2)
    assert.equal(observe({ queueMs: 200 }), 3)
    assert.equal(observe({ queueMs: 200 }), 3)
    for (let i = 0; i < 6; ++i) assert.equal(observe({}), 3)
    for (let i = 0; i < 3; ++i) assert.equal(observe({ loss: 0 }), 3)
    assert.equal(observe({ loss: 0 }), 2)
    for (let i = 0; i < 12; ++i) observe({ queueMs: 2, encodeMs: 5 })
    assert.equal(state.level, 0)
  }
})

test('steady-state desktop and isolated spikes do not reduce text clarity', () => {
  const state = {}
  for (let i = 0; i < 6; ++i) {
    assert.equal(adapt(state, { availableBps: 100000, rttMs: 410 }, 30), 0)
    assert.equal(adapt(state, { reason: 'cpu' }, 30), 0)
  }
  assert.equal(limits('detail', 0, 3840).scaleResolutionDownBy, 1)
  assert.equal(limits('detail', 2, 3840).scaleResolutionDownBy, 2)
  assert.equal(limits('detail', 3, 3840).scaleResolutionDownBy, 3840 / 1440)
  assert.equal(limits('motion', 3, 1280).scaleResolutionDownBy, 1)
  assert.equal(limits('motion', 3, 3840).scaleResolutionDownBy, 3)
})

function report(frame, loss, reportsReceived) {
  const output = {
    type: 'outbound-rtp', id: 'stream', kind: 'video', transportId: 'transport', remoteId: 'remote',
    codecId: 'codec', framesEncoded: frame, totalEncodeTime: frame / 100,
    packetsSent: frame * 10, totalPacketSendDelay: frame / 20, qualityLimitationReason: 'none'
  }
  return new Map([
    ['stream', output], ['transport', { selectedCandidatePairId: 'path' }],
    ['path', { currentRoundTripTime: 0.04, availableOutgoingBitrate: 8500000 }],
    ['remote', { reportsReceived, fractionLost: loss }], ['codec', { mimeType: 'video/VP8' }]
  ])
}

test('measure interval costs and ignore old feedback, idle samples, and counter resets', () => {
  const state = {}
  const first = sample(report(100, 0.09, 4), state)
  assert.equal(first.loss, 0.09)
  assert.equal(first.queueMs, undefined)
  const second = sample(report(200, 0.09, 4), state)
  assert.equal(second.loss, undefined)
  assert.equal(second.queueMs, 5)
  assert.equal(second.encodeMs, 10)
  assert.equal(second.rttMs, 40)
  assert.equal(second.availableBps, 8500000)
  assert.equal(second.codec, 'video/VP8')
  assert.equal(sample(report(200, 0, 5), state).encodeMs, undefined)
  assert.equal(sample(report(10, 0, 6), state).queueMs, undefined)
})

test('sender transactions serialize mode changes, avoid redundant writes and ignore closed peers', async () => {
  const commits = []
  const state = {}
  const sender = {
    track: track(),
    getParameters: () => ({ encodings: [{}] }),
    setParameters: async params => { commits.push(params) }
  }
  const pc = { getStats: async () => report(20, 0, 1) }
  await Promise.all([tune(sender, pc, 'detail', state), tune(sender, pc, 'motion', state)])
  await tune(sender, pc, 'motion', state)
  assert.equal(commits.length, 2)
  assert.equal(commits[0].degradationPreference, 'maintain-resolution')
  assert.equal(commits[0].encodings[0].maxFramerate, 60)
  assert.equal(commits[0].encodings[0].priority, 'high')
  assert.equal(commits[1].degradationPreference, 'maintain-resolution')
  assert.equal(state.applied.maxFramerate, 60)
  assert.equal(sender.track.contentHint, 'detail')
  pc.connectionState = 'closed'
  await tune(sender, pc, 'detail', state)
  assert.equal(commits.length, 2)
})

test('unsupported hints retry from fresh parameters without disrupting the stream', async () => {
  let calls = 0
  const state = {}
  const sender = {
    track: track(),
    getParameters: () => ({ transactionId: ++calls, encodings: [{}] }),
    setParameters: async params => {
      if (params.degradationPreference) throw Error('unsupported hint')
      assert.equal(params.transactionId, 2)
    }
  }
  await tune(sender, { getStats: async () => { throw Error('Unavailable') } }, 'detail', state)
  assert.equal(calls, 2)
  assert.deepEqual(state.applied, { maxBitrate: 16000000, maxFramerate: 60, scaleResolutionDownBy: 1 })
})

test('Mac detail mode uses smooth VP8 at 1440p and retains accelerated alternatives for larger displays', async () => {
  const codecs = [{mimeType:'video/H265'}, {mimeType:'video/VP8'}]
  const env = {desk:{platform:'darwin'}, RTCRtpSender:{getCapabilities:() => ({codecs})},
    navigator:{mediaCapabilities:{encodingInfo: async ({video}) =>
      ({supported:true,smooth:true,powerEfficient:video.contentType === 'video/h265'})}}}
  const transceiver = {setCodecPreferences(){}}
  const hd = {getSettings:() => ({width:1920,height:1080})}
  assert.equal(await prefer(transceiver,hd,'detail',env),'video/VP8')
  assert.equal(await prefer(transceiver,hd,'motion',env),'video/H265')
  assert.equal(await prefer(transceiver,track(),'detail',env),'video/H265')
})

test('only unbuffered direct LAN sharing requests fast playout and keeps MID and congestion control', () => {
  const Q = require('../ui/quality.js')
  const uri = 'http://www.webrtc.org/experiments/rtp-hdrext/playout-delay'
  const extensions = ['mid',uri,'transport-wide-cc','rtp-stream-id'].map(uri=>({direction:'sendrecv',uri}))
  for (const [extra,expected] of [[{},true],[{lan:false},false],[{buffered:true},false],[{turn:{}},false]]) {
    let result = extensions
    const tx = {
      getHeaderExtensionsToNegotiate: () => extensions,
      setHeaderExtensionsToNegotiate: list => {result = list},
      getNegotiatedHeaderExtensions: () => result
    }
    const fastPlayout = Q.configurePlayout(tx,{available:true,lan:true,...extra})
    assert.equal(fastPlayout,expected)
    assert.equal(Q.negotiatedPlayout({transceiver:tx,fastPlayout}),expected)
    assert.equal(result[1].direction, expected ? 'sendrecv' : 'stopped')
    assert.deepEqual(result.map(e => e.uri),extensions.map(e => e.uri))
    assert.deepEqual(result.filter(e => e.uri!==uri),extensions.filter(e => e.uri!==uri))
    result = []
    assert.equal(Q.negotiatedPlayout({transceiver:tx,fastPlayout}),false)
  }
  assert.equal(Q.configurePlayout({}, {lan:true,available:true}),false)
  assert.equal(Q.configurePlayout({}, {lan:true,available:false}),false)
  const modern = {jitterBufferTarget:42}
  Q.receivePlayout(modern)
  assert.equal(modern.jitterBufferTarget,0)
  const legacy = {playoutDelayHint:1}
  Q.receivePlayout(legacy)
  assert.equal(legacy.playoutDelayHint,0)
  assert.doesNotThrow(()=>Q.receivePlayout({set jitterBufferTarget(v) {throw Error('not supported')}}))
})

test('a cold keyframe and duplicate polls cannot lower the active screen quality', () => {
  const state = {}
  function at(frames,time) {
    const r = report(frames,0,time)
    Object.assign(r.get('stream'),{timestamp:time,totalPacketSendDelay:frames*2,framesPerSecond:55})
    return sample(r,state)
  }
  at(1,100)
  assert.deepEqual(at(2,110),{})
  const start = at(64,1600)
  assert.equal(start.encodedFrames,63)
  assert.equal(start.queueMs,200)
  assert.equal(adapt(state,start,60),0)
  assert.deepEqual(at(65,1610),{})
  assert.equal(adapt(state,at(119,3100),60),1)
  assert.equal(state.adjustment,'queue')
  assert.equal(adapt(state,at(121,4600),60),1)
  assert.equal(adapt(state,at(3,6100),60),1)
  assert.equal(adapt(state,at(4,16100),60),1)
})

test('moving screens keep a high ceiling while preview, orientation and user caps stay independent', async () => {
  const Q = require('../ui/quality.js')
  const portrait = {getSettings:()=>({width:1600,height:2560,frameRate:60})}
  assert.deepEqual(Q.initial(portrait,false),{maxFramerate:60,maxBitrate:16000000,scaleResolutionDownBy:1})
  assert.deepEqual(Q.initial(portrait,true),{maxFramerate:2,maxBitrate:200000,scaleResolutionDownBy:2560/480})
  for(const mode of ['interactive','motion']) {
    for (let i=0;i<4;i++) {
      const cap = limits(mode,i,2560,{fps:30,mbps:8})
      assert.ok(cap.maxFramerate <= 30 && cap.maxBitrate <= 8000000)
      const fast = limits(mode,i,2560)
      assert.ok(fast.maxFramerate > 30)
      assert.ok(2560/fast.scaleResolutionDownBy >= 1280)
    }
  }
  const sent=[]
  const sender={track:portrait,getParameters:()=>({encodings:[{}]}),setParameters:async p=>sent.push(p.encodings[0])}
  const pc={getStats:async()=>new Map()}
  const state={}
  for(const mode of ['detail','interactive','detail','preview','preview','motion']) await tune(sender,pc,mode,state)
  assert.deepEqual(sent.map(e=>e.maxFramerate),[60,2,60])
  assert.deepEqual(sent.map(e=>e.priority),['high','very-low','high'])
  assert.equal(sent[2].scaleResolutionDownBy,2560/1920)
})

test('high delivered frame rate tolerates occasional slow encodes, continuous CPU pressure does not', () => {
  const state = {}
  for (let i=0;i<6;i++) assert.equal(adapt(state,{sourceFps:60,encodedFps:55,encodeMs:15,encodedFrames:79},60),0)
  for (let i=0;i<2;i++) adapt(state,{sourceFps:60,encodedFps:18,encodeMs:26,encodedFrames:27},60)
  assert.equal(state.level,1)
  assert.equal(state.adjustment,'encode')
})

test('severe measured encode pressure can skip rungs, static or cold sources cannot', () => {
  const metrics={encodedFrames:13,sourceFps:40,encodedFps:8,encodeMs:65}
  for(const skip of [{starting:true},{sourceFps:1},{encodedFrames:0}]) {
    assert.equal(adapt({}, {...metrics,...skip},60),0)
  }
  assert.equal(adapt({},metrics,24),0)
  const state={}
  assert.equal(adapt(state,metrics,60),3)
  const cap=limits('interactive',3,2560)
  assert.equal(cap.maxFramerate,40)
  assert.equal(cap.scaleResolutionDownBy,2)
  for(let i=0;i<6;i++) assert.equal(adapt(state,{encodedFps:38,sourceFps:40,encodeMs:15,loss:0},40),3)
  assert.equal(adapt(state,{encodedFps:39,sourceFps:40,encodeMs:8,loss:0},40),2)
})

test('compact Windows default stays within the measured envelope and restores static detail',()=>{
  const {initial,budget,rest,compactWindows}=require('../ui/quality.js')
  const win={navigator:{hardwareConcurrency:4},desk:{platform:'win32'}}
  const surface={getSettings:()=>({width:2560,height:1600,frameRate:60})}
  assert.equal(compactWindows(surface,win),true)
  assert.equal(compactWindows(surface,{...win,desk:{platform:'darwin'}}),false)
  assert.equal(compactWindows(surface,{...win,navigator:{hardwareConcurrency:8}}),false)
  assert.equal(compactWindows({getSettings:()=>({width:1366,height:768})},win),false)
  assert.deepEqual(initial(surface,false,win),{maxFramerate:48,maxBitrate:16000000,scaleResolutionDownBy:2})
  assert.equal(initial(surface,true,win).maxFramerate,2)
  const state={compact:true}
  const target=()=>budget('detail',0,2560,state)
  for(let n=0;n<3;n++) rest(state,{encodedFrames:0,sourceFps:45},'detail')
  assert.equal(target().scaleResolutionDownBy,2)
  rest(state,{sourceFps:1,encodedFrames:1},'detail')
  assert.equal(target().scaleResolutionDownBy,2)
  rest(state,{sourceFps:0,encodedFrames:0},'detail')
  assert.equal(target().scaleResolutionDownBy,1)
  rest(state,{},'interactive')
  assert.equal(target().scaleResolutionDownBy,2)
  rest(state,{powerEfficient:true},'interactive')
  assert.equal(target().scaleResolutionDownBy,1)
  assert.equal(target().maxFramerate,60)
  state.accelerated=false
  state.profile={fps:30,mbps:8}
  assert.deepEqual(target(),{maxFramerate:30,maxBitrate:8000000,scaleResolutionDownBy:1})
  assert.equal(budget('preview',3,2560,state).scaleResolutionDownBy,2560/480)
})
