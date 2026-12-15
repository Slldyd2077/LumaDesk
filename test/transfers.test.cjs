'use strict'
const assert = require('node:assert/strict')
const test = require('node:test')
const fs = require('node:fs/promises')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { randomBytes } = require('node:crypto')
const { setTimeout: delay } = require('node:timers/promises')
const { openFolder } = require('../src/folder.cjs')
const { portable,chunkBytes } = require('../src/transfers.cjs')
const { Queue,CHUNK,encode,decode } = require('../ui/file-channel.js')

async function fixture(t) {
  const dir=await fs.mkdtemp(join(tmpdir(),'lumadesk-transfer-'))
  const here=join(dir,'local'), there=join(dir,'remote')
  await fs.mkdir(here); await fs.mkdir(there)
  const l=await openFolder(here,{transfer:true}), r=await openFolder(there,{transfer:true})
  t.after(async () => {
    await Promise.all([l.close(),r.close()])
    await fs.rm(dir,{recursive:true,force:true,maxRetries:3})
  })
  const api=scope=>message=>scope.query(message,()=>true,()=>assert.fail('No file should open'))
  return {here,there,local:api(l),remote:api(r),l,r}
}
async function done(queue) {
  const end=Date.now()+8000
  while(queue.current || queue.jobs.some(j=>!['failed','complete','canceled'].includes(j.state))) {
    if (Date.now()>end) throw Error('Stalled transfer')
    await delay(10)
  }
}

test('frame boundaries, path separators, reserved names and transport direction are enforced', () => {
  assert.equal(CHUNK,chunkBytes)
  const bytes = randomBytes(CHUNK)
  const chunk=encode(4,{op:'write',job:3,offset:54321,bytes})
  assert.deepEqual(Buffer.from(decode(chunk,true).value.bytes),bytes)
  assert.throws(()=>decode(chunk,false))
  assert.throws(()=>decode(new ArrayBuffer(2),true))
  assert.throws(()=>encode(3,{bytes:randomBytes(65535)}))
  for (const file of ['../escape','a/b','c:\\other','..','CON.txt','a.b:ads',' .jar','test.','desktop.ini','autorun.inf','a\tb']) {
    assert.ok(!portable(file),file)
  }
  assert.ok(portable('桌面 文档 (2) ✨.txt'))
})

test('name-only consent grants no listing or file I/O',async t=>{
  const f=await fixture(t)
  const grant=await openFolder(f.there)
  for(const op of ['list','readStart','writeStart','read','write','finish']) {
    assert.equal((await grant.query({op},()=>true)).error,'denied')
  }
  await grant.close()
})

test('two directions, nested destinations, empty files, conflicts and per-item receipts',async t=>{
  const {here,there,local,remote}=await fixture(t)
  const sample = randomBytes(CHUNK*5+73)
  await fs.writeFile(join(here,'中文 & space.bin'),sample)
  await fs.writeFile(join(here,'empty.dat'),'')
  await fs.writeFile(join(there,'empty.dat'),'existing')
  await fs.mkdir(join(there,'test'))
  await fs.writeFile(join(there,'return.txt'),'return 🌞')
  const a=await local({op:'list'}), b=await remote({op:'list'})
  const get=(list,name)=>list.rows.find(r=>r.relative===name)
  const q=new Queue(local,remote,()=>{})
  q.enqueue(true,get(a,'empty.dat'))
  q.enqueue(true,get(a,'中文 & space.bin'),get(b,'test').id)
  q.enqueue(false,get(b,'return.txt'))
  q.enqueue(true,get(a,'empty.dat'),get(b,'test').id)
  await done(q)
  assert.deepEqual(q.jobs.map(j=>j.state),['failed','complete','complete','complete'])
  assert.equal(q.jobs[0].error,'exists')
  assert.equal(q.jobs[1].received,sample.length)
  assert.equal(await fs.readFile(join(there,'empty.dat'),'utf8'),'existing')
  assert.equal(await fs.readFile(join(here,'return.txt'),'utf8'),'return 🌞')
  assert.deepEqual(await fs.readFile(join(there,'test','中文 & space.bin')),sample)
  assert.equal((await fs.stat(join(there,'test','empty.dat'))).size,0)
})

