'use strict'

const Quality = (() => {
  // The sender requests the playout-delay RTP extension at startup. Negotiate
  // it only for local pairing without a configured relay. Never edit SDP.
  const playoutURI = 'http://www.webrtc.org/experiments/rtp-hdrext/playout-delay'
  function configurePlayout(transceiver, { available, lan, turn, buffered }) {
    if (!available) return false
    const extensions = transceiver.getHeaderExtensionsToNegotiate?.()
    const hint = extensions?.find(e => e.uri === playoutURI)
    if (!hint || hint.direction === 'stopped') return false
    if (lan && !turn && !buffered) return true
    // Keep the list and its order intact. Changing any other extension
    // could disable congestion feedback or break display routing by MID.
    transceiver.setHeaderExtensionsToNegotiate(extensions.map(e =>
      e === hint ? { ...e, direction:'stopped' } : e))
    return false
  }
  function negotiatedPlayout(item) {
    if (!item.fastPlayout) return false
    return item.transceiver.getNegotiatedHeaderExtensions?.().some(e =>
      e.uri === playoutURI && (e.direction === 'sendonly' || e.direction === 'sendrecv'))
  }
  function receivePlayout(receiver,choice) {
    // A receiver preference alone cannot cap WebRTC's adaptive buffering.
    // Older clients implement only playoutDelayHint, in seconds.
    try {
      if ('jitterBufferTarget' in receiver) receiver.jitterBufferTarget = choice==='steady' ? 80 : 0
      else if ('playoutDelayHint' in receiver) receiver.playoutDelayHint = choice==='steady' ? .08 : 0
    } catch { /* An optional optimization must not prevent video playback. */ }
  }

  // Bitrate (TIAS), frame rate and long-edge ceiling. Use one spatial
  // divisor for both axes, including rotated and 16:10 displays. A steady
  // source can stay at native resolution without a 30 -> 48 fps transition.
  const profiles = {
    detail:      [[16000000,60,Infinity],[12000000,48,2560],[8000000,40,1920],[3500000,24,1440]],
    interactive: [[16000000,60,Infinity],[12000000,54,1920],[8000000,48,1600],[3500000,40,1280]],
    motion:      [[18000000,60,1920],[12000000,60,1600],[8000000,48,1440],[3500000,40,1280]]
  }
  function limits(mode, level, edge, profile = {}) {
    if (mode === 'preview') return {
      maxBitrate: 200000, maxFramerate: 2,
      scaleResolutionDownBy: Math.max(1, (edge || 480) / 480)
    }
    const [maxBitrate, maxFramerate, maxEdge] = profiles[mode][level]
    return {
      maxBitrate: profile.mbps ? Math.min(level ? maxBitrate : Infinity,profile.mbps*1e6) : maxBitrate,
      maxFramerate: Math.min(maxFramerate,profile.fps || Infinity),
      scaleResolutionDownBy: Math.max(1, (edge || 1280) / maxEdge)
    }
  }
  function sourceEdge(track) {
    const { width, height } = track.getSettings?.() || {}
    return Math.max(width || 0, height || 0)
  }
  function compactWindows(track, environment = globalThis) {
    const cpus = environment.navigator?.hardwareConcurrency
    return environment.desk?.platform === 'win32' && Number.isInteger(cpus) &&
      cpus>0 && cpus<=4 && sourceEdge(track)>=1600
  }
  function budget(mode,level,edge,state) {
    const target=limits(mode,level,edge,state.profile)
    if(mode!=='preview' && state.coldPacing)target.maxFramerate=Math.min(target.maxFramerate,45)
    if(mode!=='preview' && state.profile?.resolution==='native'){
      target.scaleResolutionDownBy=1
      return target
    }
    if(mode!=='preview' && state.profile?.resolution==='1080')target.scaleResolutionDownBy=Math.max(target.scaleResolutionDownBy,edge/1920)
    if (mode==='preview' || !state.compact || state.accelerated || state.profile?.fps ||
        (mode==='detail' && state.resting)) return target
    // Mirrored VP8 tests on four logical processors sustained more than
    // 30 presented frames at 1280x800. Preserve both aspect and user caps.
    target.maxFramerate=Math.min(48,target.maxFramerate)
    target.scaleResolutionDownBy=Math.max(target.scaleResolutionDownBy,edge/1280)
    return target
  }
  function rest(state,metrics,mode) {
    // A paused encoder with a busy capture source is not a still picture.
    if (mode!=='detail') {
      state.still=0
      state.resting=false
    } else if (metrics && Number.isFinite(metrics.encodedFrames)) {
      const idle=metrics.encodedFrames>=0 && metrics.encodedFrames<=4 &&
        (metrics.sourceFps<3 || (metrics.sourceFps==null && metrics.encodedFrames===0))
      state.still=idle ? (state.still || 0)+1 : 0
      state.resting=state.still>=2
    }
    if (typeof metrics?.powerEfficient==='boolean') state.accelerated=metrics.powerEfficient
  }
  function initial(track, preview, environment = globalThis, profile) {
    return budget(preview ? 'preview' : profile?.preset==='motion'?'motion':'detail',0,sourceEdge(track),{compact:compactWindows(track,environment),profile})
  }

  async function prefer(transceiver, track, mode = 'detail', environment = globalThis, profile={}) {
    try {
      track.contentHint = mode
      const codecs = environment.RTCRtpSender?.getCapabilities('video')?.codecs
      if (!codecs?.length || !transceiver.setCodecPreferences) return null
      const { width = 1920, height = 1080, frameRate } = track.getSettings?.() || {}
      const [bitrate, fps] = profiles[mode][0]
      const compact=compactWindows(track,environment)
      const types = ['video/h264', 'video/vp8', 'video/vp9', 'video/av1', 'video/h265']
      const names = new Set(codecs.map(c => c.mimeType.toLowerCase()))
      const candidates = types.filter(name => names.has(name))
      if (!candidates.length) return null
      const caps = environment.navigator?.mediaCapabilities
      const probes = new Map()
      if (caps?.encodingInfo) {
        // Keep negotiation bounded even when a driver never answers. Efficiency
        // is a browser hint, not proof that the negotiated stream uses hardware.
        let timer
        const timeout = new Promise(resolve => { timer = setTimeout(resolve, 350) })
        await Promise.race([timeout, Promise.all(candidates.map(async name => {
          try {
            const info = await caps.encodingInfo({
              type: 'webrtc', video: { contentType: name, width, height, bitrate, framerate: Math.min(fps, frameRate || fps) }
            })
            probes.set(name, info)
          } catch { /* The browser may not expose this codec through MediaCapabilities. */ }
        }))])
        clearTimeout(timer)
      }
      // On Apple silicon the high-resolution screen-share trials showed
      // higher CPU cost but shorter input-to-marker tails for VP9. Restrict
      // this choice to the high-rate hardware class exercised in the lab.
      const macHigh=environment.desk?.platform==='darwin' && environment.desk.arch==='arm64' &&
        environment.navigator?.hardwareConcurrency>=8 && width*height>=2560*1440 && width*height<=3840*2160 &&
        mode==='detail' && profile?.hardware!=='efficient' && (profile?.fps??fps)>30 &&
        (frameRate??fps)>30 && profile?.resolution!=='1080'
      const desktopText = environment.desk?.platform === 'darwin' && mode === 'detail' &&
        width * height <= 2560 * 1600
      const windows = environment.desk?.platform === 'win32'
      const rank = name => {
        const info = probes.get(name)
        if (profile?.codec && profile.codec!=='auto' && name==='video/'+profile.codec.toLowerCase() && info?.supported!==false)return 10
        if (profile?.hardware==='efficient' && info?.supported && info.powerEfficient && info.smooth!==false)return 8
        if (!info) return compact && name==='video/vp8'?4:2
        if (!info.supported) return 0
        if(macHigh && name==='video/vp9' && info.smooth!==false)return 7
        if (compact && name==='video/vp8') return 5
        if (info.smooth === false) return 1
        // On Windows prefer accelerated AVC. At large sizes avoid selecting
        // software VP9 over VP8 solely on the basis of a smoothness hint.
        if (windows && name === 'video/h264' && info.powerEfficient) return 6
        if (desktopText && name === 'video/vp8') return 6
        if (width * height > 1920*1080 && width * height <= 2560*1600 && name === 'video/vp9') return 2
        if (info.powerEfficient) return 5
        return name === 'video/vp8' ? 4 : 3
      }
      const target = candidates.sort((a, b) => rank(b) - rank(a))[0]
      if (rank(target) === 0) return null
      // Move one codec family to the front, retaining all profiles, repair
      // codecs and alternatives in their original relative order.
      const first = c => Number(c.mimeType.toLowerCase() === target)
      const sorted = [...codecs].sort((a, b) => first(b) - first(a))
      transceiver.setCodecPreferences(sorted)
      return sorted[0].mimeType
    } catch { return null }
  }

  function sample(report, state) {
    const out = Array.from(report.values()).find(s => s.type === 'outbound-rtp' && s.kind === 'video')
    if (!out) return {}
    const transport = report.get(out.transportId)
    const route = report.get(transport?.selectedCandidatePairId)
    const remote = report.get(out.remoteId)
    const src = report.get(out.mediaSourceId)
    const previous = state.previous?.id === out.id && state.previous?.ssrc === out.ssrc ? state.previous : {}
    const elapsed = out.timestamp - previous.timestamp
    // A rate-setting request can arrive milliseconds before the heartbeat.
    // Keep the baseline until there is an independent sample to consume.
    if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < 950) return {}
    const reset = elapsed < 0 || elapsed > 9000 || out.framesEncoded < previous.framesEncoded
    const resized = previous.frameWidth && out.frameWidth && previous.frameWidth !== out.frameWidth
    const starting = reset || !!resized || !(previous.framesEncoded >= 4)
    // Only use interval costs. Lifetime averages hide new CPU and send queue
    // pressure. An unchanged RTCP report is not a new observation of loss.
    const cost = (total, count, min) => {
      const delta = out[count] - previous[count]
      const seconds = out[total] - previous[total]
      if (delta >= min && Number.isFinite(seconds) && seconds >= 0) return seconds * 1000 / delta
    }
    const feedback = remote?.reportsReceived ?? remote?.timestamp
    const fresh = feedback === undefined || feedback !== previous.feedback
    const rtt = route?.currentRoundTripTime ?? remote?.roundTripTime
    if(!previous.id || reset)state.streamStart=out.timestamp
    const metrics = {
      elapsedMs:out.timestamp-state.streamStart,
      codec: report.get(out.codecId)?.mimeType, encoder: out.encoderImplementation,
      powerEfficient: out.powerEfficientEncoder, reason: out.qualityLimitationReason,
      availableBps: route?.availableOutgoingBitrate, rttMs: Number.isFinite(rtt) ? rtt * 1000 : undefined,
      loss: fresh ? remote?.fractionLost : undefined,
      sourceFps:src?.framesPerSecond, encodedFps:out.framesPerSecond, starting,
      encodedFrames:out.framesEncoded - previous.framesEncoded, timestamp:out.timestamp,
      queueMs: cost('totalPacketSendDelay', 'packetsSent', 8),
      encodeMs: cost('totalEncodeTime', 'framesEncoded', 3)
    }
    state.previous = {
      id: out.id, ssrc:out.ssrc, timestamp:out.timestamp, feedback, packetsSent: out.packetsSent, totalPacketSendDelay: out.totalPacketSendDelay,
      frameWidth: out.frameWidth, framesEncoded: out.framesEncoded, totalEncodeTime: out.totalEncodeTime
    }
    return metrics
  }

  function adapt(state, metrics, fps) {
    const { reason, loss, queueMs, encodeMs, rttMs } = metrics
    state.level ??= 0
    // A single cold keyframe can dominate the packet-weighted queue.
    // Wait for a complete moving interval before reducing text resolution.
    const enough = !metrics.starting && (!Number.isFinite(metrics.encodedFrames) || metrics.encodedFrames >= 8)
    // A short-lived burst of packet queueing at high resolution can
    // provoke several costly key frames as the spatial scale changes.
    // Before resizing, try one interval at a lower frame budget. A second
    // congested sample, loss or a real encoder shortage still steps down.
    state.coldPacing=false
    if(!state.paced && !state.level && !metrics.starting && state.paceLarge &&
       metrics.elapsedMs<=3800 && metrics.codec?.toLowerCase()==='video/vp9' &&
       queueMs>=50 && queueMs<600 && fps>=48 && metrics.encodedFps>=.8*fps &&
       metrics.encodedFrames>=30 && encodeMs<24 && !(loss>=.01 || rttMs>=100) &&
       (!reason || reason==='none')){
      state.coldPacing=state.paced=true
      state.adjustment='queue'
      state.bad=1
      state.good=0
      return state.level
    }
    const severe = loss >= 0.08 || (enough && queueMs >= 120)
    // A stale CPU/bandwidth flag on a static desktop must not walk the
    // session to the bottom rung. Confirm a real shortfall under load.
    const idle = metrics.encodedFrames === 0 || (metrics.sourceFps < 3 && metrics.encodedFps < 3)
    const shortfall = !Number.isFinite(metrics.encodedFps) ||
      metrics.encodedFps < 0.82 * Math.min(fps,metrics.sourceFps || fps)
    const underLoad = (reason === 'cpu' || reason === 'bandwidth') && shortfall && !idle
    const busy = !idle && enough && (!Number.isFinite(metrics.encodedFps) ||
      metrics.encodedFps < Math.min(45, fps * 0.85))
    // If the encoder alone consumes multiple frame periods under motion,
    // spending another two intervals per rung leaves a long stale backlog.
    const overloaded = !idle && !metrics.starting && fps >= 40 && metrics.encodedFrames >= 4 &&
      metrics.sourceFps >= 30 && metrics.encodedFps < 24 && encodeMs >= 32
    const limited = severe || overloaded || underLoad || loss >= 0.025 || (enough && queueMs >= 50) ||
      (busy && encodeMs >= 850 / fps)
    // Static desktops can have very low bandwidth estimates and no encoded
    // frames. Neither alone establishes congestion or recovery.
    const healthy = !idle && enough && !limited && (queueMs < 25 || loss < 0.01 || encodeMs < 600 / fps) &&
      !(loss >= 0.01 || queueMs >= 25 || rttMs >= 300 || encodeMs >= 700 / fps)
    state.bad = limited ? (state.bad || 0) + 1 : 0
    state.good = healthy ? (state.good || 0) + 1 : 0
    if (severe || overloaded || state.bad >= 2) {
      state.adjustment = loss >= 0.025 ? 'loss' : queueMs >= 50 ? 'queue' : underLoad ? reason : 'encode'
      state.level = overloaded && encodeMs >= 50 ? 3 : Math.min(3, state.level + 1)
      state.bad = 0
    } else if (state.good >= 4 && !(state.level>0 && encodeMs>=500/fps)) {
      state.adjustment = state.level > 0 ? 'recover' : 'steady'
      state.level = Math.max(0, state.level - 1)
      state.good = 0
    }
    return state.level
  }

  async function adjust(sender, pc, mode, state) {
    const track = sender?.track
    if (!track || track.readyState === 'ended' || pc.connectionState === 'closed') return
    // Motion hint plus maintain-framerate can trigger a second, opaque
    // resolution cut inside Chromium. Use one application-owned scale.
    track.contentHint = 'detail'
    const edge = sourceEdge(track)
    state.compact ??= compactWindows(track)
    state.paceLarge=edge>=3000 && globalThis.desk?.platform==='darwin' && globalThis.desk?.arch==='arm64' &&
      globalThis.navigator?.hardwareConcurrency>=8
    const current = budget(mode, state.level || 0, edge, state)
    if (mode === 'preview' && state.key?.startsWith('preview/0/'+edge+'/')) return
    if (state.key?.startsWith('preview/') || mode === 'preview') {
      state.previous = null
      state.bad = state.good = 0
    }
    let metrics
    if (mode !== 'preview') {
      try {
        const report = await (sender.getStats ? sender.getStats() : pc.getStats())
        metrics = sample(report,state)
      } catch { /* No quality change for a missed sample. */ }
    }
    if (track.readyState === 'ended' || pc.connectionState === 'closed') return
    const previousMode = state.key?.split('/')[0]
    if (previousMode !== mode || !state.adjustment) {
      state.adjustment = mode === 'preview' ? 'preview' : mode === 'interactive' ? 'activity' :
        state.profile?.fps || state.profile?.mbps ? 'user' : 'startup'
    }
    if (metrics && Object.hasOwn(metrics,'encodedFrames') && state.key && !state.key.startsWith('preview/')) {
      adapt(state, metrics, current.maxFramerate)
    }
    const level = mode === 'preview' ? 0 : state.level || 0
    rest(state,metrics,mode)
    const requested = budget(mode,level,edge,state)
    if (state.compact && !state.accelerated && !state.profile?.fps && state.profile?.resolution!=='native' && !level && mode!=='preview') {
      state.adjustment=state.resting?'still':'motion-budget'
    }
    const key = [mode,level,edge,requested.maxFramerate,requested.maxBitrate,requested.scaleResolutionDownBy].join('/')
    if (key === state.key) return
    if (state.key && Object.keys(requested).every(k => requested[k] === state.applied?.[k])) {
      state.key = key
      return
    }
    // A fresh transaction is required after any rejected setParameters call.
    for (const hints of ['full','scale','basic']) {
      try {
        const params = sender.getParameters()
        if (!params.encodings?.length) return
        const applied = { ...requested }
        if (hints === 'full') {
          params.degradationPreference = 'maintain-resolution'
          params.encodings[0].priority = mode === 'preview' ? 'very-low' : 'high'
        }
        // A priority/quality preference can fail even where scaling works.
        // Always try restoring the selected screen from preview resolution.
        if (hints === 'basic') delete applied.scaleResolutionDownBy
        Object.assign(params.encodings[0], applied)
        await sender.setParameters(params)
        state.applied = applied
        state.key = key
        return
      } catch { /* Retry without optional hints, then leave WebRTC in charge. */ }
    }
  }

  function tune(sender, pc, mode, state) {
    // Serialize mode changes and timer ticks. Coalesce redundant ticks while
    // setParameters is in flight and apply only the newest requested mode.
    state.next = ['motion','interactive','preview'].includes(mode) ? mode : 'detail'
    if (!state.busy) {
      state.busy = (async () => {
        while (state.next) {
          const next = state.next
          state.next = null
          await adjust(sender, pc, next, state)
        }
      })().catch(() => {}).finally(() => { state.busy = null })
    }
    return state.busy
  }

  return { prefer, tune, adapt, sample, limits, initial, compactWindows, budget, rest, configurePlayout, negotiatedPlayout, receivePlayout }
})()

if (typeof module !== 'undefined') module.exports = Quality
else window.Quality = Quality
