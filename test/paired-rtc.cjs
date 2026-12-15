'use strict'

// A real, local WebRTC path for the simulation. No signaling service,
// external ICE servers, capture permission, screen pixels or native input.
const {chromium}=require(process.env.DESKTOP_PLAYWRIGHT || 'playwright')
const {Authority}=require('../review/devices/authority.cjs')
const {MemoryVault}=require('../review/devices/vault.cjs')
const {virtualDevices}=require('../review/devices/simulator.cjs')
const assert=require('node:assert/strict')

async function run(browser,hostIndex,control) {
  const page=await browser.newPage({viewport:{width:720,height:420}})
  page.setDefaultTimeout(12000)
  const hv=new MemoryVault(),vv=new MemoryVault()
  const a=virtualDevices[hostIndex],b=virtualDevices[1-hostIndex]
  let closing
  const onEnd=()=>{
    closing=page.evaluate(()=>{
      for(const peer of pcs) peer.close()
      track.stop()
      video.srcObject=null
      clearInterval(tick)
    })
  }
  let host=new Authority({...a,vault:hv,onEnd})
  let viewer=new Authority({...b,vault:vv})
  try {
    const offer=host.invite('owner',{ids:[a.screens[1].id],access:control?'control':'view',agent:true})
    host.reviewRequest(viewer.requestPair('owner',offer))
    assert.equal(host.pending().code,viewer.pending().code)
    const proofs={host:host.approve('owner',host.pending().code),viewer:viewer.approve('owner',viewer.pending().code)}
    const id=host.accept(proofs)
    viewer.accept(proofs)
    // Both endpoints restart. Only the in-memory mock stores carry over.
    host=new Authority({...a,vault:hv,onEnd})
    viewer=new Authority({...b,vault:vv})
    assert.equal(host.active(),null)
    await assert.rejects(host.sealDescription({type:'offer',sdp:'unapproved'}),/expired/)
    // One explicit request by the controller. No new owner approval.
    const hello=viewer.connect(id,'agent')
    const response=viewer.respond(host.challenge(hello))
    viewer.connected(host.finish(response))
    assert.equal(host.active().session,viewer.active().session)
    assert.deepEqual(host.list()[0].screens.map(s=>s.name),[a.screens[1].name])

    const localOffer=await page.evaluate(async()=>{
      const canvas=document.createElement('canvas')
      canvas.width=640
      canvas.height=360
      const ctx=canvas.getContext('2d')
      const stream=canvas.captureStream(24)
      window.track=stream.getVideoTracks()[0]
      window.tick=setInterval(()=>{
        ctx.fillStyle='#22c65f'
        ctx.fillRect(0,0,640,360)
        ctx.fillStyle='white'
        ctx.fillRect((Date.now()/8)%520,180,40,40)
      },40)
      window.video=document.createElement('video')
      video.autoplay=video.muted=video.playsInline=true
      document.body.append(video)
      window.pcs=[new RTCPeerConnection({iceServers:[]}),new RTCPeerConnection({iceServers:[]})]
      const [h,v]=pcs
      h.addTrack(track,stream)
      const opts={negotiated:true,id:0}
      window.tx=v.createDataChannel('simulated-input',opts)
      window.rx=h.createDataChannel('simulated-input',opts)
      v.ontrack=e=>{ video.srcObject=new MediaStream([e.track]); video.play() }
      window.localDescription=async(pc,desc)=>{
        await pc.setLocalDescription(desc)
        if(pc.iceGatheringState!=='complete') await new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>reject(Error('Gather timeout')),4000)
          pc.onicegatheringstatechange=()=>{
            if(pc.iceGatheringState==='complete'){clearTimeout(timer);resolve()}
          }
        })
        // Both test endpoints run in the same browser. A private mDNS
        // candidate cannot always be resolved on offline CI runners.
        // Offer only UDP loopback candidates, retaining the bound ports.
        const local=pc.localDescription.toJSON()
        local.sdp=local.sdp.split('\r\n').flatMap(line=>{
          if(!line.startsWith('a=candidate:')) return [line]
          const parts=line.split(' ')
          if(parts[2].toLowerCase()!=='udp' || parts[7]!=='host' || parts[4].includes(':')) return []
          parts[4]='127.0.0.1'
          return [parts.join(' ')]
        }).join('\r\n')
        return local
      }
      return localDescription(h,await h.createOffer())
    })
    const envelope=await host.sealDescription(localOffer)
    assert.ok(!envelope.includes('ice-ufrag'))
    const opened=await viewer.openDescription(envelope)
    const answer=await page.evaluate(async(desc)=>{
      await pcs[1].setRemoteDescription(desc)
      return localDescription(pcs[1],await pcs[1].createAnswer())
    },opened)
    const boundAnswer=await host.openDescription(await viewer.sealDescription(answer))
    await page.evaluate(desc=>pcs[0].setRemoteDescription(desc),boundAnswer)
    await page.waitForFunction(()=>video.videoWidth===640 && video.readyState>=2 && tx.readyState==='open' && rx.readyState==='open').catch(async error=>{
      console.log(await page.evaluate(()=>({peers:pcs.map(p=>[p.connectionState,p.iceConnectionState]),ready:video.readyState,
        width:video.videoWidth,channels:[tx.readyState,rx.readyState]})))
      throw error
    })
    assert.ok(await page.evaluate(()=>{
      const ctx=document.createElement('canvas').getContext('2d')
      ctx.drawImage(video,0,0)
      const [r,g,b]=ctx.getImageData(5,5,1,1).data
      return g>145 && r<90 && b<140
    }))
    const action={op:'sample',screen:0,value:'LumaDesk test\n中文 🌞'}
    if(control) {
      const packet=await viewer.send(action)
      const delivered=await page.evaluate(value=>new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error('Channel timeout')),3000)
        rx.onmessage=event=>{clearTimeout(timer);resolve(event.data)}
        tx.send(value)
      }),packet)
      assert.deepEqual(await host.receive(delivered),{screen:0,value:action.value})
    } else await assert.rejects(viewer.send(action),/view/)
    const notice=host.revoke('owner',id)
    await closing
    viewer.receiveRevocation(notice)
    assert.ok(await page.evaluate(()=>pcs.every(pc=>pc.connectionState==='closed') &&
      video.srcObject===null && track.readyState==='ended'))
    await assert.rejects(viewer.send(action),/expired/)
    assert.equal(host.list().length+viewer.list().length,0)
    console.log(b.platform,'→',a.platform,control?'control':'view only','synthetic WebRTC connected after restart and cleared on revoke')
  } finally {
    await page.close()
    hv.destroy()
    vv.destroy()
  }
}
async function main(){
  const browser=await chromium.launch()
  try {
    for(const [index,control] of [[1,true],[0,true],[1,false]]) await run(browser,index,control)
  } finally {await browser.close()}
}
main().catch(err=>{console.error(err.message);process.exitCode=1})
