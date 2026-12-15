'use strict'

// Deliberately synthetic UI state. No clipboard, actual screen or OS input.
// Exercise the same element IDs, roles and local/remote focus boundary as
// automation clients. Live data-channel checks run separately.
const {chromium}=require(process.env.DESKTOP_PLAYWRIGHT || 'playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const {join,resolve}=require('node:path')
const {pathToFileURL}=require('node:url')
const {setup}=require('./ui-measure.cjs')
const output=process.env.LUMA_DESIGN_OUTPUT
const source=resolve(process.env.LUMA_UI_SOURCE||'.')
const recording=process.env.LUMA_WALKTHROUGH==='1'
const comparison=!!process.env.LUMA_UI_SOURCE
const scenarios=[
  [1120,740,'zh-CN','light',2],[1120,740,'en-US','dark',1.5],
  [960,600,'zh-CN','dark',1.25],[960,600,'en-US','light',1],
  [1366,768,'en-US','dark',1.25],[1440,900,'zh-CN','light',2],
  [820,620,'en-US','light',1.5],[768,540,'zh-CN','dark',1],
  [600,540,'en-US','dark',1.5],[414,720,'en-US','light',2],
  [390,800,'zh-CN','light',2],[320,640,'en-US','dark',1.5],[320,420,'zh-CN','light',1]
]
const results=[]
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const frames=async(page)=>page.evaluate(async()=>{
  await Promise.all(document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})))
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))
})
async function draw(page){
  await page.evaluate(()=>{
    const noop=()=>{}
    const ui=shell
    window.actions=[]
    ui.bind({host:()=>actions.push('host'),connect:noop,join:()=>actions.push('join'),agent:noop,mode:noop,map:noop,
      cancel:()=>ui.set('home'),literal:noop,shortcut:noop,refresh:noop,fullscreen:noop,local:v=>ui.feed(v?'local':'live'),text:async()=>true})
    const preview=(n,caption)=>{
      const c=document.createElement('canvas')
      const w=c.width=1440,h=c.height=900
      const ctx=c.getContext('2d')
      const stream=c.captureStream(12)
      const rect=(x,y,a,b,r,color)=>{
        ctx.fillStyle=color
        ctx.beginPath()
        ctx.roundRect(x,y,a,b,r)
        ctx.fill()
      }
      function paint(){
        // A deterministic generated work document. No screenshots of user files.
        rect(0,0,w,h,0,['#b1c6df','#b4cfc9','#b2b9dd'][n])
        rect(120,84,1200,730,18,'#fcfdff')
        rect(120,84,1200,68,[18,18,0,0],'#e8eef6')
        for(let k=0;k<3;k++)rect(150+k*22,112,12,12,6,'#a2aec2')
        ctx.fillStyle='#445877';ctx.font='500 18px system-ui'
        ctx.fillText(caption,258,125)
        ctx.fillText('LumaDesk  /  UI review',1040,125)
        ctx.fillStyle='#1c3252';ctx.font='600 42px system-ui'
        ctx.fillText(['Quarterly report','Creative direction','Project journal'][n],200,250)
        ctx.font='22px system-ui';ctx.fillStyle='#506685'
        ctx.fillText('Workspace    /    2026    /    December',200,302)
        for(let i=0;i<5;i++){
          const y=382+i*71
          rect(200,y,1030,2,0,'#d5deee')
          ctx.fillStyle='#263c59';ctx.font='22px system-ui'
          ctx.fillText(['Design brief','Product review','Engineering notes','Prototype','Handoff checklist'][i],210,y+44)
          ctx.fillStyle='#536b8c';ctx.fillText('Dec '+(15+i),890,y+44)
          ctx.fillStyle='#295ba3';ctx.fillText(['Reviewed','In progress','Draft','In progress','Draft'][i],1060,y+44)
        }
      }
      paint()
      requestAnimationFrame(paint)
      return stream
    }
    const atlas={label:'Atlas',control:true,multi:true,remote:'win32',version:uiBuild,hostVersion:uiBuild}
    const birch={...atlas,label:'Orchid',remote:'darwin'}
    window.surfaces=[
      {owner:atlas,slot:1,primary:true,label:'Laptop',width:2560,height:1600,scale:150,task:'Report',stream:preview(0,'Atlas • Laptop')},
      {owner:atlas,slot:2,label:'Studio',width:2560,height:1440,scale:100,task:'Design',stream:preview(1,'Atlas • Studio')},
      {owner:birch,slot:1,primary:true,label:'Retina',width:2560,height:1600,scale:200,task:'Journal',stream:preview(2,'Orchid • Retina')}]
    window.selected=surfaces[0]
    window.deck=createDeck(ui,{select:item=>{
      window.selected=item
      ui.video.srcObject=item.stream
      ui.video.play().catch(noop)
      deck.render(surfaces,item)
      ui.feed('live')
    },add:noop,resume:noop,endAll:noop})
    window.view=()=>{
      ui.set('viewing',{platform:'win32',local:'darwin',control:true,target:'Atlas',cross:true})
      deck.render(surfaces,selected)
      ui.video.srcObject=selected.stream
      ui.video.play().catch(noop)
      ui.notice('')
      ui.stats('P2P · 9 ms RTT · 1280×800 · 39 fps · VP8')
      document.getElementById('filesButton').hidden=false
    }
    window.sessionView={version:uiBuild,hostVersion:uiBuild,selected:{slot:1},remote:'win32',diagnostics:true,focusState:'explorer'}
    window.panel=createDiagnostics(ui,desk,{local:()=>ui.feed('local')})
    panel.start(sessionView)
    window.sampleUI=n=>panel.sample(sessionView,{ageMs:1500*n,route:'P2P',codec:'VP8',networkRttMs:9,
      sourceWidth:2560,sourceHeight:1600,sourceFps:48,encodedFps:42,encodedWidth:1280,encodedHeight:800,encodeMs:8.1,
      receiveMbps:5.2,sentFps:42,sendMbps:5.3,sendQueueMs:4.8,packetLossPct:0,lostPackets:0,jitterMs:2,
      fpsCap:48,rateCapMbps:16,scale:2,level:0,reason:'none',adjustment:'activity',bufferMs:4,bufferTargetMs:21,
      receiveFps:41,decodedFps:41,receivedWidth:1280,receivedHeight:800,decodeMs:3.4,decoderDrops:0,playbackDrops:0,
      presentedFps:38+n%4,maxFrameGapMs:32,processingMs:11.3,inputAckMs:5.4,fastPlayout:true,encoder:'libvpx',targetMbps:6,availableMbps:8})
    for(let i=1;i<=4;i++)sampleUI(i)
    window.approval=()=>ui.set('approving',{code:'814235',canControl:true,supportsReturn:true,defaultName:'Atlas',
      screens:surfaces.slice(0,2).map(({slot,label,width,height,scale,primary})=>({slot,label,width,height,scale,primary}))})
    window.demoInvite=Luma.invite('wss://signal.example.org',Luma.random(32),Date.now()+240000)
    ui.set('home')
  })
}
async function review(browser,caseRow,record=false){
  const [width,height,locale,colorScheme,deviceScaleFactor]=caseRow
  const viewport={width,height}
  const mode=width+'x'+height+'-'+locale+'-'+colorScheme+'-'+deviceScaleFactor
  const dir=output?join(output,mode):null
  if(dir) await fs.mkdir(dir,{recursive:true})
  const context=await browser.newContext({locale,viewport,colorScheme,deviceScaleFactor,
    reducedMotion:width===390||width===820?'reduce':'no-preference',
    ...(record&&dir?{recordVideo:{dir,size:viewport}}:{})})
  const page=await context.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('requestfailed',r=>{if(r.url().startsWith('file:'))errors.push(r.url().split('/').at(-1))})
  page.setDefaultTimeout(8000)
  const take=async name=>{
    if(!dir) return
    await frames(page)
    await page.screenshot({path:join(dir,name+'.png'),scale:'css'})
    if(record) await sleep(780)
  }
  const show=async expr=>page.evaluate(expr)
  const names=['focusAgent','filesButton','shortcuts','type','fullscreen','stop','editTask','access','map']
  const boxes=async()=>page.evaluate(names=>{
    const data={}
    for(const id of [...names,'video']) {
      const el=document.getElementById(id),r=el.getBoundingClientRect()
      data[id]=[r.left,r.top,r.width,r.height]
    }
    return data
  },names)
  const result={mode}
  try {
    await setup(page,source)
    await draw(page)
    result.homeActions=await show(()=>['host','join'].every(id=>{
      const r=document.getElementById(id).getBoundingClientRect()
      return r.top>=0 && r.bottom<=innerHeight && r.width>=32 && r.height>=32
    }))
    if(!comparison) assert.equal(result.homeActions,true,mode+' missing a primary action')
    await take('home')
    await page.click('#network')
    await take('network')
    if(!comparison) {
      const focused=()=>show(()=>document.activeElement.id)
      assert.equal(await focused(),'lan')
      await page.keyboard.press('Tab')
      assert.equal(await focused(),'buffered')
      await page.keyboard.press('Shift+Tab')
      assert.equal(await focused(),'lan')
      await page.keyboard.press('Shift+Tab')
      assert.ok(await show(()=>document.activeElement.matches('#settings button.primary')))
      await page.keyboard.press('Tab')
      assert.equal(await focused(),'lan')
    }
    await page.keyboard.press('Escape')
    assert.equal(await show(()=>document.activeElement.id),'network')
    await page.fill('#invite','invalid invitation')
    assert.equal(await page.isDisabled('#join'),true)
    await take('invalid')
    await page.fill('#invite',await show(()=>demoInvite))
    await page.click('#join')
    assert.deepEqual(await show(()=>actions),['join'])
    await show(()=>shell.set('waiting',{code:'814235'}))
    await take('waiting')
    await show(()=>approval())
    await page.check('#displayChoices input[value="2"]')
    result.approval=await show(()=>{
      const btn=document.getElementById('approve').getBoundingClientRect()
      const a=document.getElementById('identifyDisplays').getBoundingClientRect()
      const b=document.querySelector('#displayChoices label').getBoundingClientRect()
      return {fits:btn.bottom<=innerHeight,overlap:a.bottom>b.top+1,scrollHeight:document.documentElement.scrollHeight}
    })
    if(!comparison) assert.ok(result.approval.fits&&!result.approval.overlap,mode+JSON.stringify(result.approval))
    await take('approval')
    await show(()=>view())
    await page.waitForFunction(()=>shell.video.readyState>=2)
    await take('viewer')
    const first=await boxes()
    result.controls=await show(()=>{
      const active=Array.from(document.querySelectorAll('#viewer .bar button')).filter(el=>el.getBoundingClientRect().width>0)
      return active.map(el=>{
        const r=el.getBoundingClientRect()
        const at=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)
        return {id:el.id,hit:at===el||el.contains(at),width:r.width,height:r.height,
          fits:r.left>=-.5&&r.right<=innerWidth+.5&&r.top>=0,
          named:!!(el.getAttribute('aria-label')||el.innerText.trim()),tooltip:!!(el.title||el.innerText.trim())}
      })
    })
    if(!comparison){
      for(const control of result.controls) assert.ok(control.fits&&control.hit&&control.named&&control.tooltip,mode+JSON.stringify(control))
    }
    await page.click('#focusAgent')
    await take('focus')
    const second=await boxes()
    await show(()=>{shell.stats('P2P · 123 ms RTT · 2560×1600 · 59 fps · VP8');shell.notice('Local status '.repeat(20))})
    const third=await boxes()
    result.moves=Object.keys(first).filter(id=>JSON.stringify(first[id])!==JSON.stringify(second[id]))
    result.progressMoves=Object.keys(second).filter(id=>JSON.stringify(second[id])!==JSON.stringify(third[id]))
    if(!comparison){
      assert.deepEqual(first.video,second.video,mode)
      assert.deepEqual(result.progressMoves,[],mode)
      assert.deepEqual(result.moves,[],mode)
    }
    await show(()=>{shell.notice('');shell.stats('P2P · 9 ms RTT · 1280×800 · 38 fps · VP8')})
    await page.click('#type')
    await page.fill('#text','LumaDesk test\n文档、路径与文件名\nD:\\Design\\Round 2')
    await take('text')
    await page.keyboard.press('Escape')
    await page.waitForFunction(()=>document.activeElement===shell.video)
    await page.click('#shortcuts')
    await take('shortcuts')
    await page.keyboard.press('Escape')
    assert.equal(await show(()=>document.activeElement.id),'shortcuts')
    await page.click('#access')
    await take('diagnostics')
    await page.fill('#limitMbps','8')
    await page.fill('#limitFps','30')
    const scroll=await show(()=>{
      const area=document.querySelector('.perfBody')
      area.scrollTop=area.scrollHeight
      const before=area.scrollTop
      for(let i=5;i<=30;i++)sampleUI(i)
      return {drift:Math.abs(before-area.scrollTop),focus:document.activeElement.id,value:document.getElementById('limitFps').value}
    })
    assert.equal(scroll.focus,'limitFps')
    assert.equal(scroll.value,'30')
    assert.ok(scroll.drift<=1)
    result.diagnosticScroll=scroll.drift
    await take('limits')
    await page.click('#diagnostics [data-close]')
    await page.click('#resume')
    await show(()=>{shell.releaseFocus()})
    await page.keyboard.press('2')
    assert.equal(await show(()=>selected.slot),2)
    await take('second-display')
    if (width===390 || width===820){
      assert.equal(await show(()=>matchMedia('(prefers-reduced-motion: reduce)').matches),true)
      if(!comparison)assert.equal(await show(()=>document.getAnimations().length),0)
    }
    await show(()=>shell.set('ended',{message:document.documentElement.lang.startsWith('zh')?'连接已结束。':'The session ended.'}))
    await take('ended')
    assert.deepEqual(errors,[])
    results.push(result)
    console.log(mode,result.approval.fits?'approval visible':'approval requires scroll',result.moves.length+' moved controls')
  } catch (e) {
    if(dir) await page.screenshot({path:join(dir,'failure.png')})
    throw e
  } finally {
    await context.close()
    if(record&&dir) await page.video().saveAs(join(dir,'walkthrough.webm'))
  }
}
async function main(){
  const browser=await chromium.launch()
  try {
    const wanted=Number(process.env.LUMA_ONLY_WIDTH)
    for(const row of scenarios.filter(x=>!wanted||x[0]===wanted)) await review(browser,row,recording&&row[0]===1120)
    if(!comparison && !wanted) await require('./toolbar.cjs')(browser)
    if(output) await fs.writeFile(join(output,'assertions.json'),JSON.stringify(results,null,2))
    if(process.env.LUMA_ASSERTIONS) await fs.writeFile(process.env.LUMA_ASSERTIONS,JSON.stringify(results,null,2))
  } finally {await browser.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
