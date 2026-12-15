'use strict'

const {spawn}=require('node:child_process')
const {join}=require('node:path')
const C=require('./crypto.cjs')

// Access only the current login's LumaDesk namespace. Stdin and stdout are
// private pipes. Waiting for an OS prompt never blocks the Electron main loop.
const binary=join(__dirname,'../../native/bin',process.platform==='win32'?'trust.exe':'trust')
async function run(commands){
  if(!commands.length)return []
  for(const [op,id] of commands)C.check(C.token(id) && ['get','put','erase'].includes(op),'vault')
  const buf=Buffer.from(commands.map(([op,id,value])=>[op,id,value||''].join('\t')).join('\n')+'\n')
  const chunks=[]
  try{
    await new Promise((resolve,reject)=>{
      const child=spawn(binary,[],{stdio:['pipe','pipe','ignore'],windowsHide:true,timeout:30000})
      let size=0
      child.stdout.on('data',chunk=>{
        size+=chunk.length
        if(size>1024*1024){child.kill();return}
        chunks.push(chunk)
      })
      child.once('error',()=>reject(Error('vault')))
      child.stdin.on('error',()=>child.kill())
      child.once('close',code=>code===0 && size<=1024*1024?resolve():reject(Error('vault')))
      child.stdin.end(buf)
    })
    const bytes=Buffer.concat(chunks)
    try{
      const lines=bytes.toString('utf8').trim().split(/\r?\n/)
      C.check(lines.length===commands.length,'vault')
      return lines
    }finally{bytes.fill(0)}
  }finally{buf.fill(0);for(const chunk of chunks)chunk.fill(0)}
}
function grants(){
  return {
    async read(ids){
      const out=new Map()
      for(let i=0;i<ids.length;i+=100){
        const batch=ids.slice(i,i+100)
        const results=await run(batch.map(id=>['get',id]))
        results.forEach((value,n)=>{
          if(value==='absent')return
          // Distinguish a missing item from a locked one. A locked item
          // can be retried after its owner resolves the OS prompt.
          out.set(batch[n],value.startsWith('item:')?Buffer.from(value.slice(5),'base64'):false)
        })
      }
      return out
    },
    async set(id,data){
      C.check((await run([['put',id,data.toString('base64')]]))[0]==='ok','vault')
    },
    async remove(id){
      C.check((await run([['erase',id]]))[0]==='ok','vault')
    }
  }
}
module.exports={grants}
