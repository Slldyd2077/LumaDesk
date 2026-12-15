'use strict'

// Same-machine experiment. Both apps run with LUMA_DRY_RUN. The only video
// is a generated scrolling document. Never sample a real user's desktop.
const { _electron } = require('playwright')
const { join } = require('node:path')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const assert = require('node:assert/strict')
const { setTimeout: delay } = require('node:timers/promises')
const profiles = mkdtempSync(join(tmpdir(), 'lumadesk-perf-'))
const apps = []
const size = Number(process.env.LUMA_WIDTH || 1920)
const probeMbps = Number(process.env.LUMA_PROBE_MBPS || 16)
assert.ok(Number.isFinite(probeMbps) && probeMbps>=1 && probeMbps<=50)
const probeHint = process.env.LUMA_PROBE_HINT || 'detail'
assert.ok(['motion','detail'].includes(probeHint))
const probeEdge = Number(process.env.LUMA_PROBE_EDGE || 0)
const probeRate = Number(process.env.LUMA_PROBE_RATE || 60)
assert.ok([0,1152,1280,1440,1600,1920,2560,3840].includes(probeEdge) && [40,48,60].includes(probeRate))
const height = Number(process.env.LUMA_HEIGHT || size*9/16)
const cap = Number(process.env.LUMA_MBPS || 0)
const fps = Number(process.env.LUMA_FPS || 0)
assert.ok([size*9/16, size*10/16].includes(height))
const mode = process.env.LUMA_MODE || 'detail'
const buffered = process.env.LUMA_BUFFERED === '1'
const traffic=process.env.LUMA_BACKGROUND_FILE
if(traffic)assert.ok(['baseline','send','receive'].includes(traffic))
const count = Number(process.env.LUMA_SAMPLES || 120)
const codec = process.env.LUMA_CODEC || 'auto'
assert.ok([960, 1280, 1920, 2560, 3840].includes(size))
assert.ok(['detail', 'motion'].includes(mode))
assert.ok(['auto', 'VP8', 'VP9', 'H264', 'H265', 'AV1'].includes(codec))
assert.ok(Number.isInteger(count) && count >= 40 && count <= 400)
function summary(samples) {
  const ordered = samples.slice().sort((a,b) => a-b)
  assert.ok(ordered.length > 0 && ordered.every(x => Number.isFinite(x) && x >= 0), 'invalid timing')
  const q = p => Number(ordered[Math.ceil(ordered.length * p) - 1].toFixed(2))
  return { samples: samples.length, p50: q(0.5), p95: q(0.95), p99: q(0.99) }
}

