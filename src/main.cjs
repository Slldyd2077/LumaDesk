'use strict'

const { app, BrowserWindow, ipcMain, clipboard, screen, globalShortcut, desktopCapturer, dialog, shell,
  session, systemPreferences, Menu, powerMonitor, safeStorage, net, Tray, nativeImage } = require('electron')
const {clipboardIO,createClipboard}=require('./clipboard.cjs')
const {sessionLimit}=require('./session-limit.cjs')
const {hostClipboard}=require('./clipboard-consent.cjs')
const exchangePolicy=require('../ui/exchange-policy.js')
const {DesktopDevices}=require('./devices/runtime.cjs')
const {descriptor}=require('./devices/policy.cjs')
const {permission:grantPermission}=require('./devices/grant.cjs')
const {reason}=require('./devices/directory.cjs')
const { networkInterfaces } = require('node:os')
const { join } = require('node:path')
const fs = require('node:fs/promises')
const VideoStats = require('../ui/stats.js')
const { pathToFileURL } = require('node:url')
const { listen } = require('../signaling/server.cjs')
const { openFolder } = require('./folder.cjs')
const localRoots = new Map()
const checkpoints=require('./transfer-checkpoints.cjs').createCheckpoints()
function checkpointBinding(call){
  if(!call)return
  const {row,origin,host}=call
  const allowed=()=>{
    try{
      const d=devices.directory
      return !devices.locked && !devices.sleep && !d.failed && !d.closed && d.rows.get(row.id)===row &&
        grantPermission(row,origin,host).transfer
    }catch{return false}
  }
  if(allowed())return checkpoints.bind({grantId:row.grantId,host,origin,allowed})
}
function viewerCall(id){
  if(!id)return null
  try{
    const call=devices.directory.session(id)
    if(!call.host && call.active && grantPermission(call.row,call.origin,false).transfer)return call
  }catch{}
}
function localCurrent(root){
  return !!root && !active && viewing && liveViewer && !devices.locked && !devices.sleep &&
    localRoots.get(root.token)===root && (!root.call || viewerCall(root.call.id)===root.call)
}
async function confirmLocalReplace(root,{target,originalSize,size}){
  if(rehearsal || root.call?.origin==='agent' || !localCurrent(root) || !win.isFocused() ||
    !win.isVisible() || devices.io.locked())return false
  const zh=language==='zh'
  const note=zh?'旧文件将以新名称保留在原目录。仅替换这一个文件。':
    'The previous file will stay in this folder under a new name. This applies to one file.'
  const {response}=await dialog.showMessageBox(win,{type:'warning',title:'LumaDesk',
    message:zh?'替换本机文件？':'Replace this local file?',
    detail:target+'\n'+originalSize+' B → '+size+' B\n\n'+note,
    buttons:zh?['取消','保留原件并替换']:['Cancel','Keep original and replace'],cancelId:0,defaultId:0,noLink:true})
  return response===1 && localCurrent(root) && !devices.io.locked() && win.isFocused()
}

const { createInput } = require('../native/index.cjs')
const { monitorRecords, inventory, describe, unchanged, authorize, matchSource, routeInputs } = require('./displays.cjs')
const { randomUUID } = require('node:crypto')
const protocol = require('../ui/protocol.js')
const html = join(__dirname, '../ui/index.html')
const stopKey = 'CommandOrControl+Alt+Shift+D'
// Request the low-latency RTP playout extension on the sending side. The
// pinned Electron implements this via libwebrtc. The renderer negotiates
// this extension only on direct LAN invitations, with a per-invite opt-out.
// Leave existing Chromium trials (including operator overrides) alone.
const fastPlayout = process.versions.electron?.startsWith('45.') &&
  !app.commandLine.hasSwitch('force-fieldtrials') && !app.commandLine.hasSwitch('lumadesk-standard-playout')
if (fastPlayout) {
  app.commandLine.appendSwitch('force-fieldtrials', 'WebRTC-ForceSendPlayoutDelay/min_ms:0,max_ms:50/')
}
const rehearsal = process.env.LUMA_DRY_RUN === '1'
const clipGate=createClipboard(()=>rehearsal?globalThis.lumaTestClipboard:clipboardIO(clipboard,nativeImage))
const mac = process.platform === 'darwin'
if(app.isPackaged){
  for(const name of ['remote-debugging-port','remote-debugging-pipe','remote-debugging-address','inspect','inspect-brk'])
    app.commandLine.removeSwitch(name)
}
const selfCheck=app.isPackaged && rehearsal && app.commandLine.hasSwitch('lumadesk-window-check') &&
  /^lumadesk-package-[A-Za-z0-9]+$/.test(require('node:path').basename(app.getPath('userData')))
