'use strict'

// Run the production sender against an entirely synthetic four-thread Windows
// profile. Observe receiver pixels as well as the requested scale.
const {chromium}=require(process.env.DESKTOP_PLAYWRIGHT || 'playwright')
const assert=require('node:assert/strict')
const {resolve}=require('node:path')
async function main() {
  const browser=await chromium.launch()
  try {
    const page=await browser.newPage()
    const traces=[]
    page.on('console',entry=>{if(entry.text().startsWith('interval '))traces.push(entry.text())})
    await page.addScriptTag({path:resolve('ui/quality.js')})
    const result=await page.evaluate(async()=>{
      window.desk={platform:'win32'}
      Object.defineProperty(navigator,'hardwareConcurrency',{value:4})
      const canvas=document.createElement('canvas')
      canvas.width=2560
      canvas.height=1600
      const ctx=canvas.getContext('2d',{alpha:false})
      const stream=canvas.captureStream(48)
      const [track]=stream.getVideoTracks()
      const video=document.createElement('video')
      video.width=640
      video.height=400
      video.autoplay=video.muted=video.playsInline=true
      document.body.append(video)
      const a=new RTCPeerConnection({iceServers:[]}),b=new RTCPeerConnection({iceServers:[]})
      const connect=(local,peer)=>{
        local.onicecandidate=event=>{
          if (!event.candidate || event.candidate.protocol!=='udp') return
          const candidate=event.candidate.toJSON()
          const tokens=candidate.candidate.split(' ')
          tokens[4]='127.0.0.1'
          peer.addIceCandidate({...candidate,candidate:tokens.join(' ')}).catch(()=>{})
        }
      }
      connect(a,b)
      connect(b,a)
      b.ontrack=e=>{video.srcObject=e.streams[0]}
      const tx=a.addTransceiver(track,{direction:'sendonly',streams:[stream],sendEncodings:[Quality.initial(track,false)]})
      await Quality.prefer(tx,track)
      const state={}
      let drawing=true,seq=0,staticFrame
      function paint() {
        ctx.fillStyle='#172342'
        ctx.fillRect(0,0,canvas.width,canvas.height)
        ctx.fillStyle='#f9faff'
        ctx.font='24px sans-serif'
        ctx.fillText('LumaDesk test · Fine type · 0123456789',40,120)
        ctx.fillRect((++seq*9)%1860,300,400,50)
      }
      paint()
      const timer=setInterval(()=>{if(drawing) paint()},26)
      const sleep=ms=>new Promise(done=>setTimeout(done,ms))
      const size=()=>[video.videoWidth,video.videoHeight]
      const until=async width=>{
        const end=performance.now()+5500
        while(video.videoWidth!==width && performance.now()<end) await sleep(40)
        return size()
      }
      const tune=async mode=>{
        await Quality.tune(tx.sender,a,mode,state)
        console.log('interval '+JSON.stringify({mode,frames:state.previous?.framesEncoded,
          still:state.still,resting:state.resting,scale:state.applied?.scaleResolutionDownBy,size:size()}))
      }
      try {
        await a.setLocalDescription(await a.createOffer())
        await b.setRemoteDescription(a.localDescription)
        await b.setLocalDescription(await b.createAnswer())
        await a.setRemoteDescription(b.localDescription)
        await tune('interactive')
        const moving=await until(1280)
        await sleep(1100)
        await tune('interactive')
        drawing=false
        for(let i=0;i<6;i++){
          await sleep(1100)
          await tune('detail')
          if(state.resting) break
        }
        staticFrame=await until(2560)
        // A truly static capture source may require a newly produced
        // frame. Check the next capture separately from the idle picture.
        paint()
        const refreshed=await until(2560)
        await tune('interactive')
        drawing=true
        const resumed=await until(1280)
        return {moving,staticFrame,refreshed,resumed}
      } finally {
        clearInterval(timer)
        track.stop()
        a.close()
        b.close()
      }
    })
    console.log(traces.join('\n'))
    console.log('Rendered frame sizes',result)
    assert.deepEqual(result.moving,[1280,800])
    assert.deepEqual(result.staticFrame,[2560,1600])
    assert.deepEqual(result.refreshed,[2560,1600])
    assert.deepEqual(result.resumed,[1280,800])
  } finally {await browser.close()}
}
main().catch(error=>{console.error(error.stack);process.exitCode=1})
