'use strict'
const {execFileSync}=require('node:child_process')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {mkdtempSync,rmSync}=require('node:fs')
const dir=mkdtempSync(join(tmpdir(),'luma-upgrade-'))
const run=(exe,args)=>execFileSync(exe,args,{stdio:'inherit',windowsHide:true,cwd:join(__dirname,'..')})
try{
  const mac=process.platform==='darwin'
  const file=join(dir,mac?'check':'check.exe')
  if(mac)run('/usr/bin/xcrun',['swiftc','-module-cache-path',join(dir,'modules'),'native/UpdateKit.swift','test/update-swap.swift','-o',file])
  else run(join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),
    ['/nologo','/main:UpdateCheck','/out:'+file,join(__dirname,'..','native','Update.cs'),join(__dirname,'update-windows.cs')])
  run(file,[])
}finally{rmSync(dir,{recursive:true,force:true,maxRetries:3})}
