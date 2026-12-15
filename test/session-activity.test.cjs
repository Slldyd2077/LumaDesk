'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {openFolder}=require('../src/folder.cjs')
const {activity,idleMs,lifetimeMs}=require('../src/session-activity.cjs')
const {createHash}=require('node:crypto')
const {validate}=require('../scripts/check-long-transfer.cjs')
const bytes=32768
async function workspace(t){
  const root=await fs.mkdtemp(join(tmpdir(),'luma-session-'))
  const folder=await openFolder(root,{transfer:true})
  let time=0,events=0,authorized=true
  const limit=activity(true,()=>time)
  folder.configure({progress(){events++;assert.ok(authorized);assert.ok(limit.touch())}})
  const op=message=>folder.query({job:1,...message},()=>authorized&&limit.current(),()=>{})
  t.after(async()=>{await folder.close();await fs.rm(root,{force:true,recursive:true,maxRetries:3})})
  return {op,root,limit,events:()=>events,at:value=>{time=value},revoke:()=>{authorized=false}}
}
test('active sends survive the idle boundary and return to normal idle expiry after the final write',async t=>{
  const f=await workspace(t)
  const data=Buffer.alloc(bytes,3)
  const hash=createHash('sha256')
  assert.ok((await f.op({op:'writeStart',name:'copy.bin',size:3*bytes})).ready)
  let total=0
  for(let i=0;i<3;i++){
    f.at((i+1)*20*60000)
    const r=await f.op({op:'write',offset:total,bytes:data})
    hash.update(data)
    total+=bytes
    assert.equal(r.received,total)
    assert.ok(f.limit.current())
    assert.equal(f.events(),i+1)
  }
  assert.ok((await f.op({op:'finish',digest:hash.digest('hex')})).saved)
  assert.equal(f.events(),3)
  f.at(60*60000+idleMs)
  assert.equal(f.limit.current(),false)
  assert.equal(f.limit.touch(),false)
})
test('reading new bytes extends an authorized outgoing stream, cancel restores expiry',async t=>{
  const f=await workspace(t)
  await fs.writeFile(join(f.root,'source.bin'),Buffer.alloc(bytes*4))
  const [{id}]=(await f.op({op:'list'})).rows
  await f.op({op:'readStart',id})
  for(let i=0;i<3;i++){
    f.at((i+1)*idleMs/2)
    const result=await f.op({op:'read',offset:i*bytes})
    assert.equal(result.bytes.length,bytes)
  }
  assert.equal(f.events(),3)
  assert.ok((await f.op({op:'abort'})).aborted)
  f.at(idleMs*2.5)
  assert.equal(f.limit.current(),false)
})
test('pause, stalled upload, invalid offsets, metadata and old grants are never progress',async t=>{
  for(const kind of ['pause','offset','list','empty','revoked','start','stall']){
    const f=await workspace(t)
    const data=Buffer.alloc(bytes)
    if(kind!=='list')await f.op({op:'writeStart',name:'test.bin',size:bytes*2})
    if(kind==='pause')await f.op({op:'write',bytes:data,offset:0})
    f.at(idleMs-1)
    if(kind==='offset')assert.equal((await f.op({op:'write',bytes:data,offset:3})).error,'offset')
    if(kind==='empty')assert.equal((await f.op({op:'write',bytes:Buffer.alloc(0),offset:0})).error,'offset')
    if(kind==='list')await f.op({op:'list'})
    if(kind==='start')await f.op({op:'writeStart',name:'next.bin',size:1})
    if(kind==='revoked'){
      f.revoke()
      assert.equal((await f.op({op:'write',bytes:data,offset:0})).error,'expired')
    }
    assert.equal(f.events(),kind==='pause'?1:0)
    f.at(idleMs)
    assert.equal(f.limit.current(),false,kind)
    assert.equal((await f.op({op:'write',bytes:data,offset:0})).error,'expired')
  }
})
test('a continuous stream cannot extend four hours, revive a stopped grant or convert a viewer into a controller',()=>{
  let time=0
  const limit=activity(true,()=>time)
  const view=activity(false,()=>time)
  const stopped=activity(true,()=>time)
  stopped.close()
  assert.equal(stopped.touch(),false)
  for(;time<lifetimeMs;time+=60000){
    assert.equal(limit.touch(),true)
    assert.equal(view.touch(),false)
    assert.equal(view.current(),true)
  }
  assert.equal(limit.current(),false)
  assert.equal(limit.touch(),false)
  assert.equal(view.current(),false)
})
test('the release check rejects skipped, simulated, partial, wrong-architecture and short receipts',()=>{
  const commit='f'.repeat(40),run='1276',hash='a'.repeat(64),size=1024**3+31
  const manifest={version:'0.7.1',platforms:{macos_arm64:{sha256:hash},windows_x64:{sha256:'d'.repeat(64)}}}
  const proof={schema:1,kind:'release',version:manifest.version,arch:'arm64',platform:'darwin',commit,run,
    artifact:hash,asar:hash,started:1,remoteInputs:0,passed:true,expired:true,canceled:true,
    directions:['send','receive'].map((direction,i)=>({direction,first:1+i*2000000,firstIO:2+i*2000000,
      lastIO:1900002+i*2000000,elapsedMs:1901000,hostProgressMs:1900000,samples:950,afterThreshold:true,
      thresholdMs:1801000,thresholdBytes:size-1000,chunks:Math.ceil(size/bytes),verified:true,
      bytes:size,saved:size,max:size,source:hash,receipt:hash,destination:hash})),
    lastProgress:4000000,completed:5800000,idleMs:1800000}
  const check=p=>validate(p,'darwin',manifest,commit,run)
  check(proof)
  for(const patch of [{passed:false},{arch:'x64'},{run:'1'},{commit:''},{artifact:'f'.repeat(64)},
    {expired:false},{canceled:false},{remoteInputs:1},{idleMs:100},{kind:'local'},{kind:'smoke'},{directions:[]}]){
    assert.throws(()=>check({...proof,...patch}))
  }
  for(const patch of [{afterThreshold:false},{receipt:'0'.repeat(64)},{elapsedMs:42},{hostProgressMs:1800000},
    {lastIO:100},{thresholdBytes:size},{samples:0},{saved:0},{chunks:5},{verified:false}]){
    const changed=structuredClone(proof)
    Object.assign(changed.directions[1],patch)
    assert.throws(()=>check(changed))
  }
})

test('both the installer and the publish gate depend directly on the release plan and matching receipts',()=>{
  const yml=require('node:fs').readFileSync(join(__dirname,'../.github/workflows/install.yml'),'utf8').replaceAll('\r','')
  const acceptance=yml.split('  acceptance:')[1].split('  long-transfer:')[0]
  assert.match(acceptance,/needs: \[plan, assemble\]/)
  assert.match(acceptance,/LUMA_REQUIRE_LONG_TRANSFER: .*needs\.plan\.outputs\.mode == 'build'/)
  assert.match(acceptance,/if-no-files-found: error/)
  assert.match(yml,/needs\.long-transfer\.result == 'success'/)
  assert.match(yml,/required\.push\('build','long-transfer'\)/)
})
