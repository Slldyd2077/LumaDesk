'use strict'

const { app, BrowserWindow, ipcMain, clipboard, screen, globalShortcut, desktopCapturer,
  session, systemPreferences, Menu, powerMonitor } = require('electron')
const { networkInterfaces } = require('node:os')
const { join } = require('node:path')
const { pathToFileURL } = require('node:url')
const { listen } = require('../signaling/server.cjs')
const { createInput, sameSource } = require('../native/index.cjs')
const protocol = require('../ui/protocol.js')
const html = join(__dirname, '../ui/index.html')
const stopKey = 'CommandOrControl+Alt+Shift+D'
const rehearsal = process.env.LUMA_DRY_RUN === '1'
const mac = process.platform === 'darwin'
if (!mac) app.setAppUserModelId('io.github.slldyd2077.lumadesk')
const preferences = {
  sandbox: true, contextIsolation: true, nodeIntegration: false,
  webSecurity: true, backgroundThrottling: false, devTools: !app.isPackaged
}
let win, localServer, active, keyboard, pending
let generation = 0, viewing = false, agentFocus = false
if (rehearsal) globalThis.lumaTraces = []

function links(args) {
  const raw = args.find(v => v.startsWith('lumadesk://'))
  if (!raw) return
  try { protocol.parse(raw) } catch { return }
  if (!win || win.webContents.isLoading()) pending = raw
  else {
    if (viewing) keyboard = false
    win.webContents.send('link', raw)
    if (!active && !viewing) win.show()
  }
}
app.on('open-url', (e, url) => { e.preventDefault(); links([url]) })
app.on('second-instance', (_e, args) => { links(args); if (!active && !viewing) win?.show() })
if (!app.requestSingleInstanceLock()) app.quit()
else {
  links(process.argv)
  app.whenReady().then(boot)
}