async function launch(role) {
  const args = ['--user-data-dir=' + join(profiles, role), '--disable-renderer-backgrounding']
  const ciWindow = process.env.GITHUB_ACTIONS === 'true' &&
    process.env.RUNNER_ENVIRONMENT === 'github-hosted' && role === 'viewer'
  if (ciWindow) args.push('--disable-background-timer-throttling','--disable-backgrounding-occluded-windows')
  const binary = process.env['LUMA_'+role.toUpperCase()+'_EXECUTABLE'] || process.env.LUMA_EXECUTABLE
  const executablePath = binary || require('electron')
  if (!binary) args.push(process.env.LUMA_BASELINE_CLIENT==='1'?join(__dirname,'../dist/ui-before'):process.env.LUMA_ARCHIVE||join(__dirname,'..'))
  const app = await _electron.launch({ executablePath, args, env: { ...process.env, LUMA_DRY_RUN: '1' } })
  apps.push(app)
  const page = await app.firstWindow({ timeout: 20000 })
  await page.waitForFunction(() => window.shell && window.desk)
  assert.ok(await app.evaluate(() => Array.isArray(globalThis.lumaTraces)), 'dry run required')
  // A hidden capture test on a hosted runner may throttle callbacks.
  // Show only the synthetic viewer on the disposable hosted VM, never locally.
  if (ciWindow) await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].showInactive())
  await app.evaluate(({screen, powerMonitor}) => {
    const log = globalThis.rehearsalSignals = []
    for (const name of ['display-added', 'display-removed','display-metrics-changed']) {
      screen.on(name, (_event, display, metrics) => {
        if (log.length < 25) log.push([name, screen.getPrimaryDisplay().id === display?.id, metrics])
      })
    }
    for (const name of ['suspend', 'lock-screen']) powerMonitor.on(name, () => log.push(name))
  })
  await page.evaluate(({ role, size, height, codec, probeEdge, probeRate, probeHint, probeMbps }) => {
    const now = () => performance.timeOrigin + performance.now()
    const marks = window.trial = { received: [], sent: [], dispatch: [], painted: [], frames: [] }
    let marker = 0
    const NativePeer = window.RTCPeerConnection
    marks.states = []
    const state = shell.set
    shell.set = (next, data) => {
      marks.states.push({ phase:next, error:data?.message })
      state(next, data)
    }
    window.RTCPeerConnection = class extends NativePeer {
      constructor(config) {
        super(config)
        window.connection = this
        this.addEventListener('icecandidate', e => {
          if (e.candidate) (marks.routes ||= []).push([e.candidate.type, e.candidate.protocol, e.candidate.address?.endsWith('.local')])
        })
      }
      createDataChannel(name, options) {
        const dc = super.createDataChannel(name, options)
        if (role === 'viewer' && name === 'controls') dc.addEventListener('message', e => {
          if (typeof e.data !== 'string' || e.data[0] !== '{') return
          const sample = JSON.parse(e.data)
          if (sample.type === 'stats') (marks.metrics ||= []).push(sample.values)
        })
        if (role === 'host') {
          dc.addEventListener('message', ({data}) => {
            const at = now()
            if (data[0] !== '{') return
            const e = JSON.parse(data)
            if (e.type === 'move') marks.received.push([e.seq, at])
            if (e.type === 'wheel') marker++
          })
        } else {
          const transmit = dc.send.bind(dc)
          dc.send = data => {
            const at = now()
            transmit(data)
            if (data[0] !== '{') return
            const e = JSON.parse(data)
            if (e.type === 'move') marks.sent.push([e.seq, at, e.x])
          }
        }
        return dc
      }
    }
    if (role==='host' && probeEdge) {
      // Controlled experiment only. Suppress adaptation so a scale change
      // mid-run cannot be mistaken for a codec improvement.
      const settings={maxBitrate:Math.round(probeMbps*1e6),maxFramerate:probeRate,scaleResolutionDownBy:Math.max(1,size/probeEdge)}
      window.Quality.initial=()=>({...settings})
      window.Quality.tune=async (sender,_pc,_mode,state)=>{
        if(state.applied) return
        sender.track.contentHint=probeHint
        const params=sender.getParameters()
        params.degradationPreference='maintain-resolution'
        Object.assign(params.encodings[0],settings)
        await sender.setParameters(params)
        state.applied=settings
      }
    }
    if (codec !== 'auto') {
      // Force a family only for controlled experiments and confirm negotiation.
      window.Quality.prefer = async (transceiver,track) => {
        if (probeEdge) track.contentHint=probeHint
        const list = RTCRtpSender.getCapabilities('video').codecs
        const rank = c => Number(c.mimeType.toUpperCase() === 'VIDEO/' + codec)
        transceiver.setCodecPreferences(list.sort((a, b) => rank(b) - rank(a)))
      }
    }
    navigator.mediaDevices.getDisplayMedia = async () => {
      const canvas = document.createElement('canvas')
      const w = canvas.width = size
      const h = canvas.height = height
      const ctx = canvas.getContext('2d', { alpha: false })
      const sheet = document.createElement('canvas')
      sheet.width = w
      sheet.height = h + 192
      const text = sheet.getContext('2d', { alpha: false })
      text.fillStyle = '#16213f'
      text.fillRect(0, 0, w, sheet.height)
      text.font = '20px monospace'
      for (let y = 24; y < sheet.height; y += 32) {
        text.fillStyle = y % 64 < 32 ? '#b9fdde' : '#cad6fd'
        text.fillText(('  ' + y + '  LumaDesk  Text selection  123456789  ABCDEFGHI  中文桌面  ').repeat(4), 12, y)
      }
      const stream = canvas.captureStream(60)
      const start = performance.now()
      const tick = setInterval(() => {
        if (stream.getVideoTracks()[0].readyState === 'ended') return clearInterval(tick)
        ctx.drawImage(sheet, 0, -Math.floor((performance.now() - start) / 5) % 192)
        ctx.fillStyle = marker % 2 ? 'white' : 'black'
        ctx.fillRect(0, 0, w / 12, h / 12)
      }, 16)
      return stream
    }
  }, { role, size, height, codec, probeEdge, probeRate, probeHint, probeMbps })
  return page
}

