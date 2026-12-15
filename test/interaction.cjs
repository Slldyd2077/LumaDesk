'use strict'
const assert = require('node:assert/strict')
const { setTimeout: delay } = require('node:timers/promises')

async function intercept(page) {
  await page.evaluate(() => {
    const Native = window.RTCPeerConnection
    window.RTCPeerConnection = class extends Native {
      constructor(options) {
        super(options)
        window.testPeer = this
        window.eventsSent = []
      }
      createDataChannel(name, options) {
        const dc = super.createDataChannel(name, options)
        if (name==='files') return dc
        const send = dc.send.bind(dc)
        dc.send = data => {
          if (data.startsWith('{')) {
            const { type, button, down, code, text, x } = JSON.parse(data)
            if (type === 'text' && window.sentCharacters) window.sentCharacters.push(text)
            eventsSent.push({ name, type, button, down, code, units:text?.length, x })
          }
          send(data)
        }
        return dc
      }
    }
  })
}
async function holdFirstFrame(page) {
  await page.evaluate(() => {
    const video = shell.video
    const observe = video.requestVideoFrameCallback.bind(video)
    video.requestVideoFrameCallback = fn => observe((...args) => {
      window.emitFirstFrame = () => {
        video.requestVideoFrameCallback = observe
        fn(...args)
      }
    })
  })
}
async function beforePicture(page) {
  await page.waitForFunction(() => !!window.emitFirstFrame)
  assert.equal(await page.getAttribute('#viewer','data-feed'), 'waiting')
  assert.ok(await page.isDisabled('#type'))
  await page.focus('#video')
  await page.keyboard.press('Enter')
  await page.locator('#video').click()
  await page.mouse.wheel(0, 100)
  await page.evaluate(() => document.getElementById('sendText').click())
  assert.deepEqual(await page.evaluate(() => eventsSent.filter(e => e.type !== 'select')), [])
  await page.evaluate(() => window.emitFirstFrame())
}

