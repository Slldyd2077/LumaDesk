'use strict'

// Run a real desktop process against paired test endpoints, seeded with the
// same signed grants and encrypted SQLite schema as the client. The synthetic
// peers live in this parent and are excluded from the client's CPU counters.
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const fs=require('node:fs')
const {join,resolve}=require('node:path')
const {setTimeout:delay}=require('node:timers/promises')
const {lab}=require('./device-desktop.cjs')
const {harness,rights,exchange,openTransport,until}=require('./trust-fixtures.cjs')
const {Directory}=require('../src/devices/directory.cjs')
const duration=Number(process.env.LUMA_MEASURE_SECONDS||70)
const dir=resolve(process.env.LUMA_SCALE_DIRECTORY||'dist/trust/capacity')
const full=process.env.LUMA_SCALE_VERIFY_UI==='1'
const energy=process.platform==='darwin' && fs.existsSync('dist/trust/mac-client-cost')
const topology=['Orchid','Studio','North','Workshop','Atlas','Studio','Harbor','Lab','Summit','Dawn']
const icons=['macbook','desktop','mini','notebook','imac','computer']
const reports=[]
async function start(count) {
  const env=lab(),cloud=harness({open:opts=>openTransport({...opts,localPort:env.port})})
  const home=new Directory({store:env.testProfile('Library'),network:()=>({online:false}),start:assert.fail,end:assert.fail})
  const peers=[]
  try{
    await home.load()
    for(let i=0;i<count;i++){
      const name=topology[i%10]+(i>=10?' '+(Math.floor(i/10)+1):'')
      const peer=await cloud.boot('device-'+i)
      const [host,guest]=exchange(peer,home,{name,platform:['macbook','mini','imac'].includes(icons[i%icons.length])?'darwin':'win32',allow:rights({control:i%3!==1,agent:i%2===0})})
      const id=await peer.commit(host,()=>true)
      const remote=await home.commit(guest,()=>true)
      home.edit(remote,{pinned:count>=5&&i<2,type:icons[i%icons.length],order:i})
      peers.push({id,peer,remote})
    }
    home.close()
    const start=performance.now()
    const client=await env.boot('Library',{lang:'zh'})
    const p=client.page
    if(count>0)await client.home()
    const listMs=performance.now()-start
    const wait=async()=>until(async()=>(await client.snap()).rows.filter(r=>r.online).length===count,15000)
    await wait()
    const availableMs=performance.now()-start
    if(count) {
      await p.waitForFunction(n=>document.querySelectorAll('#deviceHome [data-status=online]').length===n,count)
      await p.focus('#filterDevices')
      await p.evaluate(()=>{
        const list=document.getElementById('deviceHome')
        window.changed=0
        window.records=[...list.querySelectorAll('.deviceRow')]
        window.watch=new MutationObserver(m=>{window.changed+=m.length})
        watch.observe(list,{subtree:true,childList:true,attributes:true,characterData:true})
      })
    }
    await delay(1400)
    const sample=async()=>{
      const data=await client.app.evaluate(({app})=>{
        const m=app.getAppMetrics()
        return {pids:m.map(x=>x.pid),processes:m.length,cpu:process.cpuUsage(),rss:process.memoryUsage().rss/1048576,
          combined:m.reduce((n,x)=>n+x.memory.workingSetSize/1024,0),stats:globalThis.labDirectory.directory.bus?.counters()||
          {sent:0,received:0,bytesOut:0,bytesIn:0,connections:0},monitors:globalThis.labState.screenCount,
          events:globalThis.lumaTraces.length}
      })
      const now=performance.now()
      const usage={}
      if(energy){
        const stats=execFileSync(resolve('dist/trust/mac-client-cost'),data.pids.map(String),{encoding:'utf8'})
        for(const l of stats.trim().split('\n')){
          const [pid,cpu,joules,mib,wakes]=l.split(' ').map(Number)
          if(pid)usage[pid]={cpu,joules,mib,wakes}
        }
      }
      return {data,now,usage}
    }
    const before=await sample()
    await delay(duration*1000)
    const after=await sample()
    const seconds=(after.now-before.now)/1000,a=before.data,b=after.data
    const ids=Object.keys(after.usage).filter(id=>before.usage[id])
    const delta=k=>ids.reduce((sum,id)=>sum+after.usage[id][k]-before.usage[id][k],0)
    const check=await p.evaluate(n=>{
      const cards=[...document.querySelectorAll('#deviceHome .deviceRow')]
      return {focus:document.activeElement.id==='filterDevices',captures:captureCount,mutations:window.changed||0,
        visible:cards.length,stable:cards.length===n && cards.every((c,i)=>c===records[i]),
        names:new Set(cards.map(el=>el.querySelector('.deviceConnect').getAttribute('aria-label'))).size}
    },count)
    const record={count,seconds,historyMs:listMs,onlineMs:availableMs,platform:process.platform,
      mainCpuPct:(b.cpu.user+b.cpu.system-a.cpu.user-a.cpu.system)/10000/seconds,
      mainRSSMiB:b.rss,workingSetMiB:b.combined,
      processCount:b.processes,sampledProcesses:ids.length,cpuPct:ids.length?delta('cpu')*100/seconds:null,
      footprintMiB:ids.length?ids.reduce((n,id)=>n+after.usage[id].mib,0):null,
      energyMilliwatts:delta('joules')>0?delta('joules')*1000/seconds:null,
      packageIdleWakeups:ids.length?delta('wakes'):null,connections:b.stats.connections,
      messagesOut:b.stats.sent-a.stats.sent,messagesIn:b.stats.received-a.stats.received,
      wireOut:b.stats.bytesOut-a.stats.bytesOut,wireIn:b.stats.bytesIn-a.stats.bytesIn,
      monitorQueries:b.monitors-a.monitors,input:b.events,...check}
    console.log(JSON.stringify(record))
    reports.push(record)
    fs.writeFileSync(join(dir,'cost.json'),JSON.stringify(reports,null,2))
    assert.equal(record.visible,count)
    assert.ok(!count || check.focus)
    assert.equal(record.names,count)
    assert.equal(record.connections,count?1:0)
    assert.ok(!record.input&&!record.captures&&!record.monitorQueries&&record.stable)
    assert.equal(record.mutations,0)
    if(full && count>=5){
      await client.app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1180,800))
      const shot=async n=>{
        await delay(230)
        await p.screenshot({path:join(dir,count+'-'+n+'.png'),scale:'css'})
      }
      await shot('grid')
      const key=peers.at(-1)
      await p.fill('#filterDevices','Stu')
      const before=await p.evaluate(()=>[document.activeElement.id,document.getElementById('filterDevices').value])
      await key.peer.pause(key.id,true)
      await p.waitForSelector('#deviceHome [data-status="paused"]',{state:'attached'})
      assert.deepEqual(await p.evaluate(()=>[document.activeElement.id,document.getElementById('filterDevices').value]),before)
      await p.fill('#filterDevices','')
      await p.click('#listDevices')
      await p.waitForSelector('#deviceHome.compact')
      await p.click('#language')
      await p.emulateMedia({colorScheme:'dark'})
      await shot('list')
      await p.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight))
      const y=await p.evaluate(()=>window.scrollY)
      await key.peer.pause(key.id,false)
      await wait()
      await delay(250)
      assert.equal(await p.evaluate(()=>window.scrollY),y)
      await p.locator('#deviceHome .deviceRow').last().locator('.deviceMore').click()
      await p.fill('#renameDevice','Field draft')
      await p.evaluate(()=>document.getElementById('renameDevice').setSelectionRange(2,4))
      await key.peer.pause(key.id,true)
      await p.waitForSelector('#deviceHome [data-status="paused"]',{state:'attached'})
      assert.deepEqual(await p.evaluate(()=>{
        const el=document.getElementById('renameDevice')
        return [document.activeElement===el,el.value,el.selectionStart,el.selectionEnd]
      }),[true,'Field draft',2,4])
      await shot('details')
      await p.keyboard.press('Escape')
      for(const [w,h] of [[820,620],[540,460],[390,760],[320,420]]){
        await client.app.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setContentSize(...size),[w,h])
        await p.evaluate(()=>window.scrollTo(0,0))
        await shot('compact-'+w)
        const overflow=await p.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)
        assert.equal(overflow,0,'overflow at '+w)
      }
      assert.deepEqual(client.errors,[])
    }
  }finally{
    await env.cleanup()
    cloud.close()
  }
}
async function main(){
  fs.mkdirSync(dir,{recursive:true})
  const sizes=(process.env.LUMA_COUNTS||'0,1,5,20,50').split(',').map(Number)
  for(const count of sizes)await start(count)
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
