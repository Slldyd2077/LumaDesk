'use strict'

// Interval statistics, scoped to one MID. Never serialize an RTCStatsReport:
// it contains network addresses, certificates and per-session identifiers.
const VideoStats = (() => {
  const feedback=typeof module!=='undefined'?require('./feedback.js'):window.Feedback
  const number = value => Number.isFinite(value) ? Math.round(value*100)/100 : undefined
  const rate = (delta, seconds) => seconds > 0 && Number.isFinite(delta) ? number(delta/seconds) : undefined
  const ms = (delta, count) => count > 0 && Number.isFinite(delta) ? number(1000*delta/count) : undefined
  const delta = (item, previous, key) => {
    const value = item?.[key]-previous?.[key]
    return Number.isFinite(value) && value >= 0 ? value : undefined
  }
  const allowed = (s,list) => list.includes(s) ? s : undefined
  const family = s => allowed(s?.split('/').pop()?.toUpperCase(), ['VP8','VP9','H264','H265','AV1'])
  const implementation = value => {
    if (typeof value !== 'string') return
    // Driver names are not needed for troubleshooting.
    const names = ['VideoToolbox','MediaFoundation','libvpx','OpenH264','libaom','dav1d','FFmpeg','External','Internal']
    return names.find(name => value.toLowerCase().includes(name.toLowerCase())) || 'other'
  }
  const reasonNames = ['none','cpu','bandwidth','other','loss','queue','encode','recover','startup','user','activity','preview','steady','still','motion-budget']
  const fields = ['sourceTotal','sentTotal','freezeCurrentMs','localInputMs','dataSendMs','inputReceiveAckMs','nativeMs',
    'inputToNextMs','inputAgeMs','inputHostRoundMs','gapP50Ms','gapP95Ms','gapP99Ms','encodeQueueFrames','decodeQueueFrames','pixelsPerSecond','sourceWidth','sourceHeight','sourceFps','sourceTargetFps','encodedFps','sentFps','encodedWidth','encodedHeight',
    'encodeMs','sendQueueMs','sendMbps','targetMbps','availableMbps','captureGap','retransmits','level','fpsCap','rateCapMbps',
    'scale','encodedTotal','changes','receiveFps','decodedFps','receivedWidth','receivedHeight','receiveMbps','networkRttMs',
    'packetLossPct','lostPackets','jitterMs','bufferMs','bufferTargetMs','bufferMinMs','decodeMs','processingMs','freezes',
    'freezeMs','decoderDrops','presentedFps','playbackDrops','maxFrameGapMs','captureToDisplayMs','receiveToDisplayMs',
    'compositorMs','inputAckMs','inputQueueMs','nextFrameMs','inputQueueBytes','ageMs','sourceAgeMs','sequence','resolutionChanges',
    'receivedTotal','decodedTotal','presentationTotal','receivedPackets','availableIncomingMbps','ackCount','sampleMs','viewWidth','viewHeight']
  function clean(raw) {
    const output = {}
    if (!raw || typeof raw !== 'object') return output
    for (const k of fields) {
      const n = raw[k]
      if (Number.isFinite(n) && n >= 0 && n < 1e13) output[k] = number(n)
    }
    if(feedback?.stages.includes(raw.frameState))output.frameState=raw.frameState
    if(feedback?.statuses.includes(raw.inputState))output.inputState=raw.inputState
    for (const k of ['frameAfterInput','hardwareEncode','hardwareDecode','active','sourceLive','control','fastPlayout']) {
      if (typeof raw[k] === 'boolean') output[k] = raw[k]
    }
    for (const k of ['reason','adjustment']) {
      const value = allowed(raw[k],reasonNames)
      if (value) output[k] = value
    }
    for (const k of ['encoder','decoder']) {
      const value = implementation(raw[k])
      if (value) output[k] = value
    }
    const codec = typeof raw.codec === 'string' && family(raw.codec)
    if (codec) output.codec = codec
    const route = allowed(raw.route, ['P2P','TURN'])
    if (route) output.route = route
    const mode = allowed(raw.mode,['detail','motion','preview','interactive'])
    if (mode) output.mode = mode
    return output
  }
  function find(report, type, mid) {
    const candidates = Array.from(report.values()).filter(x => x.type === type && x.kind === 'video' && !x.isRemote)
    return candidates.find(x => mid != null && x.mid === mid) ||
      (candidates.length === 1 && (mid == null || candidates[0].mid == null) ? candidates[0] : undefined)
  }
  function counter(report, record, key) {
    const prev = record[key]
    record[key] = report
    if (!report || report.id !== prev?.id || report.ssrc !== prev?.ssrc ||
        report.timestamp <= prev.timestamp || report.timestamp-prev.timestamp > 9000) return {}
    return { previous:prev, seconds:(report.timestamp-prev.timestamp)/1000 }
  }
  function routeFor(report, rtp) {
    const transport = report.get(rtp?.transportId) || Array.from(report.values()).find(x => x.type === 'transport')
    return report.get(transport?.selectedCandidatePairId)
  }
  function tx(report, item, record) {
    const out = find(report,'outbound-rtp',item.transceiver.mid)
    if (!out) return {}
    const {previous:p,seconds:t} = counter(out,record,'out')
    const src = report.get(out.mediaSourceId)
    const before = counter(src,record,'source')
    const settings = item.track.getSettings()
    const route = routeFor(report,out)
    const applied = item.quality.applied || {}
    const captured = delta(src,before.previous,'frames')
    const encoded = delta(out,p,'framesEncoded')
    const sent = delta(out,p,'framesSent')
    return clean({
      sourceWidth:src?.width ?? settings.width, sourceHeight:src?.height ?? settings.height,
      sourceTotal:src?.frames,sentTotal:out.framesSent,
      sourceFps:rate(captured,before.seconds) ?? src?.framesPerSecond, sourceTargetFps:settings.frameRate,
      encodedFps:rate(encoded,t) ?? out.framesPerSecond, sentFps:rate(sent,t),
      encodedWidth:out.frameWidth, encodedHeight:out.frameHeight, encodedTotal:out.framesEncoded,
      encodeMs:ms(delta(out,p,'totalEncodeTime'),encoded),
      sendQueueMs:ms(delta(out,p,'totalPacketSendDelay'),delta(out,p,'packetsSent')),
      sendMbps:rate(8*delta(out,p,'bytesSent')/1e6,t), targetMbps:out.targetBitrate/1e6,
      availableMbps:route?.availableOutgoingBitrate/1e6, changes:out.qualityLimitationResolutionChanges,
      captureGap:Math.max(0,captured-encoded), retransmits:delta(out,p,'retransmittedPacketsSent'),
      reason:out.qualityLimitationReason, adjustment:item.quality.adjustment, level:item.quality.level,
      rateCapMbps:applied.maxBitrate/1e6, fpsCap:applied.maxFramerate, scale:applied.scaleResolutionDownBy,
      encoder:out.encoderImplementation, hardwareEncode:out.powerEfficientEncoder,
      codec:report.get(out.codecId)?.mimeType, mode:item.captureMode
    })
  }
  function rx(report, mid, record) {
    const input = find(report,'inbound-rtp',mid)
    const route = routeFor(report,input)
    const pair = [route?.localCandidateId,route?.remoteCandidateId].map(id => report.get(id)?.candidateType)
    const base = { route:pair.includes('relay') ? 'TURN' : pair.every(Boolean) ? 'P2P' : undefined,
      networkRttMs:route?.currentRoundTripTime * 1000,availableIncomingMbps:route?.availableIncomingBitrate/1e6 }
    if (!input) return clean(base)
    const { previous:p, seconds:t } = counter(input,record,'incoming')
    const decoded = delta(input,p,'framesDecoded')
    const emitted = delta(input,p,'jitterBufferEmittedCount')
    // An RTX repair can lower the cumulative loss count.
    const received = delta(input,p,'packetsReceived')
    const lost = Math.max(0,input.packetsLost-p?.packetsLost)
    return clean({
      ...base, sampleMs:t*1000, codec:report.get(input.codecId)?.mimeType,
      receivedTotal:input.framesReceived,decodedTotal:input.framesDecoded,receivedPackets:received,
      receiveFps:rate(delta(input,p,'framesReceived'),t), decodedFps:rate(decoded,t) ?? input.framesPerSecond,
      receivedWidth:input.frameWidth,receivedHeight:input.frameHeight,
      receiveMbps:rate(8*delta(input,p,'bytesReceived')/1e6,t),
      packetLossPct:rate(lost*100,received+lost), lostPackets:lost, jitterMs:input.jitter*1000,
      bufferMs:ms(delta(input,p,'jitterBufferDelay'),emitted),
      bufferTargetMs:ms(delta(input,p,'jitterBufferTargetDelay'),emitted),
      bufferMinMs:ms(delta(input,p,'jitterBufferMinimumDelay'),emitted),
      decodeMs:ms(delta(input,p,'totalDecodeTime'),decoded),
      processingMs:ms(delta(input,p,'totalProcessingDelay'),decoded),
      freezes:delta(input,p,'freezeCount'), freezeMs:delta(input,p,'totalFreezesDuration')*1000,
      decoderDrops:delta(input,p,'framesDropped'), decoder:input.decoderImplementation, hardwareDecode:input.powerEfficientDecoder
    })
  }
  // These figures refer to the video element and the browser's compositor.
  // The next frame after an action need not contain its visual effect.
  function watch(video, record, active) {
    let frame
    const at = performance.now()
    record.display = { at, previousAt:at, count:0, prev:0, gap:0, totals:{}, samples:{} }
    const state = record.display
    const add = (k,n) => {
      if (!Number.isFinite(n) || n < 0 || n > 30000) return
      state.totals[k] = (state.totals[k] || 0)+n
      state.samples[k] = (state.samples[k] || 0)+1
    }
    function presented(now, metadata) {
      if (!active()) return
      const when = metadata.expectedDisplayTime
      if (state.last !== undefined) {
        state.gap = Math.max(state.gap,now-state.last)
        state.gaps||=[]
        state.gaps.push(now-state.last)
        if(state.gaps.length>240)state.gaps.shift()
      }
      feedback?.observe(record,metadata)
      state.last = now
      // The same video element is reused across selections. Count only
      // frames observed since this watch began, even if its counter persists.
      const n = metadata.presentedFrames
      state.count += Number.isFinite(n) && Number.isFinite(state.lastCounter) && n >= state.lastCounter
        ? n-state.lastCounter : 1
      state.lastCounter = n
      add('captureToDisplayMs',when-metadata.captureTime)
      add('receiveToDisplayMs',when-metadata.receiveTime)
      add('compositorMs',when-metadata.presentationTime)
      if (state.action !== undefined && metadata.presentationTime >= state.action) {
        add('nextFrameMs',when-state.action)
        state.action = undefined
      }
      frame = video.requestVideoFrameCallback(presented)
    }
    frame = video.requestVideoFrameCallback(presented)
    return () => video.cancelVideoFrameCallback(frame)
  }
  function presentation(video,record) {
    const s = record.display
    if (!s) return {}
    const now = performance.now()
    const playback = video.getVideoPlaybackQuality?.()
    const width = video.clientWidth, height = video.clientHeight
    const ratios = Object.fromEntries(Object.entries(s.totals).map(([key,sum]) => [key,sum/s.samples[key]]))
    const gaps=feedback?.quantiles(s.gaps)||{}
    const result = clean({ ...ratios,gapP50Ms:gaps.p50,gapP95Ms:gaps.p95,gapP99Ms:gaps.p99, viewWidth:width,viewHeight:height,
      presentedFps:rate(s.count-s.prev,(now-s.previousAt)/1000),presentationTotal:s.count,
      maxFrameGapMs:s.gap,playbackDrops:delta(playback,s.playback,'droppedVideoFrames') })
    s.playback = playback
    s.previousAt = now
    s.prev = s.count
    s.gap = 0
    s.gaps=[]
    s.totals = {}
    s.samples = {}
    return result
  }
  function version(value) {
    return typeof value === 'string' && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(value) ? value : null
  }
  function report(data) {
    return {
      schema:1, viewer:version(data.viewer), host:version(data.host),
      viewerOS:allowed(data.viewerOS,['darwin','win32']),hostOS:allowed(data.hostOS,['darwin','win32']),
      samples:Array.isArray(data.samples) ? data.samples.slice(-120).map(clean) : []
    }
  }
  return { tx,rx,watch,presentation,clean,version,report }
})()
if (typeof module !== 'undefined') module.exports = VideoStats
