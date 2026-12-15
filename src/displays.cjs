'use strict'

const { sameSource } = require('../native/index.cjs')

// Only the host sees physical display identifiers and desktop topology.
// Slot numbers are scoped to one approval and are never remapped in place.
function monitorRecords(text) {
  return text.split(/\r?\n/).map(line => line.split(',').map(Number)).filter(row =>
    row.length===5 && row.every(Number.isSafeInteger) && row[0]>=1 && row[0]<=128 && row[3]>0 && row[4]>0
  ).map(([number,x,y,width,height])=>({number,bounds:{x,y,width,height}}))
}
function inventory(screen, monitors=[]) {
  const primary = screen.getPrimaryDisplay()
  const list = screen.getAllDisplays().map((display, i) => {
    const physical = screen.pixels?.(display) || { x:display.bounds.x, y:display.bounds.y,
      width:Math.round(display.bounds.width*display.scaleFactor),height:Math.round(display.bounds.height*display.scaleFactor) }
    const matches = monitors.filter(m => ['x','y','width','height'].every(k=>Math.abs(m.bounds[k]-physical[k])<=2))
    const monitor = matches.length===1 ? matches[0] : null
    const name = Array.from(String(display.label || '').replace(/[\p{Cc}\p{Cf}]/gu,' ').trim()).slice(0,64).join('')
    return {
      slot:i+1, primary:display.id===primary.id, label:name, device:monitor?.number,
      display: { id:display.id, rotation:display.rotation, scaleFactor:display.scaleFactor,
        bounds:{...display.bounds},workArea:{...display.workArea},nativeBounds:monitor?.bounds }
    }
  })
  const numbers = list.map(o=>o.device)
  if (numbers.every(Number.isInteger) && new Set(numbers).size===numbers.length) {
    for (const item of list) item.slot=item.device
    list.sort((a,b)=>a.slot-b.slot)
  }
  return list
}
function describe({slot,primary,display,label,device}) {
  return { slot,primary,label:label||'',device:device||null,scale:Math.round(display.scaleFactor*100),
    width:display.nativeBounds?.width ?? Math.round(display.bounds.width*display.scaleFactor),
    height:display.nativeBounds?.height ?? Math.round(display.bounds.height*display.scaleFactor) }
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
  let switching = false, held, draining
  async function reset() {
    const old = current
    current = undefined
    if(old)draining=old.helper.close()
    if(draining)await draining
  }
  return {
    async select(slot, next) {
      if (closed || switching || !Number.isSafeInteger(next) || next <= generation) throw Error('Stale selection')
      const grant = grants.find(g => g.slot === slot)
      if (slot !== null && !grant) throw Error('Display was not approved')
      switching = true
      held = null
      generation = next
      try {
        await reset()
        if (closed) throw Error('Session ended')
        if (grant && control) current = { slot, helper: open(grant.display,slot,next) }
        return { slot, generation }
      } finally { switching = false }
    },
    async hold(slot,epoch) {
      if(closed || switching || held || generation!==epoch || !grants.some(g=>g.slot===slot) ||
          (control && current?.slot!==slot))throw Error('Expired')
      const lock=held={}
      await reset()
      if(closed || lock!==held || generation!==epoch)throw Error('Expired')
      return ()=>{
        if(closed || held!==lock || generation!==epoch)return
        held=null
        if(control)current={slot,helper:open(grants.find(g=>g.slot===slot).display,slot,epoch)}
      }
    },
    assist(packet,epoch) {
      if(!this.matches(packet.slot,epoch)||!current.helper.assist)return Promise.resolve({error:'expired'})
      return current.helper.assist(packet)
    },
    checkWindow() { current?.helper.checkWindow?.() },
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

module.exports = { monitorRecords, inventory, describe, unchanged, authorize, matchSource, routeInputs }
