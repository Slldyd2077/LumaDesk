'use strict'

// A wall-clock soak of two disposable Electron clients. No OS credential
// writes, actual display capture or input. Run explicitly, outside CI.
const {lab,pair}=require('./device-desktop.cjs')
const {setTimeout:delay}=require('node:timers/promises')
const {writeFileSync,mkdirSync}=require('node:fs')
const {dirname}=require('node:path')
const assert=require('node:assert/strict')
const seconds=Number(process.env.LUMA_SOAK_SECONDS||28800)
const interval=Number(process.env.LUMA_SOAK_INTERVAL||60)
const output=process.env.LUMA_SOAK_OUTPUT||'dist/trust/soak.json'
assert.ok(seconds>0&&interval>=1&&interval<=120&&seconds<=86400)
async function snapshot(d){
  const raw=await d.app.evaluate(({app})=>{
    const dir=globalThis.labDirectory.directory
    const stats=globalThis.labState
    return {online:dir.list()[0]?.online,devices:dir.list().length,sessions:dir.sessions.size,handshakes:dir.pending.size,
      live:dir.bus.counters(),helpers:globalThis.lumaTraces.length,screenQueries:stats.screenCount,
      rss:process.memoryUsage().rss,cpu:process.cpuUsage(),
      workingSetKiB:app.getAppMetrics().reduce((n,p)=>n+p.memory.workingSetSize,0)}
  })
  return {...raw,...await d.page.evaluate(()=>({captures:captureCount,visibleRows:document.querySelectorAll('#deviceHome .deviceRow').length,
    mainFocus:document.activeElement.id==='filterDevices',dom:document.querySelectorAll('*').length}))}
}
async function run(){
  const env=lab()
  const result={version:require('../package.json').version,targetSeconds:seconds,interval,platform:process.platform,
    source:process.env.LUMA_SOAK_SOURCE||'',samples:[],issues:[],completed:false}
  mkdirSync(dirname(output),{recursive:true})
  const save=()=>writeFileSync(output,JSON.stringify(result)+'\n')
  try{
    const a=await env.boot('Idle-A'),b=await env.boot('Idle-B')
    await pair(a,b,{reverse:true})
    await a.waitOnline()
    await b.waitOnline()
    for(const c of [a,b])await c.page.focus('#filterDevices')
    const start=Date.now()
    result.startedAt=new Date(start).toISOString()
    let time=start,n=0
    while(true){
      const stamp=Date.now()
      const elapsed=(stamp-start)/1000,gap=(stamp-time)/1000
      const clients=await Promise.all([snapshot(a),snapshot(b)])
      result.samples.push({elapsed,gap,clients})
      if(gap>interval+12)result.issues.push({elapsed,gap,issue:'gap'})
      for(const [i,c] of clients.entries()){
        if(!c.online||c.devices!==1||c.sessions!==0||c.handshakes!==0||c.helpers||c.captures||c.live.connections!==1||
          c.visibleRows!==1||c.screenQueries!==result.samples[0].clients[i].screenQueries||!c.mainFocus)
          result.issues.push({elapsed,i,issue:'idle invariant'})
      }
      result.elapsed=elapsed
      if(n%15===0)console.log('Elapsed',Math.round(elapsed),'s, issues',result.issues.length)
      save()
      if(elapsed>=seconds)break
      time=stamp
      n++
      await delay(Math.max(25,start+1000*Math.min(n*interval,seconds)-Date.now()))
    }
    result.endedAt=new Date().toISOString()
    result.completed=true
    save()
    assert.deepEqual(result.issues,[])
    assert.deepEqual([...a.errors,...b.errors],[])
    console.log('Full idle run complete',result.elapsed,result.samples.length)
  }finally{await env.cleanup()}
}
run().catch(e=>{console.error(e.stack?.slice(0,480));process.exitCode=1})
