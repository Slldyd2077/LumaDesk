'use strict'

// A disconnected transfer has no authority to run. Only a fresh, explicit
// request under the same signed grant can claim a checkpoint. Neither the
// path nor the resume index is stored in preferences or sent to a peer.
const fs=require('node:fs/promises')
const {randomBytes,createHmac}=require('node:crypto')
const path=require('node:path')
const processKey=randomBytes(32)
const tag=values=>createHmac('sha256',processKey).update(JSON.stringify(values)).digest('base64url')
const identity=info=>[info.dev,info.ino,info.birthtimeNs].map(String)
const sameFile=(a,b)=>a && b && a.dev===b.dev && a.ino===b.ino && a.birthtimeNs===b.birthtimeNs
const unchanged=(a,b)=>sameFile(a,b) && b.isFile() && b.nlink===1n && a.size===b.size && a.mtimeNs===b.mtimeNs
const sourceTag=(binding,root,item)=>tag(['read',binding.key,root,...identity(item.info),item.relative,
  String(item.info.size),String(item.info.mtimeNs),String(item.info.ctimeNs)])
const destinationTag=(binding,root,dir,parent,target,size,stamp)=>tag(['write',binding.key,root,dir,
  ...identity(parent),path.basename(target),size,stamp])
async function removeStage(row) {
  // Cleanup never follows a moved parent, link, reparse point or a reused name.
  try {
    if(!await row.valid() || !sameFile(row.parent,await row.checked(row.dir)))return
    const file=await row.checked(row.temp)
    if(file?.isFile() && sameFile(row.staged,file))await fs.unlink(row.temp)
  }catch{} // A removed or replaced directory is no longer ours.
}
function createCheckpoints({ttl=15*60*1000,maxJobs=8,maxBytes=8*1024**3,now=Date.now}={}){
  const records=new Map()
  let bytes=0,closed=false
  function take(key) {
    const row=records.get(key)
    if(row) {
      records.delete(key)
      bytes-=row.offset
      clearTimeout(row.timer)
    }
    return row
  }
  async function purge(allowed=()=>false) {
    const tasks=[]
    for(const [key,record] of records) {
      if(!allowed(record.binding) || record.until<=now())tasks.push(removeStage(take(key)))
    }
    await Promise.all(tasks)
  }
  function bind({grantId,host,origin,allowed}) {
    if(!grantId || !['ui','agent'].includes(origin) || typeof host!=='boolean' || typeof allowed!=='function')return
    const binding={key:tag(['grant',grantId,host,origin]),grantId,allowed}
    const usable=()=>!closed && allowed()
    return {
      key:binding.key,
      async take(key) {
        if(!usable())return
        const row=take(key)
        if(!row)return
        if(row.binding.key!==binding.key || row.until<=now() || !row.binding.allowed()){
          await removeStage(row)
          return
        }
        return row
      },
      async put(key,row) {
        if(!key || !usable() || row.offset<=0 || row.offset>maxBytes)return false
        if(records.has(key))await removeStage(take(key))
        while(records.size && (records.size>=maxJobs || bytes+row.offset>maxBytes))
          await removeStage(take(records.keys().next().value))
        if(!usable()||records.has(key)||records.size>=maxJobs||bytes+row.offset>maxBytes)return false
        const timer=setTimeout(()=>{const held=take(key);if(held)void removeStage(held)},ttl)
        timer.unref?.()
        records.set(key,{...row,binding,until:now()+ttl,timer})
        bytes+=row.offset
        return true
      }
    }
  }
  return {
    bind,
    invalidate:()=>purge(binding=>binding.allowed()),
    clear:()=>purge(),
    close(){closed=true;return purge()},
    get size(){return records.size},get bytes(){return bytes}
  }
}
module.exports={createCheckpoints,removeStage,sourceTag,destinationTag,sameFile,unchanged}
