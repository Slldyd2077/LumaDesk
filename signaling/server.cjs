'use strict'

const { createServer } = require('node:http')
const { WebSocketServer } = require('ws')

// One room, one host, one guest. The server has neither invitation keys nor
// WebRTC credentials. Rooms disappear when either party leaves.
async function listen({ host = '127.0.0.1', port = 0, onlyRoom, capacity = 256, ttl = 360000 } = {}) {
  const rooms = new Map()
  // Embedded invitation listeners accept only their own temporary room.
  const inbox = !onlyRoom && require('./presence.cjs').mailboxes(capacity)
  const server = createServer((req, res) => {
    const healthy = req.url === '/health'
    res.writeHead(healthy ? 200 : 404, { 'Cache-Control': 'no-store' })
    res.end(healthy ? 'ok\n' : '')
  })
  server.maxConnections = 2 * capacity + 16
  server.headersTimeout = 8000
  const hub = new WebSocketServer({ server, maxPayload: 65536, perMessageDeflate: false })
  hub.on('connection', (socket, request) => {
    socket.on('error', () => socket.terminate())
    if (inbox && request.url==='/v2/presence') return inbox(socket,request.socket.remoteAddress)
    const match = request.url.match(/^\/v1\/(host|guest)\/([a-f0-9]{64})$/)
    if (!match || (onlyRoom && match[2] !== onlyRoom)) return socket.close(1008)
    const [, role, id] = match
    let room = rooms.get(id)
    if (role === 'host') {
      if (room || rooms.size >= capacity) return socket.close(1008)
      room = { host: socket }
      rooms.set(id, room)
      room.timer = setTimeout(() => destroy(room), ttl)
    } else {
      if (!room || room.guest) return socket.close(1008)
      room.guest = socket
    }
    function destroy(pair) {
      if (rooms.get(id) !== pair) return
      rooms.delete(id)
      clearTimeout(pair.timer)
      pair.host.close()
      pair.guest?.close()
    }
    socket.once('close', () => destroy(room))
    let remaining = 512 * 1024
    let count = 160
    socket.on('message', (data, binary) => {
      const peer = role === 'host' ? room.guest : room.host
      if (binary || !peer || peer.readyState !== 1 || --count < 0 ||
          (remaining -= data.length) < 0 || peer.bufferedAmount > 131072) return destroy(room)
      peer.send(data, { binary: false })
    })
    socket.send('ready')
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, resolve)
  })
  return {
    address: 'ws://' + host + ':' + server.address().port,
    close() {
      for (const socket of hub.clients) socket.terminate()
      hub.close()
      server.close()
      server.closeAllConnections()
    }
  }
}

module.exports = { listen }
if (require.main === module) {
  listen({ host: process.env.HOST || '127.0.0.1', port: Number(process.env.PORT || 8787) })
    .then(service => console.log('Listening on ' + service.address))
    .catch(error => { console.error(error.message); process.exitCode = 1 })
}
