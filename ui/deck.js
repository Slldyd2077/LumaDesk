'use strict'

function createDeck(ui, actions) {
  const $ = id => document.getElementById(id)
  const tr = (en, zh) => ui.lang === 'zh' ? zh : en
  const nodes = new Map()
  let order = [], selected, pending = false
  function makeTile(item) {
    const tile = document.createElement('button')
    tile.type = 'button'
    tile.className = 'tile'
    const preview = document.createElement('video')
    preview.autoplay = preview.muted = preview.playsInline = preview.disablePictureInPicture = true
    preview.setAttribute('aria-hidden','true')
    preview.tabIndex = -1
    const labels = document.createElement('span')
    const device = document.createElement('strong')
    const detail = document.createElement('small')
    labels.append(device, detail)
    const index = document.createElement('kbd')
    const activeMonitor=LumaUI.element('i',undefined,'activeMonitor')
    activeMonitor.append(LumaUI.icon('monitor',24))
    activeMonitor.setAttribute('aria-hidden','true')
    tile.append(preview,activeMonitor,labels,index)
    tile.addEventListener('click', () => {
      if (pending) return
      if (selected === item) actions.resume()
      else actions.select(item)
    })
    return { tile, preview, device, detail, index }
  }
  function labelsFor(tile) {
    const labels = tile.querySelector('span')
    if (!labels.querySelector('em')) labels.append(makeSummary())
    return labels.querySelector('em')
  }
  function makeSummary() { return document.createElement('em') }
  function render(items, active, loading = false) {
    pending = loading
    order = items
    selected = active
    for (const [item, node] of nodes) {
      if (items.includes(item)) continue
      node.preview.srcObject = null
      node.tile.remove()
      nodes.delete(item)
    }
    const multiple = items.length > 1
    $('screens').hidden = !multiple
    $('viewer').classList.toggle('multiple', multiple)
    $('addDevice').hidden = !active?.owner?.multi
    const full=new Set(items.map(i=>i.owner)).size>=4
    $('addDevice').disabled = loading || (full && $('deviceSwitcher').hidden)
    $('extraInvite').disabled = full
    $('editTask').hidden = !active
    $('editTask').disabled = loading
    $('endAll').hidden = new Set(items.map(i => i.owner)).size < 2
    $('screens').setAttribute('aria-busy', String(loading))
    items.forEach((item, i) => {
      if (!nodes.has(item)) {
        const node = makeTile(item)
        nodes.set(item, node)
        $('screens').appendChild(node.tile)
      }
      const { tile, preview, device, detail, index } = nodes.get(item)
      tile.disabled = loading
      tile.setAttribute('aria-pressed', String(item === active))
      tile.dataset.slot = String(item.slot)
      const name = item.owner.label
      LumaUI.update(device,item.task ? name+' · '+item.task : name)
      const screen = tr('Display ', '屏幕 ') + item.slot + (item.label ? ' · '+item.label : '')
      const primary = item.primary ? tr(' · Main',' · 主屏') : ''
      const text = item.task || (item.owner.control ? tr('Control','控制') : tr('View only','仅查看'))
      LumaUI.update(detail,screen+primary)
      const sub = labelsFor(tile)
      LumaUI.update(sub,item.width+'×'+item.height+(item.scale ? ' · '+item.scale+'%' : ''))
      index.hidden = i >= 9
      LumaUI.update(index,String(i+1))
      tile.title = [name,detail.textContent,text,sub.textContent,item.device ? 'Windows DISPLAY'+item.device : '',
        i<9 ? 'F6 → '+(i+1) : ''].filter(Boolean).join(' · ')
      tile.setAttribute('aria-label', tile.title)
      const stream = multiple && item !== active ? item.stream : null
      if (preview.srcObject !== stream) {
        preview.srcObject = stream
        if (stream) preview.play().catch(() => {})
      }
      preview.hidden = item === active
    })
    if (active && multiple) nodes.get(active)?.tile.scrollIntoView({ block:'nearest', inline:'nearest' })
    if (active) {
      const description = [active.owner.label, tr('Display ','屏幕 ') + active.slot, active.label, active.task].filter(Boolean).join(' · ')
      // The title remains readable while remote input stays active. Old
      // peers omit their build; never infer it from feature support.
      const {version,hostVersion,remote}=active.owner
      const peer=remote==='win32'?'Windows':remote==='darwin'?'Mac':tr('Host','被控端')
      const versions=version ? tr('Viewer ','主控 ')+version+' → '+peer+' '+
        (hostVersion||tr('version unavailable','未提供版本')) : ''
      ui.target(description,versions)
    }
  }
  function pause(navigation=false) {
    if (!selected || pending) return false
    ui.releaseFocus(navigation)
    return true
  }
  $('addDevice').onclick = () => {
    if (!pause(true)) return
    $('joinExtra').reset()
    validateInvite()
    $('addDialog').showModal()
    if($('extraInvite').disabled)$('activeDevices').querySelector('button:enabled')?.focus()
    else $('extraInvite').focus()
  }
  function validateInvite() {
    const value = $('extraInvite').value.trim()
    let parsed
    try { parsed = Luma.parse(value) } catch {}
    $('extraConnect').disabled = !parsed || $('extraInvite').disabled
    $('extraInvite').setAttribute('aria-invalid', String(!!value && !parsed))
    $('extraHelp').textContent = parsed
      ? (tr('Connect via ','配对服务 ') + parsed.server +
        (parsed.server === 'wss://0.peerjs.com' ? tr(' · PeerJS sees IPs, temporary IDs and timing.', ' · PeerJS 可见 IP、临时编号和连接时间。') : '') +
        (parsed.server.startsWith('wss:') ? ' · Cloudflare STUN' : ''))
      : value ? tr('This invitation is invalid or expired.', '邀请无效或已过期。') :
        tr('The current computer stays connected in view-only preview.', '现有电脑保持连接，仅显示低帧预览。')
    return !!parsed
  }
  $('extraInvite').oninput = validateInvite
  $('joinExtra').onsubmit = event => {
    event.preventDefault()
    if (!validateInvite()) return
    const link = $('extraInvite').value.trim()
    const task = Surfaces.label($('extraTask').value,24)
    $('addDialog').close()
    $('joinExtra').reset()
    actions.add(link, task)
  }
  $('addDialog').onclose = () => $('joinExtra').reset()
  $('editTask').onclick = () => {
    if (!pause()) return
    $('taskName').value = selected.task || ''
    $('taskDialog').showModal()
    $('taskName').select()
  }
  $('editTaskForm').onsubmit = event => {
    event.preventDefault()
    if (!selected || pending) return
    selected.task = Surfaces.label($('taskName').value,24)
    $('taskDialog').close()
    render(order, selected)
  }
  $('endAll').onclick = actions.endAll
  document.addEventListener('keydown', e => {
    if (!selected || pending || $('viewer').hidden || document.querySelector('dialog[open]') ||
        $('viewer').dataset.feed !== 'local' || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.repeat) return
    let i = order.indexOf(selected)
    if (/^[1-9]$/.test(e.key)) i = Number(e.key) - 1
    else if (e.key === 'ArrowRight') i = (i+1) % order.length
    else if (e.key === 'ArrowLeft') i = (i+order.length-1) % order.length
    else return
    e.preventDefault()
    e.stopPropagation()
    if (order[i] && order[i] !== selected) actions.select(order[i])
  }, true)
  return {
    render,
    open(link) {
      if (!selected || pending || !selected.owner.multi || $('addDevice').disabled) return false
      $('addDevice').click()
      if (!$('addDialog').open) return false
      $('extraInvite').value = link
      validateInvite()
      return true
    }
  }
}
