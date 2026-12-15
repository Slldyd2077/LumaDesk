'use strict'

const Quality = (() => {
  // TIAS bitrate ceilings, frames per second, and spatial divisor. Screen
  // sharing preserves small text at native resolution before reducing size.
  const profiles = {
    detail: [[12000000, 30, 1], [7000000, 22, 1], [3500000, 15, 1], [1500000, 10, 1.5]],
    motion: [[16000000, 60, 1], [9000000, 45, 1.25], [4000000, 30, 1.5], [1800000, 20, 2]]
  }
  function limits(mode, level, width) {
    if (mode === 'preview') return {
      maxBitrate: 200000, maxFramerate: 2,
      scaleResolutionDownBy: Math.max(1, (width || 480) / 480)
    }
    const [maxBitrate, maxFramerate, scale] = profiles[mode][level]
    // Do not request a downscale below 1280 pixels on ordinary displays.
    const scaleResolutionDownBy = Math.max(1, Math.min(scale, (width || 1280) / 1280))
    return { maxBitrate, maxFramerate, scaleResolutionDownBy }
  }

  async function prefer(transceiver, track, mode = 'detail', environment = globalThis) {
    try {
      track.contentHint = mode
      const codecs = environment.RTCRtpSender?.getCapabilities('video')?.codecs
      if (!codecs?.length || !transceiver.setCodecPreferences) return null
      const { width = 1920, height = 1080, frameRate } = track.getSettings?.() || {}
      const [bitrate, fps] = profiles[mode][0]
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
      // In the Apple silicon scrolling-text trial, a hardware efficiency
      // hint favored HEVC even with substantially more receiver buffering.
      // Restrict the preference to the measured display range.
      const desktopText = environment.desk?.platform === 'darwin' && mode === 'detail' &&
        width * height <= 1920 * 1080
      const rank = name => {
        const info = probes.get(name)
        if (!info) return 2
        if (!info.supported) return 0
        if (info.smooth === false) return 1
        if (desktopText && name === 'video/vp8') return 6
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
    const previous = state.previous?.id === out.id ? state.previous : {}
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
    const metrics = {
      codec: report.get(out.codecId)?.mimeType, encoder: out.encoderImplementation,
      powerEfficient: out.powerEfficientEncoder, reason: out.qualityLimitationReason,
      availableBps: route?.availableOutgoingBitrate, rttMs: Number.isFinite(rtt) ? rtt * 1000 : undefined,
      loss: fresh ? remote?.fractionLost : undefined,
      queueMs: cost('totalPacketSendDelay', 'packetsSent', 8),
      encodeMs: cost('totalEncodeTime', 'framesEncoded', 3)
    }
    state.previous = {
      id: out.id, feedback, packetsSent: out.packetsSent, totalPacketSendDelay: out.totalPacketSendDelay,
      framesEncoded: out.framesEncoded, totalEncodeTime: out.totalEncodeTime
    }
    return metrics
  }

  function adapt(state, metrics, fps) {
    const { reason, loss, queueMs, encodeMs, rttMs } = metrics
    state.level ??= 0
    const severe = loss >= 0.08 || queueMs >= 120
    const limited = severe || reason === 'cpu' || reason === 'bandwidth' ||
      loss >= 0.025 || queueMs >= 50 || encodeMs >= 850 / fps
    // Static desktops can have very low bandwidth estimates and no encoded
    // frames. Neither alone establishes congestion or recovery.
    const healthy = !limited && (queueMs < 25 || loss < 0.01 || encodeMs < 600 / fps) &&
      !(loss >= 0.01 || queueMs >= 25 || rttMs >= 300 || encodeMs >= 700 / fps)
    state.bad = limited ? (state.bad || 0) + 1 : 0
    state.good = healthy ? (state.good || 0) + 1 : 0
    if (severe || state.bad >= 2) {
      state.level = Math.min(3, state.level + 1)
      state.bad = 0
    } else if (state.good >= 4) {
      state.level = Math.max(0, state.level - 1)
      state.good = 0
    }
    return state.level
  }

  async function adjust(sender, pc, mode, state) {
    const track = sender?.track
    if (!track || track.readyState === 'ended' || pc.connectionState === 'closed') return
    track.contentHint = mode === 'motion' ? 'motion' : 'detail'
    const width = track.getSettings?.().width
    const current = limits(mode, state.level || 0, width)
    if (mode === 'preview' && state.key === ['preview',0,width].join('/')) return
    if (state.key?.startsWith('preview/')) state.previous = null
    try { state.metrics = sample(await (sender.getStats ? sender.getStats() : pc.getStats()), state) } catch { state.metrics = {} }
    if (track.readyState === 'ended' || pc.connectionState === 'closed') return
    const level = mode === 'preview' ? 0 : adapt(state, state.metrics, current.maxFramerate)
    const requested = limits(mode, level, width)
    const key = [mode, level, width].join('/')
    if (key === state.key) return
    // A fresh transaction is required after any rejected setParameters call.
    for (const full of [true, false]) {
      try {
        const params = sender.getParameters()
        if (!params.encodings?.length) return
        const applied = { ...requested }
        if (full) params.degradationPreference = mode === 'motion' ? 'maintain-framerate' : 'maintain-resolution'
        else delete applied.scaleResolutionDownBy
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
    state.next = ['motion', 'preview'].includes(mode) ? mode : 'detail'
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

  return { prefer, tune, adapt, sample, limits }
})()

if (typeof module !== 'undefined') module.exports = Quality
else window.Quality = Quality
