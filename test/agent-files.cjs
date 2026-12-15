'use strict'

// Two simulated OS identities. Use the production UI, WebRTC data channels,
// folder policy and disk receipts. The only OS effects are temporary files.
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { join, resolve } = require('node:path')
const { tmpdir } = require('node:os')
const { pathToFileURL } = require('node:url')
const { createHash } = require('node:crypto')
const { chromium } = require(process.env.DESKTOP_PLAYWRIGHT || 'playwright')
const { listen } = require('../signaling/server.cjs')
const { openFolder } = require('../src/folder.cjs')
const {summarize} = require('../scripts/diagnostics.cjs')
const version = process.env.LUMA_UI_SOURCE ? '0.3.3' : require('../package.json').version
const output = process.env.LUMA_FILES_OUTPUT
const sum = data => createHash('sha256').update(data).digest('hex')
const app = pathToFileURL(resolve(process.env.LUMA_UI_SOURCE||'.','ui/index.html')).href

async function endpoint(browser,platform,host,server,root,locale,config={}) {
  const viewport=config.viewport||{width:1040,height:740}
  const context = await browser.newContext({locale, viewport,
    colorScheme:config.theme||(locale==='zh-CN'?'dark':'light'), ...(output?{recordVideo:{dir:output,size:viewport}}:{})})
  const page = await context.newPage()
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror',e=>errors.push(e.message))
  const folder=await openFolder(root,{transfer:true})
  const {name,token}=folder
  let chosen=false, approved=false
  await page.exposeFunction('folderRequest',async (operation,data)=>{
    if (operation==='choose-folder') {
      assert.equal(!!data.local,!host)
      chosen=true
      return {name,token,path:root}
    }
    if (operation==='approve') {
      assert.ok(host && chosen && data.control && data.allowTransfer && data.folderToken===token)
      approved=true
      return {name,transfer:true}
    }
    assert.equal(operation,'file-operation')
    assert.ok(chosen && (host?approved && data.id==='simulation':data.id===token))
    const request=data.request
    if (request.bytes) request.bytes=Uint8Array.from(request.bytes)
    const res=await folder.query(request,()=>true,()=>assert.fail('Transfer must not open the file'))
    return res.bytes?{...res,bytes:Array.from(res.bytes)}:res
  })
  await page.addInitScript(({host,platform,server,version})=>{
    const screen={slot:1,primary:true,label:'Mock panel',width:960,height:540,scale:100}
    window.trace=[]
    window.requests=[]
    window.desk={
      platform,on(){},
      post(action,body){ if(action==='input') trace.push(body.event.type) },
      async request(operation,data) {
        requests.push(operation)
        if (operation==='lan') return server
        if (operation==='version') return version
        if (operation==='save-stats') { window.savedReport=data; return 'saved' }
        if (operation==='screen-status') return 'granted'
        if (operation==='displays') return {id:'scope',canControl:true,screens:[screen]}
        if (operation==='approve') return {id:'simulation',address:'127.0.0.1',screens:[screen],
          folder:await folderRequest(operation,data)}
        if (operation==='select') return {slot:data.slot,generation:data.generation}
        if (operation==='choose-folder') return folderRequest(operation,data)
        if (operation==='file-operation') {
          if (data.request.bytes) data.request.bytes=Array.from(data.request.bytes)
          const res=await folderRequest(operation,data)
          if (res.bytes) res.bytes=Uint8Array.from(res.bytes)
          return res
        }
        if (operation==='close-folder') return true
        throw Error('Unexpected request '+operation)
      }
    }
    navigator.mediaDevices.getDisplayMedia=async()=>{
      if(!host) throw Error('Viewer attempted capture')
      const c=document.createElement('canvas')
      c.width=960; c.height=540
      const ctx=c.getContext('2d')
      const stream=c.captureStream(20)
      const timer=setInterval(()=>{
        if(!stream.active) return clearInterval(timer)
        ctx.fillStyle='#182346'; ctx.fillRect(0,0,c.width,c.height)
        ctx.fillStyle='#ffffff'; ctx.fillRect((Date.now()/9)%850,40,60,40)
      },50)
      return stream
    }
  },{platform,host,server,version})
  await page.goto(app)
  await page.waitForFunction(()=>window.desk && window.shell)
  return {page,errors,close:async()=>{await context.close();await folder.close()}}
}

