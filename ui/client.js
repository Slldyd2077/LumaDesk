(() => {
  'use strict'
  const ui = window.shell
  const { video } = ui
  const api = window.desk
  const translate = (en, zh) => ui.lang === 'zh' ? zh : en
  let session, switchId = 0, switching = false, pauseEpoch=0
  const calls = new Set()
  let devices
  const onDevices=()=>!!devices
  function callById(id){return [...calls].find(s=>s.trusted?.id===id && !s.closed)}
  function cancelPair(s) {
    if(s?.enrolling)devices?.cancelPair()
  }
  const timerButtons=['sessionWarning','fileTime'].map(id=>document.getElementById(id))
  function renderTime(s){
    const info=s?.time
    for(const el of timerButtons){
      el.hidden=!info
      if(!info)continue
      const remaining=Math.floor(info.seconds/60)+':'+String(info.seconds%60).padStart(2,'0')
      const can=s.control && typeof info.token==='string' && !info.hard
      el.disabled=!can
      const action=can?translate('Continue','继续会话'):translate('Ending','即将结束')
      const prompt=can?translate('Restart the 30-minute idle timer','重置 30 分钟空闲计时'):
        info.hard?translate('Four-hour session limit. Save your work.','即将达到四小时上限，请先保存工作。'):
          translate('Idle limit. Save your work.','即将达到空闲上限，请先保存工作。')
      LumaUI.update(el,remaining+' · '+action)
      LumaUI.describe(el,prompt+' · '+s.label+' · '+remaining)
    }
  }
  for(const el of timerButtons)el.onclick=event=>{
    const s=session
    if(!event.isTrusted||!s?.time?.token||!s.selected||!s.control||s.host||s.closed||
       s.recovering||!s.online||s.ordered.readyState!=='open'||switching)return
    s.ordered.send(JSON.stringify({type:'extend-idle',slot:s.selected.slot,generation:s.generation,token:s.time.token}))
    el.disabled=true
  }
  api.on('time-remaining',({id,value})=>{
    const s=session
    if(!s?.host || s.grant!==id || !s.online || !s.clockVersion || s.ordered.readyState!=='open')return
    s.ordered.send(JSON.stringify({type:'remaining',value}))
  })
  const recent = recentControls(ui, {request: entry => {
    if (!session) start(false,null,'',entry)
  }})
  const files = createFileDesk(ui,api,{local})
  const exchange=createExchange(ui,api,()=>session)
  const windows=windowNavigator({ui,current:()=>session,select})
  const operator=agentControl({ui,api,current:()=>session,select,switching:()=>switching,files,refresh,
    focus:(s,data,valid)=>s.focusBridge?.perform(data,valid)||{error:'denied'}})
  api.on('clipboard-off',id=>{
    const s=session
    if(s?.host && s.grant===id && s.exchange)exchange.disable(s)
  })
  const viewport=createViewport(ui,{active:item=>item===session?.selected && !session?.closed})
  const diagnostics = createDiagnostics(ui, api, {local,display:applyDisplay})
  function applyDisplay(s,item,view,loupe,limitsOnly=false){
    if(s!==session || s.selected!==item || s.closed || s.ordered?.readyState!=='open')return false
    if(s.measures && !limitsOnly)s.ordered.send(JSON.stringify({
      type:'profile',slot:item.slot,generation:s.generation,...DisplayProfile.policy(view)
    }))
    item.view=view;item.loupe=loupe
    item.profile={fps:view.fps,mbps:view.mbps}
    if(!limitsOnly){
      if(s.measures){
        const mode=DisplayProfile.mode(view)
        if(mode!==s.mode)s.ordered.send(JSON.stringify({type:'mode',value:mode}))
        s.mode=mode
        item.mode=mode
        ui.displayMode(mode,view.preset==='agent')
      }
      viewport.apply(item)
    }
    if(s.trusted)devices.preference(s.trusted.id,item.slot,s.mode,view)
    return true
  }
  const deck = createDeck(ui, {
    select: item => select(item), add: (invite, task) => add(invite, task),
    resume: () => { if (session?.localOnly) local(false) },
    endAll: () => endAll()
  })
  const messages = {
    version: ['Update both computers to use multiple connections.', '请先更新两端应用，再同时连接多台电脑。'],
    network: ['Cannot reach the other computer. Check the invitation, network and firewall.', '无法连接另一台电脑，请检查邀请、网络和防火墙。'],
    closed: ['The other computer ended the session.', '对方已结束本次会话。'],
    idleExpired:['No input or file progress for 30 minutes. Check transfer receipts before reconnecting.','30 分钟内没有输入或文件传输进展。会话已结束，重连前请先检查传输回执。'],
    sessionLimit:['The four-hour session limit was reached. Connect again when ready.','已达到四小时上限。如需继续，请重新连接。'],
    direct:['No direct route was found. Retry on the same network or configure a TURN relay.','没有找到可用的直连路径。请在同一网络重试，或配置 TURN 中继。'],
    unreachable:['No route was found with the configured relay. Check TURN access and credentials.','配置中继后仍未找到可用路径。请检查 TURN 连通性和凭据。'],
    interrupted: ['The network connection was lost. Use a new invitation to reconnect.', '网络连接中断。重新连接请使用新邀请。'],
    withdrawn: ['The invitation closed before approval. It may have been declined or canceled.', '邀请未获批准，可能已被拒绝或取消。'],
    picture: ['No video arrived. Check screen sharing on the other computer.', '没有收到远程画面，请检查对方的屏幕共享。'],
    relay: ['The TURN address or credentials are invalid. Check Network before trying again.', 'TURN 地址或凭据无效，请检查网络设置。'],
    negotiation: ['Video negotiation failed. Check the network and display settings on both computers.', '视频协商失败，请检查两端的网络和显示设置。'],
    timeout: ['Connection timed out. On restricted networks, configure a TURN relay.', '连接超时。受限网络请配置 TURN 中继。'],
    verify: ['Verification failed. Create a new invitation.', '验证失败，请重新创建邀请。'],
    expired: ['This invitation has expired. Create a new one.', '邀请已过期，请重新创建。'],
    capture: ['Could not capture the selected display. Check screen recording permission and display availability.', '无法采集所选屏幕，请检查屏幕录制权限和显示器连接。'],
    activation: ['The host could not start sharing. Check the selected displays, Accessibility and the emergency shortcut.', '被控端无法开始共享。请检查屏幕选择、辅助功能权限和紧急断开快捷键。'],
    congested: ['Input could not be delivered safely. The connection was stopped.', '键鼠事件积压，已停止连接。']
  }
  function render() {
    const list = Array.from(calls).flatMap(s => s.online && !s.host && !s.closed ? s.surfaces : [])
    deck.render(list, session?.host ? null : session?.selected, switching)
  }
  function detach(s) {
    if (!s || s.host) return
    s.pendingSelection?.(false)
    s.pendingText?.finish('unconfirmed')
    s.focusBridge?.reset()
    s.pendingOperation?.finish('unconfirmed')
    s.focusRecord=null
    s.stopWatching?.()
    s.stopWatching = null
    exchange.clear(s)
    files.detach(s)
    renderTime(null)
    diagnostics.end(s)
    s.controls?.dispose()
    s.controls = null
    clearTimeout(s.pictureTimer)
    api.post('keyboard', false)
    api.post('agent', false)
    if (s.selected) {
      s.selected.mode = s.mode
      s.selected.agent = s.agent
      s.selected.map = s.map
      s.selected.literal = s.literal
    }
    viewport.clear()
    video.srcObject = null
  }
  function close(s,why) {
    if (!s || s.closed) return
    s.recovery?.stop()
    if (s === session) detach(s)
    s.closed = true
    calls.delete(s)
    exchange.clear(s)
    cancelPair(s)
    files.dispose(s,['timeout','network','interrupted'].includes(why))
    if(s.trusted)devices.release(s.trusted.id,why)
    if(!s.host && api.device)api.post('remote-active',[...calls].some(call=>!call.host&&call.online))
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
  function endAll(reason, returning) {
    ++switchId
    switching = false
    for (const s of calls) close(s,reason)
    session = null
    video.srcObject = null
    api.post('disarm', returning ? {prior:returning.prior} : null)
    render()
    if (returning) return start(true,{server:returning.server, ...returning.turn},'',returning)
    if (reason) ui.set(reason === 'closed' ? 'ended' : 'error', { message: translate(...(messages[reason]||messages.verify)) })
    else ui.set('home')
  }
  function end(s, reason) {
    if (!s) return endAll(reason)
    if (s.closed) return
    const foreground = s === session
    let returning
    if (s.online && s.ticket && s.host && ['closed','interrupted','timeout'].includes(reason)) {
      returning = {secret:s.ticket,server:s.server,lan:s.embedded,buffered:s.buffered,prior:s.grant,turn:s.returnTurn,
        expiresAt:Date.now()+300000}
    }
    if (!s.host && s.online && (!reason || ['timeout','interrupted'].includes(reason))) recent.offer(s)
    close(s,reason)
    if(s.trusted && !calls.size){
      endAll()
      devices.finished(s.trusted,reason)
      return
    }
    if (!calls.size) return endAll(returning ? null : reason,returning)
    const message = reason && (s.label || translate('Connection','连接')) + ' · ' + (s.trusted ? devices.describe(reason) : translate(...(messages[reason]||messages.verify)))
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
  function local(enabled,navigation=false) {
    if(enabled && !navigation)pauseEpoch++
    if (!session || session.host || session.recovering) return
    if(!enabled && session.reselect && !session.selected && !switching && session.lastTarget){
      session.lastTarget.agent=false
      return select(session.lastTarget)
    }
    if(!enabled && (session.exclusive||session.toolsSuspended) && session.trusted?.origin==='agent')
      return operator.handoff('human')
    if(enabled)operator.suspend(session)
    // Opening the device picker is a temporary local navigation step.
    // Never let that step overwrite an earlier explicit owner pause.
    if(!enabled || !navigation)session.navigationPause=false
    else if(!session.localOnly)session.navigationPause=!session.exclusive&&!session.toolsSuspended
    if(enabled && session.exchange)exchange.suspend(session)
    session.localOnly = enabled
    session.controls?.local(enabled)
  }
  async function add(invite, task, trusted) {
    const prev = session
    if (switching || !prev?.multi || prev.host || calls.size >= 4) {
      if(trusted)devices.release(trusted.id,'busy')
      return
    }
    if(!trusted && Luma.parse(invite).pair) {
      ui.notice(translate('Finish your current sessions before pairing.','请先结束当前会话，再建立长期配对。'))
      return
    }
    session?.controls?.release()
    const turn = ++switchId, pauseAtStart=pauseEpoch
    switching = true
    render()
    try {
      await park(prev)
      if (turn !== switchId || prev.closed) return
      session = null
      switching = false
      const hold=pauseAtStart!==pauseEpoch || !!document.querySelector('dialog[open]') ||
        trusted?.origin==='agent' && (prev.localOnly||prev.toolsSuspended)
      await start(false,invite,task,null,trusted,!!hold)
    } catch {
      if (turn === switchId) endAll('interrupted')
    }
  }
  async function select(item,paused=false,notice,fromAgent=false,request=null) {
    const next = item.owner
    const pausedByOwner=()=>next.localOnly || next.toolsSuspended
    if(fromAgent && (pausedByOwner() || session?.localOnly || session?.toolsSuspended))return
    if (switching || next.closed || next.recovering || session?.recovering || !next.online || !item.stream) return
    session?.controls?.release()
    const turn = ++switchId, pauseAtStart=pauseEpoch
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
      // Releasing a screen and attaching its replacement are two distinct
      // sends. An approval for the first one cannot cover time spent waiting
      // for its ACK. Leave the route empty until an explicit local choice.
      const allowed=request?()=>prev===next && session===next && !next.closed && turn===switchId &&
        !next.recovering && !pausedByOwner() && pauseEpoch===pauseAtStart &&
        next.authorizedClient===request.client && !document.querySelector('dialog[open]') && request.live():null
      function holdRoute(){
        switching=false
        if(next.selected)detach(next)
        next.selected=null
        operator.suspend(next)
        if(next.authorizedClient)api.post('mcp-takeover',next.trusted.id)
        next.authorizedClient=null
        next.localOnly=true
        next.toolsSuspended=true
        next.reselect=true
        render()
        ui.feed('local')
        ui.notice(translate('Display change stopped. Resume the prior display or select another.','切屏已停止。可继续查看原屏或重新选屏。'))
      }
      if(request){
        const ok=allowed() && await request.claim('attach')
        if(turn!==switchId || next.closed)return
        if(!ok || !allowed())return holdRoute()
      }
      session = next
      next.reselect=false
      const s = session
      s.selected = item
      // F6 or a new invitation may arrive while the previous route drains.
      // A tool command is never an explicit local resume gesture.
      s.localOnly=!!(paused || pauseAtStart!==pauseEpoch || (fromAgent && (pausedByOwner() || prev?.localOnly || prev?.toolsSuspended)) ||
        (prev && prev!==next && next.trusted?.origin==='agent' && !next.navigationPause && pausedByOwner()))
      s.navigationPause=false
      s.mode = item.mode || 'detail'
      s.agent = item.agent || false
      s.map = item.map ?? s.cross
      s.literal = !!item.literal
      s.selectedAt = performance.now()
      s.metrics = { samples:new Map(), readyAt:s.selectedAt }
      s.hostStats = null
      diagnostics.start(s)
      ui.set('viewing', { control:s.control, cross:s.map, platform:s.remote, local:api.platform, target:s.label,
        pending:true, mode:s.mode, agent:s.agent, literal:s.literal })
      render()
      windows.show(s)
      files.select(s)
      renderTime(s)
      const sent=await Surfaces.request(s,item,allowed)
      if (turn !== switchId || s.closed) return
      if(request && sent===false)return holdRoute()
      if(request && !request.live()){
        operator.suspend(s)
        s.localOnly=true
      }
      const active = () => session === s && s.selected === item && turn === switchId && !s.closed
      s.controls = viewerControls({
        ui, api, peer:s, current:active,
        transmit:(event, lossy, at) => transmit(s, event, lossy,at),
        onFrame: () => {
          clearTimeout(s.pictureTimer)
          if (!active()) return
          if (!s.stopWatching) s.stopWatching = VideoStats.watch(video,s.metrics,active)
          switching = false
          viewport.layout()
          s.pendingSelection?.(!s.localOnly)
          if(s.exchange && !s.exchange.visible){
            s.exchange.visible=true
            exchange.show(s)
          }
          if(s.trusted){
            if(!s.registered){
              s.registered=true
              devices.online(s.trusted.id).catch(()=>end(s,'verify'))
            }
            devices.preference(s.trusted.id,item.slot,s.mode)
          }
          render()
          if (notice) ui.notice(notice)
        }
      })
      s.pictureTimer = setTimeout(() => { if (active()) end(s,'picture') }, 18000)
      // Bind only the selected MID, after the old host released input and
      // the new one confirmed its route. Never reuse an old video frame.
      video.srcObject = item.stream
      viewport.mount(item)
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
      if (s === session && !s.online) s.ws.send(data, message.kind==='device' ? (s.host?'offer':'answer') : message.kind)
    }).catch(() => { if(!s.committing || message.step!=='saved')end(s,'network') })
    return s.out
  }
  async function start(host, data, task = '', returning, trusted,hold=false) {
    if (session) return
    const s = session = {
      host, task, trusted,authorizedClient:trusted?.clientKey,localOnly:hold, returning:!!returning, surfaces:[], generation:0, gate: Luma.gate(), out: Promise.resolve(), inbox: Promise.resolve(),
      seq: 0, fence: 0, pendingIce: [], mode: 'detail'
    }
    calls.add(s)
    if (!host) api.post('viewing')
    ui.set(host ? 'preparing' : 'connecting')
    deadline(s, 12000, 'network')
    try {
      s.version = VideoStats.version(await api.request('version').catch(() => null))
      if (session !== s) return
      const parsed = trusted || returning || (host ? { secret: Luma.random(32), expiresAt: Date.now() + 300000 } : Luma.parse(data))
      s.pairOnly=!trusted && !returning && (host?data.pair:parsed.pair)===true
      const { secret, expiresAt } = parsed
      s.secret = secret
      s.expiresAt = expiresAt
      s.resumeKey = Recovery.key(secret)
      s.cipher = await Luma.channel(secret, host)
      const room = await Luma.room(secret)
      if(trusted)trusted.secret=null
      if (session !== s) return
      s.embedded = host && (returning ? returning.lan : !data.server)
      s.buffered = host && (returning || data).buffered === true
      s.server = host ? Luma.endpoint(s.embedded ?
        (returning ? await api.request('return-lan',{room,prior:returning.prior}) : await api.request('lan',room)) :
        data.server) : parsed.server
      if (returning && returning.server !== s.server) throw Error('Address changed')
      if (session !== s) return
      if (host && data.turn) s.turn = { urls: data.turn, username: data.username, credential: data.credential }
      const ws = s.ws = pairingSocket(s.server, room, host)
      ws.onclose = () => {
        // A live data channel can beat the signaling socket on the other end.
        if (!s.committing && !s.online && !s.pc?.remoteDescription) end(s, s.nonce && !s.approved ? 'withdrawn' : 'network')
      }
      ws.onerror = () => { if (!s.online && !s.committing) end(s,'network') }
      ws.onmessage = event => {
        s.inbox = s.inbox.then(async () => {
          if (s !== session || s.online) return
          if (!s.ready) {
            if (event.data !== 'ready') throw Error()
            s.ready = true
            deadline(s, expiresAt - Date.now(), 'expired')
            if(host && trusted)return devices.ready(trusted.id,s.server)
            if (host && returning) return ui.set('returning', {expiresAt})
            if (host) return ui.set('inviting', { invite: Luma.invite(s.server, secret, expiresAt,s.pairOnly), expiresAt,pair:s.pairOnly })
            s.nonce = Luma.random(16)
            const code = await Luma.verifyCode(secret, s.nonce)
            if (s !== session) return
            if(!trusted && !s.pairOnly)ui.set('waiting', { code })
            return sendSignal(s, { kind: 'hello', views:trusted?.views?.map(({slot,profile})=>({slot,profile:DisplayProfile.policy(profile)})), nonce: s.nonce, sourceStatus:true,inspectVersion:1,clockVersion:1,clipVersion:1, recover:1, measures:2, multi:1, diagnostics:1,returnRequest:1,folderScope:1,fileVersion:2,observe:1,
              ...(api.device?{devices:2,pair:s.pairOnly,trusted:trusted?.id}:{}) })
          }
          const msg = await s.cipher.unpack(event.data)
          if (s === session && !s.online) await signal(s, msg)
        }).catch(() => end(s, 'verify'))
      }
    } catch { end(s, 'network') }
  }
  async function signal(s, msg) {
    if(msg.kind==='device'){
      if(!devices || s.trusted || s.returning || !s.nonce || s.approved || s.pc || calls.size!==1)throw Error()
      if(!s.host && !s.enrolling && msg.step==='begin'){
        s.hasInspection=msg.inspectVersion===1
        return devices.begin(s)
      }
      if(!s.enrolling)throw Error()
      return devices.receive(s,msg)
    }
    if(s.enrolling)throw Error('Unexpected pairing operation')
    if (s.host && !s.nonce && msg.kind === 'hello') {
      s.hasInspection=msg.inspectVersion===1
      s.clockVersion=msg.clockVersion===1
      s.fileVersion=msg.fileVersion===2?2:1
      s.measures=msg.measures===2
      s.recover=msg.recover===1
      s.hasExchange=msg.clipVersion===1 && msg.multi===1 && !!api.device
      s.nonce = msg.nonce
      s.sourceStatus = msg.sourceStatus === true
      const code = await Luma.verifyCode(s.secret, s.nonce)
      s.multi = msg.multi === 1
      s.observe = msg.observe === 1
      s.supportsReturn = msg.returnRequest === 1 && s.multi
      s.diagnostics = s.multi && msg.diagnostics === 1
      if(s.trusted){
        if(msg.trusted!==s.trusted.id || !s.multi || msg.pair || msg.devices!==2)throw Error()
        s.supportsReturn=false
        if(s.measures)s.requestedViews=DisplayProfile.parseList(msg.views)
        return approve(s.trusted.scope.control,[],s.trusted.localName,false)
      }
      if(msg.trusted || s.pairOnly!==(msg.pair===true))throw Error()
      s.canPair=onDevices() && msg.devices===2 && !s.returning && s.multi
      if(s.pairOnly) {
        if(!s.canPair)return end(s,'version')
        await sendSignal(s,{kind:'device',step:'begin',inspectVersion:s.hasInspection?1:0})
        return devices.begin(s)
      }
      const options = await api.request('displays')
      s.requestId = options.id
      s.canShareFiles = options.canControl && msg.folderScope === 1 && s.multi
      s.available = options.screens.filter(screen => s.multi || screen.primary)
      const defaultName = (api.platform === 'darwin' ? 'Mac' : 'Windows') + ' · ' + s.nonce.slice(0,4).toUpperCase()
      if (session === s) ui.set('approving', { code, canControl:options.canControl,
        screens:s.available, defaultName, single:!s.multi,canPair:s.canPair, supportsReturn:s.supportsReturn, returning:s.returning })
      if (session === s) {files.prepare(s);exchange.hostConsent(s.hasExchange)}
      return
    }
    if (!s.host && !s.pc && msg.kind === 'offer' && msg.nonce === s.nonce && msg.sdp.type === 'offer') {
      if(s.pairOnly)throw Error('Pairing cannot start a session')
      if(s.trusted)devices.validate(s.trusted,msg)
      s.hasInspection=msg.inspectVersion===1
      s.clockVersion=msg.clockVersion===1
      s.fileVersion=msg.fileVersion===2?2:1
      s.measures=msg.measures===2
      s.recover=msg.recover===1
      s.hasExchange=msg.clipVersion===1 && msg.multi===1 && !!api.device
      s.control = msg.control === true
      s.sourceStatus = msg.sourceStatus === true
      s.remote = msg.platform
      s.cross = s.remote !== api.platform
      s.multi = msg.multi === 1
      if (s.multi && s.control && msg.folder && typeof msg.folder.name === 'string') {
        s.folder = { name:Surfaces.label(msg.folder.name,255),transfer:msg.folder.transfer === true }
      }
      s.observe = msg.observe === 1
      s.hostVersion = VideoStats.version(msg.build)
      s.clip=s.hasExchange?Exchange.grant(msg.clip):Exchange.grant()
      if(s.trusted){
        const approved=Exchange.grant(s.trusted.origin==='agent'?null:s.trusted.scope.clipboard)
        if(s.clip.mode!==approved.mode || s.clip.automatic!==approved.automatic)throw Error('Clipboard scope')
      }
      s.diagnostics = s.multi && msg.diagnostics === 1
      if (!s.multi && calls.size > 1) return end(s, 'version')
      const platform = s.remote === 'darwin' ? 'Mac' : s.remote === 'win32' ? 'Windows' : 'Desktop'
      const fallback = platform + ' · ' + s.nonce.slice(0,4).toUpperCase()
      s.label = s.trusted?.name || Surfaces.label(msg.name) || fallback
      if (Array.from(calls).some(other => other !== s && other.label === s.label)) s.label += ' · ' + s.nonce.slice(-4).toUpperCase()
      s.surfaces = (s.multi ? Surfaces.parse(msg.screens) :
        [{slot:1, primary:true, width:0, height:0}]).map(item => ({...item, owner:s, task:s.task}))
      const views=DisplayProfile.parseList(s.trusted?.views)
      for(const item of s.surfaces){
        item.view=views[item.slot]||DisplayProfile.parse()
        item.profile={mbps:item.view.mbps,fps:item.view.fps}
        item.agent=s.trusted?.origin==='agent'||item.view.preset==='agent'
        item.mode=item.agent?'detail':views[item.slot]?DisplayProfile.mode(item.view):s.trusted?.quality||'detail'
      }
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
    sendSignal(s, { kind, trusted:s.trusted?.id, sdp: s.pc.localDescription.toJSON(), nonce: s.nonce,
      platform: api.platform, control: s.control, sourceStatus: s.sourceStatus,
      inspectVersion:s.hasInspection?1:0,clockVersion:s.clockVersion?1:0,fileVersion:s.fileVersion,clipVersion:s.hasExchange?1:0,clip:s.host?s.clip:undefined,recover:s.recover?1:0,measures:s.measures?2:0,multi:s.multi ? 1 : 0, diagnostics:s.diagnostics ? 1 : 0, build:s.version, observe:s.observe?1:0, name:s.host ? s.label : undefined, folder:s.host ? s.folder : undefined,
      screens:s.host && s.multi ? s.surfaces.map(({slot,primary,width,height,transceiver,label,device,scale}) =>
        ({ slot,primary,width,height,label,device,scale,mid:transceiver.mid })) : undefined,
      turn: s.host ? s.turn : undefined })
    for (const candidate of s.pendingIce) sendSignal(s, { kind: 'ice', candidate })
    s.pendingIce = null
  }
  async function approve(control, selection, name, allowReturn) {
    const s = session
    if (!s?.host || !s.nonce || s.approved || s.expiresAt <= Date.now()) return
    const rights = s.trusted?{}:files.consume(s,control)
    if(s.hasExchange&&!s.trusted)rights.clipPolicy=exchange.settings('host')
    s.approved = true
    s.control = control
    if (s.turn && !Luma.validTurn(s.turn)) return end(s, 'relay')
    let stage = 'activation'
    ui.set('connecting')
    try {
      s.label = Surfaces.label(name)
      s.allowReturn = s.supportsReturn && allowReturn === true
      if (s.allowReturn && s.turn) s.returnTurn = {turn:s.turn.urls, username:s.turn.username,credential:s.turn.credential}
      const approval = s.trusted ? await devices.activate(s.trusted.id) : await api.request('approve', { control, lang:ui.lang, selection, requestId:s.requestId, allowReturn:s.allowReturn, ...rights })
      if (s !== session) return
      stage = 'capture'
      s.folder = approval.folder
      s.clip = s.hasExchange?Exchange.grant(approval.clip):Exchange.grant()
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
        s.surfaces.push({...screen, stream, track, quality:{profile:s.requestedViews?.[screen.slot]}})
      }
      stage = 'negotiation'
      peer(s)
      await Promise.all(s.surfaces.map(async (item,index) => {
        const transceiver = s.pc.addTransceiver(item.track, {
          direction:'sendonly', streams:[item.stream],
          sendEncodings: [Quality.initial(item.track,index>0,globalThis,item.quality.profile)]
        })
        item.fastPlayout = Quality.configurePlayout(transceiver, {
          available:approval.fastPlayout, lan:s.embedded, turn:s.turn, buffered:s.buffered || item.quality.profile?.buffer==='steady'
        })
        item.transceiver = transceiver
        item.sender = transceiver.sender
        await Quality.prefer(transceiver,item.track,s.mode,globalThis,item.quality.profile)
      }))
      if (s !== session) return
      await s.pc.setLocalDescription(await s.pc.createOffer())
      publish(s, 'offer')
    } catch (error) {
      if (s !== session || s.closed) return
      if(s.trusted && stage==='activation')return end(s,devices.failure(error))
      const state = await recordingStatus()
      if (s !== session || s.closed) return
      if (api.platform === 'darwin' && (['denied','restricted'].includes(state) ||
          (stage === 'capture' && state !== 'granted'))) {
        end(s)
        ui.permission(state)
      } else end(s, stage)
    }
  }
  function setupRecovery(s) {
    if(!s.recover||!s.multi)return
    const connected=()=>!s.closed && s.pc.connectionState==='connected' && s.ordered.readyState==='open'
    const spec=()=>({id:s.grant,host:s.host,slot:s.selected?.slot??null,persistent:s.trusted?.id})
    s.recovery=Recovery.create({
      key:s.resumeKey,role:s.host?'host':'viewer',binding:s.trusted?.id||s.nonce,
      generation:()=>s.generation,slot:()=>s.selected?.slot??null,connected,
      send:message=>s.ordered.send(JSON.stringify(message)),
      fail:()=>end(s,'interrupted'),
      freeze:async()=>{
        if(s.transition || s.routing || (session===s && switching))throw Error('Selection changed')
        s.recovering=true
        s.focusBridge?.reset()
        operator.suspend(s)
        s.pendingText?.finish('unconfirmed')
        s.pendingSelection?.(false)
        exchange.clear(s)
        s.files?.queue?.pauseAll()
        // Old SCTP file data is not replayed into a resumed input route.
        // File recovery requires a freshly authorized transfer.
        files.interrupt(s)
        if(s.host){
          api.post('release',s.grant)
          if(!await api.request('freeze-route',{id:s.grant,next:s.generation+1}))throw Error('Expired')
        }else if(session===s){
          s.controls?.local(true)
          s.controls?.sourceState(false)
          pauseEpoch++
          s.localOnly=true
          s.navigationPause=false
          ui.feed('waiting')
          ui.notice(translate('Connection interrupted. Input paused while verifying the session.','连接中断。输入已暂停，正在重新核对会话。'))
          viewport.hide()
        }
      },
      allow:()=>api.request('confirm-route',spec()),
      ready:async r=>{
        if(!connected() || s.generation!==r.generation || (s.selected?.slot??null)!==r.slot)throw Error('Target changed')
        if(s.host && !await api.request('resume-route',spec()))throw Error('Expired')
        if(s.closed)return
        s.last=performance.now()
        s.generation++
        s.seq=s.fence=0
        s.gate=Luma.gate()
        s.probes?.clear()
        s.recovering=false
        if(s.host){
          s.selected=null
          return
        }
        if(s===session && s.selected){
          const item=s.selected
          detach(s);s.selected=null;s.senderLive=true
          await select(item,true,translate('Connection restored. Check the picture and select Resume.','连接已恢复。核对画面后点击继续。'))
        }
      }
    })
  }
  function peer(s) {
    deadline(s, 25000, 'timeout')
    const options=Luma.iceOptions(s.server,s.turn,s.host?null:ui.network())
    s.relayConfigured=options.iceServers.some(entry=>entry.urls.startsWith('turn'))
    const pc = s.pc = new RTCPeerConnection(options)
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
      if(s.closed)return
      if(pc.connectionState==='disconnected' && s.online && s.recovery)return s.recovery.start()
      if(pc.connectionState==='connected' && s.recovery?.pending)return s.recovery.notify()
      if (['failed', 'closed', 'disconnected'].includes(pc.connectionState))
        end(s,Luma.connectionFailure(pc,s.online,s.relayConfigured))
    }
    pc.ontrack = ({ track, receiver, transceiver }) => {
      if (s.closed || s.host || track.kind !== 'video') return
      const item = s.multi ? s.surfaces.find(t => t.mid === transceiver.mid) : s.surfaces[0]
      if (!item || item.track) return end(s, 'verify')
      Quality.receivePlayout(receiver,item.view?.buffer)
      Object.assign(item, {track, receiver, stream:new MediaStream([track])})
      track.onended = () => end(s, 'picture')
    }
    // Negotiated channels avoid accepting unsolicited channel labels/options.
    const ordered = s.ordered = pc.createDataChannel('controls', { negotiated: true, id: 0 })
    const moves = s.moves = pc.createDataChannel('pointer', {
      negotiated: true, id: 1, ordered: false, maxRetransmits: 0
    })
    files.attach(s)
    exchange.attach(s)
    s.focusBridge=focusBridge(s,{api,current:()=>session,operator})
    ordered.onopen = () => {
      if (s !== session) return
      s.online = true
      setupRecovery(s)
      s.secret = null
      s.turn = null
      s.last = performance.now()
      clearTimeout(s.timer)
      // Do not depend on either WebSocket after both peers confirm readiness.
      ordered.send('online')
      if (s.host) {
        ui.set('sharing', { control: s.control })
        api.post('online')
        if(s.trusted)devices.online(s.trusted.id).catch(()=>end(s,'verify'))
        if (s.allowReturn) {
          s.ticket = Luma.random(32)
          s.ordered.send(JSON.stringify({type:'return-ticket',key:s.ticket}))
        }
      } else {
        if (s.surfaces.some(item => !item.track)) return end(s,'picture')
        if(api.device)api.post('remote-active',true)
        select(s.surfaces.find(i=>i.slot===s.trusted?.lastScreen) || s.surfaces.find(i=>i.primary) || s.surfaces[0], !!s.localOnly)
      }
      s.clock = setInterval(() => {
        if(s.recovering){if(s.host)api.post('heartbeat');return}
        if(s.recovery && performance.now()-s.last>5000){
          s.recovery.start()
          return
        }
        if (performance.now() - s.last > 10000) return end(s, 'timeout')
        if (ordered.readyState !== 'open') return end(s, 'closed')
        if (s.host && s.sourceStatus) {
          const active = Surfaces.live(s.selected)
          if (!active && s.control) api.post('release', s.grant)
          ordered.send(active ? 'video-live' : 'video-paused')
        } else ordered.send('ping')
        if (s.host) {
          if (performance.now() - s.last > 3200) api.post('release', s.grant)
          api.post('heartbeat', {inspect:s.observe && s.multi && !!s.selected})
          Surfaces.tune(s).then(() => sourceStats(s)).catch(() => end(s,'negotiation'))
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
    if (s.recovering && data!=='bye' && (lossy || typeof data!=='string' || data[0]!=='{'))return
    if (s.sourceStatus && !s.host && !lossy && (data === 'video-live' || data === 'video-paused')) {
      s.last = performance.now()
      s.senderLive = data === 'video-live'
      s.controls?.sourceState(s.senderLive && !(s.metrics?.stalled >= 2))
      return
    }
    if (data === 'ping' && !lossy) { s.last = performance.now(); return }
    if (data === 'bye' && !lossy) return end(s, 'closed')
    if (typeof data !== 'string' || data.length > 32768) return end(s, 'verify')
    try {
      const event = JSON.parse(data)
      if(!lossy && event.type==='recover' && s.recovery)return s.recovery.receive(event)
      if(s.recovering)return
      if(!lossy && s.focusBridge && ['focus-query','focus-received','focus-result'].includes(event.type)){
        s.focusBridge.receive(event).catch(()=>end(s,'verify'))
        return
      }
      if (!s.host) {
        if (!lossy && s.multi && event.type === 'return-ticket' && !s.trusted && !s.ticket &&
            typeof event.key === 'string' && /^[a-zA-Z0-9_-]{43}$/.test(event.key)) {
          s.ticket = event.key
          return
        }
        if(!lossy && event.type==='remaining' && s.clockVersion){
          const v=event.value
          if(v!==null && (!Number.isSafeInteger(v?.seconds) || v.seconds<0 || v.seconds>120 ||
            typeof v.hard!=='boolean'||v.token!=null && (typeof v.token!=='string'||!/^[0-9a-f-]{36}$/.test(v.token))))return
          if(v?.seconds===0)return end(s,v.hard?'sessionLimit':'idleExpired')
          s.time=v
          if(session===s)renderTime(s)
          return
        }
        if (!lossy && s.diagnostics && event.type === 'stats') {
          if (event.generation === s.generation && event.slot === s.selected?.slot) {
            s.hostStats = VideoStats.clean(event.values)
            s.hostStatsAt = performance.now()
          }
          return
        }
        if (!lossy && s.observe && event.type === 'window-state') {
          if (s.generation === event.generation && s.selected?.slot === event.slot) {
            if (event.state === 'elsewhere' && s.focusState !== 'elsewhere' && s === session) {
              ui.notice(translate('The active window is on another display. Check the approved previews.',
                '当前窗口在另一块屏幕上，请查看下方已授权的屏幕。'))
            }
            s.focusState = event.state
          }
          return
        }
        if (!lossy && s.multi && event.type === 'selected') return Surfaces.ack(s, event)
        if(!lossy && s.measures && event.type==='received'){
          if(Surfaces.describesSelection(s,event) && s.metrics) Feedback.ack(s.metrics,event,performance.now())
          return
        }
        if (!lossy && s.multi && ['focus-blocked','posted'].includes(event.type)) {
          if (event.generation !== s.generation || event.slot !== s.selected?.slot) return
          if(s.metrics)Feedback.ack(s.metrics,event,performance.now())
          const when = s.metrics?.samples.get(event.receipt)
          if (when !== undefined) {
            s.metrics.samples.delete(event.receipt)
            s.metrics.ack = { time:performance.now(), inputAckMs:performance.now()-when,
              inputQueueMs:Number.isFinite(event.hostMs) ? event.hostMs : undefined }
          }
          if (s.pendingText && s.pendingText.seq === event.receipt) s.pendingText.finish(event.type)
          if (event.type === 'posted') return
          if (session === s && event.generation === s.generation) ui.notice(translate(
            'Click an app on this display before typing.', '请先点击这块屏幕上的目标应用，再输入文字。'))
          return
        }
        throw Error('Unknown host event')
      }
      if(!lossy && event.type==='extend-idle' && s.clockVersion && s.control){
        if(Surfaces.describesSelection(s,event))api.request('extend-idle',{id:s.grant,token:event.token,
          slot:s.selected.slot,generation:s.generation}).catch(()=>{})
        return
      }
      if (!lossy && s.observe && event.type === 'refresh' && Surfaces.describesSelection(s,event)) {
        requestKeyFrame(s)
        return
      }
      if (!lossy && s.multi && event.type === 'select') {
        exchange.clear(s)
        s.focusBridge?.reset()
        Surfaces.hostSelect(s, event, api).catch(() => end(s, 'verify'))
        return
      }
      if (!lossy && s.diagnostics && event.type === 'profile') {
        if (!Surfaces.describesSelection(s,event)) return
        const {mbps,fps} = event
        if ((mbps !== null && (!Number.isInteger(mbps) || mbps<1 || mbps>50)) ||
            (fps !== null && (!Number.isInteger(fps) || fps<10 || fps>60))) return
        const previous=s.selected.quality.profile
        try{
          s.selected.quality.profile=s.measures?DisplayProfile.parse({...previous,...event,mbps,fps}):{mbps,fps}
        }catch{return}
        s.selected.quality.key = ''
        s.selected.captureMode = null
        Surfaces.tune(s).catch(() => end(s,'negotiation'))
        return
      }
      if (!lossy && event.type === 'mode' && ['detail', 'motion'].includes(event.value)) {
        if(s.measures && event.profile){
          if(!Surfaces.describesSelection(s,event))return
          try{s.selected.quality.profile=DisplayProfile.parse(event.profile)}catch{return}
        }
        if (s.mode !== event.value || event.profile) {
          s.mode = event.value
          Surfaces.tune(s).catch(() => end(s,'negotiation'))
        }
        return
      }
      if (s.control && Surfaces.describesSelection(s,event) && s.gate(event,lossy)) {
        if (Surfaces.live(s.selected) || event.type === 'release') {
          if ((event.probe === true || event.type === 'text') && s.diagnostics) {
            s.probes ||= new Map()
            if (s.probes.size >= 24) s.probes.delete(s.probes.keys().next().value)
            s.probes.set(event.seq,performance.now())
            if(s.measures && s.ordered.bufferedAmount<4096)s.ordered.send(JSON.stringify({
              type:'received',generation:s.generation,slot:s.selected.slot,receipt:event.seq
            }))
          }
          Surfaces.activity(s,event)
          api.post('input', { id:s.grant, event:{ ...event, slot:s.selected.slot, generation:s.generation } })
        } else api.post('release', s.grant)
      }
    } catch { end(s, 'verify') }
  }
  async function sourceStats(s) {
    const item = s.selected
    if (!item || !s.diagnostics || s.closed || s.routing || s.ordered.bufferedAmount > 4096) return
    const epoch = s.generation
    try {
      const report = await s.pc.getStats()
      if (s.closed || s.generation !== epoch || s.selected !== item || s.ordered.readyState !== 'open') return
      const values = VideoStats.tx(report,item,item.measurement ||= {})
      values.fastPlayout = Quality.negotiatedPlayout(item)
      s.ordered.send(JSON.stringify({type:'stats',slot:item.slot,generation:epoch,values}))
    } catch { /* A stats failure must not interrupt the desktop. */ }
  }
  async function stats(s) {
    const item = s.selected, record = s.metrics
    const report = await s.pc.getStats()
    if (s !== session || s.selected !== item || s.closed || s.metrics !== record) return
    const now = performance.now()
    const receiver = VideoStats.rx(report,item.mid,record)
    const host = s.hostStats && now-s.hostStatsAt < 4500 ? s.hostStats : {}
    const playback = VideoStats.presentation(video,record)
    const timings = record.ack && now-record.ack.time < 3500 ? record.ack : {}
    const values = { ...host,...receiver,...playback,...timings,...Feedback.read(record,now),ageMs:now-record.readyAt,
      control:s.control,inputQueueBytes:s.ordered.bufferedAmount }
    const health=Feedback.inspect(record.health||={}, {...values,hasFirst:!!record.display,sourceLive:s.senderLive,
      interrupted:s.pc.connectionState==='disconnected',switching,paused:video.paused,active:values.inputAgeMs<4000},now)
    values.frameState=health.frameState
    values.freezeCurrentMs=health.freezeCurrentMs
    if(health.refresh && s.observe && now-(record.refreshed||0)>1200){
      record.refreshed=now
      refresh(false)
    }
    const parts = []
    if (values.route) parts.push(values.route)
    if (Number.isFinite(values.networkRttMs)) parts.push(Math.round(values.networkRttMs) + ' ms RTT')
    if (values.receivedWidth) parts.push(values.receivedWidth + '×' + values.receivedHeight)
    const fps = values.presentedFps ?? values.decodedFps
    if (Number.isFinite(fps)) parts.push(Math.round(fps)+' fps')
    if (values.codec) parts.push(values.codec)
    ui.stats(parts.join(' · '))
    diagnostics.sample(s,values)
    // Only contradictory progress or a definite media failure suspends
    // input. Static content by itself never trips the guard.
    if(health.blocked && !['first','switching'].includes(health.frameState)){
      record.stalled=2
      s.controls?.sourceState(false)
    }else if(health.frameState==='live' || ((record.stalled||0)>0 &&
      receiver.decodedTotal>record.decoded && s.senderLive!==false && !video.paused)){
      record.stalled=0
      s.controls?.sourceState(s.senderLive!==false)
    }
    record.decoded=receiver.decodedTotal
  }
  function transmit(s, input, lossy = false, created) {
    if (s !== session || !s.online || s.host || !s.control || s.recovering) return false
    const channel = lossy ? s.moves : s.ordered
    if (lossy && (channel.readyState !== 'open' || channel.bufferedAmount > 1024)) return false
    if (channel.readyState !== 'open' || channel.bufferedAmount > 32768) {
      end(s, 'congested')
      return false
    }
    if (!lossy) s.fence++
    let mark
    if (s.metrics && (input.type === 'text' || input.type === 'wheel' || input.down === true)) {
      const now = performance.now()
      const stamp = s.metrics
      if (stamp.display && stamp.display.action === undefined) stamp.display.action = now
      if (s.diagnostics && (input.type === 'text' || !stamp.lastProbe || now-stamp.lastProbe >= 250)) {
        input = { ...input, probe:true }
        stamp.lastProbe = now
        if (stamp.samples.size >= 24) stamp.samples.delete(stamp.samples.keys().next().value)
        stamp.samples.set(s.seq+1,now)
        mark=Feedback.event(stamp,s.seq+1,now,created)
      }
    }
    try {
      channel.send(JSON.stringify({ ...input, generation:s.generation, slot:s.selected.slot, fence: s.fence, seq: ++s.seq }))
      if(mark)Feedback.sent(mark,performance.now())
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
    const at = s.probes?.get(event.receipt)
    if (at !== undefined) {
      s.probes.delete(event.receipt)
      s.ordered.send(JSON.stringify({...event,hostMs:performance.now()-at}))
    } else s.ordered.send(JSON.stringify(event))
  })
  api.on('toolbar',()=>{
    if(session?.authorizedClient){
      api.post('mcp-takeover',session.trusted.id)
      session.authorizedClient=null
    }
    if(document.body.dataset.state==='viewing')ui.releaseFocus()
    else local(true)
  })
  api.on('key', event => session?.controls?.key(event))
  api.on('end', () => { recent.clear(); endAll() })
  api.on('link', invite => {
    if (session && !session.host) {
      pauseEpoch++
      operator.suspend(session)
      session.localOnly = true
      session.navigationPause=false
      session.controls?.local(true)
      ui.pendingLink(invite)
    } else if(!session && devices)devices.prefill(invite)
    else ui.prefill(invite)
  })
  async function requestKeyFrame(s) {
    const item = s.selected
    if (!item || !Surfaces.live(item) || performance.now()-(item.lastRefresh ?? -Infinity)<1000) return
    item.lastRefresh = performance.now()
    try {
      const settings = item.sender.getParameters()
      await item.sender.setParameters(settings,{encodingOptions:settings.encodings.map(()=>({keyFrame:true}))})
    } catch { /* Older WebRTC implementations may not support key-frame hints. */ }
  }
  function refresh(announce=true) {
    const s = session
    if (!s?.controls || !s.selected || s.closed || s.ordered?.readyState !== 'open') return
    if (!s.observe) {
      ui.notice(translate('Update the host to request a fresh frame.', '请更新被控端后再请求刷新画面。'))
      return
    }
    s.ordered.send(JSON.stringify({type:'refresh',slot:s.selected.slot,generation:s.generation}))
    if(announce!==false)ui.notice(translate('Refresh requested. Check the selected display.', '已请求刷新，请同时核对所选显示器。'))
  }
  window.addEventListener('focus',refresh)
  async function recordingStatus() {
    if (api.platform !== 'darwin') return 'granted'
    return api.request('screen-status').catch(() => 'unknown')
  }
  if(api.device)devices=createDeviceUI(ui,api,{
    exchange,
    current:()=>session, call:callById, select, end,tool:operator.execute,
    host:()=>start(true,{...ui.network(),pair:true}),
    join:link=>start(false,link),
    send:sendSignal,
    connected:()=>calls.size,
    launch:ticket=>{
      if(ticket.origin==='agent'&&!ticket.host&&(session?.localOnly||session?.recovering||session?.toolsSuspended))
        return devices.release(ticket.id,'paused')
      if(!ticket.host && session)return add(null,'',ticket)
      if(session || switching || calls.size>=4 || (ticket.host && calls.size))return devices.release(ticket.id,'busy')
      const conf=ui.network()
      return start(ticket.host,ticket.host?{...conf,server:ticket.lan?'':ticket.server}:null,'',null,ticket)
    }
  })
  ui.bind({
    deviceScene:(scene,info)=>{
      devices?.scene(scene,info)
      if(scene!=='approving')document.getElementById('clipConsent').hidden=true
      exchange.translate()
    },
    ownerState:operator.draw,
    picture:()=>diagnostics.openPicture(),
    host: async data => {
      const status = await recordingStatus()
      if (session) return
      if (['denied','restricted'].includes(status)) return ui.permission(status)
      return start(true, data)
    },
    identify: () => session?.host && api.request('identify',session.requestId),
    refresh,
    recheck: async () => ui.permission(await recordingStatus()),
    settings: () => api.request('screen-settings').catch(() => ui.permission('unknown')),
    restart: () => api.request('restart').catch(() => ui.permission('unknown')),
    join: value => start(false, value),
    approve, cancel: () => end(session), addLink: invite => deck.open(invite),
    copy: link => api.request('copy', link),
    fullscreen: () => api.request('fullscreen'),
    mode: value => {
      if (session?.ordered?.readyState !== 'open') return
      session.mode = value
      if(session.selected){
        session.selected.view=DisplayProfile.parse({...session.selected.view,preset:value==='motion'?'motion':'auto',resolution:'adaptive'})
        if(session.trusted)devices.preference(session.trusted.id,session.selected.slot,value,session.selected.view)
      }
      const profile=session.measures && session.selected?DisplayProfile.policy(session.selected.view):undefined
      session.ordered.send(JSON.stringify({type:'mode',value,profile,slot:session.selected?.slot,generation:session.generation}))
    },
    text: sendText,
    literal: enabled => { session?.controls?.release(); if (session) session.literal = enabled },
    map: enabled => { session?.controls?.release(); if (session) session.map = enabled },
    shortcut: name => session?.controls?.shortcut(name),
    local,
    agent: enabled => {
      if (!session?.controls) return
      session.agent = enabled
      api.post('agent', enabled)
      operator.draw()
    }
  })
})()