if (!mac) app.setAppUserModelId('io.github.slldyd2077.lumadesk')
const preferences = {
  sandbox: true, contextIsolation: true, nodeIntegration: false,
  webSecurity: true, backgroundThrottling: false, devTools: !app.isPackaged
}
let win, localServer, active, keyboard, pending, offeredDisplays, devices, tray, serviceDesk, agentPipe
let liveViewer=false, ownerPanel=false, leaving=false, background=false, language='en', scene='home'
let generation = 0, viewing = false, agentFocus = false, reservation
const displays = {
  pixels: display => process.platform === 'win32' && !rehearsal ?
    screen.dipToScreenRect(null,display.bounds) : undefined,
  getPrimaryDisplay: () => screen.getPrimaryDisplay(),
  getAllDisplays: () => screen.getAllDisplays()
}
if (rehearsal) {
  globalThis.lumaTraces = []
  globalThis.lumaDisplays = displays
}

function links(args) {
  const raw = args.find(v => v.startsWith('lumadesk://'))
  if (!raw) return
  try { protocol.parse(raw) } catch { return }
  if (!win || win.webContents.isLoading()) pending = raw
  else {
    if (viewing) keyboard = false
    win.webContents.send('link', raw)
    if (!active && !viewing && !ownerPanel) win.show()
  }
}
app.on('open-url', (e, url) => { e.preventDefault(); links([url]) })
app.on('second-instance', (_e, args) => { if(args.includes('--mcp-stdio'))return; links(args); if (!active && !viewing) win?.show() })
if (!app.requestSingleInstanceLock()) app.quit()
else {
  links(process.argv)
  app.whenReady().then(boot)
}

