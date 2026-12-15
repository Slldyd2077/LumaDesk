'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const fs = require('node:fs/promises')
const { openFolder, term, within } = require('../src/folder.cjs')

async function fixture(t) {
  const root = await fs.mkdtemp(join(tmpdir(),'lumadesk-scope-'))
  t.after(async () => fs.rm(root,{recursive:true,force:true,maxRetries:3}))
  const dir = join(root,'测试 目录')
  const outside = join(root,'outside')
  for (const name of [dir, outside, join(dir,'docs'), join(dir,'archive')]) await fs.mkdir(name)
  for (const sub of ['docs','archive']) await fs.writeFile(join(dir,sub,'版本 (2)🌞.txt'),'never transmitted')
  await fs.writeFile(join(outside,'版本 (2)🌞.txt'),'forbidden')
  await fs.symlink(outside,join(dir,'link'),process.platform === 'win32'?'junction':'dir')
  const folder = await openFolder(dir)
  t.after(()=>folder.close())
  const revealed=[]
  const request = (data,valid=()=>true) => folder.query(data,valid,file=>revealed.push(file))
  return { root,dir,folder,outside,request,revealed }
}
test('queries are file names, never commands, paths or wildcards', () => {
  for (const bad of ['', '.', '..', 'C:\\file', '/etc', '../hi', 'a/b', '*','?', 'path\nname', 'a'.repeat(181), null, 123]) assert.equal(term(bad),null)
  assert.equal(term('  Report.PDF  '),'report.pdf')
  assert.equal(within('/shared','/shared-more/item'),false)
})
test('duplicates stay distinct and Unicode metadata never includes an absolute path or file content', async t => {
  const {dir,request,revealed} = await fixture(t)
  const result = await request({op:'find',query:'版本 (2)🌞.txt'})
  assert.equal(result.total,2)
  assert.deepEqual(result.rows.map(x=>x.relative),['archive/版本 (2)🌞.txt','docs/版本 (2)🌞.txt'])
  const json = JSON.stringify(result)
  assert.ok(!json.includes('lumadesk-scope-') && !json.includes('never transmitted') && !json.includes('forbidden'))
  assert.deepEqual(revealed,[])
  const show = {op:'reveal',search:result.search,id:result.rows[1].id}
  assert.equal((await request({...show,id:'../outside'})).error,'expired')
  assert.equal((await request(show,()=>false)).error,'expired')
  assert.equal((await request(show)).requested,true)
  assert.deepEqual(revealed,[await fs.realpath(join(dir,'docs','版本 (2)🌞.txt'))])
})
test('replacement of a result or its parent cannot escape the selected folder', async t => {
  const {dir,outside,request,revealed} = await fixture(t)
  const result = await request({op:'find',query:'版本'})
  const show = {op:'reveal',search:result.search,id:result.rows[0].id}
  await fs.rename(join(dir,'archive'),join(dir,'old'))
  await fs.symlink(outside,join(dir,'archive'),process.platform === 'win32'?'junction':'dir')
  assert.equal((await request(show)).error,'changed')
  await fs.writeFile(join(dir,'docs','版本 (2)🌞.txt'),'changed')
  assert.equal((await request({...show,id:result.rows[1].id})).error,'changed')
  assert.deepEqual(revealed,[])
})
test('page tokens expire when a display is parked or the grant is closed', async t => {
  const {folder,dir,request} = await fixture(t)
  for (let i=0;i<9;i++) await fs.writeFile(join(dir,'Build '+i+'.exe'),'synthetic')
  const result = await request({op:'find',query:'build'})
  assert.equal(result.pages,2)
  assert.equal(result.rows.length,6)
  const page = { op:'page', search:result.search, index:1 }
  assert.equal((await request(page)).rows.length,3)
  folder.reset()
  assert.equal((await request(page)).error,'expired')
  folder.close()
  assert.equal((await request({op:'find',query:'build'})).error,'expired')
})
test('reject links as roots, revoked requests and moved grants', async t => {
  const {dir,root,request} = await fixture(t)
  await assert.rejects(openFolder(join(dir,'link')))
  await fs.rename(dir,join(root,'moved'))
  await fs.mkdir(dir)
  assert.equal((await request({op:'find',query:'版本'})).error,'changed')
})
