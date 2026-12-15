'use strict'

const { sameSource } = require('../native/index.cjs')

// Only the host sees physical display identifiers and desktop topology.
// Slot numbers are scoped to one approval and are never remapped in place.
function inventory(screen) {
  const primary = screen.getPrimaryDisplay()
  return screen.getAllDisplays().map((display, i) => ({
    slot: i + 1,
    primary: display.id === primary.id,
    display: { id: display.id, rotation: display.rotation, scaleFactor: display.scaleFactor,
      bounds: { ...display.bounds }, workArea: { ...display.workArea } }
  }))
}
function describe({ slot, primary, display }) {
  return { slot, primary, width: Math.round(display.bounds.width * display.scaleFactor),
    height: Math.round(display.bounds.height * display.scaleFactor) }
}
function unchanged(grants, screen) {
  const all = screen.getAllDisplays()
  return grants.every(({ display }) => sameSource(display, all.find(d => d.id === display.id)))
}
function authorize(snapshot, slots, screen) {
  if (!Array.isArray(slots) || slots.length < 1 || slots.length > 4 ||
      new Set(slots).size !== slots.length) throw Error('Select between one and four displays')
  const selected = snapshot.filter(item => slots.includes(item.slot))
  if (selected.length !== slots.length || !unchanged(selected, screen)) throw Error('Display selection changed')
  return selected
}
function matchSource(display, list, screen) {
  const all = screen.getAllDisplays()
  if (!sameSource(display, all.find(d => d.id === display.id))) return null
  const match = list.filter(source => String(source.display_id) === String(display.id))
  if (match.length === 1) return match[0]
  // ScreenCaptureKit can return a single unnamed display. With multiple
  // displays, capture must fail closed instead of falling back to index order.
  if (list.length === 1 && all.length === 1 && !list[0].display_id) return list[0]
  return null
}

// Step down the old helper before granting another display keyboard or mouse
// control. An old or out-of-order command can never select a new input target.
function routeInputs({ grants, control, open }) {
  let generation = 0
  let current
  let closed = false
  let switching = false
  async function reset() {
    const old = current
    current = undefined
    if (old) await old.helper.close()
  }
  return {
    async select(slot, next) {
      if (closed || switching || !Number.isSafeInteger(next) || next <= generation) throw Error('Stale selection')
      const grant = grants.find(g => g.slot === slot)
      if (slot !== null && !grant) throw Error('Display was not approved')
      switching = true
      generation = next
      try {
        await reset()
        if (closed) throw Error('Session ended')
        if (grant && control) current = { slot, helper: open(grant.display,slot,next) }
        return { slot, generation }
      } finally { switching = false }
    },
    matches(slot,epoch) {
      return !closed && !switching && !!current && current.slot === slot && generation === epoch
    },
    send(event) {
      if (closed || switching || !current || event?.generation !== generation || event.slot !== current.slot) return false
      return current.helper.send(event)
    },
    release() { current?.helper.send({type:'release'}) },
    close() { closed = true; return reset() }
  }
}

module.exports = { inventory, describe, unchanged, authorize, matchSource, routeInputs }