function trust(event) {
  return win && !win.isDestroyed() && event.sender === win.webContents &&
    event.senderFrame === win.webContents.mainFrame && event.senderFrame.url === pathToFileURL(html).href
}
function stop(notify = true) {
  generation++
  viewing = agentFocus = false
  keyboard = false
  localServer?.close()
  localServer = null
  const old = active
  active = null
  if (old) {
    clearInterval(old.watchdog)
    globalShortcut.unregister(stopKey)
    old.input?.close()
    if (old.bar && !old.bar.isDestroyed()) old.bar.destroy()
  }
  if (win && !win.isDestroyed()) {
    if (old && win.isMinimized()) win.restore()
    if (win.isFullScreen()) win.setFullScreen(false)
    if (notify) win.webContents.send('end')
  }
}
function pin(s, lang) {
  const { x, y, width } = s.display.workArea
  const bar = new BrowserWindow({
    width: 340, height: 40, x: Math.round(x + width / 2 - 170), y: y + 6,
    show: false, alwaysOnTop: true, frame: false, resizable: false,
    maximizable: false, minimizable: false, skipTaskbar: true,
    webPreferences: { ...preferences, preload: join(__dirname, 'stop.cjs') }
  })
  s.bar = bar
  // Keep the stop strip in the shared picture so its hit area is never invisible.
  bar.setAlwaysOnTop(true, 'screen-saver')
  if (mac) bar.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  bar.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  bar.webContents.on('will-navigate', e => e.preventDefault())
  bar.once('closed', () => { if (active === s) stop() })
  bar.webContents.once('render-process-gone', () => { if (active === s) stop() })
  return bar.loadFile(join(__dirname, '../ui/stop.html'), {
    query: { lang: lang === 'zh' ? 'zh' : 'en', control: s.input ? '1' : '0' }
  }).then(() => { if (active === s) bar.showInactive() })
}
function canControl() {
  return rehearsal || !mac || systemPreferences.isTrustedAccessibilityClient(false)
}
async function approve(control, lang) {
  if (active || (control && !canControl())) throw Error('Permission')
  const s = { display: screen.getPrimaryDisplay(), started: Date.now(), last: Date.now(), beat: Date.now() }
  if (!rehearsal && !globalShortcut.register(stopKey, () => stop())) throw Error('Shortcut')
  active = s
  try {
    if (control) {
      s.input = createInput({
        display: s.display, dryRun: rehearsal, onError: () => { if (active === s) stop() },
        onTrace: event => { if (rehearsal && globalThis.lumaTraces.length < 500) globalThis.lumaTraces.push(event) }
      })
    }
    s.watchdog = setInterval(() => {
      const now = Date.now()
      if (now - s.beat > 30000) {
        stop(false)
        if (!win.isDestroyed()) win.destroy()
        return
      }
      if (now - s.started > 4 * 3600000 || (s.input && now - s.last > 1800000)) stop()
    }, 2000)
    if (!rehearsal) await pin(s, lang)
    if (active !== s) throw Error('Ended')
    s.capture = true
    // Disclose a single private route only to the approved guest, inside
    // authenticated signaling. Local DNS discovery may be unavailable.
    return privateAddress()
  } catch (error) {
    if (active === s) stop(false)
    throw error
  }
}
function protectCapture() {
  // Electron 45.7 distinguishes display-capture from camera and microphone.
  // Never grant general media access or persist a permission across requests.
  session.defaultSession.setPermissionCheckHandler(() => false)
  session.defaultSession.setPermissionRequestHandler((sender, permission, callback, details) => {
    callback(sender === win.webContents && permission === 'display-capture' && !!active?.capture &&
      details.isMainFrame && details.requestingUrl === pathToFileURL(html).href)
  })
  session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
    const s = active
    if (!s?.capture || request.frame !== win.webContents.mainFrame || request.audioRequested) return callback({})
    s.capture = false
    // Rehearsals can capture only the synthetic local test page itself.
    if (rehearsal) return callback({ video: request.frame })
    try {
      const list = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
      const source = list.find(item => item.display_id === String(s.display.id)) ||
        (list.length === 1 && screen.getAllDisplays().length === 1 ? list[0] : null)
      callback(source && active === s ? { video: source } : {})
    } catch { callback({}) }
  })
}
async function lan(room) {
  if (active || localServer || !/^[a-f0-9]{64}$/.test(room)) throw Error('Room')
  const id = ++generation
  const host = rehearsal ? '127.0.0.1' : privateAddress()
  if (!host) throw Error('LAN')
  const service = await listen({ host, onlyRoom: room, capacity: 1 })
  if (id !== generation) { service.close(); throw Error('Cancelled') }
  localServer = service
  return service.address
}
function privateAddress() {
  const adapters = Object.entries(networkInterfaces())
  const virtual = name => Number(/^(utun|docker|veth|bridge|vEthernet|vmnet|awdl|llw|tailscale)/i.test(name))
  const addresses = adapters.sort(([a], [b]) => virtual(a) - virtual(b)).flatMap(([, list]) => list)
    .filter(n => n.family === 'IPv4' && !n.internal).map(n => n.address)
  return addresses.find(ip => {
    try { return !!protocol.endpoint('ws://' + ip) } catch { return false }
  })
}
function boot() {
  win = new BrowserWindow({
    width: 1000, height: 680, minWidth: 320, minHeight: 420,
    show: false, autoHideMenuBar: true,
    webPreferences: { ...preferences, preload: join(__dirname, 'preload.cjs') }
  })
  Menu.setApplicationMenu(mac ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }]) : null)
  const wc = win.webContents
  protectCapture()
  wc.setWindowOpenHandler(() => ({ action: 'deny' }))
  wc.on('will-navigate', event => event.preventDefault())
  wc.on('will-attach-webview', event => event.preventDefault())
  wc.on('before-input-event', (event, input) => {
    if (viewing && input.type === 'keyDown' && input.code === 'KeyD' &&
        input.alt && input.shift && (mac ? input.meta : input.control)) {
      event.preventDefault()
      stop()
      return
    }
    if (!keyboard || input.isComposing || input.code === 'Escape' ||
        (input.type !== 'keyDown' && input.type !== 'keyUp')) return
    if (agentFocus && mac && input.meta && !input.alt && !input.shift && !input.control &&
        input.code === 'KeyD') return
    if (input.code === 'F6') {
      event.preventDefault()
      if (input.type === 'keyDown') wc.send('toolbar')
      return
    }
    event.preventDefault()
    wc.send('key', { type: 'key', code: input.code, down: input.type === 'keyDown' })
  })
  ipcMain.handle('desk', async (event, action, data) => {
    if (!trust(event)) throw Error('Sender')
    switch (action) {
      case 'lan': return lan(data)
      case 'permission': return canControl()
      case 'approve': return approve(data.control === true, data.lang)
      case 'fullscreen': return win.setFullScreen(!win.isFullScreen())
      case 'copy':
        protocol.parse(data)
        clipboard.writeText(data)
        return
      default: throw Error('Action')
    }
  })
  ipcMain.on('session', (event, action, data) => {
    if (action === 'stop' && active?.bar?.webContents === event.sender) return stop()
    if (!trust(event)) return
    if (action === 'disarm') stop(false)
    if (action === 'paired' && active) { localServer?.close(); localServer = null }
    if (action === 'viewing') viewing = true
    if (action === 'agent' && viewing) agentFocus = data === true
    if (action === 'keyboard') keyboard = data === true
    if (action === 'heartbeat' && active) active.beat = Date.now()
    if (action === 'online' && !rehearsal && active?.bar) win.minimize()
    if (action === 'input' && active?.input && active.input.send(data)) active.last = Date.now()
  })
  for (const name of ['display-removed', 'display-metrics-changed', 'display-added']) {
    screen.on(name, (_event, changed) => {
      if (!active) return
      const chosen = active.display
      if ((name === 'display-removed' && changed?.id === chosen.id) ||
          !sameSource(chosen, screen.getPrimaryDisplay()) ||
          !sameSource(chosen, screen.getAllDisplays().find(d => d.id === chosen.id))) stop()
    })
  }
  for (const name of ['suspend', 'lock-screen']) powerMonitor.on(name, () => stop())
  wc.on('unresponsive', () => { if (active) { stop(false); win.destroy() } })
  wc.on('render-process-gone', () => { stop(false); app.quit() })
  wc.on('did-start-navigation', () => stop(false))
  wc.on('did-finish-load', () => {
    if (pending) { wc.send('link', pending); pending = null }
    if (!rehearsal) win.show()
  })
  win.on('close', () => stop(false))
  win.on('closed', () => app.quit())
  win.loadFile(html)
}
