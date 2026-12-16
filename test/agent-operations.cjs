'use strict'

// Structured operations and legacy calls share a signed agent grant.
// Both clients are isolated, all native input remains dry-run.
const {lab,pair,dump}=require('./device-desktop.cjs')
const {until}=require('./trust-fixtures.cjs')
const {list}=require('../src/agent/tools.cjs')
const {randomBytes,createHash}=require('node:crypto')
const {setTimeout:delay}=require('node:timers/promises')
const {join}=require('node:path')
const fs=require('node:fs/promises')
const assert=require('node:assert/strict')
const digest=x=>createHash('sha256').update(x).digest('hex')
async function run(){
  const env=lab(),local=join(env.base,'Outbox'),remote=join(env.base,'Inbox')
  const note='Reviewed 文稿.txt',release='LumaDesk trial 0.8.0.bin'
  try{
    await fs.mkdir(local);await fs.mkdir(remote)
    const file=randomBytes(8*1024**2+19),copy=Buffer.from('Mixed case\n\n  文本 🌞')
    await fs.writeFile(join(local,release),file)
    await fs.writeFile(join(remote,note),copy)
    await fs.mkdir(join(remote,'Older'))
    await fs.writeFile(join(remote,'Older',note),'different')
    const h=await env.boot('Office',{lang:'zh'})
    const v=await env.boot('Studio',{lang:'zh',dark:true,focus:true,take:'operations'})
    const p=v.page
    const invoke=(name,args={})=>p.evaluate(({name,args})=>LumaDeskAgent.invoke(name,args),{name,args})
    const call=async(name,args={})=>{
      const result=await invoke(name,args)
      if(!result.ok && name!=='get_frame_status')console.error(name,result.error,
        (await invoke('get_frame_status',{deviceId:args.deviceId,sessionId:args.sessionId})).value,
        await p.evaluate(()=>({visible:document.visibilityState,focused:document.hasFocus(),active:document.activeElement?.id,
          feed:document.getElementById('viewer').dataset.feed,dialogs:document.querySelectorAll('dialog[open]').length})))
      assert.ok(result.ok,name+' · '+result.error)
      assert.equal(result.version,1)
      return result.value
    }
    const blocked=async(name,args,code)=>assert.equal((await invoke(name,args)).error,code,name)
    assert.deepEqual((await call('list_devices')).devices,[])
    assert.ok(await p.evaluate(names=>LumaDeskAgent.version===1 && names.every(name=>typeof LumaDeskAgent[name]==='function'),
      list().map(op=>op.name)))
    const deviceId=await pair(h,v,{folder:remote,transfer:true})
    const device={deviceId}
    assert.equal((await call('list_devices')).devices[0].deviceId,deviceId)
    assert.equal((await call('get_device_capabilities',device)).transfer,true)
    assert.equal((await call('list_displays',device)).displays.length,2)
    assert.equal((await call('get_device_status',device)).canConnect,true)
    await blocked('approve',device,'UNKNOWN_TOOL')
    await blocked('connect_device',{...device,origin:'ui'},'INVALID_ARGUMENT')
    await v.row('Office').locator('.deviceConnect').click()
    await v.live()
    assert.equal((await call('get_device_status',device)).sessionId,null)
    const real=(await v.snap()).rows[0].session
    await blocked('disconnect_device',{deviceId,sessionId:real},'SESSION_CHANGED')
    await p.click('#stop')
    await h.home();await v.home();await v.waitOnline()
    assert.ok((await call('connect_device',device)).pending)
    await v.live()
    await until(async()=>(await call('get_device_status',device)).sessionId)
    const sessionId=(await call('get_device_status',device)).sessionId
    const session={deviceId,sessionId}
    const frame=()=>call('get_frame_status',session)
    const status=()=>call('get_session_status',session)
    const bind=async()=>{const f=await frame();return {...session,display:f.display,generation:f.generation}}
    const first=await bind()
    assert.equal((await status()).name,'Office')
    assert.equal((await status()).owner,'visual')
    const picture=await frame()
    assert.ok(picture.confirmed)
    assert.ok((await call('wait_for_frame',{...first,afterFrame:picture.frame})).frame>picture.frame)
    assert.equal((await call('select_display',{...session,display:2})).display,2)
    await blocked('wait_for_frame',{...first,afterFrame:0},'TARGET_CHANGED')
    await blocked('select_display',{...session,display:3},'DISPLAY_NOT_ALLOWED')
    await blocked('find_file',{...await bind(),query:note,side:'remote'},'LOCAL_HANDOFF_REQUIRED')
    await v.app.evaluate((_e,path)=>globalThis.lumaFolderChoice=path,local)
    await p.click('#filesButton');await p.click('.chooseLocal')
    await p.waitForSelector('[data-side=local] .queueItem')
    await p.keyboard.press('Escape');await p.click('#resume')
    const switchMode=async(name,role)=>{
      await p.click('#shortcuts')
      await p.click(name)
      await p.waitForFunction(role=>document.getElementById('viewer').dataset.inputOwner===role&&
        document.getElementById('viewer').dataset.feed==='live',role)
      await until(async()=>(await status()).owner===role,10000)
      if(role==='tools')await require('./agent-target.cjs').ready(status,session)
    }
    await switchMode('#onlyObserve','observe')
    await v.shot('10-observe')
    await p.click('#video')
    await p.keyboard.press('Enter')
    await blocked('find_file',{...await bind(),query:note,side:'remote'},'LOCAL_HANDOFF_REQUIRED')
    await p.click('#resume');await v.live()
    await switchMode('#useTools','tools')
    await v.shot('11-tools')
    const preBlur=await bind()
    await p.evaluate(()=>window.dispatchEvent(new Event('blur')))
    assert.equal((await status()).owner,'paused')
    await blocked('find_file',{...preBlur,query:note,side:'remote'},'PAUSED')
    await p.click('#resume');await v.live()
    await switchMode('#useTools','tools')
    const target=await bind()
    await p.click('#video')
    await p.keyboard.press('Enter')
    await delay(120)
    assert.ok(!(await h.trace()).some(e=>e.type!=='release'))
    await blocked('get_focused_control',target,'NOT_ALLOWED')
    await blocked('get_foreground_application',target,'NOT_ALLOWED')
    await blocked('send_text',{...target,focusId:'a'.repeat(22),text:'Trial'},'NOT_ALLOWED')
    await blocked('send_shortcut',{...target,focusId:'a'.repeat(22),shortcut:'selectAll'},'NOT_ALLOWED')
    const localFile=(await call('find_file',{...target,query:release,side:'local'})).matches[0]
    const options=await call('find_file',{...target,query:note,side:'remote'})
    assert.equal(options.matches.length,2)
    assert.equal(options.result,'choose_exact_path')
    const remoteFile=options.matches.find(item=>item.relative===note)
    await blocked('send_file',{...target,fileId:remoteFile.fileId},'ITEM_CHANGED')
    const sendArgs={...target,fileId:localFile.fileId}
    const work=await call('send_file',sendArgs)
    const job={...target,transferId:work.transferId}
    await blocked('send_file',sendArgs,'ITEM_CHANGED')
    assert.equal((await call('pause_transfer',job)).state,'paused')
    assert.equal((await call('get_transfer_status',job)).verified,false)
    assert.ok(['running','queued'].includes((await call('resume_transfer',job)).state))
    const receipt=async args=>{
      let result
      await until(async()=>{
        await delay(140)
        result=await call('get_transfer_status',args)
        assert.ok(!['canceled','failed'].includes(result.state),result.errorCode)
        return result.verified
      },60000)
      return result
    }
    assert.equal((await receipt(job)).sha256,digest(file))
    assert.deepEqual(await fs.readFile(join(remote,release)),file)
    const pull=await call('receive_file',{...target,fileId:remoteFile.fileId})
    assert.equal((await receipt({...target,transferId:pull.transferId})).sha256,digest(copy))
    assert.deepEqual(await fs.readFile(join(local,note)),copy)
    await fs.unlink(join(remote,release))
    const again=(await call('find_file',{...target,query:release,side:'local'})).matches[0]
    const extra=await call('send_file',{...target,fileId:again.fileId})
    const task={...target,transferId:extra.transferId}
    await call('pause_transfer',task)
    await call('cancel_transfer',task)
    await until(async()=>(await call('get_transfer_status',task)).state==='canceled')
    assert.ok(!(await fs.readdir(remote)).some(x=>x.endsWith('.part')||x===release))
    await call('get_diagnostics',session)
    await v.app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.emit('before-input-event',
      {preventDefault(){}},{type:'keyDown',code:'F6'}))
    await until(async()=>(await status()).owner==='paused')
    await blocked('find_file',{...target,query:note,side:'remote'},'PAUSED')
    await p.click('#resume')
    await v.live()
    assert.equal((await status()).owner,'human')
    await blocked('find_file',{...target,query:note,side:'remote'},'TARGET_CHANGED')
    assert.ok((await call('disconnect_device',session)).disconnected)
    await h.home();await v.home()
    await blocked('get_session_status',session,'SESSION_CHANGED')
    assert.deepEqual(h.errors.concat(v.errors),[])
    console.log('22 operations registered. Caller, session, display, consent, observation, file selection, receipts, takeover and disconnect checked.')
  }catch(e){await dump(env.apps.values());throw e}
  finally{await env.cleanup()}
}
run().catch(e=>{console.error(e.stack?.slice(0,720));process.exitCode=1})
