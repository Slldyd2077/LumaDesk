'use strict'

// Wire operations carry opaque focus references, never native handles or
// content read from a remote field. A reference is single-use for input.
function focusBridge(s,{api,current,operator}){
  const permission=s.trusted?.scope?.inspection
  if(!permission || !s.hasInspection || !s.control || !s.multi)return
  const held=new Map()
  const eligible=()=>!s.closed&&s.online&&!s.recovering&&!s.routing&&s.selected&&
    s.ordered?.readyState==='open'&&s.ordered.bufferedAmount<16384
  const send=(message,valid)=>{
    if(!eligible())throw Error('expired')
    const wire=JSON.stringify({...message,slot:s.selected.slot,generation:s.generation})
    if(valid&&!valid())throw Error('expired')
    s.ordered.send(wire)
  }
  let request,pending=false,blockedUntil=0,nextFocus
  function reset(){
    request?.finish({error:'expired'})
    s.focusRecord=null
    held.clear()
    nextFocus=null
  }
  function issue(command,valid=()=>true){
    if(s.host||!eligible()||!valid()||s!==current())return Promise.resolve({error:'expired'})
    if(request)return Promise.resolve({error:'busy'})
    const id=Luma.random(16)
    return new Promise(resolve=>{
      const job=request={id,started:performance.now(),generation:s.generation,finish}
      const timer=setTimeout(()=>finish({error:'unconfirmed'}),4800)
      function finish(result){
        clearTimeout(timer)
        if(request!==job)return
        request=null
        if(s.pendingOperation===job)s.pendingOperation=null
        if(typeof result==='string'||!valid()||s!==current()||s.generation!==job.generation)return resolve({error:'unconfirmed'})
        resolve({...result,received:!!job.received,receiptMs:job.received?Math.round(job.received-job.started):null})
      }
      s.pendingOperation=job
      try{send({type:'focus-query',id,command},valid)}catch{finish({error:'expired'})}
    })
  }
  async function receive(event){
    if(!eligible()||!Surfaces.describesSelection(s,event)||typeof event.id!=='string'||!/^[A-Za-z0-9_-]{22}$/.test(event.id))return
    const {id}=event
    if(!s.host){
      if(!request||request.id!==id||request.generation!==s.generation)return
      if(event.type==='focus-received')request.received=performance.now()
      if(event.type==='focus-result')request.finish(event.result)
      return
    }
    if(event.type!=='focus-query'||!Surfaces.live(s.selected))return
    const reply=result=>{
      if(eligible()&&Surfaces.describesSelection(s,event))send({type:'focus-result',id,result})
    }
    const now=performance.now()
    const continuation=nextFocus && event.command?.focusId===nextFocus &&
      ['send_text','send_shortcut'].includes(event.command.op)
    if(pending||now<blockedUntil&&!continuation||held.has(id))return reply({error:'busy'})
    nextFocus=null
    held.set(id,now)
    if(held.size>64)held.delete(held.keys().next().value)
    pending=true
    blockedUntil=now+65
    try{
      send({type:'focus-received',id})
      const result=await api.request('inspect-focus',{id:s.grant,slot:event.slot,generation:event.generation,request:event.command})
      if(event.command?.op==='inspect'&&result?.focusId&&Surfaces.describesSelection(s,event))nextFocus=result.focusId
      reply(result)
    }catch{reply({error:'unconfirmed'})}
    finally{pending=false}
  }
  const uuid=v=>typeof v==='string'&&/^[0-9a-f-]{36}$/i.test(v)
  const validWindow=r=>permission.apps.includes(r?.app) && s.surfaces.some(x=>x.slot===r.display)&&uuid(r.windowId)
  const basic=r=>({app:r.app,display:r.display,windowId:r.windowId})
  const err=r=>({error:['expired','denied','busy','unavailable','unconfirmed','sensitive'].includes(r?.error)?r.error:'focus'})
  async function inspect(valid){
    const value=await issue({op:'inspect'},valid)
    if(value.error||!validWindow(value))return err(value)
    if(value.display!==s.selected.slot)return {...basic(value),elsewhere:true,canType:false}
    if(!uuid(value.focusId)||!Inspection.roles.includes(value.role))return err()
    return {...basic(value),focusId:value.focusId,role:value.role,canType:value.canType===true,
      multiline:value.multiline===true&&value.canType===true,canCompare:permission.verify===true&&
        ['notepad','textedit'].includes(value.app)}
  }
  async function perform({name,args,client,guarded,claim},valid){
    if(!valid())return {error:'expired'}
    if(['get_foreground_application','get_focused_control'].includes(name)){
      s.focusRecord=null
      if(guarded && (!await claim()||!valid()))return {error:'canceled'}
      const value=await inspect(valid)
      if(!valid()||value.error)return err(value)
      if(name==='get_foreground_application')return basic(value)
      if(value.focusId)s.focusRecord={client,value,until:performance.now()+7000}
      return value
    }
    const mark=s.focusRecord
    s.focusRecord=null
    if(!mark || mark.client!==client || performance.now()>mark.until ||
       args.focusId!==mark.value.focusId || mark.value.display!==s.selected.slot)return {error:'focus'}
    if(name==='send_text' && (!mark.value.canType || /[\r\n]/.test(args.text)&&!mark.value.multiline))return {error:'focus'}
    if(!['send_text','send_shortcut'].includes(name))return {error:'denied'}
    let before=operator.frame(s)
    // A still desktop remains observable. A tool about to change it needs
    // actual presentation evidence if the current picture is old.
    if(before.ageMs==null || before.ageMs>1200){
      const fresh=await operator.waitFrame(s,{...args,afterFrame:before.frame,timeoutMs:1800})
      if(!valid()||fresh.error||!fresh.confirmed)return {error:'frame'}
      before=fresh
    }
    if(guarded && (!await claim()||!valid()))return {error:'canceled'}
    if(!valid()||performance.now()>mark.until)return {error:'focus'}
    const cmd={op:name,focusId:args.focusId}
    if(name==='send_text')cmd.text=args.text
    else cmd.shortcut=args.shortcut
    const start=performance.now()
    const r=await issue(cmd,valid)
    if(!valid()||r.error||r.posted!==true||!r.received)return err(r)
    const seen=await operator.waitFrame(s,{...args,afterFrame:before.frame,timeoutMs:900})
    if(!valid())return {error:'unconfirmed'}
    const observed=!!seen.confirmed&&seen.frame>before.frame
    const verified=!!(name==='send_text'&&mark.value.canCompare&&r.verified===true)
    return {delivered:true,received:true,posted:true,newFrame:observed,verified,
      outcome:verified?'verified':r.outcome==='different'&&mark.value.canCompare?'different':'unconfirmed',
      receiptMs:r.receiptMs,totalMs:Math.round(performance.now()-start)}
  }
  async function windows(){
    const response=await issue({op:'windows'})
    if(!Array.isArray(response.windows)||response.windows.length>32||!response.windows.every(validWindow))return err(response)
    return {windows:response.windows.map(basic),allow:permission.activate}
  }
  async function activate(windowId){
    if(!permission.activate||!uuid(windowId))return {error:'denied'}
    const response=await issue({op:'activate',windowId})
    return response.activated===true?{activated:true}:err(response)
  }
  return {receive,perform,windows,activate,reset,inspect}
}

