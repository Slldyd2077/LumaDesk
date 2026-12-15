'use strict'

// Only one small page of receipts is mounted. Keep focus, expanded digests
// and conflict edits in place while the current transfer reports progress.
function transferView({text,flow,size,button,here,localMessage,redraw}){
  const {element:make,icon,update,describe}=LumaUI
  const $=id=>document.getElementById(id)
  const pageSize=32
  const q=$('fileQueue')
  const toolbar=$('batchTools')
  const commands={}
  for(const [id,symbol] of [['pauseAll','pause'],['resumeAll','play'],['cancelAll','close']]){
    const item=button(id,()=>here()?.files?.queue[id](),'quiet')
    item.id=id
    item.prepend(icon(symbol,16))
    toolbar.append(item)
    commands[id]=item
  }
  for(const [id,step] of [['queuePrev',-1],['queueNext',1]]){
    const el=$(id)
    el.onclick=()=>{
      const s=here()
      if(!s?.files)return
      s.files.queuePage+=step
      q.scrollTop=0
      redraw(s)
    }
  }
  function label(el,action,job){
    const target=job.item.relative+' → '+job.destination+' · #'+job.job
    return describe(el,text(action)+' · '+target)
  }
  function resolution(row,s,job){
    const box=make('form',undefined,'jobConflict')
    const pick=make('select')
    describe(pick,text('conflict')+' · '+job.item.relative+' · #'+job.job)
    const choices=['skip','keep','rename']
    if(!job.push && s.trusted?.origin!=='agent')choices.push('replace')
    for(const k of choices)pick.add(new Option(text(k),k))
    const edit=make('input')
    edit.value=job.item.relative.split('/').at(-1)
    edit.autocomplete='off'
    edit.spellcheck=false
    edit.hidden=true
    describe(edit,text('rename')+' · '+job.item.relative+' · #'+job.job)
    const apply=label(button('apply',null,'applyConflict'),'apply',job)
    apply.type='submit'
    pick.onchange=()=>{
      edit.hidden=pick.value!=='rename'
      if(!edit.hidden){edit.focus();edit.select()}
      apply.textContent=text(pick.value==='replace'?'review':'apply')
      label(apply,pick.value==='replace'?'review':'apply',job)
    }
    box.append(pick,edit,apply)
    box.onsubmit=ev=>{
      ev.preventDefault()
      if(s!==here()||!row.isConnected||job.state!=='failed')return
      if(!s.files.queue.retry(job,pick.value,edit.value)){
        localMessage(text('name'))
        return
      }
      box.remove()
      q.focus({preventScroll:true})
    }
    return box
  }
  function makeRow(s,job){
    const f=s.files
    const row=make('li',undefined,'transferRow')
    row.dataset.direction=job.push?'send':'receive'
    row.dataset.job=job.job
    const name=text(job.push?'sender':'receiver')+' · '+job.item.relative
    const direction=make('span',undefined,'jobDirection')
    direction.append(icon(job.push?'arrow':'back',16),document.createTextNode(text(job.push?'send':'receive')))
    const detail=make('div',undefined,'jobDetail')
    const title=make('b',job.item.relative)
    title.title=name
    const progress=make('progress')
    progress.setAttribute('aria-label',name+' · #'+job.job)
    const destination=make('small',undefined,'jobTarget')
    const state=make('small',undefined,'jobState')
    state.setAttribute('aria-live','off')
    const receipt=make('details',undefined,'jobReceipt')
    receipt.hidden=true
    const receiptLabel=make('summary',text('verify'))
    describe(receiptLabel,text('verify')+' · '+name+' · '+job.destination+' · #'+job.job)
    receipt.append(receiptLabel,make('code'))
    detail.append(title,progress,state,destination,receipt)
    const pause=button('pause',()=>job.paused?f.queue.resume(job):f.queue.pause(job),'toggleJob')
    const cancel=label(button('cancel',()=>f.queue.cancel(job),'cancelJob'),'cancel',job)
    const retry=label(button('retry',()=>{
      if(!f.queue.retry(job))localMessage(text(job.parent&&!job.parent.folder?'parent':'duplicate'))
    },'retryJob'),'retry',job)
    const reveal=label(button('reveal',async()=>{
      if(!job.savedId || here()!==s || f.ended)return
      reveal.disabled=true
      const result=await (job.push?f.remote:f.local)({op:'showSaved',id:job.savedId})
      if(here()!==s || !row.isConnected)return
      reveal.disabled=false
      if(!result.requested||result.id!==job.savedId)return localMessage(text(result.error||'invalid'))
      localMessage(text('revealRequested'))
    },'revealSaved'),'reveal',job)
    row.append(detail,pause,cancel,direction,retry,reveal)
    row.setAttribute('aria-label',name+' · '+job.destination+' · #'+job.job)
    return {row,pause,cancel,progress,receipt,status:state,destination,retry,reveal}
  }
  function refresh(record,s,job){
    const {row,pause,cancel,progress,receipt,status,destination,retry,reveal}=record
    if(row.dataset.phase===job.state&&record.received===job.received&&record.paused===job.paused)return
    if(row.dataset.phase!==job.state)row.dataset.phase=job.state
    record.received=job.received
    record.paused=job.paused
    const complete=job.state==='complete'
    const failed=job.state==='failed'
    const conflict=failed && job.error==='exists' && !job.item.directory && (s.files.extended||!job.push)
    if(complete&&job.digest&&receipt.hidden){
      receipt.lastElementChild.textContent=job.digest
      receipt.hidden=false
    }
    progress.hidden=job.item.directory || failed || job.state==='skipped'
    progress.max=Math.max(1,job.size)
    progress.value=complete?progress.max:job.received
    const ratio=job.size?Math.floor(100*job.received/job.size):complete?100:0
    const fields=[text(job.state)]
    if(failed)fields.push(text(job.error))
    if(!job.item.directory&&!failed&&job.state!=='skipped'){
      fields.unshift(ratio+'%',size(job.received)+' / '+size(job.size))
      if(job.state==='running' && job.speed>0){
        const seconds=Math.ceil((job.size-job.received)/job.speed)
        fields.push(size(job.speed)+'/s',text('eta')+' '+(seconds>90?Math.ceil(seconds/60)+' min':seconds+' s'))
      }
    }
    if(job.skipped)fields.push(text('skipped')+' '+job.skipped)
    const statusText=fields.join(' · ')
    if(status.textContent!==statusText){
      update(status,statusText)
      progress.setAttribute('aria-valuetext',statusText)
      status.title=statusText
    }
    const target=[flow(s,job.push),job.destination+(job.actualName?' / '+job.actualName:''),
      job.resumed?text('fromOffset')+' '+size(job.resumed):'',
      job.previous?text('original')+' '+job.previous:''].filter(Boolean).join(' · ')
    if(destination.textContent!==target){update(destination,target);destination.title=target}
    pause.hidden=!['running','paused','queued','starting'].includes(job.state)
    const k=job.paused?'resume':'pause'
    update(pause,text(k));label(pause,k,job)
    cancel.hidden=pause.hidden
    retry.hidden=!failed||conflict
    reveal.hidden=!complete || !job.savedId
    if(conflict && !row.querySelector('.jobConflict'))row.append(resolution(row,s,job))
    if(!conflict)row.querySelector('.jobConflict')?.remove()
  }
  function render(s){
    const f=s.files,jobs=f.queue.jobs
    const counts={complete:0,failed:0,canceled:0,paused:0,folder:0,skipped:0}
    let idle=true,pending=false,skippedEntries=0
    for(const job of jobs){
      if(Object.hasOwn(counts,job.state))counts[job.state]++
      if(!Files.terminal(job))pending=true
      if(['running','queued','starting'].includes(job.state))idle=false
      skippedEntries+=job.skipped||0
    }
    $('filesButton').toggleAttribute('data-pending',pending)
    if(!$('fileDialog').open)return
    const {complete,failed,canceled,paused,folder,skipped}=counts
    $('jumpQueue').disabled=!jobs.length
    update($('jumpQueue'),text('queue')+' · '+jobs.length)
    $('jumpQueue').dataset.attention=failed?'failed':'none'
    $('jumpQueue').title=failed?text('locateFailure'):text('queue')
    $('queueEmpty').hidden=!!jobs.length
    const state=failed?'failed':skipped||skippedEntries?'partial':complete+folder===jobs.length?'complete':'active'
    if($('queueSummary').dataset.state!==state)$('queueSummary').dataset.state=state
    const parts=[]
    if(jobs.length){
      if(jobs.length>folder)parts.push(complete+' / '+(jobs.length-folder)+' '+text('confirmed'))
      if(folder)parts.push(folder+' '+text('directories'))
      for(const key of ['failed','paused','canceled','skipped']){
        const n=counts[key]+(key==='skipped'?skippedEntries:0)
        if(n)parts.push(n+' '+text(key))
      }
    }
    update($('queueSummary'),parts.join(' · '))
    for(const [name,el] of Object.entries(commands)){
      if(el.lastChild?.nodeType===3 && el.lastChild.nodeValue!==text(name))el.lastChild.nodeValue=text(name)
      describe(el,text(name))
    }
    commands.pauseAll.disabled=idle
    commands.resumeAll.disabled=!paused
    commands.cancelAll.disabled=idle&&!paused
    const total=Math.ceil(jobs.length/pageSize)
    const page=f.queuePage=Math.max(0,Math.min((f.queuePage||0),total-1))
    $('queuePages').hidden=total<=1
    if(total>1){
      describe($('queuePrev'),text('previous')+' · '+text('queue'))
      describe($('queueNext'),text('next')+' · '+text('queue'))
      $('queuePrev').disabled=page===0
      $('queueNext').disabled=page===total-1
      update($('queuePage'),(page+1)+' / '+total)
    }
    const rows=jobs.slice(page*pageSize,(page+1)*pageSize)
    const atEnd=f.taskRows.size>0 && rows.length===f.taskRows.size+1 &&
      !rows.some(j=>j.state==='failed') && q.scrollHeight-q.clientHeight-q.scrollTop<4
    let appended=false
    const keep=new Set(rows)
    for(const [job,record] of f.taskRows)if(!keep.has(job)){record.row.remove();f.taskRows.delete(job)}
    for(const job of rows){
      let record=f.taskRows.get(job)
      if(!record){
        record=makeRow(s,job)
        q.append(record.row)
        appended=true
        f.taskRows.set(job,record)
      }
      refresh(record,s,job)
    }
    if(appended&&atEnd&&!q.contains(document.activeElement))q.scrollTop=q.scrollHeight
    $('queueTitle').hidden=!f.transfer
    $('clearJobs').hidden=false
    $('clearJobs').disabled=!(complete||failed||canceled||folder||skipped)
  }
  function jump(s){
    const f=s?.files
    if(!f?.queue.jobs.length)return
    const jobs=f.queue.jobs
    const target=jobs.find(j=>j.state==='failed')||f.queue.current||jobs.find(j=>j.paused)||jobs.at(-1)
    f.queuePage=Math.floor(jobs.indexOf(target)/pageSize)
    render(s)
    const item=f.taskRows.get(target)?.row
    const conflict=item?.querySelector('.jobConflict select')
    ;(conflict||q).focus({preventScroll:true})
    item?.scrollIntoView({block:'nearest'})
  }
  return {render,jump}
}
