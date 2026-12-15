'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')
const { existsSync } = require('node:fs')
const { join } = require('node:path')
const { execFileSync, spawnSync } = require('node:child_process')
const { createInput, translate } = require('../native/index.cjs')

const bounds = { x: -1440, y: -60, width: 1440, height: 900 }
const display = { bounds, scaleFactor: 1.5 }
const windows = process.platform === 'win32'
const supported = windows || process.platform === 'darwin'
const helper = join(__dirname, '..', 'native', 'bin', windows ? 'input.exe' : 'input')

test('normalized corners cover exactly the selected display', () => {
  assert.deepEqual(translate({ type: 'move', x: 0, y: 0 }, bounds), { type: 'move', x: -1440, y: -60 })
  assert.deepEqual(translate({ type: 'move', x: 1, y: 1 }, bounds), { type: 'move', x: -1, y: 839 })
  assert.deepEqual(translate({ type: 'move', x: 0.5, y: 0.5 }, bounds), { type: 'move', x: -720, y: 390 })
})

test('untrusted fields cannot choose native commands, numbers, or unbounded payloads', () => {
  const move = { type: 'move', x: 0, y: 1 }
  for (const event of [
    null, [], 5, {}, { type: 'keydown' }, { type: 'move' }, { type: '__proto__' },
    ...[-1, 1.01, NaN, Infinity, '0', null, [1]].map(x => ({ ...move, x })),
    { ...move, type: 'wheel', dx: 0, dy: Infinity },
    { ...move, type: 'wheel', dx: 0, dy: 9000 },
    { ...move, type: 'button', down: 'yes', button: 1 },
    { ...move, type: 'button', down: false, button: 3 },
    { ...move, type: 'button', down: true, button: 0, clicks: 4 },
    { type: 'key', code: 0xe04f, down: true }, { type: 'key', code: 'toString', down: true },
    { type: 'key', code: 'KeyA', down: 1 }, { type: 'key', code: 'Unknown', down: true },
    ...['', '\u0000', '\ud800', 'a'.repeat(4097), 42].map(text => ({ type: 'text', text }))
  ]) assert.equal(translate(event, bounds, 'win32'), null)
  assert.deepEqual(translate({ type: 'release', text: 'sensitive', down: true }, bounds), { type: 'release' })
  assert.deepEqual(translate({ ...move, flags: 99, __type: 'unexpected' }, bounds),
    { type: 'move', x: -1440, y: 839 })
})

test('physical key codes distinguish both modifier sides and extended navigation keys', () => {
  for (const [code, win, mac] of [
    ['KeyA', 0x1e, 0], ['KeyZ', 0x2c, 6], ['KeyC', 0x2e, 8], ['Digit0', 0x0b, 29],
    ['ControlRight', 0xe01d, 62], ['ControlLeft', 0x1d, 59], ['MetaLeft', 0xe05b, 55],
    ['MetaRight', 0xe05c, 54], ['ArrowLeft', 0xe04b, 123], ['PageDown', 0xe051, 121],
    ['NumpadEnter', 0xe01c, 76], ['Enter', 28, 36], ['F11', 87, 103]
  ]) {
    const event = { type: 'key', code, down: true }
    assert.equal(translate(event, bounds, 'win32').code, win, code)
    assert.equal(translate(event, bounds, 'darwin').code, mac, code)
  }
})

function buildIfMissing() {
  if (!existsSync(helper)) execFileSync(process.execPath, [join(__dirname, '..', 'native', 'build.cjs')])
}

async function exercise(events) {
  buildIfMissing()
  const errors = [], output = []
  const input = createInput({
    display, dryRun: true, onError: error => errors.push(error), onTrace: e => output.push(e)
  })
  assert.equal(input.send({ type: 'key', code: 'nonexistent', down: true }), false)
  for (const event of events) assert.equal(input.send(event), true)
  const first = input.close()
  assert.equal(first, input.close())
  assert.equal(input.send({ type: 'release' }), false)
  const code = await first
  assert.deepEqual(errors, [])
  assert.equal(code, 0)
  return output
}