test('pause, resume and cancellation stop at a bounded checkpoint and remove partial files',async t=>{
  const {here,there,local,remote}=await fixture(t)
  await fs.writeFile(join(here,'data.bin'),randomBytes(CHUNK*80))
  const item=(await local({op:'list'})).rows[0]
  let n=0
  const q=new Queue(local,remote,()=>{
    const job=q.current
    if(job?.state==='running' && job.received>0 && n===0) { n=1; q.pause(job) }
    if(job?.state==='running' && job.received>4*CHUNK && n===1) { n=2; q.cancel(job) }
  })
  q.enqueue(true,item)
  for(let i=0;i<100&&n===0;i++)await delay(10)
  assert.equal(q.current.state,'paused')
  const position=q.current.received
  await delay(50)
  assert.equal(q.current.received,position)
  assert.ok(position<=4*CHUNK)
  q.resume(q.current)
  await done(q)
  assert.equal(q.jobs[0].state,'canceled')
  assert.deepEqual(await fs.readdir(there),[])
})

test('no clobber on concurrent destination creation or bad digest, disconnect cleans the stage',async t=>{
  const {there,remote,r}=await fixture(t)
  for (const job of [1,2,3]) {
    const name='trial-'+job+'.bin'
    const res=await remote({op:'writeStart',job,name,size:0})
    assert.ok(res.ready)
    if(job===1) assert.equal((await remote({op:'finish',job,digest:'0'.repeat(64)})).error,'integrity')
    if(job===2) {
      await fs.writeFile(join(there,name),'original')
      const digest=require('node:crypto').createHash('sha256').digest('hex')
      assert.equal((await remote({op:'finish',job,digest})).error,'exists')
      assert.equal(await fs.readFile(join(there,name),'utf8'),'original')
    }
    if(job===3)await r.close()
  }
  assert.deepEqual(await fs.readdir(there),['trial-2.bin'])
})

test('a repeated agent action cannot enqueue a second transfer to the same destination', () => {
  const wait = () => new Promise(()=>{})
  const q = new Queue(wait,wait,()=>{})
  const item={id:'a',relative:'source/报告 2.txt',size:4}
  assert.ok(q.enqueue(true,item,null,'Folder'))
  assert.equal(q.enqueue(true,{...item,id:'new'},null,'Folder'),false)
  assert.equal(q.enqueue(false,item,null,'Local'),true)
  assert.equal(q.enqueue(true,item,'sub','Folder / sub'),true)
  assert.equal(q.jobs.length,3)
  assert.equal(q.jobs[0].destination,'Folder')
  assert.equal(q.jobs[2].destination,'Folder / sub')
  q.close()
})

test('the long-run pacing fixture never reorders disk reads when a later timer is already due',async t=>{
  const {here,l,local}=await fixture(t)
  const stats={paceMs:240}
  const bytes=randomBytes(3*CHUNK)
  await fs.writeFile(join(here,'paced.bin'),bytes)
  const entry=(await local({op:'list'})).rows[0]
  require('./paced-files.cjs').pace(l,stats)
  const call=(op,params)=>local({job:19,op,...params})
  assert.equal((await call('readStart',{id:entry.id})).size,bytes.length)
  // Keep timers from running until the third chunk is already due. This
  // simulates an event loop stall, without modifying any application clock.
  const first=call('read',{offset:0})
  const second=call('read',{offset:CHUNK})
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,200)
  const third=call('read',{offset:CHUNK*2})
  const results=await Promise.all([first,second,third])
  assert.deepEqual(results.map(r=>r.error),[undefined,undefined,undefined])
  assert.deepEqual(Buffer.concat(results.map(r=>r.bytes)),bytes)
  assert.equal(stats.transfers[19].count,3)
  assert.equal((await call('finish')).size,bytes.length)
})
