'use strict'

// ABBA for each direction. The same generated desktop, folder grants,
// input cadence, screen size and marker detector run in both arms.
const {spawnSync}=require('node:child_process')
const {mkdirSync,writeFileSync}=require('node:fs')
const {resolve,dirname,join}=require('node:path')
const assert=require('node:assert/strict')
const out=resolve(process.env.LUMA_TRAFFIC_REPORT||'dist/office/video-during-transfer.json')
const records=[]
mkdirSync(dirname(out),{recursive:true})
for(const direction of ['send','receive']){
  for(const condition of 'ABBA'){
    const traffic=condition==='A'?'baseline':direction
    const sample={direction,condition}
    const r=spawnSync(process.execPath,[join(__dirname,'latency.cjs')],{encoding:'utf8',timeout:100000,
      env:{...process.env,LUMA_BACKGROUND_FILE:traffic,LUMA_WIDTH:'1920',LUMA_HEIGHT:'1080',
        LUMA_MODE:'detail',LUMA_CODEC:'auto',LUMA_SAMPLES:'120',LUMA_EXPECT_DELAY:'low'}})
    if(r.status!==0){
      sample.error=r.signal||'invalid'
      console.error('Failed',direction,condition,r.stderr.slice(-260))
      process.exitCode=1
    }else{
      const x=JSON.parse(r.stdout.trim().split(/\r?\n/).at(-1))
      assert.equal(x.transfer.kind,traffic)
      assert.equal(x.wheelToDecodeMs.samples,20)
      if(condition==='B')assert.ok(x.transfer.bytesDuringSample>0)
      for(const key of ['version','platform','codec','presentedFps','callbacksFps','minWidth','maxWidth',
        'presentationSizes','wheelToVideoMs','wheelToDecodeMs','frameGapMs','throttledMarkerMs','callbackLimited',
        'clock','pointerToHostMs','schedulerMs','sampleCosts','networkRTTms','lostPackets','dropped','seconds','transfer'])
        sample[key]=x[key]
      console.log(direction,condition,sample.presentedFps,sample.wheelToVideoMs,sample.transfer)
    }
    records.push(sample)
    writeFileSync(out,JSON.stringify(records,null,2))
  }
}
