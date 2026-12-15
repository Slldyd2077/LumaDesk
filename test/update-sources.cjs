'use strict'
const {catalog,download}=require('../src/updates/catalog.cjs')
const {createHash}=require('node:crypto')
const {createReadStream}=require('node:fs')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')
async function run(){
  assert.equal(process.env.LUMA_CHECK_PUBLIC_RELEASE,'1')
  const pin=require('../install.json')
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'luma-review-release-'))
  const results=[]
  try{
    const signal=AbortSignal.timeout(12*60*1000)
    for(const platform of ['macos_arm64','windows_x64']){
      const item=await catalog('preview',platform,signal)
      assert.equal(pin.release,item.tag)
      assert.equal(pin.platforms[platform].sha256,item.sha256)
      let previous=0
      const file=await download(dir,item,n=>{
        assert.ok(n>previous && n<=item.size)
        previous=n
      },signal)
      const hash=createHash('sha256')
      for await(const chunk of createReadStream(file))hash.update(chunk)
      assert.equal(hash.digest('hex'),item.sha256)
      assert.equal(previous,item.size)
      await fs.unlink(file)
      const record={platform,tag:item.tag,file:item.file,bytes:item.size,sha256:item.sha256,verified:true,executed:false}
      results.push(record)
      console.log(JSON.stringify(record))
    }
    if(process.env.LUMA_UPDATE_RECORD)await fs.writeFile(process.env.LUMA_UPDATE_RECORD,JSON.stringify(results,null,2))
  }finally{await fs.rm(dir,{recursive:true,force:true,maxRetries:3})}
}
run().catch(e=>{console.error(e.code||e.message?.slice(0,80));process.exitCode=1})
