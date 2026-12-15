'use strict'

// Test both sides of every wrapping threshold. Include a multi-display,
// cross-OS control session with transfer permissions, and a view-only peer.
const assert=require('node:assert/strict')
const {writeFile}=require('node:fs/promises')
const {setup}=require('./ui-measure.cjs')
const widths=Array.from(new Set([320,360,390,414,480,600,720,768,800,820,900,960,1000,1070,
  1120,1200,1280,1366,1440,1600,...[410,550,660,760,852,944,1024,1112,1360].flatMap(x=>[x-1,x,x+1])])).sort((a,b)=>a-b)

async function verifyToolbar(browser){
  const report=[]
  for(const locale of ['zh-CN','en-US']){
    const page=await browser.newPage({locale,deviceScaleFactor:1.25})
    const errors=[]
    page.on('pageerror',err=>errors.push(err.message))
    try{
      await setup(page,process.cwd())
      await page.evaluate(()=>{
        const $=id=>document.getElementById(id)
        const noop=()=>{}
        const deck=createDeck(shell,{select:noop,add:noop,resume:noop,endAll:noop})
        window.testToolbar=()=>{
          const issues=[]
          let minTarget=Infinity,count=0
          function check(el,context) {
            const r=el.getBoundingClientRect()
            if (!r.width || !el.checkVisibility({visibilityProperty:true})) return
            const center=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)
            if (r.left<-.5 || r.right>innerWidth+.5 || !el.contains(center)) issues.push(context+' hit '+el.id)
            if (!['stats','editTask'].includes(el.id) && el.scrollWidth>el.clientWidth+1) issues.push(context+' clipped '+el.id)
            if (r.width<24 || r.height<24) issues.push(context+' small '+el.id)
            count++
          }
          for (const control of [true,false]){
            const owner={label:'Atlas',multi:true,remote:'win32',control}
            const item={owner,slot:2,label:'Studio',width:2560,height:1600,task:'Design'}
            const tiles=[item,{...item,slot:3},{...item,owner:{...owner,label:'Orchid'}}]
            shell.set('viewing',{platform:'win32',local:'darwin',control,cross:true,target:'Atlas'})
            deck.render(tiles,item)
            $('filesButton').hidden=!control
            $('fileActionName').textContent=shell.lang==='zh'?'收发':'Transfer'
            shell.stats('P2P · 18 ms RTT · 2560×1600 · 46 fps · VP8')
            shell.notice('')
            const geometry=()=>['editTask','focusAgent','fullscreen','stop','access','filesButton',
              'shortcuts','type','addDevice','video'].map(id=>{
              const r=$(id).getBoundingClientRect()
              return [r.left,r.top,r.width,r.height].join()
            }).join('|')
            const before=geometry()
            if(control)$('map').click()
            $('focusAgent').click()
            if (before!==geometry()) issues.push((control?'control':'view only')+' moved on focus')
            if ($('remoteEsc').hidden===control || (!control && !$('mode').disabled)) issues.push('incorrect focus controls')
            shell.notice('')
            for (const state of ['live','local','paused','waiting']){
              shell.feed(state,state==='paused')
              const w=$('target').getBoundingClientRect().width
              minTarget=Math.min(minTarget,w)
              if(w<84) issues.push(state+' lost target '+w)
              for(const button of document.querySelectorAll('.bar button')) check(button,state)
            }
            shell.releaseFocus()
            if ($('mode').disabled || document.activeElement!==$('mode')) issues.push('F6 lost focus')
          }
          return {minTarget,count,issues}
        }
      })
      const rows=[]
      for(const width of widths) {
        await page.setViewportSize({width,height:620})
        const row=await page.evaluate(()=>testToolbar())
        assert.deepEqual(row.issues,[],JSON.stringify({locale,width,...row}))
        rows.push(row)
      }
      assert.deepEqual(errors,[])
      const measurements={locale,widths,checks:rows.reduce((s,r)=>s+r.count,0),
        minimumTargetWidth:Math.min(...rows.map(r=>r.minTarget))}
      report.push(measurements)
      console.log(locale,widths.length,'widths, control and view-only, stable focus, targets and hit areas',measurements.checks)
    } finally { await page.close() }
  }
  if(process.env.LUMA_TOOLBAR) await writeFile(process.env.LUMA_TOOLBAR,JSON.stringify(report,null,2))
}
module.exports=verifyToolbar
if(require.main===module) {
  const {chromium}=require(process.env.DESKTOP_PLAYWRIGHT||'playwright')
  chromium.launch().then(async browser=>{
    try{await verifyToolbar(browser)}finally{await browser.close()}
  }).catch(e=>{console.error(e.stack);process.exitCode=1})
}
