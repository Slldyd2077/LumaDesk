'use strict'
const {randomUUID}=require('node:crypto')

const {activity,idleMs:idleLimit,lifetimeMs:callLimit}=require('./session-activity.cjs')
const warning=2*60*1000

// The 4-hour ceiling cannot be extended. Acknowledging a warning only
// restarts the existing idle clock. Network heartbeats, frame updates and
// queued file requests never count as activity.
function sessionLimit({control,allowContinue,signal,expire,clock=()=>performance.now()}){
  const budget=activity(control,clock)
  let closed=false,token,previous=''
  function tick(){
    if(closed)return false
    const {hard,ms}=budget.sample()
    if(!budget.current()||ms<=0){
      closed=true
      token=null
      expire(hard?'limit':'idle')
      return false
    }
    const seconds=Math.ceil(ms/1000)
    const warn=ms<=warning
    if(!warn||hard)token=null
    else if(allowContinue&&!token)token=randomUUID()
    const key=warn?String(hard)+'/'+seconds:''
    if(key!==previous){
      previous=key
      signal(warn?{seconds,hard,token}:null)
    }
    return true
  }
  function touch(){
    if(closed)return false
    if(!budget.touch())return false
    if(token || previous)tick()
    return true
  }
  function acknowledge(value){
    if(closed||!allowContinue||!token||value!==token)return false
    const {ms,hard}=budget.sample()
    if(hard||ms<=0||ms>warning){tick();return false}
    token=null
    return budget.touch() && tick()
  }
  return {current:budget.current,tick,touch,acknowledge,close(){budget.close();closed=true;token=null}}
}
module.exports={sessionLimit,callLimit,idleLimit,warning}
