'use strict'

// PeerServer signaling protocol. Route only authenticated, encrypted WebRTC
// setup records through the shared service. No audio, video or input here.
function pairingSocket(server, room, host, WebSocketImpl = WebSocket) {
  if (server !== 'wss://0.peerjs.com') {
    return new WebSocketImpl(server + '/v1/' + (host ? 'host' : 'guest') + '/' + room)
  }
  if (!/^[a-f0-9]{64}$/.test(room)) throw Error('Invalid room')
  const names = [room.slice(0, 32), room.slice(32)].map(value => 'luma-' + value)
  const [id, dst] = host ? names : names.reverse()
  const token = crypto.randomUUID()
  // PeerJS 1.5.5 wire format. The ephemeral token and identifiers are not
  // authentication credentials. Peers authenticate each encrypted record.
  const query = new URLSearchParams({ key: 'peerjs', id, token, version: '1.5.5' })
  const link = new WebSocketImpl(server + '/peerjs?' + query)
  let heartbeat, ready = false, contacted = false, closed = false
  function transmit(message) {
    if (link.readyState === 1) link.send(JSON.stringify(message))
  }
  const connectionId = 'mc_' + room.slice(0, 16)
  const sealed = value => typeof value === 'string' && value.length <= 65536 &&
    /^[a-zA-Z0-9_-]{16}\.[a-zA-Z0-9_-]{22,}$/.test(value)
  // Use a session-level SDP extension for our authenticated signaling.
  // The network-facing description contains no media addresses or keys.
  const header = 'v=0\r\no=- 0 0 IN IP4 0.0.0.0\r\ns=LumaDesk\r\nt=0 0\r\na=x-lumadesk-v1:'
  const transport = {
    close() {
      if (closed) return
      closed = true
      clearInterval(heartbeat)
      if (contacted) transmit({ type: 'LEAVE', dst })
      link.close()
    },
    send(data, kind) {
      if (!ready || closed || link.readyState !== 1) throw Error('Closed')
      if (!sealed(data) || !['hello', 'offer', 'answer', 'ice'].includes(kind)) throw Error('Invalid signal')
      contacted = true
      const type = kind === 'ice' ? 'CANDIDATE' : kind === 'answer' ? 'ANSWER' : 'OFFER'
      const payload = { type: 'media', connectionId }
      if (kind === 'ice') payload.candidate = { candidate: data, sdpMid: '0', sdpMLineIndex: 0 }
      else payload.sdp = { type: type.toLowerCase(), sdp: header + data + '\r\n' }
      transmit({ type, payload, dst })
    }
  }
  link.onclose = event => { closed = true; clearInterval(heartbeat); transport.onclose?.(event) }
  link.onerror = () => transport.onerror?.()
  link.onmessage = ({ data }) => {
    if (closed) return
    if (typeof data !== 'string' || data.length > 68000) return transport.close()
    let message
    try { message = JSON.parse(data) } catch { return transport.close() }
    if (message?.type === 'OPEN' && !ready) {
      ready = true
      heartbeat = setInterval(() => transmit({ type: 'HEARTBEAT' }), 5000)
      return transport.onmessage?.({ data: 'ready' })
    }
    if (['ID-TAKEN', 'INVALID-KEY', 'EXPIRE', 'ERROR'].includes(message?.type)) return transport.close()
    if (!ready || message?.src !== dst) return
    if (message.type === 'LEAVE') return transport.close()
    if (!['OFFER', 'ANSWER', 'CANDIDATE'].includes(message.type) ||
        message.payload?.connectionId !== connectionId || message.payload.type !== 'media') return
    const sdp = message.payload.sdp?.sdp
    const encrypted = message.type === 'CANDIDATE'
      ? message.payload.candidate?.candidate
      : typeof sdp === 'string' && sdp.startsWith(header) && sdp.endsWith('\r\n') && sdp.slice(header.length, -2)
    if (!sealed(encrypted)) return
    contacted = true
    transport.onmessage?.({ data: encrypted })
  }
  return transport
}

if (typeof module !== 'undefined') module.exports = pairingSocket
