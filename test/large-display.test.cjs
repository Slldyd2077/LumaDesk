'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {prefer,adapt,budget}=require('../ui/quality.js')
test('high-rate Apple silicon desktops favor measured VP9 without overriding explicit choices',async()=>{
  const source={getSettings:()=>({width:3840,height:2160,frameRate:60})}
  const codecs=['H265','VP8','VP9','rtx'].map(name=>({mimeType:'video/'+name}))
  const env={desk:{platform:'darwin',arch:'arm64'},RTCRtpSender:{getCapabilities:()=>({codecs})},
    navigator:{hardwareConcurrency:8,mediaCapabilities:{encodingInfo:async({video})=>({
      supported:true,smooth:true,powerEfficient:video.contentType==='video/h265'})}}}
  const tx={setCodecPreferences(list){assert.equal(list.length,4)}}
  const pick=p=>prefer(tx,source,'detail',env,p)
  assert.equal(await pick({}),'video/VP9')
  for(const p of [{hardware:'efficient'},{fps:30},{resolution:'1080'}])assert.equal(await pick(p),'video/H265')
  assert.equal(await pick({codec:'VP8'}),'video/VP8')
  env.navigator.hardwareConcurrency=4
  assert.equal(await pick({}),'video/H265')
  env.navigator.hardwareConcurrency=10
  env.desk.arch='x64'
  assert.equal(await pick({}),'video/H265')
  env.desk.arch='arm64'
  env.navigator.mediaCapabilities.encodingInfo=async({video})=>({
    supported:video.contentType!=='video/vp9',smooth:true,powerEfficient:video.contentType==='video/h265'})
  assert.equal(await pick({}),'video/H265')
})
test('a single early queue spike gets a temporal budget before an expensive resize',()=>{
  const first={elapsedMs:3000,codec:'video/VP9',sourceFps:60,encodedFps:54,encodedFrames:81,
    encodeMs:16,queueMs:388,rttMs:2,loss:0,reason:'none'}
  const state={paceLarge:true}
  assert.equal(adapt(state,first,60),0)
  assert.equal(state.coldPacing,true)
  assert.deepEqual(budget('detail',0,3840,state),{scaleResolutionDownBy:1,maxFramerate:45,maxBitrate:16000000})
  assert.equal(adapt(state,{...first,elapsedMs:4500},45),1)
  assert.equal(state.coldPacing,false)
  for(const issue of [{elapsedMs:8000},{queueMs:800},{encodeMs:50},{loss:.12},{encodedFps:20},
      {codec:'video/H264'},{rttMs:110},{reason:'cpu'},{reason:'bandwidth'}]){
    assert.ok(adapt({paceLarge:true},{...first,...issue},60)>=1)
  }
  assert.equal(adapt({},first,60),1)
  const healthy={paceLarge:true}
  adapt(healthy,first,60)
  assert.equal(adapt(healthy,{...first,queueMs:5,elapsedMs:4500},45),0)
  assert.equal(budget('detail',0,3840,healthy).maxFramerate,60)
})
