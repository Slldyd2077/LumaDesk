'use strict'
const fs = require('node:fs')
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { execFileSync } = require('node:child_process')
const path = require('node:path')
const repo = 'Slldyd2077/LumaDesk'
const version = require('../package.json').version
const previous = require('../install.json')
const read = f => fs.readFileSync(f, 'utf8')
const sha = f => createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const platforms = { windows_x64: 'Windows', macos_arm64: 'macOS' }
const docs = ['README.md','README.zh-CN.md']
const json = value => JSON.stringify(value,null,2)+'\n'
function parts(v) {
  assert.match(v,/^(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})$/)
  return v.split('.').map(Number)
}
function compare(a,b) {
  const x=parts(a),y=parts(b)
  return x[0]-y[0] || x[1]-y[1] || x[2]-y[2]
}
function validate(m) {
  parts(m.version)
  assert.equal(m.repository,repo)
  assert.equal(m.channel,'preview')
  assert.equal(m.schemaVersion,1)
  assert(m.release.startsWith('v'+m.version+'-preview.') && /-preview\.[1-9]\d*$/.test(m.release))
  for (const key of Object.keys(platforms)) {
    const p=m.platforms[key]
    assert.equal(p.file,key==='windows_x64'?'LumaDesk-Setup-x64.exe':'LumaDesk-macOS-arm64-'+m.version+'.zip')
    assert(Number.isSafeInteger(p.size) && p.size>0)
    assert.match(p.sha256,/^[a-f0-9]{64}$/)
  }
}
function checkDocs(text,m) {
  const base='https://github.com/'+repo+'/releases/'
  for(const file of [...Object.values(m.platforms).map(p=>p.file)])
    assert(text.includes(base+'download/'+m.release+'/'+file+'"'),file)
  assert(text.includes(base+'download/'+m.release+'/probe.html)'))
  assert(text.includes(base+'tag/'+m.release+'"><strong>'))
  for(const [,tag] of text.matchAll(/\/releases\/(?:download|tag)\/([^/"\s)]+)/g)) assert.equal(tag,m.release)
}
function prepare(dir) {
  validate(previous)
  assert(compare(version,previous.version)>0,'Increment package.json before publishing')
  const next=structuredClone(previous)
  next.version=version
  next.release='v'+version+'-preview.1'
  next.platforms.macos_arm64.file='LumaDesk-macOS-arm64-'+version+'.zip'
  for(const [key,os] of Object.entries(platforms)) {
    const p=next.platforms[key], file=path.join(dir,p.file)
    p.size=fs.statSync(file).size
    p.sha256=sha(file)
    assert.equal(read(path.join(dir,'SHA256SUMS-'+os+'.txt')).trim(),p.sha256+'  '+p.file)
  }
  validate(next)
  for(const doc of docs) {
    const text=read(doc).replaceAll(previous.release,next.release)
      .replaceAll(previous.platforms.macos_arm64.file,next.platforms.macos_arm64.file)
      .replace('Preview '+previous.version+'<','Preview '+version+'<')
      .replace('预览版 '+previous.version+'<','预览版 '+version+'<')
    checkDocs(text,next)
    fs.writeFileSync(doc,text)
  }
  fs.writeFileSync('install.json',json(next))
}
function download(m,p,file) {
  validate(m)
  execFileSync('curl',['-q','-fsSL','--proto','=https','--proto-redir','=https','--retry','4',
    '--connect-timeout','20','--max-time','420','-o',file,
    'https://github.com/'+repo+'/releases/download/'+m.release+'/'+p.file],{stdio:'inherit'})
  assert.equal(fs.statSync(file).size,p.size)
  assert.equal(sha(file),p.sha256)
  console.log('Verified',p.file,p.sha256)
}
function audit(dir) {
  validate(previous)
  assert.equal(previous.version,version)
  for(const doc of docs) checkDocs(read(doc),previous)
  fs.mkdirSync(dir,{recursive:true})
  for(const p of [...Object.values(previous.platforms),...['docs/probe.html','docs/trial.csv','install.json'].map(file=>({
    file:path.basename(file),size:fs.statSync(file).size,sha256:sha(file)
  }))]) download(previous,p,path.join(dir,p.file))
  for(const [key,os] of Object.entries(platforms)) {
    const p=previous.platforms[key],file='SHA256SUMS-'+os+'.txt'
    const content=Buffer.from(p.sha256+'  '+p.file+'\n')
    download(previous,{file,size:content.length,sha256:createHash('sha256').update(content).digest('hex')},path.join(dir,file))
  }
}
module.exports={validate,compare,checkDocs,download}
if(require.main===module){
  const [, ,cmd,dir]=process.argv
  if(cmd==='prepare')prepare(dir)
  else if(cmd==='audit')audit(dir)
  else if(cmd==='plan'){
    validate(previous)
    const delta=compare(version,previous.version)
    assert(delta>=0,'Cannot publish an older build')
    console.log(delta?'build':'current')
  } else throw Error('Unknown command')
}
