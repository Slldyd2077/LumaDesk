'use strict'

// The actual video rectangle is always the coordinate authority. A CSS
// zoom never changes the network source or grants access to another screen.
function createViewport(ui,options){
  const {video,stage}=ui
  const lens=document.getElementById('loupe')
  const ctx=lens.getContext('2d',{alpha:false})
  const viewer=document.getElementById('viewer')
  let selection,rect,drag,frame,point,lensFrame,lastDraw=0,zoomed=false
  let offset={x:0,y:0}
  function current(){return !!selection && options.active(selection)}
  function move(x,y) {
    if(!rect)return
    offset=DisplayProfile.offset(rect,x,y)
    video.style.transform='translate('+offset.x+'px,'+offset.y+'px)'
  }
  function layout(){
    if(!current())return
    rect=DisplayProfile.geometry({width:stage.clientWidth,height:stage.clientHeight,
      videoWidth:video.videoWidth,videoHeight:video.videoHeight,dpr:devicePixelRatio},selection.view)
    if(!rect)return
    zoomed=!!(rect.rangeX||rect.rangeY)
    stage.toggleAttribute('data-pan',zoomed)
    if(!selection.view || selection.view.zoom==='fit'){
      video.style.removeProperty('width');video.style.removeProperty('height');video.style.removeProperty('transform')
      offset={x:0,y:0}
      return
    }
    video.style.width=rect.width+'px'
    video.style.height=rect.height+'px'
    move(offset.x,offset.y)
  }
  function showLens(){
    frame=undefined
    if(!current()||!point||video.readyState<2||video.paused||viewer.dataset.feed==='waiting')return hide()
    const p=point
    const side=Math.min(video.videoWidth,video.videoHeight,Math.max(4,176/(Math.max(.01,rect?.scale||1)*2.25)))
    const w=video.videoWidth,h=video.videoHeight
    const sx=Math.max(0,Math.min(w-side,p.x*w-side/2))
    const sy=Math.max(0,Math.min(h-side,p.y*h-side/2))
    ctx.drawImage(video,sx,sy,side,side,0,0,lens.width,lens.height)
    const padding=16,edge=176
    const left=p.clientX+padding+edge>innerWidth?p.clientX-edge-padding:p.clientX+padding
    const top=Math.max(4,Math.min(innerHeight-edge-4,p.clientY-edge/2))
    lens.style.transform='translate('+Math.max(4,left)+'px,'+top+'px)'
    lens.hidden=false
    lastDraw=performance.now()
    if(lensFrame===undefined)lensFrame=video.requestVideoFrameCallback(nextLens)
  }
  function nextLens(now){
    lensFrame=undefined
    if(!point || !current() || !selection.loupe)return hide()
    if(now-lastDraw>=70 && frame===undefined)showLens()
    else lensFrame=video.requestVideoFrameCallback(nextLens)
  }
  function hide(){
    if(frame!==undefined)cancelAnimationFrame(frame)
    if(lensFrame!==undefined)video.cancelVideoFrameCallback(lensFrame)
    lensFrame=frame=undefined;point=null;lens.hidden=true
    ctx.clearRect(0,0,lens.width,lens.height)
  }
  function pointer(e) {
    if(!current())return
    if(drag && e.pointerId===drag.id){
      if(e.type==='pointermove')move(drag.ox+e.clientX-drag.x,drag.oy+e.clientY-drag.y)
      else drag=null
      e.preventDefault();e.stopImmediatePropagation()
      return
    }
    if(zoomed && viewer.dataset.feed==='local' && e.type==='pointerdown' && e.button===0){
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,ox:offset.x,oy:offset.y}
      video.setPointerCapture(e.pointerId)
      e.preventDefault();e.stopImmediatePropagation()
      return
    }
    if(e.type!=='pointermove'||!selection.loupe)return
    const p=Luma.point(video.getBoundingClientRect(),video.videoWidth,video.videoHeight,e.clientX,e.clientY)
    if(!p)return hide()
    point={...p,clientX:e.clientX,clientY:e.clientY}
    if(frame===undefined)frame=requestAnimationFrame(showLens)
  }
  new ResizeObserver(layout).observe(stage)
  window.addEventListener('resize',layout)
  video.addEventListener('resize',layout)
  for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])video.addEventListener(type,pointer,true)
  for(const type of ['pointerleave','emptied','pause','blur'])video.addEventListener(type,hide)
  function clear(){
    selection=null
    drag=null;rect=null;zoomed=false;offset={x:0,y:0}
    stage.removeAttribute('data-pan')
    for(const key of ['width','height','transform'])video.style.removeProperty(key)
    hide()
  }
  return {
    mount(item){clear();selection=item;layout()},
    apply(item){if(selection===item){offset={x:0,y:0};hide();layout()}},
    clear,layout,hide,
    state(){return rect?{...rect,offset:{...offset}}:null}
  }
}

