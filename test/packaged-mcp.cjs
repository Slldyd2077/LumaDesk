'use strict'
// Only on disposable hosted desktops. No user profile, debugging switch,
// authorization dialog, screen capture, pairing or actual remote input.
const assert=require('node:assert/strict')
const {join,resolve,dirname}=require('node:path')
const {spawn,execFileSync}=require('node:child_process')
const {createInterface}=require('node:readline')
const {mkdtempSync,rmSync,realpathSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {once}=require('node:events')
const version=require('../package.json').version
const windows=process.platform==='win32'
function closeWindows(parent,exe){
  // Only the direct child launched above with this exact packaged path
  // and an ephemeral MCP route. Its dry-run window was never shown.
  const ps=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  const script=[
    "$ErrorActionPreference='Stop'",
    "$rows=@(Get-CimInstance Win32_Process -Filter 'ParentProcessId="+parent+"' | Where-Object {"+
    "$_.ExecutablePath -eq $env:LUMA_EXPECTED_COPY -and $_.CommandLine -match '--mcp-local=[a-f0-9]{32}'})",
    "if($rows.Length -ne 1){throw 'Cannot identify disposable desktop child'}",
    "$p=Get-Process -Id $rows[0].ProcessId",
    "if($p.Path -ne $env:LUMA_EXPECTED_COPY){throw 'Process changed'}",
    "$p.Kill()",
    "if(!$p.WaitForExit(12000)){throw 'Desktop did not exit'}"
  ].join(';')
  execFileSync(ps,['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,
    env:{...process.env,LUMA_EXPECTED_COPY:exe},stdio:'inherit',timeout:24000})
}
async function run(){
  assert.ok(process.env.GITHUB_ACTIONS==='true'&&process.env.RUNNER_ENVIRONMENT==='github-hosted')
  const exe=windows?resolve(process.argv[2]):resolve('dist/LumaDesk-darwin-arm64/LumaDesk.app/Contents/MacOS/LumaDesk')
  const launcher=windows?join(dirname(exe),'LumaDesk-MCP.exe'):exe
  const profile=mkdtempSync(join(realpathSync(tmpdir()),'lumadesk-mcp-'))
  const child=spawn(launcher,windows?[]:['--user-data-dir='+profile,'--mcp-stdio'],{
    windowsHide:true,env:{...process.env,LUMA_DRY_RUN:'1'},stdio:['pipe','pipe','ignore']})
  const done=once(child,'exit')
  const output=createInterface({input:child.stdout})
  const next=output[Symbol.asyncIterator]()
  async function send(method,params,id){
    child.stdin.write(JSON.stringify({jsonrpc:'2.0',method,params,id})+'\n')
    if(!id)return
    let timer
    try{
      const line=await Promise.race([next.next(),new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(Error('No packaged reply: '+method)),30000)
      })])
      assert.ok(!line.done,'Unexpected close during '+method)
      assert.ok(line.value.length>0,'Unexpected blank line on the protocol stream')
      const message=JSON.parse(line.value)
      assert.equal(message.jsonrpc,'2.0')
      assert.equal(message.id,id)
      return message.result
    }finally{clearTimeout(timer)}
  }
  try{
    const init=await send('initialize',{protocolVersion:'2025-11-25',clientInfo:{name:'Release check',version:'1'},capabilities:{}},1)
    assert.equal(init.serverInfo.version,version)
    await send('notifications/initialized',{})
    assert.equal((await send('tools/list',{},2)).tools.length,22)
    const refused=await send('tools/call',{name:'list_devices',arguments:{}},3)
    assert.ok(refused.isError)
    assert.equal(JSON.parse(refused.content[0].text).error,'NOT_ALLOWED')
    console.log('Packaged MCP version and discovery checked; device access denied before local approval')
  }finally{
    if(windows && child.exitCode===null)closeWindows(child.pid,exe)
    if(!windows && child.exitCode===null)child.kill('SIGTERM')
    child.stdin.end()
    await done
    rmSync(profile,{recursive:true,force:true,maxRetries:4})
  }
}
run().catch(e=>{console.error(e.stack?.slice(0,480));process.exitCode=1})
