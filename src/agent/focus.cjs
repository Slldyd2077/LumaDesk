'use strict'

const {randomUUID}=require('node:crypto')
const policy=require('../../ui/inspection.js')
const {keyNumber}=require('../../native/keys.cjs')
const {shortcutKeys}=require('../../ui/controls.js')
const {inputBounds}=require('../../native/index.cjs')

const id=value=>typeof value==='string'&&/^[0-9a-f-]{36}$/i.test(value)
const issue=error=>({error})
const actions=['inspect','windows','activate','send_text','send_shortcut']
const selectors=new Set(['selectAll','escape','undo','address','browserAddress','find'])
function packet({grants,slot,permission,origin},request,platform=process.platform){
  if(!policy.valid(permission,platform)||!request||!actions.includes(request.op))return null
  if(!grants?.some(d=>d.slot===slot))return null
  const command={type:'assist',op:request.op,job:randomUUID(),slot,apps:permission.apps,rects:[],
    verify:permission.verify,until:Date.now()+1800}
  for(const item of grants){
    const {x,y,width,height}=inputBounds(item.display)
    if(![x,y,width,height].every(Number.isSafeInteger)||width<1||height<1)return null
    command.rects.push(item.slot,x,y,width,height)
  }
  switch(request.op){
    case 'activate':
      if(!permission.activate||!id(request.windowId))return null
      command.target=request.windowId
      break
    case 'send_shortcut':case 'send_text':
      if(origin!=='agent'||!id(request.focusId))return null
      command.target=request.focusId
      if(request.op==='send_text'){
        const t=request.text
        if(typeof t!=='string'||!t.length||!t.isWellFormed()||t.length>4096||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(t))return null
        command.text=t
      }else{
        const codes=selectors.has(request.shortcut)&&shortcutKeys(request.shortcut,platform)
        if(!codes)return null
        command.combo=request.shortcut
        command.codes=codes.map(c=>keyNumber(c,platform))
        if(!command.codes.every(Number.isInteger))return null
      }
  }
  return command
}
// Whitelist the reply fields. Never relay a title, value, path, process ID,
// native window handle or an exception from a platform accessibility API.
function result(options,data){
  const {permission,slot,grants}=options
  if(!data||typeof data!=='object')return issue('unconfirmed')
  if(data.error)return issue(['sensitive','focus','expired','denied','busy','unavailable','unconfirmed'].includes(data.error)?data.error:'unconfirmed')
  const allowed=entry=>permission.apps.includes(entry?.app)&&grants.some(g=>g.slot===entry.display)
  const basic=entry=>({app:entry.app,display:entry.display,windowId:entry.windowId})
  if(Array.isArray(data.windows)){
    if(data.windows.length>32||!data.windows.every(w=>allowed(w)&&id(w.windowId)))return issue('denied')
    return {windows:data.windows.map(basic),canActivate:permission.activate}
  }
  if(data.posted===true){
    const verified=data.match===true && permission.verify
    return {posted:true,verified,outcome:verified?'verified':data.match===false&&permission.verify?'different':'unconfirmed'}
  }
  if(data.activated===true)return permission.activate?{activated:true}:issue('denied')
  if(!allowed(data)||!id(data.windowId))return issue('focus')
  if(data.display!==slot)return {...basic(data),elsewhere:true,canType:false}
  if(!id(data.focusId)||!policy.roles.includes(data.role))return issue('focus')
  return {...basic(data),focusId:data.focusId,role:data.role,canType:data.canType===true,
    multiline:data.canType===true&&data.multiline===true,canCompare:permission.verify}
}
async function inspect(session,data,current){
  if(!session?.persistent || !current() || !session.control ||
    !session.route.matches(data.slot,data.generation)||session.focusPending)return issue('denied')
  let rights
  try{rights=require('../devices/grant.cjs').permission(session.persistent.row,session.persistent.origin,true)}
  catch{return issue('expired')}
  const options={permission:rights.inspection,origin:session.persistent.origin,grants:session.grants,slot:data.slot}
  const command=packet(options,data.request)
  if(!command)return issue('denied')
  const now=performance.now()
  const ref=session.focusNext
  const using=['send_text','send_shortcut'].includes(command.op)
  const continuation=using && ref && ref.id===command.target && ref.generation===data.generation &&
    ref.slot===data.slot && now<ref.until
  if(using&&!continuation)return issue('focus')
  if(!continuation && now-(session.focusLast||-Infinity)<80)return issue('busy')
  session.focusNext=null
  session.focusLast=now
  const same=()=>current() && session.route.matches(data.slot,data.generation)
  if(!same())return issue('expired')
  session.focusPending=true
  try{
    const value=await session.route.assist(command,data.generation)
    if(!same())return issue('expired')
    const reply=result(options,value)
    if(command.op==='inspect'&&reply.focusId)session.focusNext={id:reply.focusId,slot:data.slot,
      generation:data.generation,until:performance.now()+7500}
    if(reply.posted||reply.activated)session.limit.touch()
    return reply
  }catch{return issue('unconfirmed')}
  finally{session.focusPending=false}
}
module.exports={packet,result,inspect,selectors}