async function trial(browser,from,to,locale) {
  const hub=await listen()
  const dir=await fs.mkdtemp(join(tmpdir(),'lumadesk-agent-'))
  const here=join(dir,'Outbox'),there=join(dir,'收件箱')
  const name='Release 版本 (2) 🌞.txt', other='Return 文稿.txt'
  const body='LumaDesk test\r\nLine 2\r\n中文 🌞'
  const reply='D:\\测试 文件\\name.txt'
  const remote=to==='win32'?'Windows':'Mac'
  const local=from==='win32'?'Windows':'Mac'
  const zh=locale==='zh-CN'
  const clients=[]
  try {
    await fs.mkdir(here); await fs.mkdir(there); await fs.mkdir(join(there,'Archive'))
    await fs.writeFile(join(here,name),body)
    await fs.writeFile(join(there,other),'wrong file')
    await fs.writeFile(join(there,'Archive',other),reply)
    const host=await endpoint(browser,to,true,hub.address,there,locale)
    clients.push(host)
    const viewer=await endpoint(browser,from,false,hub.address,here,locale)
    clients.push(viewer)
    const h=host.page,v=viewer.page
    const button = name => v.getByRole('button',{name})
    const shot=async label=>{
      const overflow=await v.evaluate(()=>Array.from(document.querySelectorAll('button,input,dialog')).filter(el=>{
        const r=el.getBoundingClientRect()
        if (!r.width || el.closest('[hidden]')) return false
        return r.left < -.5 || r.right>innerWidth+.5
      }).map(el=>el.id||el.className))
      assert.deepEqual(overflow,[],label)
      if (output) await v.screenshot({path:join(output,local+'-'+label+'.png')})
    }
    await h.click('#host')
    await h.waitForSelector('#ticketValue')
    await v.fill('#invite',await h.inputValue('#ticketValue'))
    await v.click('#join')
    await h.waitForSelector('#approve')
    assert.equal(await h.textContent('#code'),await v.textContent('#code'))
    await h.click('#folderConsent summary')
    await h.click('#chooseRoot')
    assert.equal(await h.isChecked('#transferConsent'),false)
    await h.check('#transferConsent')
    await h.click('#approve')
    await v.waitForFunction(()=>document.body.dataset.state==='error' || document.querySelector('#viewer[data-feed=live]'))
    assert.equal(await v.getAttribute('#viewer','data-feed'),'live')
    const versions=await v.getAttribute('#editTask','aria-description')
    assert.ok(versions.includes(version+' → '+remote+' '+version))
    assert.ok((await v.title()).includes(versions))
    assert.equal(await v.getAttribute('#viewer','data-feed'),'live')
    await v.click('#focusAgent')
    await shot('agent')
    await button(zh?/文件收发/:/File transfer/).click()
    assert.equal(await v.locator('[data-side=local] .fileTools').count(),0)
    await button(zh?/选择本机文件夹/:/Choose local folder/).click()
    await v.locator('[data-action=send]').waitFor()
    await v.locator('[data-action=receive]').waitFor()
    const send=button(zh?/发送文件.*Release/:/Send files.*Release/)
    assert.equal(await send.count(),1)
    assert.ok((await send.getAttribute('aria-label')).includes(local+' → '+remote))
    const sendMode=button(zh?new RegExp('^发送文件 · '+local+' → '+remote+'$'):new RegExp('^Send files · '+local+' → '+remote+'$'))
    const receiveMode=button(zh?new RegExp('^接收文件 · '+remote+' → '+local+'$'):new RegExp('^Receive files · '+remote+' → '+local+'$'))
    await sendMode.click()
    await shot('ready')
    await send.click()
    await v.waitForSelector('[data-direction=send][data-phase=complete]')
    assert.equal(await fs.readFile(join(there,name),'utf8'),body)
    await receiveMode.click()
    const box=v.getByRole('textbox',{name:new RegExp(remote)})
    assert.equal(await box.evaluate(el=>el===document.activeElement),true)
    await box.fill('Return')
    await box.press('Enter')
    const correct=button(zh?/接收文件.*Archive\/Return/:/Receive files.*Archive\/Return/)
    await correct.waitFor()
    assert.equal(await v.locator('[data-action=receive]').count(),2)
    assert.ok((await correct.getAttribute('aria-label')).includes(remote+' → '+local))
    await correct.click()
    await v.waitForSelector('[data-direction=receive][data-phase=complete]')
    await v.locator('#jumpQueue').click()
    assert.equal(await fs.readFile(join(here,other),'utf8'),reply)
    const hashes=await v.locator('.jobReceipt code').allTextContents()
    assert.deepEqual(hashes,[sum(body),sum(reply)])
    assert.equal(await h.evaluate(()=>trace.some(op=>['button','text','key','wheel'].includes(op))),false)
    assert.ok(!(await v.textContent('#fileDialog')).includes(dir),'Do not send absolute roots')
    await shot('verified')
    for (const [width,height] of [[960,600],[390,800],[320,640],[320,420]]) {
      await v.setViewportSize({width,height})
      await receiveMode.click()
      assert.equal(await box.evaluate(el=>el===document.activeElement),true)
      const position=await v.evaluate(()=>{
        const q=document.querySelector('#queueDock').getBoundingClientRect()
        const bottom=document.querySelector('#filePanes').getBoundingClientRect().bottom
        const names=Array.from(document.querySelectorAll('.filePane button,.jobReceipt summary'))
          .map(el=>el.getAttribute('aria-label') || el.textContent)
        return {overlap:bottom>q.top+1,unique:new Set(names).size===names.length}
      })
      assert.ok(!position.overlap && position.unique,JSON.stringify({width,height,position}))
      await shot('receive-'+width+'x'+height)
      await v.locator('#jumpQueue').click()
      await shot('queue-'+width+'x'+height)
    }
    await v.keyboard.press('Escape')
    await v.waitForSelector('#fileDialog',{state:'hidden'})
    assert.equal(await v.getAttribute('#viewer','data-feed'),'local')
    await shot('closed')
    await v.click('#access')
    await v.waitForFunction(()=>!document.querySelector('#saveStats').disabled)
    await v.click('#saveStats')
    const report=await v.evaluate(()=>window.savedReport)
    assert.equal(report.viewer,version)
    assert.equal(report.host,version)
    assert.ok(!JSON.stringify(report).includes('Release 版本'))
    assert.ok(!JSON.stringify(report).includes('Return 文稿'))
    const summary=summarize(report)
    assert.ok(summary.samples>0 && summary.fps.presentedFps?.samples>0)
    assert.equal(summary.viewerOS,from)
    assert.equal(summary.hostOS,to)
    if(output) await fs.writeFile(join(output,local+'-synthetic.json'),JSON.stringify(report))
    await v.click('#diagnostics [data-close]')
    await v.click('#stop')
    await h.waitForSelector('body[data-state=ended]')
    for (const c of clients) assert.deepEqual(c.errors,[])
    console.log(local,'→',remote,locale,'both directions, unique names, receipts, local input isolation, 5 sizes passed')
  } catch(error) {
    for (const {page,errors} of clients) console.error(errors,await page.evaluate(()=>({
      state:document.body.dataset.state,
      requests:window.requests?.slice(-8),
      message:document.querySelector('#guide').textContent, feed:document.querySelector('#viewer').dataset.feed
    })))
    throw error
  } finally {
    for (const c of clients) await c.close()
    hub.close()
    await fs.rm(dir,{recursive:true,force:true,maxRetries:3})
  }
}
async function main(){
  if (output) await fs.mkdir(output,{recursive:true})
  const browser=await chromium.launch()
  try {
    await trial(browser,'darwin','win32','zh-CN')
    await trial(browser,'win32','darwin','en-US')
  } finally { await browser.close() }
}
if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1})
module.exports={endpoint}
