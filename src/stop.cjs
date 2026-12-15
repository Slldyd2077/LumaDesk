const { ipcRenderer } = require('electron')
window.addEventListener('DOMContentLoaded', () => {
  const params = new URLSearchParams(location.search)
  const zh = params.get('lang') === 'zh'
  const control = params.get('control') === '1'
  document.documentElement.lang = zh ? 'zh' : 'en'
  const all = params.get('screens')
  const describe = slot => {
    const operating = control && slot !== null
    const scope = operating ? '#' + slot : '#' + all
    document.querySelector('strong').textContent =
      (zh ? operating ? '正在控制 ' : '正在共享 ' : operating ? 'Controlling ' : 'Sharing ') + scope
  }
  describe(null)
  ipcRenderer.on('display', (_event, data) => describe(data.slot))
  document.querySelector('kbd').textContent = process.platform === 'darwin' ? '⌘⌥⇧D' : 'Ctrl+Alt+Shift+D'
  const stop = document.querySelector('button')
  stop.textContent = zh ? '断开' : 'Stop'
  stop.addEventListener('click', () => ipcRenderer.send('session', 'stop'))
})
