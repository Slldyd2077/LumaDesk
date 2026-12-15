'use strict'

function createDeviceUI(ui,api,actions) {
  const $=id=>document.getElementById(id)
  const {element:make,update,icon,describe}=LumaUI
  const t=key=>DeviceView.text(key,ui.lang)
  const error=key=>DeviceView.text(key,ui.lang,true)
  const tr=(en,zh)=>ui.lang==='zh'?zh:en
  const settingsPanel=maintenancePanel(ui,api)
  const model=new Map(),nodes=new Map(),quick=new Map()
  let profile={prefs:{list:false,sort:'custom',background:false}},temporary=false,selected,context
  let state='home',lang='',order=[]
  const sys=row=>row.platform==='darwin'?'macOS':'Windows'
  const identity=r=>r.name+' · '+r.fingerprint
  const status=r=>t(({network:'localDown',display:'changed'})[r.status]||r.status)
  const time=n=>n?new Date(n).toLocaleString(ui.lang==='zh'?'zh-CN':'en-US',{
    year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}):t('never')
  const shortTime=n=>{
    if(!n)return t('never')
    const d=new Date(n)
    return d.toDateString()===new Date().toDateString()?
      d.toLocaleTimeString(ui.lang==='zh'?'zh-CN':'en-GB',{hour:'2-digit',minute:'2-digit',hour12:false}):
      [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('.')
  }
  const route=v=>v==='lan'||!v||v.startsWith('ws:')?t('lan'):v+' · '+t('public')
  const service=s=>s.startsWith('ws:')?'lan':s
  const scope=rights=>rights ? [rights.control?t('access'):t('view'),rights.agent?t('independent'):'',
    Inspection.describe(rights.inspection,ui.lang==='zh'),
    rights.clipboard?Exchange.label(rights.clipboard.mode,ui.lang==='zh'):'',
    rights.find?(rights.transfer?t('sendFiles'):t('searchFiles'))+' · '+rights.folder:''].filter(Boolean).join(' · '):t('none')
  const fail=e=>e?.message||'unavailable'
  const call=async(op,params)=>{
    const reply=await api.device(op,params)
    if(!reply||reply.error)throw Error(reply?.error||'unavailable')
    return reply.value
  }
  const message=(e,where)=>where?update($(where),error(fail(e))):ui.notice(error(fail(e)))
  function act(id,callback,where) {
    $(id).onclick=async ev=>{
      const button=ev.currentTarget
      if(button.hasAttribute('aria-busy'))return
      button.setAttribute('aria-busy','true')
      try{await callback(ev)}catch(e){message(e,where)}
      finally{button.removeAttribute('aria-busy')}
    }
  }
  function names(){
    document.querySelectorAll('[data-d]').forEach(node=>update(node,t(node.dataset.d)))
    describe($('newDevice'),t(model.size?'pair':'add'))
    update($('newDevice').querySelector('span'),t(model.size?'pair':'add'))
    describe($('toLibrary'),t('mine'))
    describe($('devicePreferences'),t('settings'))
    describe($('orderDevices'),t('sort'))
    describe($('filterDevices'),t('search'))
    $('filterDevices').placeholder=t('search')
    $('orderDevices').value=profile.prefs.sort
    const list=profile.prefs.list
    $('deviceHome').classList.toggle('compact',list)
    describe($('listDevices'),t(list?'grid':'list'))
    $('listDevices').setAttribute('aria-pressed',String(list))
    if($('listDevices').dataset.mode!==String(list)){
      $('listDevices').dataset.mode=String(list)
      $('listDevices').replaceChildren(icon(list?'grid':'list'))
    }
    if(context){
      update($('pairStage'),t(context.review?'compare':'setup'))
      update($('pairService'),route(context.server))
      if(context.review)renderReview(context.review)
    }
  }
  function showHome(){
    $('deviceHome').hidden=state!=='home' || !model.size || temporary
    $('home').hidden=state!=='home' || !$('deviceHome').hidden
    $('toLibrary').hidden=state!=='home'||!model.size||!temporary
    $('newDevice').hidden=state!=='home'||!$('toLibrary').hidden
    $('devicePreferences').hidden=state!=='home'
    $('pairPage').hidden=state!=='enrolling'
    $('top').classList.toggle('hasDevices',!!model.size)
    $('deviceSwitcher').hidden=!model.size
  }
  function scene(next){
    const before=state
    state=next
    api.post('scene',{state,lang:ui.lang})
    if(next==='home' && before!=='home')temporary=false
    if(next!=='home')for(const id of ['deviceInfo','pairStart','preferences'])if($(id).open)$(id).close()
    showHome()
    if(lang!==ui.lang){
      lang=ui.lang;names()
      for(const r of model.values())paint(r)
      filter();renderStatus()
    }
    if(next==='home' && model.size && before!=='home')$('filterDevices').focus({preventScroll:true})
  }
  function renderStatus(){
    const rows=[...model.values()]
    const count=rows.filter(r=>r.online && !r.revoked).length
    update($('onlineCount'),count+' / '+rows.length+' '+t('on'))
    const issue=profile.err||rows.find(r=>['network','service'].includes(r.status))?.status
    const help=issue?error(issue):''
    update($('libraryState'),help)
    $('libraryState').title=help
    $('deviceFault').hidden=!profile.err
    if(profile.err)update($('deviceFault'),error(profile.err))
  }
  function filter(){
    const query=$('filterDevices').value.trim().toLowerCase()
    let pinned=0,normal=0
    for(const r of model.values()){
      const node=nodes.get(r.id)
      if(!node)continue
      const show=[r.name,r.original,sys(r),r.fingerprint].join(' ').toLowerCase().includes(query)
      node.el.hidden=!show
      if(show)r.pinned?pinned++:normal++
    }
    $('favorites').hidden=!pinned
    $('collection').hidden=!normal
    $('collection').querySelector('h3').hidden=!pinned
    $('deviceEmpty').hidden=!!(pinned+normal)
  }
  function reorder(){
    const selected=profile.prefs.sort
    const keys=[...model.values()].sort((a,b)=>{
      const pin=Number(b.pinned)-Number(a.pinned)
      const choice=selected==='name'?a.name.localeCompare(b.name):selected==='recent'?b.lastConnected-a.lastConnected:
        selected==='online'?Number(b.online)-Number(a.online):0
      return pin||choice||a.order-b.order||a.id.localeCompare(b.id)
    })
    order=keys.map(r=>r.id)
    for(const r of keys){
      const list=$(r.pinned?'favoriteDevices':'savedDevices')
      list.append(nodes.get(r.id).el)
      $('activeDevices').append(quick.get(r.id).el)
    }
    filter()
  }
  function makeCard(r,compact){
    const el=make('li',undefined,'deviceRow')
    const main=make('button',undefined,'deviceBody')
    const art=make('span',undefined,'deviceIcon')
    const title=make('b'),name=make('span',undefined,'deviceName')
    const meta=make('span',undefined,'deviceMeta'),detail=make('span',undefined,'deviceDetail')
    const tag=make('span',undefined,'deviceState')
    const line=make('span',undefined,'deviceText')
    const age=make('span',undefined,'deviceTime')
    name.append(title)
    line.append(name,meta,detail)
    main.append(art,line)
    const more=make('button',undefined,'quiet iconButton deviceMore')
    more.append(icon('more'))
    const button=make('button',undefined,'primary deviceConnect')
    const connect=()=>open(r.id).catch(e=>message(e,compact?'switchMessage':'libraryState'))
    const manage=()=>inspect(r.id)
    main.onclick=()=>compact||model.get(r.id)?.canConnect||model.get(r.id)?.session ? connect():manage()
    more.onclick=manage
    button.onclick=connect
    el.dataset.device=r.id
    el.append(main,tag,age,button)
    el.append(more)
    return {el,main,art,title,meta,detail,tag,age,button,more,compact}
  }
  function paint(r){
    for(const [map,compact] of [[nodes,false],[quick,true]]){
      if(!map.has(r.id))map.set(r.id,makeCard(r,compact))
      const row=map.get(r.id)
      const {el,main,art,title,meta,detail,tag,age,button,more}=row
      if(art.dataset.type!==r.type){
        art.dataset.type=r.type
        art.replaceChildren(DeviceView.artwork(r.type))
      }
      el.dataset.status=r.status
      el.dataset.online=String(r.online && !r.revoked)
      const unique=identity(r)
      const allowed=r.revoked?t('none'):r.awaiting?t('syncHelp'):r.remote?scope(r.remote):t('incoming')
      const count=r.remote?.screens.length||0
      const displays=ui.lang==='zh'?count+' 块屏幕':count+(count===1?' display':' displays')
      update(title,r.name)
      update(tag,status(r))
      update(meta,[sys(r),displays,r.fingerprint.slice(0,9)].join(' · '))
      update(detail,r.error?error(r.error):allowed)
      detail.title=detail.textContent
      detail.classList.toggle('invalid',!!r.error)
      const when=r.online?r.lastConnected:r.lastOnline
      const moment=r.online?t('lastSession'):t('lastSeen')
      update(age,moment+' · '+shortTime(when))
      age.title=moment+' · '+time(when)
      const existing=!!r.session&&!r.hosting
      button.disabled=!(existing||r.canConnect)
      if(compact)main.disabled=button.disabled
      const name=t(existing?'switch':r.error&&r.canConnect?'retry':'connect')
      update(button,name)
      button.setAttribute('aria-busy',String(r.status==='connecting'))
      describe(main,unique+' · '+status(r)+' · '+allowed,[unique,meta.textContent,allowed].join('\n'))
      describe(button,name+' · '+unique)
      describe(more,t('more')+' · '+unique)
      el.setAttribute('aria-label',unique+' · '+status(r))
    }
  }
  function patch(id,row){
    const old=model.get(id)
    if(!row){
      for(const map of [nodes,quick]){map.get(id)?.el.remove();map.delete(id)}
      model.delete(id)
      if(selected===id)$('deviceInfo').close()
    }else{
      model.set(id,row)
      paint(row)
      if(selected===id && $('deviceInfo').open)inspectStatus(row)
    }
    // A status transition does not change DOM order, input values, selection
    // or scroll. Sort only when the user explicitly changes the list.
    if(!old||!row||old.pinned!==row.pinned||old.order!==row.order) {
      reorder();names();showHome()
    }else if(old.name!==row.name)filter()
    renderStatus()
    if(context?.saved===id && row && !row.awaiting && !row.revoked)finish(context)
  }
  async function load(){
    const snapshot=await call('list')
    profile=snapshot
    for(const row of profile.rows){model.set(row.id,row);paint(row)}
    names();reorder();renderStatus();scene(document.body.dataset.state)
    if(snapshot.err)ui.notice(error(snapshot.err))
  }
  function saveSettings(prefs,login=profile.login){
    return call('settings',{prefs,login:!!login,lang:ui.lang}).then(value=>{
      profile=value;names()
    })
  }
  $('filterDevices').oninput=filter
  $('orderDevices').onchange=async()=>{
    try{await saveSettings({...profile.prefs,sort:$('orderDevices').value});reorder()}
    catch(e){names();message(e,'libraryState')}
  }
  act('listDevices',()=>saveSettings({...profile.prefs,list:!profile.prefs.list}),'libraryState')
  act('temporaryAccess',()=>{
    temporary=true
    showHome()
    $('invite').focus()
  })
  act('toLibrary',()=>{
    temporary=false
    showHome()
    $('filterDevices').focus()
  })
  function prefill(invite){
    if(state!=='home')return ui.prefill(invite)
    if(Luma.parse(invite).pair){newPair(invite);return}
    temporary=true;showHome();ui.prefill(invite)
  }
  function renderScope(container,title,scope,name){
    const body=make('section'),heading=make('h3',title)
    const explanation=make('p',name)
    const permission=make('p',scope===null?t('none'):scopeText(scope),'allowedHere')
    body.append(heading,explanation,permission)
    container.append(body)
  }
  function scopeText(rights){
    const clip=rights.clipboard ? t('clipboardGrant')+' · '+Exchange.label(rights.clipboard.mode,ui.lang==='zh')+
      (rights.clipboard.automatic?t('clipboardAutomatic'):'')+'\n':''
    return [clip+scope(rights),rights.screens.map(x=>t('display')+' '+x.slot+(x.label?' · '+x.label:'')+
      ' · '+x.width+'×'+x.height+' · '+x.scale+'%').join('\n')].join('\n')
  }
  function inspectStatus(r){
    const text=r.status==='paused'?t(r.paused?'thisSide':'otherSide'):status(r)
    update($('deviceStatus'),text+(r.error?' · '+error(r.error):''))
    const diagnostic=$('deviceNotes')
    const capability=(!r.remote||r.revoked)?t('none'):scope(r.remote)
    update(diagnostic,[t('connectionPath')+' · '+route(r.server),t('permissions')+' · '+capability,
      t('connectionState')+' · '+text+(r.error?' · '+error(r.error):'')].join('\n'))
    const current=$('deviceScopes')
    const rightsKey=[r.id,r.revoked,ui.lang].join()
    if(current.dataset.row!==rightsKey){
      current.dataset.row=rightsKey
      current.replaceChildren()
      renderScope(current,t('toPeer'),r.revoked?null:r.remote,'')
      renderScope(current,t('toLocal'),r.revoked?null:r.local,'')
    }
    update($('pauseDevice'),t(r.paused?'resume':'pause'))
    $('pauseDevice').hidden=r.revoked
    $('revokeDevice').hidden=r.revoked
    $('recheckDevice').disabled=r.revoked
    $('rePair').hidden=!r.revoked
    $('agentConnect').disabled=!r.canConnect
    $('deviceNetwork').disabled=state!=='home'
    $('pauseDevice').disabled=r.paused && state!=='home'
    $('rePair').disabled=state!=='home'
    $('agentConnect').hidden=state!=='home'||!r.remote?.agent||r.revoked
    update($('deviceDates'),t('paired')+' · '+time(r.pairedAt)+'\n'+t('lastSession')+' · '+time(r.lastConnected)+'\n'+t('lastSeen')+' · '+time(r.lastOnline))
    update($('pinDevice'),t(r.pinned?'unpin':'pin'))
    const same=order.filter(id=>model.get(id)?.pinned===r.pinned)
    $('moveUp').disabled=profile.prefs.sort!=='custom'||same[0]===r.id
    $('moveDown').disabled=profile.prefs.sort!=='custom'||same.at(-1)===r.id
  }
  function inspect(id){
    const r=model.get(id)
    if(!r)return
    selected=id
    $('deviceIdentity').textContent=[r.original,sys(r)+' '+r.version,r.fingerprint].join(' · ')
    $('renameDevice').value=r.alias
    $('renameDevice').placeholder=r.original
    $('deviceType').value=r.type
    $('deviceInfoNote').textContent=''
    $('deviceDiag').open=!!r.error
    inspectStatus(r)
    $('deviceInfo').showModal()
    $('renameDevice').focus()
  }
  function edit(patch){return call('edit',{id:selected,patch})}
  act('saveDevice',async()=>{
    await edit({alias:$('renameDevice').value.trim(),type:$('deviceType').value})
    $('deviceInfo').close();ui.notice(t('saved'))
  },'deviceInfoNote')
  act('pinDevice',()=>edit({pinned:!model.get(selected).pinned}),'deviceInfoNote')
  async function move(step){
    const r=model.get(selected),same=order.filter(id=>model.get(id).pinned===r.pinned)
    const other=model.get(same[same.indexOf(selected)+step])
    if(!other)return
    const first=r.order
    await edit({order:other.order})
    await call('edit',{id:other.id,patch:{order:first}})
    inspectStatus(r)
  }
  act('moveUp',()=>move(-1),'deviceInfoNote')
  act('moveDown',()=>move(1),'deviceInfoNote')
  act('recheckDevice',async()=>{
    update($('deviceInfoNote'),t('checking'))
    const current=selected
    const result=await call('check',{id:current})
    if(current!==selected||!$('deviceInfo').open)return
    const label=result.status==='unknown'?t('noResponse'):t(result.status==='network'?'localDown':result.status==='display'?'changed':result.status)
    update($('deviceInfoNote'),label+(Number.isFinite(result.elapsed)?' · '+result.elapsed+' ms':''))
  },'deviceInfoNote')
  act('deviceNetwork',()=>{$('deviceInfo').close();$('network').click()})
  act('pauseDevice',async()=>{
    await call(model.get(selected).paused?'resume':'pause',{id:selected,lang:ui.lang})
    update($('deviceInfoNote'),t('saved'))
  },'deviceInfoNote')
  for(const [id,op] of [['removeDevice','remove'],['revokeDevice','revoke']])act(id,async()=>{
    const result=await call(op,{id:selected,lang:ui.lang})
    $('deviceInfo').close()
    ui.notice(t(result.cleanupPending?'cleanup':op==='remove'?'removed':'revoked'))
  },'deviceInfoNote')
  act('rePair',()=>{$('deviceInfo').close();newPair()})
  act('agentConnect',async()=>{
    const result=await window.LumaDeskAgent.connect(selected)
    if(result?.error)throw Error(result.error)
    $('deviceInfo').close()
  },'deviceInfoNote')
  act('devicePreferences',async()=>{
    const value=await call('list')
    profile=value
    $('keepOnline').checked=value.prefs.background
    $('openAtLogin').checked=value.login
    $('openAtLogin').disabled=!value.supportsLogin
    update($('loginTip'),t(value.supportsLogin?'loginTip':'loginBlocked'))
    update($('localFingerprint'),value.fingerprint||t('noIdentity'))
    update($('preferenceError'),'')
    settingsPanel.open(value)
    $('preferences').showModal()
  })
  act('savePreferences',async()=>{
    await saveSettings({...profile.prefs,background:$('keepOnline').checked},$('openAtLogin').checked)
    $('preferences').close()
    ui.notice(t('saved'))
  },'preferenceError')

  function newPair(link=''){
    $('pairLink').value=link
    update($('pairTransport'),route(ui.network().server))
    parse()
    if(!$('pairStart').open)$('pairStart').showModal()
    $('pairLink').focus()
  }
  function parse(){
    let parsed
    const value=$('pairLink').value.trim()
    try{parsed=Luma.parse(value)}catch{}
    $('pairJoin').disabled=!parsed?.pair
    $('pairLink').setAttribute('aria-invalid',String(!!value&&!parsed?.pair))
    update($('pairPreview'),parsed?.pair?route(parsed.server):value?t('invalidLink'):'')
  }
  $('pairLink').oninput=parse
  $('pairStart').onclose=()=>{$('pairLink').value=''}
  act('newDevice',()=>newPair())
  act('pairCreate',()=>{$('pairStart').close();return actions.host()})
  $('pairPaste').onsubmit=e=>{
    e.preventDefault()
    parse()
    if($('pairJoin').disabled)return
    const link=$('pairLink').value.trim()
    $('pairStart').close()
    actions.join(link)
  }
  const post=(s,step,data)=>actions.send(s,{kind:'device',step,data})
  async function begin(s){
    if(s.enrolling||s.approved||actions.current()!==s)return
    s.enrolling=true
    ui.set('enrolling')
    context={s,server:service(s.server)}
    actions.exchange.pairConsent(s.hasExchange)
    update($('pairCode'),'')
    $('pairCodePanel').hidden=true
    $('pairSetup').hidden=true
    $('pairReview').hidden=true
    $('pairNext').hidden=true
    $('pairApprove').hidden=true
    $('pairCompare').checked=false
    update($('pairNotice'),t('checking'))
    update($('pairError'),'')
    update($('pairStage'),t('setup'))
    update($('pairService'),route(s.server))
    const data=await call('begin',{host:s.host,binding:await Luma.binding(s.secret,s.nonce),server:context.server,expiresAt:s.expiresAt})
    if(context?.s!==s)return
    context.info=data
    context.inspection=Inspection.consent($('inspectGrant'),api.platform,ui.lang==='zh')
    $('pairMyName').value=data.name
    for(const id of ['pairControl','pairAgent','pairFind','pairTransfer'])$(id).checked=false
    $('pairIncoming').checked=false
    $('pairIncoming').disabled=!data.canView
    $('pairControl').disabled=!data.canControl
    $('pairFolderPath').textContent=''
    const list=$('pairScreens')
    list.replaceChildren()
    for(const d of data.screens){
      const item=make('label'),input=make('input')
      input.type='checkbox';input.value=d.slot;input.checked=d.primary
      item.append(input,icon('monitor',16),make('span',t('display')+' '+d.slot+' · '+d.label),make('small',d.width+'×'+d.height+' · '+d.scale+'%'))
      list.append(item)
    }
    $('pairSetup').hidden=false
    $('pairNext').hidden=false
    update($('pairNotice'),data.canView?'':t('blocked'))
    validate()
    $('pairMyName').focus()
    $('pairMyName').select()
  }
  act('pairInstead',async()=>{
    const s=actions.current()
    if(!s?.host||!s.canPair||s.approved||s.enrolling)return
    await actions.send(s,{kind:'device',step:'begin',inspectVersion:s.hasInspection?1:0})
    await begin(s)
  })
  const checked=()=>Array.from($('pairScreens').querySelectorAll('input:checked'),el=>Number(el.value))
  function validate(){
    const incoming=$('pairIncoming').checked
    $('pairPermissions').hidden=!incoming
    update($('pairDirection'),t(incoming?'direction':'shareOff'))
    context?.inspection?.enable(!!context?.s?.hasInspection && incoming && $('pairControl').checked)
    $('pairFind').disabled=!incoming||!$('pairControl').checked
    if($('pairFind').disabled)$('pairFind').checked=false
    $('pairStorage').hidden=!$('pairFind').checked
    if($('pairStorage').hidden)$('pairTransfer').checked=false
    const bad=incoming && (checked().length<1||checked().length>4)
    const invalid=!$('pairMyName').value.trim()||bad||($('pairFind').checked&&!context?.folder)
    $('pairNext').disabled=!!invalid
    update($('pairError'),bad?error('scope'):'')
    $('pairApprove').disabled=!$('pairCompare').checked || !!context?.proof
  }
  $('pairSetup').addEventListener('input',validate)
  $('pairCompare').onchange=validate
  act('pairIdentify',()=>call('identify'),'pairError')
  act('pairFolder',async()=>{
    const c=context
    const folder=await call('folder')
    if(c!==context || folder.canceled)return
    c.folder=folder
    $('pairFolderPath').textContent=folder.path
    $('pairTransfer').checked=false
    validate()
  },'pairError')
  function renderReview(review){
    const {peer,local,code}=review
    update($('pairCode'),code)
    $('pairCodePanel').hidden=false
    $('pairSetup').hidden=true
    $('pairNext').hidden=true
    $('pairReview').hidden=false
    $('pairApprove').hidden=false
    update($('pairStage'),t('compare'))
    const area=$('pairSummary')
    area.replaceChildren()
    for(const [item,which,from] of [[peer,'peer',local],[local,'owner',peer]]){
      renderScope(area,t(which)+' · '+item.name+' · '+sys(item)+' '+item.version,item.scope,item.fingerprint)
      area.lastChild.insertBefore(make('h4',from.name+' → '+item.name),area.lastChild.lastChild)
    }
    if(local.scope)area.append(make('p',t('warning'),'trustWarning'))
    if(local.scope?.find)area.append(make('p',context.folder.path))
    if(!context.proof)update($('pairNotice'),'')
    validate()
  }
  function review(c,value){
    if(!value||c!==context)return
    c.review=value
    renderReview(value)
    $('pairPage').querySelector('.pairContent').scrollTop=0
    $('pairCompare').focus({preventScroll:true})
  }
  act('pairNext',async()=>{
    const c=context
    if(!c?.info||c.proposed)return
    const incoming=$('pairIncoming').checked
    const data={name:$('pairMyName').value.trim(),type:'computer',incoming,slots:incoming?checked():[],
      control:incoming&&$('pairControl').checked,agent:incoming&&$('pairAgent').checked,
      find:incoming&&$('pairFind').checked,transfer:incoming&&$('pairTransfer').checked}
    if(incoming && c.s.hasExchange)data.clipboard=actions.exchange.settings('pair')
    if(incoming && c.inspection?.read())data.inspection=c.inspection.read()
    const result=await call('proposal',data)
    if(c!==context)return
    c.proposed=true
    $('pairNext').hidden=true
    $('pairSetup').hidden=true
    update($('pairNotice'),t('waitScope'))
    await post(c.s,'commitment',result.message)
    if(result.reveal)await post(c.s,'proposal',result.reveal)
  },'pairError')
  async function commit(c){
    if(c!==context || !c.proof || !c.accepted || c.s.committing)return
    c.s.committing=true
    update($('pairNotice'),t('saving'))
    try{
      const result=await call('commit')
      if(c!==context)return
      c.saved=result.id
      await post(c.s,'saved',result.receipt)
      if(c!==context)return
      if(c.peerSaved)await call('acknowledge',{id:c.saved,receipt:c.peerSaved})
      if(c!==context)return
      // A final one-use signaling record may be lost on socket shutdown.
      // The directory can recover the same signed receipt over presence.
      c.timeout=setTimeout(()=>{
        if(c!==context)return
        actions.end(c.s)
        ui.notice(t('syncHelp'))
      },11000)
      update($('pairNotice'),t('confirmed'))
      finish(c)
    } catch(e){c.s.committing=false;abortError(c.s,e)}
  }
  function finish(c){
    if(c!==context||!c.saved||!model.has(c.saved)||model.get(c.saved).awaiting||model.get(c.saved).revoked)return
    actions.end(c.s)
    ui.notice(t('success'))
  }
  function abortError(s,e){
    if(actions.current()!==s)return
    actions.end(s)
    ui.notice(error(fail(e)))
  }
  act('pairApprove',async()=>{
    const c=context
    if(!c?.review||c.proof||!$('pairCompare').checked)return
    const {id,code}=c.review
    const signed=await call('approve',{id,code,lang:ui.lang})
    if(c!==context)return
    c.proof=true
    $('pairCompare').disabled=true
    $('pairApprove').disabled=true
    update($('pairNotice'),t('waitProof'))
    await post(c.s,'proof',signed)
    await commit(c)
  },'pairError')
  async function receive(s,msg){
    const c=context
    if(!c||c.s!==s)throw Error('expired')
    try{
      if(msg.step==='commitment'){
        const reveal=await call('commitment',msg.data)
        if(reveal)await post(c.s,'proposal',reveal)
      }else if(msg.step==='proposal'){
        review(c,await call('review',msg.data))
      }else if(msg.step==='proof'){
        await call('accept',msg.data)
        c.accepted=true
        await commit(c)
      }else if(msg.step==='saved' && c.proof && c.accepted){
        c.peerSaved=msg.data
        if(c.saved)await call('acknowledge',{id:c.saved,receipt:msg.data})
        finish(c)
      }else throw Error('invalid')
    }catch(e){abortError(s,e)}
  }
  function cancelPair(){
    clearTimeout(context?.timeout)
    context=null
    $('pairCompare').disabled=false
    $('pairFolderPath').textContent=''
    $('pairMyName').value=''
    $('pairSummary').replaceChildren()
    $('pairCode').textContent=''
    call('cancel-pair').catch(()=>{})
  }
  act('pairCancel',()=>{if(context)actions.end(context.s)})
  async function open(id){
    const r=model.get(id)
    if(!r)return
    if(r.session){
      const s=actions.call(r.session)
      if(!s)return
      $('addDialog').close()
      if(s===actions.current())return ui.releaseFocus()
      return actions.select(s.lastTarget||s.surfaces[0])
    }
    if(!r.canConnect)return
    if(actions.connected()>=4)throw Error('limit')
    const result=await call('connect',{id})
    if(result?.connecting)update($('switchMessage'),t('connecting')+' · '+r.name)
  }
  function validateTrusted(ticket,msg){
    if(msg.trusted!==ticket.id||msg.platform!==ticket.platform||!msg.multi||msg.control!==ticket.scope.control ||
      !Array.isArray(msg.screens)||msg.screens.length!==ticket.scope.screens.length ||
      msg.screens.some(s=>!ticket.scope.screens.some(g=>g.slot===s.slot && g.width===s.width && g.height===s.height &&
        g.label===s.label && g.scale===s.scale)) || !!msg.folder!==ticket.scope.find ||
      (msg.folder && (msg.folder.name!==ticket.scope.folder||msg.folder.transfer!==ticket.scope.transfer)))
      throw Error('scope')
  }
  function pausedTarget(s){
    const active=actions.current()
    return !!(s.localOnly || s.recovering || s.toolsSuspended ||
      active?.localOnly || active?.recovering || active?.toolsSuspended)
  }
  const toolRequests=new Map()
  async function agent(data){
    const s=actions.call(data.id)
    if(!s || s.trusted.origin!=='agent' || s.host || !s.online)return {error:'expired'}
    const request=data
    if(data.guarded){
      const live=()=>!request.canceled && !s.closed && actions.call(request.id)===s &&
        (!request.deadline || Date.now()<request.deadline) &&
        (!request.cutoff || performance.now()<request.cutoff)
      request.live=live
      request.claim=async(phase='dispatch')=>{
        if(!live())return false
        const start=performance.now()
        const ticket=await call('claim-command',{key:request.key,id:request.id,phase}).catch(()=>false)
        if(!ticket || !Number.isFinite(ticket.deadline) || !Number.isFinite(ticket.budget))return false
        request.deadline=Math.min(request.deadline??Infinity,ticket.deadline)
        request.cutoff=Math.min(request.cutoff??Infinity,start+ticket.budget)
        return live()
      }
    }
    if(data.op==='disconnect'){
      if(request.guarded && (!await request.claim()||!request.live()))return {error:'canceled'}
      actions.end(s)
      return {disconnected:true}
    }
    if(data.op==='tool'){
      if(data.deadline<=Date.now())return {error:'stale'}
      if(data.name!=='select_display')return actions.tool(s,data)
      if(s.toolClient && s.toolClient!==data.client)return {error:'owner'}
      if(s.localOnly||s.toolsSuspended)return {error:'paused'}
      if(s.trusted.clientKey && (s.authorizedClient!==data.client ||
         (s.control && (s.exclusive!=='tools'||s.toolClient!==data.client))))return {error:'owner'}
      data={...data,op:'select',slot:data.args.display,structured:true}
    }
    if(data.op==='diagnostics')return s.history?.samples?.at(-1)||{pending:true}
    if(data.op!=='select' || document.querySelector('dialog[open]'))return {error:'busy'}
    if(pausedTarget(s))return {error:'paused'}
    const item=s.surfaces.find(x=>x.slot===data.slot)
    if(!item)return {error:'display'}
    if(s.pendingSelection)return {error:'busy'}
    if(request.guarded && (actions.current()!==s || !await request.claim() || !request.live() ||
      actions.current()!==s || pausedTarget(s)||
      document.querySelector('dialog[open]') || s.pendingSelection))return {error:'canceled'}
    if(actions.current()!==s || s.selected!==item)
      await actions.select(item,false,undefined,true,request.guarded?request:null)
    if(pausedTarget(s))return {error:'paused'}
    if(s.closed||s.selected!==item||actions.current()!==s)return {error:'busy'}
    const presented=()=>s.selected===item && actions.current()===s && $('viewer').dataset.feed==='live'
    const ready=()=>data.structured?{presented:true,display:item.slot,generation:s.generation,sessionId:s.trusted.id}:
      {presented:true,slot:item.slot}
    if(presented())return ready()
    if(s.localOnly)return {error:'paused'}
    return new Promise(resolve=>{
      const done=ok=>{
        clearTimeout(timer)
        if(s.pendingSelection===done)s.pendingSelection=null
        if(pausedTarget(s))return resolve({error:'paused'})
        resolve(ok && s.selected===item && actions.current()===s?ready():{error:'picture'})
      }
      const timer=setTimeout(()=>done(false),18500)
      s.pendingSelection=done
    })
  }
  function onDevice(data){
    const {type,id,row}=data
    if(type==='row')patch(id,row)
    if(type==='start'){
      $('addDialog').close()
      update($('switchMessage'),'')
      actions.launch(data.ticket)
    }
    if(type==='close'){
      const s=actions.call(id)
      if(s)actions.end(s,data.why)
    }
    if(type==='focus'){
      const s=actions.call(id)
      if(s && actions.current()!==s && !pausedTarget(s) && !document.querySelector('dialog[open]'))
        actions.select(s.lastTarget||s.surfaces[0],false,undefined,true)
    }
    if(type==='cancel-command'){
      const request=toolRequests.get(data.key)
      if(request?.id===id)request.canceled=true
    }
    if(type==='agent'){
      toolRequests.set(data.key,data)
      agent(data).catch(()=>({error:'unconfirmed'}))
        .then(result=>call('result',{key:data.key,result})).catch(()=>{})
        .finally(()=>toolRequests.delete(data.key))
    }
    if(type==='pair-expired' && context)abortError(context.s,Error('expired'))
    if(type==='error')ui.notice(error(data.error))
  }
  api.on('devices',onDevice)
  const modalWatch=new MutationObserver(()=>api.post('owner-panel',!!document.querySelector('dialog[open]')))
  for(const el of document.querySelectorAll('dialog'))modalWatch.observe(el,{attributeFilter:['open']})
  for(const name of ['online','offline'])window.addEventListener(name,()=>call('network').catch(()=>{}))
  $('addDialog').addEventListener('close',()=>update($('switchMessage'),''))
  load().catch(e=>message(e))
  return {scene,begin,receive,prefill,cancelPair,validate:validateTrusted,
    release:(id,why)=>call('disconnect',{id,why}).catch(()=>{}),
    ready:(id,server)=>call('ready',{id,server}),
    activate:id=>call('activate',{id,lang:ui.lang}),
    online:id=>call('active',{id}),
    preference:(id,slot,quality,profile)=>call('preference',{id,slot,quality,profile}).catch(()=>{if(profile)ui.notice(error('storage'))}),
    finished:(ticket,why)=>{
      const r=model.get(ticket.device)
      const code=r && ['paused','revoked'].includes(r.status)?r.status:why
      ui.notice(!code||code==='closed'?t('stopped'):error(code))
    },
    describe:error,failure:fail}
}
