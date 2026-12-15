'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync, existsSync } = require('node:fs')
const path = require('node:path')
const manifest = require('../install.json')
const top = path.resolve(__dirname, '..')
const read = name => readFileSync(path.join(top,name),'utf8')

test('English and Chinese install instructions link to the pinned release and agent setup comes first', () => {
  assert.equal(manifest.repository, 'Slldyd2077/LumaDesk')
  assert.equal(manifest.schemaVersion, 1)
  assert.ok(manifest.release.startsWith('v' + manifest.version + '-preview.'))
  assert.ok(existsSync(path.join(top,'AGENTS.md')))
  for (const name of ['README.md','README.zh-CN.md']) {
    const doc = read(name).replaceAll('\r\n','\n')
    assert.ok(doc.indexOf('AGENTS.md') >= 0 && doc.indexOf('AGENTS.md') < doc.indexOf('hero.svg'))
    const prompt = doc.match(/\x60\x60\x60text\n([^]*?)\n\x60\x60\x60/)
    assert.ok(prompt?.[1].includes(manifest.repository), name + ' must include a copyable installation prompt')
    for (const item of Object.values(manifest.platforms)) {
      assert.ok(doc.includes('https://github.com/' + manifest.repository + '/releases/download/' + manifest.release + '/' + item.file))
      assert.ok(existsSync(path.join(top,item.installer)))
      assert.ok(item.size > 0 && Number.isSafeInteger(item.size))
      assert.match(item.sha256,/^[a-f0-9]{64}$/)
    }
  }
})
test('local links and artwork in both languages resolve from the document', () => {
  for (const name of ['docs/mcp.md','docs/mcp.zh-CN.md','docs/engineering.md','docs/engineering.zh-CN.md','docs/updates.md','docs/updates.zh-CN.md','docs/clipboard.md','docs/clipboard.zh-CN.md','docs/acceptance.md','docs/acceptance.zh-CN.md','docs/privacy.md','docs/privacy.zh-CN.md','docs/agent-devices.md','docs/agent-devices.zh-CN.md','docs/design.md','docs/design.zh-CN.md','docs/device-trust.md','docs/device-trust.zh-CN.md','review/devices/README.md','docs/agent-files.md','docs/agent-files.zh-CN.md','AGENTS.md','SECURITY.md','README.md','README.zh-CN.md','CONTRIBUTING.md',
    'docs/features.md','docs/features.zh-CN.md','docs/retest.md','docs/retest.zh-CN.md','docs/field-note.md','docs/field-note.zh-CN.md',
    'docs/latency.md','docs/latency.zh-CN.md','docs/comparison.md','docs/comparison.zh-CN.md','docs/pairing.md','docs/pairing.zh-CN.md']) {
    for (const [,raw] of read(name).matchAll(/(?:\]\(|(?:href|src)=")([^")#\s]+)/g)) {
      if (/^https:\/\//.test(raw)) continue
      assert.ok(existsSync(path.resolve(top,path.dirname(name),raw)),name + ' → ' + raw)
    }
  }
})

test('the package includes every local style module and UI resource; tokens remain the single theme source',()=>{
  const pack=read('scripts/package.cjs')
  for(const name of require('node:fs').readdirSync(path.join(top,'ui'))) {
    if(!/\.(css|html|js|svg)$/.test(name)) continue
    assert.ok(pack.includes("'ui/"+name+"'"),'Missing from package: '+name)
    if(!name.endsWith('.css'))continue
    const css=read('ui/'+name)
    assert.doesNotMatch(css,/transition\s*:\s*all\b|backdrop-filter\s*:|filter\s*:\s*blur/)
    if(name!=='tokens.css')assert.doesNotMatch(css,/#[0-9a-f]{3,8}\b/i,name)
  }
  const styles=require('node:fs').readdirSync(path.join(top,'ui')).filter(name=>
    name.endsWith('.css')&&!['style.css','stop.css','identify.css'].includes(name))
  const imported=[...read('ui/style.css').matchAll(/@import url\("([a-z-]+\.css)"\);/g)].map(m=>m[1])
  assert.equal(imported[0],'tokens.css')
  assert.deepEqual(imported.sort(),styles.sort(),'Missing, duplicate or unknown style module')
  const visit=folder=>{
    for(const file of require('node:fs').readdirSync(path.join(top,folder),{withFileTypes:true})){
      const name=folder+'/'+file.name
      if(file.isDirectory())visit(name)
      else if(name.endsWith('.cjs'))assert.ok(pack.includes("'"+name+"'"),'Unpackaged runtime: '+name)
    }
  }
  visit('src')
  assert.ok(!pack.includes('review/devices'))
})


test('capability matrix and the two operator guides stay synchronized',()=>{
  const {matrix}=require('../scripts/acceptance.cjs')
  const data=require('../docs/acceptance.json')
  assert.equal(matrix(data,'en'),read('docs/acceptance.md').replaceAll('\r\n','\n'))
  assert.equal(matrix(data,'zh'),read('docs/acceptance.zh-CN.md').replaceAll('\r\n','\n'))
})

test('both operator references cover exactly the shipped set of MCP tools',()=>{
  const expected=require('../src/agent/tools.cjs').list().map(t=>t.name).sort()
  for(const name of ['docs/mcp.md','docs/mcp.zh-CN.md']){
    const doc=read(name)
    const names=Array.from(doc.matchAll(/\x60([a-z]+_[a-z_]+)\x60/g),m=>m[1])
    assert.deepEqual([...new Set(names)].sort(),expected)
    assert.ok(doc.includes('UNCONFIRMED') && doc.includes('F6') && doc.includes('NOT_ALLOWED'))
  }
})
