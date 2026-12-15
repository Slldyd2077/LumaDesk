'use strict'

// Owner changes always go through a release and a fresh visual selection.
// A remote peer cannot request the viewer to enable the structured tools.
function agentControl({ui,api,current,select,refresh,switching,files,focus}){
  const $=id=>document.getElementById(id)
  const tr=(en,zh)=>ui.lang==='zh'?zh:en
  const viewer=$('viewer')
  const {video}=ui
  const independent=s=>s?.trusted?.origin==='agent' && !s.host
  function active(s){
    return !!s && current()===s && !s.closed && !s.host && s.online && s.selected && !s.recovering &&
      !switching() && !s.routing && !s.transition && s.ordered?.readyState==='open'
  }
  function owner(s){
    if(!active(s)||s.localOnly)return 'paused'
    if(!s.control)return 'observe'
    if(s.exclusive)return s.exclusive
    return s.agent?'visual':'human'
  }
  function frame(s){
    const m=s.metrics
    const display=m?.display
    const age=display?Math.max(0,Math.round(performance.now()-(display.last??display.at))):null
    const state=()=>{
      if(!s.online||s.closed||s.recovering)return 'offline'
      if(current()!==s||!s.selected)return 'parked'
      if(switching()||s.routing||s.transition)return 'switching'
      if(!display)return 'first'
      if(s.senderLive===false || video.paused||video.ended||s.selected.track?.muted||
         s.selected.track?.readyState!=='live'||video.srcObject!==s.selected.stream)return 'paused'
      if(m.health?.stage && Feedback.blocked.has(m.health.stage))return m.health.stage
      if(viewer.dataset.feed==='paused')return 'paused'
      if(m.health?.stage==='checking')return 'checking'
      if(age>1600 && m.health?.stage!=='still')return 'checking'
      return m.health?.stage==='still' && age>600?'still':'live'
    }
    const picture=state()
    const confirmed=['still','live'].includes(picture)
    return {sessionId:s.trusted.id,display:s.selected?.slot??null,generation:s.generation,frame:display?1+display.count:0,
      ageMs:age,state:picture,confirmed,owner:owner(s),width:confirmed?video.videoWidth:null,
      height:confirmed?video.videoHeight:null,canSend:confirmed && owner(s)==='tools' && !!s.controls?.ready() &&
        !document.querySelector('dialog[open]') && document.hasFocus() && document.visibilityState==='visible'}
  }
  function draw(){
    const s=current()
    const exclusive=independent(s) && s.exclusive
    const live=viewer.dataset.feed==='live'
    const tool=$('useTools'),watch=$('onlyObserve')
    tool.hidden=watch.hidden=!independent(s)||!s.control
    if(s?.trusted?.clientKey && !s.authorizedClient)tool.hidden=true
    LumaUI.update(tool,s?.authorizedClient?tr('Hand over to MCP','交给 MCP 工具'):tr('Hand over to tools','交给结构化工具'))
    LumaUI.update(watch,tr('Agent observation only','智能体仅观察'))
    const role=independent(s)?owner(s):(s?.localOnly?'paused':s?.agent?'visual':s?.control?'human':'observe')
    viewer.dataset.inputOwner=role
    if(s && !s.host && s.files && !s.files.ended)$('filesButton').disabled=!!exclusive
    if(!exclusive||!live)return
    const name=exclusive==='tools'?(s.authorizedClient?tr('MCP tools','MCP 控制'):tr('Agent tools','工具控制')):tr('Observing','仅观察')
    LumaUI.update($('accessText'),name)
    $('access').setAttribute('aria-label',name+tr(' · Diagnostics',' · 诊断'))
    $('resume').hidden=false
    LumaUI.update($('resume'),tr('Take over','本机接管'))
    $('resume').title=tr('Take over after a fresh picture · F6 pauses','核对新画面后接管 · F6 暂停')
    for(const id of ['type','remoteEsc','shortcuts','map'])$(id).disabled=true
    video.tabIndex=-1
  }
  function suspend(s){
    if(!s)return
    if(s.authorizedClient && s.exclusive){
      api.post('mcp-takeover',s.trusted.id)
      s.authorizedClient=null
    }
    if(s.exclusive || s.inTransfer){
      s.toolsSuspended=true
      s.files?.queue?.pauseAll()
      s.exclusive=null
      s.toolClient=null
      s.inTransfer=null
    }
    s.controllerEpoch=(s.controllerEpoch||0)+1
    s.focusRecord=null
    s.pendingOperation?.finish('unconfirmed')
  }
  async function handoff(value){
    const s=current()
    if(!independent(s)||!s.control || !active(s) || document.querySelector('dialog[open]'))return
    if($('keys').matches(':popover-open'))$('keys').hidePopover()
    const item=s.selected
    s.controls?.release()
    suspend(s)
    s.inTransfer=value
    s.exclusive=value==='human'?null:value
    s.toolsSuspended=value==='human'
    s.toolClient=value==='tools'?s.authorizedClient||'window':null
    item.agent=value!=='human'
    s.agent=item.agent
    ui.feed('waiting')
    await select(item,false)
    if(s!==current() || s.closed || s.selected!==item)return
    s.inTransfer=null
    draw()
  }
  function loseFocus(){
    const s=current()
    if(!independent(s) || !s.exclusive)return
    s.localOnly=true
    suspend(s)
    s.controls?.local(true)
    draw()
  }
  window.addEventListener('blur',loseFocus)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)loseFocus()})
  $('useTools').onclick=e=>{if(e.isTrusted)handoff('tools')}
  $('onlyObserve').onclick=e=>{if(e.isTrusted)handoff('observe')}
  const target=(s,a)=>active(s)&&s.trusted?.id===a.sessionId && s.selected?.slot===a.display && s.generation===a.generation
  function waitFrame(s,a){
    const immediate=frame(s)
    if(immediate.frame>a.afterFrame && immediate.confirmed)return Promise.resolve(immediate)
    const epoch=s.controllerEpoch
    return new Promise(resolve=>{
      let handle,ended=false
      function finish(result){
        if(ended)return
        ended=true
        clearTimeout(timer)
        clearInterval(check)
        if(handle!==undefined)video.cancelVideoFrameCallback(handle)
        resolve(result)
      }
      const valid=()=>target(s,a)&&epoch===s.controllerEpoch
      const check=setInterval(()=>{if(!valid())finish({error:'switched'})},150)
      const timer=setTimeout(()=>finish({error:valid()?'timeout':'switched'}),a.timeoutMs||4500)
      const read=()=>{
        if(!valid())return finish({error:'switched'})
        const sample=frame(s)
        if(sample.frame>a.afterFrame && sample.confirmed)return finish(sample)
        handle=video.requestVideoFrameCallback(read)
      }
      handle=video.requestVideoFrameCallback(read)
      if(immediate.ageMs>500)refresh(false)
    })
  }
  async function execute(s,data){
    const {name,args:a,client}=data
    if(!independent(s)||s.closed||s.trusted.id!==a.sessionId)return {error:'expired'}
    if(name==='get_diagnostics')return s.history?.samples.at(-1)||{pending:true}
    const info=frame(s)
    if(name==='get_session_status')return {...info,active:!!active(s),deviceId:s.trusted.device,
      name:s.label,task:s.selected?.task||'',platform:s.remote,control:s.control,
      files:s.files?.ended?'unavailable':s.files?.transfer?'transfer':s.files?'find':'off',
      localFolder:!!s.files?.token,peerVersion:s.hostVersion}
    if(name==='get_frame_status')return info
    if(!target(s,a))return {error:'switched'}
    if(name==='wait_for_frame')return waitFrame(s,a)
    const statusOnly=name==='get_transfer_status'
    if(!statusOnly && (s.toolsSuspended||s.localOnly))return {error:'paused'}
    if(!statusOnly && (s.exclusive!=='tools'||s.toolClient!==client))return {error:'owner'}
    if(!statusOnly && (!info.canSend||document.querySelector('dialog[open]')||
       $('keys').matches(':popover-open')))return {error:'frame'}
    const epoch=s.controllerEpoch
    const valid=()=>target(s,a) && epoch===s.controllerEpoch &&
      (statusOnly||s.exclusive==='tools' && s.toolClient===client && frame(s).canSend) &&
      Date.now()<data.deadline && (!data.guarded||data.live?.())
    if(!valid())return {error:'stale'}
    if(['get_foreground_application','get_focused_control','send_text','send_shortcut'].includes(name))
      return focus(s,data,valid)
    return files.tool(s,data,valid)
  }
  return {execute,frame,waitFrame,draw,suspend,handoff,owner}
}