function windowNavigator({ui,current,select}){
  const $=id=>document.getElementById(id)
  const tr=(en,zh)=>ui.lang==='zh'?zh:en
  const {element,describe,update}=LumaUI
  const open=$('approvedApps'),content=$('approvedList')
  let serial=0
  function clear(){
    serial++
    content.replaceChildren()
    content.hidden=true
    open.setAttribute('aria-expanded','false')
  }
  function show(s){
    clear()
    open.hidden=!s?.focusBridge
    update(open,tr('Locate app window','定位应用窗口'))
  }
  $('keys').addEventListener('toggle',()=>{if(!$('keys').matches(':popover-open'))clear()})
  open.onclick=async()=>{
    const s=current()
    if(!s?.focusBridge||s.exclusive)return
    if(!content.hidden)return clear()
    const turn=++serial
    const active=()=>turn===serial && s===current() && !s.closed && $('keys').matches(':popover-open')
    open.setAttribute('aria-expanded','true')
    content.hidden=false
    update(content,tr('Checking approved apps…','正在核对获准应用…'))
    const result=await s.focusBridge.windows()
    if(!active())return
    if(!result.windows?.length){
      update(content,tr('No permitted windows could be verified.','未核实到获准窗口。'))
      return
    }
    content.replaceChildren()
    for(const item of result.windows){
      const display=s.surfaces.find(d=>d.slot===item.display)
      const local=display===s.selected
      const app=Inspection.name(item.app,ui.lang==='zh')
      const matching=result.windows.filter(entry=>entry.app===item.app&&entry.display===item.display)
      const windowLabel=app+(matching.length>1?' · '+(matching.indexOf(item)+1):'')
      const screenLabel=tr('Display ','屏幕 ')+item.display
      const label=windowLabel+' · '+screenLabel
      const button=element('button',windowLabel)
      button.append(element('span',screenLabel,'windowScreen'))
      button.disabled=local&&!result.allow
      describe(button,label+' · '+(local?(result.allow?tr('Activate','切换至此窗口'):tr('Here','当前屏幕')):tr('Switch display','切换屏幕')))
      button.onclick=async()=>{
        if(!active())return
        if(!local){
          $('keys').hidePopover()
          return select(display,false,tr('Check the new display and select the window.','核对新屏幕后再选择窗口。'))
        }
        button.disabled=true
        const value=await s.focusBridge.activate(item.windowId)
        if(!active())return
        $('keys').hidePopover()
        ui.notice(value.activated?tr('Window activated. Check focus.','已切换窗口，请核对焦点。'):
          tr('Activation was not confirmed. Check the desktop.','窗口切换未确认，请核对桌面。'))
      }
      content.append(button)
    }
  }
  return {show}
}