async function verify(host, guest) {
  const v = guest.page, h = host.page
  const box = await v.locator('#video').boundingBox()
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  const clear = () => v.evaluate(() => { eventsSent.length = 0 })
  const events = () => v.evaluate(() => eventsSent.filter(e => e.type !== 'release'))
  const buttons = async () => (await events()).filter(e => e.type === 'button').map(e => [e.button, e.down])
  const wait = state => v.waitForFunction(s => document.getElementById('viewer').dataset.feed === s, state, { timeout: 10000 })

  // A mixed-button chord produces pointermove transitions between down and up.
  await v.mouse.move(x, y)
  for (const [first, second, reverse] of [['left', 'right', false],['right','left',false],['middle','left',true],['left','right',true]]) {
    await clear()
    const id = { left:0, middle:1, right:2 }
    await v.mouse.down({ button:first })
    await v.mouse.down({ button:second })
    await v.mouse.up({ button:reverse ? first : second })
    await v.mouse.up({ button:reverse ? second : first })
    assert.deepEqual(await buttons(), [[id[first],true],[id[second],true],[id[reverse ? first : second],false],[id[reverse ? second : first],false]])
  }
  // A burst from a computer-use client must include its intermediate move.
  await clear()
  await v.mouse.down()
  await v.evaluate(() => {
    const r = shell.video.getBoundingClientRect()
    for (const dx of [30, 60]) shell.video.dispatchEvent(new PointerEvent('pointermove', {
      pointerId:1, pointerType:'mouse', buttons:1, button:-1,
      clientX: r.x + r.width / 2 + dx, clientY: r.y + r.height / 2
    }))
  })
  await v.mouse.up()
  await delay(30)
  const drag = await events()
  assert.equal(drag[0].down, true)
  assert.equal(drag.at(-1).down, false)
  assert.equal(drag.at(-2).type, 'move')
  assert.ok(drag.at(-2).x > .55)
  assert.ok(drag.every(event => event.name === 'controls'))

  await v.click('#focusAgent')
  await clear()
  await v.keyboard.press('Escape')
  await v.keyboard.press('Escape')
  assert.deepEqual(await events(), [])
  if (process.platform === 'darwin') {
    await v.keyboard.press('Meta+d')
    assert.ok(!(await events()).some(e => e.code === 'KeyD'))
  }
  await clear()
  await v.click('#remoteEsc')
  assert.deepEqual((await events()).map(e => [e.code, e.down]), [['Escape', true], ['Escape', false]])
  await v.click('#focusAgent')
  assert.match(await v.title(), /^(Windows|Mac) · [A-Z0-9_-]{4}/)

  // A local dialog dismissal cannot deliver an accidental repeated click.
  await v.click('#type')
  const close=await v.locator('#typing [data-close]').boundingBox()
  const cx=close.x+close.width/2,cy=close.y+close.height/2
  await clear()
  await v.mouse.click(cx,cy)
  await v.mouse.click(cx,cy)
  assert.equal(await v.getAttribute('#typing','open'),null)
  assert.deepEqual(await buttons(),[],'Closing a local dialog leaked a repeated press')
  await v.mouse.click(x,y)
  assert.deepEqual(await buttons(),[[0,true],[0,false]],'An intentional press was delayed')
  await v.click('#shortcuts')
  await clear()
  await v.keyboard.press('ArrowDown')
  assert.ok(await v.evaluate(()=>document.activeElement.closest('#keys')!==null))
  await v.keyboard.press('End')
  assert.equal(await v.evaluate(()=>document.activeElement.dataset.key),'release')
  await v.keyboard.press('Escape')
  assert.equal(await v.evaluate(()=>document.activeElement.id),'shortcuts')
  assert.deepEqual(await events(),[],'Local navigation reached the remote desktop')

  // Light dismissal must not also click the remote desktop.
  await v.click('#shortcuts')
  await clear()
  await v.mouse.click(x,y)
  assert.equal(await v.isVisible('#keys'), false)
  assert.deepEqual(await buttons(), [])

  await clear()
  await v.focus('#video')
  await v.mouse.down()
  await v.evaluate(() => shell.video.pause())
  await wait('paused')
  await v.mouse.up()
  await v.keyboard.press('Enter')
  await v.mouse.click(x,y)
  await v.mouse.wheel(0,100)
  assert.equal((await events()).length, 1)
  assert.ok(await v.evaluate(() => eventsSent.some(e => e.type === 'release')))
  assert.ok(await v.isDisabled('#type'))
  await v.click('#resume')
  await wait('live')

  // The media source may disappear while the connection stays healthy.
  await h.evaluate(async () => {
    const sender = testPeer.getSenders().find(s => s.track?.kind === 'video')
    window.savedTrack = sender.track
    window.restoreVideo = () => sender.replaceTrack(savedTrack)
    await sender.replaceTrack(null)
  })
  await wait('paused')
  await clear()
  await v.focus('#video')
  await v.keyboard.press('Enter')
  await v.mouse.click(x,y)
  assert.deepEqual(await events(), [])
  await h.evaluate(() => window.restoreVideo())
  await wait('live')

  // An idle but unchanged picture still accepts input.
  await h.evaluate(() => { window.staticPicture = true })
  await delay(3700)
  await clear()
  await v.mouse.click(x,y)
  assert.deepEqual(await buttons(), [[0,true],[0,false]])
  await h.evaluate(() => { window.staticPicture = false })

  // Keep text intact around UTF-16 boundaries. Only explicit submit sends it.
  for (const n of [1024,1025,4096,4097]) {
    await clear()
    await v.click('#type')
    const text = '汉'.repeat(n-3) + '🌞Z'
    await v.keyboard.insertText(text)
    assert.equal(await v.inputValue('#text'), text)
    if (n > 4096) {
      assert.ok(await v.isDisabled('#sendText'))
      assert.match(await v.textContent('#textError'), /4,?096/)
      assert.equal(await v.getAttribute('#text', 'aria-invalid'), 'true')
      assert.equal(await v.inputValue('#text'), text)
      await v.keyboard.press('Escape')
      assert.deepEqual(await events(), [])
    } else {
      await v.click('#sendText')
      await v.waitForSelector('#typing', {state:'hidden'})
      const payloads = (await events()).filter(e => e.type === 'text')
      assert.deepEqual(payloads.map(e => e.units), [n])
    }
  }

  const emit = (type, code) => guest.instance.evaluate(({BrowserWindow}, options) =>
    BrowserWindow.getAllWindows()[0].webContents.emit('before-input-event', {preventDefault(){}}, options), {type, code})
  await v.focus('#video')
  await clear()
  if (process.platform === 'darwin') {
    await emit('keyDown','MetaLeft')
    await emit('keyDown','KeyV')
    await emit('keyUp','MetaLeft')
    await v.waitForFunction(() => eventsSent.some(e => e.code === 'MetaLeft' && !e.down))
    assert.deepEqual((await events()).map(e => [e.code, e.down]),
      [['MetaLeft',true],['KeyV',true],['KeyV',false],['MetaLeft',false]])
  }
  await emit('keyDown','F6')
  await wait('local')
  await clear()
  await v.mouse.move(x+5,y+5)
  await v.mouse.wheel(0,100)
  await v.mouse.click(x,y)
  await v.keyboard.press('Enter')
  // Enter may activate the local quality button after F6. Input must remain silent.
  assert.deepEqual((await events()).filter(e => e.type !== 'mode'), [])
  await v.click('#resume')
  await wait('live')
  await clear()
  const link = await v.evaluate(() => Luma.invite('wss://signal.example.org', Luma.random(32), Date.now()+60000))
  await guest.instance.evaluate(({BrowserWindow}, value) => BrowserWindow.getAllWindows()[0].webContents.send('link', value), link)
  await v.waitForSelector('#incoming')
  await v.keyboard.press('Enter')
  await wait('local')
  await v.mouse.wheel(0,100)
  assert.deepEqual(await events(), [])
  await v.click('#resume')
  await wait('live')
  await v.click('#type')
  await v.fill('#text','a draft / 未发送')
  await v.evaluate(() => document.getElementById('text').setSelectionRange(2,7))
  await guest.instance.evaluate(({BrowserWindow}, value) => BrowserWindow.getAllWindows()[0].webContents.send('link', value), link)
  await v.click('#stay')
  assert.equal(await v.inputValue('#text'), 'a draft / 未发送')
  assert.ok(await v.isDisabled('#sendText'))
  await v.click('#resumeText')
  assert.ok(await v.isEnabled('#sendText'))
  assert.deepEqual(await v.evaluate(() => {
    const field = document.getElementById('text')
    return [field.selectionStart,field.selectionEnd]
  }), [2,7])
  await v.keyboard.press('Escape')
  console.log('Verified frame gating, pause, detached track, static screen, chords, drag, text, focus and incoming invitation')
}
module.exports = { intercept, holdFirstFrame, beforePicture, verify }
