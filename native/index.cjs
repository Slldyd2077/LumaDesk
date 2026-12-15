'use strict'

const { spawn } = require('node:child_process')
const {binary}=require('./location.cjs')
const { createInterface } = require('node:readline')
const { keyNumber } = require('./keys.cjs')

function inputBounds(display) {
  const { bounds, scaleFactor } = display
  if (process.platform === 'win32' && display.nativeBounds) return display.nativeBounds
  if (process.platform !== 'win32') return bounds // Quartz uses global points, even on Retina.
  if (process.versions.electron) {
    // An adjacent monitor's origin is not necessarily bounds.x * scaleFactor.
    return require('electron').screen.dipToScreenRect(null, bounds)
  }
  // Plain Node tests have no Electron screen service.
  return { ...bounds, width: Math.round(bounds.width * scaleFactor), height: Math.round(bounds.height * scaleFactor) }
}

// Work area can change as the dock or menu bar moves. Only capture and
// input geometry determine whether an existing approval is still usable.
function sameSource(approved, display) {
  return !!display && display.id === approved.id && display.scaleFactor === approved.scaleFactor &&
    display.rotation === approved.rotation && ['x', 'y', 'width', 'height'].every(axis =>
      display.bounds[axis] === approved.bounds[axis])
}

function unit(n) { return Number.isFinite(n) && n >= 0 && n <= 1 }
function delta(n) { return Number.isFinite(n) && Math.abs(n) <= 8192 }

// Only the fields below ever reach the child. Never pass an untrusted message
// verbatim to an OS API, subprocess, or logging sink.
function translate(event, bounds, platform = process.platform) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) return null
  const { type, down } = event
  if (type === 'release') return { type }
  if (type === 'key') {
    const code = keyNumber(event.code, platform)
    return typeof down === 'boolean' && Number.isInteger(code) ? { type, code, down } : null
  }
  if (type === 'text') {
    const { text } = event
    if (typeof text !== 'string' || !text.length || text.length > 4096 || !text.isWellFormed() || text.includes('\0')) return null
    return { type, text }
  }
  if (!unit(event.x) || !unit(event.y)) return null
  const point = {
    type,
    x: bounds.x + Math.round(event.x * (bounds.width - 1)),
    y: bounds.y + Math.round(event.y * (bounds.height - 1))
  }
  if (type === 'move') return point
  if (type === 'button') {
    const { button, clicks = 1 } = event
    if (![0, 1, 2].includes(button) || ![1, 2, 3].includes(clicks) || typeof down !== 'boolean') return null
    return { ...point, button, down, clicks }
  }
  if (type === 'wheel' && delta(event.dx) && delta(event.dy)) {
    return { ...point, dx: event.dx, dy: event.dy }
  }
  return null
}

// One helper per approved host session. The caller revokes access on any
// error, sends release on viewer blur, and closes on disconnect/display change.
function createInput({ display, dryRun = false, onError = () => {}, onTrace = () => {}, onStatus = () => {} }) {
  if (!['darwin', 'win32'].includes(process.platform)) throw new Error('Unsupported input platform')
  if (typeof dryRun !== 'boolean') throw new TypeError('dryRun must be a boolean')
  const bounds = inputBounds(display)
  if (![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isSafeInteger) ||
    bounds.width < 1 || bounds.height < 1) throw new Error('Invalid host display')
  const args = dryRun ? ['--dry-run'] : ['--session', ...[bounds.x,bounds.y,bounds.width,bounds.height].map(String)]
  const child = spawn(binary('input'), args, {
    stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true
  })
  let closed = false
  let failed = false, inquiry
  let diagnostic = ''
  const exited = new Promise(resolve => child.once('close', resolve))
  function close() {
    if (!closed) {
      closed = true
      inquiry?.finish({error:'expired'})
      child.stdin.end() // EOF releases all held keys and buttons in the helper.
    }
    return exited
  }
  function fail(error) {
    if (failed) return
    failed = true
    close()
    onError(error)
  }
  child.once('error', fail)
  child.stdin.on('error', fail)
  child.stderr.on('data', chunk => { diagnostic = (diagnostic + chunk).slice(-256) })
  createInterface({ input: child.stdout }).on('line', line => {
    try {
      const record = JSON.parse(line)
      if(record.type==='assist'){
        if(inquiry && inquiry.job===record.job)inquiry.finish(record)
      }else if (['focus-blocked','posted'].includes(record.type)) onStatus(record)
      else if (['desktop','minimized','elsewhere','explorer','window','unknown'].includes(record.type)) {
        onStatus({type:'window-state', state:record.type})
      } else if (dryRun) onTrace(record)
    } catch (error) { fail(error) }
  })
  child.on('close', code => {
    if (!closed || code !== 0) fail(new Error(diagnostic.trim() || 'Input helper stopped'))
  })

  function send(event) {
    if (closed || inquiry && event?.type!=='release') return false
    const packet = translate(event, bounds)
    if (!packet) return false
    if ((packet.type === 'text' || event.probe === true) && Number.isSafeInteger(event.seq)) packet.receipt = event.seq
    if (child.stdin.writableLength > 16384) {
      fail(new Error('Host input queue stalled'))
      return false
    }
    child.stdin.write(JSON.stringify(packet) + '\n')
    return true
  }
  function checkWindow() {
    if (process.platform === 'win32' && !closed && !child.stdin.writableLength) {
      child.stdin.write('{"type":"window-state"}\n')
    }
  }
  function assist(packet){
    if(closed||inquiry||packet?.type!=='assist'||child.stdin.writableLength)return Promise.resolve({error:'busy'})
    if(dryRun)return Promise.resolve({error:'unavailable'})
    return new Promise(resolve=>{
      const timer=setTimeout(()=>finish({error:'unconfirmed'}),2700)
      function finish(value){clearTimeout(timer);inquiry=null;resolve(value)}
      inquiry={job:packet.job,finish}
      child.stdin.write(JSON.stringify(packet)+'\n')
    })
  }
  return {send,close,checkWindow,assist}
}

module.exports = { createInput, translate, sameSource, inputBounds }
