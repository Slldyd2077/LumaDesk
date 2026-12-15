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
