'use strict'
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('desk', {
  platform: process.platform,
  device: (name, data) => ipcRenderer.invoke('device-owner', name, data),
  request: (action, data) => ipcRenderer.invoke('desk', action, data),
  post: (action, data) => ipcRenderer.send('session', action, data),
  on: (action, fn) => {
    if (['end', 'key', 'link', 'toolbar', 'input-status', 'devices'].includes(action)) ipcRenderer.on(action, (_event, data) => fn(data))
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
