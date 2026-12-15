'use strict'
const {lab,dump}=require('./device-desktop.cjs')
const {chromium}=require(process.env.DESKTOP_PLAYWRIGHT||'playwright')
const {setTimeout:delay}=require('node:timers/promises')
const {join,resolve}=require('node:path')
const {pathToFileURL}=require('node:url')
const fs=require('node:fs/promises')
const assert=require('node:assert/strict')
const output=process.env.LUMA_DEVICE_ART
const before=process.env.LUMA_MAINTENANCE_BASE==='1'
const pkg=require('../package.json')

async function real(){
  const env=lab()
  try{
    for(const lang of ['zh','en']){
      const copy=await env.boot('Review'+lang,{lang,dark:lang==='zh',take:'settings'})
      const p=copy.page
      await p.click('#devicePreferences')
      await p.waitForSelector('#preferences[open]')
      await copy.shot('general')
      if(!before){
        assert.equal(await p.evaluate(async()=> (await desk.settings('install')).error),'permission')
        assert.equal(await p.evaluate(async()=> (await desk.settings('rollback')).error),'permission')
        assert.equal(await p.evaluate(async()=> (await desk.settings('probe')).error),'permission')
        await p.focus('#generalTab')
        await p.keyboard.press('ArrowRight')
        await p.waitForSelector('#permissionList dd')
        assert.equal(await p.getAttribute('#permissionTab','aria-selected'),'true')
        assert.equal(await p.evaluate(()=>captureCount),0)
        await p.click('#checkLocalPermissions')
        assert.equal(await p.evaluate(()=>captureCount),0)
        await copy.shot('permissions')
        await p.focus('#permissionTab')
        await p.keyboard.press('End')
        await p.waitForSelector('#releaseStatus:not(:empty)')
        assert.equal(await p.getAttribute('#updateTab','aria-selected'),'true')
        assert.ok((await p.textContent('#localVersion')).includes(pkg.version))
        await p.click('#checkUpdate')
        await p.waitForSelector('#releaseStatus[data-state=error]')
        assert.equal(await p.isVisible('#installUpdate'),false)
        await copy.shot('updates')
        await p.focus('#updateTab')
        await p.keyboard.press('Home')
        assert.equal(await p.getAttribute('#generalTab','aria-selected'),'true')
      }
      await p.keyboard.press('Escape')
      assert.equal(await p.evaluate(()=>document.activeElement.id),'devicePreferences')
      assert.deepEqual(copy.errors,[])
      await copy.close()
    }
  }catch(e){await dump(env.apps.values());throw e}
  finally{await env.cleanup()}
  console.log('Local settings, keyboard, restored focus, no capture and rejected unattended updates passed')
}
async function layouts(){
  const browser=await chromium.launch()
  let screens=0
  try{
    for(const [w,h,dpr,lang,theme] of [[1096,780,1.5,'zh-CN','dark'],[1000,740,2,'en-US','light'],
      [820,620,1.25,'zh-CN','light'],[960,600,1.75,'en-US','dark'],[390,710,1,'zh-CN','dark'],[320,420,1.25,'en-US','light']]){
      const page=await browser.newPage({viewport:{width:w,height:h},locale:lang,colorScheme:theme,deviceScaleFactor:dpr})
      page.setDefaultTimeout(8000)
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      await page.addInitScript(({version,win})=>{
        const on={}
        const platform=win?'win32':'darwin'
        const release={file:win?'LumaDesk-Setup-x64.exe':'LumaDesk-macOS-arm64-0.7.2.zip',
          sha256:'1e07'.repeat(16),size:149220105,tag:'v0.7.2-preview.1',version:'0.7.2',signature:win?'unsigned':'ad-hoc',
          notes:'Sample release · 试用版本\nVerify before updating. <img src=x onerror=alert(1)>'}
        const data={phase:'idle',current:version,channel:'preview',installed:true}
        const notify=window.simulateProgress=state=>{Object.assign(data,state);on['update-state']?.(data)}
        window.desk={
          platform,on:(name,fn)=>{on[name]=fn},post:()=>{},
          async device(){return {value:{name:'Review',version,rows:[],prefs:{sort:'custom',list:false,background:false},login:false,supportsLogin:true}}},
          async request(op){return op==='version'?version:op==='screen-status'?'granted':false},
          async settings(op,channel){
            if(['permissions','probe'].includes(op))return {value:{mac:!win,installed:true,
              copy:win?'C:\\Users\\Test\\AppData\\Local\\Programs\\LumaDesk\\LumaDesk.exe':'/Users/Test/Applications/LumaDesk.app/Contents/MacOS/LumaDesk',
              input:true,screen:win?'sampled':'denied',access:true,lan:true,internet:true,session:2,elevated:false,profiles:3,
              displays:2,physical:['NE160QDM-NYL','G72 Max']}}
            if(op==='check')notify({channel,phase:'available',candidate:release})
            if(op==='download')notify({phase:'downloading',received:60000})
            return {value:data}
          }
        }
      },{version:pkg.version,win:lang==='en-US'})
      await page.goto(pathToFileURL(resolve('ui/index.html')).href)
      const review=async stage=>{
        const failures=await page.evaluate(()=>{
          const d=document.getElementById('preferences')
          const bad=[]
          for(const el of d.querySelectorAll('button,select,[role=tabpanel],code,progress')){
            const rect=el.getBoundingClientRect()
            if(!rect.width)continue
            if(rect.x<-.25||rect.right>innerWidth+.25||el.scrollWidth>el.clientWidth+2)bad.push(el.id||el.nodeName)
            if(el.nodeName==='BUTTON'&&rect.height<31)bad.push('short '+el.id)
          }
          return bad
        })
        assert.deepEqual(failures,[],w+' '+stage+' '+failures.join(','))
        if(output)await page.screenshot({path:join(output,'fixture-'+w+'-'+stage+'.png'),scale:'css'})
        screens++
      }
      await page.click('#devicePreferences')
      await review('general')
      await page.click('#permissionTab')
      await page.waitForSelector('#permissionList dd')
      await review('permissions')
      await page.click('#updateTab')
      await page.click('#checkUpdate')
      await page.click('#releaseDetails summary')
      assert.equal(await page.locator('#releaseNotes img').count(),0)
      await review('review')
      await page.click('#downloadUpdate')
      const box=await page.locator('#cancelUpdate').boundingBox()
      for(const received of [60000,4400000,78006000,149220105]){
        await page.evaluate(received=>simulateProgress({received}),received)
        assert.deepEqual(await page.locator('#cancelUpdate').boundingBox(),box)
        assert.equal(await page.isVisible('#installUpdate'),false)
      }
      await review('progress')
      await page.evaluate(()=>simulateProgress({phase:'verified',verified:true}))
      await review('verified')
      await page.evaluate(()=>simulateProgress({phase:'error',error:'integrity',verified:false}))
      assert.equal(await page.isVisible('#installUpdate'),false)
      await review('rejected')
      await page.keyboard.press('Escape')
      await delay(40)
      assert.deepEqual(errors,[])
      await page.close()
    }
  }finally{await browser.close()}
  console.log(screens,'synthetic settings states across languages, themes, sizes and DPI checked')
}
async function main(){
  if(output)await fs.mkdir(output,{recursive:true})
  await real()
  if(!before)await layouts()
}
main().catch(e=>{console.error(e.stack?.slice(0,700));process.exitCode=1})
