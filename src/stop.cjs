const { ipcRenderer } = require('electron')
window.addEventListener('DOMContentLoaded', () => {
  const params = new URLSearchParams(location.search)
  const zh = params.get('lang') === 'zh'
  const control = params.get('control') === '1'
  document.documentElement.lang = zh ? 'zh' : 'en'
  const all = params.get('screens')
  const device=params.get('device')
  const agent=params.get('origin')==='agent'
  const describe = slot => {
    const operating = control && slot !== null
    const scope = operating ? '#' + slot : '#' + all
    const label=document.querySelector('strong')
    const action=
      (zh ? operating ? '正在控制 ' : '正在共享 ' : operating ? 'Controlling ' : 'Sharing ') + scope
    label.title=label.textContent=(agent?(zh?'智能体 · ':'Agent · '):'')+(device?device+' · ':'')+action
  }
  describe(null)
  ipcRenderer.on('display', (_event, data) => describe(data.slot))
  document.querySelector('kbd').textContent = process.platform === 'darwin' ? '⌘⌥⇧D' : 'Ctrl+Alt+Shift+D'
  const stop = document.querySelector('button')
  stop.textContent = device ? (zh?'急停':'Stop') : zh ? '断开' : 'Stop'
  stop.title=device?(zh?'立即断开，并暂停该设备授权':'Stop sharing and pause this device’s access'):zh?'立即断开本次共享':'Stop this sharing session now'
  stop.setAttribute('aria-label',stop.title)
  stop.addEventListener('click', () => ipcRenderer.send('session', 'stop'))
})
