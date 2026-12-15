'use strict'

// A separate, bounded channel. No clipboard data or digest is exposed to
// diagnostics, the device list, session history, notices or application logs.
function createExchange(ui,api,current){
  const $=id=>document.getElementById(id)
  const {element,update,describe}=LumaUI
  const texts={
    clipboard:['Clipboard','剪贴板'],send:['Send once','发送一次'],get:['Receive once','接收一次'],
    permission:['Clipboard direction not allowed','未授权此方向的剪贴板操作'],
    kind:['Clipboard format','剪贴板格式'],image:['Image','图片'],text:['Text','文字'],
    direction:['This computer','本机方向'],automatic:['Allow repeated access and sync of new copies','允许重复读取和同步新复制的内容'],
    enable:['Sync new copies on this display','在当前屏幕同步新复制的内容'],
    warning:['Clipboard managers may keep copies. Some secrets are unmarked.','剪贴板管理器可能保留副本，部分敏感内容没有标记。'],
    hostNote:['Without sync, approve each read on this computer. Independent agents have no clipboard access.','未允许同步时，本机逐次确认读取。独立智能体不共享剪贴板。'],
    confirm:['Waiting for the host to share once. Remote input is paused.','等待被控端同意本次分享。远程输入已暂停。'],
    declined:['Clipboard request declined or timed out.','剪贴板请求被拒绝或已过期。'],
    disabled:['The host turned off clipboard access for this session.','被控端已关闭本次会话的剪贴板权限。'],
    sensitive:['Protected content was skipped.','已跳过受保护的内容。'],
    large:['Too large or unsupported. Text limit 1 MiB, PNG limit 8 MiB.','内容过大或格式不支持。文字上限 1 MiB，PNG 上限 8 MiB。'],
    empty:['No content in this format.','剪贴板没有所选格式。'],expired:['Selection changed. Nothing else was sent.','目标已改变，已停止发送。'],
    invalid:['Unsupported clipboard data.','不支持这种剪贴板内容。'],unavailable:['Clipboard unavailable.','剪贴板不可用。'],
    integrity:['Clipboard integrity check failed.','剪贴板校验失败。'],pending:['Transferring…','传输中…'],
    busy:['A transfer is in progress.','正在传输，请稍候。'],locked:['Device locked.','设备已锁定。'],
    unconfirmed:['Write not confirmed. Check before retrying.','写入未确认，重试前请先核对。'],
    saved:['Clipboard verified. Paste where needed.','已核对剪贴板。请在目标位置粘贴。'],
    syncing:['Sync is on for new copies only.','同步已开启，仅同步新复制的内容。'],
    stopped:['Sync off','持续同步已关闭'],off:['Off. No clipboard data is read.','已关闭，不读取剪贴板。'],
    enabled:['Choose a direction and a format. No automatic paste.','选择方向与格式，不自动粘贴。'],
    limited:['Waiting for a fresh picture.','等待新的画面。'],
    title:['Text & clipboard','文字与剪贴板'],clipOnly:['Clipboard','剪贴板']
  }
  const t=k=>(texts[k]||texts.unconfirmed)[ui.lang==='zh'?1:0]
  const label=key=>Exchange.label(key,ui.lang==='zh')
  let viewer
  const controls={}
  for(const part of ['host','pair','viewer']){
    const panel=$(part+'ClipBox')
    const direction=element('label'),caption=element('span')
    const mode=element('select')
    mode.id=part+'Clip'
    direction.htmlFor=mode.id
    direction.append(caption,mode)
    const option=element('label')
    const sync=element('input')
    sync.type='checkbox';sync.id=part+'AutoClip'
    const action=element('span')
    option.append(sync,action)
    const help=element('p')
    panel.append(direction,option,help)
    controls[part]={mode,sync,option,help,action,caption}
    mode.addEventListener('change',()=>{
      sync.disabled=mode.value==='off'
      sync.checked=false
      if(part==='viewer')setMode()
    })
    sync.onchange=()=>{if(part==='viewer')setMode()}
  }
  function translate(){
    for(const el of document.querySelectorAll('[data-c]'))update(el,t(el.dataset.c))
    for(const [name,c] of Object.entries(controls)){
      const value=Exchange.mode(c.mode.value)
      c.mode.replaceChildren(...Exchange.modes.map(id=>new Option(label(id),id)))
      c.mode.value=value
      update(c.caption,t('direction'))
      update(c.action,t(name==='viewer'?'enable':'automatic'))
      update(c.help,t('warning')+(name==='viewer'?'':' '+t('hostNote')))
    }
    describe($('clipKind'),t('kind'))
  }
  function reset(part){
    const c=controls[part]
    c.mode.value='off';c.sync.checked=false;c.sync.disabled=true
  }
  const settings=part=>Exchange.grant({mode:controls[part].mode.value,automatic:controls[part].sync.checked})
  function hostConsent(enabled){
    translate()
    reset('host')
    $('clipConsent').hidden=!enabled
    $('clipConsent').open=false
  }
  function pairConsent(enabled){
    translate()
    reset('pair')
    $('pairClipBox').hidden=!enabled
  }
  function status(s,key){
    if(s===viewer)update($('clipFeedback'),t(key))
  }
  function available(s){
    return !!s && !s.exchange?.disabled && !s.closed && s.online && !s.recovering && !!s.selected && !s.routing &&
      s.exchange?.dc.readyState==='open' && (s.host || (s===viewer && current()===s && !s.localOnly &&
        $('viewer').dataset.feed==='live'))
  }
  function clear(s){
    const c=s?.exchange
    if(!c)return
    clearInterval(c.timer)
    clearTimeout(c.expiry)
    c.visible=false
    c.timer=null;c.reading=false;c.writing=false;c.epoch++
    c.out=null;c.incoming=null;c.auto=false;c.remote=null;c.cache={}
    c.local=Exchange.grant()
    if(!s.host && s===viewer){
      api.request('clipboard-guest',null).catch(()=>{})
      reset('viewer')
      viewer=null
      $('clipboardTools').hidden=true
      $('compositionSwitch').hidden=true
      tab(false)
    }
  }
  function show(s){
    if(viewer && viewer!==s)clear(viewer)
    const enabled=!!s?.exchange && !s.exchange.disabled
    $('clipboardTools').hidden=!enabled
    $('compositionSwitch').hidden=!enabled||!s.control
    if(!enabled)return
    viewer=s
    tab(!s.control)
    translate()
    const c=controls.viewer
    reset('viewer')
    $('clipKind').value='text'
    $('clipKind').disabled=true
    const rights=s.clip
    for(const option of c.mode.options){
      const d=Exchange.directions(option.value,rights.mode)
      option.disabled=option.value!=='off' && (!d.push&&!d.pull||option.value==='media'&&!d.images ||
        option.value==='text' && !(d.push&&d.pull))
    }
    c.option.hidden=!rights.automatic
    update($('clipboardPeer'),s.label+' · '+label(rights.mode))
    $('clipboardPeer').title=$('clipboardPeer').textContent
    $('type').hidden=false
    $('type').querySelector('span').textContent=s.control?(ui.lang==='zh'?'文字':'Text'):t('clipboard')
    describe($('type'),t(s.control?'title':'clipOnly'))
    status(s,'off')
    actions()
  }
  function actions(){
    const s=viewer
    const c=s?.exchange
    const d=Exchange.directions(c?.local.mode,s?.clip.mode)
    $('clipKind').disabled=!d.images
    if(!d.images)$('clipKind').value='text'
    $('clipSend').disabled=!d.push||!available(s)||!!c?.out
    $('clipGet').disabled=!d.pull||!available(s)||!!c?.out
  }
  function announce(s,m){
    if(!available(s))throw Error('expired')
    const {dc}=s.exchange
    if(dc.bufferedAmount>256*1024)throw Error('busy')
    dc.send(JSON.stringify({...m,g:s.generation,slot:s.selected.slot}))
  }
  async function request(s,op,kind,automatic,extra={}){
    if(!available(s))return {error:'expired'}
    const c=s.exchange
    if(!Exchange.permits(s.host?s.clip.mode:c.local.mode,op,kind))return {error:'permission'}
    const epoch=c.epoch,g=s.generation
    try{
      const result=await api.request('clipboard',{token:s.host?s.grant:c.token,slot:s.selected.slot,generation:g,
        op,kind,automatic,...extra})
      if(epoch!==c.epoch||s.generation!==g||!available(s))return {error:'expired'}
      return result||{error:'unconfirmed'}
    }catch{return {error:'unavailable'}}
  }
  function finish(s,key){
    const c=s.exchange
    clearTimeout(c.expiry)
    c.out=null
    status(s,key)
    if(!s.host)actions()
  }
  function waiting(s,kind,id,automatic){
    const c=s.exchange
    c.out={id,kind,automatic}
    clearTimeout(c.expiry)
    c.expiry=setTimeout(()=>{if(c.out?.id===id)finish(s,'unconfirmed')},18000)
    if(!automatic)status(s,'pending')
    if(!s.host)actions()
  }
  async function setMode(){
    const s=viewer
    if(!s?.exchange)return
    const c=s.exchange,choice=settings('viewer')
    const epoch=++c.epoch
    clearInterval(c.timer);c.timer=null;c.auto=false;c.cache={}
    clearTimeout(c.expiry);c.out=null;c.incoming=null
    c.local=Exchange.grant()
    actions()
    try{
      const result=await api.request('clipboard-guest',{token:c.token,slot:s.selected.slot,generation:s.generation,policy:choice})
      if(s!==viewer || c.epoch!==epoch)return
      if(!result||!available(s))throw Error('limited')
      c.local=choice
      announce(s,{op:'mode',policy:choice})
      if(choice.automatic && s.clip.automatic){
        await sync(s,true)
        if(s===viewer && c.epoch===epoch)status(s,'syncing')
      }else status(s,choice.mode==='off'?'off':'enabled')
    }catch(e){
      if(c.epoch===epoch){
        reset('viewer')
        c.local=Exchange.grant()
        status(s,e.message)
      }
    }
    actions()
  }
  async function send(s,kind,id,automatic=false,result){
    const c=s.exchange
    const epoch=c.epoch
    const policy=s.host?c.remote:c.local
    if(!policy || automatic && !policy.automatic)throw Error('permission')
    if(c.out && c.out.id!==id)throw Error('busy')
    waiting(s,kind,id,automatic)
    const value=result||await request(s,'read',kind,automatic)
    if(epoch!==c.epoch || c.out?.id!==id)return
    if(value.error || !value.bytes){
      if(s.host && !automatic)announce(s,{op:'result',id,error:value.error||'empty'})
      return finish(s,value.error||'empty')
    }
    c.cache[kind]=value.hash
    try{
      announce(s,{op:'begin',id,kind,size:value.bytes.length,hash:value.hash,automatic})
      for(let pos=0;pos<value.bytes.length;pos+=Exchange.piece){
        const until=performance.now()+4500
        while(c.dc.bufferedAmount>80*1024 && performance.now()<until && epoch===c.epoch){
          await new Promise(resolve=>setTimeout(resolve,12))
        }
        if(epoch!==c.epoch||c.out?.id!==id||!available(s))return
        const data=Luma.encode(value.bytes.subarray(pos,pos+Exchange.piece))
        announce(s,{op:'piece',id,pos,data})
      }
      announce(s,{op:'end',id})
    }catch(e){if(epoch===c.epoch)finish(s,e.message)}
  }
  async function sync(s,first){
    const c=s.exchange
    const epoch=c.epoch
    if(c.timer)clearInterval(c.timer)
    const local=s.host?s.clip:c.local
    const other=s.host?c.remote:s.clip
    if(!local?.automatic || !other?.automatic || !Exchange.directions(local.mode,other.mode).push)return
    const tick=async prime=>{
      if(!available(s) || c.reading || c.writing || c.out || epoch!==c.epoch)return
      c.reading=true
      try{
        for(const kind of local.mode==='media'&&other.mode==='media'?['text','png']:['text']){
          const item=await request(s,'read',kind,true)
          if(epoch!==c.epoch)return
          const previous=c.cache[kind]
          if(item.error || !item.bytes){
            if(item.unchanged && item.hash)c.cache[kind]=item.hash
            if(item.error==='empty')c.cache[kind]='empty'
            continue
          }
          c.cache[kind]=item.hash
          if(!prime && previous && previous!==item.hash){
            await send(s,kind,Luma.random(16),true,item)
            break
          }
        }
      }catch{if(viewer===s)status(s,'unconfirmed')}
      finally{c.reading=false}
    }
    await tick(first)
    if(c.epoch===epoch && available(s))c.timer=setInterval(()=>tick(false),1200)
  }
  function disable(s){
    if(!s?.exchange)return
    if(s.host)try{announce(s,{op:'disabled'})}catch{}
    const c=s.exchange
    c.disabled=true
    clear(s)
    if(!s.host && current()===s){
      if($('typing').open && !s.control)$('typing').close()
      if(!s.control)$('type').hidden=true
      else describe($('type'),ui.lang==='zh'?'发送文字':'Send text')
      ui.notice(t('disabled'))
    }
  }
  function attach(s){
    if(s.clip?.mode==='off'||!s.clip||!s.hasExchange)return
    const dc=s.pc.createDataChannel('clipboard',{negotiated:true,id:3,ordered:true})
    const c=s.exchange={dc,token:Luma.random(16),local:Exchange.grant(),remote:null,cache:{},epoch:0}
    dc.onopen=()=>{if(s===viewer)actions()}
    dc.onclose=dc.onerror=()=>{
      clear(s)
      if(!s.host && current()===s)ui.notice(t('unavailable'))
    }
    dc.onmessage=({data})=>{
      if(!available(s)||typeof data!=='string'||data.length>24576)return
      try{
        const msg=JSON.parse(data)
        if(msg.slot!==s.selected.slot || msg.g!==s.generation)return
        if(msg.op==='disabled' && !s.host)return disable(s)
        if(msg.op==='mode' && s.host){
          clear(s)
          c.remote=Exchange.grant(msg.policy)
          const epoch=c.epoch
          api.request('clipboard-mode',{token:s.grant,slot:msg.slot,generation:msg.g,policy:c.remote}).then(ok=>{
            if(epoch!==c.epoch||!available(s))return
            if(!ok)return disable(s)
            if(c.remote.automatic && s.clip.automatic)return sync(s,true)
          }).catch(()=>disable(s))
          return
        }
        if(!/^[\w-]{22}$/.test(msg.id))return
        const local=s.host?s.clip:c.local
        const other=s.host?c.remote:s.clip
        if(!other || local.mode==='off'||other.mode==='off')return
        if(msg.op==='result'){
          if(c.out?.id===msg.id){
            if(msg.saved===true)finish(s,'saved')
            else finish(s,Object.hasOwn(texts,msg.error)?msg.error:'unconfirmed')
          }
          return
        }
        if(msg.op==='get' && s.host){
          if(!Exchange.permits(s.clip.mode,'read',msg.kind)||!Exchange.permits(other.mode,'write',msg.kind))
            return announce(s,{op:'result',id:msg.id,error:'permission'})
          send(s,msg.kind,msg.id).catch(e=>{if(available(s))announce(s,{op:'result',id:msg.id,error:e.message})})
          return
        }
        if(msg.op==='begin'){
          const {size,kind,hash,id,automatic}=msg
          if(!Exchange.permits(local.mode,'write',kind) || !Exchange.permits(other.mode,'read',kind) ||
             typeof automatic!=='boolean'||automatic && !(local.automatic && other.automatic) ||
             !s.host&&!automatic && c.out?.id!==id || !Number.isSafeInteger(size) || size<1 ||
             size>Exchange.maximum(kind)||!/^[\w-]{43}$/.test(hash))return
          c.incoming={size,kind,hash,id,automatic,at:performance.now(),bytes:new Uint8Array(size),pos:0}
          return
        }
        const incoming=c.incoming
        if(!incoming||incoming.id!==msg.id||performance.now()-incoming.at>17000)return
        if(msg.op==='piece' && msg.pos===incoming.pos && typeof msg.data==='string'){
          const part=Luma.decode(msg.data)
          if(!part.length||part.length>Exchange.piece||incoming.pos+part.length>incoming.size)throw Error()
          incoming.bytes.set(part,incoming.pos);incoming.pos+=part.length
          return
        }
        if(msg.op!=='end'||incoming.pos!==incoming.size)throw Error()
        c.incoming=null
        const epoch=c.epoch
        c.writing=true
        request(s,'write',incoming.kind,incoming.automatic,{hash:incoming.hash,bytes:incoming.bytes}).then(result=>{
          if(c.epoch!==epoch||!available(s))return
          if(result.saved)c.cache[incoming.kind]=incoming.hash
          announce(s,{op:'result',id:incoming.id,saved:result.saved===true,error:result.error})
          if(!s.host && (incoming.automatic || c.out?.id===incoming.id))finish(s,result.saved?'saved':result.error||'unconfirmed')
        }).catch(()=>{}).finally(()=>{c.writing=false})
      }catch{c.incoming=null}
    }
  }
  $('clipSend').onclick=()=>{
    const s=viewer
    if(!available(s)||s.exchange.out)return
    send(s,$('clipKind').value,Luma.random(16)).catch(e=>status(s,e.message))
  }
  $('clipGet').onclick=()=>{
    const s=viewer
    if(!available(s)||s.exchange.out)return
    const id=Luma.random(16),kind=$('clipKind').value
    waiting(s,kind,id,false)
    if(!s.clip.automatic)status(s,'confirm')
    try{announce(s,{op:'get',kind,id})}catch(e){finish(s,e.message)}
  }
  function tab(clip){
    $('typing').classList.toggle('clipMode',clip)
    $('showCompose').setAttribute('aria-pressed',String(!clip))
    $('showClipboard').setAttribute('aria-pressed',String(clip))
    $('clipboardTools').hidden=!clip
    $('composeBody').hidden=clip
    $('text').disabled=clip
    if($('typing').open)(clip?controls.viewer.mode:$('text')).focus()
  }
  $('showCompose').onclick=()=>tab(false)
  $('showClipboard').onclick=()=>tab(true)
  $('typing').addEventListener('toggle',()=>{
    if(!$('typing').open){
      if(viewer?.exchange.out && !viewer.exchange.out.automatic)suspend(viewer)
      tab(false)
      return
    }
    if(!viewer)return
    const path=!$('pathHelp').hidden
    $('compositionSwitch').hidden=path||!viewer.control
    if(!path)update($('typeHeading'),t(viewer.control?'title':'clipOnly'))
    tab(!viewer.control)
    actions()
  })
  translate()
  function suspend(s){
    if(!s?.exchange||s!==viewer)return
    try{announce(s,{op:'mode',policy:Exchange.grant()})}catch{}
    clear(s)
    s.exchange.visible=true
    show(s)
  }
  return {attach,show,clear,suspend,disable,hostConsent,pairConsent,translate,settings}
}