async function run() {
  const h = await launch('host')
  const v = await launch('viewer')
  if (codec!=='auto') {
    const present=await Promise.all([[h,'RTCRtpSender'],[v,'RTCRtpReceiver']].map(([page,side])=>
      page.evaluate(({side,codec})=>!!window[side].getCapabilities('video')?.codecs
        .some(c=>c.mimeType.toUpperCase()==='VIDEO/'+codec),{side,codec})))
    if (!present.every(Boolean)) {
      console.log(JSON.stringify({unsupported:true,codec,canSend:present[0],canReceive:present[1],platform:process.platform}))
      return
    }
  }
  if (buffered) {
    await h.click('#network')
    await h.check('#buffered')
    await h.click('#settings button[type=submit]')
  }
  let destination
  const fs=require('node:fs')
  if(traffic){
    const dir=[join(profiles,'incoming'),join(profiles,'outgoing')]
    for(const [i,path] of dir.entries()){
      fs.mkdirSync(path)
      await apps[i].evaluate((_e,path)=>globalThis.lumaFolderChoice=path,path)
    }
    destination=dir[traffic==='receive'?1:0]
    const file=join(dir[traffic==='receive'?0:1],'Test.bin')
    for(let i=0;i<192;i++)fs.appendFileSync(file,require('node:crypto').randomBytes(1024**2))
  }
  const saved=()=>{
    if(!traffic||traffic==='baseline')return 0
    const entries=fs.readdirSync(destination)
    const part=entries.find(n=>n.endsWith('.part'))
    assert.ok(part,'expected one incomplete transfer throughout measurement')
    return fs.statSync(join(destination,part)).size
  }
  await h.click('#host')
  await h.waitForSelector('#ticketValue')
  await v.fill('#invite', await h.inputValue('#ticketValue'))
  await v.click('#join')
  await h.waitForSelector('#approve')
  if(traffic){
    await h.click('#folderConsent summary')
    await h.click('#chooseRoot')
    await h.check('#transferConsent')
  }
  const start = performance.now()
  await h.click('#approve')
  await v.waitForFunction(() => document.body.dataset.state === 'error' ||
    (shell.video.videoWidth && shell.video.readyState >= 2 && !document.getElementById('viewer').hidden &&
     (!document.getElementById('viewer').dataset.feed || document.getElementById('viewer').dataset.feed === 'live')))
  if (await v.getAttribute('body', 'data-state') !== 'viewing') throw Error('No first picture')
  const firstPictureMs = Math.round(performance.now() - start)
  if (mode === 'motion') await v.click('#mode')
  if (cap && fps) {
    await v.click('#access')
    await v.fill('#limitMbps',String(cap))
    await v.fill('#limitFps',String(fps))
    await v.click('#diagnosticLimits button[type=submit]')
    await v.waitForFunction(({cap,fps}) => {
      const status = document.getElementById('perf-6')?.textContent || ''
      return status.includes(cap+' Mbps') && status.includes(fps+' fps')
    }, {cap,fps})
    await v.click('#diagnostics [data-close]')
    await v.click('#resume')
  }
  if(traffic){
    await v.click('#filesButton')
    await v.click('.chooseLocal')
    const direction=traffic==='receive'?'receive':'send'
    const item=v.locator('[data-action='+direction+']')
    await item.waitFor()
    if(traffic!=='baseline'){
      await item.click()
      await v.waitForFunction(()=>document.querySelector('#fileQueue progress')?.value>0)
    }
    await v.keyboard.press('Escape')
    await v.click('#resume')
    await v.waitForSelector('#viewer[data-feed=live]')
  }
  await v.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const ctx = canvas.getContext('2d', {willReadFrequently: true})
    const track = shell.video.srcObject.getVideoTracks()[0].clone()
    const reader = new MediaStreamTrackProcessor({ track }).readable.getReader()
    // Check the decoded marker and the actual video element independently.
    // Sample one interior pixel only while waiting for a response.
    const video = shell.video
    const probe = document.createElement('canvas')
    probe.width = probe.height = 1
    const screen = probe.getContext('2d', {willReadFrequently:true})
    trial.presented = []
    trial.playback = []
    let before = false
    function presented(now, metadata) {
      const when = performance.timeOrigin + performance.now()
      trial.playback.push([when,metadata.presentedFrames,metadata.width,metadata.height])
      if (trial.presented.length < trial.painted.length && video.videoWidth) {
        screen.drawImage(video, 8,8,1,1,0,0,1,1)
        const white = screen.getImageData(0,0,1,1).data[0] > 127
        if (white !== before) trial.presented.push(when)
        before = white
      }
      video.requestVideoFrameCallback(presented)
    }
    video.requestVideoFrameCallback(presented)
    let previous = false
    async function decode() {
      while (true) {
        const {value: frame, done} = await reader.read()
        if (done) break
        const at = performance.timeOrigin + performance.now()
        if (trial.frames.length >= trial.painted.length) { frame.close(); continue }
        ctx.drawImage(frame, 8,8,1,1,0,0,1,1)
        frame.close()
        const state = ctx.getImageData(0,0,1,1).data[0] > 127
        if (state !== previous) trial.frames.push(at)
        previous = state
      }
    }
    decode()
  })
  await delay(2400)
  const readStats = () => h.evaluate(async () => {
    const report = await connection.getStats()
    const entry = Array.from(report.values()).find(c => c.type === 'outbound-rtp' && c.kind === 'video')
    return { time: entry.timestamp, frames: entry.framesEncoded, bytes: entry.bytesSent,
      encode: entry.totalEncodeTime, w: entry.frameWidth, h: entry.frameHeight,
      source:report.get(entry.mediaSourceId)?.frames,
      packets:entry.packetsSent,queue:entry.totalPacketSendDelay,hardware:entry.powerEfficientEncoder,
      limitation:entry.qualityLimitationReason,codec: report.get(entry.codecId)?.mimeType, encoder: entry.encoderImplementation }
  })
  const viewerStats = () => v.evaluate(async () => {
    const report = await connection.getStats()
    const receiver = Array.from(report.values()).find(c => c.type === 'inbound-rtp' && c.kind === 'video')
    const route=report.get(report.get(receiver.transportId)?.selectedCandidatePairId)
    return { rtt:route?.currentRoundTripTime,received:receiver.framesReceived,loss:receiver.packetsLost,
      decoder:receiver.decoderImplementation,hardware:receiver.powerEfficientDecoder,
      packets:receiver.packetsReceived, count: receiver.jitterBufferEmittedCount, jitter: receiver.jitterBufferDelay,
      ideal: receiver.jitterBufferTargetDelay, decoded: receiver.framesDecoded,
      dropped: receiver.framesDropped, decode: receiver.totalDecodeTime,
      process: receiver.totalProcessingDelay }
  })
  const metrics=async()=>Promise.all(apps.map(app=>app.evaluate(({app})=>{
    const info=app.getAppMetrics()
    return {cpu:info.reduce((s,p)=>s+p.cpu.cumulativeCPUUsage,0),
      workingSet:info.reduce((s,p)=>s+p.memory.workingSetSize,0)/1024}
  })))
  const {observe,measure}=require('./clock-bounds.cjs')
  const startBounds=await observe(h,v)
  const fileBefore=saved()
  const initialCost=await metrics()
  const from = await readStats()
  const before = await viewerStats()
  const vData = await v.evaluate(async n => {
    const video = shell.video
    const rect = video.getBoundingClientRect()
    const width = Math.min(rect.width, rect.height * video.videoWidth / video.videoHeight)
    const cx = rect.x + rect.width / 2
    const cy = rect.y + rect.height / 2
    const clock = () => performance.timeOrigin + performance.now()
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
    trial.started = clock()
    for (let i = 0; i < n; i++) {
      const pos = Math.round(cx - width * .38 + width * .76 * i / n)
      const event = new PointerEvent('pointermove', { clientX:pos, clientY:cy, pointerType:'mouse' })
      trial.dispatch.push([(pos - (cx - width / 2)) / (width - 1), clock()])
      video.dispatchEvent(event)
      await sleep(12)
    }
    await sleep(200)
    for (let i = 0; i < 20; i++) {
      const event = new WheelEvent('wheel', {clientX:cx, clientY:cy, deltaY:100, cancelable:true})
      trial.painted.push(clock())
      video.dispatchEvent(event)
      const deadline = clock() + 2000
      while ((trial.frames.length <= i || trial.presented.length <= i) && clock() < deadline) await sleep(10)
      if (trial.frames.length !== i+1) throw Error('Missing decoded visual response at ' + i)
      if (trial.presented.length !== i+1) throw Error('Missing presented visual response at ' + i)
      await sleep(120)
    }
    trial.ended = clock()
    return trial
  }, count)
  const to = await readStats()
  const after = await viewerStats()
  const finalCost=await metrics()
  const endBounds=await observe(h,v)
  const fileAfter=saved()
  if(traffic&&traffic!=='baseline')assert.ok(fileAfter>fileBefore)
  const meanDelay = (name, divisor) => {
    const n = after[divisor] - before[divisor]
    const ms = 1000 * (after[name] - before[name]) / n
    return n > 0 && Number.isFinite(ms) ? +ms.toFixed(2) : null
  }
  const hData = await h.evaluate(() => window.trial)
  const received = new Map(hData.received)
  const local = [], transport = [], overall = []
  for (const [seq, time, x] of vData.sent) {
    const nearest = vData.dispatch.reduce((a, b) => Math.abs(a[0]-x) < Math.abs(b[0]-x) ? a : b)
    assert.ok(Math.abs(nearest[0]-x) < 0.001, 'pointer geometry')
    local.push(time - nearest[1])
    if (received.has(seq)) {
      transport.push(received.get(seq) - time)
      overall.push(received.get(seq) - nearest[1])
    }
  }
  const frames = to.frames - from.frames
  const seconds = (to.time - from.time) / 1000
  if (codec !== 'auto') assert.equal(to.codec.toUpperCase(), 'VIDEO/' + codec)
  assert.ok(frames > 0 && seconds > 0)
  const shown = vData.playback.filter(([at]) => at >= vData.started && at < vData.ended)
  assert.ok(shown.length >= 2)
  const duration = (vData.ended - vData.started)/1000
  const observedFps = frames => +(frames / duration).toFixed(1)
  const channel=measure(transport,startBounds,endBounds,summary)
  const pointer=measure(overall,startBounds,endBounds,summary)
  const output = {
    clock:{channel:channel.bounds,pointer:pointer.bounds,errors:[channel.error,pointer.error].filter(Boolean)},
    transfer:traffic?{kind:traffic,bytesDuringSample:fileAfter-fileBefore}:undefined,
    seconds:+duration.toFixed(3),
    sampleCosts:finalCost.map((row,i)=>({cpuPercent:Math.max(0,+(100*(row.cpu-initialCost[i].cpu)/duration).toFixed(2)),
      workingSetMiB:+row.workingSet.toFixed(1)})),
    sourceFps:+((to.source-from.source)/seconds).toFixed(1),receiveFps:+((after.received-before.received)/seconds).toFixed(1),
    packetSendMs:to.packets>from.packets?+(1000*(to.queue-from.queue)/(to.packets-from.packets)).toFixed(2):null,
    lostPackets:Math.max(0,after.loss-before.loss),receivedPackets:after.packets-before.packets,
    networkRTTms:+(after.rtt*1000).toFixed(2),powerEfficientEncoder:to.hardware,powerEfficientDecoder:after.hardware,
    decoder:after.decoder,limitation:to.limitation,
    presentationSizes:shown.reduce((sizes,[at,_,w,h])=>{
      const last=sizes.at(-1)
      if(!last || last.width!==w || last.height!==h)sizes.push({afterMs:Math.round(at-vData.started),width:w,height:h})
      return sizes
    },[]),
    presentedFps:observedFps(shown.at(-1)[1] - shown[0][1]+1),
    callbacksFps:observedFps(shown.length),
    decodedFps:+((after.decoded-before.decoded)/seconds).toFixed(1),
    frameGapMs:summary(shown.slice(1).map(([at],i) => at - shown[i][0])),
    minWidth:Math.min(...shown.map(frame => frame[2])),
    maxWidth:Math.max(...shown.map(frame => frame[2])),
    wheelToVideoMs:summary(vData.presented.map((at,i) => at-vData.painted[i])),
    viewerVersion:await apps[1].evaluate(({app}) => app.getVersion()),
    buffered, fixedProbe:probeEdge?{edge:probeEdge,fps:probeRate,hint:probeHint,mbps:probeMbps}:undefined,
    cores:await h.evaluate(()=>navigator.hardwareConcurrency),metrics:vData.metrics,
    hostDisplayEvents: await apps[0].evaluate(() => globalThis.rehearsalSignals),
    version: await apps[0].evaluate(({app}) => app.getVersion()), platform: process.platform,
    sourceWidth:size,sourceHeight:height,requestedMbps:cap,requestedFps:fps,mode,codec: to.codec, encoder: to.encoder, firstPictureMs,
    width: to.w, height: to.h, encodedFps: +(frames / seconds).toFixed(1),
    meanEncodeMs: +((to.encode - from.encode) * 1000 / frames).toFixed(2),
    videoMbps: +((to.bytes - from.bytes) * 8 / seconds / 1e6).toFixed(2),
    meanDecodeMs: meanDelay('decode','decoded'), meanJitterMs: meanDelay('jitter','count'),
    meanTargetMs: meanDelay('ideal','count'), meanProcessingMs: meanDelay('process','decoded'),
    dropped: after.dropped-before.dropped, decoded: after.decoded-before.decoded,
    attempts: count, schedulerMs: summary(local), channelMs:channel.estimate,
    pointerToHostMs:pointer.estimate, wheelToDecodeMs: summary(vData.frames.map((at,i) => at-vData.painted[i]))
  }
  // Never attribute callback throttling to network or rendering latency.
  output.callbackLimited = output.callbacksFps < 0.6 * output.presentedFps
  if (output.callbackLimited) {
    output.throttledMarkerMs = output.wheelToVideoMs
    output.wheelToVideoMs = null
  }
  if (process.env.LUMA_EXPECT_DELAY) {
    const expected = process.env.LUMA_EXPECT_DELAY === 'low'
    assert.equal(output.metrics?.at(-1)?.fastPlayout,expected,'unexpected playout extension')
  }
  console.log(JSON.stringify(output))
  await v.click('#stop')
}
run().catch(async err => {
  for (const app of apps) {
    console.error('Local display events', await app.evaluate(() => globalThis.rehearsalSignals).catch(() => []))
    const page = app.windows()[0]
    if (page) console.error(await page.evaluate(() => ({
      samples:{issued:window.trial?.painted?.length,receivedMoves:window.trial?.received?.length,postedMoves:window.trial?.sent?.length,
        decoded:window.trial?.frames?.length,presented:window.trial?.presented?.length,visible:document.visibilityState},
      states:window.trial?.states, phase: document.body.dataset.state, message: document.querySelector('#guide')?.textContent,
      state: window.connection?.connectionState, ice: window.connection?.iceConnectionState,
      candidates: window.trial?.routes, video: window.shell?.video.readyState,
      feed: document.querySelector('#viewer')?.dataset.feed
    })).catch(() => 'closed'))
  }
  console.error(err.message)
  process.exitCode = 1
}).finally(async () => {
  await Promise.all(apps.map(app => app.close().catch(() => {})))
  rmSync(profiles, { recursive:true, force:true, maxRetries:3 })
})
