'use strict'

// Memory only. Each record grants one *request for approval*, never access.
// Neither the invite nor the peer's name goes to storage or the clipboard.
function returnRequests({ now = Date.now, ttl = 300000 } = {}) {
  const records = new Map()
  let seq = 0
  function expire() {
    for (const [key,item] of records) if (now() >= item.expiresAt) records.delete(key)
  }
  function add({secret,server,label}) {
    expire()
    if (!/^[a-zA-Z0-9_-]{43}$/.test(secret)) throw Error('Request key')
    if (records.size >= 4) records.delete(records.keys().next().value)
    const key = ++seq
    records.set(key,{secret,server,label,expiresAt:now()+ttl})
    return key
  }
  function take(key) {
    expire()
    const item = records.get(key)
    records.delete(key)
    return item
  }
  function list() {
    expire()
    return Array.from(records,([key,item]) => ({key,label:item.label,expiresAt:item.expiresAt}))
  }
  return { add, take, list, forget:key=>records.delete(key), clear:()=>records.clear() }
}

function recentControls(ui, actions) {
  const records = returnRequests()
  const $ = id => document.getElementById(id)
  const tr = (en,zh) => ui.lang === 'zh' ? zh : en
  const nodes = new Map()
  let timer
  function sync() {
    const rows = records.list()
    $('recent').hidden = rows.length === 0
    for (const [id, el] of nodes) {
      if (rows.some(row=>row.key===id)) continue
      el.remove()
      nodes.delete(id)
    }
    for (const row of rows) {
      if (!nodes.has(row.key)) {
        const el = document.createElement('div')
        const name = document.createElement('strong')
        const time = document.createElement('time')
        const ask = document.createElement('button')
        const forget = document.createElement('button')
        name.textContent = row.label
        name.title = row.label
        ask.className='primary requestAgain'
        forget.className='quiet forget'
        ask.onclick = () => {
          const request = records.take(row.key)
          sync()
          if (request) actions.request(request)
        }
        forget.onclick = () => { records.forget(row.key); sync() }
        el.append(name,time,ask,forget)
        nodes.set(row.key,el)
        $('recentRows').append(el)
      }
      const [,time,ask,forget]=nodes.get(row.key).children
      const seconds = Math.max(0,Math.ceil((row.expiresAt-Date.now())/1000))
      time.textContent = Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
      LumaUI.update(ask,tr('Request again','请求重连'))
      LumaUI.update(forget,tr('Forget','移除'))
      for(const button of [ask,forget]) {
        LumaUI.describe(button,[button.textContent,row.label,'#'+row.key].join(' · '))
      }
    }
    if (!rows.length) { clearInterval(timer); timer=null }
    else if (!timer) timer=setInterval(sync,1000)
  }
  return {
    offer(s) {
      if (!s.ticket || s.host || !s.online) return
      records.add({secret:s.ticket,server:s.server,label:s.label})
      sync()
    },
    clear() { records.clear(); sync() }
  }
}
if (typeof module !== 'undefined') module.exports = {returnRequests}
