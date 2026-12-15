'use strict'
const {lab,pair,dump}=require('./device-desktop.cjs')
const {until}=require('./trust-fixtures.cjs')
const assert=require('node:assert/strict')
const {setTimeout:delay}=require('node:timers/promises')
// Inject the browser connection event while retaining a real encrypted data
// channel. This exercises recovery races, not a physical Wi-Fi interruption.
async function report(client,phase){
  await client.page.evaluate(phase=>{
    const pc=window.peerForTest
    if(phase==='healthy')delete pc.connectionState
    else Object.defineProperty(pc,'connectionState',{get:()=>phase,configurable:true})
    pc.dispatchEvent(new Event('connectionstatechange'))
  },phase)
}
async function run(){
  const env=lab()
  try{
    const a=await env.boot('Host',{lang:'zh'})
    const b=await env.boot('Viewer',{lang:'zh',dark:true,take:'recovery'})
    for(const client of [a,b])await client.page.evaluate(()=>{
      window.pr=[]
      const old=Recovery.create
      Recovery.create=options=>{
        for(const name of ['allow','ready','freeze','fail','send','connected']){
          const before=options[name]
          options[name]=(...args)=>{
            if(pr.length<120)pr.push([name,args[0]?.op||'', options.generation(),options.slot()])
            const v=before(...args)
            if(v?.then)v.then(ok=>{if(pr.length<120)pr.push([name,'finish',typeof ok==='boolean'?ok:null])},
              () =>pr.push([name,'failed']))
            return v
          }
        }
        const x=old(options),rx=x.receive
        x.receive=m=>{pr.push(['recv',m.op,m.generation,m.slot]);rx(m)}
        return x
      }
    })
    const id=await pair(a,b,{reverse:false})
    await b.row('Host').locator('.deviceConnect').click()
    await b.live()
    const p=b.page
    const down=async()=> (await a.trace()).filter(e=>e.type==='button' && e.down).length
    const box=await p.locator('#video').boundingBox()
    const x=box.x+box.width/2,y=box.y+box.height/2
    for(const side of ['both','viewer','host']){
      const lost=[...side==='viewer'?[b]:side==='host'?[a]:[a,b]]
      await p.mouse.move(x,y)
      await p.mouse.down()
      const before=await down()
      await delay(120)
      const expected=await down()
      assert.ok(expected>=before)
      for(const client of lost)await report(client,'disconnected')
      await b.wait(()=>document.getElementById('viewer').dataset.feed==='waiting')
      await p.mouse.up();await p.keyboard.press('Enter')
      await p.mouse.click(x,y)
      await b.shot('lost-'+side)
      await delay(280)
      for(const client of lost)await report(client,'healthy')
      await b.wait(()=>document.getElementById('viewer').dataset.feed==='local' &&
        document.querySelector('#video').videoWidth>0 && document.querySelector('#resume:not([hidden])'))
      await b.shot('back-'+side)
      await p.keyboard.press('Enter');await p.mouse.click(x,y)
      await delay(200)
      assert.equal(await down(),expected)
      assert.equal((await b.snap()).rows[0].id,id)
      await p.click('#resume');await b.live()
      await p.mouse.click(x,y)
      await until(async()=>await down()===expected+1)
    }
    console.log('Three same-association interruptions, fresh target, no stale clicks, explicit resume passed')
    await report(b,'disconnected')
    await a.app.evaluate(()=>globalThis.labDirectory.emergency())
    await b.home()
    await b.wait(()=>!!document.querySelector('#deviceHome [data-status=paused]'))
    assert.equal((await b.snap()).rows[0].canConnect,false)
    assert.equal((await a.snap()).rows[0].paused,true)
    await delay(550)
    assert.ok(await p.isHidden('#video'))
    assert.deepEqual(a.errors.concat(b.errors),[])
    console.log('Emergency stop during recovery prevents reconnect and persists suspension')
  }catch(e){
    for(const c of env.apps.values())console.log(c.id,JSON.stringify(await c.page.evaluate(()=>window.pr)))
    await dump(env.apps.values());throw e
  }
  finally{await env.cleanup()}
}
run().catch(e=>{console.error(e.stack?.slice(0,650));process.exitCode=1})
