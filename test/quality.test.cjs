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
    contentType: 'video/h264', width: 3840, height: 2160, bitrate: 12000000, framerate: 30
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
  assert.equal(limits('detail', 2, 3840).scaleResolutionDownBy, 1)
  assert.equal(limits('detail', 3, 3840).scaleResolutionDownBy, 1.5)
  assert.equal(limits('motion', 3, 1280).scaleResolutionDownBy, 1)
  assert.equal(limits('motion', 3, 3840).scaleResolutionDownBy, 2)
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
  assert.equal(commits[0].encodings[0].maxFramerate, 30)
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
  assert.deepEqual(state.applied, { maxBitrate: 12000000, maxFramerate: 30 })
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
