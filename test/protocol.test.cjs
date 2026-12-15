'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const ws = require('ws')
const { listen } = require('../signaling/server.cjs')
const L = require('../ui/protocol.js')

test('invitation parsing rejects stale keys, arbitrary paths and insecure internet endpoints', () => {
  const key = L.random(32)
  const address = 'wss://signal.example.org'
  const expires = Date.now() + 200000
  const value = L.invite(address, key, expires)
  assert.deepEqual(L.parse(value), { server: address, secret: key, expiresAt: expires })
  assert.throws(() => L.parse(L.invite(address, key, Date.now() - 1)))
  assert.throws(() => L.parse(L.invite(address, L.random(2), expires)))
  for (const url of ['file:///tmp', 'ws://example.org', 'ws://172.32.0.1', 'wss://user@example.org',
    'wss://example.org/extra', 'wss://example.org?foo', 'ws://10.2.0.1.example.org']) assert.throws(() => L.endpoint(url))
})
test('authenticated signaling rejects reflection, replay and tampering', async () => {
  const key = L.random(32)
  const h = await L.channel(key, true), v = await L.channel(key, false)
  const packet = await h.pack({ kind: 'offer' })
  assert.deepEqual(await v.unpack(packet), { kind: 'offer' })
  await assert.rejects(v.unpack(packet))
  await assert.rejects(h.unpack(packet))
  const fresh = await L.channel(key, false)
  await assert.rejects(fresh.unpack(packet.slice(0, 20) + (packet[20] === 'A' ? 'B' : 'A') + packet.slice(21)))
  const wrong = await L.channel(L.random(32), false)
  await assert.rejects(wrong.unpack(packet))
})
test('letterbox, high DPI, rightmost pixel and clamped drags', () => {
  const box = { left: 10, top: 50, width: 1000, height: 800 }
  assert.equal(L.point(box, 2560, 1280, 10, 199), null)
  assert.deepEqual(L.point(box, 2560, 1280, 10, 200), { x: 0, y: 0 })
  assert.deepEqual(L.point(box, 2560, 1280, 1009, 699), { x: 1, y: 1 })
  assert.deepEqual(L.point(box, 2560, 1280, -3, 1000, true), { x: 0, y: 1 })
  assert.equal(L.point(box, 100, 800, 400, 50), null)
})
test('delayed pointer movement cannot cross a mouse button barrier', () => {
  const accept = L.gate()
  const move = { type: 'move', seq: 4, fence: 0 }
  assert.ok(accept(move, true))
  assert.equal(accept(move, true), false)
  assert.equal(accept({ type: 'key', seq: 5, fence: 0 }, true), false)
  assert.ok(accept({ type: 'button', seq: 6, fence: 1 }, false))
  assert.equal(accept({ ...move, seq: 5 }, true), false)
  assert.throws(() => accept({ type: 'button', seq: 9, fence: 3 }, false))
})
test('ephemeral LAN room admits only a single guest and closes with either party', async t => {
  const room = await L.room(L.random(32))
  const hub = await listen({ onlyRoom: room })
  t.after(() => hub.close())
  const open = role => new ws(hub.address + '/v1/' + role + '/' + room)
  const h = open('host')
  assert.equal(String((await once(h, 'message'))[0]), 'ready')
  const v = open('guest')
  await once(v, 'message')
  assert.equal((await once(open('guest'), 'close'))[0], 1008)
  v.send('abc')
  assert.equal(String((await once(h, 'message'))[0]), 'abc')
  h.close()
  await once(v, 'close')
})

test('viewer relay remains local and ICE failures do not masquerade as withdrawal or offline status',()=>{
  const local={turn:'turns:example.org:5349',username:'test',credential:'temporary'}
  const cfg=L.iceOptions('wss://0.peerjs.com',null,local,null)
  assert.equal(cfg.iceServers.length,2)
  assert.equal(cfg.iceServers[1].urls,local.turn)
  assert.deepEqual(L.iceOptions('ws://127.0.0.1:8000',null,null).iceServers,[])
  assert.throws(()=>L.iceOptions('wss://0.peerjs.com',null,{...local,credential:''},null))
  const failed={connectionState:'failed',iceConnectionState:'disconnected'}
  assert.equal(L.connectionFailure(failed,false,false),'direct')
  assert.equal(L.connectionFailure(failed,false,true),'unreachable')
  assert.equal(L.connectionFailure(failed,true,true),'interrupted')
  assert.equal(L.connectionFailure({connectionState:'failed',iceConnectionState:'connected'},false,false),'negotiation')
})