function trust(event) {
  return win && !win.isDestroyed() && event.sender === win.webContents &&
    event.senderFrame === win.webContents.mainFrame && event.senderFrame.url === pathToFileURL(html).href
}
function stop(notify = true, requestId) {
  generation++
  viewing = liveViewer = agentFocus = false
  clipGate.setViewer(null)
  keyboard = false
  localServer?.close()
  localServer = null
  const old = active
  // This address was allocated by our own prior listener. The renderer
  // cannot ask the main process to bind an arbitrary address or port.
  reservation = old?.allowReturn && old.id === requestId && old.address
    ? { id:old.id, address:old.address, until:Date.now()+300000 } : undefined
  clearIdentifiers()
  offeredDisplays?.root?.close()
  active = offeredDisplays = null
  for (const root of localRoots.values()) root.close()
  localRoots.clear()
  if (old) {
    if(old.persistent)devices.directory.disconnected(old.persistent.id,'closed')
    clearInterval(old.watchdog)
    globalShortcut.unregister(stopKey)
    old.limit?.close()
    old.clipAccess?.close()
    old.folder?.close()
    old.route?.close()
    if (old.bar && !old.bar.isDestroyed()) old.bar.destroy()
  }
  if (win && !win.isDestroyed()) {
    if (old && win.isMinimized()) win.restore()
    if (win.isFullScreen()) win.setFullScreen(false)
    if (notify) win.webContents.send('end')
  }
}
function emergency() {
  const id=active?.persistent?.id
  if(id || viewing)devices?.emergency(id)
  stop()
}
const identifiers = new Set()
function clearIdentifiers() {
  for (const badge of identifiers) if (!badge.isDestroyed()) badge.destroy()
  identifiers.clear()
}
async function identify(offer) {
  clearIdentifiers()
  if (rehearsal) return true
  await Promise.all(offer.snapshot.map(async item => {
    const {x,y,width,height} = item.display.workArea
    const badge = new BrowserWindow({width:270,height:132,show:false,frame:false,alwaysOnTop:true,
      focusable:false,skipTaskbar:true,resizable:false,
      x:Math.round(x+(width-270)/2),y:Math.round(y+(height-132)/2),
      webPreferences:{...preferences,preload:join(__dirname,'identify.cjs')}})
    identifiers.add(badge)
    badge.setIgnoreMouseEvents(true)
    const details = describe(item)
    await badge.loadFile(join(__dirname,'../ui/identify.html'),{query:{
      n:String(item.slot), label:item.label || 'LumaDesk', dimensions:details.width+' × '+details.height+' · '+details.scale+'%'
    }}).catch(()=>{})
    if (!badge.isDestroyed() && (offer===offeredDisplays || offer.snapshot===devices?.displays)) badge.showInactive()
    setTimeout(()=>{if(!badge.isDestroyed()) badge.destroy(); identifiers.delete(badge)},3000)
  }))
  return true
}
function pin(s, lang) {
  const { x, y, width } = s.grants[0].display.workArea
  const hasClipboard=s.clip.policy.mode!=='off'
  const extent=Math.min(width,hasClipboard?570:340)
  const bar = new BrowserWindow({
    width:extent, height:40, x:Math.round(x + (width-extent)/2), y: y + 6,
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
  bar.once('closed', () => { if (active === s) emergency() })
  bar.webContents.once('render-process-gone', () => { if (active === s) emergency() })
  return bar.loadFile(join(__dirname, '../ui/stop.html'), {
    query: { lang: lang === 'zh' ? 'zh' : 'en',
      device:s.persistent?devices.directory.snapshot(s.persistent.row).name:'',
      origin:s.persistent?.origin||'',control: s.control ? '1' : '0', screens: s.grants.map(g => g.slot).join(',') }
  }).then(() => { if (active === s) {bar.showInactive();s.clipAccess?.update()} })
}
function capturePermission() {
  if (!mac || rehearsal) return 'granted'
  try { return systemPreferences.getMediaAccessStatus('screen') }
  catch { return 'unknown' }
}
function canControl() {
  return rehearsal || !mac || systemPreferences.isTrustedAccessibilityClient(false)
}
async function chooseFolder(request) {
  const offer = offeredDisplays
  const call=viewerCall(request.session)
  const allowed = () => !active && (request.local ?
    viewing && liveViewer && localRoots.size < 4 && (!request.session || call && viewerCall(request.session)===call) : offer && offer === offeredDisplays && !viewing && request.requestId === offer.id)
  if (!allowed()) return { error:'denied' }
  const response = rehearsal
    ? {filePaths:globalThis.lumaFolderChoice ? [globalThis.lumaFolderChoice] : []}
    : await dialog.showOpenDialog(win, { properties:['openDirectory', 'noResolveAliases', 'dontAddToRecent'] })
  if (!allowed() || response.canceled || !response.filePaths.length) return { canceled:true }
  try {
    const selected=await require('./devices/policy.cjs').folderRecord(response.filePaths[0],app.getPath('userData'))
    const root=await require('./devices/policy.cjs').restoreFolder(selected,{find:true,folder:selected.name,transfer:request.local===true})
    if (!allowed()) { root.close(); return {error:'expired'} }
    if(request.local){
      root.call=call
      root.configure({binding:checkpointBinding(call),confirmReplace:info=>confirmLocalReplace(root,info)})
      localRoots.set(root.token,root)
    }
    else {
      offer.root?.close()
      offer.root = root
      offer.path = response.filePaths[0]
    }
    return {name:root.name,token:root.token,path:response.filePaths[0]}
  } catch { return {error:'access'} }
}
function currentGrant(s,allowFrozen=false) {
  if(!s || s!==active || !s.limit?.current() || (s.frozen && !allowFrozen))return false
  if(!s.persistent)return true
  try{
    const owner=devices.directory.session(s.persistent.id)
    return !devices.locked && !devices.sleep && owner===s.persistent && owner.host &&
      grantPermission(owner.row,owner.origin,true).control===s.control
  }catch{return false}
}
async function fileOperation(data) {
  const s = active
  const root = currentGrant(s) && s.id === data.id && s.control ? s.folder : !s && viewing ? localRoots.get(data.id) : null
  if (!root || !data.request || typeof data.request !== 'object') return {error:'denied'}
  const current = () => s ? currentGrant(s) && s.folder === root &&
    (data.request.op==='abort' || s.route.matches(data.slot,data.generation))
    : localCurrent(root) && root.call?.id===data.session
  return root.query(data.request,current, file => {
    if (rehearsal) globalThis.lumaRevealed = file
    else shell.showItemInFolder(file)
  })
}
async function readDisplays() {
  let monitors = []
  if (process.platform === 'win32' && !rehearsal) {
    const {execFile} = require('node:child_process')
    monitors = await new Promise(resolve => execFile(require('../native/location.cjs').binary('input'), ['--displays'],
      {windowsHide:true,timeout:1800,maxBuffer:16384}, (err,stdout)=>resolve(err ? [] : monitorRecords(stdout))))
  }
  return inventory(displays,monitors)
}
async function displayOptions() {
  if (active || viewing || devices?.pair || devices?.directory.sessions.size) throw Error('Busy')
  const at = generation
  const snapshot = await readDisplays()
  if (at !== generation || active || viewing) throw Error('Request ended')
  offeredDisplays?.root?.close()
  offeredDisplays = { id: randomUUID(), snapshot }
  return { id: offeredDisplays.id, screens: snapshot.map(describe), canControl: canControl() }
}
async function approve({ control, lang, selection, requestId, folderToken, allowTransfer, allowReturn,clipPolicy },persistent) {
  if (active || viewing || !offeredDisplays || offeredDisplays.persistent!==persistent || requestId !== offeredDisplays.id ||
      typeof control !== 'boolean' || (control && !canControl())) throw Error('Permission')
  const permission = capturePermission()
  if (permission === 'denied' || permission === 'restricted') throw Error('Screen permission')
  clearIdentifiers()
  const grants = authorize(offeredDisplays.snapshot, selection, displays)
  const offer = offeredDisplays
  let folder
  if (persistent) {
    if(devices.directory.session(persistent.id)!==persistent)throw Error('expired')
    folder=offer.root
  } else if (control && folderToken) {
    if (offer.root?.token !== folderToken) throw Error('Folder not approved')
    folder = offer.root
    if (allowTransfer === true) {
      if (!await folder.stillValid()) throw Error('Folder changed')
      const full = await openFolder(offer.path,{transfer:true})
      if (offer !== offeredDisplays || !await folder.stillValid() || !full.sameRoot(folder)) {
        full.close()
        throw Error('Folder changed')
      }
      folder.close()
      folder = full
    }
  } else offer.root?.close()
  if (offer !== offeredDisplays || active || viewing) { folder?.close(); throw Error('Expired') }
  offeredDisplays = null
  const s = { grants, control, folder, persistent, allowReturn:allowReturn === true, address:localServer?.address, id:randomUUID(),beat:Date.now() }
  if(folder?.transfer)folder.configure({
    binding:checkpointBinding(persistent),
    progress:()=>{if(currentGrant(s) && s.folder===folder)s.limit.touch()}
  })
  s.clip={token:s.id,slot:null,generation:0,policy:exchangePolicy.grant(persistent?.origin==='agent'?null:persistent?
    grantPermission(persistent.row,persistent.origin,true).clipboard:clipPolicy)}
  if (!rehearsal && !globalShortcut.register(stopKey, emergency)) {folder?.close();throw Error('Shortcut')}
  active = s
  try {
    s.route = routeInputs({ grants, control, open: (display, slot, epoch) => createInput({
      display, dryRun: rehearsal, onError: () => { if (active === s) stop() },
      onStatus: ({type,receipt,state,nativeMs}) => {
        if (active === s) win.webContents.send('input-status', { type, receipt, slot, generation:epoch, state,nativeMs })
      },
      onTrace: event => {
        if (rehearsal && globalThis.lumaTraces.length < 4096) globalThis.lumaTraces.push({ ...event, display: display.id })
      }
    }) })
    if(s.clip.policy.mode!=='off'){
      s.clipAccess=hostClipboard({owner:s.clip,gate:clipGate,route:s.route,
        valid:()=>currentGrant(s) && !devices.locked && !devices.sleep && !devices.io.locked(),
        notify:status=>{if(active===s && s.bar && !s.bar.isDestroyed())s.bar.webContents.send('clipboard-state',status)},
        blocked:()=>{if(active===s)stop()},
        disabled:()=>{if(active===s && !win.isDestroyed())win.webContents.send('clipboard-off',s.id)}})
    }
    s.limit=sessionLimit({control,allowContinue:control && persistent?.origin!=='agent',
      signal:value=>{
        if(active!==s)return
        if(!win.isDestroyed())win.webContents.send('time-remaining',{id:s.id,value})
        if(s.bar && !s.bar.isDestroyed())s.bar.webContents.send('time-remaining',value)
      },
      expire:reason=>{
        if(active!==s)return
        if(!win.isDestroyed())win.webContents.send('time-remaining',{id:s.id,value:{seconds:0,hard:reason==='limit'}})
        stop()
      }})
    s.watchdog = setInterval(() => {
      if(!s.limit.tick())return
      const now = Date.now()
      if (s.persistent && (!currentGrant(s,true) || devices.locked || devices.sleep || devices.io.locked() ||
          !devices.io.permitted(control) || !unchanged(s.grants,displays))) {
        stop()
        return
      }
      if (now - s.beat > 30000) {
        stop(false)
        if (!win.isDestroyed()) win.destroy()
        return
      }
    }, 2000)
    if (!rehearsal) await pin(s, lang)
    if (active !== s) throw Error('Ended')
    s.capture = [...grants]
    // Disclose a single private route only to the approved guest, inside
    // authenticated signaling. Local DNS discovery may be unavailable.
    return { id:s.id,clip:s.clip.policy,address:privateAddress(), screens:grants.map(describe), fastPlayout,
      folder:folder ? {name:folder.name,transfer:folder.transfer} : null }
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
    callback(sender === win.webContents && permission === 'display-capture' && currentGrant(active) && !!active?.capture?.length &&
      details.isMainFrame && details.requestingUrl === pathToFileURL(html).href)
  })
  session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
    const s = active
    if (!currentGrant(s) || !s.capture?.length || request.frame !== win.webContents.mainFrame ||
        request.audioRequested || !request.videoRequested) return callback({})
    const { display } = s.capture.shift()
    // Rehearsals can capture only the synthetic local test page itself.
    if (rehearsal) return callback({ video: request.frame })
    try {
      const list = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
      const source = matchSource(display, list, displays)
      callback(source && currentGrant(s) ? { video: source } : {})
    } catch { callback({}) }
  })
}
async function lan(room, prior) {
  if (active || localServer || !/^[a-f0-9]{64}$/.test(room)) throw Error('Room')
  const id = ++generation
  const host = rehearsal ? '127.0.0.1' : privateAddress()
  if (!host) throw Error('LAN')
  let port = 0
  if (prior) {
    const permit = reservation
    reservation = null
    if (prior !== permit?.id || Date.now() >= permit.until) throw Error('Expired')
    const endpoint = new URL(permit.address)
    if (endpoint.hostname !== host) throw Error('Network changed')
    port = Number(endpoint.port)
  }
  const service = await listen({ host, port, onlyRoom:room, capacity:1 })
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
  setupDevices(wc)
  serviceDesk=require('./maintenance.cjs').maintenance({electron:require('electron'),win,trust,rehearsal,
    lang:()=>language,recording:capturePermission,accessibility:canControl,lan:privateAddress,displays:readDisplays,
    atRest:()=>!leaving && !active && !viewing && !localServer && !offeredDisplays && !devices.pair &&
      !devices.confirming && devices.idle() && scene==='home' && localRoots.size===0})
  protectCapture()
  wc.setWindowOpenHandler(() => ({ action: 'deny' }))
  wc.on('will-navigate', event => event.preventDefault())
  wc.on('will-attach-webview', event => event.preventDefault())
  wc.on('before-input-event', (event, input) => {
    if (viewing && input.type === 'keyDown' && input.code === 'KeyD' &&
        input.alt && input.shift && (mac ? input.meta : input.control)) {
      event.preventDefault()
      emergency()
      return
    }
    // F6 belongs to the viewer for the full lifetime of a call, including
    // the interval when no display owns keyboard input.
    if(viewing && input.code==='F6' && !input.isComposing){
      event.preventDefault()
      if(input.type==='keyDown')wc.send('toolbar')
      return
    }
    if (!keyboard || input.isComposing || input.code === 'Escape' ||
        (input.type !== 'keyDown' && input.type !== 'keyUp')) return
    if (agentFocus && mac && input.meta && !input.alt && !input.shift && !input.control &&
        input.code === 'KeyD') return
    event.preventDefault()
    wc.send('key', { type:'key', code:input.code, down:input.type === 'keyDown',
      key:input.key, control:input.control, alt:input.alt, meta:input.meta })
  })
  ipcMain.handle('desk', async (event, action, data) => {
    if (!trust(event)) throw Error('Sender')
    switch (action) {
      case 'version': return app.getVersion()
      case 'clipboard-guest':{
        if(data===null){clipGate.setViewer(null);return true}
        if(active || !viewing || !liveViewer || !data || typeof data.token!=='string' ||
           !/^[A-Za-z0-9_-]{22}$/.test(data.token) || !Number.isSafeInteger(data.slot) ||
           !Number.isSafeInteger(data.generation) || devices.locked || devices.sleep)return false
        clipGate.setViewer({token:data.token,slot:data.slot,generation:data.generation,policy:exchangePolicy.grant(data.policy)})
        return true
      }
      case 'clipboard-mode':return active?.clipAccess?.mode(data)===true
      case 'clipboard':{
        if(devices.locked||devices.sleep||devices.io.locked())return {error:'locked'}
        if(active)return active.clipAccess?.perform(data) || {error:'permission'}
        return clipGate.perform({viewerRoute:viewing && liveViewer,online:viewing && liveViewer},data)
      }
      case 'choose-folder': return chooseFolder(data)
      case 'inspect-focus':{
        const s=active
        if(!s || s.id!==data?.id || !s.persistent)return {error:'denied'}
        return require('./agent/focus.cjs').inspect(s,data,()=>currentGrant(s)&&!devices.io.locked())
      }
      case 'file-operation': return fileOperation(data)
      case 'file-drop': {
        const root=localRoots.get(data?.token)
        if(!localCurrent(root)||root.call?.id!==data.session)return {error:'denied'}
        return root.drop(data.files,()=>localCurrent(root))
      }
      case 'close-folder': {
        const interrupted=data?.interrupted===true
        if(interrupted)data=data.token
        if (active && active.id === data) {
          const root = active.folder
          active.folder = null
          await root?.close(interrupted)
        } else if (offeredDisplays?.root?.token === data) {
          offeredDisplays.root.close()
          offeredDisplays.root = null
          offeredDisplays.path = null
        } else if (localRoots.has(data)) {
          const root = localRoots.get(data)
          localRoots.delete(data)
          await root.close(interrupted)
        }
        return
      }
      case 'screen-status': return capturePermission()
      case 'screen-settings': {
        if (!mac || rehearsal || active || viewing) return false
        await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture')
        return true
      }
      case 'restart': {
        if (!mac || rehearsal || active || viewing || localServer || serviceDesk?.busy || !app.isPackaged) return false
        app.relaunch({ args:[] })
        app.quit()
        return true
      }
      case 'save-stats': {
        const report = VideoStats.report(data)
        if (!report.samples.length) return 'error'
        const dest = await dialog.showSaveDialog(win, {
          defaultPath:'LumaDesk-diagnostics-' + Date.now() + '.json',
          filters:[{name:'JSON',extensions:['json']}]
        })
        if (dest.canceled || !dest.filePath) return 'cancelled'
        try {
          await fs.writeFile(dest.filePath,JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600})
          return 'saved'
        } catch { return 'error' }
      }
      case 'lan': return lan(data)
      case 'return-lan': return lan(data.room, data.prior)
      case 'displays': return displayOptions()
      case 'identify': {
        if (!offeredDisplays || active || viewing || data !== offeredDisplays.id) return false
        return identify(offeredDisplays)
      }
      case 'approve': return approve(data)
      case 'extend-idle':{
        const s=active
        if(!currentGrant(s)||s.id!==data.id||!s.route.matches(data.slot,data.generation)||
           devices.locked||devices.sleep||devices.io.locked())return false
        return s.limit.acknowledge(data.token)
      }
      case 'freeze-route':{
        const s=active
        if(!currentGrant(s)||s.id!==data.id||!Number.isSafeInteger(data.next))return false
        s.frozen=true
        s.clipAccess?.reset()
        s.clip.slot=null
        s.route.release()
        await s.route.select(null,data.next)
        return active===s
      }
      case 'confirm-route':{
        if(devices.locked || devices.sleep || devices.io.locked() || !data)return false
        if(data.persistent){
          const call=devices.directory.session(data.persistent)
          if(!call.active || call.host!==data.host || call.row.paused || call.row.revoked)return false
        }
        if(!data.host)return viewing
        const s=active
        if(!s || !s.frozen || s.id!==data.id || s.persistent?.id!==data.persistent ||
          !unchanged(s.grants,displays) || !devices.io.permitted(s.control) ||
          data.slot!==null && !s.grants.some(g=>g.slot===data.slot))return false
        return true
      }
      case 'resume-route':{
        const s=active
        if(!s || !s.frozen || s.id!==data.id || !unchanged(s.grants,displays) ||
          devices.locked || devices.sleep || devices.io.locked() || !devices.io.permitted(s.control))return false
        s.frozen=false
        return currentGrant(s)
      }
      case 'select': {
        const s = active
        if (!currentGrant(s) || s.id !== data.id || (!rehearsal && s.capture.length) ||
            !unchanged(s.grants, displays)) throw Error('Invalid session')
        s.clipAccess?.reset()
        s.clip.slot=null
        const route = await s.route.select(data.slot, data.generation)
        if (!currentGrant(s)) throw Error('Session ended')
        s.clip.slot=data.slot;s.clip.generation=data.generation
        if (s.bar) s.bar.webContents.send('display', {slot: data.slot, control: s.control})
        return route
      }
      case 'fullscreen': return win.setFullScreen(!win.isFullScreen())
      case 'copy':
        protocol.parse(data)
        if(!rehearsal)clipboard.writeText(data)
        return
      default: throw Error('Action')
    }
  })
  ipcMain.on('session', (event, action, data) => {
    if(active?.bar?.webContents===event.sender){
      if(action==='stop')return emergency()
      if(action==='disable-clipboard')return active.clipAccess?.close()
      if(action==='share-once')return active.clipAccess?.allow(data)
      if(action==='decline')return active.clipAccess?.decline()
      return
    }
    if (!trust(event)) return
    if (action === 'scene') {
      const previous=scene
      scene=data?.state
      language=data?.lang==='zh'?'zh':'en'
      // The final save receipt can arrive while the approval UI still
      // reports busy. Publish the actual idle transition without waiting
      // for the next heartbeat, keeping the existing lease and checks.
      if(previous!==scene && scene==='home')devices.directory.bus?.announce()
    }
    if (action === 'owner-panel' && ownerPanel!==(data===true)){
      ownerPanel=data===true
      if(scene==='home')devices.directory.bus?.announce()
    }
    if(action==='mcp-takeover')agentPipe?.local(data)
    if (action === 'remote-active') liveViewer=data===true
    if (action === 'disarm') stop(false, data?.prior)
    if (action === 'paired' && active) { localServer?.close(); localServer = null }
    if (action === 'viewing') viewing = true
    if (action === 'agent' && viewing) agentFocus = data === true
    if (action === 'keyboard') keyboard = data === true
    if (action === 'heartbeat' && active) {
      active.beat = Date.now()
      if (data?.inspect === true && active.control) active.route.checkWindow()
    }
    if (action === 'online' && !rehearsal && active?.bar) {
      if (active.persistent)win.showInactive()
      else win.minimize()
    }
    if (action === 'release' && active?.id === data && active) active.route.release()
    if (action === 'input' && currentGrant(active) && active.id === data.id &&
        active.limit.tick() && active.route.send(data.event) && active && data.event.type !== 'release') active.limit.touch()
  })
  for (const name of ['display-removed', 'display-metrics-changed', 'display-added']) {
    screen.on(name, (_event, changed) => {
      if (!active) return
      if ((name === 'display-removed' && active.grants.some(g => g.display.id === changed?.id)) ||
          !unchanged(active.grants, displays)) stop()
    })
  }
  for(const [event,kind,on] of [['suspend','sleep',true],['resume','sleep',false],
    ['lock-screen','locked',true],['unlock-screen','locked',false],['user-did-resign-active','locked',true],
    ['user-did-become-active','locked',false]])powerMonitor.on(event,()=>{
    if(on){agentPipe?.revoke();void checkpoints.clear()}
    devices.transition(kind,on)
    if(on)stop()
  })
  wc.on('unresponsive', () => { if (active) { stop(false); win.destroy() } })
  wc.on('render-process-gone', () => { stop(false); app.quit() })
  wc.on('did-start-navigation', () => stop(false))
  wc.on('did-finish-load', async () => {
    if(selfCheck) {
      try {
        const verified=await wc.executeJavaScript(`Boolean(window.shell && window.desk && window.LumaDeskAgent &&
          document.getElementById('join') && document.getElementById('newDevice') &&
          document.querySelector('svg.icon') && getComputedStyle(document.body).getPropertyValue('--blue').trim())`)
        if(!verified)throw Error('UI unavailable')
        await fs.writeFile(join(app.getPath('userData'),'window-check.txt'),app.getVersion(),{flag:'wx',mode:0o600})
        app.quit()
      }catch{app.exit(1)}
      return
    }
    if (pending) { wc.send('link', pending); pending = null }
    if (!rehearsal) win.show()
  })
  app.on('before-quit',()=>{leaving=true})
  app.on('activate',()=>{if(!win.isDestroyed())win.show()})
  win.on('minimize',()=>{if(background && tray && !active && !viewing && scene==='home')win.hide()})
  win.on('close', event=>{
    if(!leaving && background && tray && !active && !viewing && scene==='home'){
      event.preventDefault()
      win.hide()
      return
    }
    agentPipe?.close()
    serviceDesk?.stop()
    void checkpoints.close()
    devices.close()
    stop(false)
    tray?.destroy()
  })
  win.on('closed', () => app.quit())
  win.loadFile(html)
}

