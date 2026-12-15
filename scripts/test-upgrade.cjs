'use strict'
// Windows requires a disposable runner. Mac always uses a fresh temporary home.
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const {spawnSync,execFileSync}=require('node:child_process')
const {download}=require('./release.cjs')
const win=process.platform==='win32'
assert(win ? process.arch==='x64' : process.platform==='darwin' && process.arch==='arm64')
if(win || process.argv[2]!=='--isolated-mac'){
  assert.equal(process.env.GITHUB_ACTIONS,'true')
  assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted')
}
const sandbox=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'luma-accept-'))
if(!win)process.env.HOME=sandbox
const helper=win?'scripts/install.ps1':'scripts/install.sh'
fs.mkdirSync(path.join(sandbox,'scripts'))
fs.copyFileSync(helper,path.join(sandbox,helper))
const key=win?'windows_x64':'macos_arm64'
const old=require('../install.json')
const current=require('../dist/install.json')
assert.equal(current.version,require('../package.json').version)
if(process.env.GITHUB_ACTIONS==='true' && old.version!==current.version){
  assert.equal(process.env.LUMA_REQUIRE_LONG_TRANSFER,'true','A candidate upgrade requires the wall-clock transfer regression')
}
const root=win?path.join(process.env.LOCALAPPDATA,'Programs','LumaDesk'):path.join(process.env.HOME,'Applications','LumaDesk.app')
const exe=path.join(root,win?'LumaDesk.exe':'Contents/MacOS/LumaDesk')
assert(!fs.existsSync(root))
if(!win)assert(!fs.existsSync('/Applications/LumaDesk.app'))
const file=path.resolve('dist',current.platforms[key].file)
const oldFile=path.join(sandbox,old.platforms[key].file)
function check(m,expected,...args) {
  fs.writeFileSync(path.join(sandbox,'install.json'),JSON.stringify(m,null,2)+'\n')
  const cmd=win?['powershell.exe','-NoProfile','-File','scripts/install.ps1']:['bash','scripts/install.sh']
  const run=spawnSync(cmd[0],[...cmd.slice(1),...args.map(a=>win?a:({'-VerifyOnly':'--verify-only','-Update':'--update','-Status':'--status','-Package':'--package'}[a]||a))],{cwd:sandbox,encoding:'utf8',timeout:180000})
  if(run.error)throw run.error
  const receipt=JSON.parse(run.stdout.trim().split(/\r?\n/).at(-1))
  console.log(m.version,receipt)
  assert.equal(receipt.reason||receipt.status,expected,run.stderr)
  if(receipt.status==='error')assert.equal(run.status,1)
  else {
    assert.equal(run.status,0)
    assert.equal(receipt.version,m.version)
    assert.equal(receipt.launched,false)
  }
}
function remove(){
  if(win){
    // Inno can return before its cleanup process deletes the uninstaller.
    execFileSync('powershell.exe',['-NoProfile','-Command',
      "$p=Start-Process -Wait -PassThru -FilePath (Join-Path $env:LOCALAPPDATA 'Programs\\LumaDesk\\unins000.exe') -ArgumentList '/VERYSILENT','/NORESTART'; exit $p.ExitCode"])
    const until=Date.now()+30000
    while(fs.existsSync(root) && Date.now()<until) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,250)
    if(fs.existsSync(root))throw Error('Uninstaller left entries: '+fs.readdirSync(root).join(', '))
  }
  else fs.rmSync(root,{recursive:true})
  assert(!fs.existsSync(exe))
}
function launch(){
  execFileSync(process.execPath,['test/package-health.cjs',exe],{stdio:'inherit'})
}
check(current,'not_installed','-Status')
check(current,'size_mismatch','-Package',path.resolve('LICENSE'))
const corrupt=structuredClone(current)
corrupt.platforms[key].sha256='0'.repeat(64)
check(corrupt,'digest_mismatch','-Package',file)
assert(!fs.existsSync(root))
check(current,'verified','-VerifyOnly','-Package',file)
check(current,'installed','-Package',file)
check(current,'already_installed','-Status')
check(current,'already_installed','-Package',file)
launch()
if(process.env.LUMA_REQUIRE_LONG_TRANSFER==='true'){
  assert.equal(process.env.GITHUB_ACTIONS,'true')
  assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted')
  const archive=path.join(root,win?'resources/app.asar':'Contents/Resources/app.asar')
  for(const script of ['test/paused-agent.cjs','test/pause-race.cjs'])execFileSync(process.execPath,[script],{
    stdio:'inherit',timeout:150000,env:{...process.env,LUMA_TEST_SOURCE:archive}})
  const receipt=path.resolve('dist','transfer-'+process.platform+'.json')
  assert(!fs.existsSync(receipt))
  execFileSync(process.execPath,['test/continuous-transfer.cjs','release'],{
    stdio:'inherit',timeout:138*60000,env:{...process.env,LUMA_TEST_SOURCE:archive,
      LUMA_LONG_REPORT:receipt,LUMA_RELEASE_DIGEST:current.platforms[key].sha256}})
  const result=JSON.parse(fs.readFileSync(receipt,'utf8'))
  require('./check-long-transfer.cjs').validate(result,process.platform,current,process.env.GITHUB_SHA,process.env.GITHUB_RUN_ID)
}
remove()
check(current,'not_installed','-Status')
if(old.version!==current.version){
  download(old,old.platforms[key],oldFile)
  check(old,'installed','-Package',oldFile)
  check(current,'different_version','-Package',file)
  check(current,'installed','-Update','-Package',file)
  check(old,'downgrade','-Update','-Package',oldFile)
  check(current,'already_installed','-Status')
  launch()
  remove()
  check(current,'not_installed','-Status')
}
fs.rmSync(sandbox,{recursive:true,force:true})
