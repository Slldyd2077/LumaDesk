'use strict'

const {term}=require('../folder.cjs')
const {clean}=require('../../ui/stats.js')
const {permission}=require('../devices/grant.cjs')
const {randomUUID}=require('node:crypto')
const version=1
const field=(type,shape={})=>({type,...shape})
const ident=field('string',{pattern:'^[a-zA-Z0-9_-]{43}$'})
const device={deviceId:ident}
const session={...device,sessionId:ident}
const display=field('integer',{minimum:1,maximum:128})
const bound={...session,display,generation:field('integer',{minimum:1,maximum:0xffffffff})}
const item=field('string',{pattern:'^[a-zA-Z0-9_-]{16,88}$'})
const transfer={...bound,transferId:item}
const shortcuts=['undo','selectAll','address','browserAddress','find','escape']
const schema=(description,properties,policy='read',optional=[])=>({
  description,policy,inputSchema:{type:'object',properties,required:Object.keys(properties).filter(p=>!optional.includes(p)),additionalProperties:false}
})
const operations=Object.freeze({
  list_devices:schema('List only computers approved for independent agent connections.',{}),
  get_device_status:schema('Get availability and the current agent session, when present.',device),
  get_device_capabilities:schema('Inspect authorized capabilities without changing access.',device),
  connect_device:schema('Request a connection to an explicitly approved agent device.',device,'connect'),
  disconnect_device:schema('End this agent session and keep its pairing.',session,'connect'),
  list_displays:schema('List the displays permitted by the signed grant.',device),
  select_display:schema('Select an approved display. Wait for the new target to be presented.',{...session,display},'connect'),
  get_session_status:schema('Inspect input ownership, active display and selection generation.',session),
  get_frame_status:schema('Read current presentation state without returning a screen image.',session),
  wait_for_frame:schema('Wait for a later presented frame on this exact target.',{...bound,
    afterFrame:field('integer',{minimum:0,maximum:Number.MAX_SAFE_INTEGER}),timeoutMs:field('integer',{minimum:100,maximum:12000})},'read',['timeoutMs']),
  get_diagnostics:schema('Return the last redacted connection sample.',session),
  get_foreground_application:schema('Identify an app allowed by the owner without its title or contents.',bound,'inspect'),
  get_focused_control:schema('Get the approved input category. Never return a value or password.',bound,'inspect'),
  send_text:schema('Send literal text to the checked focus. Verify the application effect separately.',{...bound,
    text:field('string',{minLength:1,maxLength:4096}),focusId:item},'input'),
  send_shortcut:schema('Send a named shortcut to the selected system after confirming its focus.',{...bound,
    shortcut:field('string',{enum:shortcuts}),focusId:item},'input'),
  find_file:schema('Search an approved folder by name and return relative paths and item references.',{...bound,
    query:field('string',{minLength:1,maxLength:180}),side:field('string',{enum:['local','remote']})},'find'),
  send_file:schema('Queue one selected local file for delivery to the remote approved root. Never overwrite.',{...bound,fileId:item},'transfer'),
  receive_file:schema('Queue one selected remote file for delivery to the local approved root. Never overwrite.',{...bound,fileId:item},'transfer'),
  get_transfer_status:schema('Read queue status, destination, confirmed bytes and the final SHA-256 receipt.',transfer,'transfer'),
  pause_transfer:schema('Pause a transfer created by this agent client.',transfer,'transfer'),
  resume_transfer:schema('Continue a paused transfer for the same device and destination.',transfer,'transfer'),
  cancel_transfer:schema('Cancel a pending transfer created by this agent client.',transfer,'transfer')
})
const codes={
  invalid:'INVALID_ARGUMENT',tool:'UNKNOWN_TOOL',agent:'NOT_ALLOWED',denied:'NOT_ALLOWED',permission:'NOT_ALLOWED',
  scope:'NOT_ALLOWED',locked:'LOCKED',paused:'PAUSED',revoked:'REVOKED',offline:'OFFLINE',expired:'SESSION_CHANGED',
  identity:'IDENTITY_CHANGED',display:'DISPLAY_NOT_ALLOWED',frame:'FRAME_UNCONFIRMED',picture:'FRAME_UNCONFIRMED',
  switched:'TARGET_CHANGED',focus:'FOCUS_UNCONFIRMED',sensitive:'FOCUS_UNAVAILABLE',observe:'OBSERVE_ONLY',
  busy:'BUSY',timeout:'TIMEOUT',unconfirmed:'UNCONFIRMED',owner:'LOCAL_HANDOFF_REQUIRED',unavailable:'UNAVAILABLE',
  version:'INCOMPATIBLE',folder:'FOLDER_REQUIRED',changed:'ITEM_CHANGED',missing:'NOT_FOUND',duplicate:'ALREADY_QUEUED',
  network:'NETWORK',canceled:'CANCELED',asleep:'ASLEEP',vault:'CREDENTIAL_STORE_UNAVAILABLE',
  interactive:'LOCAL_CONTROL_REQUIRED',limit:'LIMIT_REACHED',stale:'STALE_REQUEST',service:'SERVICE_UNAVAILABLE'
}
const check=(value,code='invalid')=>{if(!value)throw Error(code)}
function validate(name,args){
  check(typeof name==='string'&&Object.hasOwn(operations,name),'tool')
  const {properties,required}=operations[name].inputSchema
  check(args&&typeof args==='object'&&!Array.isArray(args)&&[null,Object.prototype].includes(Object.getPrototypeOf(args)))
  check(required.every(k=>Object.hasOwn(args,k)))
  for(const [key,value] of Object.entries(args)){
    check(Object.hasOwn(properties,key))
    const rule=properties[key]
    if(rule.type==='integer'){
      check(Number.isSafeInteger(value)&&value>=rule.minimum&&value<=rule.maximum)
    }else{
      check(typeof value==='string'&&value.isWellFormed()&&!value.includes('\0')&&value.length<=(rule.maxLength||128)&&value.length>=(rule.minLength||1))
      if(rule.pattern)check(new RegExp(rule.pattern).test(value))
      if(rule.enum)check(rule.enum.includes(value))
    }
  }
  if(name==='find_file')check(!!term(args.query))
  return operations[name].policy
}
function status(r){
  const {id,name,platform,version,fingerprint,online,paused,canConnect,status,session}=r
  return {deviceId:id,name,platform,version,fingerprint,online,paused,canConnect,status,sessionId:session||null}
}
const permitted=c=>!!c?.active && (!c.permitted||c.permitted())
const screens=access=>access.screens.map(({slot,label,width,height,scale})=>({display:slot,label,width,height,scale}))
const list=()=>Object.entries(operations).map(([name,{description,inputSchema}])=>({name,description,inputSchema}))
function failure(code,requestId){
  return {version,requestId,ok:false,error:Object.hasOwn(codes,code)?codes[code]:'UNAVAILABLE'}
}
function api(devices,{available=()=>true}={}){
  const requests=new Map()
  let second=0,total=0
  async function execute(name,args,caller,task){
    const policy=validate(name,args)
    const checkCanceled=()=>check(!task.signal?.aborted,'canceled')
    checkCanceled()
    const now=performance.now()
    if(now-second>1000){total=0;second=now}
    check(++total<=48,'busy')
    check(available() && !devices.closed,'locked')
    if(caller){
      check(permitted(caller) && caller.scopes.has(policy),'agent')
      if(args.deviceId)check(caller.deviceId===args.deviceId,'agent')
    }
    const rows=await devices.agent('list',null,null,caller,task)
    checkCanceled()
    check(!caller || (permitted(caller) && caller.scopes.has(policy)),'agent')
    check(available()&&!devices.closed,'locked')
    const visible=rows.filter(r=>!caller||r.id===caller.deviceId)
    if(name==='list_devices')return {devices:visible.map(status)}
    const row=visible.find(r=>r.id===args.deviceId)
    check(row,'agent')
    if(name==='get_device_status')return status(row)
    if(name==='get_device_capabilities')return {deviceId:row.id,displays:screens(row.remote),
      control:row.remote.control,find:row.remote.find,transfer:row.remote.transfer,
      inspection:!!row.remote.inspection,clipboard:false}
    if(name==='list_displays')return {deviceId:row.id,displays:screens(row.remote)}
    check(!row.paused,'paused')
    check(!row.revoked,'revoked')
    if(name==='connect_device'){
      check(!caller||permitted(caller)&&!caller.sessionId,'agent')
      check(row.canConnect||!!row.session,row.online?'busy':'offline')
      if(caller)check(!row.session,'busy')
      const result=await devices.agent('connect',row.id,null,caller,task)
      if(caller){
        check(permitted(caller),'agent')
        caller.dialed=true
      }
      return {pending:!!result.connecting,sessionId:result.focus||null,verifyWith:'get_device_status'}
    }
    const d=devices.directory
    const call=d.sessions.get(row.id)
    const current=()=>!!call&&available()&&(!caller || permitted(caller) && caller.sessionId===call.id) &&
      !devices.closed&&!devices.sleep&&!devices.locked&&call===d.sessions.get(row.id) &&
      call.active && call.origin==='agent'&&!call.host&&(call.clientKey||null)===(caller?.key||null)&&call.id===args.sessionId&&
      !call.row.revoked&&!call.row.paused&&!call.row.keyError
    check(current(),'expired')
    const scope=permission(call.row,'agent',false)
    if(args.display)check(scope.screens.some(s=>s.slot===args.display),'display')
    if(policy==='find')check(scope.find,'denied')
    if(policy==='transfer'||args.side==='local')check(scope.transfer,'denied')
    if(policy==='input'||policy==='inspect')check(scope.control&&scope.inspection,'denied')
    const duration=name==='wait_for_frame'?14500:19500
    const remaining=()=>Math.min(duration,caller?.remaining?.()??duration)
    const deadline=Date.now()+remaining()
    if(caller && policy!=='read'){
      task.claim=(phase='dispatch')=>{
        const budget=Math.min(deadline-Date.now(),remaining())
        if(task.signal?.aborted || budget<=100 || !current() || !caller.scopes.has(policy))return false
        if(phase==='attach'){
          if(name!=='select_display'||!task.claimed||task.attached)return false
          task.attached=true
        }else if(phase==='dispatch'){
          if(task.claimed&&policy!=='find')return false
          task.claimed=true
        }else return false
        if(policy!=='find' && policy!=='inspect')task.committed=true
        return {deadline:Math.min(deadline,Date.now()+budget),budget}
      }
    }
    if(name==='disconnect_device'){
      const value=await devices.agent('disconnect',row.id,null,caller,task)
      check(value?.disconnected,value?.error||'unconfirmed')
      return value
    }
    check(!requests.has(call) || policy==='read','busy')
    const key=randomUUID()
    if(policy!=='read')requests.set(call,key)
    try{
      checkCanceled()
      const result=await devices.forward(call,'tool',{name,args,client:caller?.key||'window',request:key,deadline},task)
      checkCanceled()
      check(current(),'expired')
      if(result?.error)throw Error(result.error)
      check(result&&typeof result==='object','unconfirmed')
      if(name==='get_diagnostics')return {sample:result.pending?null:clean(result)}
      return result
    }finally{if(requests.get(call)===key)requests.delete(call)}
  }
  return {
    list,
    async run(name,args={},caller,signal){
      const requestId=randomUUID()
      const task={signal}
      try{
        const value=await execute(name,args,caller,task)
        check(!caller || permitted(caller) || name==='disconnect_device','agent')
        return {version,requestId,ok:true,value}
      }catch(e){
        const uncertain=task.committed && (signal?.aborted||!permitted(caller)||
          ['timeout','expired','stale','canceled','locked','switched'].includes(e?.message))
        return failure(uncertain?'unconfirmed':e?.message,requestId)
      }
    }
  }
}
module.exports={api,list,validate,operations,codes}
