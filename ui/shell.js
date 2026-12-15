(() => {
  'use strict'
  const $ = id => document.getElementById(id)
  const publicServer = 'wss://0.peerjs.com'
  const copy = {
    language: ['中文', 'English'],
    agentHelp: ['Keep text sharp and Esc on this computer.', '优先保留文字细节，Esc 留在本机。'],
    pauseInput: ['Pause input','暂停输入'],
    queueEmpty: ['No transfers yet', '暂无传输任务'],
    presented: ['Presented', '呈现帧率'],
    rtt: ['Network RTT', '网络往返'],
    bitrateDown: ['Incoming', '接收码率'],
    sending: ['Sending…', '发送中…'],
    copyBusy: ['Copying…','复制中…'],
    nameTooLong: ['Shorten the name to 32 characters.', '名称最多 32 个字符，请缩短后再试。'],
    identifyDisplays: ['Identify displays', '识别显示器'],
    watch: ['Pause input and watch','暂停输入，仅观看'],
    refreshVideo: ['Request a fresh frame','请求刷新画面'],
    lineHelp: ['Windows uses Shift+Enter for line breaks. Use a multiline editor. Some apps submit on this shortcut.', 'Windows 将用 Shift+Enter 换行。请确认目标为多行编辑器，部分应用会把此组合键视为提交。'],
    sendLines: ['Send multiple lines','发送多行文字'],
    files: ['Files','文件'],
    filesButton: ['Files · Send or receive · F6 then F','文件 · 发送和接收 · F6 后按 F'],
    chooseFiles: ['File search and transfer · Optional','文件查找与收发 · 可选'],
    chooseRoot: ['Choose a folder','选择文件夹'],
    removeFolder: ['Remove','移除'],
    chooseHelp: ['Allow file name searches and highlights in ONE folder for this session. Only applies when you allow control.', '仅允许本次在选定文件夹中按名称搜索和定位。选择允许控制后生效。'],
    allowTransfer: ['Allow sending and receiving files','允许发送和接收文件'],
    transferInfo: ['The guest can browse subfolders, copy out regular files and add new files here. No overwrites. Ends with this session.', '对方将能浏览子目录，下载普通文件并写入新文件。不覆盖已有文件，断开即失效。'],
    queue: ['Transfer queue','传输队列'],
    clearJobs: ['Clear finished','清理已结束任务'],
    recent: ['Recent computers','最近连接'],
    recentTip: ['One request per entry. Approval is required again. Expires after five minutes or on quit.', '每台电脑可再次请求一次。仍须对方批准，五分钟后或退出应用即失效。'],
    allowReturn: ['Allow one new request for five minutes after disconnect','断开后五分钟内，允许对方再次请求一次'],
    returnInfo: ['You must approve again. No password is saved. Stop or lock this computer to revoke.', '重连需重新批准，不保存密码。主动停止或锁屏即撤销。'],
    returning: ['Waiting for a new request', '等待对方再次请求'],
    returningTip: ['Sharing has stopped. The previous guest may request a new session once. No access is active.', '屏幕共享与键鼠控制都已停止。上一位访客可以再次请求一次，仍需你批准。'],
    stopWaiting: ['Stop waiting', '停止等待'],
    newRequest: ['Approve a new session?', '是否允许重新连接？'],
    recording: ['Screen recording on this Mac', '这台 Mac 的屏幕录制权限'],
    stepSettings: ['In System Settings → Privacy & Security → Screen & System Audio Recording, enable LumaDesk.', '在「系统设置 → 隐私与安全性 → 屏幕与系统录音」中允许 LumaDesk。'],
    stepRestart: ['If macOS asks you to quit and reopen, do so. You can also restart LumaDesk here.', '若系统提示退出并重新打开，请按提示操作。也可以在这里重启 LumaDesk。'],
    stepInvite: ['Create a new invitation. The previous session will not restart.', '重新创建邀请。旧会话不会自动恢复。'],
    noAudio: ['Only the picture is requested. No camera, microphone or system audio is shared.', '应用只请求画面，不共享摄像头、麦克风或系统音频。'],
    denied: ['Screen recording is off. You can still view another computer.', '还没有屏幕录制权限。你仍可以查看另一台电脑。'],
    restricted: ['Device policy restricts screen recording. Contact the device owner.', '设备策略限制屏幕录制，请联系设备管理者。'],
    granted: ['Recording is allowed. Go back and create a new invitation.', '已取得录屏权限。请返回后重新创建邀请。'],
    unknown: ['The capture request failed. Check permission for this copy of LumaDesk.', '屏幕采集请求未成功。请核对当前安装的 LumaDesk 是否有权限。'],
    systemSettings: ['Open System Settings', '打开系统设置'],
    recheck: ['Check again', '重新检测'],
    restart: ['Restart LumaDesk', '重启应用'],
    performance: ['Connection diagnostics', '连接诊断'],
    lastDiagnostics: ['Last session', '上次诊断'],
    timingHelp: ['Recent intervals. A dash means unavailable. RTT measures the network. The next frame may not yet show the result. Times overlap.','按最近的采样区间计算，破折号表示没有数据。RTT 只反映网络。下一帧未必包含操作结果，各项时间有重叠。'],
    sizeChanges: ['Recent resolution changes', '最近的分辨率变化'],
    customLimits: ['Video limits for this display', '当前屏幕的画面上限'],
    limitHelp: ['Leave blank for adaptive defaults. The encoder may deliver less.','留空恢复自适应默认值，实际表现还取决于编码器和网络。'],
    bitrate: ['Bitrate (Mbps)', '码率（Mbps）'],
    fpsCap: ['Frame rate (fps)', '帧率（fps）'],
    saveHelp: ['Save up to 120 samples. The report excludes images, text, file names, invitations and network addresses.', '最多保存 120 条样本。不包含画面、输入文字、文件名、邀请或网络地址。'],
    saveStats: ['Save report', '保存报告'],
    closePanel: ['Close', '关闭'],
    network: ['Network', '网络设置'],
    pairing: ['Pairing for new invitations', '新邀请的配对方式'],
    lan: ['LAN', '局域网'],
    public: ['Public PeerJS', 'PeerJS 公共配对'],
    custom: ['Self-hosted', '自建'],
    buffered: ['Use standard buffering when sharing','共享时使用标准缓冲'],
    bufferHelp: ['Direct LAN sharing favors low latency. Try standard buffering on unstable Wi-Fi. TURN always uses standard buffering.', '局域网直连默认优先降低延迟。无线网络不稳时可改用标准缓冲。配置 TURN 后自动使用标准缓冲。'],
    lanTip: ['Use this computer to pair devices on the same local network.', '由本机为同一局域网中的设备配对。'],
    publicPrivacy: [
      'PeerJS can see both IP addresses, random IDs and connection times.',
      'PeerJS 公共服务可见双方的 IP 地址、随机 ID 和连接时间。'
    ],
    publicTip: [
      'Public pairing may fail. On restricted networks, configure TURN here for both devices.',
      '公共配对不保证连通。网络受限时，请在下方为双方配置 TURN 中继。'
    ],
    customTip: ['Use a trusted LumaDesk signaling server.', '请使用可信的 LumaDesk 信令服务器。'],
    stun: ['WSS uses Cloudflare STUN by default.', 'WSS 默认使用 Cloudflare STUN。'],
    server: ['Signaling server', '信令服务器'],
    badServer: ['Enter a WSS address or a local WS IP address without a path or query.', '请填写 WSS 地址或局域网 WS IP 地址，不含路径和参数。'],
    usePublic: ['Choose Public PeerJS to use this server.', '使用该服务器请选择「PeerJS 公共配对」。'],
    turnSetup: ['TURN relay (optional)', 'TURN 中继（可选）'],
    turnTip: ['Use temporary credentials. When you host, both devices use these credentials after you approve the connection.', '请使用临时凭据。你创建邀请并批准连接后，双方设备将共用这些凭据。'],
    badTurn: ['Check the TURN host, port and transport.', '请检查 TURN 主机名、端口和传输协议。'],
    turn: ['TURN URL', 'TURN 地址'],
    username: ['Username', '用户名'],
    credential: ['Temporary password', '临时密码'],
    apply: ['Apply', '应用'],
    connect: ['Connect to a computer', '连接远程桌面'],
    tagline: ['Use the link created in LumaDesk on the other computer.', '请使用对方在 LumaDesk 创建的链接。'],
    agent: ['Agent focus', '智能体专注'],
    focusAgent: ['Agent focus · Esc stays local, F6 pauses input', '智能体专注 · Esc 留在本机，F6 暂停输入'],
    remoteEsc: ['Send Escape to the remote computer', '向远端发送 Esc'],
    primaryDisplay: ['Main display', '主屏幕'],
    focused: ['Esc stays local · F6 pauses input', 'Esc 留在本机 · F6 暂停远程输入'],
    invite: ['One-time invitation', '一次性邀请'],
    placeholder: ['Paste invitation link', '粘贴邀请链接'],
    inviteTip: [
      'You’ll verify a six-digit code before connecting.',
      '连接前请与对方核对六位数字。'
    ],
    invalid: ['This invitation is invalid or expired. Ask for a new link.', '邀请无效或已过期，请对方重新创建。'],
    via: ['Connect via ', '将通过以下服务器连接 '],
    join: ['Connect', '连接'],
    share: ['Share this computer', '共享这台电脑'],
    shareTip: [
      'Your screen stays private until you approve the request.',
      '对方需经你批准才能查看屏幕。'
    ],
    host: ['Create invitation', '创建邀请'],
    scope: ['LAN pairing · Approval required', '局域网配对 · 每次连接需确认'],
    hosted: ['Pairing via ', '配对服务 '],
    preparing: ['Creating invitation…', '正在创建邀请…'],
    preparingTip: ['Your screen is still private.', '你的屏幕尚未共享。'],
    enrolling:['Pair devices','设备配对'],enrollingTip:['Confirm the identity and permissions on both computers.','请在两台电脑上核对身份和权限。'],
    pairInvite:['Pairing link ready','配对链接已就绪'],
    pairInviteTip:['Open this link on your other computer. Both owners must confirm. Pairing does not start sharing.', '在另一台电脑打开链接，两端机主分别确认。配对完成不会自动共享。'],
    pairLink:['Device pairing link','长期配对链接'],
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
    approving: ['Choose what to share', '选择本次共享的屏幕'],
    shareName: ['Computer name for this session', '本次连接显示的电脑名'],
    shareNameHelp: ['Visible to your guest after approval. Up to 32 characters.', '批准后对方可见，最多 32 个字符。'],
    displayScope: ['Shared displays', '允许查看的屏幕'],
    primary: ['Main', '主屏幕'],
    screen: ['Display ', '屏幕 '],
    scopeHelp: ['Share up to four displays. Keyboard input affects the active app on this computer.', '最多选择四块屏幕。键盘输入会作用于这台电脑当前聚焦的应用。'],
    needDisplay: ['Choose one to four displays.', '请勾选一至四块屏幕。'],
    upgrade: ['This viewer supports only the primary display.', '对方版本仅支持主屏幕。'],
    addDevice: ['Connect another computer', '连接另一台电脑'],
    add: ['Add', '添加'],
    editTask: ['Name this task', '为当前任务命名'],
    taskName: ['Task name (optional)', '任务名称（可选）'],
    taskHelp: ['Local to this display for the current session. Up to 24 characters.', '仅在本次会话的当前屏幕显示，最多 24 个字符。'],
    endAll: ['Disconnect all computers', '断开全部电脑'],
    screenList: ['Shared displays. Press F6, then a number or the left and right arrows.', '共享屏幕。按 F6 后用数字键或左右方向键切换。'],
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
    sharing: ['Screen sharing is on', '正在共享屏幕'],
    sharingControl: ['Remote control is active', '对方正在控制这台电脑'],
    sharingTip: ['Your guest can see only the displays you selected. Remote input is off.', '对方只能查看你选中的屏幕，无法操作键鼠。'],
    sharingControlTip: ['Your guest can see the selected displays and use your keyboard and mouse.', '对方能看到你选中的屏幕，并可操作本机键鼠。'],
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
    map: ['Shortcut mapping', '快捷键映射'],
    literal: ['Original keys', '原键'],
    literalText: ['Type literal characters', '按本机字符输入'],
    literalOn: ['Literal typing on. Use Send text for IME input.', '按本机字符输入已开启。输入法组词请用「发送文字」。'],
    literalOff: ['Physical keyboard mapping restored.', '已恢复物理键盘映射。'],
    explorer: ['Open File Explorer', '打开资源管理器'],
    address: ['Focus address bar', '定位地址栏'],
    find: ['Search this folder', '搜索此文件夹'],
    sendPath: ['Send a path…', '发送路径…'],
    pathLabel: ['Path to type into the focused field', '输入到当前焦点位置的路径'],
    pathHelp: ['First check that the address bar is focused. This types the path without pressing Enter.', '请先目视确认地址栏已聚焦。这里只输入路径，不按回车。'],
    invalidPath: ['Use a single line without tabs or control characters.', '路径须为单行，不能包含制表符或控制字符。'],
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
    ended: ['Session ended', '会话已结束'],
    incoming: ['Review another invitation?', '查看另一份邀请？'],
    switchTip: ['Remote input is paused. To review the new link, disconnect first. You will not join automatically.', '远程输入已暂停。查看新邀请前需断开当前连接，不会自动加入。'],
    stay: ['Keep this session', '保留当前会话'],
    review: ['Disconnect and review', '断开并查看'],
    pictureWaiting: ['Waiting for video', '等待画面'],
    picturePaused: ['Input paused', '输入暂停'],
    localFocus: ['Local controls', '本地操作'],
    resume: ['Resume', '继续'],
    badText: ['Shorten the text to 4,096 UTF-16 units or fewer. Nothing was sent.', '文字超过 4096 个 UTF-16 单元，请分段发送。原文已保留。'],
    invalidText: ['Text contains an unsupported character. Nothing was sent.', '文字含不支持的字符，尚未发送。'],
    textBlocked: ['Check the remote text. Click the intended window on this display before continuing.', '请先核对远端文字。继续前，点击这块屏幕上的目标窗口。'],
    unconfirmed: ['No input receipt. Check the remote field before retrying.', '没有收到输入回执。重试前请先检查远端文本框。'],
    textPaused: ['Wait for the remote picture before sending.', '请等远程画面恢复后再发送。'],
    textLocal: ['Input is paused. Resume this session to send your draft.', '输入已暂停。要发送这份草稿，请先继续当前会话。'],
    turnCredentials: ['Enter both a temporary username and password for TURN.', '请填写 TURN 临时用户名和口令。'],
    error: ['Connection failed', '连接失败'],
    back: ['Go back', '返回'],
    busy: ['Finish the current session before joining another.', '请先结束当前会话，再连接另一台电脑。']
  }

  const {icon,describe:annotate,update}=LumaUI
  const video = $('video')
  const platform=document.documentElement.dataset.platform
  const osName=platform==='win32'?'Windows':'macOS'
  $('build').textContent=osName
  if(window.desk?.request) {
    Promise.resolve(window.desk.request('version')).then(value=>{
      if(typeof value==='string' && /^\d+\.\d+\.\d+$/.test(value)) $('build').textContent=osName+' · '+value
    }).catch(()=>{})
  }
  let buffered = false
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
    annotate($(id),text)
  }

  function notice(text) {
    clearTimeout(noticeTimer)
    $('notice').textContent = text
    if (text) noticeTimer = setTimeout(() => { $('notice').textContent = '' }, 4500)
  }

  function updateScope() {
    $('network').toggleAttribute('data-custom', Boolean(network.server || network.turn || buffered))
    $('network').title=t('network')+' · '+t(network.server===publicServer?'public':network.server?'custom':'lan')
    $('scope').textContent = network.server ? t('hosted') + network.server : t('scope')
  }

  function showPairing() {
    $('bufferOption').hidden = !$('lan').checked
    $('selfHosted').hidden = !$('custom').checked
    $('server').disabled = !$('custom').checked
    if ($('public').checked) {
      $('networkTip').textContent = [publicServer, t('publicPrivacy'), t('publicTip'), t('stun')].join(' ')
    } else {
      $('networkTip').textContent = $('lan').checked ? t('lanTip') : t('customTip') + ' ' + t('stun')
    }
  }

  function parseInvite() {
    const value = $('invite').value.trim()
    let parsed
    if (value) {
      try { parsed = window.Luma.parse(value) } catch { /* Typing or pasting an invalid link. */ }
    }
    const invalid = Boolean(value && !parsed)
    $('invite').setAttribute('aria-invalid', String(invalid))
    if (parsed) {
      const preview = [t('via') + parsed.server]
      if(parsed.pair)preview.unshift(t('pairLink'))
      if (parsed.server === publicServer) preview.push(t('publicPrivacy'))
      if (parsed.server.startsWith('wss:')) preview.push(t('stun'))
      $('inviteTip').textContent = preview.join('\n')
    } else $('inviteTip').textContent = t(invalid ? 'invalid' : 'inviteTip')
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
    $('mode').title+=lang==='zh'?' · 右键打开画面设置':' · Right-click for display settings'
  }

  function releaseFocus(navigation=false) {
    if (state !== 'viewing') return
    focusAgent(false)
    actions.local?.(true,navigation)
    $('mode').focus()
  }

  let nextLink = ''
  function pendingLink(invite) {
    if (!['waiting', 'connecting', 'viewing'].includes(state)) return
    if ($('incoming').open) return
    nextLink = invite
    $('addIncoming').hidden = state !== 'viewing' || $('addDevice').hidden || $('addDevice').disabled || $('typing').open
    if ($('keys').matches(':popover-open')) $('keys').hidePopover()
    $('incoming').showModal()
    $('stay').focus()
  }
  $('addIncoming').onclick = () => {
    const link = nextLink
    $('incoming').close()
    if (link) actions.addLink(link)
  }
  $('stay').onclick = () => $('incoming').close()
  $('incoming').onclose = () => { nextLink = '' }
  $('review').onclick = () => {
    const link = nextLink
    $('incoming').close()
    actions.cancel()
    if (link) prefill(link)
  }
  $('resume').onclick = () => actions.local(false)
  $('resumeText').onclick = () => {
    actions.local(false)
    $('text').focus()
  }
  function feed(status, canPlay = false) {
    if (state !== 'viewing') return
    $('viewer').dataset.feed = status
    const live = status === 'live'
    $('accessText').textContent = t(live ? info.control ? 'control' : 'readOnly' :
      status === 'local' ? 'localFocus' : status === 'waiting' ? 'pictureWaiting' : 'picturePaused')
    $('access').setAttribute('aria-label',$('accessText').textContent + ' · ' + t('performance'))
    update($('resume'),t('resume'))
    $('resume').title=t('resume')
    $('resume').hidden = status !== 'local' && !canPlay
    $('resumeText').hidden = $('resume').hidden
    for (const id of ['map', 'shortcuts', 'type', 'remoteEsc']) $(id).disabled = !live
    video.tabIndex = live ? 0 : -1
    if (!live && $('keys').matches(':popover-open')) $('keys').hidePopover()
    validateText()
    actions?.ownerState?.()
  }
  function target(name,versions='') {
    $('target').textContent = name
    $('editTask').title = [name,versions,t('editTask')].filter(Boolean).join(' · ')
    $('editTask').setAttribute('aria-description',versions)
    document.title = [name,'LumaDesk',versions].filter(Boolean).join(' · ')
    video.setAttribute('aria-label', name)
  }
  const chosen = () => Array.from($('displayChoices').querySelectorAll('input:checked'), input => Number(input.value))
  function validateSelection() {
    const n = chosen().length
    const ok = n > 0 && n <= 4 && Array.from($('shareName').value).length <= 32
    $('approve').disabled = $('viewOnly').disabled = !ok
    $('displayHelp').textContent = t(n < 1 || n > 4 ? 'needDisplay' : info.single ? 'upgrade' : 'scopeHelp')
    $('displayHelp').classList.toggle('invalid',n < 1 || n > 4)
    $('shareNameHelp').textContent=t(Array.from($('shareName').value).length>32?'nameTooLong':'shareNameHelp')
    $('shareName').setAttribute('aria-invalid', String(Array.from($('shareName').value).length > 32))
    return ok
  }
  function describeChoices(displays) {
    $('displayChoices').replaceChildren()
    $('identifyDisplays').hidden = displays.length < 2
    for (const display of displays) {
      const row = document.createElement('label')
      const input = document.createElement('input')
      input.type = 'checkbox'
      input.value = String(display.slot)
      input.checked = display.primary
      input.onchange = validateSelection
      const text = document.createElement('span')
      text.textContent = [t('screen') + display.slot, display.label,
        display.primary ? t('primary') : ''].filter(Boolean).join(' · ')
      if (display.device) text.title = 'Windows DISPLAY' + display.device
      const resolution = document.createElement('small')
      resolution.textContent = display.width + ' × ' + display.height + (display.scale ? ' · '+display.scale+'%' : '')
      row.append(input,icon('monitor',16), text, resolution)
      $('displayChoices').appendChild(row)
    }
    validateSelection()
  }
  $('identifyDisplays').onclick = () => actions.identify()
  $('shareName').oninput = validateSelection
  function permission(status) {
    $('screenPermission').dataset.status=status
    $('permissionState').textContent = t(['denied','restricted','granted'].includes(status) ? status : 'unknown')
    $('openRecording').disabled = status === 'restricted'
    $('restartApp').disabled = status === 'restricted'
    if (!$('screenPermission').open) $('screenPermission').showModal()
  }
  $('openRecording').onclick = () => actions.settings()
  $('restartApp').onclick = () => actions.restart()
  $('checkRecording').onclick = () => actions.recheck()
  function translate() {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
    document.querySelectorAll('[data-t]').forEach(el => { update(el,t(el.dataset.t)) })
    label('access',t('performance'))
    label('stats',t('performance')+' · '+t('rtt'))
    $('language').lang = lang === 'zh' ? 'en' : 'zh-CN'
    $('invite').placeholder = $('extraInvite').placeholder = t('placeholder')
    $('screens').setAttribute('aria-label', t('screenList'))
    if (state === 'approving' && info.screens) {
      const existing = chosen()
      describeChoices(info.screens)
      for (const box of $('displayChoices').querySelectorAll('input')) box.checked = existing.includes(Number(box.value))
      validateSelection()
    }
    for (const id of ['network', 'filesButton', 'addDevice', 'editTask', 'endAll', 'focusAgent', 'remoteEsc', 'map', 'shortcuts', 'type', 'fullscreen', 'stop']) label(id, t(id))
    // Avoid a native tooltip covering remote pixels when a pointer rests on the video.
    video.setAttribute('aria-label', t('viewing'))
    const hint = t('performance') + ' · ' + t('toolbar') + 'F6' + (navigator.platform.startsWith('Mac') ? t('macKeys') : '')
    $('escapeHint').textContent = $('access').title = hint
    $('viewer').querySelector('.bar').setAttribute('aria-label', hint)
    updateScope()
    parseInvite()
    updateMode()
    if (state !== 'home') describe()
    actions?.deviceScene?.(state,info)
  }

  function tick() {
    const seconds = Math.max(0, Math.ceil((info.expiresAt - Date.now()) / 1000))
    const time = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':')
    const line = state === 'returning' ? $('returnClock') : $('expiry')
    line.textContent = seconds ? t('expires') + time : t('expired')
    $('copy').disabled = !seconds
    if (!seconds) clearInterval(expiryTimer)
  }

  function describe() {
    const heading = state==='inviting' && info.pair ? 'pairInvite' : state === 'sharing' && info.control ? 'sharingControl' : state
    const exits = { returning:'stopWaiting', approving: 'decline', sharing: 'stopSharing', error: 'back', ended: 'back' }
    document.title = t(heading) + ' · LumaDesk'
    if (state === 'viewing') {
      $('accessText').textContent = t(info.control ? 'control' : 'readOnly')
      $('target').textContent = info.target || ''
      $('editTask').hidden = !info.target
      if (info.target) {
        document.title = [info.target, t('primaryDisplay'), 'LumaDesk'].join(' · ')
        $('target').title = document.title
        video.setAttribute('aria-label', document.title)
      }
      return
    }
    $('heading').textContent = state === 'approving' && info.returning ? t('newRequest') : t(heading)
    $('guide').textContent = ['error','ended'].includes(state) ? info.message : t(heading + 'Tip')
    $('cancel').textContent = t(exits[state] || 'cancel')
    if (state === 'inviting' || state === 'returning') tick()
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
    if (!['waiting', 'connecting', 'viewing'].includes(next) && $('incoming').open) $('incoming').close()
    if ($('settings').open) $('settings').close()
    for (const id of ['taskDialog','addDialog']) if ($(id).open) $(id).close()
    draft = undefined
    attempt++
    const wasHome = state === 'home'
    state = document.body.dataset.state = next
    info = data
    const viewing = next === 'viewing'
    const approving = next === 'approving'
    $('top').hidden = $('desk').hidden = viewing
    $('network').hidden = $('home').hidden = next !== 'home'
    $('session').hidden = viewing || next === 'home' || next==='enrolling'
    $('pairInstead').hidden = !approving || !data.canPair
    $('viewer').hidden = !viewing
    if (!approving) $('folderConsent').hidden = true
    focusAgent(false)
    $('stats').textContent = ''
    $('stats').title = t('performance')
    if (viewing) $('stats').after($('notice'))
    else document.body.append($('notice'))
    $('ticket').hidden = next !== 'inviting'
    $('returnClock').hidden = next !== 'returning'
    $('returnOption').hidden = !approving || !data.supportsReturn
    $('allowReturn').checked = false
    $('ticketValue').value = data.invite || ''
    $('verify').hidden = !approving && next !== 'waiting'
    $('code').textContent = data.code || ''
    $('permission').hidden = !approving || data.canControl
    $('approval').hidden = !approving || !data.screens
    $('viewOnly').disabled = $('approve').disabled = false
    if (approving && data.screens) {
      $('shareName').value = data.defaultName
      describeChoices(data.screens)
    }
    $('approve').hidden = !approving || !data.canControl
    $('viewOnly').hidden = !approving
    $('hotkey').hidden = next !== 'sharing'
    $('cancel').classList.toggle('danger', next === 'sharing' || approving)
    if (!viewing && next!=='home') {
      const symbol=icon(({error:'warning',inviting:'link',approving:'shield',waiting:'clock',returning:'history',ended:'check',
        sharing:'monitor',connecting:'transfer',preparing:'clock'})[next]||'monitor',24)
      symbol.firstChild.id='indicator'
      $('signal').replaceChildren(symbol)

      $('session').setAttribute('aria-busy',String(['connecting','preparing'].includes(next)))
    }
    actions?.deviceScene?.(next,data)
    if (next === 'home') {
      document.title = 'LumaDesk'
      parseInvite()
      if (!wasHome) $(returnTo).focus()
      return
    }
    describe()
    if (next === 'inviting' || next === 'returning') expiryTimer = setInterval(tick, 1000)
    if (viewing) {
      $('invite').value = ''
      mode = data.mode || 'detail'
      updateMode()
      update($('type').querySelector('span'),t('type'))
      label('type',t('type'))
      for (const id of ['map', 'shortcuts', 'type']) $(id).hidden = !data.control
      $('windowsKeys').hidden = data.platform !== 'win32'
      if (data.platform && data.platform === data.local) $('map').hidden = true
      displayMapping(!!data.cross)
      for(const item of $('keys').querySelectorAll('button[data-key] kbd')){
        const key=item.dataset.shortcut
        if(!key) continue
        const mac=data.platform==='darwin'
        item.textContent=key==='Tab'?(mac?'⌘ Tab':'Alt Tab'):(mac?'⌘ ':'Ctrl ')+key
      }
      $('literal').setAttribute('aria-pressed',String(!!data.literal))
      if (data.agent) focusAgent(true)
      feed(data.pending ? 'waiting' : 'live')
      if (!data.pending) video.focus()
      if (data.control && !data.pending) notice($('escapeHint').textContent)
    } else {
      $('heading').focus({preventScroll:true})
      if(approving) {
        document.querySelector('.sessionMain').scrollTop=0
        document.querySelector('.sessionLayout').scrollTop=0
      }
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
    actions.host({ ...network, buffered })
  }
  $('copy').onclick = async () => {
    const ticket = info.invite
    const button=$('copy')
    if (button.disabled || button.hasAttribute('aria-busy')) return
    button.setAttribute('aria-busy','true')
    update(button.querySelector('span'),t('copyBusy'))
    try {
      await actions.copy(ticket)
      if (ticket === info.invite) notice(t('copied'))
    } catch {
      if (ticket !== info.invite) return
      $('ticketValue').select()
      notice(t('copyFailed'))
    } finally {
      button.removeAttribute('aria-busy')
      update(button.querySelector('span'),t('copy'))
    }
  }
  function approve(control) {
    if (!info.screens || validateSelection()) actions.approve(control, chosen(), $('shareName').value.trim(), $('allowReturn').checked)
  }
  $('viewOnly').onclick = () => approve(false)
  $('approve').onclick = () => approve(true)
  $('cancel').onclick = $('stop').onclick = () => actions.cancel()
  $('language').onclick = () => {
    lang = lang === 'en' ? 'zh' : 'en'
    try { localStorage.setItem('language', lang) } catch { /* Optional preference. */ }
    translate()
  }
  $('network').onclick = () => {
    for (const field of Object.keys(network)) $(field).value = network[field]
    $('buffered').checked = buffered
    const choice = network.server === publicServer ? 'public' : network.server ? 'custom' : 'lan'
    $(choice).checked = true
    if (choice !== 'custom') $('server').value = ''
    $('settings').querySelector('details').open = Boolean(network.turn)
    clearValidation()
    showPairing()
    $('settings').showModal()
    $('settings').querySelector('.fields').scrollTop = 0
    $(choice).focus({preventScroll:true})
  }
  $('pairing').onchange = showPairing
  function clearValidation() {
    $('validation').textContent = ''
    for (const field of ['server', 'turn', 'username', 'credential']) $(field).removeAttribute('aria-invalid')
  }
  function invalid(field, key) {
    if (field !== 'server') $('settings').querySelector('details').open = true
    $(field).setAttribute('aria-invalid', 'true')
    $('validation').textContent = t(key)
    $(field).focus()
  }
  $('settings').oninput = clearValidation
  $('settings').querySelector('form').onsubmit = event => {
    event.preventDefault()
    let server = $('public').checked ? publicServer : ''
    const turn = $('turn').value.trim()
    if ($('custom').checked) {
      try { server = window.Luma.endpoint($('server').value.trim()) }
      catch { return invalid('server', 'badServer') }
      if (server === publicServer) return invalid('server', 'usePublic')
    }
    const username = $('username').value.trim()
    const credential = $('credential').value
    if (turn || username || credential) {
      if (!turn) return invalid('turn', 'badTurn')
      if (!username || !credential.trim()) return invalid(!username ? 'username' : 'credential', 'turnCredentials')
      if (!Luma.validTurn({ urls: turn, username, credential })) return invalid('turn', 'badTurn')
    }
    buffered = $('buffered').checked
    Object.assign(network, { server, turn, username, credential })
    updateScope()
    $('settings').close()
  }
  $('settings').onclose = () => { $('credential').value = '' }
  for (const button of document.querySelectorAll('[data-close]')) {
    button.onclick = () => button.closest('dialog').close()
  }

  function focusAgent(enabled) {
    $('viewer').classList.toggle('focused', enabled)
    $('remoteEsc').hidden = !enabled || !info.control
    // View-only sessions have no remote Escape action. Keep the quality
    // slot in place and show its locked agent preset instead.
    $('mode').disabled = enabled && !info.control
    actions?.agent?.(enabled)
    $('focusAgent').setAttribute('aria-pressed', String(enabled))
    if (enabled && mode !== 'detail') {
      mode = 'detail'
      actions.mode(mode)
      updateMode()
    }
    if (enabled) notice(t('focused'))
  }
  $('focusAgent').onclick = () => {
    focusAgent(!$('viewer').classList.contains('focused'))
    video.focus()
  }
  $('remoteEsc').onclick = () => {
    actions.shortcut('escape')
    video.focus()
  }
  $('mode').oncontextmenu=event=>{event.preventDefault();actions.picture?.()}
  $('mode').onclick = () => {
    mode = mode === 'detail' ? 'motion' : 'detail'
    actions.mode(mode)
    updateMode()
    video.focus()
  }
  function displayMapping(enabled) {
    $('map').setAttribute('aria-pressed', String(enabled))
    const value = !enabled ? t('literal') : info.platform === 'darwin' ? 'Ctrl → ⌘' : '⌘ → Ctrl'
    $('map').textContent = value
    label('map',t('map')+' · '+value)
  }
  document.addEventListener('focusin',event=>{
    const menu=$('keys')
    if(menu.matches(':popover-open') && event.target!==$('shortcuts') && !menu.contains(event.target)) {
      menu.hidePopover()
    }
  })
  $('keys').addEventListener('toggle',event=>{
    $('shortcuts').setAttribute('aria-expanded',String(event.newState==='open'))
  })
  $('watch').onclick = () => { $('keys').hidePopover(); releaseFocus() }
  $('refreshVideo').onclick = () => { $('keys').hidePopover(); actions.refresh(); video.focus() }
  $('literal').onclick = () => {
    const enabled = $('literal').getAttribute('aria-pressed') !== 'true'
    $('literal').setAttribute('aria-pressed',String(enabled))
    actions.literal(enabled)
    $('keys').hidePopover()
    video.focus()
    notice(t(enabled ? 'literalOn' : 'literalOff'))
  }
  $('map').onclick = () => {
    const enabled = $('map').getAttribute('aria-pressed') !== 'true'
    displayMapping(enabled)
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
  // Swallow only a repeat press on the pixel where a local dialog was
  // just dismissed. Never delay a deliberate press elsewhere on the video.
  let lastLocal, dismissed
  for (const modal of document.querySelectorAll('dialog')) {
    // Keep Tab inside the active modal, including the first and last stop.
    // Native radio groups have one stop. Collapsed details and permissions
    // can change while the panel is open, so resolve the edges on demand.
    modal.addEventListener('keydown', e => {
      if (e.key!=='Tab' || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return
      const candidates=Array.from(modal.querySelectorAll('button,input,textarea,select,summary,a[href],[tabindex]'))
      const available=el=>el.tabIndex>=0 && !el.matches(':disabled, [type=radio]:not(:checked)') &&
        !el.closest('[inert]') && el.checkVisibility({visibilityProperty:true})
      const edge=e.shiftKey ? candidates.find(available) : candidates.findLast(available)
      if (e.target!==edge && e.target!==modal) return
      const next=e.shiftKey ? candidates.findLast(available) : candidates.find(available)
      e.preventDefault()
      next?.focus()
    })
    modal.addEventListener('close',()=>{
      if (lastLocal?.modal===modal && performance.now()-lastLocal.at<450) dismissed=lastLocal
      lastLocal=null
    })
  }
  document.addEventListener('pointerdown', e => {
    const modal=e.target.closest('dialog')
    const repeat=dismissed || (lastLocal && !lastLocal.modal.open ? lastLocal : null)
    dismissed=null
    lastLocal=modal?{modal,x:e.clientX,y:e.clientY,button:e.button,at:performance.now()}:null
    if (repeat && e.target===video && e.button===repeat.button && performance.now()-repeat.at<350 &&
        Math.hypot(e.clientX-repeat.x,e.clientY-repeat.y)<4) {
      e.preventDefault()
      e.stopImmediatePropagation()
      return
    }
    if (!$('keys').matches(':popover-open') || $('keys').contains(e.target) || $('shortcuts').contains(e.target)) return
    $('keys').hidePopover()
    if ($('stage').contains(e.target)) {
      e.preventDefault()
      e.stopPropagation()
      video.focus()
    }
  }, true)
  document.addEventListener('keydown', e => {
    if ($('keys').matches(':popover-open') && !e.altKey && !e.shiftKey && !e.ctrlKey && !e.metaKey &&
        ['ArrowDown','ArrowUp','Home','End'].includes(e.key)) {
      const options=Array.from($('keys').querySelectorAll('button')).filter(b=>!b.disabled && !b.closest('[hidden]'))
      const current=options.indexOf(document.activeElement)
      const step=e.key==='ArrowDown'?1:-1
      const i=e.key==='Home'?0:e.key==='End'?options.length-1:current<0 ?
        (step>0?0:options.length-1):(current+step+options.length)%options.length
      e.preventDefault()
      e.stopImmediatePropagation()
      options[i]?.focus()
      return
    }
    if (e.key === 'Escape' && $('keys').matches(':popover-open')) {
      e.preventDefault()
      e.stopImmediatePropagation()
      $('keys').hidePopover()
      $('shortcuts').focus()
    }
  }, true)
  let sending = false, draft, attempt = 0
  function validateText() {
    const value = $('text').value
    const error = value.length > 4096 ? 'badText' :
      pathMode && /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(value) ? 'invalidPath' :
      !value.isWellFormed() || value.includes('\0') ? 'invalidText' :
        $('viewer').dataset.feed === 'local' ? 'textLocal' :
          $('viewer').dataset.feed !== 'live' ? 'textPaused' : ''
    const multiple = !pathMode && info.platform === 'win32' && /[\r\n]/.test(value)
    $('lineHelp').hidden = !multiple
    update($('sendText'),t(sending ? 'sending' : multiple ? 'sendLines' : 'send'))
    $('typing').setAttribute('aria-busy',String(sending))
    $('textCount').textContent = value.length + ' / 4096'
    $('textError').textContent = error ? t(error) : ''
    $('text').setAttribute('aria-invalid', String(['badText','invalidText','invalidPath'].includes(error)))
    $('sendText').disabled = sending || !value || !!error
    return !$('sendText').disabled
  }
  $('text').oninput = validateText
  let pathMode = false
  $('sendPath').onclick = () => {
    $('keys').hidePopover()
    compose(true)
  }
  $('type').onclick = () => compose(false)
  function compose(path) {
    pathMode = path
    $('typeHeading').textContent = t(path ? 'sendPath' : 'type')
    document.querySelector('label[for=text]').textContent = t(path ? 'pathLabel' : 'text')
    $('pathHelp').hidden = !path
    $('text').value = draft?.path === path ? draft.value : ''
    validateText()
    $('typing').showModal()
  }
  $('typing').querySelector('form').onsubmit = async event => {
    event.preventDefault()
    if ($('text').disabled || !validateText()) return
    const id = ++attempt
    const value = $('text').value
    sending = $('text').readOnly = $('sendText').disabled = true
    validateText()
    let status
    try { status = await actions.text(value) } catch { status='unconfirmed' }
    if (id !== attempt || !$('typing').open) return
    sending = $('text').readOnly = false
    validateText()
    if (status === false || status === 'focus-blocked' || status === 'unconfirmed') {
      draft = {path:pathMode,value}
      $('textError').textContent = t(status === false ? 'textPaused' : status === 'focus-blocked' ? 'textBlocked' : 'unconfirmed')
      return
    }
    draft = undefined
    $('typing').close()
  }
  $('typing').onclose = () => {
    attempt++
    sending = $('text').readOnly = false
    $('text').value = ''
    if (state === 'viewing') video.focus()
  }

  translate()
  window.shell = {
    video, stage: $('stage'), get lang() { return lang },
    bind(handlers) { actions = handlers },
    set, notice, prefill, releaseFocus, feed, pendingLink, target, permission,
    network:()=>({...network,buffered}),
    displayMode(value,agent){mode=value;updateMode();focusAgent(agent)},
    stats(text) {
      const stats=$('stats')
      if (stats.title!==text) stats.title=text
      update(stats,text)
    }
  }
})()
