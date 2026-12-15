'use strict'

function maintenancePanel(ui,api){
  const $=id=>document.getElementById(id)
  const {element:make,describe,update}=LumaUI
  const labels={
    target:['Approved device','选择已授权的设备'],single:['One agent connection. Includes status, display selection and disconnect. F6 takes control back.','仅限一次智能体连接，可查看状态、选屏和断开。F6 可在本机接管。'],
    more:['Additional actions','额外允许的操作'],focus:['Inspect approved focus','核对获准应用焦点'],
    typing:['Guarded text and shortcuts','向已核对的控件发送文字和快捷键'],find:['Find files in approved folders','在授权目录中查找文件'],
    files:['Transfer selected files','收发已选文件'],consent:['Review access…','核对授权…'],revoke:['Revoke now','立即撤销'],
    ttl:['Authorization duration','本次授权时长'],noAgent:['No devices with an independent agent grant.','没有已允许独立智能体连接的设备。'],
    pending:['Review a local MCP request in Settings.','请在设置核对本地 MCP 请求。'],active:['Local MCP access is active','本机 MCP 已获授权'],
    client:['Client-supplied name','客户端自报名称'],owner:['Parent process','父进程'],unused:['Not authorized','未授权'],
    remaining:['min left','分钟后失效'],reviewing:['Waiting for your decision…','等待本机确认…'],pick:['Choose one device…','选择一台设备…'],
    general:['General','通用'],permissions:['Permissions','权限与连接'],updates:['Updates','版本更新'],
    checks:['This computer','本机环境'],refresh:['Check again','重新检查'],probe:['Test capture','检测采集'],
    screenSettings:['Screen Recording settings','录屏设置'],accessSettings:['Accessibility settings','辅助功能设置'],
    macHelp:['Checks this copy without requesting access. Restart LumaDesk after changing screen recording permission.',
      '只核对当前应用副本，不会请求权限。更改录屏权限后请退出并重新打开 LumaDesk。'],
    windowsHelp:['Test capture checks small screen samples locally and reads the firewall profile status. No images are kept. Elevated windows and UAC may block input.',
      '点击检测后在本机采样小幅画面并核对防火墙配置状态，不保留图像。高权限窗口和 UAC 可能阻止输入。'],
    recording:['Screen recording','屏幕录制'],access:['Accessibility','辅助功能'],audio:['System audio','系统音频'],
    audioHelp:['Checked only when sharing audio','仅在共享声音时核对'],
    local:['Local network','本地网络'],lan:['Private address available · access unverified','有内网地址，访问权限待核对'],
    none:['No private address detected','未检测到内网地址'],link:['Network link','网络连接'],
    linkUp:['Link present · reachability unverified','网络已连接，可达性待验证'],offline:['Offline','离线'],
    helper:['Input helper','输入助手'],present:['Present','文件可用'],missing:['Missing · reinstall this copy','缺失，请重新安装此副本'],
    currentCopy:['Application copy','应用位置'],granted:['Allowed','已允许'],denied:['Not allowed','未允许'],restricted:['Restricted by system policy','系统策略已限制'],
    'not-determined':['Not requested','尚未申请'],unknown:['Not verified','待核对'],sampled:['Sample received','已取得采样'],
    partial:['Some displays could not be verified','部分屏幕未核实'],failed:['Capture unavailable','采集不可用'],
    account:['Current session','当前登录会话'],user:['Standard user','普通用户'],admin:['Elevated process','高权限进程'],
    firewall:['Firewall','防火墙'],profiles:['profiles enabled · reachability unknown','个配置已开启，连通性待核对'],
    displays:['Displays','显示器'],testCopy:['Isolated test client. System permissions were not requested.','隔离测试客户端，未申请系统权限。'],
    channel:['Release channel','发布通道'],preview:['Preview','预览版'],stable:['Stable','稳定版'],check:['Check for updates','检查更新'],
    download:['Download','下载更新'],install:['Review install…','核对安装…'],reveal:['Show package','定位安装包'],
    discard:['Discard download','丢弃下载'],cancel:['Cancel','取消'],close:['Close','关闭'],notes:['Release notes','更新说明'],progress:['Download progress','下载进度'],
    idle:['Check manually when you’re ready. No background downloads.','由你主动检查更新，不在后台下载。'],
    checking:['Checking the public release and repository manifest…','正在核对公开发布记录和仓库清单…'],
    empty:['No release is available on this channel.','此通道暂无版本。'],current:['You have the current release.','当前已是此通道的最新版本。'],
    ahead:['Your version is newer than this release.','当前版本高于此通道的已发布版本。'],
    available:['A newer release is available.','有新版本可用。'],downloading:['Downloading the package…','正在下载安装包…'],
    verifying:['Checking the saved file and its signature status…','正在读回文件，核对摘要和签名状态…'],
    verified:['File verified. Installation still needs local confirmation.','文件校验通过。安装仍需本机确认。'],
    preparing:['Rechecking the release, package and current installation…','正在复核发布记录、安装包和当前版本…'],
    handoff:['The installer is ready. Reopen LumaDesk after it finishes to verify the version.','安装助手已就绪。完成后请重新打开 LumaDesk 核对版本。'],
    restore:['Review rollback to','核对回滚至'],restoreHelp:['Uses the retained application copy. Device data stays in place.','使用保留的旧程序，不替换设备资料。'],
    installed:['Updated version verified at startup.','已在启动时核对更新后的版本。'],
    restored:['Restored version verified at startup.','已在启动时核对回滚后的版本。'],
    recovered:['Update failed or was canceled. The previous version is still in place.','更新失败或已取消，已保留原版本。'],
    unconfirmed:['Previous update could not be confirmed. Check this copy before retrying.','上次更新结果未确认，请核对当前副本。'],
    previewMac:['Ad hoc signature · No Apple notarization','临时签名 · 未经 Apple 公证'],
    previewWin:['Unsigned Windows installer','Windows 安装程序未签名'],
    reported:['Declared by the release','发布清单标注'],inspected:['Checked locally','本机检查结果'],
    confirm:['Only continue if you trust this source.','请仅在你信任该来源时继续。'],
    blocked:['Updating requires the installed user copy.','需从用户目录中的已安装版本更新。'],
    noNotes:['No release notes.','发布页未提供说明。']
  }
  const errors={
    network:['Could not reach GitHub. Check this network and try again.','暂时无法访问 GitHub，请检查网络后重试。'],
    signature:['The package signature could not be verified as declared. Installation blocked.','签名状态与发布说明不符或无法核实，已阻止安装。'],
    integrity:['Release or file verification failed. Check the source before retrying.','发布记录或文件校验未通过，请核对来源。'],
    source:['Unexpected download source. Download stopped.','下载来源不符合预期，已停止。'],
    manifest:['Invalid release manifest.','发布清单格式不正确。'],
    busy:['Finish the current session or task first.','请先结束当前连接或任务。'],
    unsupported:['Unavailable for this copy or platform.','当前应用副本或平台暂不支持。'],
    activity:['Another session or task started. Update stopped.','检测到其他连接或任务，更新已停止。'],
    changed:['The release or local file changed. Check again.','发布记录或本机文件已变化，请重新检查。'],
    backup:['Backup verification failed. The current version was kept.','旧版备份校验失败，已保留当前版本。'],
    rollback:['No verified backup is available.','没有可核验的回滚副本。'],
    install:['The installer did not start. The current app remains open.','安装助手未就绪，当前程序保持打开。'],
    canceled:['Canceled','已取消'],timeout:['The request timed out. Try again.','请求超时，请重试。'],
    space:['Not enough space for an update and recovery copy.','没有足够空间保存更新和回滚副本。'],
    permission:['Use the local, active application window.','请在本机当前窗口中操作。'],
    unavailable:['The check could not finish. Try again.','检查未完成，请重试。']
  }
  const t=k=>(labels[k]||labels.unknown)[ui.lang==='zh'?1:0]
  const issue=k=>(errors[k]||errors.unavailable)[ui.lang==='zh'?1:0]
  const tablist=[...$('preferences').querySelectorAll('[role=tab]')]
  let state,busy=false,turn=0,profile,connection
  const options={inspect:$('mcpInspect'),input:$('mcpInput'),find:$('mcpFind'),transfer:$('mcpFiles')}
  function scoped(){
    const row=profile?.rows?.find(r=>r.id===$('mcpDevice').value)
    const rights=row?.remote
    const locked=connection?.authorized
    $('mcpConsent').disabled=!row||row.revoked||row.paused||!rights?.agent||!connection?.available||locked
    $('mcpConsent').hidden=!!locked
    $('mcpRevoke').hidden=!locked
    $('mcpDevice').disabled=$('mcpMinutes').disabled=!!locked
    const flags={inspect:!!rights?.inspection,input:!!rights?.inspection&&options.inspect.checked,
      find:!!rights?.find,transfer:!!rights?.transfer&&options.find.checked}
    for(const [name,box] of Object.entries(options)){
      box.disabled=!!locked||!flags[name]
      if(!flags[name])box.checked=false
      if(locked)box.checked=connection.scopes.includes(name)
    }
  }
  function paintConnection(value,announce=false){
    const prev=connection
    connection=value
    const tab=$('mcpTab'),settings=$('devicePreferences')
    tab.hidden=!value?.available
    if(!value?.available){
      delete settings.dataset.mcp
      if(tab.getAttribute('aria-selected')==='true')choose($('generalTab'),true)
      return
    }
    settings.dataset.mcp=value.authorized?'active':'pending'
    if(announce&&!prev?.available)ui.notice(t('pending'))
    if(!profile)return
    if(prev?.authorized && !value.authorized){
      for(const box of Object.values(options))box.checked=false
    }
    update($('mcpClient'),t('owner')+' · '+value.source+' · PID '+value.pid)
    update($('mcpSource'),t('client')+' · '+(value.claimed||'—'))
    const eligible=profile.rows.filter(r=>r.remote?.agent&&!r.revoked)
    const selector=$('mcpDevice'),prior=selector.value
    selector.replaceChildren(new Option(t('pick'),''),
      ...eligible.map(r=>new Option(r.name+' · '+r.fingerprint,r.id)))
    selector.value=value.deviceId||prior||''
    const minutes=$('mcpMinutes')
    describe(minutes,t('ttl'))
    for(const option of minutes.options)update(option,option.value+(ui.lang==='zh'?' 分钟':' min'))
    if(value.authorized)minutes.value=String(value.minutes)
    update($('mcpStatus'),value.authorized?t('active')+' · '+Math.ceil(value.seconds/60)+' '+t('remaining'):
      eligible.length?t('unused'):t('noAgent'))
    scoped()
  }
  async function clientCommand(name,data){
    if(!api.mcp)return
    if(name==='approve'){
      $('mcpConsent').disabled=true
      update($('mcpStatus'),t('reviewing'))
    }
    const result=await api.mcp(name,data).catch(()=>({error:'unavailable'}))
    if(result.error){scoped();update($('mcpStatus'),issue(result.error));return}
    paintConnection(result.value)
  }
  api.on('mcp-state',v=>paintConnection(v,true))
  clientCommand('status')
  $('mcpScopes').onchange=scoped
  $('mcpDevice').onchange=()=>{
    for(const box of Object.values(options))box.checked=false
    scoped()
  }
  $('mcpConsent').onclick=()=>{
    const scopes=['read','connect',...Object.keys(options).filter(k=>options[k].checked&&!options[k].disabled)]
    return clientCommand('approve',{id:$('mcpDevice').value,lang:ui.lang,minutes:Number($('mcpMinutes').value),scopes})
  }
  $('mcpRevoke').onclick=()=>clientCommand('revoke')

  const invoke=(op,value)=>api.settings?.(op,value)?.catch(()=>({error:'unavailable'}))||Promise.resolve({error:'unsupported'})
  function render(s){
    state=s
    if(!$('preferences').open)return
    const phase=s.phase||'idle',version=s.current
    const same=s.channel===$('releaseChannel').value
    const choice=same?s.candidate:null
    const working=['checking','downloading','verifying','preparing','handoff'].includes(phase)
    $('checkUpdate').disabled=working
    $('releaseChannel').disabled=working||!!s.verified
    $('checkUpdate').hidden=working||!!s.verified
    $('cancelUpdate').hidden=!['checking','downloading','verifying'].includes(phase)&&(!s.verified||working)
    update($('cancelUpdate'),t(s.verified?'discard':'cancel'))
    $('downloadUpdate').hidden=!(s.installed&&choice&&!s.verified&&phase==='available')
    $('installUpdate').hidden=!s.verified||working
    $('revealUpdate').hidden=!s.verified||working
    $('updateReview').hidden=!choice
    $('releaseStatus').dataset.state=phase
    const msg=same&&phase==='error'?issue(s.error):same?t(phase):t('idle')
    update($('releaseStatus'),msg+(phase==='available'&&!s.installed?' '+t('blocked'):''))
    update($('localVersion'),'LumaDesk '+version)
    $('lastUpdate').hidden=!s.outcome
    if(s.outcome)update($('lastUpdate'),t(s.outcome))
    $('restoreRow').hidden=!s.rollback||working||!!s.verified
    if(s.rollback)update($('rollbackUpdate'),t('restore')+' '+s.rollback+'…')
    $('releaseProgress').hidden=!choice || !['downloading','verifying'].includes(phase)
    if(!choice)return
    if(!$('releaseProgress').hidden){
      const p=$('releaseProgress').querySelector('progress')
      p.max=choice.size;p.value=s.received
      const fmt=n=>(n/1048576).toFixed(1)
      update($('releaseProgress').querySelector('span'),fmt(s.received)+' / '+fmt(choice.size)+' MiB')
    }
    update($('releaseTag'),choice.tag)
    update($('releaseSize'),choice.size.toLocaleString(ui.lang==='zh'?'zh-CN':'en-US')+' B')
    update($('signatureStatus'),t(s.verified?'inspected':'reported')+' · '+
      t(choice.signature==='ad-hoc'?'previewMac':'previewWin')+' · '+t('confirm'))
    update($('updateFile'),choice.file)
    update($('updateDigest'),'SHA-256  '+choice.sha256)
    update($('releaseNotes'),choice.notes||t('noNotes'))
  }
  async function dispatch(op){
    const current=turn
    const result=await invoke(op,$('releaseChannel').value)
    if(current!==turn||!$('preferences').open)return
    if(result.error){
      update($('releaseStatus'),issue(result.error))
      $('releaseStatus').dataset.state='error'
    }else if(result.value){
      if(op==='status')$('releaseChannel').value=result.value.channel
      render(result.value)
    }
  }
  async function permissions(probe){
    if(busy)return
    busy=true
    const at=turn
    const el=$('checkLocalPermissions')
    el.disabled=true
    el.setAttribute('aria-busy','true')
    const reply=await invoke(probe?'probe':'permissions')
    busy=false
    el.disabled=false
    el.removeAttribute('aria-busy')
    if(at!==turn || !$('preferences').open)return
    const box=$('permissionList')
    if(!reply.value){update($('permissionNote'),issue(reply.error));return}
    const d=reply.value,rows=[]
    const field=(k,v,tone='')=>{
      const row=make('div')
      row.dataset.tone=tone
      const dd=make('dd',v)
      dd.title=v
      row.append(make('dt',t(k)),dd)
      rows.push(row)
    }
    const truth=b=>b==null?'unknown':b?'granted':'denied'
    const mark=b=>b==null?'':b?'ok':'warn'
    update($('checkExplanation'),t(d.mac?'macHelp':'windowsHelp'))
    update(el,t(d.mac?'refresh':'probe'))
    field('recording',t(d.screen),['granted','sampled'].includes(d.screen)?'ok':
      ['restricted','denied','failed','partial'].includes(d.screen)?'warn':'')
    if(d.mac)field('access',t(truth(d.access)),mark(d.access))
    else{
      field('account',Number.isInteger(d.session)?'#'+d.session+' · '+t(d.elevated?'admin':'user'):t('unknown'))
      field('displays',Array.isArray(d.physical)?[d.displays,...d.physical].join(' · '):t('unknown'))
      field('firewall',Number.isInteger(d.profiles)?d.profiles+' '+t('profiles'):t('unknown'))
    }
    field('helper',t(d.input?'present':'missing'),mark(d.input))
    field('audio',t('audioHelp'))
    field('link',d.internet==null?t('unknown'):t(d.internet?'linkUp':'offline'))
    field('local',t(d.simulated?'unknown':d.lan?'lan':'none'))
    field('currentCopy',d.copy)
    box.replaceChildren(...rows)
    $('macSettings').hidden=!d.mac || d.simulated
    $('openLocalScreen').disabled=d.screen==='restricted'
    update($('permissionNote'),d.simulated?t('testCopy'):'')
  }
  function choose(tab,move=false){
    for(const item of tablist){
      const on=item===tab
      item.setAttribute('aria-selected',String(on))
      item.tabIndex=on?0:-1
      $(item.getAttribute('aria-controls')).hidden=!on
    }
    $('preferences').querySelector('.settingsBody').scrollTop=0
    $('savePreferences').hidden=tab!==$('generalTab')
    update($('exitPreferences'),t(tab===$('generalTab')?'cancel':'close'))
    if(move)tab.focus({preventScroll:true})
    if(tab===$('permissionTab'))permissions(false)
    if(tab===$('updateTab'))dispatch('status')
  }
  for(const tab of tablist){
    tab.onclick=()=>choose(tab,true)
    tab.onkeydown=event=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return
      event.preventDefault()
      const visible=tablist.filter(t=>!t.hidden)
      const i=visible.indexOf(tab),n=visible.length
      const next=event.key==='Home'?0:event.key==='End'?n-1:(i+(event.key==='ArrowRight'?1:n-1))%n
      choose(visible[next],true)
    }
  }
  $('releaseChannel').onchange=()=>{if(state)render(state)}
  for(const [id,op] of [['checkUpdate','check'],['installUpdate','install'],['downloadUpdate','download'],
    ['cancelUpdate','cancel'],['rollbackUpdate','rollback'],['revealUpdate','show']]){
    $(id).onclick=()=>dispatch(op)
  }
  $('checkLocalPermissions').onclick=()=>permissions(true)
  $('openAccessibility').onclick=()=>invoke('accessibility')
  $('openLocalScreen').onclick=()=>api.request('screen-settings')
  api.on('update-state',render)
  return {open(nextProfile){
    profile=nextProfile
    turn++
    $('mcpDevice').value=''
    for(const box of Object.values(options))box.checked=false
    $('mcpMinutes').value='15'
    paintConnection(connection)
    clientCommand('status')
    for(const item of $('preferences').querySelectorAll('[data-local]'))update(item,t(item.dataset.local))
    update($('localVersion'),'LumaDesk '+profile.version)
    describe($('releaseChannel'),t('channel'))
    describe($('releaseProgress').querySelector('progress'),t('progress'))
    $('releaseDetails').open=false
    choose($('generalTab'))
  }}
}
