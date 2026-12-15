'use strict'
const {randomUUID}=require('node:crypto')

const idleLimit=30*60*1000
const callLimit=4*60*60*1000
const warning=2*60*1000

// The 4-hour ceiling cannot be extended. Acknowledging a warning only
// restarts the existing idle clock. Network heartbeats, frame updates and
// file packets never count as human input.
function sessionLimit({control,allowContinue,signal,expire,clock=Date.now}){
  const began=clock()
  let last=began,closed=false,token,previous=''
  function sample(){
    const now=clock()
    const absolute=began+callLimit
    const idle=control?last+idleLimit:Infinity
    const hard=absolute<=idle
    const ms=Math.min(absolute,idle)-now
    return {now,hard,ms}
  }
  function tick(){
    if(closed)return false
    const {now,hard,ms}=sample()
    if(ms<=0 || now<began){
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
    const {ms,now}=sample()
    if(ms<=0||now<began)return tick()
    last=now
    if(token || previous)tick()
    return true
  }
  function acknowledge(value){
    if(closed||!allowContinue||!token||value!==token)return false
    const {ms,hard}=sample()
    if(hard||ms<=0||ms>warning){tick();return false}
    token=null
    last=clock()
    return tick()
  }
  return {tick,touch,acknowledge,close(){closed=true;token=null}}
}
module.exports={sessionLimit,callLimit,idleLimit,warning}
