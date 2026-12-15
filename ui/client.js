(() => {
  'use strict'
  const ui = window.shell
  const { video } = ui
  const api = window.desk
  const translate = (en, zh) => ui.lang === 'zh' ? zh : en
  let session
  const messages = {
    network: ['Cannot reach the other computer. Check the invitation, network and firewall.', '无法连接另一台电脑，请检查邀请、网络和防火墙。'],
    closed: ['The other computer ended the session.', '对方已结束本次会话。'],
    interrupted: ['The network connection was lost. Use a new invitation to reconnect.', '网络连接中断。重新连接请使用新邀请。'],
    withdrawn: ['The invitation closed before approval. It may have been declined or canceled.', '邀请未获批准，可能已被拒绝或取消。'],
    picture: ['No video arrived. Check screen sharing on the other computer.', '没有收到远程画面，请检查对方的屏幕共享。'],
    relay: ['The TURN address or credentials are invalid. Check Network before trying again.', 'TURN 地址或凭据无效，请检查网络设置。'],
    negotiation: ['Video negotiation failed. Check the network and display settings on both computers.', '视频协商失败，请检查两端的网络和显示设置。'],
    timeout: ['Connection timed out. On restricted networks, configure a TURN relay.', '连接超时。受限网络请配置 TURN 中继。'],
    verify: ['Verification failed. Create a new invitation.', '验证失败，请重新创建邀请。'],
    expired: ['This invitation has expired. Create a new one.', '邀请已过期，请重新创建。'],
    capture: ['Check screen recording permission and the emergency shortcut, then restart LumaDesk.', '请检查录屏权限及紧急断开快捷键冲突，然后重新启动 LumaDesk。'],
    congested: ['Input could not be delivered safely. The connection was stopped.', '键鼠事件积压，已停止连接。']
  }
  function end(s, reason) {
    if (s !== session) return
    session = null
    s?.controls?.dispose()
    api.post('disarm')
    if (s) {
      clearTimeout(s.timer)
      clearTimeout(s.pictureTimer)
      clearInterval(s.clock)
      s.ws?.close()
      if (s.ordered?.readyState === 'open') s.ordered.send('bye')
      s.pc?.close()
      s.stream?.getTracks().forEach(t => t.stop())
    }
    video.srcObject = null
    if (reason) ui.set(reason === 'closed' ? 'ended' : 'error', { message: translate(...messages[reason]) })
    else ui.set('home')
  }
  function deadline(s, delay, reason) {
    clearTimeout(s.timer)
    s.timer = setTimeout(() => end(s, reason), delay)
  }
  function sendSignal(s, message) {
    s.out = s.out.then(async () => {
      const data = await s.cipher.pack(message)
      if (s === session && !s.online) s.ws.send(data, message.kind)
    }).catch(() => end(s, 'network'))
  }
  async function start(host, data) {
    if (session) return
    const s = session = {
      host, gate: Luma.gate(), out: Promise.resolve(), inbox: Promise.resolve(),
      seq: 0, fence: 0, pendingIce: [], mode: 'detail'
    }
    if (!host) api.post('viewing')
    ui.set(host ? 'preparing' : 'connecting')
    deadline(s, 12000, 'network')
    try {
      const parsed = host ? { secret: Luma.random(32), expiresAt: Date.now() + 300000 } : Luma.parse(data)
      const { secret, expiresAt } = parsed
      s.secret = secret
      s.expiresAt = expiresAt
      s.cipher = await Luma.channel(secret, host)
      const room = await Luma.room(secret)
      if (session !== s) return
      s.server = host ? Luma.endpoint(data.server || await api.request('lan', room)) : parsed.server
      if (session !== s) return
      if (host && data.turn) s.turn = { urls: data.turn, username: data.username, credential: data.credential }
      const ws = s.ws = pairingSocket(s.server, room, host)
      ws.onclose = () => {
        // A live data channel can beat the signaling socket on the other end.
        if (!s.online && !s.pc?.remoteDescription) end(s, s.nonce && !s.approved ? 'withdrawn' : 'network')
      }
      ws.onerror = () => { if (!s.online) end(s, 'network') }
      ws.onmessage = event => {
        s.inbox = s.inbox.then(async () => {
          if (s !== session || s.online) return
          if (!s.ready) {
            if (event.data !== 'ready') throw Error()
            s.ready = true
            deadline(s, expiresAt - Date.now(), 'expired')
            if (host) return ui.set('inviting', { invite: Luma.invite(s.server, secret, expiresAt), expiresAt })
            s.nonce = Luma.random(16)
            const code = await Luma.verifyCode(secret, s.nonce)
            if (s !== session) return
            ui.set('waiting', { code })
            return sendSignal(s, { kind: 'hello', nonce: s.nonce, sourceStatus: true })
          }
          const msg = await s.cipher.unpack(event.data)
          if (s === session && !s.online) await signal(s, msg)
        }).catch(() => end(s, 'verify'))
      }
    } catch { end(s, 'network') }
  }
  async function signal(s, msg) {
    if (s.host && !s.nonce && msg.kind === 'hello') {
      s.nonce = msg.nonce
      s.sourceStatus = msg.sourceStatus === true
      const code = await Luma.verifyCode(s.secret, s.nonce)
      const canControl = await api.request('permission')
      if (session === s) ui.set('approving', { code, canControl })
      return
    }
    if (!s.host && !s.pc && msg.kind === 'offer' && msg.nonce === s.nonce && msg.sdp.type === 'offer') {
      s.control = msg.control === true
      s.sourceStatus = msg.sourceStatus === true
      s.remote = msg.platform
      s.map = s.remote !== api.platform
      s.turn = msg.turn
      ui.set('connecting')
      try { peer(s) } catch { return end(s, s.turn ? 'relay' : 'negotiation') }
      await s.pc.setRemoteDescription(msg.sdp)
      await s.pc.setLocalDescription(await s.pc.createAnswer())
      publish(s, 'answer')
    } else if (s.host && s.offered && msg.kind === 'answer' && msg.sdp.type === 'answer' && !s.pc.remoteDescription) {
      await s.pc.setRemoteDescription(msg.sdp)
      tune(s)
    } else if (msg.kind === 'ice' && s.pc?.remoteDescription) {
      await s.pc.addIceCandidate(msg.candidate)
    } else throw Error('Unexpected signal')
  }
  function publish(s, kind) {
    s.offered = true
    sendSignal(s, { kind, sdp: s.pc.localDescription.toJSON(), nonce: s.nonce,
      platform: api.platform, control: s.control, sourceStatus: s.sourceStatus, turn: s.host ? s.turn : undefined })
    for (const candidate of s.pendingIce) sendSignal(s, { kind: 'ice', candidate })
    s.pendingIce = null
  }
  async function approve(control) {
    const s = session
    if (!s?.host || !s.nonce || s.approved || s.expiresAt <= Date.now()) return
    s.approved = true
    s.control = control
    if (s.turn && !Luma.validTurn(s.turn)) return end(s, 'relay')
    let stage = 'capture'
    ui.set('connecting')
    try {
      s.privateIP = await api.request('approve', { control, lang: ui.lang })
      if (s !== session) return
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 60, max: 60 } },
        audio: false
      })
      if (s !== session) { stream.getTracks().forEach(t => t.stop()); return }
      s.stream = stream
      const [track] = stream.getVideoTracks()
      track.onended = () => end(s)
      track.contentHint = 'detail'
      stage = 'negotiation'
      peer(s)
      const transceiver = s.pc.addTransceiver(track, { direction: 'sendonly', streams: [stream] })
      s.sender = transceiver.sender
      await Quality.prefer(transceiver, track, s.mode)
      if (s !== session) return
      await s.pc.setLocalDescription(await s.pc.createOffer())
      publish(s, 'offer')
    } catch { end(s, stage) }
  }
  function peer(s) {
    deadline(s, 25000, 'timeout')
    const iceServers = []
    if (s.server.startsWith('wss:')) iceServers.push({ urls: 'stun:stun.cloudflare.com:3478' })
    if (s.turn) {
      const { urls, username, credential } = s.turn
      if (!Luma.validTurn(s.turn)) throw Error('Relay')
      iceServers.push({ urls, username, credential })
    }
    const pc = s.pc = new RTCPeerConnection({ iceServers, bundlePolicy: 'max-bundle' })
    if (!s.host) s.controls = viewerControls({
      ui, api, peer: s, current: () => s === session,
      transmit: (event, lossy) => transmit(s, event, lossy),
      onFrame: () => clearTimeout(s.pictureTimer)
    })
    pc.onicecandidate = ({ candidate }) => {
      if (!candidate || s.online || session !== s) return
      const forward = value => {
        if (s.pendingIce) s.pendingIce.push(value)
        else sendSignal(s, { kind: 'ice', candidate: value })
      }
      const record = candidate.toJSON()
      forward(record)
      if (s.host && s.privateIP && candidate.type === 'host' && candidate.protocol === 'udp' &&
          candidate.address?.endsWith('.local')) {
        const parts = record.candidate.split(' ')
        if (parts[4] === candidate.address) {
          parts[4] = s.privateIP
          forward({ ...record, candidate: parts.join(' ') })
        }
      }
    }
    pc.onconnectionstatechange = () => {
      if (['failed', 'closed', 'disconnected'].includes(pc.connectionState)) end(s, 'interrupted')
    }
    pc.ontrack = ({ track, receiver }) => {
      if (s !== session || s.host || track.kind !== 'video') return
      if ('jitterBufferTarget' in receiver) receiver.jitterBufferTarget = 0
      video.srcObject = new MediaStream([track])
      s.controls.setTrack(track)
      video.play().catch(() => end(s, 'picture'))
      track.onended = () => end(s, 'closed')
    }
    // Negotiated channels avoid accepting unsolicited channel labels/options.
    const ordered = s.ordered = pc.createDataChannel('controls', { negotiated: true, id: 0 })
    const moves = s.moves = pc.createDataChannel('pointer', {
      negotiated: true, id: 1, ordered: false, maxRetransmits: 0
    })
    ordered.onopen = () => {
      if (s !== session) return
      s.online = true
      s.secret = null
      s.turn = null
      s.last = performance.now()
      clearTimeout(s.timer)
      // Do not depend on either WebSocket after both peers confirm readiness.
      ordered.send('online')
      if (s.host) {
        ui.set('sharing', { control: s.control })
        api.post('online')
      } else {
        const platform = s.remote === 'darwin' ? 'Mac' : s.remote === 'win32' ? 'Windows' : 'Desktop'
        const tag = s.nonce.slice(0,4).toUpperCase()
        ui.set('viewing', { control: s.control, cross: s.map, pending: true, target: platform + ' · ' + tag })
        s.pictureTimer = setTimeout(() => end(s, 'picture'), 18000)
        s.controls.start()
        if (s.localOnly) s.controls.local(true)
      }
      s.clock = setInterval(() => {
        if (performance.now() - s.last > 10000) return end(s, 'timeout')
        if (ordered.readyState !== 'open') return end(s, 'closed')
        if (s.host && s.sourceStatus) {
          const active = sourceActive(s)
          if (!active && s.control) api.post('input', { type: 'release' })
          ordered.send(active ? 'video-live' : 'video-paused')
        } else ordered.send('ping')
        if (s.host) {
          if (performance.now() - s.last > 3200) api.post('input', { type: 'release' })
          api.post('heartbeat')
          tune(s)
        }
        else stats(s).catch(() => {})
      }, 1500)
    }
    ordered.onclose = ordered.onerror = () => end(s, 'interrupted')
    ordered.onmessage = e => receive(s, e.data, false)
    moves.onmessage = e => receive(s, e.data, true)
  }
  function sourceActive(s) {
    const track = s.sender?.track
    return track?.readyState === 'live' && track.enabled && !track.muted
  }
  function receive(s, data, lossy) {
    if (s !== session || !s.online) return
    if (data === 'online' && !lossy) { s.ws.close(); if (s.host) api.post('paired'); return }
    if (s.sourceStatus && !s.host && !lossy && (data === 'video-live' || data === 'video-paused')) {
      s.last = performance.now()
      s.controls.sourceState(data === 'video-live')
      return
    }
    if (data === 'ping' && !lossy) { s.last = performance.now(); return }
    if (data === 'bye' && !lossy) return end(s, 'closed')
    if (!s.host || typeof data !== 'string' || data.length > 32768) return end(s, 'verify')
    try {
      const event = JSON.parse(data)
      if (!lossy && event.type === 'mode' && ['detail', 'motion'].includes(event.value)) {
        if (s.mode !== event.value) { s.mode = event.value; tune(s) }
        return
      }
      if (s.control && s.gate(event, lossy)) {
        if (sourceActive(s) || event.type === 'release') api.post('input', event)
        else api.post('input', { type: 'release' })
      }
    } catch { end(s, 'verify') }
  }
  function tune(s) {
    Quality.tune(s.sender, s.pc, s.mode, s.quality ||= {})
  }
  async function stats(s) {
    const report = await s.pc.getStats()
    if (s !== session) return
    let inbound, route
    for (const entry of report.values()) {
      if (entry.type === 'inbound-rtp' && entry.kind === 'video') inbound = entry
      if (entry.type === 'transport') route = report.get(entry.selectedCandidatePairId)
    }
    const parts = []
    if (route) {
      const relay = [route.localCandidateId, route.remoteCandidateId].some(k => report.get(k)?.candidateType === 'relay')
      parts.push(relay ? 'TURN' : 'P2P')
      if (Number.isFinite(route.currentRoundTripTime)) parts.push(Math.round(route.currentRoundTripTime * 1000) + ' ms RTT')
    }
    if (inbound) {
      if (inbound.frameWidth) parts.push(inbound.frameWidth + '×' + inbound.frameHeight)
      if (Number.isFinite(inbound.framesPerSecond)) parts.push(inbound.framesPerSecond + ' fps')
      const codec = report.get(inbound.codecId)?.mimeType
      if (codec) parts.push(codec.split('/').pop())
    }
    ui.stats(parts.join(' · '))
  }
  function transmit(s, input, lossy = false) {
    if (s !== session || !s.online || s.host || !s.control) return false
    const channel = lossy ? s.moves : s.ordered
    if (lossy && (channel.readyState !== 'open' || channel.bufferedAmount > 1024)) return false
    if (channel.readyState !== 'open' || channel.bufferedAmount > 32768) {
      end(s, 'congested')
      return false
    }
    if (!lossy) s.fence++
    try {
      channel.send(JSON.stringify({ ...input, fence: s.fence, seq: ++s.seq }))
      return true
    } catch {
      end(s, 'interrupted')
      return false
    }
  }
  api.on('toolbar', () => ui.releaseFocus())
  api.on('key', event => session?.controls?.key(event))
  api.on('end', () => end(session))
  api.on('link', invite => {
    if (session && !session.host) {
      session.localOnly = true
      session.controls?.local(true)
      ui.pendingLink(invite)
    } else ui.prefill(invite)
  })
  ui.bind({
    host: data => start(true, data),
    join: value => start(false, value),
    approve, cancel: () => end(session),
    copy: link => api.request('copy', link),
    fullscreen: () => api.request('fullscreen'),
    mode: value => {
      if (session?.ordered?.readyState === 'open') session.ordered.send(JSON.stringify({ type: 'mode', value }))
    },
    text: text => session?.controls?.send({ type: 'text', text }) === true,
    map: enabled => { session?.controls?.release(); if (session) session.map = enabled },
    shortcut: name => session?.controls?.shortcut(name),
    local: enabled => {
      if (!session || session.host) return
      session.localOnly = enabled
      session.controls?.local(enabled)
    },
    agent: enabled => {
      if (!session?.controls) return
      session.agent = enabled
      api.post('agent', enabled)
    }
  })
})()
