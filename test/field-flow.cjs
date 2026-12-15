'use strict'
const assert = require('node:assert/strict')

async function fieldFlow(host,viewer) {
  const h = host.page, v = viewer.page
  await v.evaluate(() => { eventsSent.length = 0; window.dispatchEvent(new Event('blur')); window.dispatchEvent(new Event('focus')) })
  assert.ok(await v.evaluate(() => eventsSent.some(e => e.type==='refresh')))
  const waitFeed = feed => v.waitForFunction(state => document.getElementById('viewer').dataset.feed === state,feed)
  // Synthetic keystrokes exercise the unchanged raw path. A native trial
  // on the Windows runner separately checks the receiving OS.
  assert.equal(await v.getAttribute('#filesButton','data-access'),'off')
  await v.click('#filesButton')
  await v.waitForSelector('#fileDialog')
  assert.equal(await v.isVisible('#fileActions'),false)
  assert.equal(await v.locator('.filePane').count(),0)
  assert.ok((await v.textContent('#fileInfo')).length>18)
  await v.keyboard.press('Escape')
  await v.click('#resume')
  await waitFeed('live')
  await v.focus('#video')
  await v.evaluate(() => { eventsSent.length = 0; window.sentCharacters = [] })
  await v.keyboard.type('LumaDesk test')
  const physical = await v.evaluate(() => eventsSent.filter(e=>e.type==='key' && e.down && !/^Shift/.test(e.code)).map(e=>e.code))
  assert.deepEqual(physical,Array.from('LumaDesk test',x=>x===' '?'Space':'Key'+x.toUpperCase()))
  await v.click('#shortcuts')
  await v.click('#literal')
  await v.evaluate(() => { window.sentCharacters = [] })
  await v.keyboard.type('LumaDesk test')
  assert.equal(await v.evaluate(() => sentCharacters.join('')),'LumaDesk test')
  await v.click('#shortcuts')
  await v.click('#literal')
  await v.evaluate(() => { window.sentCharacters = [] })
  await v.click('#type')
  const composed = 'LumaDesk test  中文\\项目 文件\\V2 (2)🌞.txt'
  await v.keyboard.insertText(composed)
  await v.click('#sendText')
  await v.waitForSelector('#typing',{state:'hidden'})
  assert.equal(await v.evaluate(() => sentCharacters.join('')),composed)
  await v.click('#shortcuts')
  await v.click('[data-key=paste]')
  assert.equal(await v.evaluate(() => sentCharacters.join('')),composed,'Remote paste must not read or retransmit the local clipboard')
  // No screen contents, keys or text can be present in the diagnostics.
  await v.click('#access')
  await v.waitForFunction(() => document.getElementById('perf-0')?.textContent.includes('960') &&
    document.getElementById('perf-13')?.textContent.includes('960'))
  await v.waitForFunction(()=>/Posted to OS|系统已投递/.test(document.getElementById('perf-29')?.textContent || '') &&
    /Yes|是/.test(document.getElementById('perf-30')?.textContent || '') &&
    [26,27,28].every(i=>/[0-9]/.test(document.getElementById('perf-'+i)?.textContent||'')),null,{timeout:7000})
  assert.ok(!(await v.textContent('#diagnostics')).includes('LumaDesk test'))
  assert.equal(await v.isHidden('#diagnosticLimits'),false)
  await v.fill('#limitMbps','8')
  await v.fill('#limitFps','30')
  await v.click('#diagnosticLimits button[type=submit]')
  await v.waitForFunction(() => document.getElementById('perf-6')?.textContent.includes('8 Mbps') &&
    document.getElementById('perf-6')?.textContent.includes('30 fps'))
  assert.ok((await v.textContent('#linkVersions')).includes('→'))
  if (process.env.LUMA_STATS_SHOT) await v.screenshot({path:process.env.LUMA_STATS_SHOT,scale:'css'})
  await v.click('#diagnostics [data-close]')
  await v.click('#resume')
  await waitFeed('live')
  await h.evaluate(async () => {
    const sender = testPeer.getSenders().find(sender=>sender.track?.kind==='video')
    const apply = async enabled => {
      const params = sender.getParameters()
      params.encodings[0].active=enabled
      await sender.setParameters(params)
    }
    window.resumeEncoder = () => apply(true)
    await apply(false)
  })
  await waitFeed('paused')
  await v.evaluate(() => { eventsSent.length=0 })
  await v.mouse.click(310,300)
  await v.keyboard.press('Enter')
  assert.equal(await v.evaluate(()=>eventsSent.filter(e=>['key','text','button'].includes(e.type)).length),0)
  await h.evaluate(() => resumeEncoder())
  await waitFeed('live')
  console.log('Verified physical Space, literal mixed case, committed Unicode, local clipboard isolation, stage measurements, 8 Mbps / 30 fps and stalled encoding')
}
module.exports = {fieldFlow}
