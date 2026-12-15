'use strict'

const $=id=>document.getElementById(id)
const api=window.deviceReview
let zh=navigator.language.startsWith('zh')
let state,busy=false
const t=(en,cn)=>zh?cn:en
const draft=[{screens:[true,false]},{screens:[true,false]}]
const make=(tag,value,cls)=>{
  const el=document.createElement(tag)
  if(value!==undefined) el.textContent=value
  if(cls) el.className=cls
  return el
}
function button(id,label,action,cls=''){
  const el=make('button',label,cls)
  el.type='button'
  el.dataset.action=id
  el.onclick=action
  return el
}
function check(id,label,checked,toggle){
  const row=make('label')
  const el=make('input')
  el.type='checkbox'
  el.dataset.test=id
  el.checked=!!checked
  el.onchange=()=>toggle(el.checked)
  row.append(el,make('span',label))
  return row
}
function status(key){
  const names={
    online:['Online','在线'],offline:['Offline','离线'],locked:['Locked','已锁定'],
    connected:['Connected','已连接'],paused:['Paused here','本机已暂停'],peerPaused:['Paused by peer','对端已暂停'],
    display:['Review displays','需重新核对屏幕'],unavailable:['Unavailable','不可用']
  }
  return make('span',t(...names[key]),'status'+(['online','connected'].includes(key)?'':' muted'))
}
function scope(row){
  const text=[row.access==='control'?t('Control','允许控制'):t('View only','仅观看'),
    row.agent?t('Agent allowed','允许智能体连接'):t('Manual only','仅普通连接'),
    row.screens.map(s=>s.name+' '+s.width+'×'+s.height).join(' / ')]
  return make('p',text.join(' · '),'scope')
}
function feedback(value,error=false){
  $('feedback').className=error?'error':''
  $('feedback').textContent=value
}
async function act(side,op,extra={},agent=false){
  if (busy) return
  busy=true
  try {
    const result=await api[agent?'agent':'owner'](side,{op,...extra})
    if (!result.error && op==='invite') draft[side]={screens:[true,false]}
    if (result.state) render(result.state)
    if (result.error) {
      const messages={
        offline:['The other device is offline. Retry after it returns.','设备离线，恢复后请重新连接。'],
        locked:['Unlock the simulated device to continue.','请先解锁模拟设备。'],
        expired:['This request ended. Start again.','本次请求已失效，请重新发起。'],
        paused:['Resume this pairing on the device that paused it.','请在暂停授权的设备上恢复。'],
        scope:['Choose at least one screen.','请至少选择一块屏幕。'],
        agent:['This pairing does not permit that agent request.','此授权不允许该智能体操作。']
      }
      feedback(t(...(messages[result.error]||['Action denied. Check the device and scope.','操作未获允许，请核对设备和权限。'])),true)
      return
    }
    const resultText={
      approve:state.pairing?t('Waiting for the other owner.','已确认，等待另一方批准。'):t('Paired. No session is active.','配对完成，尚未连接。'),
      stop:t('Stopped and paused by the host.','共享端已停止并暂停授权。'),
      connect:t('Connected with fresh session keys.','已使用新的会话密钥连接。'),
      restart:t('Simulated restart complete. No automatic reconnection.','已模拟重启，不会自动连接。'),
      revoke:t('Revoked locally. An offline peer will learn on return.','本机已撤销，离线的对端会在恢复后同步。'),
      sample:t('Delivered to the synthetic display only.','已写入模拟画面。'),
      disconnect:t('Disconnected. Pairing retained.','已断开，保留了配对。'),
      cancel:t('Pairing canceled. No access granted.','已取消配对，未授予访问权限。')
    }
    feedback(resultText[op]||'')
  } catch { feedback(t('Simulator unavailable.','模拟器不可用。'),true) }
  finally { busy=false }
}
function setup(i,device){
  const d=draft[i],box=make('section')
  const screens=make('fieldset')
  screens.append(make('legend',t('Share from this device','从这台设备共享')))
  const go=button('invite',t('Create pairing offer','发起长期配对'),()=>act(i,'invite',{
    screens:d.screens.flatMap((on,n)=>on?[n]:[]),control:!!d.control,agent:!!d.agent
  }),'primary')
  const validate=()=>{go.disabled=!d.screens.some(Boolean)}
  device.screens.forEach((name,n)=>screens.append(check('screen-'+n,name,d.screens[n],on=>{
    d.screens[n]=on
    validate()
  })))
  validate()
  box.append(screens,
    check('control',t('Allow control instead of view only','允许键鼠控制，默认仅观看'),d.control,v=>{d.control=v}),
    check('agent',t('Also allow agent connections','另外允许智能体连接'),d.agent,v=>{d.agent=v}),
    make('p',t('Future connections need no further approval. File access stays off.',
      '配对后再次连接无需逐次批准。文件权限保持关闭。'),'warning'),go)
  return box
}
function pairing(i,p){
  const box=make('section',undefined,'proof')
  const cancel=button('cancel',t('Cancel pairing','取消配对'),()=>act(i,'cancel'))
  if (!p.code) {
    box.append(make('h3',t('Waiting for a request','等待对端请求')),
      make('p',t('Use the other panel to request pairing. Offer valid for five minutes.',
        '在另一端点击「请求配对」。邀请五分钟内有效。')),cancel)
    return box
  }
  box.append(make('h3',p.viewer.name+' → '+p.host.name),scope(p),
    make('p',t('Compare both codes and fingerprints','请核对两端的数字与设备指纹')),
    make('div',p.code,'code'))
  for(const k of ['viewer','host']) box.append(make('div',p[k].name+' · '+p[k].fingerprint,'fingerprint'))
  box.append(make('p',t('The grant remains valid until paused or revoked. No files are shared.',
    '配对长期有效，可随时暂停或撤销。不会共享文件。'),'warning'))
  const actions=make('div',undefined,'actions')
  if(!p.approved) {
    const approve=button('approve',t('Approve long-term pairing','批准长期配对'),()=>{
      if (!approve.disabled) act(i,'approve',{compared:true,code:p.code})
    },'primary')
    approve.disabled=true
    box.append(check('compare',t('I verified the code, direction and scope','我已核对数字、方向与权限'),false,v=>{approve.disabled=!v}))
    actions.append(approve)
  } else box.append(make('p',t('Approved here. Waiting for the other owner.','本端已批准，等待另一方。')))
  actions.append(cancel)
  box.append(actions)
  return box
}
function revoke(i,row){
  $('heading').textContent=t('Revoke this pairing?','撤销这组配对？')
  $('warning').textContent=row.viewer.name+' → '+row.host.name+' · '+
    t('Stop the session now. Future access requires a new pairing.','立即停止对应会话。再次连接需要重新配对。')
  $('keep').textContent=t('Keep','保留')
  $('remove').textContent=t('Revoke','确认撤销')
  $('keep').onclick=()=>$('confirm').close()
  $('remove').onclick=()=>{ $('confirm').close(); act(i,'revoke',{id:row.id}) }
  $('confirm').showModal()
}
function card(i,row,session){
  const viewer=row.role==='viewer'
  const peer=viewer?row.host:row.viewer
  const box=make('section',undefined,'grant')
  box.dataset.role=row.role
  const line=make('div',undefined,'line')
  line.append(make('h3',row.viewer.name+' → '+row.host.name),status(row.status))
  const actions=make('div',undefined,'actions')
  const id=row.id
  const date=n=>new Date(n).toLocaleString(zh?'zh-CN':'en-US')
  box.append(line,scope(row),make('div',peer.name+' · '+peer.fingerprint,'fingerprint'),
    make('small',t('Paired ','配对时间 ')+date(row.pairedAt)+(row.lastConnected?t(' · Last connection ',' · 最近连接 ')+date(row.lastConnected):'')))
  if(viewer && row.status==='online' && !state.inSession && !state.pairing){
    actions.append(button('connect',t('Connect','一键连接'),()=>act(i,'connect',{id}),'primary'))
    if(row.agent) actions.append(button('agent',t('Connect as agent','智能体连接'),()=>act(i,'connect',{id},true),'agent'))
  }
  if(session?.id===id){
    const {origin,epoch,screen,value}=session
    const agent=origin==='agent'
    const label=row.screens[screen].name+' · '+(agent?t('Agent','智能体'):t('Manual','普通连接'))
    box.append(make('h3',label),make('div',value||t('Empty test display','模拟屏幕，暂未写入'),'sample'))
    if(viewer) {
      if (row.screens.length>1) {
        const switcher=make('div',undefined,'actions')
        row.screens.forEach(({name},target)=>{
          const option=button('display-'+target,name,()=>act(i,'select',{id,epoch,screen,target},agent))
          option.disabled=screen===target
          switcher.append(option)
        })
        box.append(switcher)
      }
      if(row.access==='control'){
        const area=make('textarea')
        area.placeholder=t('Test text only','仅限测试文本')
        area.setAttribute('aria-label',area.placeholder)
        area.maxLength=256
        area.value=draft[i].messages?.[screen]||''
        area.oninput=()=>{(draft[i].messages ||= {})[screen]=area.value}
        box.append(area,button('sample',t('Send test text','发送测试文本'),()=>act(i,'sample',{id,epoch,screen,value:area.value},agent),'agent'))
      }
      actions.append(button('disconnect',t('Disconnect','断开'),()=>act(i,'disconnect',{id,epoch},agent),'primary'))
    } else actions.append(button('stop',t('Stop and pause access','停止并暂停授权'),()=>act(i,'stop',{id,epoch}),'danger'))
  }
  if (!row.paused && (viewer || session?.id!==id)) actions.append(button('pause',t('Pause','暂停'),()=>act(i,'pause',{id})))
  else if(row.paused && !state.inSession && !state.pairing) actions.append(button('resume',t('Resume pairing','恢复配对'),()=>act(i,'resume',{id})))
  actions.append(button('revoke',t('Revoke','撤销'),()=>revoke(i,row),'danger'))
  box.append(actions)
  return box
}
function panel(device,i){
  const box=make('article')
  box.dataset.device=device.platform
  box.setAttribute('aria-label',device.name)
  const machine=make('div',undefined,'machine')
  const icon=make('span',undefined,'icon')
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('viewBox','0 0 28 28')
  svg.setAttribute('aria-hidden','true')
  const path=document.createElementNS(svg.namespaceURI,'path')
  path.setAttribute('d',i===0?'M4 20V6h20v14zM1 23h26':'M2 19V4h24v15zM14 19v5m-6 0h12')
  svg.append(path)
  icon.append(svg)
  const name=make('div')
  name.append(make('h2',device.name),make('small',device.platform==='win32'?'Windows':'macOS'))
  machine.append(icon,name,status(device.locked?'locked':device.online?'online':'offline'))
  const tools=make('div',undefined,'toolbar')
  tools.append(button('online',device.online?t('Go offline','模拟离线'):t('Go online','恢复在线'),()=>act(i,'online')),
    button('locked',device.locked?t('Unlock','模拟解锁'):t('Lock','模拟锁屏'),()=>act(i,'locked')),
    button('restart',t('Restart simulation','模拟重启'),()=>act(i,'restart')))
  box.append(machine,tools)
  if(device.locked) {
    box.append(make('p',t('Locked. Connections are blocked.','模拟设备已锁定，不能连接。')))
    return box
  }
  if(device.pending) box.append(pairing(i,device.pending))
  else if(device.invited) box.append(make('h3',t('Pair with ','配对对象 ')+state.devices[1-i].name),
    make('p',t('The test invitation is already here. Compare the details before approving.','模拟邀请已送达。请核对详情后再批准。')),
    button('request',t('Request pairing','请求配对'),()=>act(i,'request'),'primary'))
  for (const row of device.grants) box.append(card(i,row,device.session))
  if(!state.pairing && !state.inSession && state.devices.every(d=>d.online && !d.locked)) {
    const existing=device.grants.some(g=>g.role==='host')
    if(!existing) box.append(setup(i,device))
  }
  if (!device.online) box.append(make('p',t('Offline. Reconnect manually when online.','设备离线，恢复后可手动连接。')))
  return box
}
function render(next){
  if (state?.devices[0].session?.epoch!==next.devices[0].session?.epoch) {
    for (const d of draft) delete d.messages
  }
  state=next
  document.documentElement.lang=zh?'zh-CN':'en'
  $('language').textContent=zh?'English':'中文'
  $('badge').textContent=t('Simulation','模拟设备')
  $('title').textContent=t('Paired devices','已配对设备')
  $('intro').textContent=t('Try both sides of a pairing. Nothing here can control a real computer.',
    '在同一窗口模拟两台电脑。这里的操作不会控制任何真实设备。')
  $('limit').textContent=t('Simulated restarts preserve the pairing. Closing this lab erases it. One-time invitations in LumaDesk still require the host to approve each session.',
    '模拟重启会保留配对，关闭本演示会清空配对。LumaDesk 原有的一次性邀请仍由被控人逐次批准。')
  const current=next.inSession?3:next.pairing?next.devices.every(d=>d.pending?.code)?1:0:next.devices.some(d=>d.grants.length)?2:0
  $('steps').replaceChildren(...[t('Offer','发起配对'),t('Check both sides','双方核对'),t('Connect','一键连接'),t('Session','已连接')].map((word,i)=>{
    const el=make('span',undefined,i===current?'now':'')
    el.append(make('b',String(i+1)),word)
    return el
  }))
  const focus=document.activeElement
  const side=focus?.closest('article')?.dataset.device
  const action=focus?.dataset.action
  $('devices').replaceChildren(...next.devices.map(panel))
  if (side && action) {
    const target=Array.from(document.querySelectorAll('article button')).find(el=>el.dataset.action===action &&
      el.closest('article').dataset.device===side && !el.disabled)
    target?.focus({preventScroll:true})
  }
}
$('language').onclick=()=>{zh=!zh;feedback('');render(state)}
api.read().then(r=>render(r.state))
// No background polling. Expiry only invalidates a pending negotiation.
setInterval(async()=>{
  const expired=state?.devices.some(d=>d.pending && d.pending.expires<=Date.now())
  if(!busy && expired) {render((await api.read()).state); feedback(t('Offer expired.','邀请已过期。'),true)}
},1000)
