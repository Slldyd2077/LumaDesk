'use strict'

// Run with node test/layout.cjs after installing the Playwright Chromium browser.
// Set LUMADESK_LAYOUT_OUTPUT to save recordings and screenshots of the synthetic UI.
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs/promises')
const { pathToFileURL } = require('node:url')
const { chromium } = require(process.env.DESKTOP_PLAYWRIGHT || 'playwright')
const output = process.env.LUMADESK_LAYOUT_OUTPUT
const pages = [
  [1080, 720, 'en-US', 'light'],
  [960, 600, 'zh-CN', 'dark'],
  [390, 800, 'zh-CN', 'light'],
  [320, 640, 'en-US', 'dark'],
  [320, 420, 'zh-CN', 'light']
]

async function check(browser, [width, height, locale, colorScheme]) {
  const viewport = { width, height }
  const context = await browser.newContext({
    viewport, locale, colorScheme,
    recordVideo: output ? { dir: output, size: viewport } : undefined
  })
  const page = await context.newPage()
  const errors = []
  page.setDefaultTimeout(3000)
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/client.js', route => route.fulfill({ contentType: 'text/javascript', body: '' }))
  await page.goto(pathToFileURL(path.resolve(__dirname, '../ui/index.html')).href)
  await page.evaluate(() => {
    window.calls = []
    const methods = ['host', 'join', 'cancel', 'copy', 'approve', 'shortcut', 'mode', 'map', 'text', 'fullscreen']
    shell.bind(Object.fromEntries(methods.map(name => [name, value => calls.push([name, value])])))
    window.example = Luma.invite('wss://signal.example.org', Luma.random(32), Date.now() + 300000)
  })
  const call = () => page.evaluate(() => calls.at(-1))
  const focused = () => page.evaluate(() => document.activeElement.id)
  const inspect = async name => {
    const overflow = await page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement
      const missed = Array.from(document.querySelectorAll('button,input,textarea,video,dialog,h2')).filter(el => {
        // The preview strip is deliberately scrollable. Its scrollport, not
        // all offscreen cards, must fit inside the desktop.
        if (el.closest('#screens')) return false
        const r = el.getBoundingClientRect()
        return r.width > 0 && (r.left < -0.5 || r.right > clientWidth + .5)
      })
      return { missed: missed.map(el => el.id || el.innerText), extra: scrollWidth - clientWidth }
    })
    if (output) await page.screenshot({ path: path.join(output, width + 'x' + height + '-' + name + '.png'), fullPage: true })
    assert.deepEqual(overflow, { missed: [], extra: 0 }, width + 'px ' + name + ' overflows ' + JSON.stringify(overflow))
    assert.deepEqual(errors, [])
  }

  await inspect('home')
  assert(await page.evaluate(() => ['#join span', '#host', '#inviteTip'].every(sel => {
    const el = document.querySelector(sel)
    return el.closest('.sheet') && el.textContent.trim().length > 0
  })))
  assert(await page.isDisabled('#join'))
  await page.fill('#invite', 'invalid')
  assert(await page.isDisabled('#join'))
  await page.evaluate(() => shell.prefill(Luma.invite('wss://0.peerjs.com', Luma.random(32), Date.now() + 300000)))
  assert.match(await page.textContent('#inviteTip'), /wss:\/\/0\.peerjs\.com.*PeerJS.*IP.*ID.*Cloudflare STUN/s)
  await inspect('public-preview')
  await page.evaluate(() => shell.prefill(example))
  assert(await page.isEnabled('#join'))
  assert.match(await page.textContent('#inviteTip'), /wss:\/\/signal\.example\.org/)
  assert.equal(await call(), undefined)
  await page.click('#language')
  assert.equal(await page.inputValue('#invite'), await page.evaluate(() => example))
  await inspect('prefill')
  await page.click('#language')
  await page.click('#host')
  assert.equal((await call())[1].server, '')
  await page.click('#network')
  assert(await page.isChecked('#lan'))
  assert(await page.isHidden('#server'))
  await inspect('local')
  await page.press('#lan', 'ArrowRight')
  assert(await page.isChecked('#public'))
  assert(await page.isHidden('#server'))
  assert.match(await page.textContent('#networkTip'), /wss:\/\/0\.peerjs\.com.*PeerJS.*IP.*ID.*TURN.*Cloudflare STUN/s)
  await inspect('public')
  await page.click('#settings button[type=submit]')
  await page.click('#host')
  assert.equal((await call())[1].server, 'wss://0.peerjs.com')
  await page.click('#network')
  assert(await page.isChecked('#public'))
  await page.check('#custom')
  await page.fill('#server', 'wss://0.peerjs.com/')
  await page.press('#server', 'Enter')
  assert.match(await page.textContent('#validation'), /PeerJS/)
  await page.fill('#server', 'https://invalid.example.org')
  await page.press('#server', 'Enter')
  assert.equal(await page.getAttribute('#server', 'aria-invalid'), 'true')
  await page.press('#server', 'Tab')
  await page.keyboard.press('Shift+Tab')
  assert.equal(await focused(), 'server')
  await page.keyboard.press('Escape')
  assert.equal(await focused(), 'network')
  assert(await page.isEnabled('#join'))
  await page.click('#network')
  assert(await page.isChecked('#public'))
  await page.check('#custom')
  await page.click('summary')
  await page.fill('#server', 'wss://signal.example.org')
  await page.fill('#turn', 'turns:turn.example.org:5349')
  await page.click('#settings button[type=submit]')
  assert.equal(await focused(), 'username')
  await page.fill('#username', 'demo')
  await page.fill('#credential', 'synthetic-test')
  await page.fill('#turn','turns:relay.example.org:bad')
  await page.click('#settings button[type=submit]')
  assert.equal(await focused(), 'turn')
  await page.fill('#turn', 'turns:turn.example.org:5349')
  await page.press('#turn', 'Tab')
  await page.keyboard.press('Tab')
  assert.equal(await focused(), 'credential')
  const credential = await page.locator('#credential').boundingBox()
  const apply = await page.locator('#settings button[type=submit]').boundingBox()
  assert(credential.y + credential.height < apply.y, 'Credential must remain visible above Apply')
  await inspect('settings')
  await page.click('#settings button[type=submit]')
  await page.click('#join')
  assert.equal((await call())[0], 'join')
  await page.evaluate(() => shell.set('waiting', { code: '012345' }))
  await inspect('waiting')
  await page.click('#cancel')
  await page.evaluate(() => shell.set('home'))
  assert.equal(await focused(), 'invite')
  await page.click('#host')
  assert.deepEqual((await call())[1], {
    server: 'wss://signal.example.org', turn: 'turns:turn.example.org:5349',
    username: 'demo', credential: 'synthetic-test'
  })
  await page.evaluate(() => shell.set('preparing'))
  await inspect('preparing')
  await page.evaluate(() => shell.set('inviting', { invite: example, expiresAt: Date.now() + 60000 }))
  await page.click('#copy')
  assert.equal((await call())[0], 'copy')
  await inspect('inviting')
  await page.evaluate(() => shell.set('approving', { code: '012345', canControl: false }))
  assert(await page.isHidden('#approve'))
  await page.click('#viewOnly')
  assert.deepEqual(await call(), ['approve', false])
  await page.evaluate(() => shell.set('approving', { code: '012345', canControl: true }))
  assert.equal(await page.textContent('#code'), '012345')
  assert.equal(await focused(), 'heading')
  await inspect('approving')
  await page.evaluate(() => shell.set('approving', {
    code:'012345',canControl:true,defaultName:'Notepad',
    screens:[1,2,3].map(slot=>({slot,primary:slot === 2,width:2560,height:1440}))
  }))
  const selected = '#displayChoices input[value="2"]'
  assert.ok(await page.isChecked(selected))
  await page.uncheck(selected)
  assert.ok(await page.isDisabled('#approve'))
  await page.check('#displayChoices input[value="1"]')
  await page.check('#displayChoices input[value="3"]')
  await inspect('scope')
  await page.evaluate(() => shell.set('approving',{code:'012345',canControl:true}))
  await page.click('#approve')
  assert.deepEqual(await call(), ['approve', true])
  await page.evaluate(() => shell.set('connecting'))
  await inspect('connecting')
  await page.evaluate(() => shell.set('sharing', { control: true }))
  await inspect('sharing')
  await page.evaluate(() => shell.set('viewing', { control: false }))
  assert(await page.isHidden('#type'))
  assert(await page.isHidden('#map'))
  await inspect('view-only')
  await page.evaluate(() => shell.set('viewing', { control: true, cross: true, target: 'Windows · 9DH2' }))
  assert.equal(await focused(), 'video')
  await page.evaluate(() => { shell.releaseFocus(); shell.notice('') })
  assert.equal(await focused(), 'mode')
  const bounds = await page.locator('#video').boundingBox()
  assert.equal(bounds.x, 0)
  assert.equal(bounds.width, width)
  assert.equal(bounds.y + bounds.height, height)
  await page.evaluate(() => shell.stats('1920 × 1080 · 60 fps · 27 ms · ' + 'A'.repeat(150)))
  await inspect('viewer')
  await page.click('#mode')
  assert.deepEqual(await call(), ['mode', 'motion'])
  await page.click('#focusAgent')
  assert(await page.isHidden('#mode'))
  assert(await page.isVisible('#stop'))
  assert.deepEqual(await page.locator('#video').boundingBox(), bounds)
  await inspect('agent-focus')
  await page.evaluate(() => shell.releaseFocus())
  assert.equal(await focused(), 'mode')
  assert.deepEqual(await page.locator('#video').boundingBox(), bounds)
  await page.evaluate(() => shell.feed('local'))
  await inspect('paused-local')
  assert(await page.isDisabled('#type'))
  await page.evaluate(() => shell.pendingLink(example))
  await inspect('pending')
  await page.keyboard.press('Escape')
  await page.evaluate(() => shell.feed('live'))
  await page.click('#map')
  assert.deepEqual(await call(), ['map', false])
  await page.evaluate(() => shell.notice('Test notice'.repeat(25)))
  await inspect('notice')
  assert.deepEqual(await page.locator('#video').boundingBox(), bounds)
  await page.click('#shortcuts')
  await inspect('shortcuts')
  await page.click('[data-key=release]')
  assert.deepEqual(await call(), ['shortcut', 'release'])
  await page.click('#type')
  await page.fill('#text', 'Hello 你好')
  await inspect('text')
  await page.click('#sendText')
  assert.deepEqual(await call(), ['text', 'Hello 你好'])
  await page.waitForFunction(() => document.activeElement === shell.video)
  assert.deepEqual(await page.locator('#video').boundingBox(), bounds)
  await page.evaluate(() => {
    const one = { label: 'Atlas', multi:true, control:true }
    const two = { label: 'Birch', multi:true, control:true }
    window.items = [1,3,1].map((slot,i) => ({owner:i===2 ? two : one, width:1920,height:1080,
      task: ['Notes','Mail','Review'][i], slot }))
    window.deckTest = createDeck(shell, {
      select:item => deckTest.render(items,item), endAll(){}, add(){}, resume(){}
    })
    deckTest.render(items,items[2])
  })
  const live = await page.locator('#video').boundingBox()
  await inspect('multi')
  assert.equal(await page.locator('.tile').count(),3)
  for (const index of [0,1,2]) {
    await page.locator('.tile').nth(index).click()
    assert.equal(await page.locator('.tile').nth(index).getAttribute('aria-pressed'),'true')
    assert.deepEqual(await page.locator('#video').boundingBox(),live)
  }
  await page.click('#addDevice')
  await page.fill('#extraInvite','invalid')
  assert.ok(await page.isDisabled('#extraConnect'))
  await page.fill('#extraInvite',await page.evaluate(()=>example))
  assert.ok(await page.isEnabled('#extraConnect'))
  await inspect('add-computer')
  await page.keyboard.press('Escape')
  await page.click('#editTask')
  await page.fill('#taskName','Task example')
  await page.click('#editTaskForm button[type=submit]')
  assert.ok((await page.title()).includes('Task example'))
  await page.evaluate(() => shell.feed('local'))
  await inspect('multi-local')
  await page.evaluate(() => shell.feed('live'))
  await page.click('#stop')
  assert.equal((await call())[0], 'cancel')
  await page.evaluate(() => shell.set('error', { message: 'Network failure '.repeat(20) }))
  await inspect('error')
  await context.close()
  console.log(width + 'px ' + locale + ' ' + colorScheme + ' passed')
}

async function main() {
  if (output) await fs.mkdir(output, { recursive: true })
  const browser = await chromium.launch()
  try {
    for (const viewport of pages) await check(browser, viewport)
  } finally { await browser.close() }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
