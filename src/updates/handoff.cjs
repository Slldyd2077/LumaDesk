'use strict'

const {createInterface}=require('node:readline')

// Synchronous user approval in the UI is followed by two different
// acknowledgements. Wait for the helper to validate its inputs, then
// wait for it to parse the command before letting the parent exit.
function handoff(child,commit,deadline=30000){
  return new Promise((resolve,reject)=>{
    let state='boot'
    const lines=createInterface({input:child.stdout,crlfDelay:Infinity})
    const timer=setTimeout(()=>finish(Error('timeout')),deadline)
    function finish(error){
      if(state==='closed')return
      state='closed'
      clearTimeout(timer)
      lines.close()
      child.stdin.end()
      child.stdout.destroy()
      if(error)reject(error)
      else{child.unref();resolve()}
    }
    const failed=()=>finish(Error('install'))
    child.once('error',failed)
    child.once('exit',failed)
    child.stdin.on('error',failed)
    child.stdout.on('error',failed)
    lines.on('line',async line=>{
      if(state==='confirming' && line==='accepted')return finish()
      if(state!=='boot'||line!=='ready')return failed()
      state='reviewing'
      try{
        await commit()
        if(state!=='reviewing')return
        state='confirming'
        child.stdin.write('apply\n')
      }catch(e){finish(e)}
    })
  })
}
module.exports={handoff}
