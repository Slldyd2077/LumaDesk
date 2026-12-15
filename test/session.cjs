'use strict'

// No screen recording and no OS input. Both endpoints use the production
// WebRTC path. Only the video source and the final native injection are stubbed.
const { _electron } = require('playwright')
const { join } = require('node:path')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const assert = require('node:assert/strict')
const { setTimeout: delay } = require('node:timers/promises')
const profiles = mkdtempSync(join(tmpdir(), 'lumadesk-'))
const apps = []
const interaction = require('./interaction.cjs')
async function launch(name) {
  const args = ['--user-data-dir=' + join(profiles, name), '--disable-renderer-backgrounding']
  const executablePath = process.env.LUMA_EXECUTABLE || require('electron')
  if (!process.env.LUMA_EXECUTABLE) args.push(process.env.LUMA_ARCHIVE||join(__dirname, '..'))
  const instance = await _electron.launch({ executablePath, args, env: { ...process.env, LUMA_DRY_RUN: '1' } })
  apps.push(instance)
  const page = await instance.firstWindow({ timeout: 15000 })
  page.setDefaultTimeout(30000)
  page.on('pageerror', err => console.error(name, err.message))
  page.on('console', msg => { if (msg.type() === 'error') console.error(name, msg.text().split('wss:')[0].split('/v1/')[0]) })
  await page.waitForFunction(() => window.shell && window.desk)
  await page.evaluate(() => {
    window.captures = 0
    window.displayRequest = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getDisplayMedia = async () => {
      window.captures++
      const c = document.createElement('canvas')
      c.width = 960
      c.height = 540
      const ctx = c.getContext('2d')
      const stream = c.captureStream(24)
      const tick = setInterval(() => {
        if (stream.getVideoTracks()[0].readyState === 'ended') return clearInterval(tick)
        if (window.staticPicture) return
        ctx.fillStyle = '#143e8f'
        ctx.fillRect(0, 0, c.width, c.height)
        ctx.fillStyle = '#fff'
        ctx.fillRect((Date.now() / 5) % 900, 50, 50, 50)
      }, 40)
      return stream
    }
  })
  await interaction.intercept(page)
  return {
    instance, page,
    trace: () => instance.evaluate(() => globalThis.lumaTraces),
    state: async (state) => {
      await page.waitForFunction(expected => [expected, 'error'].includes(document.body.dataset.state), state)
      const actual = await page.getAttribute('body', 'data-state')
      assert.equal(actual, state, 'Expected ' + state + ', got ' + actual + ' ' +
        (actual === 'error' ? await page.textContent('#guide') : ''))
    }
  }
}
async function pair(host, guest, button, interrupted = false) {
  const h = host.page, v = guest.page
  const previous = await h.evaluate(() => window.captures)
  await h.click('#host')
  await host.state('inviting')
  const invite = await h.inputValue('#ticketValue')
  await v.fill('#invite', invite)
  await v.click('#join')
  await guest.state('waiting')
  await host.state('approving')
  assert.match(await h.textContent('#code'), /^\d{6}$/)
  assert.equal(await h.textContent('#code'), await v.textContent('#code'))
  assert.equal(await h.evaluate(() => window.captures), previous)
  if (interrupted) {
    await v.evaluate(() => { window.otherInvite = Luma.invite('wss://signal.example.org', Luma.random(32), Date.now() + 60000) })
    await guest.instance.evaluate(({ BrowserWindow }, link) =>
      BrowserWindow.getAllWindows()[0].webContents.send('link',link), await v.evaluate(() => otherInvite))
    await v.waitForSelector('#incoming')
  } else if (button === '#approve') await interaction.holdFirstFrame(v)
  await h.click(button)
  if (button === '#cancel') {
    await guest.state('error')
    await v.click('#cancel')
    assert.equal(await h.evaluate(() => window.captures), previous)
    console.log('Declined without capture')
    return
  }
  await host.state('sharing')
  await guest.state('viewing')
  if (interrupted) {
    await v.waitForFunction(() => shell.video.videoWidth > 0 && shell.video.readyState >= 2)
    assert.ok(await v.isVisible('#incoming'))
    await v.keyboard.press('Enter')
    await v.waitForSelector('#incoming', {state:'hidden'})
    await v.keyboard.press('Enter')
    assert.equal(await v.getAttribute('#viewer','data-feed'), 'local')
    assert.deepEqual(await v.evaluate(() => eventsSent.filter(e => !['release','select'].includes(e.type))), [])
    await v.click('#resume')
    await v.waitForFunction(() => document.getElementById('viewer').dataset.feed === 'live')
    await v.click('#stop')
    await host.state('ended')
    await h.click('#cancel')
    await guest.state('home')
    console.log('Second invitation during approval cannot unlock input')
    return
  }
  if (button === '#approve') await interaction.beforePicture(v)
  await v.waitForFunction(() => shell.video.videoWidth === 960 && shell.video.readyState >= 2 &&
    document.getElementById('viewer').dataset.feed === 'live')
  assert.equal(await h.evaluate(() => window.captures), previous + 1)
  const quick = await h.evaluate(() => testPeer.getTransceivers()[0].getNegotiatedHeaderExtensions()
    .some(e=>e.uri.endsWith('/playout-delay') && ['sendrecv','sendonly'].includes(e.direction)))
  assert.equal(quick, button !== '#viewOnly' && process.env.LUMA_PUBLIC_TEST !== '1')
  console.log('Negotiated playout request',quick ? 'low latency' : 'standard buffering')
  const box = await v.locator('#video').boundingBox()
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  await v.mouse.click(x, y)
  await v.click('#mode')
  if (button === '#viewOnly') {
    assert.ok(await v.isHidden('#type'))
    await delay(250)
    assert.equal((await host.trace()).length, 0)
    console.log('View-only video decoded without input')
  } else {
    await v.mouse.move(x, y)
    await v.mouse.down()
    await v.mouse.move(x + 60, y + 20, { steps: 5 })
    await delay(60)
    await v.mouse.up()
    await v.mouse.wheel(0, 100)
    await guest.instance.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].webContents.emit('before-input-event',
        { preventDefault() {} }, { type: 'keyDown', code: 'ShiftLeft' })
    })
    await v.click('#type')
    await v.fill('#text', '中文🙂')
    await v.click('#sendText')
    await v.waitForSelector('#typing', {state:'hidden'})
    await v.waitForFunction(() => /fps|P2P|H264|VP[89]/.test(document.querySelector('#stats').textContent))
    await v.click('#focusAgent')
    assert.deepEqual(await v.locator('#video').boundingBox(), box)
    await guest.instance.evaluate(({ BrowserWindow }) => {
      const contents = BrowserWindow.getAllWindows()[0].webContents
      contents.emit('before-input-event', { preventDefault() {} }, { type: 'keyDown', code: 'F6' })
    })
    await v.waitForFunction(() => document.activeElement?.id === 'mode')
    const trace = await host.trace()
    assert.ok(trace.some(t => t.type === 'button' && t.down))
    assert.ok(trace.some(t => t.type === 'move' && t.drag))
    assert.ok(trace.some(t => t.type === 'wheel'))
    assert.deepEqual(trace.filter(t => t.type === 'key').map(t => t.down), [true, false])
    assert.ok(trace.some(t => t.type === 'text' && t.units === 4))
    console.log('Video, drag, click, wheel, text, key and blur passed', await v.textContent('#stats'))
    await v.click('#resume')
    await interaction.verify(host, guest)
    await require('./field-flow.cjs').fieldFlow(host,guest)
  }
  if (button === '#approve') {
    await v.click('#focusAgent')
    const stopped = await guest.instance.evaluate(({BrowserWindow}) => {
      let prevented = false
      const contents = BrowserWindow.getAllWindows()[0].webContents
      contents.emit('before-input-event', {preventDefault() { prevented = true }}, {
        type: 'keyDown', code:'KeyD', alt:true, shift:true,
        meta: process.platform === 'darwin', control: process.platform === 'win32'
      })
      return prevented
    })
    assert.ok(stopped, 'Local emergency shortcut must take priority in Agent focus')
  } else await v.click('#stop')
  await guest.state('home')
  await host.state('ended')
  await h.click('#cancel')
}
async function run() {
  const a = await launch('A')
  const b = await launch('B')
  if (process.env.LUMA_FILES_TEST === '1') return require('./transfer-flow.cjs')(a,b,profiles)
  if (process.env.LUMA_RETURN_TEST === '1') {
    if (process.env.LUMA_PUBLIC_TEST === '1') {
      await a.page.click('#network')
      await a.page.check('#public')
      await a.page.click('#settings button[type=submit]')
    }
    return require('./reconnect-flow.cjs')(a,b)
  }
  if (process.env.LUMA_PUBLIC_TEST === '1') {
    await a.page.click('#network')
    await a.page.check('#public')
    await a.page.click('#settings button[type=submit]')
    return pair(a, b, '#approve')
  }
  if (!process.env.LUMA_GATE_TEST) {
    await pair(a, b, '#cancel')
    await pair(a, b, '#approve')
    await b.page.click('#network')
    await b.page.check('#buffered')
    await b.page.click('#settings button[type=submit]')
    await pair(b, a, '#viewOnly')
    await pair(a, b, '#approve', true)
  }
  const result = await b.page.evaluate(async () => {
    const attempt = async () => {
      try {
        const stream = await window.displayRequest({ video: true, audio: false })
        const tracks = stream.getVideoTracks()
        tracks.forEach(track => track.stop())
        return tracks.length
      } catch { return 0 }
    }
    const before = await attempt()
    const list = await desk.request('displays')
    const selection = [list.screens.find(display => display.primary).slot]
    await desk.request('approve', { control:false, lang:'en', requestId:list.id, selection })
    const approved = await attempt()
    const again = await attempt()
    desk.post('disarm')
    return [before, approved, again]
  })
  assert.deepEqual(result, [0, 1, 0])
  console.log('Only one synthetic window capture per approval')
}
run().catch(async error => {
  for (const app of apps) {
    const page = app.windows()[0]
    if (page) console.error(await page.evaluate(() => [document.body.dataset.state, document.querySelector('#guide')?.textContent]).catch(() => 'closed'))
  }
  console.error(error)
  process.exitCode = 1
}).finally(async () => {
  await Promise.all(apps.map(app => app.close().catch(() => {})))
  rmSync(profiles, { recursive: true, force: true, maxRetries: 3 })
})
