'use strict'

// Exercise native Electron windows with isolated state. No real devices,
// clipboard, user folders, global keys, media or file access are requested.
const { _electron }=require('playwright')
const {join,resolve}=require('node:path')
const {tmpdir}=require('node:os')
const fs=require('node:fs/promises')
const assert=require('node:assert/strict')
const output=process.env.LUMA_SCALE_OUTPUT
const data=[]
const archive=process.argv.includes('--packaged')
  ? resolve('dist','LumaDesk-'+process.platform+'-'+process.arch,
    process.platform==='win32'?'resources/app.asar':'LumaDesk.app/Contents/Resources/app.asar')
  : process.env.LUMA_ARCHIVE
const binary=process.env.LUMA_EXECUTABLE
async function verify(dpr,theme,lang) {
  const root=await fs.mkdtemp(join(tmpdir(),'luma-scale-'))
  const args=['--user-data-dir='+root,'--force-device-scale-factor='+dpr,'--disable-renderer-backgrounding']
  if (!binary) args.push(archive||resolve('.'))
  const app=await _electron.launch({executablePath:binary||require('electron'),args,
    env:{...process.env,LUMA_DRY_RUN:'1'}})
  try {
    const page=await app.firstWindow()
    const errors=[]
    page.on('pageerror',err=>errors.push(err.message))
    const trusted=await app.evaluate(({BrowserWindow,nativeTheme,app},theme)=>{
      if(!Array.isArray(globalThis.lumaTraces))throw Error('dry-run only')
      nativeTheme.themeSource=theme
      const win=BrowserWindow.getAllWindows()[0]
      if (process.env.GITHUB_ACTIONS==='true' && process.env.RUNNER_ENVIRONMENT==='github-hosted') win.showInactive()
      return {version:app.getVersion(),platform:process.platform,nativeDark:nativeTheme.shouldUseDarkColors}
    },theme)
    assert.equal(trusted.version,require('../package.json').version)
    await page.waitForFunction(()=>window.shell && window.desk)
    if (await page.evaluate(()=>shell.lang)!==lang) await page.click('#language')
    // Playwright applies a light media override by default. Explicitly test
    // the intended scheme on the renderer and keep nativeTheme independent.
    await page.emulateMedia({colorScheme:theme})
    await page.waitForFunction(dark=>matchMedia('(prefers-color-scheme: dark)').matches===dark,theme==='dark')
    const suffix=trusted.platform+'-'+theme+'-'+lang+'-'+dpr
    const capture=async(p,name)=>{
      if(!output)return
      await p.evaluate(async()=>await Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{}))))
      await p.screenshot({path:join(output,suffix+'-'+name+'.png'),scale:'css'})
    }
    await page.waitForFunction(v=>document.getElementById('build').textContent.includes(v),trusted.version)
    const info=await page.evaluate(()=>({dpr:devicePixelRatio,dark:matchMedia('(prefers-color-scheme: dark)').matches,viewport:[innerWidth,innerHeight],
      locale:shell.lang,scrollbar:innerWidth-document.documentElement.clientWidth,
      overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
      actionsVisible:['host','join'].every(id=>{
        const r=document.getElementById(id).getBoundingClientRect()
        return r.height>=32 && r.top>=0 && r.bottom<=innerHeight
      }),icons:document.querySelectorAll('svg.icon').length}))
    // Windows reserves space for non-overlay scrollbars inside innerWidth.
    assert.equal(info.overflow,0,JSON.stringify(info))
    assert.ok(info.actionsVisible,JSON.stringify(info))
    assert.ok(info.icons>=15)
    assert.ok(Math.abs(info.dpr-dpr)<0.01,'Unexpected effective scale factor '+info.dpr)
    assert.equal(info.dark,theme==='dark')
    await capture(page,'home')
    await page.click('#network')
    await page.check('#custom')
    await page.fill('#server','wss://signal.example.org')
    await page.click('#settings summary')
    await page.focus('#credential')
    await capture(page,'network')
    await page.keyboard.press('Escape')
    assert.equal(await page.evaluate(()=>document.activeElement.id),'network')
    await page.evaluate(()=>shell.set('approving',{screens:[{slot:1,label:'Notebook',width:2560,height:1600,scale:150,primary:true},
      {slot:2,label:'Studio',width:2560,height:1440,scale:100}],code:'196032',defaultName:'Atlas',canControl:true,supportsReturn:true}))
    await capture(page,'approval')
    assert.ok(await page.evaluate(()=>document.getElementById('approve').getBoundingClientRect().bottom<=innerHeight))
    for(const kind of ['identify','stop']){
      const [badge]=await Promise.all([app.waitForEvent('window'),app.evaluate(async({BrowserWindow,app},input)=>{
        const path=app.getAppPath()
        const {kind,lang}=input
        const identify=kind==='identify'
        const win=new BrowserWindow({width:identify?270:340,height:identify?132:40,frame:false,
          show:false,webPreferences:{contextIsolation:true,sandbox:true,nodeIntegration:false,
            backgroundThrottling:false,preload:path+'/src/'+kind+'.cjs'}})
        await win.loadFile(path+'/ui/'+kind+'.html',{query:{lang,n:'2',label:'Studio',
          dimensions:'2560 × 1440 · 150%',screens:'1,2',control:'1'}})
        // The Windows compositor cannot capture a never-shown native window.
        // Only the disposable hosted runner may display the synthetic badge.
        if(process.env.GITHUB_ACTIONS==='true' && process.env.RUNNER_ENVIRONMENT==='github-hosted')win.showInactive()
      },{kind,lang})])
      await badge.emulateMedia({colorScheme:theme})
      await badge.waitForFunction(()=>!!document.querySelector('strong').textContent)
      if(kind==='stop'){
        const action=await badge.locator('button').boundingBox()
        assert.ok(action.width>=44 && action.height>=30)
        assert.ok((await badge.getAttribute('button','aria-label')).length>0)
      } else {
        assert.equal(await badge.textContent('#n'),'2')
        assert.equal(await badge.textContent('#label'),'Studio')
      }
      assert.ok(await badge.evaluate(()=>document.documentElement.scrollWidth===document.documentElement.clientWidth))
      await capture(badge,kind)
      if(kind==='stop'){
        for(const ask of [false,true]){
          await app.evaluate(({BrowserWindow},ask)=>{
            const win=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('stop.html'))
            win.setSize(570,40)
            win.webContents.send('clipboard-state',{mode:'text',automatic:!ask,reads:2,writes:3,ask:ask?{kind:'text',id:'test'}:null})
          },ask)
          await badge.waitForSelector('section button:visible')
          if(ask)await badge.waitForSelector('section button:enabled')
          await badge.waitForTimeout(500)
          assert.ok(await badge.evaluate(()=>document.documentElement.scrollWidth===document.documentElement.clientWidth &&
            Array.from(document.querySelectorAll('button:not([hidden])')).every(b=>b.clientWidth>=42 &&
              b.getBoundingClientRect().right<=innerWidth && b.hasAttribute('aria-label'))))
          await capture(badge,ask?'clipboard-request':'clipboard-sync')
        }
      }
      await badge.close()
    }
    assert.deepEqual(errors,[])
    const result={...trusted,...info,requestedDpr:dpr,theme,packaged:!!binary,archive:!!archive}
    data.push(result)
    console.log('Native scale review',JSON.stringify(result))
  } finally {
    await app.close()
    await fs.rm(root,{recursive:true,force:true,maxRetries:3})
  }
}
async function main(){
  if(output)await fs.mkdir(output,{recursive:true})
  for(const args of [[1.5,'dark','en'],[2,'light','zh']])await verify(...args)
  if(process.env.LUMA_SCALE_RESULTS)await fs.writeFile(process.env.LUMA_SCALE_RESULTS,JSON.stringify(data,null,2))
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
