'use strict'

const {randomUUID}=require('node:crypto')
const {grant,permits,directions}=require('../ui/exchange-policy.js')

// The guest may ask. Only the separate local sharing strip can resolve
// a request. Destroy the input helper before enabling its approval action.
function hostClipboard({owner,gate,route,valid,notify,disabled,blocked,now=Date.now,waitMs=14000}) {
  let pending,closed=false,nextAsk=0,reads=0,writes=0,attempts=[]
  let peer=grant()
  function update(){
    notify({mode:owner.policy.mode,automatic:owner.sync===true,reads,writes,
      ask:pending?.ready?{kind:pending.kind,id:pending.id}:null})
  }
  function settle(accepted){
    const p=pending
    if(!p)return
    clearTimeout(p.timer)
    pending=null
    p.done(accepted)
    update()
  }
  function reset(){
    owner.sync=false
    owner.recent={}
    peer=grant()
    settle(false)
    update()
  }
  function close(){
    if(closed)return
    closed=true
    owner.policy=grant()
    reset()
    disabled?.()
  }
  function mode(data){
    if(closed||!valid()||owner.generation!==data?.generation||owner.slot!==data?.slot||data?.token!==owner.token)return false
    settle(false)
    peer=grant(data.policy)
    const d=directions(owner.policy.mode,peer.mode)
    owner.sync=owner.policy.automatic && peer.automatic && (d.push||d.pull)
    owner.recent={}
    update()
    return true
  }
  function allow(id){
    if(!pending?.ready || pending.id!==id || !valid() || now()<pending.after || now()>pending.until)return false
    settle(true)
    return true
  }
  function current(r){
    return !closed && valid() && r && owner.token===r.token && owner.slot===r.slot &&
      Number.isSafeInteger(r.slot) && r.generation===owner.generation && typeof r.automatic==='boolean' &&
      (!r.automatic || owner.sync) && permits(owner.policy.mode,r.op,r.kind) &&
      permits(peer.mode,r.op==='read'?'write':'read',r.kind)
  }
  async function perform(request){
    if(!current(request))return {error:'expired'}
    const manual=!request.automatic
    const read=request.op==='read'
    if(pending)return {error:'busy'}
    const policy=peer
    if(manual){
      const time=now()
      attempts=attempts.filter(at=>at>time-60000)
      if(attempts.length>=10 || read && time<nextAsk)return {error:'busy'}
      attempts.push(time)
      if(read)nextAsk=time+(owner.policy.automatic?250:3000)
    }
    let resume
    try{
      if(read && manual && !owner.policy.automatic){
        if(!route || !notify)return {error:'permission'}
        let done
        const answer=new Promise(resolve=>{done=resolve})
        const p=pending={id:randomUUID(),kind:request.kind,until:now()+waitMs,done}
        p.timer=setTimeout(()=>{
          if(pending!==p)return
          settle(false)
          if(!p.ready)blocked?.()
        },waitMs)
        try{resume=await route.hold(request.slot,request.generation)}
        catch{if(pending===p)settle(false);return {error:'expired'}}
        if(pending!==p||!current(request)||peer!==policy){
          if(pending===p)settle(false)
          return {error:'expired'}
        }
        p.after=now()+400
        p.ready=true
        update()
        if(!await answer)return {error:'declined'}
        if(!current(request)||policy!==peer||now()>p.until)return {error:'expired'}
      }
      if(!current(request))return {error:'expired'}
      const response=gate.perform({owner,online:true,confirmed:!!resume},request)
      if(response.bytes)reads++
      if(response.saved&&!response.unchanged)writes++
      if(response.bytes||response.saved)update()
      return response
    }finally{resume?.()}
  }
  return {mode,perform,reset,close,allow,decline:()=>settle(false),update}
}
module.exports={hostClipboard}
