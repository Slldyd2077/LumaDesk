'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {mkdtemp,realpath,rm,writeFile,readFile,readdir,symlink}=require('node:fs/promises')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {createHash}=require('node:crypto')
const {Readable}=require('node:stream')
const {setImmediate:next}=require('node:timers/promises')
const C=require('../src/updates/catalog.cjs')
const {updater}=require('../src/updates/manager.cjs')
const {outcome,validArchiveEntries,fingerprint}=require('../src/updates/installer.cjs')
const pin=require('../install.json')
const asset=C.parse(pin,'preview','windows_x64')
const release={tag_name:pin.release,draft:false,prerelease:true,html_url:'https://github.com/'+C.repo+'/releases/tag/'+pin.release,
  assets:[{name:asset.file,size:asset.size,digest:'sha256:'+asset.sha256,state:'uploaded',browser_download_url:asset.url}]}
test('release channel, repository, digest, size, signature and URL must agree',async()=>{
  assert.equal(C.match(asset,release).file,'LumaDesk-Setup-x64.exe')
  for(const change of [{channel:'stable'},{release:'v0.0.0-preview.1'},{repository:'owner/other'},{version:'1.2.3.4'}])
    assert.throws(()=>C.parse({...pin,...change},'preview','windows_x64'))
  for(const change of [{sha256:'0'.repeat(65)},{file:'other.exe'},{signature:'verified'},{size:2**31}])
    assert.throws(()=>C.parse({...pin,platforms:{windows_x64:{...pin.platforms.windows_x64,...change}}},'preview','windows_x64'))
  for(const change of [{draft:true},{prerelease:false},{assets:[]},{assets:[{...release.assets[0],size:123}]}])
    assert.throws(()=>C.match(asset,{...release,...change}))
  assert.equal(await C.catalog('stable','windows_x64',undefined,async()=>null),null)
  assert.equal((await C.catalog('preview','windows_x64',undefined,async url=>url.startsWith('https://raw.')?pin:release)).tag,pin.release)
  for(const u of ['file:///tmp/x','http://github.com/','https://github.com/owner/project','https://github.com@other.test',
    'https://release-assets.githubusercontent.com.attacker.test/','https://github.com:8100/download'])assert.throws(()=>C.redirect(u))
  assert.equal(C.compare('0.12.0','0.4.10')>0,true)
  assert.throws(()=>C.compare('1.0.0-preview','1.0.0'))
})
test('download reports actual bytes, refuses modified or incomplete files and removes failed stages',async t=>{
  const dir=await mkdtemp(join(await realpath(tmpdir()),'luma-catalog-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const original=Buffer.from('test download bytes')
  const info={...asset,size:original.length,sha256:createHash('sha256').update(original).digest('hex')}
  const seq=[]
  for(const contents of [Buffer.from('truncated'),Buffer.alloc(original.length),Buffer.alloc(original.length+1)]){
    await assert.rejects(()=>C.download(dir,info,()=>{},undefined,async()=>Readable.from([contents])),/integrity/)
    assert.deepEqual(await readdir(dir),[])
  }
  const controller=new AbortController()
  await assert.rejects(()=>C.download(dir,info,()=>controller.abort(),controller.signal,
    async()=>Readable.from([original.subarray(0,1),original.subarray(1)])))
  assert.deepEqual(await readdir(dir),[])
  const file=await C.download(dir,info,n=>seq.push(n),undefined,async()=>Readable.from([original.subarray(0,4),original.subarray(4)]))
  assert.deepEqual(seq,[4,original.length])
  assert.deepEqual(await readFile(file),original)
  const before=await fingerprint(dir)
  await writeFile(file,Buffer.alloc(original.length))
  await assert.rejects(()=>C.verify(file,info),/integrity/)
  assert.notEqual(before,await fingerprint(dir))
  await symlink(tmpdir(),join(dir,'other'),process.platform==='win32'?'junction':'dir')
  await assert.rejects(()=>fingerprint(dir))
})
test('zip path checks and restore receipt distinguish current, unconfirmed and failed versions',()=>{
  assert.ok(validArchiveEntries(['LumaDesk-darwin-arm64/LumaDesk.app/Contents/Info.plist']))
  const files=['LumaDesk-darwin-arm64/','LumaDesk-darwin-arm64/LICENSE']
  assert.ok(validArchiveEntries([...files,'__MACOSX/','__MACOSX/LumaDesk-darwin-arm64/','__MACOSX/LumaDesk-darwin-arm64/._LICENSE']))
  assert.equal(validArchiveEntries([...files,'__MACOSX/LumaDesk-darwin-arm64/._unknown']),false)
  assert.equal(validArchiveEntries([...files,'__MACOSX/LumaDesk-darwin-arm64/other']),false)
  assert.equal(validArchiveEntries([...files,files[1]]),false)
  for(const name of ['/tmp','LumaDesk-darwin-arm64/../outside','LumaDesk-darwin-arm64/d\\x','other/x']){
    assert.equal(validArchiveEntries([name]),false)
  }
  const note={schema:3,id:'e'.repeat(32),priorHash:'c'.repeat(64),before:'0.7.0',after:'0.7.1'}
  assert.ok(outcome(note,'0.7.1','installed').canRestore)
  for(const retry of ['pending','interrupted','recovered']){
    const after=outcome(note,'0.7.1','installed',retry)
    assert.ok(after.canRestore)
    assert.equal(after.outcome,retry==='recovered'?'recovered':'unconfirmed')
  }
  assert.equal(outcome(note,'0.7.0','installed','restored').outcome,'restored')
  assert.equal(outcome(note,'0.7.1','installed','restored').canRestore,false)
  assert.equal(outcome(note,'0.7.0','installed').canRestore,false)
  assert.equal(outcome(note,'0.7.0','restored').outcome,'restored')
  assert.equal(outcome(note,'0.7.0','recovered').outcome,'recovered')
  assert.equal(outcome({...note,id:'..'},'0.7.1','installed'),null)
  assert.equal(outcome({...note,schema:99},'0.7.1','installed'),null)
})
function fixture(){
  const records=[],state={idle:true,foreground:true,allow:false,started:0,quit:0,calls:0,auth:0}
  const prior={canRestore:true,previous:'0.5.0'}
  const io={version:'0.6.0',platform:'windows_x64',installed:true,previous:async()=>prior,
    idle:()=>state.idle,foreground:()=>state.foreground,changed:r=>records.push(r),
    prepare:async()=>({dir:'fixture',file:'payload'}),discard:async()=>{state.removed=true},
    inspect:async()=>state.signature||'unsigned',reveal:()=>{state.visible=true},
    confirm:async()=>{state.calls++;return state.allow},authorize:async()=>{
      state.auth++
      if(state.busyBeforeQuit)state.idle=false
      return async()=>{state.started++}
    },quit:()=>state.quit++}
  const future={...asset,version:'0.7.0',tag:'v0.7.0-preview.1'}
  const feed={...C,catalog:async()=>({...future,...state.changed}),download:async(_dir,a,progress)=>{
    progress(15);progress(a.size);return 'payload'
  },verify:async()=>true}
  return {api:updater(io,feed),state,feed,io,records}
}
test('review does not launch, decline is final and a release changed during review cannot install',async()=>{
  const {api,state,records}=fixture()
  assert.equal((await api.run('check','preview')).phase,'available')
  assert.equal((await api.run('download')).phase,'verified')
  assert.equal(records.find(r=>r.received>0).received,15)
  assert.equal(state.calls,0)
  assert.equal((await api.run('install')).phase,'verified')
  assert.equal(state.calls,1)
  assert.equal(state.auth,0)
  state.allow=true;state.changed={sha256:'d'.repeat(64)}
  assert.equal((await api.run('install')).error,'changed')
  assert.ok(state.removed)
  assert.equal(state.started+state.quit,0)
})
test('active session, foreground loss and unverifiable signature block updates or restore',async()=>{
  const {api,state}=fixture()
  state.idle=false
  await assert.rejects(api.run('check','preview'),/busy/)
  state.idle=true
  await api.run('check','preview')
  state.signature='unexpected'
  assert.equal((await api.run('download')).error,'signature')
  state.foreground=false
  assert.equal((await api.run('rollback')).error,'permission')
  state.signature='unsigned'
  state.foreground=true
  await api.run('download')
  state.allow=true;state.busyBeforeQuit=true
  assert.equal((await api.run('install')).error,'activity')
  assert.equal(state.started+state.quit,0)
})
test('cancel is bounded and silent upgrade, downgrade or rollback are impossible',async()=>{
  const {api,state,feed}=fixture()
  state.changed={version:'0.5.0'}
  assert.equal((await api.run('check','preview')).phase,'ahead')
  assert.equal((await api.run('download')).error,'changed')
  feed.catalog=(_channel,_platform,signal)=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason)))
  const checking=api.run('check','preview')
  await next()
  await api.run('cancel')
  assert.equal((await checking).error,'canceled')
  assert.equal((await api.run('rollback')).error,'rollback')
  assert.equal(state.calls+state.started+state.quit,0)
})
test('native handoff follows a separate explicit local confirmation and never reports premature success',async()=>{
  for(const op of ['install','rollback']){
    const {api,state}=fixture()
    await api.status()
    if(op==='install'){await api.run('check','preview');await api.run('download')}
    state.allow=true
    assert.equal((await api.run(op)).phase,'handoff')
    assert.equal(state.calls,1);assert.equal(state.started,1);assert.equal(state.quit,1)
    await assert.rejects(api.run(op),/busy/)
  }
})

