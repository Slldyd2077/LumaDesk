'use strict'

// The host opts in before capture. File operations use a separate channel
// and are bound to one session. The remote endpoint never sees local paths.
function createFileDesk(ui, api, actions) {
  const $ = id => document.getElementById(id)
  const tr = (en,zh) => ui.lang === 'zh' ? zh : en
  const words = {
    waiting:['Waiting for the file channel','正在建立文件通道'], denied:['Folder access is off.','本次连接没有文件权限。'],
    offline:['File channel closed.','文件通道已关闭。'],invalid:['Invalid response.','文件响应无效。'],
    query:['Enter part of a file name, without a path or wildcards.','请输入部分文件名，不要包含路径或通配符。'],
    expired:['This selection expired. Refresh the list.','选择已失效，请刷新列表。'],
    changed:['The file or folder changed. Refresh before trying again.','文件或目录已变化，请刷新后重试。'],
    access:['Cannot access this folder. Check permissions.','无法访问目录，请检查权限。'],
    busy:['Another request is in progress. Try again shortly.','正在处理其他请求，请稍后重试。'],
    exists:['A file with this name already exists. Nothing was overwritten.','已存在同名文件，未覆盖。'],
    space:['Not enough space.','目标磁盘空间不足。'], integrity:['Verification failed.','内容校验未通过。'],
    io:['The file could not be read or saved.','文件读取或保存失败。'],
    name:['The filename is not portable. Rename it first.','文件名与目标系统不兼容，请先改名。'],
    timeout:['No response. Check the destination before retrying.','未收到回执，重试前请检查目标目录。'],
    queued:['Queued','等待中'],running:['Transferring','传输中'],starting:['Preparing','准备中'],
    verifying:['Checking SHA-256','正在核对 SHA-256'],complete:['Saved and verified','已保存并校验'],
    failed:['Failed','失败'],canceling:['Canceling','正在取消'],canceled:['Canceled','已取消'],paused:['Paused','已暂停'],
    reveal:['Show in folder','定位'],send:['Send →','发送 →'],receive:['← Receive','← 接收'],
    open:['Browse','进入'],pause:['Pause','暂停'],resume:['Resume','继续'],cancel:['Cancel','取消'],
    search:['Search','查找'],up:['Up','上一级'],refresh:['Refresh','刷新'],previous:['Previous','上一页'],next:['Next','下一页'],
    here:['This computer','本机'],there:['Remote computer','远端'],choose:['Choose local folder','选择本机文件夹'],
    noMatches:['No matches.','未找到匹配的文件。'],empty:['No visible items.','没有可显示的项目。'],
    revealRequested:['Location requested. Check the selection in the file manager.','已请求定位，请在文件管理器中确认选中项。'],
    input:['File name','文件名'], limit:['Queue full. Clear completed items.','队列已满，请清理结束的任务。']
  }
  const text = key => tr(...(Object.hasOwn(words,key) ? words[key] : words.io))
  const make = (kind, value, className) => {
    const el = document.createElement(kind)
    if (value !== undefined) el.textContent = value
    if (className) el.className = className
    return el
  }
  function button(name, onclick, className) {
    const el = make('button',text(name),className)
    el.type = 'button'
    el.onclick = onclick
    return el
  }
  function size(bytes) {
    const unit = bytes >= 1048576 ? 1048576 : bytes >= 1024 ? 1024 : 1
    return (bytes/unit).toFixed(unit===1?0:2)+' '+(unit===1?'B':unit===1024?'KiB':'MiB')
  }
  let approval, session, timer
  function prepare(s) {
    approval = s
    $('folderConsent').hidden = !s.canShareFiles
    $('folderConsent').open = false
    $('chooseRoot').disabled = false
    $('chosenFolder').textContent = ''
    $('folderAccess').hidden = true
    $('transferConsent').checked = false
    $('folderWarning').textContent = ''
  }
  $('chooseRoot').onclick = async () => {
    const s = approval
    if (!s || s.approved || !s.canShareFiles) return
    $('chooseRoot').disabled = true
    const result = await api.request('choose-folder',{requestId:s.requestId}).catch(()=>({error:'access'}))
    if (s !== approval || s.approved || s.closed) return
    $('chooseRoot').disabled = false
    if (result.canceled) return
    $('folderWarning').textContent = result.error ? text(result.error) : ''
    if (!result.error) {
      s.folderToken = result.token
      $('chosenFolder').textContent = result.path
      $('folderAccess').hidden = false
      $('transferConsent').checked = false
    }
  }
  $('removeRoot').onclick = () => {
    if (!approval) return
    if (approval.folderToken) api.request('close-folder',approval.folderToken)
    approval.folderToken = undefined
    prepare(approval)
  }
  function consume(s,control) {
    if (s!==approval) return {}
    const payload = control && s.folderToken ? {folderToken:s.folderToken,allowTransfer:$('transferConsent').checked} : {}
    prepare({canShareFiles:false})
    approval = null
    return payload
  }
  function attach(s) {
    if (!s.folder || !s.control || !s.multi) return
    const f = s.files = { root:s.folder.name, transfer:s.folder.transfer, taskRows:new Map(), ended:false }
    const local = (id,request) => api.request('file-operation',{id,request,
      slot:s.selected?.slot,generation:s.generation}).catch(()=>({error:'io'}))
    f.pipe = Files.channel(s.pc,s.host,request => {
      if (!s.host || s.closed || !s.online || !s.folder) return {error:'denied'}
      if (request.op === 'reveal' && !Surfaces.describesSelection(s,request)) return {error:'expired'}
      return local(s.grant,request)
    },() => {
      f.ended=true
      f.queue?.close()
      if (s.host && !s.closed) api.request('close-folder',s.grant)
      if (session===s) {
        $('filesButton').disabled=true
        $('fileMessage').textContent = text('offline')
      }
    })
    if (s.host) return
    f.remote = request => f.pipe.request({ ...request,slot:s.selected?.slot,generation:s.generation })
    f.local = request => f.token ? local(f.token,request) : Promise.resolve({error:'denied'})
    f.queue = new Files.Queue(f.local,f.remote,()=>schedule(s),()=>{
      const sample=s.history?.samples.at(-1)
      return (s.ordered.bufferedAmount>1024 || sample?.sendQueueMs>35 || sample?.packetLossPct>1 ||
        performance.now()-(s.metrics?.lastProbe||0)<350) ? 1 : 4
    })
  }
  function select(s) {
    session=s
    const f=s.files
    $('filesButton').hidden = !f || !s.control
    $('filesButton').disabled = !!f?.ended
    $('filesButton').removeAttribute('data-pending')
    if (f) schedule(s)
  }
  function detach(s) {
    if (s!==session) return
    s.files?.queue?.pauseAll()
    $('fileDialog').close()
    session=null
    clearTimeout(timer)
    timer=null
  }
  function dispose(s) {
    if (approval===s) { prepare({canShareFiles:false}); approval=null }
    detach(s)
    s.files?.queue?.close()
    s.files?.pipe?.close()
    if (s.files?.token) api.request('close-folder',s.files.token)
  }
  function schedule(s) {
    if (session!==s || timer) return
    timer=setTimeout(() => {
      timer=null
      if (session!==s || !s.files) return
      const f=s.files
      $('filesButton').toggleAttribute('data-pending',f.queue.jobs.some(j=>!['complete','failed','canceled'].includes(j.state)))
      if (!$('fileDialog').open) return
      for (const [job,row] of f.taskRows) {
        if (!f.queue.jobs.includes(job)) { row.remove(); f.taskRows.delete(job) }
      }
      for (const job of f.queue.jobs) {
        let row=f.taskRows.get(job)
        if (!row) {
          row=make('li',undefined,'transferRow')
          const detail=make('div')
          const label=make('b',(job.push?'→ ':'← ')+job.item.relative)
          const progress=make('progress')
          progress.setAttribute('aria-label',job.item.relative)
          detail.append(label,progress,make('small'))
          row.append(detail,button('pause',()=>job.paused?f.queue.resume(job):f.queue.pause(job),'toggleJob'),
            button('cancel',()=>f.queue.cancel(job),'cancelJob'))
          $('fileQueue').append(row)
          f.taskRows.set(job,row)
        }
        row.dataset.phase=job.state
        const [detail,pause,cancel]=row.children
        const [,progress,status]=detail.children
        progress.max=Math.max(1,job.size)
        progress.value=job.state==='complete'?progress.max:job.received
        const amount=size(job.received)+' / '+size(job.size)
        status.textContent=amount+' · '+text(job.state)+(job.state==='failed'?' · '+text(job.error):'')
        pause.hidden=!['running','paused','queued','starting'].includes(job.state)
        pause.textContent=text(job.paused?'resume':'pause')
        cancel.hidden=pause.hidden
      }
      $('queueTitle').hidden=!f.queue.jobs.length
      $('clearJobs').hidden=!f.queue.jobs.some(j=>['complete','failed','canceled'].includes(j.state))
    },70)
  }
  function pane(s,here) {
    const f=s.files, call=here?f.local:f.remote
    const block=make('section',undefined,'filePane')
    block.dataset.side=here?'local':'remote'
    const title=make('h3',text(here?'here':'there'))
    const folder=make('p',undefined,'pathLabel')
    const bar=make('div',undefined,'fileTools')
    const form=make('form',undefined,'fileSearch')
    const input=make('input')
    input.placeholder=text('input')
    input.setAttribute('aria-label',title.textContent+' · '+text('input'))
    input.spellcheck=false
    input.autocomplete='off'
    const search=button('search',null,'submitSearch')
    search.type='submit'
    form.append(input,search)
    const list=make('ul',undefined,'fileList')
    const status=make('small')
    status.setAttribute('role','status')
    const footer=make('div',undefined,'filePages')
    const stack=[]
    const up=button('up',()=>{stack.pop();reset()})
    const refresh=button('refresh',()=>reset())
    bar.append(up,refresh)
    const prev=button('previous',()=>load({op:'page',search:state.search,index:state.index-1}))
    const next=button('next',()=>load({op:'page',search:state.search,index:state.index+1}))
    const pages=make('small')
    footer.append(prev,pages,next)
    const model={block,directory:()=>stack.at(-1)?.id || null,reset}
    let state, query=false, serial=0
    function clear() {
      list.replaceChildren()
      footer.hidden=true
      status.textContent=''
      state=null
    }
    async function reveal(item) {
      if (!state) return
      const result=await call({op:'reveal',id:item.id,search:state.search})
      if (s!==session || !$('fileDialog').open) return
      if (result.error) { status.textContent=text(result.error);return }
      if (!result.requested || result.id!==item.id) { status.textContent=text('invalid');return }
      $('fileDialog').close()
      ui.notice(text('revealRequested'))
    }
    function transfer(item) {
      if (session!==s || !f.token || !f.transfer || f.ended) return
      const dest = here?f.there:f.here
      if (!f.queue.enqueue(here,item,dest.directory())) $('fileMessage').textContent=text('limit')
    }
    function display(data) {
      clear()
      if (data.error) { status.textContent=text(data.error); return }
      if (!Array.isArray(data.rows) || data.rows.length>6) {status.textContent=text('invalid');return}
      state=data
      status.textContent = data.total ? String(data.total)+tr(' matches',' 项') : text(query?'noMatches':'empty')
      if (data.partial) status.textContent+=tr(' · Partial results, refine the name',' · 仅显示部分结果，请缩小范围')
      if (data.skipped) status.textContent+=tr(' · Skipped ',' · 已跳过 ')+data.skipped
      for (const item of data.rows) {
        if (typeof item.relative!=='string' || typeof item.id!=='string') continue
        const li=make('li')
        const detail=make('div')
        detail.append(make('b',item.relative))
        const date = Number.isFinite(item.modified) ? new Date(item.modified).toLocaleString(ui.lang==='zh'?'zh-CN':'en-US') : '—'
        detail.append(make('small',item.directory ? date : size(item.size)+' · '+date))
        const buttons=make('div',undefined,'rowTools')
        if (item.directory) buttons.append(button('open',()=>{stack.push(item);reset()}))
        else {
          buttons.append(button('reveal',()=>reveal(item),'revealItem'))
          if (f.transfer) {
            const direction=button(here?'send':'receive',()=>transfer(item),'queueItem')
            direction.disabled=!f.token
            buttons.append(direction)
          }
        }
        li.append(detail,buttons)
        list.append(li)
      }
      footer.hidden=data.pages<=1
      prev.disabled=data.index<=0
      next.disabled=data.index+1>=data.pages
      pages.textContent=(data.index+1)+' / '+data.pages
      list.scrollTop=0
    }
    async function load(request) {
      const turn=++serial
      status.textContent=tr('Loading…','读取中…')
      search.disabled=true
      const data=await call(request)
      if (turn!==serial || session!==s || !block.isConnected) return
      search.disabled=false
      display(data)
    }
    function reset() {
      input.value=''
      query=false
      clear()
      up.disabled=!stack.length
      folder.textContent=(here?f.localName:f.root)+(stack.length?' / '+stack.at(-1).relative:'')
      if (f.transfer) return load({op:'list',directory:model.directory()})
    }
    form.onsubmit=event=>{
      event.preventDefault()
      query=!!input.value.trim()
      if (query || !f.transfer) load({op:'find',query:input.value,directory:model.directory()})
      else reset()
    }
    block.append(title,folder)
    if (f.transfer) block.append(bar)
    block.append(form,status,list,footer)
    if (here && !f.token) {
      const pick=button('choose',async()=>{
        pick.disabled=true
        const response=await api.request('choose-folder',{local:true}).catch(()=>({error:'access'}))
        pick.disabled=false
        if (s!==session || s.closed) {
          if (response.token) api.request('close-folder',response.token)
          return
        }
        if (response.canceled) return
        if (response.error || !response.token) { status.textContent=text('access');return }
        f.token=response.token
        f.localName=response.name
        show(s)
      },'primary chooseLocal')
      block.replaceChildren(title,pick,status)
    }
    return model
  }
  function show(s) {
    if (!s?.files || s.closed || s!==session) return
    const f=s.files
    actions.local(true)
    $('fileMessage').textContent=''
    $('fileTitle').textContent=(f.transfer?tr('File transfer','文件传输'):tr('Find a file','查找文件'))+' · '+s.label
    $('fileInfo').textContent=f.transfer?
      tr('Send or receive files in the two chosen folders. Existing files are never overwritten. Switching displays pauses the queue.',
         '仅在双方选定的目录间收发文件，不覆盖同名文件。切换目标时队列暂停。'):
      tr('Search by name. Show in folder asks the remote file manager to select a result without opening it.',
         '按文件名查找。定位只请求远端文件管理器选中目标，不打开文件。')
    $('filePanes').replaceChildren()
    $('filePanes').classList.toggle('dual',f.transfer)
    $('fileQueue').replaceChildren()
    f.taskRows.clear()
    if (f.transfer) {
      f.here=pane(s,true)
      $('filePanes').append(f.here.block)
      if (f.token) f.here.reset()
    }
    f.there=pane(s,false)
    $('filePanes').append(f.there.block)
    f.there.reset()
    if (!$('fileDialog').open) $('fileDialog').showModal()
    schedule(s)
  }
  $('filesButton').onclick=()=>show(session)
  $('clearJobs').onclick=()=>session?.files?.queue.clear()
  return {prepare,consume,attach,select,detach,dispose}
}
