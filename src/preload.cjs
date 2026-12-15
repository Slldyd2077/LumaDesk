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
    if (['end', 'key', 'link', 'toolbar', 'input-status', 'devices', 'clipboard-off','update-state','time-remaining'].includes(action)) ipcRenderer.on(action, (_event, data) => fn(data))
  }
})


// The caller never supplies an origin. The main process filters the
// directory, checks the signed agent grant and binds actions to its calls.
const request=(name,id,slot)=>ipcRenderer.invoke('device-agent',name,id,slot)
contextBridge.exposeInMainWorld('LumaDeskAgent',{
  list:()=>request('list'),
  status:id=>request('status',id),
  capabilities:id=>request('capabilities',id),
  connect:id=>request('connect',id),
  displays:id=>request('screens',id),
  select:(id,slot)=>request('select',id,slot),
  disconnect:id=>request('disconnect',id),
  diagnostics:id=>request('diagnostics',id)
})
