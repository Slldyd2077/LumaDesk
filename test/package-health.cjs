'use strict'

// Start the actual release executable without a debugger. It uses an
// empty profile, no signing keys, no user content and no desktop capture.
const fs=require('node:fs')
const {join,resolve,dirname}=require('node:path')
const {tmpdir}=require('node:os')
const {spawn}=require('node:child_process')
const assert=require('node:assert/strict')
const {getCurrentFuseWire,FuseV1Options:F,FuseState}=require('@electron/fuses')
const {listPackage,extractFile}=require('@electron/asar')
const windows=process.platform==='win32'
const product=resolve('dist','LumaDesk-'+process.platform+'-'+process.arch)
const executable=process.argv[2] || join(product,windows?'LumaDesk.exe':'LumaDesk.app/Contents/MacOS/LumaDesk')
const archive=resolve(dirname(executable),windows?'resources/app.asar':'../Resources/app.asar')
async function main(){
  const wire=await getCurrentFuseWire(executable)
  for(const key of [F.RunAsNode,F.EnableNodeCliInspectArguments,F.EnableNodeOptionsEnvironmentVariable])
    assert.equal(wire[key],FuseState.DISABLE,F[key])
  for(const key of [F.OnlyLoadAppFromAsar,F.EnableEmbeddedAsarIntegrityValidation])
    assert.equal(wire[key],FuseState.ENABLE,F[key])
  const version=require('../package.json').version
  assert.equal(JSON.parse(extractFile(archive,'package.json')).version,version)
  const paths=listPackage(archive).map(p=>p.replaceAll('\\','/'))
  assert.ok(paths.every(p=>!/^\/(?:review|test|dist|\.git)\b/.test(p)))
  for(const path of paths.filter(p=>/^\/(?:ui|src|signaling|native)\/.*\.(css|js|cjs|svg|html)$/.test(p))) {
    const file=path.slice(1)
    assert.ok(extractFile(archive,join(file)).equals(fs.readFileSync(file)),file)
  }
  for(const file of ['input','trust','update']){
    const p=join(archive+'.unpacked','native','bin',file+(windows?'.exe':''))
    assert.ok(fs.statSync(p).isFile())
  }
  if(windows){
    const digest=require('node:crypto').createHash('sha256').update(fs.readFileSync(join(dirname(executable),'LumaDesk-MCP.exe'))).digest('hex')
    assert.equal(digest,extractFile(archive,join('src','agent','mcp.sha256')).toString(),'MCP launcher digest')
  }
  const root=fs.mkdtempSync(join(tmpdir(),'lumadesk-package-'))
  try{
    const processState=await new Promise((resolve,reject)=>{
      const p=spawn(executable,['--user-data-dir='+root,'--lumadesk-window-check'],{
        env:{...process.env,LUMA_DRY_RUN:'1'},windowsHide:true,timeout:35000,stdio:['ignore','pipe','pipe']})
      let output='',error=''
      p.once('error',reject)
      p.stdout.on('data',chunk=>output+=chunk)
      p.stderr.on('data',chunk=>error+=chunk)
      p.once('close',(code,signal)=>resolve({code,signal,output,error}))
    })
    assert.equal(processState.code,0,processState.error.slice(-500))
    assert.equal(fs.readFileSync(join(root,'window-check.txt'),'utf8'),version)
    assert.equal(fs.existsSync(join(root,'device-library')),false)
    console.log('Release executable loaded',version,'with verified ASAR, disabled debug fuses and no device identity')
  } finally {fs.rmSync(root,{recursive:true,force:true,maxRetries:5})}
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
