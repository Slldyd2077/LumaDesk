'use strict'

// This runner-only fixture creates the focused target itself. It sends
// only the fixed cases below and does not use the user's desktop or data.
const assert = require('node:assert/strict')
const { _electron } = require('playwright')
const fs = require('node:fs')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { createInput } = require('../native/index.cjs')
const { remoteCode } = require('../ui/controls.js')
if (process.platform !== 'win32' || process.env.GITHUB_ACTIONS !== 'true' ||
    process.env.RUNNER_ENVIRONMENT !== 'github-hosted') throw Error('Disposable Windows runner required')

async function run() {
  const profile = fs.mkdtempSync(join(tmpdir(),'lumadesk-browser-probe-'))
  let app, helper
  const errors = []
  try {
    const entry=join(profile,'probe.cjs')
    fs.writeFileSync(entry, [
      "const { app, BrowserWindow } = require('electron')",
      "app.whenReady().then(() => {",
      "  const win = new BrowserWindow({width:680, height:410, alwaysOnTop:true, webPreferences:{sandbox:true}})",
      "  win.loadFile(require('path').join(__dirname,'test.html'))",
      "})"
    ].join('\n'))
    fs.writeFileSync(join(profile,'test.html'),'<meta charset="utf-8"><title>Isolated browser probe</title><input type="search" autofocus id="q"><textarea id="note"></textarea><div id="pad" style="margin:10px;background:#244696;width:580px;height:210px"></div>')
    app = await _electron.launch({executablePath:require('electron'),args:['--user-data-dir='+join(profile,'profile'),entry]})
    const page = await app.firstWindow()
    const field=page.locator('#q')
    await field.focus()
    async function ownFocus(id='q') {
      assert.ok(await app.evaluate(({ BrowserWindow })=>BrowserWindow.getFocusedWindow()===BrowserWindow.getAllWindows()[0]))
      assert.ok(await page.evaluate(id=>document.hasFocus() && document.activeElement.id===id,id))
    }
    await ownFocus()
    const display=await app.evaluate(({ screen })=>screen.getPrimaryDisplay())
    helper=createInput({display,onError:e=>errors.push(e.message)})
    const key=(code,down)=>assert.ok(helper.send({type:'key',code:remoteCode(code,'darwin','win32',true),down}))
    const expected='LumaDesk test'
    async function match(text) {
      await page.waitForFunction(t=>document.querySelector('#q').value===t,text,{timeout:5000})
      await ownFocus()
      assert.equal(await field.inputValue(),text)
    }
    await ownFocus()
    for (const letter of expected) {
      const shift = /[A-Z]/.test(letter)
      const code = letter === ' ' ? 'Space' : 'Key'+letter.toUpperCase()
      if (shift) key('ShiftLeft',true)
      key(code,true)
      key(code,false)
      if (shift) key('ShiftLeft',false)
    }
    await match(expected)
    console.log('Browser search field matched mixed case and space from physical input')
    for (const modifier of ['MetaLeft','ControlLeft']) {
      await ownFocus()
      key(modifier,true); key('KeyA',true); key('KeyA',false); key(modifier,false)
      await page.waitForFunction(()=>{const q=document.querySelector('#q');return q.selectionStart===0 && q.selectionEnd===q.value.length})
      await ownFocus()
      const text = modifier==='MetaLeft' ? 'D:\\项目 文件\\LumaDesk test 🌞.txt' : 'LumaDesk test'
      assert.ok(helper.send({type:'text',text}))
      await match(text)
      console.log('Mapped select-all and exact Unicode replacement passed',modifier)
    }
    await ownFocus()
    const sample = '  A B  中文\\🌞  '
    await app.evaluate(({clipboard}, text)=>clipboard.writeText(text),sample)
    await field.selectText()
    await ownFocus()
    key('MetaLeft',true); key('KeyV',true); key('KeyV',false); key('MetaLeft',false)
    await match(sample)
    console.log('Synthetic remote clipboard paste matched exactly')
    const note=page.locator('#note')
    const rows=['2026-12-15','2560×1600','LumaDesk test']
    for (const [name,newline] of [['LF','\n'],['CR','\r'],['CRLF','\r\n'],['ShiftReturn',null]]) {
      await note.fill('')
      await ownFocus('note')
      if (newline) {
        assert.ok(helper.send({type:'text',text:rows.join(newline)}))
      } else {
        for (const [i,line] of rows.entries()) {
          await ownFocus('note')
          if (i) {key('ShiftLeft',true);key('Enter',true);key('Enter',false);key('ShiftLeft',false)}
          assert.ok(helper.send({type:'text',text:line}))
        }
      }
      await page.waitForFunction(()=>document.querySelector('#note').value.endsWith('test'),null,{timeout:6000})
      const actual=await note.inputValue()
      console.log('Multiline',name, JSON.stringify({lines:actual.split('\n').length,exact:actual===rows.join('\n')}))
      if (name==='ShiftReturn') assert.equal(actual,rows.join('\n'))
    }
    const pad=await page.locator('#pad').boundingBox()
    const win=await app.evaluate(({BrowserWindow})=>BrowserWindow.getFocusedWindow().getContentBounds())
    await page.evaluate(()=>{
      window.clicks=[]
      const pad=document.getElementById('pad')
      pad.oncontextmenu=e=>e.preventDefault()
      pad.onmousedown=e=>{ e.preventDefault();clicks.push([e.offsetX,e.offsetY,e.button]) }
    })
    const position=(x,y)=>({x:(win.x+pad.x+x-display.bounds.x)/(display.bounds.width-1),
      y:(win.y+pad.y+y-display.bounds.y)/(display.bounds.height-1)})
    for (let i=0;i<12;i++) {
      await ownFocus('note')
      const button=i%3===0?2:0
      const x=i%2?50:470,y=i%2?35:154
      const target=position(x,y)
      if (Object.values(target).some(c=>c<0||c>1)) throw Error('Invalid test target')
      helper.send({type:'move', ...position(530-x,190-y)})
      helper.send({type:'button',button,down:true,...target})
      helper.send({type:'button',button,down:false,...target})
      await page.waitForFunction(i=>clicks.length>i,i,{timeout:5000})
      const [actualX,actualY,actualButton]=await page.evaluate(i=>clicks[i],i)
      assert.ok(Math.abs(actualX-x)<=2 && Math.abs(actualY-y)<=2 && button===actualButton,
        'Expected '+[x,y,button]+' received '+[actualX,actualY,actualButton])
    }
    console.log('Move followed immediately by click in the isolated window passed 12/12')
    assert.deepEqual(errors,[])
  } finally {
    if (helper) await helper.close()
    if (app) await app.close()
    fs.rmSync(profile,{recursive:true,force:true,maxRetries:3})
  }
}
run().catch(e=>{console.error(e.message);process.exitCode=1})
