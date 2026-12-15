'use strict'
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('desk', {
  platform: process.platform,
  request: (action, data) => ipcRenderer.invoke('desk', action, data),
  post: (action, data) => ipcRenderer.send('session', action, data),
  on: (action, fn) => {
    if (['end', 'key', 'link', 'toolbar', 'input-status'].includes(action)) ipcRenderer.on(action, (_event, data) => fn(data))
  }
})
