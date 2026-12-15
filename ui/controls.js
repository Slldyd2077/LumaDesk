'use strict'

// Keep a leading sample for low-frequency input, and at most one trailing
// sample for bursts. A drag must be flushed before its next reliable event.
function pointerQueue(deliver, clock = performance, timer = globalThis) {
  let last = -Infinity, pending, handle
  function discard() {
    if (handle !== undefined) timer.clearTimeout(handle)
    handle = pending = undefined
  }
  function flush() {
    const item = pending
    discard()
    if (!item) return
    last = clock.now()
    deliver(item)
  }
  return {
    put(point) {
      pending = point
      const remaining = 4 - (clock.now() - last)
      if (remaining <= 0) flush()
      else if (handle === undefined) handle = timer.setTimeout(flush, Math.ceil(remaining))
    },
    discard, flush
  }
}

// Translate the local platform's shortcut modifier in one direction.
// A physical Mac Control remains Control on Windows, including Ctrl+L.
function remoteCode(code, local, remote, enabled) {
  if (!enabled || local === remote) return code
  if (local === 'darwin' && remote === 'win32') return code.replace(/^Meta(Left|Right)$/, 'Control$1')
  if (local === 'win32' && remote === 'darwin') return code.replace(/^Control(Left|Right)$/, 'Meta$1')
  return code
}
function shortcutKeys(name, remote) {
  const mac = remote === 'darwin'
  const mod = mac ? 'MetaLeft' : 'ControlLeft'
  const common = { escape:['Escape'],selectAll:[mod,'KeyA'],browserAddress:[mod,'KeyL'], copy:[mod,'KeyC'], paste:[mod,'KeyV'], undo:[mod,'KeyZ'],
    switch:[mac ? mod : 'AltLeft','Tab'] }
  if (Object.hasOwn(common,name)) return common[name]
  if (remote !== 'win32') return
  const explorer = { explorer:['MetaLeft','KeyE'], address:['AltLeft','KeyD'], find:['ControlLeft','KeyF'] }
  return Object.hasOwn(explorer,name) ? explorer[name] : undefined
}

function literalText(event, held) {
  if (!event.down || event.control || event.meta || event.alt ||
      Array.from(held.keys()).some(code => /^(Control|Alt|Meta)/.test(code))) return
  const key = event.key ?? (event.code === 'Space' ? ' ' : '')
  if (typeof key === 'string' && key.isWellFormed() && Array.from(key).length === 1 &&
      !/[\x00-\x1f\x7f-\x9f]/.test(key)) return key
}

