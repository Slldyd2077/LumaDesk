'use strict'

const Luma = (() => {
  const utf8 = new TextEncoder()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const bytes = n => crypto.getRandomValues(new Uint8Array(n))
  function encode(data) {
    return btoa(String.fromCharCode(...data)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
  }
  function decode(value) {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) throw Error('Encoding')
    return Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))
  }
  function endpoint(value) {
    const url = new URL(value)
    // Plain WS is only supported for LAN pairing. Never forward credentials
    // or parameters from an invitation to a new server.
    const lan = /^(127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/
    if (url.protocol !== 'wss:' && !(url.protocol === 'ws:' && lan.test(url.hostname))) throw Error('Protocol')
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
        value.length > 300 || (value !== url.origin && value !== url.origin + '/')) throw Error('Address')
    return url.origin
  }
  function validTurn(config, RTC = globalThis.RTCPeerConnection) {
    const { urls, username, credential } = config || {}
    if (typeof username !== 'string' || !username.trim() || username.length > 512 ||
        typeof credential !== 'string' || !credential.trim() || credential.length > 1024 ||
        typeof urls !== 'string' || urls.length > 256) return false
    const parsed = /^turns?:(\[[a-fA-F0-9:]+\]|[a-zA-Z0-9.-]+)(?::(\d{1,5}))?(?:\?transport=(udp|tcp))?$/.exec(urls)
    if (!parsed || (parsed[2] && (+parsed[2] < 1 || +parsed[2] > 65535)) ||
        (urls.startsWith('turns:') && parsed[3] === 'udp')) return false
    if (!parsed[1].startsWith('[') && parsed[1].split('.').some(s => !s.length || s.startsWith('-') || s.endsWith('-'))) return false
    // Validate with the same implementation as the call, before capturing
    // anything. No offer, local description or pre-gathered candidates.
    if (RTC) {
      try {
        const check = new RTC({iceServers:[{urls, username, credential}], iceCandidatePoolSize:0})
        check.close()
      } catch { return false }
    }
    return true
  }
  function iceOptions(server,hostTurn,local,RTC=globalThis.RTCPeerConnection) {
    const iceServers=[]
    if(server.startsWith('wss:'))iceServers.push({urls:'stun:stun.cloudflare.com:3478'})
    const localTurn=local?.turn?{urls:local.turn,username:local.username,credential:local.credential}:null
    // A locally configured relay can assist a viewer even if the host has
    // none. The viewer's credentials are never echoed in the answer.
    const relay=localTurn || hostTurn
    if(relay){
      if(!validTurn(relay,RTC))throw Error('Relay')
      const {urls,username,credential}=relay
      iceServers.push({urls,username,credential})
    }
    return {iceServers,bundlePolicy:'max-bundle'}
  }
  function connectionFailure(pc,live,hasRelay) {
    if(live)return 'interrupted'
    if(pc.iceConnectionState==='failed' || pc.connectionState==='failed' &&
       ['checking','disconnected'].includes(pc.iceConnectionState))return hasRelay?'unreachable':'direct'
    return 'negotiation'
  }
  function invite(server, secret, expiresAt, pairing=false) {
    return (pairing?'lumadesk://pair/#':'lumadesk://join/#') + encode(utf8.encode(JSON.stringify([endpoint(server), secret, expiresAt])))
  }
  function parse(value) {
    const m = /^lumadesk:\/\/(join|pair)\/#([\w-]{40,700})$/.exec(value.trim())
    if (!m) throw Error('Invitation')
    const [server, secret, expiresAt] = JSON.parse(decoder.decode(decode(m[2])))
    if (decode(secret).length !== 32 || !Number.isSafeInteger(expiresAt) ||
        expiresAt <= Date.now() || expiresAt > Date.now() + 600000) throw Error('Expired')
    return { server: endpoint(server), secret, expiresAt, ...(m[1]==='pair'?{pair:true}:{}) }
  }
  const digest = async value => new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(value)))
  const room = async secret => Array.from(await digest('room/v1/' + secret), n => n.toString(16).padStart(2, '0')).join('')
  const binding=(secret,nonce)=>digest('device/v2/'+secret+'/'+nonce).then(encode)
  async function verifyCode(secret, nonce) {
    if (decode(nonce).length !== 16) throw Error('Nonce')
    const hash = await digest('verify/v1/' + secret + '/' + nonce)
    return String(new DataView(hash.buffer).getUint32(0) % 1000000).padStart(6, '0')
  }
  async function channel(secret, host) {
    const key = await crypto.subtle.importKey('raw', decode(secret), 'AES-GCM', false, ['encrypt', 'decrypt'])
    let sent = 0
    let received = 0
    const params = (iv, side, index) => ({
      name: 'AES-GCM', iv, additionalData: utf8.encode('lumadesk/v1/' + (side ? 'h' : 'g') + '/' + index)
    })
    return {
      async pack(message) {
        const nonce = bytes(12)
        const data = await crypto.subtle.encrypt(params(nonce, host, sent++), key, utf8.encode(JSON.stringify(message)))
        return encode(nonce) + '.' + encode(new Uint8Array(data))
      },
      async unpack(value) {
        if (typeof value !== 'string' || value.length > 65536) throw Error('Frame')
        const [iv, data, ...extra] = value.split('.')
        if (extra.length || iv.length !== 16) throw Error('Frame')
        const clear = await crypto.subtle.decrypt(params(decode(iv), !host, received++), key, decode(data))
        return JSON.parse(decoder.decode(clear))
      }
    }
  }
  function point({ left, top, width, height }, w, h, x, y, drag = false) {
    if (!(w > 1 && h > 1 && width > 1 && height > 1)) return null
    const scale = Math.min(width / w, height / h)
    const px = x - left - (width - w * scale) / 2
    const py = y - top - (height - h * scale) / 2
    if (!drag && (px < 0 || py < 0 || px >= w * scale || py >= h * scale)) return null
    const unit = (p, size) => Math.min(1, Math.max(0, p / Math.max(1, size * scale - 1)))
    return { x: unit(px, w), y: unit(py, h) }
  }
  // Fence lossy pointer samples at every reliable button operation. Future
  // samples may arrive before the matching down/up and must not move a drag.
  function gate() {
    let current = 0
    let latest = -1
    return (message, lossy) => {
      if (!message || !Number.isSafeInteger(message.fence) || !Number.isSafeInteger(message.seq)) return false
      if (lossy) {
        if (message.fence !== current || message.seq <= latest || message.type !== 'move') return false
        latest = message.seq
      } else {
        if (message.fence !== current + 1) throw Error('Input out of order')
        current++
      }
      return true
    }
  }
  return { endpoint, validTurn, iceOptions, connectionFailure, invite, parse, room, verifyCode, binding, channel, point, gate, encode, decode, random: n => encode(bytes(n)) }
})()
if (typeof module !== 'undefined') module.exports = Luma
else window.Luma = Luma
