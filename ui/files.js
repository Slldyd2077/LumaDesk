'use strict'

// The host opts in before capture. File operations use a separate channel
// and are bound to one session. The remote endpoint never sees local paths.
function createFileDesk(ui, api, actions) {
  const $ = id => document.getElementById(id)
  const tr = (en,zh) => ui.lang === 'zh' ? zh : en
  const words = {
    fileName:['Name','名称'],bytes:['Size','大小'],operations:['Actions','操作'],
    confirmed:['verified','已校验'],
    sender:['Send files','发送文件'],receiver:['Receive files','接收文件'],queue:['Queue','队列'],
    authorized:['File transfer','文件收发'],lookup:['File search','文件查找'],locked:['Files · Not enabled','文件 · 未授权'],
    lockedHelp:['To transfer files, the host must choose a folder and allow sending and receiving when approving a new control session. No folder was shared.',
      '本次未共享文件夹。需要收发文件时，请由被控人在新邀请的批准页选择文件夹，勾选「允许发送和接收文件」后允许控制。'],
    pickHint:['Choose one local folder for sending and receiving.','先选择一个本机文件夹，用于发送和接收。'],
    duplicate:['This file is already queued for this destination.','该文件已在发往此目录的队列中。'],
    verify:['SHA-256 receipt','SHA-256 回执'],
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
    reveal:['Show in folder','定位'],send:['Send','发送'],receive:['Receive','接收'],
    open:['Browse','进入'],pause:['Pause','暂停'],resume:['Resume','继续'],cancel:['Cancel','取消'],
    search:['Search','查找'],up:['Up','上一级'],refresh:['Refresh','刷新'],previous:['Previous','上一页'],next:['Next','下一页'],
    here:['This computer','本机'],there:['Remote computer','远端'],choose:['Choose local folder','选择本机文件夹'],
    noMatches:['No matches.','未找到匹配的文件。'],empty:['No visible items.','没有可显示的项目。'],
    revealRequested:['Location requested. Check the selection in the file manager.','已请求定位，请在文件管理器中确认选中项。'],
    input:['File name','文件名'], limit:['Queue full. Clear completed items.','队列已满，请清理结束的任务。']
  }
  const text = key => tr(...(Object.hasOwn(words,key) ? words[key] : words.io))
  const {icon,element:make,describe,update}=LumaUI
  function kind(item) {
    if (item.directory) return 'folder'
    if (/\.(png|jpg|jpeg|webp|svg|gif|heic|tif|bmp)$/i.test(item.relative)) return 'photo'
    if (/\.(zip|exe|dmg|pkg|msi|7z|rar|tar|gz)$/i.test(item.relative)) return 'package'
    return 'file'
  }
  function tool(key,fn,cls='') {
    const glyph=button(key,fn,('iconButton '+cls).trim())
    glyph.replaceChildren(icon(key,16),make('span',text(key),'sr'))
    return describe(glyph,text(key))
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
  const system = os => os === 'win32' ? 'Windows' : os === 'darwin' ? 'Mac' : text('there')
  const endpoint = (s,here) => (here?text('here'):text('there')) + ' · ' + system(here?api.platform:s.remote)
  const flow = (s,send) => {
    const labels=api.platform===s.remote ? [text('here'),text('there')] : [system(api.platform),system(s.remote)]
    return (send?labels:labels.reverse()).join(' → ')
  }
  const final = j => ['complete','failed','canceled'].includes(j.state)
  function identify(s) {
    const f=s.files
    const key=f ? (f.transfer?'authorized':'lookup') : 'locked'
    $('fileActionName').textContent=f?.transfer ? tr('Transfer','收发') : f ? tr('Find','查找') : tr('Files','文件')
    const label=text(key)
    describe($('filesButton'),label+' · '+s.label+tr(' · F6 then F',' · F6 后按 F'))
    $('filesButton').dataset.access=f?.transfer?'transfer':f?'search':'off'
  }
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
    // A missing grant has its own help state. There is no in-session
    // elevation or automatic prompt, even when an agent opens this panel.
    $('filesButton').hidden = !s.control || (!f && !s.observe)
    identify(s)
    $('filesButton').disabled = !!f?.ended
    $('filesButton').removeAttribute('data-pending')
    if (f) schedule(s)
  }
  function detach(s) {
    if (s!==session) return
    s.files?.queue?.pauseAll()
    $('fileDialog').close()
    $('filePanes').replaceChildren()
    $('fileQueue').replaceChildren()
    $('fileTitle').textContent=$('fileInfo').textContent=$('fileMessage').textContent=''
    $('filesButton').hidden=true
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
      const pending=f.queue.jobs.some(j=>!final(j))
      $('filesButton').toggleAttribute('data-pending',pending)
      if (!$('fileDialog').open) return
      const jobs=f.queue.jobs
      const counts={complete:0,failed:0,canceled:0,paused:0}
      for(const j of jobs) if(Object.hasOwn(counts,j.state)) counts[j.state]++
      const {complete:done,failed,canceled,paused}=counts
      $('jumpQueue').disabled=!jobs.length
      update($('jumpQueue'),text('queue')+' · '+jobs.length)
      $('queueEmpty').hidden=!!jobs.length
      const summaryState=failed?'failed':done===jobs.length?'complete':'active'
      if ($('queueSummary').dataset.state!==summaryState) $('queueSummary').dataset.state=summaryState
      const summary=jobs.length?[done+' / '+jobs.length+' '+text('confirmed'),
        failed?failed+' '+text('failed'):'',paused?paused+' '+text('paused'):'',canceled?canceled+' '+text('canceled'):''
      ].filter(Boolean).join(' · '):''
      update($('queueSummary'),summary)
      const queue=$('fileQueue')
      // Reading scroll geometry forces layout. Only do it for new rows;
      // progress updates leave existing rows and the user's position alone.
      const atEnd=jobs.length>f.taskRows.size && queue.scrollHeight-queue.clientHeight-queue.scrollTop<4
      let appended=false
      if(f.taskRows.size && (f.taskRows.size!==jobs.length || !f.taskRows.has(jobs.at(-1)))) {
        const keep=new Set(jobs)
        for (const [job,row] of f.taskRows) {
          if (!keep.has(job)) { row.remove(); f.taskRows.delete(job) }
        }
      }
      for (const job of f.queue.jobs) {
        let row=f.taskRows.get(job)
        if (!row) {
          row=make('li',undefined,'transferRow')
          const detail=make('div',undefined,'jobDetail')
          row.dataset.direction=job.push?'send':'receive'
          const name=text(job.push?'sender':'receiver')+' · '+job.item.relative
          const label=make('b',job.item.relative)
          label.title=name
          const flowIcon=icon(job.push?'arrow':'back',16)
          const direction=make('span',undefined,'jobDirection')
          direction.append(flowIcon,document.createTextNode(text(job.push?'sender':'receiver')))
          const progress=make('progress')
          progress.setAttribute('aria-label',name)
          const destination=make('small',flow(s,job.push)+' · '+job.destination,'jobTarget')
          destination.title=destination.textContent
          const state=make('small',undefined,'jobState')
          state.setAttribute('aria-live','off')
          detail.append(label,progress,state,destination)
          const receipt=make('details',undefined,'jobReceipt')
          receipt.hidden=true
          const receiptLabel=make('summary',text('verify'))
          describe(receiptLabel,text('verify')+' · '+name+' · '+job.destination)
          receipt.append(receiptLabel,make('code'))
          detail.append(receipt)
          row.append(detail,button('pause',()=>job.paused?f.queue.resume(job):f.queue.pause(job),'toggleJob'),
            button('cancel',()=>f.queue.cancel(job),'cancelJob'))
          row.append(direction)
          row.setAttribute('aria-label',name+' · '+job.destination)
          queue.append(row)
          appended=true
          f.taskRows.set(job,row)
        }
        if(row.dataset.phase===job.state && row.received===job.received && row.paused===job.paused) continue
        if(row.dataset.phase!==job.state) row.dataset.phase=job.state
        row.received=job.received
        row.paused=job.paused
        const [detail,pause,cancel]=row.children
        const [,progress,status,,receipt]=detail.children
        if (job.state==='complete' && job.digest && receipt.hidden) {
          receipt.lastChild.textContent=job.digest
          receipt.hidden=false
        }
        progress.max=Math.max(1,job.size)
        progress.value=job.state==='complete'?progress.max:job.received
        const amount=size(job.received)+' / '+size(job.size)
        const ratio=job.size>0 ? Math.floor(100*job.received/job.size) : job.state==='complete'?100:0
        const statusText=ratio+'% · '+amount+' · '+text(job.state)+(job.state==='failed'?' · '+text(job.error):'')
        if (status.textContent!==statusText) {
          status.textContent=statusText
          progress.setAttribute('aria-valuetext',statusText)
        }
        pause.hidden=!['running','paused','queued','starting'].includes(job.state)
        update(pause,text(job.paused?'resume':'pause'))
        cancel.hidden=pause.hidden
        describe(pause,pause.textContent+' · '+row.getAttribute('aria-label'))
        describe(cancel,text('cancel')+' · '+row.getAttribute('aria-label'))
      }
      if (appended && atEnd && !queue.contains(document.activeElement)) queue.scrollTop=queue.scrollHeight
      $('queueTitle').hidden=!f.transfer
      $('clearJobs').hidden=!(done||failed||canceled)
    },70)
  }
  function pane(s,here) {
    const f=s.files, call=here?f.local:f.remote
    const block=make('section',undefined,'filePane')
    block.dataset.side=here?'local':'remote'
    const title=make('h3',endpoint(s,here))
    title.prepend(icon(here?'laptop':'monitor',18))
    block.setAttribute('aria-label',title.textContent)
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
    form.append(icon('search',16),input,search)
    const columns=make('div',undefined,'fileColumns')
    columns.setAttribute('aria-hidden','true')
    columns.append(make('span',text('fileName')),make('span',text('bytes')),make('span',text('operations')))
    const list=make('ul',undefined,'fileList')
    list.setAttribute('aria-label',title.textContent)
    const placeholder=make('div',undefined,'filePlaceholder')
    const emptyText=make('p')
    placeholder.append(icon('folder',24),emptyText)
    placeholder.hidden=true
    const status=make('small')
    status.setAttribute('role','status')
    const footer=make('div',undefined,'filePages')
    const stack=here?(f.localStack ||= []):(f.remoteStack ||= [])
    const up=tool('up',()=>{stack.pop();reset()},'goUp')
    const refresh=tool('refresh',()=>reset(),'refreshList')
    bar.append(up,refresh)
    const prev=tool('previous',()=>load({op:'page',search:state.search,index:state.index-1}))
    const next=tool('next',()=>load({op:'page',search:state.search,index:state.index+1}))
    const pages=make('small')
    footer.append(prev,pages,next)
    const model={block,directory:()=>stack.at(-1)?.id || null,reset,
      path:()=>(here?f.localName:f.root)+(stack.length?' / '+stack.at(-1).relative:''),
      focus:()=>{ input.focus(); input.select() },ready:()=>!!state && !block.hasAttribute('aria-busy')}
    describe(search,text('search')+' · '+title.textContent)
    for(const el of [up,refresh,prev,next]) describe(el,el.title+' · '+title.textContent)
    let state, query=false, serial=0
    function clear() {
      list.replaceChildren()
      footer.hidden=true
      status.textContent=''
      status.classList.remove('invalid')
      placeholder.hidden=true
      state=null
    }
    async function reveal(item) {
      if (!state) return
      const result=await call({op:'reveal',id:item.id,search:state.search})
      if (s!==session || !block.isConnected || !$('fileDialog').open) return
      if (result.error) { status.textContent=text(result.error);return }
      if (!result.requested || result.id!==item.id) { status.textContent=text('invalid');return }
      $('fileDialog').close()
      ui.notice(text('revealRequested'))
    }
    function transfer(item) {
      if (session!==s || !f.token || !f.transfer || f.ended || !block.isConnected || !$('fileDialog').open) return
      const dest = here?f.there:f.here
      if (!model.ready() || !dest.ready()) {
        $('fileMessage').textContent=tr('Wait for both folders to load. Refresh a folder if needed.','请等双方目录加载完成，读取失败时先刷新。')
        return
      }
      if(f.send!==here) markSource(f,here)
      const directory=dest.directory()
      if (f.queue.pending(here,item,directory)) { $('fileMessage').textContent=text('duplicate'); return }
      const ok=f.queue.enqueue(here,item,directory,dest.path())
      $('fileMessage').textContent=ok ? flow(s,here)+' · '+item.relative+' → '+dest.path() : text('limit')
    }
    function display(data) {
      clear()
      if (data.error) {
        status.textContent=text(data.error)
        status.classList.add('invalid')
        return
      }
      if (!Array.isArray(data.rows) || data.rows.length>6) {status.textContent=text('invalid');return}
      state=data
      placeholder.hidden=!!data.total
      if (!data.total) emptyText.textContent=text(query?'noMatches':'empty')
      status.textContent=data.total ? String(data.total)+(query?tr(data.total===1?' match':' matches',' 项结果'):tr(data.total===1?' item':' items',' 项')) : tr('0 items','0 项')
      if (data.partial) status.textContent+=tr(' · Partial results, refine the name',' · 仅显示部分结果，请缩小范围')
      if (data.skipped) status.textContent+=tr(' · Skipped ',' · 已跳过 ')+data.skipped
      for (const item of data.rows) {
        if (typeof item.relative!=='string' || typeof item.id!=='string') continue
        const li=make('li')
        const type=kind(item)
        li.dataset.kind=type
        const detail=make('div',undefined,'fileName')
        const slash=item.relative.lastIndexOf('/')
        const date = Number.isFinite(item.modified) ? new Date(item.modified).toLocaleString(ui.lang==='zh'?'zh-CN':'en-US',
          {year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}) : '—'
        detail.title=item.relative+' · '+date
        const filename=item.relative.slice(slash+1)
        const basename=make('b')
        const dot=filename.lastIndexOf('.')
        if(!item.directory && dot>0 && filename.length-dot<=12){
          const stem=make('span',filename.slice(0,dot))
          stem.dir='auto'
          basename.append(stem,make('span',filename.slice(dot),'suffix'))
        } else {
          basename.dir='auto'
          basename.textContent=filename
        }
        const detailLine=make('small',slash<0?date:item.relative.slice(0,slash+1)+' · '+date)
        detail.append(basename,detailLine)
        const amount=make('span',item.directory?'—':size(item.size),'fileBytes')
        const buttons=make('div',undefined,'rowTools')
        if (item.directory) {
          const open=button('open',()=>{stack.push(item);reset()},'browseItem')
          open.append(icon('next',16))
          buttons.append(describe(open,text('open')+' · '+title.textContent+' · '+item.relative))
        }
        else {
          buttons.append(describe(tool('reveal',()=>reveal(item),'revealItem'),text('reveal')+' · '+title.textContent+' · '+item.relative))
          if (f.transfer) {
            const direction=button(here?'send':'receive',()=>transfer(item),'queueItem')
            direction.disabled=!f.token
            if (!here) direction.prepend(icon('back',16))
            else direction.append(icon('arrow',16))
            direction.dataset.action=here?'send':'receive'
            describe(direction,text(here?'sender':'receiver')+' · '+item.relative+' · '+flow(s,here))
            buttons.append(direction)
          }
        }
        li.append(icon(type,18),detail,amount,buttons)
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
      block.setAttribute('aria-busy','true')
      status.textContent=tr('Loading…','读取中…')
      search.disabled=true
      const data=await call(request)
      if (turn!==serial || session!==s || !block.isConnected) return
      search.disabled=false
      block.removeAttribute('aria-busy')
      display(data)
    }
    function reset() {
      input.value=''
      query=false
      clear()
      up.disabled=!stack.length
      folder.title=folder.textContent=model.path()
      if (f.transfer && f.token && f.send!==here && f.send!==undefined) {
        $('fileMessage').textContent=flow(s,f.send)+' · '+tr('Save in ','保存到 ')+model.path()
      }
      if (f.transfer) return load({op:'list',directory:model.directory()})
    }
    form.onsubmit=event=>{
      event.preventDefault()
      query=!!input.value.trim()
      if (query || !f.transfer) load({op:'find',query:input.value,directory:model.directory()})
      else reset()
    }
    const label=make('div',undefined,'paneHeading')
    label.append(title)
    if (f.transfer && (!here || f.token)) label.append(bar)
    const bottom=make('div',undefined,'paneFooter')
    bottom.append(status,footer)
    block.append(label,folder,form,columns,list,placeholder,bottom)
    if (here && !f.token) {
      const pick=button('choose',async()=>{
        pick.disabled=true
        const response=await api.request('choose-folder',{local:true}).catch(()=>({error:'access'}))
        pick.disabled=false
        if (s!==session || s.closed || !block.isConnected || !$('fileDialog').open || f.ended) {
          if (response.token) api.request('close-folder',response.token)
          return
        }
        if (response.canceled) return
        if (response.error || !response.token) { status.textContent=text('access');return }
        f.token=response.token
        f.localName=response.name
        show(s)
      },'primary chooseLocal')
      const empty=make('div',undefined,'selectFolder')
      pick.prepend(icon('folder',18))
      empty.append(make('p',text('pickHint')),pick,status)
      block.classList.add('needsFolder')
      block.replaceChildren(label,empty)
    }
    return model
  }
  function markSource(f,send) {
    f.send=send
    $('sendFiles').setAttribute('aria-pressed',String(send))
    $('receiveFiles').setAttribute('aria-pressed',String(!send))
    for (const model of [f.here,f.there]) model.block.toggleAttribute('data-source',model===(send?f.here:f.there))
  }
  function chooseDirection(send) {
    const f=session?.files
    if (!f?.transfer || f.ended) return
    markSource(f,send)
    if (!f.token) {
      $('fileMessage').textContent=''
      f.here.block.querySelector('.chooseLocal')?.focus()
      return
    }
    const dest=send?f.there:f.here
    $('fileMessage').textContent=flow(session,send)+' · '+tr('Save in ','保存到 ')+dest.path()
    const source=send?f.here:f.there
    source.focus()
  }
  function show(s) {
    if (!s || s.closed || s!==session || !s.control || $('filesButton').hidden) return
    const f=s.files
    actions.local(true)
    $('fileMessage').textContent=''
    $('filePanes').classList.toggle('dual',!!f?.transfer)
    $('fileActions').hidden=!f?.transfer
    describe($('jumpQueue'),tr('Transfer queue','传输队列'))
    $('fileDialog').querySelector('.fileBody').scrollTop=0
    $('queueDock').hidden=!f?.transfer
    $('queueTitle').hidden=!f?.transfer
    $('queueEmpty').hidden=!!f?.queue.jobs.length
    $('queueSummary').textContent=''
    $('clearJobs').hidden=true
    $('fileTitle').textContent=text(f?.transfer?'authorized':f?'lookup':'locked')+' · '+s.label
    if (!f) {
      $('fileInfo').textContent=text('lockedHelp')
      $('filePanes').replaceChildren()
      $('fileQueue').replaceChildren()
      $('fileDialog').showModal()
      return
    }
    $('fileInfo').textContent=f.transfer?
      tr('No overwrites. Switching displays pauses transfers.',
         '同名文件不覆盖，切屏时暂停传输。'):
      tr('Search only. Show in folder selects a result without opening it.',
         '仅限查找。定位时只选中文件，不打开。')
    $('filePanes').replaceChildren()
    $('fileQueue').replaceChildren()
    f.taskRows.clear()
    if (f.transfer) {
      $('sendFiles').textContent=text('sender')+' · '+flow(s,true)
      $('receiveFiles').textContent=text('receiver')+' · '+flow(s,false)
      $('jumpQueue').textContent=text('queue')+' · '+f.queue.jobs.length
      $('jumpQueue').disabled=!f.queue.jobs.length
      f.here=pane(s,true)
      $('filePanes').append(f.here.block)
      if (f.token) f.here.reset()
    }
    f.there=pane(s,false)
    $('filePanes').append(f.there.block)
    f.there.reset()
    if (!$('fileDialog').open) $('fileDialog').showModal()
    if (f.transfer) chooseDirection(f.send??true)
    else f.there.focus()
    schedule(s)
  }
  $('filesButton').onclick=()=>show(session)
  $('sendFiles').onclick=()=>chooseDirection(true)
  $('receiveFiles').onclick=()=>chooseDirection(false)
  $('jumpQueue').onclick=()=>{
    const queue=$('fileQueue')
    queue.focus()
    const row=queue.querySelector('[data-phase=running],[data-phase=paused]') || queue.lastElementChild
    row?.scrollIntoView({block:'nearest'})
  }
  document.addEventListener('keydown',event=>{
    if (event.code!=='KeyF' || event.repeat || event.ctrlKey || event.altKey || event.shiftKey ||
        event.metaKey || event.isComposing || event.defaultPrevented || $('filesButton').hidden ||
        $('filesButton').disabled || $('viewer').hidden || $('viewer').dataset.feed!=='local' ||
        document.querySelector('dialog[open]') || !$('viewer').contains(document.activeElement)) return
    event.preventDefault()
    show(session)
  })
  $('clearJobs').onclick=()=>{
    session?.files?.queue.clear()
    $('fileMessage').textContent=''
  }
  return {prepare,consume,attach,select,detach,dispose}
}
