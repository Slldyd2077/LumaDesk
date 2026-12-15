'use strict'
const {contextBridge,ipcRenderer}=require('electron')
const call=(method,side,data)=>ipcRenderer.invoke('device-review',method,side,data)
contextBridge.exposeInMainWorld('deviceReview',{
  read:()=>call('read'),
  owner:(side,data)=>call('owner',side,data),
  agent:(side,data)=>call('agent',side,data)
})
