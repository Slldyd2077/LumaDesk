'use strict'

// Compare checked-out runtime assets using one measurement script, one
// native dry-run helper and an entirely synthetic scrolling desktop.
const {join}=require('node:path')
const {spawnSync}=require('node:child_process')
const {mkdirSync,copyFileSync,writeFileSync}=require('node:fs')
const assert=require('node:assert/strict')
require('electron')
const baseline=join(__dirname,'../dist/ui-before')
const helper=process.platform==='win32'?'input.exe':'input'
mkdirSync(join(baseline,'native/bin'),{recursive:true})
copyFileSync(join(__dirname,'../native/bin',helper),join(baseline,'native/bin',helper))
const results=[]
for(const key of 'ABBA'){
  const run=spawnSync(process.execPath,[join(__dirname,'latency.cjs')],{encoding:'utf8',timeout:110000,
    env:{...process.env,LUMA_BASELINE_CLIENT:key==='A'?'1':'0',LUMA_WIDTH:'1920',LUMA_HEIGHT:'1080',
      LUMA_MODE:'detail',LUMA_CODEC:'auto',LUMA_SAMPLES:'120',LUMA_EXPECT_DELAY:'low'}})
  if(run.status!==0)throw Error('Video sample failed: '+run.stderr.slice(-600))
  const x=JSON.parse(run.stdout.trim().split(/\r?\n/).at(-1))
  assert.equal(x.version,key==='A'?require('../dist/ui-before/package.json').version:require('../package.json').version)
  const data={key}
  for(const field of ['version','viewerVersion','platform','codec','sourceWidth','sourceHeight','minWidth','maxWidth',
    'width','height','presentedFps','callbacksFps','dropped','meanEncodeMs','meanDecodeMs','pointerToHostMs','clock',
    'wheelToDecodeMs','wheelToVideoMs','callbackLimited']) data[field]=x[field]
  assert.equal(x.wheelToDecodeMs.samples,20)
  results.push(data)
  console.log('Synthetic video',data.version,data.codec,data.width,data.height,data.presentedFps,'fps',data.wheelToVideoMs)
}
if(process.env.LUMA_VIDEO_RESULTS)writeFileSync(process.env.LUMA_VIDEO_RESULTS,JSON.stringify(results,null,2))
