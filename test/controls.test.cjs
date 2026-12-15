'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { pointerQueue } = require('../ui/controls.js')
const { validTurn } = require('../ui/protocol.js')

function samples() {
  const sent = [], callbacks = new Map()
  let tick = 0, index = 0
  const moves = pointerQueue(item => sent.push(item), { now: () => tick }, {
    setTimeout(callback, delay) { callbacks.set(++index, { callback, due: tick + delay }); return index },
    clearTimeout(id) { callbacks.delete(id) }
  })
  function advance(n) {
    tick += n
    for (const event of callbacks.values()) if (event.due <= tick) event.callback()
  }
  return { moves, sent, advance }
}

test('sparse moves incur no scheduler wait, a high-rate burst keeps its endpoint', () => {
  const { moves, sent, advance } = samples()
  moves.put(1)
  assert.deepEqual(sent, [1])
  for (let i = 2; i <= 100; i++) moves.put(i)
  assert.deepEqual(sent, [1])
  advance(4)
  assert.deepEqual(sent, [1, 100])
  advance(20)
  moves.put(101)
  assert.deepEqual(sent, [1, 100, 101])
})

test('flush before mouse up delivers the last drag sample exactly once', () => {
  const { moves, sent, advance } = samples()
  moves.put('start')
  moves.put('middle')
  moves.put('end')
  moves.flush()
  sent.push('up')
  advance(100)
  assert.deepEqual(sent, ['start', 'end', 'up'])
  moves.put('more')
  moves.put('stale')
  moves.discard()
  advance(100)
  assert.ok(!sent.includes('stale'))
})

test('reject unusable TURN settings before capture and without gathering ICE', () => {
  const base = { urls: 'turns:relay.example.org:5349', username: 'guest', credential: 'ephemeral' }
  for (const invalid of [{username:''}, {credential:' '}, {urls:'turn:relay.example.org:bad'},
    {urls:'turn:relay.example.org:0'}, {urls:'turn:relay.example.org:65536'},
    {urls:'turns:relay.example.org?transport=udp'}, {urls:'turn:relay.example.org?transport=other'},
    {urls:'turn:user@relay.example.org'}, { urls:'turn:.bad.host' }]) {
    assert.equal(validTurn({...base, ...invalid}), false)
  }
  assert.equal(validTurn(base), true)
  assert.equal(validTurn({...base, urls: 'turn:relay.example.org:3478?transport=udp'}), true)
  assert.equal(validTurn({...base, urls: 'turns:[2001:db8::1]:5349?transport=tcp'}), true)
  let closed = 0
  class Check {
    constructor(config) { assert.equal(config.iceCandidatePoolSize, 0) }
    close() { closed++ }
  }
  assert.equal(validTurn(base, Check), true)
  assert.equal(closed, 1)
  assert.equal(validTurn(base, class { constructor() { throw Error('Bad config') } }), false)
})

test('Mac Control stays Ctrl on Windows, Command maps only in the intended direction', () => {
  const { remoteCode, shortcutKeys } = require('../ui/controls.js')
  for (const side of ['Left','Right']) {
    for (const enabled of [true,false]) {
      assert.equal(remoteCode('Control'+side,'darwin','win32',enabled),'Control'+side)
      assert.equal(remoteCode('Meta'+side,'win32','darwin',enabled),'Meta'+side)
    }
    assert.equal(remoteCode('Meta'+side,'darwin','win32',true),'Control'+side)
    assert.equal(remoteCode('Control'+side,'win32','darwin',true),'Meta'+side)
    assert.equal(remoteCode('Meta'+side,'darwin','darwin',true),'Meta'+side)
  }
  assert.deepEqual(shortcutKeys('explorer','win32'), ['MetaLeft','KeyE'])
  assert.deepEqual(shortcutKeys('address','win32'), ['AltLeft','KeyD'])
  assert.deepEqual(shortcutKeys('find','win32'), ['ControlLeft','KeyF'])
  assert.equal(shortcutKeys('address','darwin'),undefined)
  assert.equal(shortcutKeys('toString','win32'),undefined)
})
