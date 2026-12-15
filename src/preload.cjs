'use strict'
const { contextBridge, ipcRenderer, webUtils } = require('electron')
// Trusted DOM activation is a further local guard for the owner route.
// This does not identify a human behind OS-level accessibility tools.
let click
window.addEventListener('click',event=>{
  if(!event.isTrusted)return
  const button=event.target.closest?.('button')
  if(!button)return
  const row=button.closest('[data-device]')
  const action=button.id==='pairApprove'?'approve':
    button.id==='pauseDevice'?'resume':
    row && (button.classList.contains('deviceBody')||button.classList.contains('deviceConnect'))?'connect':null
  const mark=click={action,id:row?.dataset.device,button:button.id}
  setTimeout(()=>{if(click===mark)click=null},0)
},true)
function owner(name,data){
  if(['approve','resume','connect'].includes(name)){
    const mark=click
    click=null
    if(mark?.action!==name || (name==='connect' && data?.id!==mark.id))
      return Promise.resolve({error:'permission'})
  }
  return ipcRenderer.invoke('device-owner',name,data)
}
const settingsButtons=Object.freeze({check:'checkUpdate',download:'downloadUpdate',install:'installUpdate',
  rollback:'rollbackUpdate',show:'revealUpdate',probe:'checkLocalPermissions',accessibility:'openAccessibility'})
function localSettings(action,channel){
  if(!['status','cancel','permissions'].includes(action)){
    const mark=click
    click=null
    if(!mark||!Object.hasOwn(settingsButtons,action)||mark.button!==settingsButtons[action])
      return Promise.resolve({error:'permission'})
  }
  return ipcRenderer.invoke('local-settings',action,channel)
}
contextBridge.exposeInMainWorld('desk', {
  settings:localSettings,
  mcp:(op,data)=>{
    if(op==='approve'){
      const mark=click
      click=null
      if(mark?.button!=='mcpConsent')return Promise.resolve({error:'permission'})
    }
    return ipcRenderer.invoke('mcp-owner',op,data)
  },
  platform: process.platform, arch:process.arch,
  device: owner,
  dropFiles:(token,session,files)=>{
    if(!Array.isArray(files)||!files.length||files.length>100)return Promise.resolve({error:'query'})
    try{
      return ipcRenderer.invoke('desk','file-drop',{token,session,files:files.map(f=>webUtils.getPathForFile(f))})
    }catch{return Promise.resolve({error:'denied'})}
  },
  request: (action, data) => ipcRenderer.invoke('desk', action, data),
  post: (action, data) => ipcRenderer.send('session', action, data),
  on: (action, fn) => {
    if (['end', 'key', 'link', 'toolbar', 'input-status', 'devices', 'clipboard-off','update-state','time-remaining','mcp-state'].includes(action)) ipcRenderer.on(action, (_event, data) => fn(data))
  }
})


// The caller never supplies an origin. The main process filters the
// directory, checks the signed agent grant and binds actions to its calls.
const request=(name,id,slot)=>ipcRenderer.invoke('device-agent',name,id,slot)
const toolNames=['list_devices','get_device_status','get_device_capabilities','connect_device','disconnect_device',
  'list_displays','select_display','get_session_status','get_frame_status','wait_for_frame','get_diagnostics',
  'get_foreground_application','get_focused_control','send_text','send_shortcut','find_file','send_file',
  'receive_file','get_transfer_status','pause_transfer','resume_transfer','cancel_transfer']
const tool=(name,args={})=>ipcRenderer.invoke('agent-v1',name,args)
const methods=Object.fromEntries(toolNames.map(name=>[name,args=>tool(name,args)]))
contextBridge.exposeInMainWorld('LumaDeskAgent',{
  version:1,invoke:tool,...methods,
  list:()=>request('list'),
  status:id=>request('status',id),
  capabilities:id=>request('capabilities',id),
  connect:id=>request('connect',id),
  displays:id=>request('screens',id),
  select:(id,slot)=>request('select',id,slot),
  disconnect:id=>request('disconnect',id),
  diagnostics:id=>request('diagnostics',id)
})