function displayPanel(ui,apply){
  const $=id=>document.getElementById(id)
  const words={
    scale:['View scale','画面缩放'],fit:['Fit window','适应窗口'],pixel:['Actual pixels','原始 1:1'],
    loupe:['Magnify around the pointer','指针局部放大'],
    pan:['Use F6 to pause input and drag a magnified view. Choose Resume to control the remote computer.','放大后按 F6 暂停输入，可在本机拖动画面。点击继续恢复控制。'],
    quality:['Picture quality','画质'],preset:['Mode','模式'],resolution:['Resolution','分辨率'],
    fps:['FPS limit','帧率上限'],mbps:['Mbps limit','码率上限 Mbps'],
    next:['Preferences for the next call','下次连接偏好'],codec:['Codec','编码'],
    hardware:['Acceleration','硬件加速'],buffer:['Playout','播放缓冲'],
    negotiate:['Uses the available codecs and drivers. Check the actual negotiated path in Diagnostics.','根据双方编解码器与驱动协商。实际使用的路径请在诊断中查看。'],
    auto:['Automatic','自动'],motion:['Motion first','流畅优先'],detail:['Clarity first','清晰优先'],agent:['Agent focus','智能体专注'],
    custom:['Custom','自定义'],native:['Keep source resolution','保留源分辨率'],adaptive:['Adaptive','自适应'],
    '1080':['Limit long edge to 1920','长边限制 1920'],efficient:['Prefer efficient codecs','优先高能效编码'],
    steady:['More buffering','稳定优先'],responsive:['Low delay on direct LAN','局域网低延迟'],
    display:['Display','画面'],diagnostics:['Diagnostics','诊断'],apply:['Apply','应用'],
    zoomOut:['Zoom out','缩小'],zoomIn:['Zoom in','放大'],
    fixed:['Keeps the requested size. Limited encoders can deliver fewer frames.','保持请求尺寸。编码能力受限时，帧率可能下降。'],
    dynamic:['Adjusts detail under load. Resolution changes are recorded in Diagnostics.','根据负载调节清晰度。尺寸变化会记录在诊断中。'],
    once:['This session only. Pair to save a preference per display.','本次会话生效。配对后可按屏幕保存偏好。'],
    older:['The viewer can zoom locally. Update both computers to apply the remaining settings.','可在本机缩放。其他选项需要两端更新。'],
    saved:['View updated. Check actual quality in Diagnostics.','已更新本机视图。实际画质请查看诊断。']
  }
  let item,s,zoom
  const form=$('displayForm')
  const t=k=>words[k]?.[ui.lang==='zh'?1:0]||k
  const put=(el,text)=>LumaUI.update(el,text)
  function populate(id,values,current){
    $(id).replaceChildren(...values.map(value=>new Option(t(value),value)))
    $(id).value=current
  }
  function scale(key,value){
    zoom=key
    $('zoomSlider').value=String(Math.max(25,Math.min(400,value)))
    put($('zoomValue'),key==='pixel'?'1 : 1':$('zoomSlider').value+'%')
    $('zoomFit').setAttribute('aria-pressed',String(key==='fit'))
    $('zoomActual').setAttribute('aria-pressed',String(key==='pixel'))
    if(item && ui.video.videoWidth){
      const geom=DisplayProfile.geometry({width:ui.stage.clientWidth,height:ui.stage.clientHeight,
        videoWidth:ui.video.videoWidth,videoHeight:ui.video.videoHeight,dpr:devicePixelRatio},{zoom,percent:Number($('zoomSlider').value)})
      if(geom)put($('scaleSummary'),(ui.lang==='zh'?'源画面 ':'Received ')+ui.video.videoWidth+' × '+ui.video.videoHeight+
        (ui.lang==='zh'?' · 显示 ':' · Displayed ')+Math.round(geom.width*devicePixelRatio)+' × '+Math.round(geom.height*devicePixelRatio))
    }
  }
  function hint(){
    const fixed=$('resolutionPolicy').value==='native'
    put($('qualityHint'),!s?.measures?t('older'):t(fixed?'fixed':'dynamic')+(s?.trusted?'':' '+t('once')))
  }
  function populateForm(peer){
    s=peer;item=s?.selected
    $('diagnosticTabs').hidden=!item||!apply
    if(!item||!apply)return
    const value=DisplayProfile.parse(item.view)
    put($('scaleSummary'),'')
    for(const el of form.querySelectorAll('[data-v]'))put(el,t(el.dataset.v))
    for(const id of ['zoomOut','zoomIn'])LumaUI.describe($(id),t(id))
    LumaUI.describe($('zoomSlider'),t('scale'))
    put($('showMetrics'),t('diagnostics'));put($('showPicture'),t('display'));put($('applyDisplay'),t('apply'))
    $('diagnosticTabs').setAttribute('aria-label',t('display')+' · '+t('diagnostics'))
    populate('qualityPreset',DisplayProfile.presets,value.preset)
    populate('resolutionPolicy',DisplayProfile.resolutions,value.resolution)
    populate('codecChoice',DisplayProfile.codecs,value.codec)
    populate('hardwareChoice',DisplayProfile.hardware,value.hardware)
    populate('bufferChoice',DisplayProfile.buffers,value.buffer)
    $('qualityOptions').disabled=!s.measures
    $('nextCall').hidden=!s.trusted||!s.measures
    $('customRate').value=item.profile?.mbps||value.mbps||''
    $('customFps').value=item.profile?.fps||value.fps||''
    $('useLoupe').checked=!!item.loupe
    scale(value.zoom,value.percent)
    hint()
  }
  function pick(picture){
    $('diagnostics').classList.toggle('pictureTools',picture)
    $('showMetrics').setAttribute('aria-pressed',String(!picture))
    $('showPicture').setAttribute('aria-pressed',String(picture))
    $('vitals').hidden=picture
    $('diagnostics').querySelector('.perfBody').hidden=picture
    $('saveStats').hidden=picture
    $('applyDisplay').hidden=!picture
    $('diagnostics').querySelector('[data-close]').classList.toggle('primary',!picture)
    form.hidden=!picture
    if(picture)form.scrollTop=0
    if(apply)put($('diagnosticsTitle'),picture?t('display'):(ui.lang==='zh'?'连接诊断':'Connection diagnostics'))
    put($('diagMessage'),'')
  }
  $('zoomSlider').oninput=()=>scale('custom',Number($('zoomSlider').value))
  $('zoomFit').onclick=()=>scale('fit',100)
  $('zoomActual').onclick=()=>scale('pixel',100)
  for(const id of ['zoomIn','zoomOut'])$(id).onclick=()=>scale('custom',Number($('zoomSlider').value)+(id==='zoomIn'?25:-25))
  $('resolutionPolicy').onchange=()=>{$('qualityPreset').value='custom';hint()}
  $('qualityPreset').onchange=()=>{
    const value=$('qualityPreset').value
    if(value!=='custom'){
      $('customRate').value='';$('customFps').value=''
      $('resolutionPolicy').value=['detail','agent'].includes(value)?'native':'adaptive'
    }
    hint()
  }
  for(const id of ['customRate','customFps'])$(id).oninput=()=>{$('qualityPreset').value='custom'}
  $('showMetrics').onclick=()=>pick(false)
  $('showPicture').onclick=()=>pick(true)
  form.onsubmit=e=>{
    e.preventDefault()
    if(!s || !item || item!==s.selected || !apply)return
    try{
      const profile=DisplayProfile.parse({
        preset:$('qualityPreset').value,resolution:$('resolutionPolicy').value,codec:$('codecChoice').value,
        hardware:$('hardwareChoice').value,buffer:$('bufferChoice').value,
        fps:Number($('customFps').value)||null,mbps:Number($('customRate').value)||null,
        zoom,percent:Number($('zoomSlider').value)
      })
      const ok=apply(s,item,profile,$('useLoupe').checked)
      if(!ok)throw Error('not ready')
      $('diagnostics').close()
      ui.notice(t('saved'))
    }catch{put($('diagMessage'),t('older'))}
  }
  return {show(peer,picture=false){pick(false);populateForm(peer);if(picture && item && apply)pick(true)}}
}
