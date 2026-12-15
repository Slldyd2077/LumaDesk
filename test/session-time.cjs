'use strict'

// Change only the test clock passed to the host lease. Keep the real
// clients, WebRTC, warning events, file channel and stop behavior.
const assert=require('node:assert/strict')
const {lab,pair,dump}=require('./device-desktop.cjs')
const {join}=require('node:path')
const fs=require('node:fs/promises')
const {randomBytes}=require('node:crypto')
const {setTimeout:delay}=require('node:timers/promises')

async function run(){
  const env=lab()
  const left=join(env.base,'Temporary'),right=join(env.base,'Archive')
  try{
    await fs.mkdir(left);await fs.mkdir(right)
    await fs.writeFile(join(left,'Long transfer.bin'),randomBytes(12*1024**2))
    const h=await env.boot('Larch',{lang:'en'}),v=await env.boot('Dawn',{lang:'zh',dark:true})
    await pair(h,v,{folder:right,transfer:true,agent:false,multi:false})
    const p=v.page
    await v.app.evaluate((_e,path)=>globalThis.lumaFolderChoice=path,left)
    const advance=ms=>h.app.evaluate((_e,n)=>globalThis.labState.advanceMs=n,ms)
    await v.row('Larch').locator('.deviceConnect').click()
    await v.live()
    await p.click('#filesButton')
    await p.click('.chooseLocal')
    const send=p.locator('[data-side=local] .queueItem')
    await send.waitFor()
    const pos=await send.boundingBox()
    await send.click()
    await p.click('#pauseAll')
    await p.waitForSelector('#fileQueue [data-phase=paused]')
    await advance(29*60*1000)
    await p.waitForSelector('#fileTime:enabled')
    assert.deepEqual(await send.boundingBox(),pos)
    await v.shot('file-time-limit')
    await p.click('#fileTime')
    await p.waitForSelector('#fileTime',{state:'hidden'})
    await advance(31*60*1000)
    await delay(2400)
    assert.equal(await p.isVisible('#fileDialog'),true)
    await p.click('#resumeAll')
    await p.waitForSelector('#fileQueue [data-phase=complete]',{timeout:65000})
    assert.deepEqual(await fs.readFile(join(left,'Long transfer.bin')),await fs.readFile(join(right,'Long transfer.bin')))
    await advance(60*60*1000)
    await p.waitForSelector('#fileTime:enabled')
    await advance(62*60*1000)
    await h.home();await v.home()
    assert.ok((await h.meta()).expiredAt>=60*60*1000)
    assert.equal(await p.isVisible('#fileDialog'),false)
    assert.ok(!(await h.trace()).some(t=>t.type==='key'||t.type==='button'))
    console.log('Synthetic clock crossed the idle boundary, explicit continuation protected the transfer, second deadline ended the call')
  }catch(error){await dump(env.apps.values());throw error}
  finally{await env.cleanup()}
}
run().catch(e=>{console.error(e.stack?.slice(0,560));process.exitCode=1})
