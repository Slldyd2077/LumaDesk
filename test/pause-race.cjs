'use strict'

// Keep the actual WebRTC deselection handshake and hold its completion at
// the viewer. The two interruptions must survive subsequent call setup.
const {lab,pair,dump}=require('./device-desktop.cjs')
const {setTimeout:delay}=require('node:timers/promises')
const assert=require('node:assert/strict')
async function run(){
  const env=lab()
  try{
    const h=await env.boot('First')
    const b=await env.boot('Second')
    const v=await env.boot('Viewer')
    const first=await pair(h,v,{multi:false})
    const second=await pair(b,v,{multi:false})
    const p=v.page
    const call=id=>p.evaluate(id=>LumaDeskAgent.connect(id),id)
    for(const kind of ['pause','invitation']){
      await v.row('First').locator('.deviceConnect:enabled').waitFor()
      assert.ok((await call(first)).value.connecting)
      await v.live()
      await p.evaluate(()=>{
        const original=Surfaces.request
        window.parkReady=false
        Surfaces.request=async(s,item)=>{
          await original(s,item)
          if(item!==null)return
          Surfaces.request=original
          await new Promise(resolve=>{window.finishPark=resolve;window.parkReady=true})
        }
      })
      assert.ok((await call(second)).value.connecting)
      await p.waitForFunction(()=>window.parkReady)
      if(kind==='pause'){
        await v.app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.emit(
          'before-input-event',{preventDefault(){}},{type:'keyDown',code:'F6'}))
      }else{
        const invite=await p.evaluate(()=>Luma.invite('ws://127.0.0.1:4321',Luma.random(32),Date.now()+60000))
        await v.app.evaluate(({BrowserWindow},url)=>BrowserWindow.getAllWindows()[0].webContents.send('link',url),invite)
        await p.waitForSelector('#incoming')
      }
      await delay(130)
      await p.evaluate(()=>window.finishPark())
      await p.waitForFunction(()=>document.getElementById('target').textContent.includes('Second')&&
        document.getElementById('video').videoWidth>0&&['live','local'].includes(document.getElementById('viewer').dataset.feed))
      if(kind==='invitation')await p.click('#stay')
      await p.focus('#video')
      await p.keyboard.press('Enter')
      await delay(160)
      const keys=(await b.trace()).filter(e=>e.type==='key').length
      const feed=await p.getAttribute('#viewer','data-feed')
      console.log(kind,{feed,keys})
      assert.equal(feed,'local')
      assert.equal(keys,0)
      assert.ok(!(await h.trace()).some(e=>e.type==='key'))
      await p.click('#resume')
      await v.live()
      await p.click('#endAll')
      await Promise.all([h.home(),b.home(),v.home()])
    }
    assert.deepEqual(v.errors.concat(h.errors,b.errors),[])
  }catch(e){await dump(env.apps.values());throw e}
  finally{await env.cleanup()}
}
run().catch(e=>{console.error(e.stack?.slice(0,600));process.exitCode=1})