function viewerControls({ ui, api, peer, transmit, current, onFrame }) {
  const { video } = ui
  const events = new AbortController()
  const listen = (target, name, fn) => target.addEventListener(name, fn, { signal: events.signal })
  const held = new Map()
  const keys = new Map()
  const bit = [1, 4, 2] // DOM button index to buttons mask
  const modifier = /^(Meta|Control|Shift|Alt)(Left|Right)$/
  let pointerId, lastClick, frame, generation = 0
  let presented = false, first = true, source = true
  let track, local = false
  function online() {
    return current() && peer.online && peer.ordered.readyState === 'open'
  }
  function playable() {
    return source && track?.readyState === 'live' && track.enabled && !track.muted &&
      video.srcObject?.getVideoTracks()[0] === track && !video.paused && !video.ended &&
      video.readyState >= 2 && video.videoWidth > 1 && video.videoHeight > 1
  }
  function ready(){return online() && peer.control && !local && presented && playable()}
  function controlling() {
    return ready() && !peer.exclusive
  }
  function send(input, lossy = false, created) {
    if (!controlling()) return false
    return transmit(input, lossy, created)
  }
  const moves = pointerQueue(point => send({ type: 'move', ...point }, held.size === 0))
  function release() {
    const active = held.size || keys.size
    held.clear()
    keys.clear()
    moves.discard()
    pointerId = lastClick = undefined
    // Releasing already-held input is allowed even after the video stops.
    if (online() && peer.control && (presented || active)) transmit({ type: 'release' })
  }
  function key(event) {
    if (!controlling() || document.activeElement !== video) return
    const { code, down } = event
    if (peer.agent && code === 'Escape') return
    if (peer.agent && api.platform === 'darwin' && code === 'KeyD' &&
        (keys.has('MetaLeft') || keys.has('MetaRight')) &&
        ![...keys.keys()].some(k => /^(Alt|Shift|Control)/.test(k))) return
    if (peer.literal) {
      const text = literalText(event, keys)
      if (text !== undefined) {
        send({type:'text',text})
        return
      }
    }
    if (!down && !keys.has(code)) return
    const mapped = keys.get(code) || remoteCode(code, api.platform, peer.remote, peer.map)
    if (down) {
      const duplicate = modifier.test(code) && Array.from(keys.values()).includes(mapped)
      keys.set(code, mapped)
      if (duplicate) return
    } else {
      // macOS may consume keyup for ordinary keys pressed under Command.
      if (api.platform === 'darwin' && code.startsWith('Meta')) {
        for (const [local, remote] of keys) {
          if (!modifier.test(local)) {
            send({ type: 'key', code: remote, down: false })
            keys.delete(local)
          }
        }
      }
      keys.delete(code)
      if (modifier.test(code) && Array.from(keys.values()).includes(mapped)) return
    }
    send({ type: 'key', code: mapped, down },false,event.at)
  }

  function invalidate() {
    generation++
    if (frame !== undefined) video.cancelVideoFrameCallback(frame)
    frame = undefined
    release()
    presented = false
    api.post('keyboard', false)
    if (online()) ui.feed(local ? 'local' : first ? 'waiting' : 'paused', video.paused)
  }
  function awaitFrame() {
    if (!online() || !source || !track || presented || frame !== undefined) return
    const turn = generation
    frame = video.requestVideoFrameCallback(() => {
      if (turn !== generation || !online()) return
      frame = undefined
      if (!playable()) return
      presented = true
      onFrame()
      ui.feed(local ? 'local' : 'live')
      if (first && !local && peer.control && document.activeElement === document.body) video.focus()
      first = false
      api.post('keyboard', !!(peer.control && document.activeElement === video))
    })
  }
  function setTrack(next) {
    if (track && track !== next) invalidate()
    track = next
    listen(next, 'mute', () => { if (track === next) invalidate() })
    listen(next, 'unmute', () => { if (track === next) awaitFrame() })
    listen(next, 'ended', () => { if (track === next) invalidate() })
    awaitFrame()
  }
  function sourceState(live) {
    if (source === live) return
    source = live
    if (live) awaitFrame()
    else invalidate()
  }
  // A static desktop can legitimately have no new frames. Only explicit
  // media events, missing sender tracks or observed loss stop input.
  for (const name of ['pause', 'ended', 'emptied', 'error']) listen(video, name, invalidate)
  for (const name of ['loadeddata', 'play', 'playing', 'canplay']) listen(video, name, awaitFrame)
  listen(video, 'waiting', () => { invalidate(); awaitFrame() })
  listen(video, 'focus', () => api.post('keyboard', !!controlling()))
  listen(video, 'blur', () => { api.post('keyboard', false); release() })
  listen(window, 'blur', release)
  listen(video, 'compositionstart', () => {
    if (controlling()) ui.notice(ui.lang === 'zh' ? '使用「发送文字」完成本机输入法组词。' : 'Use Send text to compose with your local IME.')
  })
  listen(video, 'contextmenu', e => e.preventDefault())
  listen(video, 'pointercancel', release)
  listen(video, 'lostpointercapture', () => { if (held.size) release() })
  for (const name of ['keydown', 'keyup']) listen(video, name, e => {
    if (!peer.control || e.isComposing) return
    if (peer.agent && (e.code === 'Escape' || (api.platform === 'darwin' && e.metaKey && !e.altKey && !e.shiftKey && !e.ctrlKey && e.code === 'KeyD'))) return
    if (e.code !== 'Escape') e.preventDefault()
    if (e.code === 'F6') return ui.releaseFocus()
    key({ code:e.code, down:e.type === 'keydown',key:e.key,at:e.timeStamp,
      control:e.ctrlKey,meta:e.metaKey,alt:e.altKey })
  })

  function coords(e, drag) {
    return Luma.point(video.getBoundingClientRect(), video.videoWidth, video.videoHeight, e.clientX, e.clientY, drag)
  }
  function button(e, p, index, down) {
    if (down === held.has(index)) return
    if (held.size) moves.flush()
    else moves.discard()
    let clicks = held.get(index)
    if (down) {
      const prev = lastClick
      const same = prev && prev.index === index && e.timeStamp - prev.time < 450 &&
        Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 5
      clicks = same ? prev.count % 3 + 1 : 1
      lastClick = { index, x: e.clientX, y: e.clientY, time: e.timeStamp, count: clicks }
      held.set(index, clicks)
    } else held.delete(index)
    send({ type: 'button', ...p, button: index, down, clicks },false,e.timeStamp)
  }
  function pointer(e) {
    if (local && e.type === 'pointerdown') { e.preventDefault(); return }
    if (e.defaultPrevented || !controlling() || (pointerId !== undefined && pointerId !== e.pointerId)) return
    const p = coords(e, held.size > 0)
    if (!p) return
    if (e.type === 'pointerdown') {
      if (!bit[e.button]) return
      e.preventDefault()
      video.focus()
      pointerId = e.pointerId
      video.setPointerCapture(pointerId)
      button(e, p, e.button, true)
      return
    }
    // Pointer Events report only the first press and last release as
    // down/up. Intermediate button changes arrive as pointermove.
    if (held.size) {
      let changed = false
      for (const index of bit.keys()) {
        const down = !!(e.buttons & bit[index])
        if (down !== held.has(index)) {
          button(e, p, index, down)
          changed = true
        }
      }
      if (!held.size) pointerId = undefined
      if (changed) return
    }
    if (e.type === 'pointermove' && (held.size || !e.buttons)) moves.put(p)
  }
  for (const name of ['pointerdown', 'pointermove', 'pointerup']) listen(video, name, pointer)
  listen(video, 'wheel', e => {
    e.preventDefault()
    if (!controlling()) return
    const p = coords(e, false)
    if (!p) return
    const factor = [1, 16, 600][e.deltaMode] || 1
    if (held.size) moves.flush()
    else moves.discard()
    send({ type: 'wheel', ...p, dx: e.deltaX * factor, dy: e.deltaY * factor },false,e.timeStamp)
  })
  function shortcut(name) {
    if (!controlling()) return
    release()
    const combo = shortcutKeys(name, peer.remote)
    if (!combo) return
    for (const code of combo) send({ type: 'key', code, down: true })
    for (const code of combo.reverse()) send({ type: 'key', code, down: false })
  }
  return {
    key, setTrack, sourceState, send, shortcut, release, controlling, ready,
    start() { ui.feed('waiting'); awaitFrame() },
    local(enabled) {
      if (enabled) release()
      local = enabled
      api.post('keyboard', false)
      ui.feed(local ? 'local' : presented ? 'live' : 'waiting', video.paused)
      if (!local) {
        if (video.paused) video.play().catch(() => invalidate())
        if (peer.control && presented) video.focus()
        awaitFrame()
      }
    },
    dispose() { events.abort(); invalidate() }
  }
}

if (typeof module !== 'undefined') module.exports = { pointerQueue, remoteCode, shortcutKeys, literalText }
