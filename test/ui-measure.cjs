'use strict'

// Fixed renderer workload, independent of capture codecs and the network.
// A new browser context per round. The same interactions run against either
// checkout. None of these fixture messages reach a peer or an OS helper.
const {chromium}=require(process.env.DESKTOP_PLAYWRIGHT || 'playwright')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const fs=require('node:fs/promises')
const assert=require('node:assert/strict')

async function setup(page,root) {
  await page.route('**/client.js',r=>r.fulfill({contentType:'text/javascript',body:''}))
  let version='0.3.3'
  try{version=JSON.parse(await fs.readFile(path.resolve(root,'package.json'),'utf8')).version}
  catch(e){if(e.code!=='ENOENT')throw e}
  await page.addInitScript(({version})=>{
    window.uiBuild=version
    window.desk={platform:navigator.platform.startsWith('Win')?'win32':'darwin',on(){},post(){},
      request:async action=>action==='version'?version:false}
    window.stalls=[]
    new PerformanceObserver(list=>stalls.push(...list.getEntries().map(e=>e.duration))).observe({type:'longtask'})
  },{version})
  await page.goto(pathToFileURL(path.resolve(root,'ui/index.html')).href)
  await page.waitForFunction(()=>!!window.shell)
  await page.evaluate(()=>{
    const $=id=>document.getElementById(id)
    const noop=()=>{}
    shell.bind({agent:noop,mode:noop,literal:noop,map:noop,cancel:noop,local:v=>shell.feed(v?'local':'live')})
    const diag=createDiagnostics(shell,desk,{local:()=>shell.feed('local')})
    const s={remote:'win32',version:uiBuild,hostVersion:uiBuild,control:true,selected:{slot:1},diagnostics:true}
    const screens=[1,2,3].map(slot=>({slot,label:'Panel '+slot,width:2560,height:1600,scale:150,primary:slot===1}))
    const tick=()=>new Promise(resolve=>requestAnimationFrame(resolve))
    const settle=async()=>{await tick(); await tick()}
    const targets=['settings','typing','diagnostics']
    const cycle=async n=>{
      for(let i=0;i<n;i++){
        shell.set('home')
        $('network').click()
        $('public').click()
        $('lan').click()
        $('settings').close()
        shell.set('approving',{code:'128534',screens,canControl:true,defaultName:'Atlas',supportsReturn:true})
        $('displayChoices').querySelectorAll('input')[1].click()
        await tick()
        shell.set('viewing',{platform:'win32',control:true,local:'darwin',cross:true,target:'Atlas'})
        $('focusAgent').click()
        $('focusAgent').click()
        $('type').click()
        $('text').value='LumaDesk test\nDraft'
        $('text').dispatchEvent(new Event('input'))
        $('typing').close()
        diag.start(s)
        $('access').click()
        for(let j=0;j<4;j++){
          const k=i*4+j
          diag.sample(s,{ageMs:k*1500,sourceWidth:2560,sourceHeight:1600,encodedWidth:1280,encodedHeight:800,
            receivedWidth:1280,receivedHeight:800,networkRttMs:k%14,codec:'VP8',route:'P2P',
            presentedFps:35+k%6,sourceFps:50,encodedFps:42,encodeMs:11.25,packetLossPct:0,bufferMs:3+k%5})
          shell.stats('P2P · '+(k%14)+' ms RTT · 1280×800 · 40 fps · VP8')
          await tick()
        }
        $('diagnostics').close()
        diag.end(s)
        await tick()
      }
      shell.set('home')
      await settle()
      if(targets.some(id=>$(id).open)) throw Error('Dialog left open')
    }
    window.liveUpdates=async (diagnostics,n)=>{
      const ui=window.shell
      ui.set('viewing',{platform:'win32',control:true,local:'darwin',cross:true,target:'Atlas'})
      ui.notice('')
      diag.start(s)
      if (diagnostics) $('access').click()
      await settle()
      const update=i=>{
        const sample={ageMs:i*1500,sourceWidth:2560,sourceHeight:1600,encodedWidth:1280,encodedHeight:800,
          receivedWidth:1280,receivedHeight:800,networkRttMs:i%13,codec:'VP8',route:'P2P',
          presentedFps:36+i%5,sourceFps:48,encodedFps:42,encodeMs:11+i%4/10,packetLossPct:0,bufferMs:3+i%5}
        diag.sample(s,sample)
        ui.stats('P2P · '+sample.networkRttMs+' ms RTT · 1280×800 · '+sample.presentedFps+' fps · VP8')
      }
      update(0)
      await settle()
      window.updateSample=async()=>{
        for(let i=1;i<=n;i++) { update(i); await tick() }
      }
      window.finishSample=()=>{
        if(diagnostics) $('diagnostics').close()
        diag.end(s)
        ui.set('home')
      }
    }
    window.workload=cycle
    window.settleUI=settle
  })
}
async function sample(browser,root,round) {
  const ctx=await browser.newContext({viewport:{width:1040,height:720},locale:'zh-CN',deviceScaleFactor:1.5,
    colorScheme:round%2?'dark':'light'})
  const p=await ctx.newPage()
  const warnings=[]
  p.on('pageerror',e=>warnings.push(e.message))
  const cdp=await ctx.newCDPSession(p)
  await cdp.send('Performance.enable')
  const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]))
  await setup(p,root)
  await p.evaluate(async()=>{await workload(3);await settleUI()})
  await cdp.send('HeapProfiler.collectGarbage')
  const ready=await metrics()
  const ui=await p.evaluate(async()=>{
    const gaps=[]
    let last,frame
    function loop(now){if(last!==undefined)gaps.push(now-last);last=now;frame=requestAnimationFrame(loop)}
    frame=requestAnimationFrame(loop)
    stalls.length=0
    const start=performance.now()
    await workload(20)
    cancelAnimationFrame(frame)
    const duration=performance.now()-start
    gaps.sort((a,b)=>a-b)
    return {durationMs:duration,gapP95Ms:gaps[Math.ceil(gaps.length*.95)-1],over32Ms:gaps.filter(g=>g>32).length,
      callbacks:gaps.length,longTasks:stalls.length,domElements:document.querySelectorAll('*').length}
  })
  const after=await metrics()
  await cdp.send('HeapProfiler.collectGarbage')
  const last=await metrics()
  const delta=k=>after[k]-ready[k]
  const refresh={}
  for(const active of [false,true]){
    await p.evaluate(active=>liveUpdates(active,36),active)
    const pre=await metrics()
    await p.evaluate(()=>updateSample())
    const post=await metrics()
    await p.evaluate(()=>finishSample())
    refresh[active?'diagnosticMs':'toolbarMs']=(post.TaskDuration-pre.TaskDuration)*1000/36
  }
  await ctx.close()
  assert.deepEqual(warnings,[])
  return {...ui,...refresh,taskMs:1000*delta('TaskDuration'),scriptMs:1000*delta('ScriptDuration'),
    layoutMs:1000*delta('LayoutDuration'),styleMs:1000*delta('RecalcStyleDuration'),
    layouts:delta('LayoutCount'),styleUpdates:delta('RecalcStyleCount'),heapMiB:last.JSHeapUsedSize/1048576}
}
async function run(){
  const browser=await chromium.launch()
  const data={version:browser.version(),os:process.platform,cycles:20,dpr:1.5,rounds:[]}
  try{
    const before=process.env.LUMA_BEFORE
    const sequence=before?'ABBABAABBAAB':'BBB'
    for(const [i,key] of [...sequence].entries()){
      const root=key==='A'?before:process.cwd()
      const row=await sample(browser,root,i)
      data.rounds.push({key,theme:i%2?'dark':'light',...row})
      console.log(key,i+1,Math.round(row.taskMs)+' ms',row.layouts+' layouts',row.over32Ms+' slow frames')
    }
    const out=process.env.LUMA_MEASURE
    if(out) await fs.writeFile(out,JSON.stringify(data,null,2)+'\n')
  }finally{await browser.close()}
}
if(require.main===module)run().catch(e=>{console.error(e.stack);process.exitCode=1})
module.exports={setup,sample}
