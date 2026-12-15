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
  [2560,1600,'detail'],[1920,1080,'detail'],[1920,1080,'motion'],[2560,1600,'motion'],
  [2560,1600,'motion'],[1920,1080,'motion'],[1920,1080,'detail'],[2560,1600,'detail']
]
for(const [index,[width,height,mode]] of cases.entries()) {
  const variant=[String(index+1).padStart(2,'0'),width,mode].join('-')
  const run=spawnSync(process.execPath,[join(__dirname,'latency.cjs')],{
    env:{...process.env,LUMA_WIDTH:String(width),LUMA_HEIGHT:String(height),LUMA_MODE:mode,
      LUMA_CODEC:'auto',LUMA_SAMPLES:'120',LUMA_PROBE_EDGE:'0',LUMA_EXPECT_DELAY:'low'},
    timeout:75000,encoding:'utf8'
  })
  if (run.status!==0) {
    console.log('No result',variant)
    writeFileSync(join(dir,variant+'.json'),JSON.stringify({variant,failed:true}))
    process.exitCode=1
    continue
  }
  const stats=JSON.parse(run.stdout.trim().split(/\r?\n/).at(-1))
  if (stats.fixedProbe || stats.wheelToDecodeMs?.samples!==20 || stats.sourceWidth!==width ||
      stats.sourceHeight!==height || stats.mode!==mode) throw Error('Unexpected run: '+variant)
  writeFileSync(join(dir,variant+'.json'),JSON.stringify(stats,null,2))
  console.log(variant,stats.cores,'cores',stats.codec,stats.presentedFps,'fps',stats.width,'px',
    stats.meanEncodeMs,'ms encode',stats.wheelToVideoMs?.p50,stats.wheelToVideoMs?.p95,'ms P50/P95')
}
