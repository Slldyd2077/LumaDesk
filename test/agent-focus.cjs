'use strict'
const assert=require('node:assert/strict')
const {setTimeout:delay}=require('node:timers/promises')
const {lab,pair,dump}=require('./device-desktop.cjs')
const {until}=require('./trust-fixtures.cjs')
process.env.LUMA_FOCUS_FIXTURE='1'
async function run(){
  const env=lab()
  const app=process.platform==='darwin'?'textedit':'notepad'
  try{
    const h=await env.boot('Spruce',{lang:'zh'}),v=await env.boot('Notebook',{lang:'en',dark:true,focus:true,take:'windows'})
    const deviceId=await pair(h,v,{inspection:{apps:[app],activate:true,verify:true}})
    const p=v.page
    const command=async(name,args)=>{
      const r=await p.evaluate(({name,args})=>LumaDeskAgent.invoke(name,args),{name,args})
      assert.ok(!JSON.stringify(r).includes('Withheld text') && !JSON.stringify(r).includes('Private title'))
      return r.ok?r.value:{error:r.error}
    }
    const configure=flags=>h.app.evaluate((_e,f)=>Object.assign(labState,f),flags)
    assert.equal((await command('get_device_capabilities',{deviceId})).inspection,true)
    assert.ok((await command('connect_device',{deviceId})).pending)
    await v.live()
    await until(async()=>(await command('get_device_status',{deviceId})).sessionId)
    const sessionId=(await command('get_device_status',{deviceId})).sessionId
    const session={deviceId,sessionId}
    await p.click('#shortcuts')
    await p.click('#approvedApps')
    await p.waitForFunction(()=>document.querySelectorAll('#approvedList button').length===2)
    await v.shot('10-windows')
    await p.locator('#approvedList button').nth(1).click()
    await p.waitForFunction(()=>document.getElementById('target').textContent.includes('Studio'))
    await v.live()
    await p.click('#shortcuts')
    await p.click('#useTools')
    await p.waitForSelector('#viewer[data-input-owner=tools][data-feed=live]')
    const current=await require('./agent-target.cjs').ready(()=>command('get_session_status',session),session)
    const args={...session,generation:current.generation,display:current.display}
    assert.equal(args.display,2)
    const check=async()=>{await delay(140);return command('get_focused_control',args)}
    const submit=async focusId=>{
      return command('send_text',{...args,focusId,text:'LumaDesk test  中文 🌞'})
    }
    assert.equal((await command('get_foreground_application',args)).app,app)
    const ready=await check()
    assert.equal(ready.role,'document')
    assert.ok(ready.canType&&ready.multiline)
    const verified=await submit(ready.focusId)
    assert.equal(verified.verified,true,JSON.stringify(verified))
    assert.ok(verified.delivered&&verified.received&&verified.posted&&verified.newFrame)
    assert.equal((await submit(ready.focusId)).error,'FOCUS_UNCONFIRMED')
    const {focusId}=await check()
    await configure({stolen:true})
    assert.equal((await submit(focusId)).error,'FOCUS_UNCONFIRMED')
    await configure({stolen:false,sensitive:true})
    assert.equal((await check()).error,'FOCUS_UNAVAILABLE')
    await configure({sensitive:false,front:1})
    const other=await check()
    assert.equal(other.elsewhere,true)
    assert.equal(other.canType,false)
    assert.equal(other.focusId,undefined)
    await configure({front:3})
    assert.ok((await check()).error)
    await configure({front:2,mismatch:true})
    const mismatch=await submit((await check()).focusId)
    assert.equal(mismatch.verified,false)
    assert.equal(mismatch.outcome,'different')
    const target=await check()
    const posted=await command('send_shortcut',{...args,focusId:target.focusId,shortcut:'selectAll'})
    assert.ok(posted.posted&&!posted.verified)
    const stats=await h.meta()
    assert.equal(stats.actions,3)
    assert.deepEqual(stats.shortcut,process.platform==='darwin'?[55,0]:[29,30])
    await p.click('#resume')
    await v.live()
    assert.equal((await command('get_session_status',session)).owner,'human')
    await p.click('#stop');await v.home();await h.home()
    assert.deepEqual(h.errors.concat(v.errors),[])
    console.log('Isolated editor boundary: exact readback, wrong values, stale focus, unapproved screens, sensitive controls and named shortcuts checked')
  }catch(e){await dump(env.apps.values());throw e}
  finally{await env.cleanup()}
}
run().catch(e=>{console.error(e.stack?.slice(0,860));process.exitCode=1})
