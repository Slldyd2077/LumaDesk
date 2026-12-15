'use strict'

// Three real Electron applications and peer connections. The host OS
// inventory and capture sources are simulated, the helpers never inject.
const assert = require('node:assert/strict')
const { join } = require('node:path')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { setTimeout: delay } = require('node:timers/promises')
const { _electron } = require('playwright')
const root = mkdtempSync(join(tmpdir(), 'lumadesk-multi-'))
const clients = []

async function launch(name, colors) {
  const args = ['--user-data-dir=' + join(root,name), '--disable-renderer-backgrounding']
  const hosted = process.env.GITHUB_ACTIONS==='true' && process.env.RUNNER_ENVIRONMENT==='github-hosted'
  if (hosted) args.push('--disable-background-timer-throttling','--disable-backgrounding-occluded-windows')
  if (!process.env.LUMA_EXECUTABLE) args.push(process.env.LUMA_ARCHIVE||join(__dirname,'..'))
  const app = await _electron.launch({ executablePath:process.env.LUMA_EXECUTABLE || require('electron'),
    args, env:{...process.env, LUMA_DRY_RUN:'1'} })
  const page = await app.firstWindow()
  clients.push({ name, app, page })
  page.setDefaultTimeout(20000)
  page.on('pageerror', err => console.error(name,err.message))
  await page.waitForFunction(() => window.shell && window.desk)
  await app.evaluate(({ screen }, count) => {
    if (!Array.isArray(globalThis.lumaTraces)) throw Error('Dry-run mode is required')
    if (!count) return
    const screens = globalThis.demoDisplays = Array.from({length:count}, (_,i) => {
      const bounds = { x:i*960, y:0, width:960, height:540 }
      return { id:100+i, label:['Panel A','Excluded','Panel C'][i], scaleFactor:1, rotation:0, bounds, workArea:bounds }
    })
    Object.defineProperties(globalThis.lumaDisplays, {
      getAllDisplays:{ configurable:true, value:() => screens },
      getPrimaryDisplay:{ configurable:true, value:() => screens[0] }
    })
  },colors.length === 2 ? 3 : colors.length)
  // Do not let a hidden 1 Hz Windows compositor determine switching time.
  // Only the remote runner can display a synthetic viewer window.
  if (hosted && name==='Viewer') await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].showInactive())
  await page.evaluate(({name, colors}) => {
    const RealPeer = RTCPeerConnection
    window.pcs = []
    window.wire = []
    window.RTCPeerConnection = class extends RealPeer {
      constructor(config) { super(config); pcs.push(this) }
      createDataChannel(label, opts) {
        const channel = super.createDataChannel(label,opts)
        const send = channel.send.bind(channel)
        channel.send = data => {
          if (data.startsWith('{')) {
            const packet = JSON.parse(data)
            const { type,slot,generation,down } = packet
            wire.push({ type,slot,generation,down,peer:pcs.indexOf(this) })
            if (type === 'move' && label === 'pointer') {
              window.lateMove = () => send(data)
            }
          }
          send(data)
        }
        return channel
      }
    }
    window.captures = 0
    navigator.mediaDevices.getDisplayMedia = async () => {
      const i = captures++
      const color = colors[i % colors.length]
      const canvas = document.createElement('canvas')
      canvas.width = 960
      canvas.height = 540
      const ctx = canvas.getContext('2d',{alpha:false})
      const stream = canvas.captureStream(30)
      const draw = () => {
        ctx.fillStyle = color
        ctx.fillRect(0,0,960,540)
        ctx.fillStyle = '#ffffff'
        ctx.font = '600 48px system-ui'
        ctx.fillText(name + '   /   ' + (i===1 ? 3 : 1),60,90)
        ctx.fillRect(45 + (Date.now()/12)%780,430,50,12)
      }
      draw()
      const tick = setInterval(() => {
        if (stream.getVideoTracks()[0].readyState === 'ended') return clearInterval(tick)
        draw()
      },32)
      return stream
    }
  },{name,colors})
  return { app,page, events:() => app.evaluate(() => globalThis.lumaTraces) }
}
async function invite(host) {
  await host.page.click('#host')
  await host.page.waitForSelector('#ticketValue')
  return host.page.inputValue('#ticketValue')
}
async function approve(host, viewer, name, extra) {
  const p = host.page
  await p.waitForSelector('#approve')
  assert.equal(await p.textContent('#code'), await viewer.textContent('#code'))
  assert.equal(await p.evaluate(() => captures), 0)
  assert.equal(await p.locator('#displayChoices input').count(), extra ? 3 : 1)
  assert.ok(await p.isChecked('#displayChoices input[value="1"]'))
  await p.uncheck('#displayChoices input[value="1"]')
  assert.ok(await p.isDisabled('#approve') && await p.isDisabled('#viewOnly'))
  await p.check('#displayChoices input[value="1"]')
  if (extra) {
    assert.ok(!(await p.isChecked('#displayChoices input[value="2"]')))
    await p.check('#displayChoices input[value="3"]')
  }
  await p.fill('#shareName',name)
  await p.click('#approve')
  await p.waitForSelector('body[data-state="sharing"]')
  assert.equal(await p.evaluate(() => captures),extra ? 2 : 1)
}
async function nativeSeen(host,predicate) {
  const until = Date.now()+4000
  while (Date.now()<until) {
    if ((await host.events()).some(predicate)) return
    await delay(35)
  }
  throw Error('The expected input did not reach the dry-run helper')
}
async function expectDisplay(page,name,slot,channel,feed='live') {
  await page.waitForFunction(({name,slot,feed}) => {
    const selected = document.querySelector('.tile[aria-pressed=true]')
    return document.body.dataset.state === 'viewing' &&
      document.getElementById('viewer').dataset.feed === feed &&
      document.getElementById('screens').getAttribute('aria-busy') === 'false' &&
      selected?.dataset.slot === String(slot) && selected.textContent.includes(name) &&
      shell.video.readyState >= 2
  },{name,slot,feed})
  const pixel = await page.evaluate(() => {
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(shell.video,0,0,2,2)
    return Array.from(ctx.getImageData(0,0,1,1).data)
  })
  assert.ok(pixel[channel] > 145 && pixel[channel] > Math.max(...pixel.slice(0,3).filter((_,i)=>i!==channel)) + 60,
    'Wrong surface ' + name + '/' + slot + ' ' + pixel.join(','))
}
async function counts(host) {
  return host.page.evaluate(async () => {
    const reports = await pcs.at(-1).getStats()
    return Array.from(reports.values()).filter(v => v.type==='outbound-rtp' && v.kind==='video')
      .map(v => ({ mid:v.mid, frames:v.framesEncoded, time:v.timestamp, width:v.frameWidth }))
  })
}
async function run() {
  const a = await launch('Atlas',['#ce3948','#24ba62'])
  const b = await launch('Birch',['#345ee9'])
  const viewer = await launch('Viewer',[])
  const v = viewer.page
  await v.fill('#invite',await invite(a))
  await v.click('#join')
  await approve(a,v,'Atlas',true)
  await expectDisplay(v,'Atlas',1,0)
  assert.equal(await v.locator('.tile').count(),2)
  assert.equal(await v.locator('.tile[data-slot="2"]').count(),0)
  assert.ok((await v.title()).includes('Panel A'))
  assert.ok(!(await v.textContent('#screens')).includes('Excluded'))
  assert.ok((await v.textContent('#screens')).includes('Panel C'))
  const detailLabel = await v.getAttribute('#mode','aria-label')
  await v.click('#mode')
  const motionLabel = await v.getAttribute('#mode','aria-label')
  assert.notEqual(detailLabel,motionLabel)
  await v.click('#editTask')
  await v.fill('#taskName','Inbox')
  await v.click('#editTaskForm button[type=submit]')
  await v.click('#resume')
  await v.click('#video')
  await v.mouse.move(375,245)
  await delay(80)
  const geometry = await v.locator('#video').boundingBox()
  await v.keyboard.down('Shift')
  await v.locator('.tile').nth(1).click()
  await v.keyboard.up('Shift')
  await expectDisplay(v,'Atlas',3,1)
  assert.equal(await v.getAttribute('#mode','aria-label'),detailLabel)
  const aTrace = await a.events()
  assert.ok(aTrace.some(e => e.display===100 && e.type==='button' && e.down))
  assert.ok(aTrace.some(e => e.display===100 && e.type==='key' && !e.down))
  await v.evaluate(() => lateMove())
  await delay(100)
  assert.ok(!(await a.events()).some(e => e.display===102 && e.type==='move'))
  await v.click('#video')
  await delay(100)
  await nativeSeen(a, e => e.display===102 && e.type==='button' && e.down)
  console.log('Two approved displays, one excluded, distinct pixels, old key release and stale move rejection passed')
  const link = await invite(b)
  await v.click('#addDevice')
  await v.fill('#extraInvite',link)
  await v.fill('#extraTask','Review')
  await v.click('#extraConnect')
  await approve(b,v,'Birch',false)
  await expectDisplay(v,'Birch',1,2)
  assert.ok((await v.title()).includes('Review'))
  assert.equal(await v.locator('.tile').count(),3)
  assert.deepEqual(await v.locator('#video').boundingBox(),geometry)
  const beforeA = (await a.events()).length
  await v.click('#video')
  await delay(120)
  assert.equal((await a.events()).length,beforeA)
  await nativeSeen(b, e => e.type==='button' && e.down)
  await delay(1800)
  const before = await counts(a)
  await delay(4000)
  const after = await counts(a)
  const fps = after.map(item => {
    const prev = before.find(c => c.mid===item.mid)
    return +(1000*(item.frames-prev.frames)/(item.time-prev.time)).toFixed(2)
  })
  assert.equal(fps.length,2)
  console.log('Background host FPS',fps,'widths',after.map(x=>x.width))
  assert.ok(fps.every(v => v > 0 && v <= 3), 'Expected low-rate live previews')
  assert.ok(after.every(i => i.width <= 512))
  if (process.env.LUMA_MULTI_SHOT) await v.screenshot({path: process.env.LUMA_MULTI_SHOT})
  await viewer.app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].webContents.emit(
    'before-input-event', { preventDefault(){} }, { type:'keyDown', code:'F6' }))
  await v.waitForSelector('#resume')
  await v.keyboard.press('1')
  await expectDisplay(v,'Atlas',1,0)
  assert.ok((await v.title()).includes('Inbox'))
  assert.equal(await v.getAttribute('#mode','aria-label'),motionLabel,'Remember the selected quality for this display')
  await v.evaluate(()=>{
    const stage=document.getElementById('viewer')
    const canvas=document.createElement('canvas')
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    window.switchMarks=[]
    let started
    document.getElementById('screens').addEventListener('click',e=>{
      if (e.target.closest('.tile')) started=performance.now()
    },true)
    new MutationObserver(()=>{
      if (started===undefined || stage.dataset.feed!=='live' ||
          document.getElementById('screens').getAttribute('aria-busy')!=='false') return
      const ms=performance.now()-started
      ctx.drawImage(shell.video,0,0,2,2)
      const values=Array.from(ctx.getImageData(0,0,1,1).data).slice(0,3)
      switchMarks.push({ms:Math.round(ms),channel:values.indexOf(Math.max(...values))})
      started=undefined
    }).observe(stage,{attributes:true,attributeFilter:['data-feed']})
  })
  const switches = []
  for (const [i,name,slot,rgb] of [[2,'Birch',1,2],[1,'Atlas',3,1],[0,'Atlas',1,0],[1,'Atlas',3,1]]) {
    const started = performance.now()
    await v.locator('.tile').nth(i).click()
    await expectDisplay(v,name,slot,rgb)
    switches.push(Math.round(performance.now()-started))
    const label = name==='Atlas' && slot===1 ? motionLabel : detailLabel
    assert.equal(await v.getAttribute('#mode','aria-label'),label)
    assert.deepEqual(await v.locator('#video').boundingBox(),geometry)
  }
  const marks=await v.evaluate(()=>switchMarks)
  assert.deepEqual(marks.map(m=>m.channel),[2,1,0,1],'The first input-enabled picture must belong to the selected source')
  console.log('Synthetic click event to live selected color, without Playwright scheduling (ms)',marks.map(m=>m.ms))
  console.log('Synthetic tile click through matching displayed color, including Playwright wait (ms)',switches)
  console.log('F6, number selection, task labels, foreground ownership and repeated switches passed')
  await a.app.evaluate(({screen}) => screen.emit('display-metrics-changed', {}, demoDisplays[1], ['workArea']))
  await delay(100)
  await expectDisplay(v,'Atlas',3,1)
  await a.app.evaluate(({screen}) => {
    const removed = demoDisplays.pop()
    screen.emit('display-removed',{},removed)
  })
  await v.waitForSelector('#resume')
  await expectDisplay(v,'Birch',1,2,'local')
  const n = (await b.events()).length
  await v.mouse.click(400,300)
  await v.keyboard.press('Enter')
  await delay(150)
  assert.equal((await b.events()).length,n,'Input leaked into the fallback display')
  await v.click('#resume')
  await expectDisplay(v,'Birch',1,2)
  await v.click('#stop')
  await b.page.waitForSelector('body[data-state=ended]')
  console.log('Unrelated work area change, active display removal and paused fallback passed')
}
run().catch(async e => {
  console.error(e.message, e.stack?.split('\n').slice(-3))
  for (const c of clients) {
    console.error(c.name, await c.page.evaluate(() => ({
      state:document.body.dataset.state,feed:document.querySelector('#viewer')?.dataset.feed,
      target:document.querySelector('#target')?.textContent, guide:document.getElementById('guide')?.textContent,
      pcs:window.pcs?.map(p=>p.connectionState), tiles:document.querySelectorAll('.tile').length
    })).catch(() => 'closed'))
  }
  process.exitCode=1
}).finally(async () => {
  await Promise.all(clients.map(c => c.app.close().catch(()=>{})))
  rmSync(root,{recursive:true,force:true,maxRetries:3})
})