test('a downloaded candidate can be discarded without handing off or losing a prior recovery point',async()=>{
  const {api,state}=fixture()
  await api.status()
  await api.run('check','preview')
  await api.run('download')
  const next=await api.run('cancel')
  assert.equal(next.verified,false)
  assert.equal(next.rollback,'0.5.0')
  assert.ok(state.removed)
  assert.equal(state.calls+state.started+state.quit,0)
})

test('the parent stays open until the helper reads the exact line and returns its own acknowledgement',async()=>{
  const {spawn}=require('node:child_process')
  const {handoff}=require('../src/updates/handoff.cjs')
  const boot=marker=>spawn(process.execPath,['-e',[
    "process.stdout.write('rea')",
    "setTimeout(()=>process.stdout.write('dy\\r\\n'),12)",
    "const lines=require('node:readline').createInterface({input:process.stdin})",
    "lines.once('line',value=>{if(value!=='apply')process.exit(1);console.log("+JSON.stringify(marker)+")})"
  ].join(';')],{stdio:['pipe','pipe','ignore'],windowsHide:true})
  let count=0
  await handoff(boot('accepted'),async()=>{count++},3500)
  await assert.rejects(()=>handoff(boot('unexpected'),async()=>{count++},3500),/install/)
  await assert.rejects(()=>handoff(boot('accepted'),async()=>{throw Error('activity')},3500),/activity/)
  assert.equal(count,2)
})

