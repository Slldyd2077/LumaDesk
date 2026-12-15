const { ipcRenderer } = require('electron')
window.addEventListener('DOMContentLoaded', () => {
  const params = new URLSearchParams(location.search)
  const zh = params.get('lang') === 'zh'
  const control = params.get('control') === '1'
  document.documentElement.lang = zh ? 'zh' : 'en'
  const all = params.get('screens')
  const device=params.get('device')
  const agent=params.get('origin')==='agent'
  let time='',currentSlot=null
  const describe = slot => {
    currentSlot=slot
    const operating = control && slot !== null
    const scope = operating ? '#' + slot : '#' + all
    const label=document.querySelector('strong')
    const action=
      (zh ? operating ? '正在控制 ' : '正在共享 ' : operating ? 'Controlling ' : 'Sharing ') + scope
    label.title=label.textContent=time+(agent?(zh?'智能体 · ':'Agent · '):'')+(device?device+' · ':'')+action
  }
  describe(null)
  ipcRenderer.on('time-remaining',(_event,value)=>{
    time=value?Math.floor(value.seconds/60)+':'+String(value.seconds%60).padStart(2,'0')+' · ':''
    describe(currentSlot)
  })
  ipcRenderer.on('display', (_event, data) => describe(data.slot))
  document.querySelector('kbd').textContent = process.platform === 'darwin' ? '⌘⌥⇧D' : 'Ctrl+Alt+Shift+D'
  const stop = document.querySelector('button')
  stop.textContent = device ? (zh?'急停':'Stop') : zh ? '断开' : 'Stop'
  stop.title=device?(zh?'立即断开，并暂停该设备授权':'Stop sharing and pause this device’s access'):zh?'立即断开本次共享':'Stop this sharing session now'
  stop.setAttribute('aria-label',stop.title)
  stop.addEventListener('click', () => ipcRenderer.send('session', 'stop'))
  let box,ask,off,share,cancel,status,activation
  function command(label,handler){
    const el=document.createElement('button')
    el.type='button'
    el.title=el.textContent=label
    el.setAttribute('aria-label',label)
    el.addEventListener('click',handler)
    box.append(el)
    return el
  }
  ipcRenderer.on('clipboard-state',(_event,state)=>{
    if(!box && state.mode==='off')return
    if(!box){
      box=document.createElement('section')
      box.setAttribute('aria-label',zh?'剪贴板':'Clipboard')
      document.querySelector('kbd').before(box)
      status=document.createElement('span')
      status.setAttribute('role','status')
      box.append(status)
      share=command(zh?'分享一次':'Share once',()=>{
        if(!ask||share.disabled)return
        share.disabled=true
        ipcRenderer.send('session','share-once',ask)
      })
      cancel=command(zh?'拒绝':'Decline',()=>ipcRenderer.send('session','decline'))
      off=command(zh?'关闭剪贴板':'Turn off clipboard',()=>ipcRenderer.send('session','disable-clipboard'))
    }
    clearTimeout(activation)
    ask=state.ask?.id
    share.hidden=cancel.hidden=!ask
    share.disabled=true
    off.hidden=state.mode==='off'
    off.textContent=ask?(zh?'关闭':'Turn off'):off.title
    if(ask){
      const kind=state.ask.kind==='png'?(zh?'图片':'image'):(zh?'文字':'text')
      status.textContent=zh?'请求读取'+kind+' · 已停控':'Read '+kind+'? Input paused'
      activation=setTimeout(()=>{if(ask===state.ask.id)share.disabled=false},440)
    }else{
      const name=state.mode==='off'?(zh?'剪贴板已关闭':'Clipboard off'):state.automatic?(zh?'同步中':'Syncing'):
        state.mode==='receive'?(zh?'仅接收':'Receive only'):state.mode==='send'?(zh?'仅发送':'Send only'):(zh?'双向':'Two-way')
      status.textContent=name+(state.mode==='off'?'':(zh?' · 发 '+state.reads+' 收 '+state.writes:' · '+state.reads+' out / '+state.writes+' in'))
    }
    status.title=status.textContent
    document.querySelector('kbd').hidden=!!ask
  })
})