test('native dry run tracks drag, DPI, scroll and releases in reverse order on EOF', { skip: !supported }, async () => {
  const traces = await exercise([
    { type: 'key', code: 'ShiftLeft', down: true },
    { type: 'key', code: 'KeyA', down: true },
    { type: 'button', x: 0, y: 0, button: 2, down: true, clicks: 2 },
    { type: 'move', x: 1, y: 1 },
    { type: 'wheel', x: 1, y: 1, dx: 100, dy: -100 }
  ])
  assert.deepEqual(traces.map(t => t.type), ['key', 'key', 'button', 'move', 'wheel', 'button', 'key', 'key'])
  assert.equal(traces[2].clicks, 2)
  assert.equal(traces[2].button, 2)
  assert.equal(traces[3].drag, true)
  assert.equal(traces[3].x, windows ? 719 : -1)
  assert.equal(traces[3].y, windows ? 1289 : 839)
  assert.equal(traces[4].dx, windows ? 120 : -100)
  assert.equal(traces[4].dy, windows ? 120 : 100)
  assert.equal(traces[5].down, false)
  assert.equal(traces[5].button, 2)
  assert.equal(traces[6].code, traces[1].code)
  assert.equal(traces[7].code, traces[0].code)
  assert.equal(traces[7].down, false)
  if (!windows) assert.equal(traces[7].flags, 0)
})

test('viewer blur and duplicate key-up release only held inputs once', { skip: !supported }, async () => {
  const key = { type: 'key', code: 'ControlRight' }
  const traces = await exercise([
    { ...key, down: false }, { ...key, down: true }, { ...key, down: true },
    { type: 'release' }, { type: 'release' }, { ...key, down: false }
  ])
  assert.deepEqual(traces.map(t => t.down), [true, true, false])
})

test('text preserves UTF-16 length without logging content or splitting surrogate pairs', { skip: !supported }, async () => {
  const text = 'x'.repeat(19) + '🚀汉字\n"\\'
  const traces = await exercise([{ type: 'text', text }])
  const lengths = traces.filter(t => t.down).map(t => t.units)
  assert.equal(lengths.reduce((a, b) => a + b, 0), text.length)
  if (!windows) assert.equal(lengths[0], 19)
  assert.equal(JSON.stringify(traces).includes('汉字'), false)
})

test('helper requires explicit mode and unwinds held keys if its stream is corrupt', { skip: !supported }, () => {
  buildIfMissing()
  assert.equal(spawnSync(helper, [], { input: '' }).status, 64)
  const key = translate({ type: 'key', code: 'ShiftRight', down: true }, bounds)
  const result = spawnSync(helper, ['--dry-run'], { encoding: 'utf8', input: JSON.stringify(key) + '\ninvalid\n' })
  assert.equal(result.status, 1)
  const traces = result.stdout.trim().split(/\r?\n/).map(line => JSON.parse(line))
  assert.deepEqual(traces.map(t => t.down), [true, false])
  assert.equal(result.stderr.includes('ShiftRight'), false)
})

test('work area changes do not redirect or interrupt approved screen input', () => {
  const { sameSource } = require('../native/index.cjs')
  const source = { ...display, id: 27, rotation:0 }
  assert.ok(sameSource(source, { ...source, workArea:{ x:1,y:2,width:42,height:27 } }))
  assert.ok(!sameSource(source, null))
  for (const change of [{id:42},{rotation:90},{scaleFactor:1},{bounds:{...bounds,x:5}}]) {
    assert.ok(!sameSource(source,{...source,...change}))
  }
})

test('unknown window focus blocks keys and text and never echoes input content', { skip: !supported }, () => {
  buildIfMissing()
  const packets = [
    {type:'key',down:true,code:37},
    {type:'text',text:'private string',receipt:4}
  ].map(packet => JSON.stringify(packet)+'\n').join('')
  const child = spawnSync(helper, ['--dry-run','0','0','640','480'], {encoding:'utf8',input:packets})
  assert.equal(child.status,0)
  assert.equal(child.stdout.includes('private string'),false)
  assert.deepEqual(child.stdout.trim().split(/\r?\n/).map(JSON.parse),[
    {type:'focus-blocked'}, {type:'focus-blocked',receipt:4}
  ])
})