async function configureTray(enabled) {
  background=!!enabled
  if(!enabled || rehearsal){
    tray?.destroy();tray=null
    return
  }
  if(tray)return
  try{
    const image=await app.getFileIcon(process.execPath,{size:'normal'})
    if(!background || tray || win.isDestroyed())return
    tray=new Tray(image.resize({width:18,height:18}))
    const show=()=>{win.show();win.focus()}
    tray.setToolTip('LumaDesk')
    tray.on('click',show)
    tray.setContextMenu(Menu.buildFromTemplate([
      {label:language==='zh'?'打开 LumaDesk':'Open LumaDesk',click:show},
      {label:language==='zh'?'退出 LumaDesk':'Quit LumaDesk',click:()=>app.quit()}
    ]))
  }catch{
    background=false
    if(!win.isDestroyed())win.webContents.send('devices',{type:'error',error:'tray'})
  }
}
function setupDevices(wc){
  const locked=()=>{
    if(rehearsal)return false
    try{return ['locked','unknown'].includes(powerMonitor.getSystemIdleState(60))}
    catch{return true}
  }
  const allowed=control=>(!mac || capturePermission()==='granted') && (!control || canControl())
  devices=new DesktopDevices({
    safeStorage,profile:app.getPath('userData'),version:app.getVersion(),locked,permitted:allowed,
    network:()=>({address:rehearsal?'127.0.0.1':privateAddress(),online:rehearsal||net.isOnline()}),
    busy:()=>!!(serviceDesk?.busy||active||viewing||ownerPanel||localServer||offeredDisplays||!['home','ended','error'].includes(scene)),
    sharing:()=>!!active,remoteActive:()=>liveViewer,
    canDial:()=>!serviceDesk?.busy && !active && !localServer && ['home','viewing','ended','error'].includes(scene),
    control:canControl,inventory:readDisplays,identify:snapshot=>identify({snapshot}),
    connectedDisplays:screens=>{
      const keys=inventory(displays).map(s=>descriptor(s).key)
      return screens.every(s=>keys.includes(s.key))
    },
    pick:async()=>{
      const result=await dialog.showOpenDialog(win,{properties:['openDirectory','noResolveAliases','dontAddToRecent']})
      return result.canceled?null:result.filePaths[0]
    },
    confirm:async({lang,title,detail,action,restricting=false})=>{
      if(active || (!restricting && liveViewer) || locked() || win.isDestroyed())return false
      const {response}=await dialog.showMessageBox(win,{type:'warning',title:'LumaDesk',message:title,
        detail,buttons:[lang==='zh'?'取消':'Cancel',action],cancelId:0,defaultId:0,noLink:true})
      return response===1 && !active && (restricting || !liveViewer) && !locked()
    },
    bound:session=>agentPipe?.bind(session),released:session=>agentPipe?.release(session),
    address:()=>localServer?.address,
    activate:async({s,lang,scope,screens,folder})=>{
      if(active || viewing || locked() || !allowed(scope.control) ||
        grantPermission(s.row,s.origin,true)!==scope)throw Error('permission')
      offeredDisplays?.root?.close()
      const offer=offeredDisplays={id:randomUUID(),snapshot:screens,root:folder,persistent:s}
      try {
        return await approve({control:scope.control,requestId:offer.id,selection:scope.screens.map(d=>d.slot),lang},s)
      } finally {if(offeredDisplays===offer)offeredDisplays=null}
    },
    send:message=>{
      if(message.type==='row' && checkpoints.size)void checkpoints.invalidate()
      if(!wc.isDestroyed())wc.send('devices',message)
    },
    cut:s=>{if(active?.persistent===s)stop(false)},
    supportsLogin:app.isPackaged && !rehearsal,
    login:()=>!rehearsal && app.isPackaged && app.getLoginItemSettings().openAtLogin,
    setLogin:enabled=>{
      if(!app.isPackaged||rehearsal)throw Error('unavailable')
      app.setLoginItemSettings({openAtLogin:enabled})
      if(app.getLoginItemSettings().openAtLogin!==enabled)throw Error('permission')
    },
    background:configureTray
  })
  const invoke=async(event,fn)=>{
    if(!trust(event))return {error:'permission'}
    try{return {value:await fn()}}catch(e){return {error:reason(e)}}
  }
  ipcMain.handle('device-owner',(event,op,data)=>invoke(event,()=>devices.action(op,data)))
  ipcMain.handle('device-agent',(event,op,id,slot)=>invoke(event,()=>devices.agent(op,id,slot)))
  const tools=require('./agent/tools.cjs').api(devices,{available:()=>!leaving && !active &&
    !serviceDesk?.busy && !devices.io.locked() && !devices.locked && !devices.sleep})
  if(process.argv.includes('--mcp-stdio') && app.commandLine.hasSwitch('mcp-stdio') && !selfCheck){
    const {connector,parent}=require('./agent/local.cjs')
    const notify=value=>{if(!wc.isDestroyed())wc.send('mcp-state',value)}
    agentPipe=connector({devices,tools,notify,version:app.getVersion(),identity:parent,
      alive:p=>{
        try{if(!p || p.pid!==process.ppid)return false;process.kill(p.pid,0);return true}catch{return false}
      },
      foreground:()=>!win.isDestroyed()&&win.isFocused()&&!win.isMinimized(),
      visible:()=>!win.isDestroyed()&&win.isVisible()&&!win.isMinimized(),
      locked:()=>leaving||devices.locked||devices.sleep||locked(),
      idle:()=>!leaving&&!serviceDesk?.busy&&!active&&!viewing&&!localServer&&!offeredDisplays&&
        !devices.pair&&!devices.confirming&&devices.idle()&&scene==='home',
      canDial:()=>!ownerPanel,confirm:info=>devices.io.confirm(info)})
    agentPipe.start(process.stdin,process.stdout)
  }
  ipcMain.handle('mcp-owner',(event,op,data)=>invoke(event,async()=>{
    if(op==='status')return agentPipe?.state()||{available:false}
    if(!agentPipe)throw Error('permission')
    if(op==='approve')return agentPipe.approve(data)
    if(op==='revoke'){agentPipe.revoke();return agentPipe.state()}
    throw Error('invalid')
  }))
  ipcMain.handle('agent-v1',(event,name,args)=>{
    if(!trust(event))return {version:1,ok:false,error:'NOT_ALLOWED'}
    return tools.run(name,args)
  })
}
