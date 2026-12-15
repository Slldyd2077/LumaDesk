'use strict'
// Run explicitly. Uses random binary payloads and a generated, moving
// desktop. Receipts and an independent digest of the final file must agree.
const assert=require('node:assert/strict')
const {createReadStream}=require('node:fs')
const fs=require('node:fs/promises')
const path=require('node:path')
const {randomBytes,createHash}=require('node:crypto')
const {setTimeout:delay}=require('node:timers/promises')
const {lab,pair,dump}=require('./device-desktop.cjs')
const MiB=1024**2,GiB=1024**3
const out=path.resolve(process.env.LUMA_TRANSFER_METRICS||'dist/office/file-throughput.json')
async function generate(file,size){
  const h=await fs.open(file,'wx')
  const sum=createHash('sha256')
  try{
    for(let remaining=size;remaining>0;remaining-=MiB){
      const block=randomBytes(Math.min(MiB,remaining))
      await h.writeFile(block)
      sum.update(block)
    }
    await h.sync()
  }finally{await h.close()}
  return sum.digest('hex')
}
async function digest(file){
  const sum=createHash('sha256')
  for await(const data of createReadStream(file))sum.update(data)
  return sum.digest('hex')
}
const free=async root=>{const {bavail,bsize}=await fs.statfs(root);return bavail*bsize}
async function run(){
  const env=lab(),left=path.join(env.base,'Pilot'),right=path.join(env.base,'Office')
  const results={platform:process.platform,version:require('../package.json').version,
    generated:'random bytes, real file channel, two co-located clients with synthetic displays',cases:[]}
  await fs.mkdir(path.dirname(out),{recursive:true})
  const save=()=>fs.writeFile(out,JSON.stringify(results,null,2)+'\n')
  try{
    await fs.mkdir(left);await fs.mkdir(right)
    const h=await env.boot('Birch',{lang:'en'}),v=await env.boot('Notebook',{lang:'en'})
    await pair(h,v,{folder:right,transfer:true,multi:false,agent:false})
    const p=v.page
    await v.app.evaluate((_e,dir)=>globalThis.lumaFolderChoice=dir,left)
    await v.row('Birch').locator('.deviceConnect').click()
    await v.live()
    await p.click('#filesButton')
    await p.click('.chooseLocal')
    await p.waitForSelector('[data-side=local] .refreshList')
    const lengths=process.env.LUMA_SIZE_SERIES==='quick'?[100*MiB,100*MiB]:process.env.LUMA_SIZE_SERIES==='large'?[5*GiB+1024]:
      [1024,MiB,100*MiB,500*MiB,GiB,...process.env.LUMA_INCLUDE_5G==='1'?[5*GiB+1024]:[]]
    for(const [i,bytes] of lengths.entries()){
      const send=i%2===0
      const row={bytes,direction:send?'push':'pull'}
      results.cases.push(row)
      if(await free(env.base)<bytes*2+4*GiB){
        row.skipped='volume headroom'
        await save();console.log(JSON.stringify(row));continue
      }
      const name='Review '+i+' · 测试.bin'
      const source=path.join(send?left:right,name),dest=path.join(send?right:left,name)
      const target=p.locator(send?'[data-side=local]':'[data-side=remote]')
      row.sha256=await generate(source,bytes)
      await target.locator('.refreshList').click()
      const button=target.locator('li').filter({hasText:name}).locator('.queueItem')
      await button.waitFor()
      const position=await button.boundingBox()
      const start=performance.now()
      await button.click()
      const receipt=p.locator('#fileQueue li').filter({hasText:name})
      await receipt.waitFor()
      let max=0,samples=0
      while(true){
        const {phase,received}=await receipt.evaluate(el=>({phase:el.dataset.phase,received:el.querySelector('progress').value}))
        assert.ok(received>=max && received<=bytes)
        max=received
        samples++
        if(phase==='complete')break
        if(['failed','canceled'].includes(phase))throw Error('Queue failed: '+await receipt.locator('.jobState').textContent())
        if(samples%10===0 && await free(env.base)<3*GiB){
          await receipt.locator('.cancelJob').click()
          throw Error('Stopped for volume headroom')
        }
        if(samples%16===0 && await p.isVisible('#fileTime:enabled')){
          await p.click('#fileTime')
          row.explicitIdleConfirmations=(row.explicitIdleConfirmations||0)+1
        }
        if(performance.now()-start>5800000)throw Error('Timeout')
        await delay(bytes>100*MiB?250:60)
      }
      row.elapsedMs=Math.round(performance.now()-start)
      row.MiBps=+(bytes/MiB*1000/row.elapsedMs).toFixed(2)
      row.progressSamples=samples
      assert.equal(await receipt.locator('.jobReceipt code').textContent(),row.sha256)
      assert.equal(max,bytes)
      assert.deepEqual(await button.boundingBox(),position)
      assert.equal((await fs.stat(dest)).size,bytes)
      assert.equal(await digest(dest),row.sha256)
      row.verified=true
      console.log(JSON.stringify(row))
      await save()
      await fs.unlink(source);await fs.unlink(dest)
    }
    await p.keyboard.press('Escape')
    await p.click('#stop')
    await h.home();await v.home()
    assert.deepEqual(h.errors.concat(v.errors),[])
    results.completed=true
  }catch(e){results.failure=e.name;await dump(env.apps.values());throw e}
  finally{await env.cleanup();await save()}
}
run().catch(e=>{console.error(e.stack?.slice(0,620));process.exitCode=1})
