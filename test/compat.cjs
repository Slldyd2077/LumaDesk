'use strict'

// Load only historical frontend source from a trusted local Git tag. All OS
// calls are fixtures. No clipboard access, window capture or input injection.
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { chromium } = require(process.env.DESKTOP_PLAYWRIGHT || 'playwright')
const { listen } = require('../signaling/server.cjs')
const fs = require('node:fs')
const { join, resolve } = require('node:path')
const { pathToFileURL } = require('node:url')
const { tmpdir } = require('node:os')
const root = fs.mkdtempSync(join(tmpdir(),'lumadesk-compat-'))
const version = require('../package.json').version
async function endpoint(browser,host,old,server) {
  const page = await browser.newPage({viewport:{width:1100,height:740}})
  page.setDefaultTimeout(18000)
  page.on('pageerror',error=>console.error('Client:',error.message))
  await page.addInitScript(({host,old,server,version})=>{
    window.captureCount=0
    window.simulatedInputs=[]
    window.screenStatus=host?'granted':'denied'
    window.fixtureCalls=[]
    const syntheticDisplay={slot:1,label:'Display test',width:960,height:540,primary:true,scale:150}
    window.desk={
      platform:host?'win32':'darwin',
      post(action,payload) {
        if (action==='input') {
          const event=payload.event||payload
          simulatedInputs.push({type:event.type,code:event.code,down:event.down})
        }
      },
      on(){},
      async request(action) {
        fixtureCalls.push(action)
        if (action==='screen-status') return screenStatus
        if (action==='screen-settings' || action==='restart') return false
        if (action==='version') return version
        if (action==='permission') return true
        if (action==='lan') return server
        if (action==='displays') return {id:'mock',screens:[syntheticDisplay],canControl:true}
        if (action==='approve') return old?'127.0.0.1':{id:'test',address:'127.0.0.1',screens:[syntheticDisplay]}
        if (action==='select') return {slot:1,generation:1}
        throw Error('Unexpected API '+action)
      }
    }
    navigator.mediaDevices.getDisplayMedia = async () => {
      captureCount++
      const canvas=document.createElement('canvas')
      canvas.width=960; canvas.height=540
      const stream=canvas.captureStream(24)
      const ctx=canvas.getContext('2d')
      const timer=setInterval(()=>{
        if (!stream.active) return clearInterval(timer)
        ctx.fillStyle='#23448f'; ctx.fillRect(0,0,960,540)
        ctx.fillStyle='white'; ctx.fillRect((Date.now()/8)%810,30,80,60)
      },40)
      return stream
    }
  },{host,old,server,version})
  const path=old?join(root,'index.html'):resolve('ui/index.html')
  await page.goto(pathToFileURL(path).href)
  await page.waitForFunction(()=>window.shell && window.desk)
  return page
}
async function run(browser,legacyHost) {
  const hub=await listen()
  const h=await endpoint(browser,true,legacyHost,hub.address)
  const v=await endpoint(browser,false,!legacyHost,hub.address)
  try {
    if (legacyHost) {
      await v.click('#host')
      await v.waitForSelector('#screenPermission')
      assert.equal(await v.evaluate(()=>captureCount),0)
      assert.ok(!await v.evaluate(()=>fixtureCalls.includes('lan')))
      await v.evaluate(()=>{ window.screenStatus='granted' })
      await v.click('#checkRecording')
      assert.match(await v.textContent('#permissionState'),/allowed|已取得/)
      await v.keyboard.press('Escape')
    }
    await h.click('#host')
    await h.waitForSelector('#ticketValue')
    await v.fill('#invite',await h.inputValue('#ticketValue'))
    await v.click('#join')
    await h.waitForSelector('#approve')
    assert.equal(await h.textContent('#code'),await v.textContent('#code'))
    if (!legacyHost) assert.ok(await h.isHidden('#returnOption'))
    await h.click('#approve')
    await v.waitForFunction(()=>shell.video.readyState>=2 &&
      (!document.querySelector('#viewer').dataset.feed || document.querySelector('#viewer').dataset.feed==='live'))
    await v.click('#video')
    await v.keyboard.press('Meta+a')
    await h.waitForFunction(()=>simulatedInputs.some(e=>e.code==='KeyA' && !e.down))
    assert.deepEqual(await h.evaluate(()=>simulatedInputs.filter(e=>e.type==='key').map(e=>e.code)),
      ['ControlLeft','KeyA','KeyA','ControlLeft'])
    if (legacyHost) {
      const status=await v.getAttribute('#editTask','aria-description')
      assert.match(status,/Windows (version unavailable|未提供版本)/)
      assert.ok((await v.title()).includes(status))
      assert.equal(await v.getAttribute('#viewer','data-feed'),'live')
      await v.click('#focusAgent')
      assert.ok(await v.isVisible('#map'))
      await h.evaluate(()=>{window.simulatedInputs=[]})
      await v.keyboard.press('Control+l')
      await h.waitForFunction(()=>simulatedInputs.some(e=>e.code==='KeyL'&&!e.down))
      assert.deepEqual(await h.evaluate(()=>simulatedInputs.filter(e=>e.type==='key').map(e=>e.code)),
        ['ControlLeft','KeyL','KeyL','ControlLeft'])
      assert.equal(await v.isVisible('#filesButton'),false)
      await v.click('#shortcuts')
      await v.click('[data-key=address]')
      await h.waitForFunction(()=>simulatedInputs.some(e=>e.code==='KeyD'&&!e.down))
      assert.deepEqual(await h.evaluate(()=>simulatedInputs.filter(e=>e.type==='key').slice(-4).map(e=>e.code)),
        ['AltLeft','KeyD','KeyD','AltLeft'])
    }
    await v.click('#stop')
    await v.waitForSelector('body[data-state=home]')
    console.log(legacyHost?'Current viewer / legacy host':'Legacy viewer / current host','passed')
  } catch(error) {
    for(const page of [h,v]) console.error(await page.evaluate(()=>({
      phase:document.body.dataset.state, reason:document.getElementById('guide')?.textContent, video:document.getElementById('video').readyState,
      fixtureCalls,events:simulatedInputs.filter(i=>i.type==='key')
    })))
    throw error
  } finally { await v.close();await h.close();hub.close() }
}
async function main(){
  for(const name of ['index.html','style.css','client.js','controls.js','protocol.js','shell.js','pair.js','quality.js','mark.svg','agent.svg']) {
    const bytes=execFileSync('git',['show','v0.1.2-preview.2:ui/'+name])
    fs.writeFileSync(join(root,name),bytes)
  }
  const browser=await chromium.launch()
  try { await run(browser,true);await run(browser,false) } finally { await browser.close() }
}
main().catch(err=>{console.error(err.stack);process.exitCode=1}).finally(()=>fs.rmSync(root,{recursive:true,force:true}))
