'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {validate,compare,checkDocs}=require('../scripts/release.cjs')
const m=require('../install.json')
test('release gate rejects mixed assets, stale links and invalid revisions',()=>{
  validate(m)
  for(const key of Object.keys(m.platforms)){
    for(const field of ['file','size','sha256']){
      const bad=structuredClone(m)
      bad.platforms[key][field]='bad'
      assert.throws(()=>validate(bad))
    }
  }
  assert.throws(()=>validate({...m,release:'v0.0.0-preview.0'}))
  for(const file of ['README.md','README.zh-CN.md']){
    const text=require('node:fs').readFileSync(file,'utf8')
    checkDocs(text,m)
    assert.throws(()=>checkDocs(text.replace(m.release,'v0.0.0-preview.1'),m))
  }
  assert(compare('0.10.0','0.9.9')>0)
  assert(compare('0.9.9','1.0.0')<0)
  assert.throws(()=>compare('0.9.9-beta','1.0.0'))
})

test('a mismatched archive cannot update the public manifest, even with a valid Windows package',t=>{
  const fs=require('node:fs')
  const path=require('node:path')
  const {spawnSync}=require('node:child_process')
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'preview-gate-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  fs.mkdirSync(path.join(dir,'scripts'))
  for(const file of ['scripts/release.cjs','install.json','README.md','README.zh-CN.md'])
    fs.copyFileSync(file,path.join(dir,file))
  fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({version:'99.0.0'}))
  const run=()=>spawnSync(process.execPath,['scripts/release.cjs','prepare','.'],{cwd:dir,encoding:'utf8'})
  for(const [os,file] of [['Windows','LumaDesk-Setup-x64.exe'],['macOS','LumaDesk-macOS-arm64-99.0.0.zip']]){
    const hash=require('node:crypto').createHash('sha256').update(os).digest('hex')
    fs.writeFileSync(path.join(dir,file),os)
    fs.writeFileSync(path.join(dir,'SHA256SUMS-'+os+'.txt'),hash+'  '+file+'\n')
  }
  const mac=path.join(dir,'LumaDesk-macOS-arm64-99.0.0.zip')
  fs.appendFileSync(mac,'corrupt')
  assert.notEqual(run().status,0)
  const manifest=()=>JSON.parse(fs.readFileSync(path.join(dir,'install.json')))
  assert.deepEqual(manifest(),m)
  fs.writeFileSync(mac,'macOS')
  const result=run()
  assert.equal(result.status,0,result.stderr)
  assert.equal(manifest().release,'v99.0.0-preview.1')
  for(const lang of ['README.md','README.zh-CN.md'])checkDocs(fs.readFileSync(path.join(dir,lang),'utf8'),manifest())
  assert.notEqual(run().status,0,'do not reuse a published version')
})
