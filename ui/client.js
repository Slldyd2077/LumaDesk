(() => {
  'use strict'
  const ui = window.shell
  const { video } = ui
  const api = window.desk
  const translate = (en, zh) => ui.lang === 'zh' ? zh : en
  let session, switchId = 0, switching = false
  const calls = new Set()
  const deck = createDeck(ui, {
    select: item => select(item), add: (invite, task) => add(invite, task),
    resume: () => { if (session?.localOnly) local(false) },
    endAll: () => endAll()
  })
  const messages = {
    version: ['Update both computers to use multiple connections.', '请先更新两端应用，再同时连接多台电脑。'],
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
  function render() {
    const list = Array.from(calls).flatMap(s => s.online && !s.host && !s.closed ? s.surfaces : [])
    deck.render(list, session?.host ? null : session?.selected, switching)
  }
  function detach(s) {
    if (!s || s.host) return
    s.pendingText?.finish('unconfirmed')
    s.controls?.dispose()
    s.controls = null
    clearTimeout(s.pictureTimer)
    api.post('keyboard', false)
    api.post('agent', false)
    if (s.selected) {
      s.selected.mode = s.mode
      s.selected.agent = s.agent
      s.selected.map = s.map
    }
    video.srcObject = null
  }
  function close(s) {
    if (!s || s.closed) return
    if (s === session) detach(s)
    s.closed = true
    calls.delete(s)
    s.transition?.finish(false)
    clearTimeout(s.timer)
    clearTimeout(s.pictureTimer)
    clearInterval(s.clock)
    s.ws?.close()
    if (s.ordered?.readyState === 'open') {
      try { s.ordered.send('bye') } catch {}
    }
    s.pc?.close()
    for (const item of s.surfaces) item.track?.stop()
  }
  function endAll(reason) {
    ++switchId
    switching = false
    for (const s of calls) close(s)
    session = null
    video.srcObject = null
    api.post('disarm')
    render()
    if (reason) ui.set(reason === 'closed' ? 'ended' : 'error', { message: translate(...messages[reason]) })
    else ui.set('home')
  }
  function end(s, reason) {
    if (!s) return endAll(reason)
    if (s.closed) return
    const foreground = s === session
    close(s)
    if (!calls.size) return endAll(reason)
    const message = reason && (s.label || translate('Connection','连接')) + ' · ' + translate(...messages[reason])
    if (foreground) {
      ++switchId
      switching = false
      session = null
      const other = Array.from(calls).find(p => p.online)
      if (!other) return endAll(reason)
      // Never direct the user's next keystroke at another computer by default.
      select(other.lastTarget || other.surfaces[0], true, message)
    } else {
      render()
      if (message) ui.notice(message)
    }
  }
  async function park(s) {
    if (!s || !s.selected) return
    detach(s)
    s.lastTarget = s.selected
    s.selected = null
    await Surfaces.request(s, null)
  }
  function local(enabled) {
    if (!session || session.host) return
    session.localOnly = enabled
    session.controls?.local(enabled)
  }
  async function add(invite, task) {
    const prev = session
    if (switching || !prev?.multi || prev.host || calls.size >= 4) return
    session?.controls?.release()
    const turn = ++switchId
    switching = true
    render()
    try {
      await park(prev)
      if (turn !== switchId || prev.closed) return
      session = null
      switching = false
      await start(false, invite, task)
    } catch {
      if (turn === switchId) endAll('interrupted')
    }
  }
  async function select(item, paused = false, notice) {
    const next = item.owner
    if (switching || next.closed || !next.online || !item.stream) return
    session?.controls?.release()
    const turn = ++switchId
    switching = true
    const prev = session
    try {
      if (prev?.selected) {
        const parked = park(prev)
        ui.feed('waiting')
        render()
        await parked
      }
      if (turn !== switchId) return
      if (next.closed) throw Error('Target ended')
      session = next
      const s = session
      s.selected = item
      s.localOnly = paused
      s.mode = item.mode || 'detail'
      s.agent = item.agent || false
      s.map = item.map ?? s.cross
      s.selectedAt = performance.now()
      ui.set('viewing', { control:s.control, cross:s.map, platform:s.remote, local:api.platform, target:s.label,
        pending:true, mode:s.mode, agent:s.agent })
      render()
      await Surfaces.request(s, item)
      if (turn !== switchId || s.closed) return
      const active = () => session === s && s.selected === item && turn === switchId && !s.closed
      s.controls = viewerControls({
        ui, api, peer:s, current:active,
        transmit:(event, lossy) => transmit(s, event, lossy),
        onFrame: () => {
          clearTimeout(s.pictureTimer)
          if (!active()) return
          switching = false
          render()
          if (notice) ui.notice(notice)
        }
      })
      s.pictureTimer = setTimeout(() => { if (active()) end(s,'picture') }, 18000)
      // Bind only the selected MID, after the old host released input and
      // the new one confirmed its route. Never reuse an old video frame.
      video.srcObject = item.stream
      s.controls.setTrack(item.track)
      s.controls.start()
      if (s.localOnly) s.controls.local(true)
      api.post('agent', !!s.agent)
      video.play().catch(() => { if (active()) end(s, 'picture') })
    } catch {
      if (turn === switchId) endAll('interrupted')
    }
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
  async function start(host, data, task = '') {
    if (session) return
    const s = session = {
      host, task, surfaces:[], generation:0, gate: Luma.gate(), out: Promise.resolve(), inbox: Promise.resolve(),
      seq: 0, fence: 0, pendingIce: [], mode: 'detail'
    }
    calls.add(s)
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
            return sendSignal(s, { kind: 'hello', nonce: s.nonce, sourceStatus: true, multi:1 })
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
      s.multi = msg.multi === 1
      const options = await api.request('displays')
      s.requestId = options.id
      s.available = options.screens.filter(screen => s.multi || screen.primary)
      const defaultName = (api.platform === 'darwin' ? 'Mac' : 'Windows') + ' · ' + s.nonce.slice(0,4).toUpperCase()
      if (session === s) ui.set('approving', { code, canControl:options.canControl,
        screens:s.available, defaultName, single:!s.multi })
      return
    }
    if (!s.host && !s.pc && msg.kind === 'offer' && msg.nonce === s.nonce && msg.sdp.type === 'offer') {
      s.control = msg.control === true
      s.sourceStatus = msg.sourceStatus === true
      s.remote = msg.platform
      s.cross = s.remote !== api.platform
      s.multi = msg.multi === 1
      if (!s.multi && calls.size > 1) return end(s, 'version')
      const platform = s.remote === 'darwin' ? 'Mac' : s.remote === 'win32' ? 'Windows' : 'Desktop'
      const fallback = platform + ' · ' + s.nonce.slice(0,4).toUpperCase()
      s.label = Surfaces.label(msg.name) || fallback
      if (Array.from(calls).some(other => other !== s && other.label === s.label)) s.label += ' · ' + s.nonce.slice(-4).toUpperCase()
      s.surfaces = (s.multi ? Surfaces.parse(msg.screens) :
        [{slot:1, primary:true, width:0, height:0}]).map(item => ({...item, owner:s, task:s.task}))
      s.turn = msg.turn
      ui.set('connecting')
      try { peer(s) } catch { return end(s, s.turn ? 'relay' : 'negotiation') }
      await s.pc.setRemoteDescription(msg.sdp)
      await s.pc.setLocalDescription(await s.pc.createAnswer())
      publish(s, 'answer')
    } else if (s.host && s.offered && msg.kind === 'answer' && msg.sdp.type === 'answer' && !s.pc.remoteDescription) {
      await s.pc.setRemoteDescription(msg.sdp)
      if (!s.multi) await Surfaces.hostSelect(s, {slot:s.surfaces[0].slot,generation:1}, api)
    } else if (msg.kind === 'ice' && s.pc?.remoteDescription) {
      await s.pc.addIceCandidate(msg.candidate)
    } else throw Error('Unexpected signal')
  }
  function publish(s, kind) {
    s.offered = true
    sendSignal(s, { kind, sdp: s.pc.localDescription.toJSON(), nonce: s.nonce,
      platform: api.platform, control: s.control, sourceStatus: s.sourceStatus,
      multi:s.multi ? 1 : 0, name:s.host ? s.label : undefined,
      screens:s.host && s.multi ? s.surfaces.map(({slot,primary,width,height,transceiver}) =>
        ({ slot,primary,width,height,mid:transceiver.mid })) : undefined,
      turn: s.host ? s.turn : undefined })
    for (const candidate of s.pendingIce) sendSignal(s, { kind: 'ice', candidate })
    s.pendingIce = null
  }
  async function approve(control, selection, name) {
    const s = session
    if (!s?.host || !s.nonce || s.approved || s.expiresAt <= Date.now()) return
    s.approved = true
    s.control = control
    if (s.turn && !Luma.validTurn(s.turn)) return end(s, 'relay')
    let stage = 'capture'
    ui.set('connecting')
    try {
      s.label = Surfaces.label(name)
      const approval = await api.request('approve', { control, lang:ui.lang, selection, requestId:s.requestId })
      if (s !== session) return
      s.grant = approval.id
      s.privateIP = approval.address
      for (const screen of approval.screens) {
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: { width:{ideal:3840}, height:{ideal:2160}, frameRate:{ideal:60, max:60} }, audio:false
        })
        if (s !== session) { stream.getTracks().forEach(t => t.stop()); return }
        const [track] = stream.getVideoTracks()
        if (!track) throw Error('Capture unavailable')
        track.onended = () => end(s, 'picture')
        track.contentHint = 'detail'
        s.surfaces.push({...screen, stream, track, quality:{}})
      }
      stage = 'negotiation'
      peer(s)
      await Promise.all(s.surfaces.map(async (item,index) => {
        const transceiver = s.pc.addTransceiver(item.track, {
          direction:'sendonly', streams:[item.stream],
          sendEncodings: index ? [{ maxFramerate:2, maxBitrate:200000, scaleResolutionDownBy:Math.max(1,item.width/480) }] : [{}]
        })
        item.transceiver = transceiver
        item.sender = transceiver.sender
        await Quality.prefer(transceiver, item.track, s.mode)
      }))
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
    pc.ontrack = ({ track, receiver, transceiver }) => {
      if (s.closed || s.host || track.kind !== 'video') return
      const item = s.multi ? s.surfaces.find(t => t.mid === transceiver.mid) : s.surfaces[0]
      if (!item || item.track) return end(s, 'verify')
      if ('jitterBufferTarget' in receiver) receiver.jitterBufferTarget = 0
      Object.assign(item, {track, receiver, stream:new MediaStream([track])})
      track.onended = () => end(s, 'picture')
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
        if (s.surfaces.some(item => !item.track)) return end(s,'picture')
        select(s.surfaces[0], !!s.localOnly)
      }
      s.clock = setInterval(() => {
        if (performance.now() - s.last > 10000) return end(s, 'timeout')
        if (ordered.readyState !== 'open') return end(s, 'closed')
        if (s.host && s.sourceStatus) {
          const active = Surfaces.live(s.selected)
          if (!active && s.control) api.post('release', s.grant)
          ordered.send(active ? 'video-live' : 'video-paused')
        } else ordered.send('ping')
        if (s.host) {
          if (performance.now() - s.last > 3200) api.post('release', s.grant)
          api.post('heartbeat')
          Surfaces.tune(s).catch(() => end(s,'negotiation'))
        }
        else if (session === s && s.selected) stats(s).catch(() => {})
      }, 1500)
    }
    ordered.onclose = ordered.onerror = () => end(s, 'interrupted')
    ordered.onmessage = e => receive(s, e.data, false)
    moves.onmessage = e => receive(s, e.data, true)
  }
  function receive(s, data, lossy) {
    if (s.closed || !s.online) return
    if (data === 'online' && !lossy) { s.ws.close(); if (s.host) api.post('paired'); return }
    if (s.sourceStatus && !s.host && !lossy && (data === 'video-live' || data === 'video-paused')) {
      s.last = performance.now()
      s.controls?.sourceState(data === 'video-live')
      return
    }
    if (data === 'ping' && !lossy) { s.last = performance.now(); return }
    if (data === 'bye' && !lossy) return end(s, 'closed')
    if (typeof data !== 'string' || data.length > 32768) return end(s, 'verify')
    try {
      const event = JSON.parse(data)
      if (!s.host) {
        if (!lossy && s.multi && event.type === 'selected') return Surfaces.ack(s, event)
        if (!lossy && s.multi && ['focus-blocked','posted'].includes(event.type)) {
          if (event.generation !== s.generation || event.slot !== s.selected?.slot) return
          if (s.pendingText && s.pendingText.seq === event.receipt) s.pendingText.finish(event.type)
          if (event.type === 'posted') return
          if (session === s && event.generation === s.generation) ui.notice(translate(
            'Click an app on this display before typing.', '请先点击这块屏幕上的目标应用，再输入文字。'))
          return
        }
        throw Error('Unknown host event')
      }
      if (!lossy && s.multi && event.type === 'select') {
        Surfaces.hostSelect(s, event, api).catch(() => end(s, 'verify'))
        return
      }
      if (!lossy && event.type === 'mode' && ['detail', 'motion'].includes(event.value)) {
        if (s.mode !== event.value) {
          s.mode = event.value
          Surfaces.tune(s).catch(() => end(s,'negotiation'))
        }
        return
      }
      if (s.control && s.gate(event, lossy) && Surfaces.describesSelection(s,event)) {
        if (Surfaces.live(s.selected) || event.type === 'release') {
          api.post('input', { id:s.grant, event:{ ...event, slot:s.selected.slot, generation:s.generation } })
        } else api.post('release', s.grant)
      }
    } catch { end(s, 'verify') }
  }
  async function stats(s) {
    const item = s.selected
    const report = await s.pc.getStats()
    if (s !== session || s.selected !== item || s.closed) return
    let inbound, route
    for (const entry of report.values()) {
      if (entry.type === 'inbound-rtp' && entry.kind === 'video' && (!s.multi || item.mid === entry.mid)) inbound = entry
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
      channel.send(JSON.stringify({ ...input, generation:s.generation, slot:s.selected.slot, fence: s.fence, seq: ++s.seq }))
      return true
    } catch {
      end(s, 'interrupted')
      return false
    }
  }
  function sendText(text) {
    const s = session
    if (!s?.controls || s.pendingText) return false
    if (!s.controls.send({ type:'text', text })) return false
    if (!s.multi) return true
    return new Promise(resolve => {
      const timeout = setTimeout(() => finish('unconfirmed'), 5000)
      function finish(status) {
        clearTimeout(timeout)
        s.pendingText = null
        resolve(status)
      }
      s.pendingText = { seq:s.seq, finish }
    })
  }
  api.on('input-status', event => {
    const s = session
    if (!s?.host || !s.multi || !Surfaces.describesSelection(s,event) || s.ordered?.readyState !== 'open') return
    s.ordered.send(JSON.stringify(event))
  })
  api.on('toolbar', () => ui.releaseFocus())
  api.on('key', event => session?.controls?.key(event))
  api.on('end', () => endAll())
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
    approve, cancel: () => end(session), addLink: invite => deck.open(invite),
    copy: link => api.request('copy', link),
    fullscreen: () => api.request('fullscreen'),
    mode: value => {
      if (session?.ordered?.readyState === 'open') session.ordered.send(JSON.stringify({ type: 'mode', value }))
    },
    text: sendText,
    map: enabled => { session?.controls?.release(); if (session) session.map = enabled },
    shortcut: name => session?.controls?.shortcut(name),
    local,
    agent: enabled => {
      if (!session?.controls) return
      session.agent = enabled
      api.post('agent', enabled)
    }
  })
})()
