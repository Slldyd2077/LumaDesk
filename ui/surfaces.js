'use strict'

// Each authorized screen owns one immutable MID in the WebRTC connection.
// Never swap the capture source behind an existing receiver.
const Surfaces = (() => {
  const MAX_DISPLAYS = 4
  function label(value, max = 32) {
    if (typeof value !== 'string') return ''
    return Array.from(value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim()).slice(0, max).join('')
  }
  function parse(items) {
    if (!Array.isArray(items) || !items.length || items.length > MAX_DISPLAYS) throw Error('Display list')
    const slots = new Set(), mids = new Set()
    return items.map(({ slot, mid, width, height, primary, label:monitorName, device, scale }) => {
      if (!Number.isSafeInteger(slot) || slot < 1 || slot > 128 || slots.has(slot) ||
          typeof mid !== 'string' || !/^[a-zA-Z0-9_-]{1,32}$/.test(mid) || mids.has(mid) ||
          ![width, height].every(n => Number.isSafeInteger(n) && n > 0 && n <= 65536)) throw Error('Display identity')
      slots.add(slot)
      mids.add(mid)
      const item = { slot, mid, width, height, primary: primary === true }
      if (monitorName) item.label = label(monitorName,64)
      if (Number.isInteger(device) && device >= 1 && device <= 128) item.device = device
      if (Number.isInteger(scale) && scale>=25 && scale<=800) item.scale = scale
      return item
    })
  }
  function live(surface) {
    const track = surface?.sender?.track
    if (track?.readyState !== 'live' || !track.enabled || track.muted) return false
    const encodings = surface.sender.getParameters().encodings
    return !!encodings?.some(encoding => encoding.active !== false)
  }
  function settings(s, item) {
    if (item !== s.selected) return 'preview'
    if (s.mode === 'detail' && s.activeUntil > performance.now()) return 'interactive'
    return s.mode
  }
  function activity(s, event) {
    if (!s.selected || s.mode !== 'detail') return
    if (!['wheel','move','button','key','text'].includes(event.type) || event.down === false) return
    // Keep one boost across a gesture or typing burst. A single pointer
    // move also matters when the next event may be a click.
    const active = s.activeUntil > performance.now()
    s.activeUntil = performance.now()+1700
    if (!active) tune(s).catch(() => {})
  }
  async function tune(s) {
    if (s.closed || !s.pc?.remoteDescription) return
    await Promise.all(s.surfaces.map(async item => {
      const mode = settings(s, item)
      item.captureMode = mode
      const fps = mode === 'preview' ? 2 : item.quality.profile?.fps || 60
      // Constrain the capturer once per actual rate change. A click or
      // wheel burst should not restart an already full-rate screen source.
      if ((item.captureFps ?? 60) !== fps) {
        item.captureFps = fps
        try { await item.track.applyConstraints({ frameRate: { ideal: fps, max: fps } }) }
        catch {
          // If a foreground restore failed, retry on the next heartbeat.
          // A preview that cannot be constrained still has a sender cap.
          if (item.captureFps === fps && fps > 2) item.captureFps = 2
        }
      }
      if (!s.closed && mode === settings(s, item)) {
        await Quality.tune(item.sender, s.pc, mode, item.quality)
      }
    }))
  }
  async function hostSelect(s, command, api) {
    const { slot, generation } = command
    if (!Number.isSafeInteger(generation) || generation !== s.generation + 1 || s.routing) throw Error('Stale selection')
    const target = slot === null ? null : s.surfaces.find(item => item.slot === slot)
    if (slot !== null && !target) throw Error('Unapproved display')
    s.routing = true
    s.activeUntil = 0
    s.generation = generation
    s.selected = null
    try {
      const result = await api.request('select', { id:s.grant, slot, generation })
      if (s.closed) return
      if (result.generation !== generation || result.slot !== slot) throw Error('Display changed')
      s.selected = target
      s.mode = command.mode === 'motion' ? 'motion' : 'detail'
      await tune(s)
      if (!s.closed && s.multi) s.ordered.send(JSON.stringify({ type:'selected', slot, generation }))
    } finally { s.routing = false }
  }
  function request(s,item,allowed) {
    if (!s.multi) return Promise.resolve()
    if (s.transition || !s.online || s.closed) return Promise.reject(Error('Not ready'))
    const slot = item?.slot ?? null
    const generation = ++s.generation
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => finish(false), 6000)
      function finish(ok) {
        if (s.transition?.generation !== generation) return
        clearTimeout(timer)
        s.transition = null
        if (ok) resolve()
        else reject(Error('No display acknowledgement'))
      }
      s.transition = { generation, slot, finish }
      try {
        const wire=JSON.stringify({type:'select',slot,generation,mode:s.mode})
        // The renderer may have been blocked since the main-process check.
        // No wire packet means no generation was spent on the host.
        if(allowed && !allowed()){
          clearTimeout(timer)
          s.transition=null
          s.generation--
          resolve(false)
          return
        }
        s.ordered.send(wire)
      }catch { finish(false) }
    })
  }
  function ack(s, msg) {
    const pending = s.transition
    if (pending && msg.generation === pending.generation && msg.slot === pending.slot) pending.finish(true)
  }
  function describesSelection(s, event) {
    if (!s.selected || s.routing) return false
    return !s.multi || (s.generation === event.generation && s.selected.slot === event.slot)
  }
  return { parse, label, live, tune, activity, hostSelect, request, ack, describesSelection, MAX_DISPLAYS }
})()
if (typeof module !== 'undefined') module.exports = Surfaces
