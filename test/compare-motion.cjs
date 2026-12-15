'use strict'
// A serial comparison on generated desktops. App paths must be existing
// trusted Git exports under dist/. Only timing and dimension data is saved.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {join,resolve,sep}=require('node:path')
const {spawnSync}=require('node:child_process')
const folder=fs.realpathSync(resolve(process.argv[2]||'dist/motion-compare'))
assert.ok(folder.startsWith(fs.realpathSync(resolve('dist'))+sep))
const rounds=Number(process.env.LUMA_ROUNDS||2)
assert.ok(Number.isSafeInteger(rounds)&&rounds>=1&&rounds<=5)
const report=join(folder,'comparison.json')
assert.ok(!fs.existsSync(report),'Use a fresh directory to preserve earlier measurements')
const source={}
for(const arm of ['A','B']){
  const file=join(folder,arm)
  assert.equal(fs.realpathSync(file),file)
  const input=join(file,'native','bin',process.platform==='win32'?'input.exe':'input')
  assert.ok(fs.existsSync(input)&&fs.lstatSync(input).isFile(),'Build the native input helper in each Git export before measuring')
  const stamp=JSON.parse(fs.readFileSync(join(file,'commit.json')))
  assert.match(stamp.commit,/^[0-9a-f]{40}$/)
  source[arm]={commit:stamp.commit,version:JSON.parse(fs.readFileSync(join(file,'package.json'))).version}
}
const cases=[
  [2560,1600,0,0],[2560,1440,0,0],[1920,1080,0,0],[3840,2160,0,0],
  [2560,1600,30,8]
]
const rows=[]
const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!key.startsWith('LUMA_')))
const spec={schema:1,source,platform:process.platform,arch:process.arch,rounds,
  workload:'generated scrolling document, 120 pointer events and 20 wheel markers per run, WebRTC loopback',
  capture:'canvas',nativeInput:false,includesPhysicalDisplay:false,rows}
for(let round=1;round<=rounds;round++){
  for(const [width,height,fps,mbps] of round%2?cases:[...cases].reverse()){
    for(const arm of round%2?'ABBA':'BAAB'){
      const res=spawnSync(process.execPath,['test/latency.cjs'],{encoding:'utf8',timeout:115000,
        env:{...env,LUMA_ARCHIVE:join(folder,arm),LUMA_WIDTH:String(width),LUMA_HEIGHT:String(height),
          LUMA_FPS:String(fps),LUMA_MBPS:String(mbps),LUMA_SAMPLES:'120'}})
      const row={round,arm,width,height,fps,mbps,ok:res.status===0}
      if(row.ok){
        const m=JSON.parse(res.stdout.trim().split(/\n/).at(-1))
        assert.equal(m.version,source[arm].version)
        assert.equal(m.viewerVersion,source[arm].version)
        assert.equal(m.wheelToDecodeMs.samples,20)
        const fields=['codec','sourceFps','encodedFps','receiveFps','decodedFps','presentedFps','callbacksFps',
          'firstPictureMs','meanEncodeMs','packetSendMs','meanJitterMs','meanDecodeMs','networkRTTms','lostPackets','dropped',
          'limitation','minWidth','maxWidth','videoMbps','pointerToHostMs','wheelToDecodeMs','wheelToVideoMs','frameGapMs',
          'sampleCosts','callbackLimited','cores']
        row.measurement=Object.fromEntries(fields.map(k=>[k,m[k]]))
        console.log(round,arm,height,fps,m.codec,m.minWidth,m.presentedFps,JSON.stringify(m.wheelToVideoMs))
      }else{
        row.reason=res.signal?'interrupted':res.stderr.includes('Timeout')?'timeout':'incomplete'
        const match=res.stderr.match(/issued: (\d+)[\s\S]*?decoded: (\d+),\s+presented: (\d+)/)
        if(match)row.markers=match.slice(1).map(Number)
        console.log(round,arm,height,fps,row.reason,row.markers)
      }
      rows.push(row)
      fs.writeFileSync(report,JSON.stringify(spec,null,2)+'\n')
    }
  }
}
if(!rows.every(x=>x.ok))process.exitCode=1
