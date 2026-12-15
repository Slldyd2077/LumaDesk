'use strict'

// The expiry ceiling is measured from initial approval. Only the main
// process can record accepted native input and actual file I/O. A ping,
// open handle or request to start a job is never activity.
const idleMs=30*60*1000
const lifetimeMs=4*60*60*1000
function activity(control,clock=()=>performance.now()) {
  const started=clock()
  let last=started,closed=false
  function sample(){
    const now=clock(),absolute=started+lifetimeMs,idle=control?last+idleMs:Infinity
    return {now,hard:absolute<=idle,ms:Math.min(absolute,idle)-now}
  }
  function current(){
    const now=clock()
    if(now<last || now-started>=lifetimeMs || control && now-last>=idleMs)closed=true
    return !closed
  }
  function touch(){
    if(!control || !current())return false
    last=clock()
    return true
  }
  return {current,sample,touch,close(){closed=true}}
}
module.exports={activity,idleMs,lifetimeMs}
