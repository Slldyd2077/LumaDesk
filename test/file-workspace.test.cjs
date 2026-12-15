'use strict'

const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const path=require('node:path')
const {tmpdir}=require('node:os')
const {setTimeout:delay}=require('node:timers/promises')
const {randomBytes,createHash}=require('node:crypto')
const {createCheckpoints}=require('../src/transfer-checkpoints.cjs')
const {openFolder}=require('../src/folder.cjs')
const {Queue,CHUNK,terminal}=require('../ui/file-channel.js')

async function setup(t) {
  const base=await fs.mkdtemp(path.join(tmpdir(),'luma-workspace-'))
  const left=path.join(base,'Local'),right=path.join(base,'测试收件箱')
  await fs.mkdir(left);await fs.mkdir(right)
  const cp=createCheckpoints()
  let allowed=true
  const roots=[]
  const here=(...s)=>path.join(left,...s)
  const there=(...s)=>path.join(right,...s)
  async function open({grantId='pair',origin='ui',host=true,space,confirmReplace}={}){
    const shown=[]
    const api=folder=>message=>folder.query(message,()=>allowed,file=>shown.push(file))
    const l=await openFolder(left,{transfer:true}),r=await openFolder(right,{transfer:true,space})
    roots.push(l,r)
    for(const f of [l,r])f.configure({binding:cp.bind({grantId,origin,host:f===r?host:!host,allowed:()=>allowed}),confirmReplace})
    const read=api(l),write=api(r),q=new Queue(read,write,()=>{})
    return {l,r,read,write,q,shown,close:async keep=>Promise.all([l.close(keep),r.close(keep)])}
  }
  t.after(async()=>{
    await Promise.all(roots.map(f=>f.close()))
    await cp.close()
    await fs.rm(base,{recursive:true,force:true,maxRetries:3})
  })
  return {cp,left,right,here,there,open,revoke(){allowed=false}}
}
async function settled(queue){
  const stop=Date.now()+18000
  while(queue.current||queue.jobs.some(job=>!terminal(job))){
    if(Date.now()>stop)throw Error('Queue did not drain')
    await delay(5)
  }
}
const files=async send=>(await send({op:'list'})).rows
test('a tree transfer preserves nested and empty folders and reports skipped links, conflicts and every digest',async t=>{
  const {here,there,open}=await setup(t)
  const dir='工具 Office 04'
  const deep='文档 '+('长'.repeat(48))
  await fs.mkdir(here(dir,deep,'empty'),{recursive:true})
  const text='Hello  World 中文 \n\n  Indent'
  for(let i=0;i<42;i++)await fs.writeFile(here(dir,deep,'档案 '+i+'.txt'),text+i)
  await fs.mkdir(there(dir,deep),{recursive:true})
  await fs.writeFile(there(dir,deep,'档案 2.txt'),'prior')
  await fs.symlink(there(dir),here(dir,'link'),process.platform==='win32'?'junction':'dir')
  const {q,read,write,shown}=await open()
  const root=(await files(read))[0]
  q.enqueue(true,root)
  await settled(q)
  assert.equal(q.jobs[0].skipped,1)
  assert.equal(q.jobs.filter(j=>j.state==='folder').length,3)
  assert.equal(q.jobs.filter(j=>j.state==='complete').length,41)
  const failed=q.jobs.filter(j=>j.state==='failed')
  assert.equal(failed.length,1)
  assert.equal(failed[0].error,'exists')
  assert.equal(await fs.readFile(there(dir,deep,'档案 2.txt'),'utf8'),'prior')
  assert.equal(q.retry(failed[0],'keep'),true)
  await settled(q)
  assert.equal(failed[0].actualName,'档案 2 (2).txt')
  assert.equal(await fs.readFile(there(dir,deep,failed[0].actualName),'utf8'),text+2)
  for(const job of q.jobs.filter(j=>!j.item.directory)){
    const bytes=await fs.readFile(here(job.item.relative))
    assert.equal(job.digest,createHash('sha256').update(bytes).digest('hex'))
  }
  assert.deepEqual(shown,[])
  const id=failed[0].savedId
  assert.deepEqual(await write({op:'showSaved',id}),{requested:true,id})
  assert.deepEqual(shown,[await fs.realpath(there(dir,deep,failed[0].actualName))])
  assert.equal((await fs.readdir(there(dir,deep,'empty'))).length,0)
  assert.deepEqual((await fs.readdir(there(dir))),[deep])
})
test('multi-select, date/type/size sorting, pause all, resume all, cancel all, retry, skip and rename',async t=>{
  const {here,there,open}=await setup(t)
  for(const [i,name]of ['b.z','a.c','c.a'].entries()){
    await fs.writeFile(here(name),'a'.repeat(3-i))
    await fs.utimes(here(name),1000+i,1000+i)
    await fs.writeFile(there(name),'existing')
  }
  const {q,read}=await open()
  for(const [sort,first]of [['modified','b.z'],['size','c.a'],['type','c.a'],['name','a.c']]){
    const list=await read({op:'list',sort})
    assert.equal(list.rows[0].relative,first)
    assert.equal((await read({op:'list',sort,descending:true})).rows.at(-1).relative,first)
  }
  const items=await files(read)
  assert.equal(q.batch(true,items),3)
  q.pauseAll()
  assert.ok(q.jobs.every(j=>j.state==='paused'))
  q.resumeAll()
  await settled(q)
  assert.ok(q.jobs.every(j=>j.error==='exists'))
  q.retry(q.jobs[0],'skip')
  q.retry(q.jobs[1],'rename','renamed.z')
  q.retry(q.jobs[2],'keep')
  await settled(q)
  assert.deepEqual(q.jobs.map(j=>j.state),['skipped','complete','complete'])
  assert.equal((await fs.readFile(there('renamed.z'),'utf8')),'aaa')
  assert.equal((await fs.readFile(there('c (2).a'),'utf8')),'a')
  q.clear();q.batch(true,items);q.pauseAll();q.cancelAll()
  await settled(q)
  assert.ok(q.jobs.every(j=>j.state==='canceled'))
})
test('only the local receiver confirms replacement, a second writer aborts, a confirmed file is kept',async t=>{
  const {here,there,open}=await setup(t)
  await fs.writeFile(here('doc.txt'),'new')
  await fs.writeFile(there('doc.txt'),'old')
  const req={op:'writeStart',name:'doc.txt',job:1,size:3,conflict:'replace'}
  assert.equal((await (await open()).write(req)).error,'localOnly')
  assert.equal((await (await open({confirmReplace:async()=>false})).write(req)).error,'declined')
  const first=await open({confirmReplace:async()=>true})
  assert.ok((await first.write(req)).ready)
  await fs.writeFile(there('doc.txt'),'a second writer')
  await first.write({op:'write',job:1,offset:0,bytes:Buffer.from('new')})
  const digest=createHash('sha256').update('new').digest('hex')
  assert.equal((await first.write({op:'finish',job:1,digest})).error,'changed')
  const {read,write}=await open({confirmReplace:async({size})=>size===3})
  const q=new Queue(write,read,()=>{})
  q.enqueue(false,(await files(read))[0])
  await settled(q)
  assert.ok(q.retry(q.jobs[0],'replace'))
  await settled(q)
  assert.equal(q.jobs[0].state,'complete')
  assert.equal(await fs.readFile(there('doc.txt'),'utf8'),'new')
  assert.equal(await fs.readFile(there(q.jobs[0].previous),'utf8'),'a second writer')
})
test('real drops resolve only within this selected root, no links or traversal, no write access from search',async t=>{
  const {open,here,there}=await setup(t)
  await fs.mkdir(here('Test'))
  await fs.writeFile(here('one.txt'),'sample')
  await fs.writeFile(there('two.txt'),'private')
  await fs.symlink(there(),here('door'),process.platform==='win32'?'junction':'dir')
  const {l,read}=await open()
  const list=await l.drop([await fs.realpath(here('Test')),await fs.realpath(here('one.txt'))],()=>true)
  assert.deepEqual(list.rows.map(r=>r.relative),['Test','one.txt'])
  for(const name of ['..','a\\b','a/b','.dot','CON.txt','LPT¹.txt','dir:ads','x.']){
    assert.equal((await read({op:'mkdir',name})).error,'name')
  }
  const folder=await openFolder(here())
  for(const op of ['tree','treePage','mkdir','showSaved','readPrefix'])assert.equal((await folder.query({op},()=>true)).error,'denied')
  await folder.close()
  assert.ok((await l.drop([there('two.txt')],()=>true)).error)
  assert.ok((await l.drop([path.join(await fs.realpath(here()),'door','two.txt')],()=>true)).error)
  assert.ok((await l.drop([here('one.txt')],()=>false)).error)
  assert.ok((await read({op:'mkdir',name:'door'})).error)
})
async function park(f){
  const bytes=randomBytes(CHUNK*9+9)
  const name='source.bin'
  await fs.writeFile(f.here(name),bytes)
  const a=await f.open()
  const job=1
  const item=(await files(a.read))[0]
  const meta=await a.read({op:'readStart',job,id:item.id})
  assert.ok(meta.stamp)
  await a.write({op:'writeStart',job,...meta})
  for(let i=0;i<3;i++){
    const offset=i*CHUNK
    const {bytes:chunk}=await a.read({op:'read',job,offset})
    await a.write({op:'write',job,offset,bytes:chunk})
  }
  await a.close(true)
  assert.equal(f.cp.size,1)
  assert.equal(f.cp.bytes,CHUNK*3)
  return {name,bytes,meta}
}
test('a reconnect requires the same grant, origin, transfer direction and a fresh source match',async t=>{
  const f=await setup(t)
  const {name,bytes}=await park(f)
  const a=await f.open()
  const item=(await files(a.read))[0]
  for(const other of [{grantId:'different'},{origin:'agent'},{host:false}]){
    const b=await f.open(other)
    const data=await b.read({op:'readStart',id:(await files(b.read))[0].id,job:1})
    assert.equal((await b.write({op:'writeStart',job:1,...data})).offset,undefined)
    await b.close()
  }
  a.q.enqueue(true,item)
  await settled(a.q)
  assert.equal(a.q.jobs[0].resumed,3*CHUNK)
  assert.equal(a.q.jobs[0].state,'complete')
  assert.equal(f.cp.size,0)
  assert.deepEqual(await fs.readFile(f.there(name)),bytes)
})
test('changed source cannot claim old bytes and revocation purges the detached checkpoint',async t=>{
  const f=await setup(t)
  const {bytes,name}=await park(f)
  await fs.writeFile(f.here(name),randomBytes(bytes.length))
  await fs.utimes(f.here(name),100,100)
  const a=await f.open()
  a.q.enqueue(true,(await files(a.read))[0])
  await settled(a.q)
  assert.equal(a.q.jobs[0].resumed,undefined)
  assert.equal(f.cp.size,1)
  f.revoke()
  await f.cp.invalidate()
  assert.equal(f.cp.size,0)
  assert.deepEqual(await fs.readdir(f.right),[name])
})
test('tampered partial file, false prefix and disk shortage fail without publication',async t=>{
  const f=await setup(t)
  const {meta}=await park(f)
  const [part]=await fs.readdir(f.right)
  await fs.writeFile(f.there(part),randomBytes(3*CHUNK))
  const a=await f.open()
  const result=await a.write({op:'writeStart',job:1,...meta})
  assert.ok(['changed','integrity'].includes(result.error))
  assert.deepEqual(await fs.readdir(f.right),[])
  await a.read({op:'readStart',job:2,id:(await files(a.read))[0].id})
  assert.equal((await a.read({op:'readPrefix',job:2,offset:CHUNK,proof:'0'.repeat(64)})).error,'integrity')
  const b=await f.open({space:async()=>({bavail:0n,bsize:4096n})})
  assert.equal((await b.write({op:'writeStart',job:3,...meta})).error,'space')
  assert.deepEqual(await fs.readdir(f.right),[])
})

test('extended write frames carry the approved display generation and preserve legacy frames',()=>{
  const {encode,decode}=require('../ui/file-channel.js')
  const input={op:'write',job:12,offset:2**32+1024,bytes:randomBytes(CHUNK),slot:2,generation:405}
  const data=encode(4,{...input,version:2})
  const decoded=decode(data,true).value
  assert.equal(decoded.slot,2)
  assert.equal(decoded.generation,405)
  assert.equal(decoded.offset,input.offset)
  assert.deepEqual(Buffer.from(decoded.bytes),input.bytes)
  assert.throws(()=>decode(data,false))
  assert.throws(()=>encode(3,{...input,version:2,slot:null}))
  const old=encode(4,input)
  assert.equal(decode(old,true).value.slot,undefined)
  assert.throws(()=>decode(data.slice(0,20),true))
})
