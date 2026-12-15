'use strict'

// Collect failed and unsupported cases alongside successful trials. A
// capability check cannot establish encoder speed or actual acceleration.
const {spawnSync}=require('node:child_process')
const fs=require('node:fs')
const {join,resolve}=require('node:path')
const assert=require('node:assert/strict')
const out=resolve(process.env.LUMA_MEDIA_DIR||'dist/measurements')
const dimensions=[[1920,1080],[2560,1440],[2560,1600],[3840,2160]]
const formats=['VP8','H264','VP9','H265','AV1']
const group=process.argv[2]||'resolution'
const trials=[]
if(group==='high'){
  for(const [width,height] of dimensions.slice(1)){
    for(const codec of [...formats,...formats.slice().reverse()])trials.push({codec,width,height,fixed:true})
  }
}else if(group==='codec')for(const codec of [...formats,...formats.slice().reverse()])trials.push({codec,width:1920,height:1080})
else if(group==='resolution'){
  for(const [width,height] of dimensions)for(const arm of 'ABBA')trials.push({width,height,arm,codec:'auto'})
}else if(group==='load'){
  for(const [width,height] of dimensions.slice(0,3))for(const arm of 'ABBA')trials.push({width,height,codec:'auto',arm,mbps:8,fps:30})
}else if(group==='tune'){
  for(const [width,height] of dimensions.slice(0,3))for(const arm of 'ABBA')trials.push({width,height,codec:'auto',arm,mode:'motion'})
}else throw Error('Unknown group')
fs.mkdirSync(out,{recursive:true})
const results=[]
const baseline=join(__dirname,'../dist/ui-before')
if(trials.some(x=>x.arm==='A')){
 const folder=join(baseline,'native/bin'),name=process.platform==='win32'?'input.exe':'input'
 fs.mkdirSync(folder,{recursive:true})
 fs.copyFileSync(join(__dirname,'../native/bin',name),join(folder,name))
}
for(const [index,spec] of trials.entries()){
  const {width,height,arm,codec}=spec
  const env={...process.env,LUMA_BASELINE_CLIENT:arm==='A'?'1':'0',LUMA_CODEC:codec,LUMA_WIDTH:String(width),
    LUMA_HEIGHT:String(height),LUMA_MODE:spec.mode||'detail',LUMA_SAMPLES:'120',LUMA_EXPECT_DELAY:'low',
    LUMA_FPS:String(spec.fps||0),LUMA_MBPS:String(spec.mbps||0),LUMA_PROBE_EDGE:spec.fixed?String(width):'0',LUMA_PROBE_RATE:'60',LUMA_PROBE_MBPS:'16',LUMA_PROBE_HINT:'detail'}
  const processResult=spawnSync(process.execPath,[join(__dirname,'latency.cjs')],{env,timeout:110000,encoding:'utf8'})
  let measurement
  if(processResult.status===0){
    const r=JSON.parse(processResult.stdout.trim().split(/\r?\n/).at(-1))
    if(!r.unsupported){
      assert.equal(r.wheelToDecodeMs.samples,20)
      assert.equal(r.sourceWidth,width)
      assert.equal(r.sourceHeight,height)
      assert.equal(r.version,arm==='A'?require('../dist/ui-before/package.json').version:require('../package.json').version)
      if(codec!=='auto')assert.equal(r.codec.toUpperCase(),'VIDEO/'+codec)
      // Aggregate counters only, never emit an ICE record or OS identifier.
      delete r.hostDisplayEvents
    }
    measurement=r
  }else{
    const message=processResult.stderr||''
    const match=message.match(/Missing (?:decoded|presented) visual response at \d+/)
    const condition=[['No first picture','no-picture'],['pointer geometry','pointer-geometry'],
      ['Timeout','timeout'],['unexpected playout','playout'],['invalid timing','invalid-timing'],['AssertionError','assertion'],
      ['Error: ','runtime']].find(([needle])=>message.includes(needle))
    measurement={failed:true,code:match?.[0]||condition?.[1]||(processResult.signal?'timeout':'failed'),
      step:message.match(/latency\.cjs:(\d+):\d+/)?.[1]||null}
  }
  results.push({index,...spec,measurement})
  fs.writeFileSync(join(out,group+'.json'),JSON.stringify(results,null,2)+'\n')
  const v=measurement
  console.log(index,arm||codec,width,height,v.failed?v.code:v.unsupported?'unavailable':v.codec+' '+v.width+'x'+v.height+' '+v.presentedFps+' fps, marker p50/p95/p99 '+
    (v.callbackLimited?'limited':[v.wheelToVideoMs.p50,v.wheelToVideoMs.p95,v.wheelToVideoMs.p99].join('/')))
}
if(!results.some(x=>x.measurement.wheelToDecodeMs))process.exitCode=1
