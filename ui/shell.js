(() => {
  'use strict'
  const $ = id => document.getElementById(id)
  const copy = {
    language: ['中文', 'English'],
    network: ['Network', '网络设置'],
    networkTip: [
      'Leave the server blank for the local network. For internet access, use a trusted WSS server. Settings apply to invitations you create in this window.',
      '服务器留空时使用局域网。跨网络连接请填写可信的 WSS 服务器。设置适用于在此窗口创建的邀请。'
    ],
    server: ['Signaling server (optional)', '信令服务器（可选）'],
    badServer: ['Enter a WSS address or a local WS IP address without a path or query.', '请填写 WSS 地址或局域网 WS IP 地址，不含路径和参数。'],
    turnSetup: ['TURN relay (optional)', 'TURN 中继（可选）'],
    turnTip: ['Use temporary credentials. They are shared with the device you approve.', '请使用临时凭据。允许连接后，对方设备将收到这些凭据。'],
    badTurn: ['Use a turn: or turns: address.', '请使用 turn: 或 turns: 地址。'],
    turn: ['TURN URL', 'TURN 地址'],
    username: ['Username', '用户名'],
    credential: ['Temporary password', '临时密码'],
    apply: ['Apply', '应用'],
    connect: ['Connect to a computer', '连接另一台电脑'],
    invite: ['One-time invitation', '一次性邀请'],
    placeholder: ['Paste invitation link', '粘贴邀请链接'],
    inviteTip: [
      'Ask the other person to create an invitation in LumaDesk. They decide what you can do.',
      '请对方在 LumaDesk 创建邀请。连接后能否操作，由对方决定。'
    ],
    invalid: ['This invitation is invalid or expired. Ask for a new link.', '邀请无效或已过期，请对方重新创建。'],
    via: ['Connect via ', '将通过以下服务器连接 '],
    join: ['Connect', '连接'],
    share: ['Share this computer', '共享这台电脑'],
    shareTip: [
      'You approve each connection before anyone sees your screen.',
      '每次连接都需要你允许，对方才能看到屏幕。'
    ],
    host: ['Create invitation', '创建邀请'],
    scope: ['Local network. To share over the internet, set up a server in Network.', '当前通过局域网共享。跨网络共享请先在「网络设置」中配置服务器。'],
    custom: ['Hosting via ', '共享使用的服务器 '],
    preparing: ['Creating invitation…', '正在创建邀请…'],
    preparingTip: ['Your screen is still private.', '你的屏幕尚未共享。'],
    inviting: ['Invitation ready', '邀请已就绪'],
    invitingTip: [
      'Send this link privately to someone you trust. Keep this window open to approve their request.',
      '请私下将链接发给可信的人。保持此窗口打开，以便确认连接请求。'
    ],
    copy: ['Copy link', '复制链接'],
    copied: ['Invitation copied', '已复制邀请链接'],
    copyFailed: ['Copy failed. Select and copy the link manually.', '复制失败，请选中邀请链接手动复制。'],
    expires: ['Expires in ', '有效时间还剩 '],
    expired: ['Invitation expired. Go back and create a new one.', '邀请已过期，请返回重新创建。'],
    approving: ['Share your main screen?', '允许对方查看主屏幕？'],
    approvingTip: [
      'Confirm the code with the person you invited. If it differs, decline. A person or an AI agent may operate the computer.',
      '请与受邀人核对下方数字，不一致请拒绝。对方可能由真人或 AI 智能体操作。'
    ],
    waiting: ['Waiting for approval', '等待对方允许'],
    waitingTip: ['Read this code to the other person. If it differs from theirs, cancel.', '请与对方核对下方数字，不一致请取消。'],
    verify: ['Verification code', '核对码'],
    permission: [
      'View only. To allow control on a Mac, enable LumaDesk in System Settings → Privacy & Security → Accessibility, then create a new invitation.',
      '当前仅可查看。要允许键鼠控制，请在 Mac 的「系统设置 → 隐私与安全性 → 辅助功能」中允许 LumaDesk，再重新创建邀请。'
    ],
    viewOnly: ['Allow viewing only', '仅允许查看'],
    approve: ['Allow control once', '允许本次键鼠控制'],
    decline: ['Decline', '拒绝'],
    cancel: ['Cancel', '取消'],
    connecting: ['Connecting…', '正在连接…'],
    connectingTip: ['Establishing the video connection.', '正在建立视频连接。'],
    sharing: ['Sharing your main screen', '正在共享主屏幕'],
    sharingControl: ['Remote control is active', '对方正在控制这台电脑'],
    sharingTip: ['The other person can see your main screen but cannot control this computer.', '对方能看到你的主屏幕，无法操作键鼠。'],
    sharingControlTip: ['The other person can see your main screen and use your keyboard and mouse.', '对方能看到你的主屏幕，也能操作键盘和鼠标。'],
    emergency: ['Stop immediately with ', '立即停止共享 '],
    viewing: ['Remote desktop', '远程桌面'],
    toolbar: ['Focus the toolbar with ', '切回本机工具栏 '],
    macKeys: [' (fn + F6 on Mac)', '（Mac 可用 fn + F6）'],
    control: ['In control', '可控制'],
    readOnly: ['View only', '仅查看'],
    stop: ['Disconnect', '断开连接'],
    stopSharing: ['Stop sharing', '停止共享'],
    mode: ['Switch video quality', '切换画质'],
    detail: ['Detail', '清晰'],
    motion: ['Motion', '流畅'],
    map: ['Swap Command and Ctrl', '交换 Command 与 Ctrl 键'],
    shortcuts: ['Shortcuts', '快捷键'],
    remoteCopy: ['Copy on remote', '在远端复制'],
    remotePaste: ['Paste on remote', '在远端粘贴'],
    undo: ['Undo', '撤销'],
    switch: ['Switch apps', '切换应用'],
    release: ['Release all keys', '松开所有按键'],
    type: ['Send text', '发送文字'],
    text: ['Type into the active field on the remote computer', '输入到远程电脑当前选中的文本框'],
    send: ['Send', '发送'],
    fullscreen: ['Toggle full screen', '切换全屏'],
    error: ['Connection failed', '连接失败'],
    back: ['Go back', '返回'],
    busy: ['Finish the current session before joining another.', '请先结束当前会话，再连接另一台电脑。']
  }

  const video = $('video')
  const network = { server: '', turn: '', username: '', credential: '' }
  let lang = navigator.language.startsWith('zh') ? 'zh' : 'en'
  try {
    const saved = localStorage.getItem('language')
    if (saved === 'zh' || saved === 'en') lang = saved
  } catch { /* Language changes still work without local storage. */ }
  const t = key => copy[key][lang === 'zh' ? 1 : 0]
  let actions, noticeTimer, expiryTimer
  let state = 'home'
  let info = {}
  let mode = 'detail'
  let returnTo = 'invite'

  function label(id, text) {
    $(id).setAttribute('aria-label', text)
    $(id).title = text
  }

  function notice(text) {
    clearTimeout(noticeTimer)
    $('notice').textContent = text
    if (text) noticeTimer = setTimeout(() => { $('notice').textContent = '' }, 4500)
  }

  function updateScope() {
    $('network').toggleAttribute('data-custom', Boolean(network.server || network.turn))
    $('scope').textContent = network.server ? t('custom') + network.server : t('scope')
  }

  function parseInvite() {
    const value = $('invite').value.trim()
    let parsed
    if (value) {
      try { parsed = window.Luma.parse(value) } catch { /* Typing or pasting an invalid link. */ }
    }
    const invalid = Boolean(value && !parsed)
    $('invite').setAttribute('aria-invalid', String(invalid))
    $('inviteTip').textContent = parsed ? t('via') + parsed.server : t(invalid ? 'invalid' : 'inviteTip')
    $('join').disabled = !parsed
    return parsed ? value : ''
  }

  function prefill(invite) {
    if (state !== 'home') return notice(t('busy'))
    $('invite').value = invite
    parseInvite()
    // A link from another application must never initiate a connection by itself.
    if (!$('settings').open) $('invite').focus()
  }

  function updateMode() {
    $('mode').querySelector('span').textContent = t(mode)
    label('mode', t('mode') + ' · ' + t(mode))
  }

  function releaseFocus() {
    if (state === 'viewing' && document.activeElement === video) $('mode').focus()
  }

  function translate() {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
    document.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.dataset.t) })
    $('language').lang = lang === 'zh' ? 'en' : 'zh-CN'
    $('invite').placeholder = t('placeholder')
    for (const id of ['network', 'map', 'shortcuts', 'type', 'fullscreen', 'stop']) label(id, t(id))
    // Avoid a native tooltip covering remote pixels when a pointer rests on the video.
    video.setAttribute('aria-label', t('viewing'))
    const hint = t('toolbar') + 'F6' + (navigator.platform.startsWith('Mac') ? t('macKeys') : '')
    $('escapeHint').textContent = $('access').title = hint
    $('viewer').querySelector('.bar').setAttribute('aria-label', hint)
    updateScope()
    parseInvite()
    updateMode()
    if (state !== 'home') describe()
  }

  function tick() {
    const seconds = Math.max(0, Math.ceil((info.expiresAt - Date.now()) / 1000))
    const time = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':')
    $('expiry').textContent = seconds ? t('expires') + time : t('expired')
    $('copy').disabled = !seconds
    if (!seconds) clearInterval(expiryTimer)
  }

  function describe() {
    const heading = state === 'sharing' && info.control ? 'sharingControl' : state
    const exits = { approving: 'decline', sharing: 'stopSharing', error: 'back' }
    document.title = t(heading) + ' · LumaDesk'
    if (state === 'viewing') {
      $('accessText').textContent = t(info.control ? 'control' : 'readOnly')
      return
    }
    $('heading').textContent = t(heading)
    $('guide').textContent = state === 'error' ? info.message : t(heading + 'Tip')
    $('cancel').textContent = t(exits[state] || 'cancel')
    if (state === 'inviting') tick()
    if (state === 'sharing') {
      const mac = navigator.platform.startsWith('Mac')
      $('hotkey').textContent = t('emergency') + (mac ? '⌘ + ⌥ + Shift + D' : 'Ctrl + Alt + Shift + D')
    }
  }

  function set(next, data = {}) {
    clearInterval(expiryTimer)
    notice('')
    if ($('keys').matches(':popover-open')) $('keys').hidePopover()
    if ($('typing').open) $('typing').close()
    if ($('settings').open) $('settings').close()
    const wasHome = state === 'home'
    state = document.body.dataset.state = next
    info = data
    const viewing = next === 'viewing'
    const approving = next === 'approving'
    $('top').hidden = $('desk').hidden = viewing
    $('network').hidden = $('home').hidden = next !== 'home'
    $('session').hidden = viewing || next === 'home'
    $('viewer').hidden = !viewing
    $('stats').textContent = ''
    if (viewing) $('stats').after($('notice'))
    else document.body.append($('notice'))
    $('ticket').hidden = next !== 'inviting'
    $('ticketValue').value = data.invite || ''
    $('verify').hidden = !approving && next !== 'waiting'
    $('code').textContent = data.code || ''
    $('permission').hidden = !approving || data.canControl
    $('approve').hidden = !approving || !data.canControl
    $('viewOnly').hidden = !approving
    $('hotkey').hidden = next !== 'sharing'
    $('cancel').classList.toggle('danger', next === 'sharing')
    $('indicator').setAttribute('d', next === 'error' ? 'M12 7v4m0 2v.1' : 'M9 10h6m-3-3v6')
    if (next === 'home') {
      document.title = 'LumaDesk'
      parseInvite()
      if (!wasHome) $(returnTo).focus()
      return
    }
    describe()
    if (next === 'inviting') expiryTimer = setInterval(tick, 1000)
    if (viewing) {
      $('invite').value = ''
      mode = 'detail'
      updateMode()
      for (const id of ['map', 'shortcuts', 'type']) $(id).hidden = !data.control
      $('map').setAttribute('aria-pressed', String(Boolean(data.cross)))
      video.focus()
      if (data.control) notice($('escapeHint').textContent)
    } else {
      $('heading').focus()
    }
  }

  $('invite').addEventListener('input', parseInvite)
  $('connect').onsubmit = event => {
    event.preventDefault()
    const value = parseInvite()
    if (!value) return
    returnTo = 'invite'
    actions.join(value)
  }
  $('host').onclick = () => {
    returnTo = 'host'
    actions.host({ ...network })
  }
  $('copy').onclick = async () => {
    const ticket = info.invite
    try {
      await actions.copy(ticket)
      if (ticket === info.invite) notice(t('copied'))
    } catch {
      if (ticket !== info.invite) return
      $('ticketValue').select()
      notice(t('copyFailed'))
    }
  }
  $('viewOnly').onclick = () => actions.approve(false)
  $('approve').onclick = () => actions.approve(true)
  $('cancel').onclick = $('stop').onclick = () => actions.cancel()
  $('language').onclick = () => {
    lang = lang === 'en' ? 'zh' : 'en'
    try { localStorage.setItem('language', lang) } catch { /* Optional preference. */ }
    translate()
  }
  $('network').onclick = () => {
    for (const field of Object.keys(network)) $(field).value = network[field]
    clearValidation()
    $('settings').showModal()
  }
  function clearValidation() {
    $('validation').textContent = ''
    for (const field of ['server', 'turn']) $(field).removeAttribute('aria-invalid')
  }
  function invalid(field, key) {
    if (field === 'turn') $('settings').querySelector('details').open = true
    $(field).setAttribute('aria-invalid', 'true')
    $('validation').textContent = t(key)
    $(field).focus()
  }
  $('settings').oninput = clearValidation
  $('settings').querySelector('form').onsubmit = event => {
    event.preventDefault()
    const server = $('server').value.trim()
    const turn = $('turn').value.trim()
    try {
      if (server) window.Luma.endpoint(server)
    } catch { return invalid('server', 'badServer') }
    if ((turn || $('username').value || $('credential').value) && !/^turns?:[^/\s@]+$/.test(turn)) {
      return invalid('turn', 'badTurn')
    }
    for (const field of Object.keys(network)) {
      network[field] = field === 'credential' ? $(field).value : $(field).value.trim()
    }
    updateScope()
    $('settings').close()
  }
  $('settings').onclose = () => { $('credential').value = '' }
  for (const button of document.querySelectorAll('[data-close]')) {
    button.onclick = () => button.closest('dialog').close()
  }

  $('mode').onclick = () => {
    mode = mode === 'detail' ? 'motion' : 'detail'
    actions.mode(mode)
    updateMode()
    video.focus()
  }
  $('map').onclick = () => {
    const enabled = $('map').getAttribute('aria-pressed') !== 'true'
    $('map').setAttribute('aria-pressed', String(enabled))
    actions.map(enabled)
    video.focus()
  }
  $('fullscreen').onclick = () => {
    actions.fullscreen()
    video.focus()
  }
  document.querySelectorAll('[data-key]').forEach(button => {
    button.onclick = () => {
      $('keys').hidePopover()
      actions.shortcut(button.dataset.key)
      video.focus()
    }
  })
  $('type').onclick = () => $('typing').showModal()
  $('typing').querySelector('form').onsubmit = event => {
    event.preventDefault()
    actions.text($('text').value)
    $('typing').close()
  }
  $('typing').onclose = () => {
    $('text').value = ''
    if (state === 'viewing') video.focus()
  }

  translate()
  window.shell = {
    video, stage: $('stage'), get lang() { return lang },
    bind(handlers) { actions = handlers },
    set, notice, prefill, releaseFocus,
    stats(text) { $('stats').textContent = $('stats').title = text }
  }
})()
