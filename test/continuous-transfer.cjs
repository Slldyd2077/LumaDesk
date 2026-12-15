'use strict'

// Full regression uses the actual 30-minute clock. "smoke" exercises only
// flow and receipt assertions. Its output is never accepted for release.
const assert=require('node:assert/strict')
const {createHash,randomBytes}=require('node:crypto')
const {createReadStream}=require('node:fs')
const fs=require('node:fs/promises')
const {join,resolve}=require('node:path')
const {setTimeout:delay}=require('node:timers/promises')
const {lab,pair,dump}=require('./device-desktop.cjs')
const minute=60000,GiB=1024**3
const smoke=process.argv[2]==='smoke'
const out=resolve(process.env.LUMA_LONG_REPORT||'dist/transfer-'+process.platform+'.json')
const amount=(smoke?8*1024**2:GiB)+31
const duration=smoke?4800:32*minute
const full=process.argv[2]==='release'
const platform=process.platform
process.env.LUMA_PACED_FILES='1'

async function generate(file,bytes){
  const handle=await fs.open(file,'wx')
  const digest=createHash('sha256')
  try{
    for(let i=0;i<bytes;i+=1024**2){
      const chunk=randomBytes(Math.min(bytes-i,1024**2))
      await handle.writeFile(chunk)
      digest.update(chunk)
    }
    await handle.sync()
  }finally{await handle.close()}
  return digest.digest('hex')
}
async function hash(file){
  const digest=createHash('sha256')
  for await(const chunk of createReadStream(file))digest.update(chunk)
  return digest.digest('hex')
}
async function run(){
  assert.ok(smoke||full||process.argv[2]==='local')
  assert.ok(platform==='darwin'&&process.arch==='arm64'||platform==='win32'&&process.arch==='x64')
  if(full){
    assert.equal(process.env.GITHUB_ACTIONS,'true')
    assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted')
    assert.match(process.env.LUMA_TEST_SOURCE||'',/[\\/]app\.asar$/)
    assert.ok(!process.env.LUMA_DEVICE_ART&&!process.env.LUMA_TEST_PUBLIC_DEVICES)
  }
  const env=lab()
  const left=join(env.base,'Outgoing'),right=join(env.base,'Incoming')
  const version=require('../package.json').version
  const proof={schema:1,kind:full?'release':smoke?'smoke':'local',version,platform,arch:process.arch,
    commit:process.env.GITHUB_SHA,run:process.env.GITHUB_RUN_ID,artifact:process.env.LUMA_RELEASE_DIGEST,
    asar:full?await hash(process.env.LUMA_TEST_SOURCE):undefined,
    started:Date.now(),directions:[],passed:false}
  const save=()=>fs.writeFile(out,JSON.stringify(proof,null,2)+'\n')
  await fs.mkdir(require('node:path').dirname(out),{recursive:true})
  const checkSpace=async reservation=>{
    const stats=await fs.statfs(env.base)
    assert.ok(stats.bavail*stats.bsize>reservation+1.5*GiB,'Insufficient temporary storage')
  }
  try{
    await checkSpace(amount*2)
    await fs.mkdir(left);await fs.mkdir(right)
    const sample='Transfer 01 · 验收.bin'
    const local=join(left,sample),remote=join(right,sample)
    const expected=await generate(local,amount)
    const h=await env.boot('Recipient',{lang:'en'})
    const v=await env.boot('Controller',{lang:'en'})
    await pair(h,v,{folder:right,transfer:true,multi:false,agent:false})
    const p=v.page
    const events=async()=> (await h.trace()).filter(e=>e.type!=='release')
    const connected=async()=>{
      assert.equal(await h.page.getAttribute('body','data-state'),'sharing')
      assert.equal(await p.getAttribute('body','data-state'),'viewing')
      assert.equal(await p.evaluate(()=>peerForTest.connectionState),'connected')
      assert.equal(await h.page.evaluate(()=>peerForTest.connectionState),'connected')
      assert.equal((await events()).length,0,'Unexpected desktop input')
    }
    for(const endpoint of [v,h])await endpoint.app.evaluate((_e,ms)=>globalThis.labState.paceMs=ms,duration)
    await v.app.evaluate((_e,path)=>globalThis.lumaFolderChoice=path,left)
    await v.row('Recipient').locator('.deviceConnect').click()
    await v.live()
    const session=(await v.snap()).rows[0].session
    assert.ok(session)
    await p.click('#filesButton')
    await p.click('.chooseLocal')
    await p.waitForSelector('[data-side=local] .queueItem')
    for(const direction of ['send','receive']){
      const push=direction==='send'
      const dest=push?remote:local
      const src=push?local:remote
      if(!push){
        // Our own temporary source was already independently verified.
        await fs.unlink(local)
        await p.click('#clearJobs')
        await p.waitForSelector('#fileQueue li',{state:'detached'})
        await p.click('[data-side=remote] .refreshList')
      }
      await checkSpace(amount)
      await p.waitForSelector('[data-action='+direction+']:enabled')
      await connected()
      const row={direction,bytes:amount,first:Date.now(),max:0,samples:0,afterThreshold:false,
        source:expected,verified:false}
      proof.directions.push(row)
      await save()
      await p.click('[data-action='+direction+']')
      const job=p.locator('#fileQueue .transferRow')
      await job.waitFor()
      const id=await job.getAttribute('data-job')
      assert.equal(await job.getAttribute('data-direction'),direction)
      let previous=performance.now(),logged=-1
      for(;;){
        const {state,n}=await job.evaluate(el=>({state:el.dataset.phase,n:el.querySelector('progress').value}))
        if(!['queued','running','starting','verifying','complete'].includes(state)){
          const reason=(await job.locator('.jobState').textContent()).slice(0,120)
          console.error('Interrupted transfer', {direction,state,reason,received:n,elapsedMs:Date.now()-row.first,
            source:(await (push?v:h).meta()).transferErrors||[],destination:(await (push?h:v).meta()).transferErrors||[]})
          assert.fail('Unexpected transfer phase '+state)
        }
        assert.ok(n>=row.max && n<=amount)
        if(n>row.max)previous=performance.now()
        row.max=n
        row.samples++
        const elapsed=Date.now()-row.first
        if(elapsed>30*minute && state==='running' && n>0 && n<amount && !row.afterThreshold){
          await connected()
          assert.equal((await v.snap()).rows[0].session,session)
          row.afterThreshold=true
          row.thresholdBytes=n
          row.thresholdMs=elapsed
        }
        if(elapsed>=logged+minute || logged<0){
          await connected()
          await checkSpace(Math.max(0,amount-n))
          console.log(direction,'elapsed ms',elapsed,'acknowledged',n,'of',amount)
          logged=elapsed
          await save()
        }
        if(state==='complete')break
        assert.ok(elapsed<52*minute&&performance.now()-previous<150000,'No byte progress or transfer timed out')
        await delay(smoke?80:1800)
      }
      await connected()
      assert.equal((await v.snap()).rows[0].session,session)
      const data=(await h.meta()).transfers[id]
      assert.equal(data.op,push?'write':'read')
      assert.equal(data.bytes,amount)
      row.hostProgressMs=data.elapsed
      row.firstIO=data.first;row.lastIO=data.last
      row.chunks=data.count
      row.receipt=await job.locator('.jobReceipt code').textContent()
      row.saved=(await fs.stat(dest)).size
      row.destination=await hash(dest)
      assert.equal(row.receipt,expected)
      assert.equal(row.destination,expected)
      assert.equal(row.saved,amount)
      assert.equal(row.max,amount)
      assert.equal((await fs.stat(src)).size,amount)
      assert.equal(row.chunks,Math.ceil(amount/32768))
      if(!smoke){
        assert.ok(row.afterThreshold)
        assert.ok(data.elapsed>30*minute && data.last-data.first>30*minute)
      }
      row.verified=true
      row.elapsedMs=Date.now()-row.first
      console.log('Verified',direction,row.bytes,row.hostProgressMs,'ms, real SHA-256 and receiver receipt match')
      await save()
    }
    for(const file of [local,remote])await fs.unlink(file)
    // Cancel a real third job. The previous receipts and heartbeat must not
    // prevent the normal idle stop. No activity simulator or clock offset.
    await p.click('#clearJobs')
    await p.waitForSelector('#fileQueue li',{state:'detached'})
    const cancelName='Cancelled sample.bin'
    await generate(join(left,cancelName),8*1024**2)
    await v.app.evaluate(()=>globalThis.labState.paceMs=30000)
    await p.click('[data-side=local] .refreshList')
    await p.locator('[data-side=local] li').filter({hasText:cancelName}).locator('.queueItem').click()
    await p.waitForFunction(()=>document.querySelector('#fileQueue progress')?.value>=65536)
    await p.click('#pauseAll')
    await p.waitForSelector('#fileQueue [data-phase=paused]')
    await delay(1200)
    const position=await p.locator('#fileQueue progress').evaluate(el=>el.value)
    await delay(1300)
    assert.equal(await p.locator('#fileQueue progress').evaluate(el=>el.value),position)
    await p.click('#cancelAll')
    await p.waitForSelector('#fileQueue [data-phase=canceled]')
    assert.deepEqual(await fs.readdir(right),[])
    proof.canceled=true
    proof.lastProgress=Math.max(...Object.values((await h.meta()).transfers).map(v=>v.last))
    await connected()
    proof.remoteInputs=0
    if(!smoke){
      const start=Date.now()
      let logged=-1
      while(await h.page.getAttribute('body','data-state')==='sharing'){
        const elapsed=Date.now()-start
        if(elapsed>=logged+5*minute||logged<0){
          console.log('Waiting for normal idle expiry, elapsed ms',elapsed)
          logged=elapsed
        }
        assert.ok(Date.now()-proof.lastProgress<32*minute,'Idle protection did not resume')
        await delay(2000)
      }
      proof.idleMs=Date.now()-proof.lastProgress
      assert.ok(proof.idleMs>=30*minute-2000&&proof.idleMs<32*minute)
      await h.home();await v.home()
      assert.equal((await events()).length,0)
      assert.ok(!(await v.snap()).rows[0].session)
      proof.expired=true
    }
    assert.deepEqual(v.errors.concat(h.errors),[])
    proof.completed=Date.now()
    proof.passed=true
    console.log('Transfer exercise passed',proof.kind,proof.platform,proof.arch,proof.idleMs)
  }catch(e){
    proof.error=e.name
    await dump(env.apps.values()).catch(()=>{})
    throw e
  }finally{await save();await env.cleanup()}
}
run().catch(e=>{console.error(e.stack?.slice(0,750));process.exitCode=1})
