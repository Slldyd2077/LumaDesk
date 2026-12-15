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
async function launch(name) {
  const args = ['--user-data-dir=' + join(profiles, name), '--disable-renderer-backgrounding']
  const executablePath = process.env.LUMA_EXECUTABLE || require('electron')
  if (!process.env.LUMA_EXECUTABLE) args.push(join(__dirname, '..'))
  const instance = await _electron.launch({ executablePath, args, env: { ...process.env, LUMA_DRY_RUN: '1' } })
  apps.push(instance)
  const page = await instance.firstWindow({ timeout: 15000 })
  page.setDefaultTimeout(10000)
  page.on('pageerror', err => console.error(name, err.message))
  page.on('console', msg => { if (msg.type() === 'error') console.error(name, msg.text().split('/v1/')[0]) })
  await page.waitForFunction(() => window.shell && window.desk)
  await page.evaluate(() => {
    window.captures = 0
    navigator.mediaDevices.getDisplayMedia = async () => {
      window.captures++
      const c = document.createElement('canvas')
      c.width = 960
      c.height = 540
      const ctx = c.getContext('2d')
      const stream = c.captureStream(24)
      const tick = setInterval(() => {
        if (stream.getVideoTracks()[0].readyState === 'ended') return clearInterval(tick)
        ctx.fillStyle = '#143e8f'
        ctx.fillRect(0, 0, c.width, c.height)
        ctx.fillStyle = '#fff'
        ctx.fillRect((Date.now() / 5) % 900, 50, 50, 50)
      }, 40)
      return stream
    }
  })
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
async function pair(host, guest, button) {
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
  await v.waitForFunction(() => shell.video.videoWidth === 960 && shell.video.readyState >= 2)
  assert.equal(await h.evaluate(() => window.captures), previous + 1)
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
    await v.waitForFunction(() => /fps|P2P|H264|VP[89]/.test(document.querySelector('#stats').textContent))
    const trace = await host.trace()
    assert.ok(trace.some(t => t.type === 'button' && t.down))
    assert.ok(trace.some(t => t.type === 'move' && t.drag))
    assert.ok(trace.some(t => t.type === 'wheel'))
    assert.deepEqual(trace.filter(t => t.type === 'key').map(t => t.down), [true, false])
    assert.ok(trace.some(t => t.type === 'text' && t.units === 4))
    console.log('Video, drag, click, wheel, text, key and blur passed', await v.textContent('#stats'))
  }
  await v.click('#stop')
  await guest.state('home')
  await host.state('error')
  await h.click('#cancel')
}
async function run() {
  const a = await launch('A')
  const b = await launch('B')
  await pair(a, b, '#cancel')
  await pair(a, b, '#approve')
  await pair(b, a, '#viewOnly')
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
