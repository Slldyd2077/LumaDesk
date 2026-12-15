'use strict'

// Only the disposable test profiles use this adapter. Each blob is already
// encrypted by DeviceStore. Its test master key exists in the parent only.
const fs=require('node:fs')
const {join}=require('node:path')
module.exports=dir=>{
  const name=id=>{
    if(!/^[\w-]{43}$/.test(id))throw Error('invalid test ID')
    return join(dir,id)
  }
  return {
    set(id,value){
      fs.mkdirSync(dir,{recursive:true,mode:0o700})
      fs.writeFileSync(name(id),value,{mode:0o600})
    },
    remove:id=>fs.rmSync(name(id),{force:true}),
    read:ids=>new Map(ids.filter(id=>fs.existsSync(name(id))).map(id=>[id,fs.readFileSync(name(id))]))
  }
}
