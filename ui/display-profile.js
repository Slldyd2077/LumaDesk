'use strict'

// One profile schema for saved devices, the viewer and the host. Per-display
// preferences never grant a route or name a display outside the signed scope.
const DisplayProfile=(()=>{
  const presets=['auto','motion','detail','agent','custom']
  const codecs=['auto','H264','H265','VP8','VP9','AV1']
  const resolutions=['adaptive','native','1080']
  const buffers=['auto','steady','responsive']
  const hardware=['auto','efficient']
  const zooms=['fit','pixel','custom']
  function parse(raw={}) {
    const valid=(key,list,fallback)=>{
      if(raw[key]===undefined)return fallback
      if(!list.includes(raw[key]))throw Error('Invalid display choice')
      return raw[key]
    }
    const amount=(name,min,max,initial=null)=>{
      if(raw[name]==null)return initial
      if(!Number.isInteger(raw[name])||raw[name]<min||raw[name]>max)throw Error('Display limit')
      return raw[name]
    }
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid display setting')
    return {preset:valid('preset',presets,'auto'),codec:valid('codec',codecs,'auto'),
      resolution:valid('resolution',resolutions,'adaptive'),buffer:valid('buffer',buffers,'auto'),
      hardware:valid('hardware',hardware,'auto'),mbps:amount('mbps',1,50),fps:amount('fps',10,60),
      zoom:valid('zoom',zooms,'fit'),percent:amount('percent',25,400,100)}
  }
  function mode(value){
    const choice=parse(value)
    return choice.preset==='motion'?'motion':'detail'
  }
  function geometry({width,height,videoWidth,videoHeight,dpr=1},profile={}){
    if(![width,height,videoWidth,videoHeight,dpr].every(n=>Number.isFinite(n)&&n>0))return null
    const {zoom,percent}=parse(profile)
    const fit=Math.min(width/videoWidth,height/videoHeight)
    const scale=zoom==='pixel'?1/dpr:fit*(zoom==='fit'?1:percent/100)
    const w=videoWidth*scale,h=videoHeight*scale
    return {width:w,height:h,scale,rangeX:Math.max(0,(w-width)/2),rangeY:Math.max(0,(h-height)/2)}
  }
  function offset(geom,x,y){
    const clamp=(v,range)=>Math.min(range,Math.max(-range,v))
    return {x:clamp(x,geom.rangeX),y:clamp(y,geom.rangeY)}
  }
  function policy(profile){
    const input=parse(profile)
    return {preset:input.preset,resolution:input.resolution,mbps:input.mbps,fps:input.fps,
      codec:input.codec,hardware:input.hardware,buffer:input.buffer}
  }
  function parseList(raw){
    const values={}
    if(!Array.isArray(raw)||raw.length>4)return values
    for(const item of raw){
      if(!Number.isSafeInteger(item?.slot)||item.slot<1||item.slot>128||values[item.slot])continue
      try{values[item.slot]=parse(item.profile)}catch{}
    }
    return values
  }
  return {parse,mode,geometry,offset,policy,parseList,presets,codecs,resolutions,buffers,hardware,zooms}
})()
if(typeof module!=='undefined')module.exports=DisplayProfile
else window.DisplayProfile=DisplayProfile