test('a failed follow-up update preserves the previous verified rollback record',async t=>{
  const home=await mkdtemp(join(await realpath(tmpdir()),'luma-update-log-'))
  t.after(()=>rm(home,{recursive:true,force:true}))
  const actual=new Map()
  const journal=require('../src/updates/journal.cjs').journal(home,async(note,version)=>{
    if(!actual.has(note.id))throw Error('No staging directory')
    return outcome(note,version,actual.get(note.id))
  })
  const a={schema:3,id:'1'.repeat(32),priorHash:'a'.repeat(64),before:'0.8.0',after:'0.8.1'}
  const b={...a,id:'2'.repeat(32),before:'0.8.1',after:'0.8.2'}
  const old=async()=>JSON.parse(await readFile(join(home,'last-update.json'),'utf8'))
  await journal.stage(a)
  assert.equal((await journal.current(a.before)).canRestore,false)
  actual.set(a.id,'installed')
  assert.equal((await journal.current(a.after)).previous,a.before)
  assert.deepEqual(await old(),a)
  await journal.stage(b)
  for(const value of [undefined,'pending','interrupted','recovered']){
    if(value)actual.set(b.id,value)
    const current=await journal.current(a.after)
    assert.ok(current.canRestore)
    assert.equal(current.previous,a.before)
    assert.deepEqual(await old(),a)
  }
  actual.set(b.id,'installed')
  await journal.current(a.after)
  assert.deepEqual(await old(),a)
  assert.equal((await journal.current(b.after)).previous,b.before)
  assert.deepEqual(await old(),b)
  await assert.rejects(journal.stage({...b,id:'../bad'}))
  assert.deepEqual(await old(),b)
})
