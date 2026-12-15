'use strict'
const {execFileSync}=require('node:child_process')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {mkdtempSync,rmSync,realpathSync,mkdirSync,writeFileSync}=require('node:fs')
const dir=mkdtempSync(join(realpathSync.native(tmpdir()),'luma-upgrade-'))
const run=(exe,args)=>execFileSync(exe,args,{stdio:'inherit',windowsHide:true,cwd:join(__dirname,'..')})
async function main(){
try{
  const mac=process.platform==='darwin'
  const file=join(dir,mac?'check':'check.exe')
  if(mac)run('/usr/bin/xcrun',['swiftc','-module-cache-path',join(dir,'modules'),'native/UpdateKit.swift','test/update-swap.swift','-o',file])
  else run(join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),
    ['/nologo','/main:UpdateCheck','/out:'+file,'/r:System.Core.dll',join(__dirname,'..','native','Update.cs'),join(__dirname,'..','native','UpdateTransaction.cs'),join(__dirname,'..','native','UpdateGuard.cs'),join(__dirname,'update-windows.cs')])
  run(file,[])
  if(!mac){
    const tree=join(dir,'tree')
    mkdirSync(join(tree,'Resources'),{recursive:true})
    writeFileSync(join(tree,'Resources','测试 01.dat'),'Some data')
    writeFileSync(join(tree,'version'),'original')
    writeFileSync(join(tree,'LumaDesk.exe'),'temporary marker')
    const canonical=await require('node:fs/promises').realpath(tree)
    run(file,[canonical,await require('../src/updates/installer.cjs').fingerprint(canonical)])
  }
}finally{rmSync(dir,{recursive:true,force:true,maxRetries:3})}
}
main().catch(error=>{console.error(error);process.exitCode=1})
