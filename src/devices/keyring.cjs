'use strict'

const {spawnSync}=require('node:child_process')
const {join}=require('node:path')
const C=require('./crypto.cjs')

// Per-grant keys are outside both the database and the Electron profile.
// Only a fixed service and a 256-bit grant ID are accepted by the OS helper.
// No private material is ever passed as an argument, environment or log.
const binary=join(__dirname,'../../native/bin',process.platform==='win32'?'trust.exe':'trust')
function run(commands){
  if(!commands.length)return []
  for(const [op,id] of commands)C.check(C.token(id) && ['get','put','erase'].includes(op),'vault')
  const buf=Buffer.from(commands.map(([op,id,value])=>[op,id,value||''].join('\t')).join('\n')+'\n')
  try{
    const result=spawnSync(binary,[],{input:buf,windowsHide:true,timeout:30000,maxBuffer:1024*1024})
    try{
      C.check(!result.error && result.status===0 && result.stdout,'vault')
      const lines=result.stdout.toString('utf8').trim().split(/\r?\n/)
      C.check(lines.length===commands.length && !lines.includes('error'),'vault')
      return lines
    }finally{result.stdout?.fill(0)}
  }finally{buf.fill(0)}
}
function grants(){
  return {
    read(ids){
      const out=new Map()
      for(let i=0;i<ids.length;i+=100){
        const batch=ids.slice(i,i+100)
        run(batch.map(id=>['get',id])).forEach((value,n)=>{
          if(value==='absent')return
          C.check(value.startsWith('item:'),'vault')
          out.set(batch[n],Buffer.from(value.slice(5),'base64'))
        })
      }
      return out
    },
    set(id,data){
      C.check(run([['put',id,data.toString('base64')]])[0]==='ok','vault')
    },
    remove(id){
      C.check(run([['erase',id]])[0]==='ok','vault')
    }
  }
}
module.exports={grants}
