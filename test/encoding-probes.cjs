'use strict'

// Isolated diagnostics. No real screens, user input or network service.
const {join}=require('node:path')
const {spawnSync}=require('node:child_process')
const {mkdirSync,writeFileSync}=require('node:fs')
// The first Electron resolution can print an installer progress line to
// stdout on a clean runner. Resolve it before collecting any trial's JSON.
require('electron')
const dir=join(__dirname,'../dist/probes')
mkdirSync(dir,{recursive:true})
const cases=[
  [1280,48,'detail'],[1280,48,'motion'],[1440,48,'motion'],[1440,48,'detail'],
  [1280,40,'detail'],[1280,60,'detail'],[1280,60,'detail'],[1280,40,'detail'],
  [1440,48,'detail'],[1440,48,'motion'],[1280,48,'motion'],[1280,48,'detail']
]
for(const [index,[width,rate,hint]] of cases.entries()) {
  const codec='VP8'
  const variant=[String(index+1).padStart(2,'0'),codec,width,rate,hint].join('-')
  const run=spawnSync(process.execPath,[join(__dirname,'latency.cjs')],{
    env:{...process.env,LUMA_WIDTH:'2560',LUMA_HEIGHT:'1600',LUMA_CODEC:codec,LUMA_SAMPLES:'80',
      LUMA_PROBE_EDGE:String(width),LUMA_PROBE_RATE:String(rate),LUMA_PROBE_HINT:hint},
    timeout:75000,encoding:'utf8'
  })
  if (run.status!==0) {
    console.log('No result',variant)
    writeFileSync(join(dir,variant+'.json'),JSON.stringify({variant,failed:true}))
    continue
  }
  const stats=JSON.parse(run.stdout.trim().split(/\r?\n/).at(-1))
  if (stats.fixedProbe?.edge!==width || stats.fixedProbe?.fps!==rate || stats.fixedProbe?.hint!==hint ||
      stats.wheelToDecodeMs?.samples!==20) throw Error('Unexpected probe result: '+variant)
  writeFileSync(join(dir,variant+'.json'),JSON.stringify(stats,null,2))
  console.log(variant,stats.cores,'cores',stats.presentedFps,'fps',stats.width,'px',
    stats.meanEncodeMs,'ms encode',stats.wheelToVideoMs?.p50,stats.wheelToVideoMs?.p95,'ms P50/P95')
}
