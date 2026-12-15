'use strict'

// The host opts in before capture. File operations use a separate channel
// and are bound to one session. The remote endpoint never sees local paths.
function createFileDesk(ui, api, actions) {
  const $ = id => document.getElementById(id)
  const tr = (en,zh) => ui.lang === 'zh' ? zh : en
  const words = {
    locateFailure:['Go to the first failed item','定位首个失败项'],retry:['Retry','重试'],skip:['Skip','跳过'],keep:['Keep both','保留两个'],rename:['Rename','重命名'],
    replace:['Replace locally…','替换本机文件…'],review:['Review…','核对…'],apply:['Apply','应用'],conflict:['Name conflict','同名冲突'],
    skipped:['Skipped','已跳过'],folder:['Folder ready','目录已就绪'],directories:['folders','个目录'],
    backup:['Check the destination for a preserved original.','请在目标目录核对保留的原件。'],
    original:['Original','原件'],fromOffset:['Resumed at','续传起点'],eta:['about','约'],
    parent:['Complete the parent folder first.','请先完成上级目录传输。'],declined:['Replacement canceled.','已取消替换。'],
    localOnly:['To replace a file, receive it on that computer.','请在接收端本机发起接收并确认替换。'],
    pauseAll:['Pause all','全部暂停'],resumeAll:['Resume all','全部继续'],cancelAll:['Cancel all','全部取消'],
    sort:['Sort by','排序方式'],modified:['Modified','修改时间'],type:['Type','类型'],select:['Select','选择'],
    page:['Select this page','选择本页'],selection:['Transfer selected','传输所选'],drop:['Drop into the other folder. Only items in your chosen folder can be sent.','请拖到另一栏。只可发送本机所选目录内的项目。'],
    partial:['Some items could not be added.','部分项目未加入队列。'],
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
    input:['File name','文件名'], limit:['Limit reached. Use smaller batches or clear finished items.','已达上限，请拆分批次或清理已结束的任务。']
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
    if(bytes>=1073741824)return (bytes/1073741824).toFixed(2)+' GiB'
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
  const queueView=transferView({text,flow,size,button,here:()=>session,redraw:schedule,
    localMessage:message=>{$('fileMessage').textContent=message}})
  let drag
  function selected(f){
    const source=f.send?f.here:f.there
    const n=source?.selection.size||0
    const el=$('transferSelected')
    const key=f.send?'send':'receive'
    el.disabled=!n||!f.token||!!f.ended
    update(el,n?text(key)+' · '+n:text('selection'))
    describe(el,text('selection')+' · '+text(key)+' · '+n)
  }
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
    f.session=s.trusted?.id
    f.extended=s.fileVersion===2
    const local = (id,request) => api.request('file-operation',{id,request,session:f.session,
      slot:s.selected?.slot,generation:s.generation}).catch(()=>({error:'io'}))
    f.pipe = Files.channel(s.pc,s.host,request => {
      if (!s.host || s.closed || s.recovering || !s.online || !s.folder) return {error:'denied'}
      if ((f.extended||['reveal','showSaved'].includes(request.op)) && request.op!=='abort' && !Surfaces.describesSelection(s,request)) return {error:'expired'}
      return local(s.grant,request)
    },() => {
      const interrupted=f.interrupted??!s.closed
      f.ended=true
      f.queue?.close(interrupted)
      const token=s.host?s.grant:f.token
      if(token)api.request('close-folder',interrupted?{token,interrupted}:token).catch(()=>{})
      if (session===s) {
        $('filesButton').disabled=true
        $('fileMessage').textContent = text('offline')
      }
    })
    if (s.host) return
    f.remote = request => f.pipe.request({ ...request,version:s.fileVersion,slot:s.selected?.slot,generation:s.generation })
    f.local = request => f.token ? local(f.token,request) : Promise.resolve({error:'denied'})
    f.queue = new Files.Queue(f.local,f.remote,()=>schedule(s),()=>{
      const sample=s.history?.samples.at(-1)
      return (s.ordered.bufferedAmount>1024 || sample?.sendQueueMs>35 || sample?.packetLossPct>1 ||
        performance.now()-(s.metrics?.lastProbe||0)<350) ? 1 : 6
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
    drag=null
    clearTimeout(timer)
    timer=null
  }
  function interrupt(s){
    const f=s.files
    if(!f||f.ended)return
    f.interrupted=true
    f.pipe.close()
  }
  function dispose(s,interrupted=false) {
    if (approval===s) { prepare({canShareFiles:false}); approval=null }
    detach(s)
    if(s.files&&!s.files.ended){s.files.interrupted=interrupted;s.files.pipe.close()}
  }
  function schedule(s) {
    if (session!==s || timer) return
    timer=setTimeout(() => {
      timer=null
      if (session!==s || !s.files) return
      const f=s.files
      queueView.render(s)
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
    const selection=new Map()
    const rich=f.transfer && f.extended
    const sort=make('select',undefined,'fileSort')
    const all=button('page',()=>markPage(),'markPage quiet')
    const titleName=make('span',text('fileName'))
    if(rich){
      block.classList.add('rich')
      all.setAttribute('role','checkbox')
      all.setAttribute('aria-checked','false')
      all.replaceChildren(icon('check',16))
      all.disabled=true
      describe(all,text('page')+' · '+title.textContent)
      describe(sort,text('sort')+' · '+title.textContent)
      for(const [key,word] of [['name','fileName'],['modified','modified'],['type','type'],['size','bytes']]){
        for(const suffix of ['+','-'])sort.add(new Option(text(word)+(suffix==='+'?' ↑':' ↓'),key+suffix))
      }
      sort.onchange=()=>listing()
      columns.append(all,sort)
    }else columns.append(titleName)
    columns.append(make('span',text('bytes')),make('span',text('operations')))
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
    const model={block,selection,transferBatch,clearSelection,directory:()=>stack.at(-1)?.id || null,reset,
      path:()=>(here?f.localName:f.root)+(stack.length?' / '+stack.at(-1).relative:''),
      focus:()=>{ input.focus(); input.select() },ready:()=>!!state && !block.hasAttribute('aria-busy')}
    describe(search,text('search')+' · '+title.textContent)
    for(const el of [up,refresh,prev,next]) describe(el,el.title+' · '+title.textContent)
    let state, query=false, serial=0
    function paintChecks(){
      if(!rich)return
      let n=0
      const checks=list.querySelectorAll('.markItem')
      for(const check of checks){
        const on=selection.has(check.dataset.path)
        check.setAttribute('aria-checked',String(on))
        check.closest('li').classList.toggle('marked',on)
        n+=Number(on)
      }
      all.disabled=!checks.length||!f.token
      all.setAttribute('aria-checked',n && n!==checks.length?'mixed':String(!!n))
      selected(f)
    }
    function clearSelection(){
      if(!selection.size)return
      selection.clear()
      paintChecks()
    }
    function markPage(){
      if(!state||!f.token||!model.ready())return
      const remove=all.getAttribute('aria-checked')==='true'
      for(const el of list.querySelectorAll('.markItem')){
        if(remove)selection.delete(el.dataset.path)
        else if(selection.size<100)selection.set(el.dataset.path,el.fileItem)
      }
      markSource(f,here)
      paintChecks()
    }
    function mark(item){
      if(!f.token||!model.ready())return
      if(selection.has(item.relative))selection.delete(item.relative)
      else if(selection.size>=100)return $('fileMessage').textContent=text('limit')
      else selection.set(item.relative,item)
      markSource(f,here)
      paintChecks()
    }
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
    function transfer(item){return transferBatch([item])}
    function transferBatch(items=Array.from(selection.values())){
      if(!items.length)return
      if (session!==s || !f.token || !f.transfer || f.ended || !block.isConnected || !$('fileDialog').open) return
      const dest = here?f.there:f.here
      if (!model.ready() || !dest.ready()) {
        $('fileMessage').textContent=tr('Wait for both folders to load. Refresh a folder if needed.','请等双方目录加载完成，读取失败时先刷新。')
        return
      }
      if(f.send!==here) markSource(f,here)
      const directory=dest.directory()
      const unique=items.filter(item=>!f.queue.pending(here,item,directory))
      if(!unique.length){$('fileMessage').textContent=text('duplicate');return}
      const n=f.queue.batch(here,unique,directory,dest.path())
      $('fileMessage').textContent=!n?text('limit'):n!==items.length?text('partial'):
        flow(s,here)+' · '+(n===1?items[0].relative:n+tr(' items',' 项'))+' → '+dest.path()
      if(n)for(const item of unique)selection.delete(item.relative)
      paintChecks()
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
        if(rich){
          const check=button('select',()=>mark(item),'markItem quiet')
          check.setAttribute('role','checkbox')
          check.disabled=!f.token
          check.dataset.path=item.relative
          check.fileItem=item
          describe(check,text('select')+' · '+title.textContent+' · '+item.relative)
          check.replaceChildren(icon('check',16))
          li.append(check)
          if(f.token){
            li.draggable=true
            li.ondragstart=e=>{
              if(!model.ready()||!e.dataTransfer)return e.preventDefault()
              drag={s,here,items:selection.has(item.relative)?[...selection.values()]:[item],model}
              e.dataTransfer.effectAllowed='copy'
              e.dataTransfer.setData('application/x-lumadesk-selection','1')
            }
            li.ondragend=()=>{drag=null;for(const pane of $('filePanes').children)pane.removeAttribute('data-drop')}
          }
        }
        li.append(icon(type,18),detail,amount,buttons)
        list.append(li)
      }
      paintChecks()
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
      const data=await call({...request,...(rich?{sort:sort.value.slice(0,-1),descending:sort.value.endsWith('-')}:{})})
      if (turn!==serial || session!==s || !block.isConnected) return
      search.disabled=false
      block.removeAttribute('aria-busy')
      display(data)
    }
    function reset() {
      clearSelection()
      input.value=''
      query=false
      clear()
      up.disabled=!stack.length
      folder.title=folder.textContent=model.path()
      if (f.transfer && f.token && f.send!==here && f.send!==undefined) {
        $('fileMessage').textContent=flow(s,f.send)+' · '+tr('Save in ','保存到 ')+model.path()
      }
      if(f.transfer)return listing()
    }
    function listing(){
      query=!!input.value.trim()
      if(query||!f.transfer)return load({op:'find',query:input.value,directory:model.directory()})
      return load({op:'list',directory:model.directory()})
    }
    form.onsubmit=event=>{event.preventDefault();clearSelection();listing()}
    if(rich&&f.token){
      block.ondragover=e=>{
        e.preventDefault()
        const allow=drag ? drag.s===s && drag.here!==here : !here && e.dataTransfer.types.includes('Files')
        e.dataTransfer.dropEffect=allow?'copy':'none'
        block.toggleAttribute('data-drop',allow)
      }
      block.ondragleave=e=>{if(!block.contains(e.relatedTarget))block.removeAttribute('data-drop')}
      block.ondrop=async e=>{
        e.preventDefault()
        block.removeAttribute('data-drop')
        const active=drag
        drag=null
        if(session!==s||!model.ready()||!block.isConnected||!$('fileDialog').open)return
        if(active?.s===s && active.here!==here)return active.model.transferBatch(active.items)
        if(here||!e.isTrusted||!api.dropFiles||!e.dataTransfer.files.length)return $('fileMessage').textContent=text('drop')
        const target=model.directory()
        const result=await api.dropFiles(f.token,f.session,Array.from(e.dataTransfer.files)).catch(()=>null)
        if(session!==s || !block.isConnected || !$('fileDialog').open || target!==model.directory())return
        if(!result?.rows?.length)return $('fileMessage').textContent=text('drop')
        f.here.transferBatch(result.rows)
      }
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
        const response=await api.request('choose-folder',{local:true,session:f.session}).catch(()=>({error:'access'}))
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
    if(f.extended)selected(f)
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
    $('transferSelected').hidden=!f?.extended
    describe($('jumpQueue'),tr('Transfer queue','传输队列'))
    $('fileDialog').querySelector('.fileBody').scrollTop=0
    $('queueDock').hidden=!f?.transfer
    $('queueTitle').hidden=!f?.transfer
    $('queueEmpty').hidden=!!f?.queue.jobs.length
    $('queueSummary').textContent=''
    $('clearJobs').hidden=false
    $('clearJobs').disabled=true
    $('fileTitle').textContent=text(f?.transfer?'authorized':f?'lookup':'locked')+' · '+s.label
    if (!f) {
      $('fileInfo').textContent=text('lockedHelp')
      $('filePanes').replaceChildren()
      $('fileQueue').replaceChildren()
      $('fileDialog').showModal()
      return
    }
    $('fileInfo').textContent=f.transfer?
      tr('Existing files are kept. Switching displays pauses transfers.',
         '保留同名原件，切屏时暂停传输。'):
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
  for(const type of ['dragover','drop'])document.addEventListener(type,e=>{
    if(e.dataTransfer?.types?.includes('Files'))e.preventDefault()
  })
  $('filesButton').onclick=()=>show(session)
  $('sendFiles').onclick=()=>chooseDirection(true)
  $('receiveFiles').onclick=()=>chooseDirection(false)
  $('transferSelected').onclick=()=>{
    const f=session?.files
    if(f?.extended&&f.transfer)(f.send?f.here:f.there)?.transferBatch()
  }
  $('jumpQueue').onclick=()=>queueView.jump(session)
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
  // Tool references are scoped to the selected session and origin. A
  // command can never supply an OS path, pick a folder or replace a file.
  async function agentTransfer(s,{name,args,client,guarded:mustClaim,claim},valid){
    const f=s.files
    if(!f || f.ended || s!==session || !valid())return {error:'expired'}
    const guarded=item=>item && item.client===client && item.slot===args.display &&
      item.generation===args.generation && item.epoch===s.controllerEpoch
    const tag=()=>({client,slot:args.display,generation:args.generation,epoch:s.controllerEpoch})
    if(name==='find_file'){
      const local=args.side==='local'
      if(local&&!f.token)return {error:'folder'}
      const query=local?f.local:f.remote
      if(mustClaim && (!await claim()||!valid()))return {error:'canceled'}
      const first=await query({op:'find',query:args.query})
      if(first.error)return {error:first.error}
      const hits=[]
      if(!Number.isInteger(first.pages)||first.pages<0||first.pages>20)return {error:'invalid'}
      f.toolItems||=new Map()
      for(let index=0;index<first.pages;index++){
        if(!valid())return {error:'switched'}
        if(index && mustClaim && (!await claim()||!valid()))return {error:'canceled'}
        const page=index?await query({op:'page',search:first.search,index}):first
        if(!valid())return {error:'switched'}
        if(page.error)return {error:page.error}
        if(page.search!==first.search||page.index!==index||!Array.isArray(page.rows)||page.rows.length>6)
          return {error:'invalid'}
        for(const item of page.rows){
          const {relative,size,modified,id}=item
          if(item.directory || typeof relative!=='string' || relative.length>1500 || !relative.isWellFormed() ||
            relative.split('/').some(v=>!v||v.startsWith('.'))||/[\p{Cc}\p{Cf}\\:]/u.test(relative)||
            typeof id!=='string'||id.length>88||!Number.isSafeInteger(size)||size<0||!Number.isFinite(modified))continue
          const fileId=Luma.random(16)
          while(f.toolItems.size>=256)f.toolItems.delete(f.toolItems.keys().next().value)
          f.toolItems.set(fileId,{...tag(),item:{id,relative,size,modified},local,until:performance.now()+120000})
          hits.push({fileId,relative,size,modified})
        }
      }
      if(!valid())return {error:'switched'}
      return {side:args.side,matches:hits,partial:first.partial===true||hits.length!==first.total,
        result:hits.length===0?'no_match':hits.length===1?'one_match':'choose_exact_path'}
    }
    if(!f.transfer||!f.token)return {error:'folder'}
    const queue=f.queue
    function status(job){
      const verified=job.state==='complete' && !!job.digest
      return {transferId:job.transferId,direction:job.push?'send':'receive',state:job.state,
        relative:job.item.relative,destination:job.destination,received:job.received,size:job.size,
        verified,sha256:verified?job.digest:null,errorCode:job.error?String(job.error).slice(0,40):null}
    }
    if(name!=='get_transfer_status' && mustClaim && (!await claim()||!valid()))return {error:'canceled'}
    if(name==='send_file'||name==='receive_file'){
      const item=f.toolItems?.get(args.fileId),push=name==='send_file'
      if(!guarded(item)||item.local!==push||performance.now()>=item.until)return {error:'changed'}
      if(queue.pending(push,item.item,null))return {error:'duplicate'}
      if(!valid())return {error:'canceled'}
      if(!queue.enqueue(push,item.item,null,push?f.root:f.localName))return {error:'limit'}
      f.toolItems.delete(args.fileId)
      const job=queue.jobs.at(-1)
      job.transferId=Luma.random(16)
      job.agentClient=client
      job.agentDisplay=args.display
      schedule(s)
      return status(job)
    }
    const job=queue.jobs.find(j=>j.transferId===args.transferId&&j.agentClient===client&&j.agentDisplay===args.display)
    if(!job)return {error:'missing'}
    if(name==='get_transfer_status')return status(job)
    if(Files.terminal(job)||job.state==='verifying')return {error:'changed'}
    if(!valid())return {error:'canceled'}
    if(name==='pause_transfer')queue.pause(job)
    else if(name==='resume_transfer'){
      if(job.state!=='paused')return {error:'changed'}
      queue.resume(job)
    }else if(name==='cancel_transfer')queue.cancel(job)
    else return {error:'denied'}
    return status(job)
  }
  return {prepare,consume,attach,select,detach,dispose,interrupt,tool:agentTransfer}
}
