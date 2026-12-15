'use strict'

// Explicit opt-in smoke test. Use ephemeral IDs and encrypted random
// fixtures only. No display, microphone, input or real ICE addresses.
const assert = require('node:assert/strict')
const pairingSocket = require('../ui/pair.js')
const L = require('../ui/protocol.js')
const connections = []
let fail, timer, stage = 'opening'
const stopped = new Promise((_, reject) => { fail = reject })
function open(room, host) {
  const ws = pairingSocket('wss://0.peerjs.com', room, host, require('ws'))
  connections.push(ws)
  return new Promise(resolve => {
    const role = host ? 'host' : 'guest'
    ws.onerror = () => fail(Error(role + ' socket error'))
    ws.onclose = event => fail(Error(role + ' disconnected (' + event.code + ')'))
    ws.onmessage = ({ data }) => data === 'ready' && resolve(ws)
  })
}
async function exercise() {
  const secret = L.random(32)
  const room = await L.room(secret)
  const h = await open(room, true)
  const v = await open(room, false)
  const a = await L.channel(secret, true)
  const b = await L.channel(secret, false)
  for (const [kind, fromHost] of [['hello', false], ['offer', true], ['answer', false], ['ice', true], ['ice', false]]) {
    stage = kind
    const [sender, receiver, writer, reader] = fromHost ? [h, v, a, b] : [v, h, b, a]
    const record = { kind, check: L.random(kind === 'offer' ? 4096 : 32) }
    const received = new Promise(resolve => { receiver.onmessage = ({ data }) => resolve(data) })
    sender.send(await writer.pack(record), kind)
    assert.deepEqual(await reader.unpack(await received), record)
    console.log(kind, fromHost ? 'host to guest' : 'guest to host', 'verified')
  }
}
timer = setTimeout(() => fail(Error('Timed out')), 22000)
Promise.race([exercise(), stopped]).catch(error => {
  console.error(stage, error.message)
  process.exitCode = 1
}).finally(() => {
  clearTimeout(timer)
  connections.forEach(ws => ws.close())
})
