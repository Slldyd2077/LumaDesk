'use strict'

function createDiagnostics(ui, api, actions) {
  const $ = id => document.getElementById(id)
  const t = (en,zh) => ui.lang === 'zh' ? zh : en
  let current, recent
  const views=displayPanel(ui,actions.display)
  const {icon,element,update}=LumaUI
  const groups=[
    {head:['Source & encoding','采集与编码'],icon:'monitor',rows:[0,1,2,5,6,7]},
    {head:['Network & buffering','网络与缓冲'],icon:'pulse',rows:[3,4,8,9,10,11,23,25]},
    {head:['Decode & display','解码与显示'],icon:'quality',rows:[12,13,14,15,16,17,32,33]},
    {head:['Timing & input','反馈与输入'],icon:'pointer',rows:[18,19,20,21,22,24,26,27,28,29,30,31]}
  ]
  const sections=[]
  let saving=false
  function ensureSections() {
    if (!sections.length) {
      for(const group of groups) {
        const block=element('section')
        const title=element('h3')
        const text=element('span')
        title.append(icon(group.icon,16),text)
        const list=element('dl')
        block.append(title,list)
        $('readings').append(block)
        sections.push({list,text,...group})
      }
    }
    for(const part of sections) update(part.text,t(...part.head))
  }
  const fmt = (n, unit = '') => Number.isFinite(n) ? n.toFixed(n % 1 ? 1 : 0) + unit : '—'
  const tw = (a,b) => a && b ? a + ' × ' + b : '—'
  const reason = r => {
    const values = {
      cpu:['CPU','CPU'],bandwidth:['Bandwidth','带宽'],other:['Other','其他'],none:['None','无'],
      loss:['Packet loss','丢包'],queue:['Send queue','发送排队'],encode:['Encoding','编码'],
      recover:['Recovering','逐步恢复'],startup:['Start','初始值'],user:['Custom','自定义'],
      still:['Still desktop','静止桌面'], 'motion-budget':['Limited CPU · motion','低配置动态画面'],
      activity:['Active input','动态操作'],preview:['Preview','预览'],steady:['Stable','保持']
    }
    return values[r] ? t(...values[r]) : '—'
  }
  const accel = (v,name) => [name, v === true ? t('hardware','硬件') : v === false ? t('software','软件') : ''].filter(Boolean).join(' · ') || '—'
  function row(title, value, index) {
    const id='perf-'+index
    let line = $(id)
    if (!line) {
      line = document.createElement('div')
      line.id = id
      line.append(document.createElement('dt'), document.createElement('dd'))
      sections.find(group=>group.rows.includes(index)).list.append(line)
    }
    if (line.firstChild.textContent !== title) line.firstChild.textContent = title
    if (line.lastChild.textContent !== value) line.lastChild.textContent = value
  }
  function render() {
    if (!$('diagnostics').open || !recent) return
    const a = recent.samples.at(-1) || {}
    const ms = n => fmt(n,' ms')
    const fps = n => fmt(n,' fps')
    const pair = (x,y) => x + ' / ' + y
    const version = (os,v) => (os === 'darwin' ? 'Mac' : os === 'win32' ? 'Windows' : '—') + ' ' + (v || '—')
    ensureSections()
    update($('linkVersions'),version(recent.viewerOS,recent.viewer) + ' → ' + version(recent.hostOS,recent.host))
    const received=tw(a.receivedWidth,a.receivedHeight)
    const source=tw(a.sourceWidth,a.sourceHeight)
    const sizes=source!==received && source!=='—'?source+' → '+received:received
    update($('linkSummary'),recent.samples.length ? [a.route,a.codec,sizes].filter(Boolean).join(' · ')
      : current ? t('Waiting for a sample…','等待采样…') : t('No samples','暂无样本'))
    update($('vFps'),fps(a.presentedFps))
    update($('vRtt'),ms(a.networkRttMs))
    update($('vRate'),fmt(a.receiveMbps,' Mbps'))
    const windowStates = {
      desktop:t('Desktop or taskbar','桌面或任务栏'),explorer:t('File Explorer on this display','当前屏幕的资源管理器'),
      window:t('App window on this display','当前屏幕的应用窗口'),elsewhere:t('Window on another display','前台窗口位于其他屏幕'),
      minimized:t('Minimized','已最小化')
    }
    update($('foregroundInfo'),current?.remote === 'win32' ?
      t('Foreground · ','前台窗口 · ') + (Object.hasOwn(windowStates,current.focusState) ? windowStates[current.focusState] : '—') : '')
    const stateName={
      first:['First frame pending','等待首帧'],live:['Live','实时画面'],still:['Still','静止画面'],
      encoding:['Encoding stalled','编码停滞'],receiving:['Reception stalled','接收停滞'],
      decoding:['Decoding stalled','解码停滞'],rendering:['Presentation stalled','呈现停滞'],
      paused:['Playback paused','画面暂停'],offline:['Interrupted','网络中断'],switching:['Switching','切换中'],
      checking:['Checking frame','正在核验画面'],initiated:['Initiated','已发起'],sent:['Sent','已发送'],
      received:['Peer received','对端已接收'],posted:['Posted to OS','系统已投递'],
      'focus-blocked':['Focus blocked','焦点不符，未投递'],failed:['Failed','失败'],unconfirmed:['Unconfirmed','无法确认']
    }
    const label=k=>Object.hasOwn(stateName,k)?t(...stateName[k]):'—'
    const entries = [
      ['Capture size · FPS','采集尺寸 · 帧率',tw(a.sourceWidth,a.sourceHeight)+' · '+fps(a.sourceFps)],
      ['Encode size · FPS','编码尺寸 · 帧率',tw(a.encodedWidth,a.encodedHeight)+' · '+fps(a.encodedFps)],
      ['Encode · per frame','编码 · 每帧',accel(a.hardwareEncode,a.encoder)+' · '+ms(a.encodeMs)],
      ['Send FPS · bitrate','发送帧率 · 码率',fps(a.sentFps)+' · '+fmt(a.sendMbps,' Mbps')],
      ['Send queue · per packet','发送排队 · 每包',ms(a.sendQueueMs)],
      ['Limit · adjustment','受限因素 · 调整原因',pair(reason(a.reason),reason(a.adjustment))],
      ['Target FPS · ceiling','目标帧率 · 码率上限',fps(a.fpsCap)+' · '+fmt(a.rateCapMbps,' Mbps')],
      ['Scale divisor · level','缩放除数 · 档位',pair(fmt(a.scale),fmt(a.level))],
      ['Network RTT · jitter','网络 RTT · 抖动',pair(ms(a.networkRttMs),ms(a.jitterMs))],
      ['Lost packets · loss','丢包数 · 丢包率',pair(fmt(a.lostPackets),fmt(a.packetLossPct,'%'))],
      ['Received FPS · bitrate','接收帧率 · 码率',fps(a.receiveFps)+' · '+fmt(a.receiveMbps,' Mbps')],
      ['Jitter buffer · target','抖动缓冲 · 目标',pair(ms(a.bufferMs),ms(a.bufferTargetMs))],
      ['Decode · per frame','解码 · 每帧',accel(a.hardwareDecode,a.decoder)+' · '+ms(a.decodeMs)],
      ['Decoded size · FPS','解码尺寸 · 帧率',tw(a.receivedWidth,a.receivedHeight)+' · '+fps(a.decodedFps)],
      ['Received to decoded','收包至解码完成',ms(a.processingMs)],
      ['Presented · frame gap max','呈现帧率 · 最大帧间隔',pair(fps(a.presentedFps),ms(a.maxFrameGapMs))],
      ['RTP drops · player drops','接收端丢帧 · 播放器丢帧',pair(fmt(a.decoderDrops),fmt(a.playbackDrops))],
      ['Freezes · duration','冻结次数 · 时长',pair(fmt(a.freezes),ms(a.freezeMs))],
      ['Capture to display estimate','采集至预计显示',ms(a.captureToDisplayMs)],
      ['Receive to display estimate','接收至预计显示',ms(a.receiveToDisplayMs)],
      ['Compositor to display','合成至预计显示',ms(a.compositorMs)],
      ['Input round trip · helper','输入回执往返 · 助手耗时',pair(ms(a.inputAckMs),ms(a.inputQueueMs))],
      ['Input to next frame','输入后下一帧',ms(a.nextFrameMs)],
      ['Playout request','播放请求',a.fastPlayout === true ? t('Low latency','低延迟') :
        a.fastPlayout === false ? t('Standard','标准') : '—'],
      ['Elapsed · samples','已用时间 · 样本数',fmt(a.ageMs/1000,' s')+' · '+recent.samples.length],
      ['Encoder target · estimate','编码目标 · 带宽估计',pair(fmt(a.targetMbps,' Mbps'),fmt(a.availableMbps,' Mbps'))],
      ['Local dispatch · send','本地处理 · 发送',pair(ms(a.localInputMs),ms(a.dataSendMs))],
      ['Peer receipt RTT','接收回执往返',ms(a.inputReceiveAckMs)],
      ['Native processing','原生助手处理',ms(a.nativeMs)],
      ['Last sampled action','最近采样操作',label(a.inputState)],
      ['New frame after input','输入后已见新帧',a.frameAfterInput==null?'—':a.frameAfterInput?t('Yes','是'):t('Not observed','未观察到')],
      ['Application result','应用结果',a.inputState?t('Check in app','需在目标应用核验'):'—'],
      ['Picture · current freeze','画面 · 当前停滞',pair(label(a.frameState),ms(a.freezeCurrentMs))],
      ['Frame gap p50 / p95 / p99','帧间隔 P50 / P95 / P99',[a.gapP50Ms,a.gapP95Ms,a.gapP99Ms].map(ms).join(' / ')]
    ]
    entries.forEach(([en,zh,value],i) => row(t(en,zh),value,i))
    const changes = []
    for (let i = recent.samples.length-1; i>0 && changes.length<5; i--) {
      const [x,y] = [recent.samples[i-1],recent.samples[i]]
      if (!x.receivedWidth || !y.receivedWidth || (x.receivedWidth === y.receivedWidth && x.receivedHeight === y.receivedHeight)) continue
      changes.push(fmt(y.ageMs/1000,'s')+' · '+tw(x.receivedWidth,x.receivedHeight)+' → '+
        tw(y.receivedWidth,y.receivedHeight)+' · '+reason(y.reason)+' / '+reason(y.adjustment))
    }
    update($('sizeHistory'),changes.join('\n') || t('No resolution changes recorded.','暂未记录到分辨率变化。'))
    $('saveStats').disabled = saving || !recent.samples.length
  }
  function show(event) {
    if (!recent) return
    views.show(current,event===true)
    if (current) actions.local(true)
    $('diagnosticLimits').hidden = !current?.diagnostics
    $('limitMbps').value = current?.selected?.profile?.mbps || ''
    $('limitFps').value = current?.selected?.profile?.fps || ''
    $('diagMessage').textContent = ''
    $('diagnostics').showModal()
    $('diagnostics').querySelector('.perfBody').scrollTop=0
    render()
  }
  $('access').onclick = $('stats').onclick = $('lastDiagnostics').onclick = show
  $('saveStats').onclick = async () => {
    if (saving || !recent?.samples.length) return
    const selected=recent
    saving=$('saveStats').disabled=true
    $('diagMessage').textContent=t('Saving…','正在保存…')
    const result = await api.request('save-stats', VideoStats.report(selected)).catch(() => 'error')
    saving=false
    $('saveStats').disabled=!recent?.samples.length
    if (selected!==recent || !$('diagnostics').open) return
    $('diagMessage').textContent = result === 'saved' ? t('Saved.','已保存。') :
      result === 'error' ? t('Could not save the report.','报告保存失败。') : ''
  }
  $('diagnosticLimits').onsubmit = event => {
    event.preventDefault()
    const mbps = Number($('limitMbps').value) || null
    const fps = Number($('limitFps').value) || null
    if (!current?.selected || !current.diagnostics || current.ordered.readyState !== 'open') return
    try {
      current.ordered.send(JSON.stringify({type:'profile',mbps,fps,generation:current.generation,slot:current.selected.slot}))
    } catch {
      $('diagMessage').textContent=t('Request failed. Check the connection.','请求未送达，请检查连接。')
      return
    }
    current.selected.profile = {mbps,fps}
    if(current.measures && actions.display){
      const next=DisplayProfile.parse({...current.selected.view,mbps,fps,preset:'custom'})
      actions.display(current,current.selected,next,!!current.selected.loupe,true)
    }
    $('diagMessage').textContent = t('Requested. The next samples show the applied limits.','已请求调整，后续样本会显示生效的上限。')
  }
  return {
    openPicture:()=>show(true),
    start(s) {
      current = s
      recent = { viewer:s.version,host:s.hostVersion,viewerOS:api.platform,hostOS:s.remote,samples:[] }
      s.history = recent
      $('lastDiagnostics').hidden = true
    },
    sample(s,readings) {
      if (current !== s || !recent) return
      recent.samples.push(VideoStats.clean(readings))
      if (recent.samples.length > 120) recent.samples.shift()
      render()
    },
    end(s) {
      if (s !== current) return
      current = null
      if ($('diagnostics').open) $('diagnostics').close()
      $('lastDiagnostics').hidden = !recent?.samples.length
    }
  }
}
