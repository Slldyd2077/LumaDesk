'use strict'

// Opt in to public PeerServer with LUMA_TEST_PUBLIC_DEVICES=1. These are
// fresh test identities, with no screen, file, keyboard or operating system
// vault. Never print the wire packets, inbox IDs or handshake material.
const {harness,rights,pair,until,openTransport}=require('./trust-fixtures.cjs')
const {publicService}=require('../src/devices/transport.cjs')
const assert=require('node:assert/strict')
const {randomInt}=require('node:crypto')
const fs=require('node:fs')
const {setTimeout:delay}=require('node:timers/promises')
const shared=process.env.LUMA_TEST_PUBLIC_DEVICES==='1'
const output=process.env.LUMA_DEVICE_NETWORK
async function main(){
  const localPort=randomInt(49300,56400)
  const server=shared?publicService:'lan'
  let blackhole=false
  const open=opts=>{
    const wire=openTransport({...opts,localPort,onMessage:d=>{if(!blackhole)opts.onMessage(d)}})
    return {send:(...args)=>!blackhole && wire.send(...args),close:()=>wire.close()}
  }
  const h=harness({open})
  const data={transport:shared?'peerjs':'multicast-loopback'}
  let phase='pair'
  async function measure(name,fn){
    phase=name
    const start=performance.now()
    await fn()
    const ms=Math.round(performance.now()-start)
    data[name]=ms
    console.log(data.transport,name,ms,'ms')
  }
  try {
    let a=await h.boot('host'),b=await h.boot('viewer'),host,guest
    await measure('startup',async()=>{
      ;[guest,host]=await pair(a,b,{allow:rights(),server})
      await until(()=>a.list()[0].online && b.list()[0].canConnect,22000)
    })
    await measure('challenge',async()=>{
      b.connect(host,'ui')
      await until(()=>h.started[0],14000)
      const offer=h.started[0].spec
      a.ready(offer.id,shared?server:'ws://127.0.0.1:1245')
      await until(()=>h.started[1],14000)
      assert.equal(h.started[1].spec.secret,offer.secret)
      a.active(offer.id);b.active(offer.id);a.disconnected(offer.id);b.disconnected(offer.id)
    })
    await measure('graceful',async()=>{
      h.shut('host')
      await until(()=>b.list()[0].status==='offline',26000)
    })
    await delay(1200)
    await measure('restart',async()=>{
      a=await h.boot('host')
      await until(()=>b.list()[0].canConnect && a.list()[0].online,25000)
    })
    assert.equal(h.started.length,2)
    await measure('blackhole',async()=>{
      blackhole=true
      await until(()=>b.list()[0].status==='offline',26500)
    })
    await measure('recovery',async()=>{
      blackhole=false
      // No manual refresh. Neither interface reports a change after silent loss.
      await until(()=>b.list()[0].canConnect,15000)
    })
    await measure('localNetwork',async()=>{
      b.context.online=false;b.bus.refresh()
      assert.equal(b.list()[0].status,'network')
      b.context.online=true;b.bus.refresh()
      await until(()=>b.list()[0].canConnect,16000)
    })
    await measure('revoke',async()=>{
      a.revoke(guest)
      await until(()=>b.list()[0].revoked,12000)
      assert.throws(()=>b.connect(host,'ui'),/revoked/)
    })
    data.counters=b.bus.counters()
    assert.equal(h.started.length,2)
    data.passed=true
  }catch(e){
    console.error('Test stopped at',phase,e.code||e.name)
    process.exitCode=1
    data.failedAt=phase
  }finally{
    h.close()
    if(output)fs.writeFileSync(output,JSON.stringify(data,null,2)+'\n')
  }
}
main().catch(e=>{console.error(e.name);process.exitCode=1})
