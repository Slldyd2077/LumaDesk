'use strict'

// The publish job requires two separate OS receipts from this workflow
// and the exact installer manifest. A short smoke run is never eligible.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {join}=require('node:path')
const minute=60000
const bytes=1024**3+31
const digest=x=>typeof x==='string' && /^[0-9a-f]{64}$/.test(x)
const specs={darwin:['arm64','macos_arm64'],win32:['x64','windows_x64']}
function validate(proof,platform,manifest,commit,run){
  const [arch,key]=specs[platform]
  assert.equal(proof.schema,1)
  assert.equal(proof.kind,'release')
  assert.equal(proof.platform,platform)
  assert.equal(proof.arch,arch)
  assert.equal(proof.version,manifest.version)
  assert.ok(/^[a-f0-9]{40}$/.test(commit))
  assert.ok(/^\d+$/.test(run))
  assert.equal(proof.commit,commit)
  assert.equal(proof.run,run)
  assert.ok(digest(proof.asar) && digest(proof.artifact))
  assert.equal(proof.artifact,manifest.platforms[key].sha256)
  assert.equal(proof.passed,true)
  assert.equal(proof.remoteInputs,0)
  assert.equal(proof.canceled,true)
  assert.equal(proof.expired,true)
  assert.ok(Number.isSafeInteger(proof.idleMs) && proof.idleMs>=30*minute-2000 && proof.idleMs<32*minute)
  assert.deepEqual(proof.directions.map(d=>d.direction),['send','receive'])
  let after=proof.started
  assert.ok(Number.isSafeInteger(after) && after>0)
  for(const row of proof.directions){
    assert.ok(Number.isSafeInteger(row.first) && row.first>=after)
    assert.ok(Number.isSafeInteger(row.firstIO) && row.firstIO>=row.first)
    assert.ok(Number.isSafeInteger(row.lastIO) && row.lastIO-row.firstIO>30*minute)
    assert.ok(Number.isSafeInteger(row.hostProgressMs)&&row.hostProgressMs>30*minute)
    assert.ok(Math.abs(row.lastIO-row.firstIO-row.hostProgressMs)<10000)
    assert.ok(Number.isSafeInteger(row.elapsedMs)&&row.elapsedMs>=row.lastIO-row.first)
    assert.ok(Number.isSafeInteger(row.samples)&&row.samples>=100)
    assert.equal(row.afterThreshold,true)
    assert.ok(row.thresholdMs>30*minute && row.thresholdMs<row.elapsedMs)
    assert.ok(row.thresholdBytes>0&&row.thresholdBytes<bytes)
    assert.equal(row.chunks,Math.ceil(bytes/32768))
    assert.equal(row.verified,true)
    assert.equal(row.bytes,bytes)
    assert.equal(row.saved,bytes)
    assert.equal(row.max,bytes)
    assert.ok(digest(row.source))
    assert.equal(row.source,row.receipt)
    assert.equal(row.source,row.destination)
    after=row.lastIO
  }
  assert.equal(proof.directions[0].source,proof.directions[1].source)
  assert.ok(Number.isSafeInteger(proof.lastProgress)&&proof.lastProgress>=after)
  assert.ok(Number.isSafeInteger(proof.completed)&&proof.completed-proof.lastProgress>=proof.idleMs)
}
function audit(folder,manifest,commit,run){
  for(const platform of Object.keys(specs)){
    const record=JSON.parse(fs.readFileSync(join(folder,'transfer-'+platform+'.json'),'utf8'))
    validate(record,platform,manifest,commit,run)
    console.log(platform,record.arch,record.version,record.directions.map(r=>({
      direction:r.direction,bytes:r.bytes,elapsedMs:r.hostProgressMs,activeAfterMs:r.thresholdMs
    })), 'idle after cancel',record.idleMs)
  }
}
if(require.main===module){
  const manifest=require('../dist/install.json')
  assert.equal(manifest.version,require('../package.json').version)
  audit('dist/transfer-proof',manifest,process.env.GITHUB_SHA,process.env.GITHUB_RUN_ID)
}
module.exports={validate,audit}
