const { ipcRenderer } = require('electron')
window.addEventListener('DOMContentLoaded', () => {
  const params = new URLSearchParams(location.search)
  const zh = params.get('lang') === 'zh'
  const control = params.get('control') === '1'
  document.documentElement.lang = zh ? 'zh' : 'en'
  document.querySelector('strong').textContent = zh
    ? control ? '远程控制中' : '屏幕共享中'
    : control ? 'Remote control' : 'Sharing screen'
  document.querySelector('kbd').textContent = process.platform === 'darwin' ? '⌘⌥⇧D' : 'Ctrl+Alt+Shift+D'
  const stop = document.querySelector('button')
  stop.textContent = zh ? '断开' : 'Stop'
  stop.addEventListener('click', () => ipcRenderer.send('session', 'stop'))
})
