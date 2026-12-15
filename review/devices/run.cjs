'use strict'

const {app,BrowserWindow,ipcMain,session}=require('electron')
const {join}=require('node:path')
const {pathToFileURL}=require('node:url')
const {tmpdir}=require('node:os')
const {mkdtempSync,rmSync}=require('node:fs')
const {Simulator}=require('./simulator.cjs')

// This process has no connection to src/main.cjs. The renderer is local,
// sandboxed and ephemeral. There are no links, devices or native helpers.
const profile=mkdtempSync(join(tmpdir(),'lumadesk-pair-review-'))
app.setPath('userData',profile)
const sim=new Simulator()
const file=join(__dirname,'index.html')
app.whenReady().then(async()=>{
  const partition='simulation'
  const storage=session.fromPartition(partition)
  storage.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false))
  storage.setPermissionCheckHandler(()=>false)
  storage.setDisplayMediaRequestHandler((_request,callback)=>callback({}))
  storage.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},
    (_details,done)=>done({cancel:true}))
  const win=new BrowserWindow({width:1190,height:840,minWidth:320,minHeight:420,
    title:'LumaDesk · Device simulator',show:false,backgroundColor:'#f4f6fc',autoHideMenuBar:true,
    webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true,webSecurity:true,
      preload:join(__dirname,'preload.cjs'),partition,backgroundThrottling:false}})
  const wc=win.webContents
  wc.setWindowOpenHandler(()=>({action:'deny'}))
  wc.on('will-navigate',e=>e.preventDefault())
  wc.on('will-attach-webview',e=>e.preventDefault())
  let busy=false
  ipcMain.handle('device-review',async(event,method,side,request)=>{
    if (event.sender!==wc || event.senderFrame!==wc.mainFrame ||
        event.senderFrame.url!==pathToFileURL(file).href) return {error:'invalid'}
    if (method==='read') return {state:sim.state()}
    if (busy) return {error:'busy'}
    if (!['owner','agent'].includes(method) || !request || typeof request.op!=='string') return {error:'invalid'}
    busy=true
    try { return {state:await sim[method](side,request)} }
    catch (error) { return {error:error.message,state:sim.state()} }
    finally { busy=false }
  })
  await win.loadFile(file)
  if (process.env.LUMA_REVIEW_TEST!=='1') win.show()
}).catch(()=>app.exit(1))
app.on('window-all-closed',()=>app.quit())
app.on('will-quit',()=>sim.destroy())
app.on('quit',()=>{
  try {rmSync(profile,{recursive:true,force:true,maxRetries:3})} catch { /* temporary Chromium cache */ }
})
