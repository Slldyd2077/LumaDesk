'use strict'
const fs=require('node:fs/promises')
const {constants}=require('node:fs')
const path=require('node:path')
const {createHash,randomUUID}=require('node:crypto')
const {removeStage,sourceTag,destinationTag,sameFile,unchanged}=require('./transfer-checkpoints.cjs')

const chunkBytes=32768
const failure=error=>({error})
const portable=name=>typeof name==='string' && name.isWellFormed() && name.length>0 && Buffer.byteLength(name)<=255 &&
  !/^[. ]|[. ]$|[\x00-\x1f\x7f-\x9f\\/:*?"<>|\u202a-\u202e\u2066-\u2069]/.test(name) &&
  !/^(?:con|prn|aux|nul|clock\$|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³]) *(?:\.|$)|^(?:desktop\.ini|autorun\.inf)$/i.test(name)
const ioError=error=>error.code==='EEXIST'?'exists':['ENOSPC','EDQUOT'].includes(error.code)?'space':
  ['EACCES','EPERM','EROFS'].includes(error.code)?'access':error.code==='ENOENT'?'changed':'io'
const hash=()=>createHash('sha256')
const flags=constants.O_NOFOLLOW||0
const digestValid=d=>typeof d==='string' && /^[a-f0-9]{64}$/.test(d)

async function hashPrefix(handle,length,hasher,current) {
  const buffer=Buffer.alloc(Math.min(length,256*1024))
  for(let at=0;at<length;){
    if(!current())return false
    const count=Math.min(length-at,buffer.length)
    const {bytesRead}=await handle.read(buffer,0,count,at)
    if(!bytesRead || !current())return false
    hasher.update(buffer.subarray(0,bytesRead))
    at+=bytesRead
  }
  return current()
}

function numbered(name,suffix){
  const ext=path.extname(name)
  const parts=Array.from(name.slice(0,name.length-ext.length))
  while(parts.length && Buffer.byteLength(parts.join('')+suffix+ext)>255)parts.pop()
  const output=parts.join('')+suffix+ext
  return portable(output)?output:null
}

async function inspect(target){
  try{return await fs.lstat(target,{bigint:true})}
  catch(e){if(e.code!=='ENOENT')throw e}
}

// One serialized stream per grant. Only a local receiver can offer to
// replace its own file. A remote packet cannot create this callback.
function transfers({root,checked,lookup,valid,receipt,space=dir=>fs.statfs(dir,{bigint:true})}) {
  let stream,chain=Promise.resolve(),pending=0,closed=false,binding,confirmReplace,progress
  const stage=row=>({temp:row.temp,staged:row.staged,dir:row.dir,parent:row.parent,checked,valid})
  async function discard(park=false){
    const job=stream
    stream=undefined
    if(!job)return
    if(job.handle)await job.handle.close().catch(()=>{})
    if(!job.temp)return
    if(park && binding && job.key && job.offset>0 && !job.approved && !job.finishing){
      try{
        const staged=await checked(job.temp)
        if(unchanged({...job.staged,size:BigInt(job.offset),mtimeNs:staged?.mtimeNs},staged) &&
           sameFile(job.parent,await checked(job.dir)) && await valid() &&
           await binding.put(job.key,{...stage(job),staged,offset:job.offset,proof:job.hash.copy().digest('hex')}))return
      }catch{} // Never retain an unverified or replaced staging file.
    }
    await removeStage(stage(job))
  }

  async function startRead(base,id,current){
    const item=lookup(id)
    if(!item||item.directory||!unchanged(item.info,await checked(item.file)))return failure('changed')
    const handle=await fs.open(item.file,constants.O_RDONLY|flags)
    const size=Number(item.info.size)
    stream={...base,handle,item,size}
    if(!unchanged(item.info,await handle.stat({bigint:true}))||!Number.isSafeInteger(size)||!current())return failure('changed')
    const stamp=binding?sourceTag(binding,root,item):undefined
    return {name:path.basename(item.file),size,...(stamp?{stamp}:{})}
  }

  async function startWrite(base,request,current){
    let {name,size,directory,conflict,stamp}=request
    if(!portable(name)||!Number.isSafeInteger(size)||size<0)return failure('name')
    const entry=directory==null?null:lookup(directory)
    if(directory!=null&&!entry?.directory)return failure('expired')
    const dir=entry?entry.file:root
    const parent=await checked(dir)
    if(!parent?.isDirectory()||entry&&!sameFile(entry.info,parent))return failure('changed')
    let target=path.join(dir,name),approved
    const existing=await inspect(target)
    if(existing){
      if(conflict==='skip')return {skipped:true}
      if(conflict==='keep'){
        let alt
        for(let i=2;i<=256 && current();i++){
          const test=numbered(name,' ('+i+')')
          if(!test)return failure('name')
          if(!await inspect(path.join(dir,test))){alt=test;break}
        }
        if(!alt)return failure('exists')
        name=alt
        target=path.join(dir,name)
      }else if(conflict==='replace'){
        if(!confirmReplace)return failure('localOnly')
        if(!unchanged(existing,await checked(target)) || !current())return failure('changed')
        if(!await confirmReplace({target,size,originalSize:Number(existing.size)}))return failure('declined')
        if(!current()||!unchanged(existing,await checked(target)))return failure('changed')
        approved=existing
      }else return failure('exists')
    }
    if(!current() || !sameFile(parent,await checked(dir)) || !await valid())return failure('expired')
    const key=binding&&!approved&&typeof stamp==='string'&&/^[a-zA-Z0-9_-]{43}$/.test(stamp)
      ?destinationTag(binding,root,dir,parent,target,size,stamp):null
    const volume=await space(dir)
    const saved=key?await binding.take(key):null
    if(volume.bavail*volume.bsize<BigInt(size-(saved?.offset||0))){
      if(saved)await removeStage(saved)
      return failure('space')
    }
    if(!sameFile(parent,await checked(dir))||!current()){
      if(saved)await removeStage(saved)
      return failure('expired')
    }
    const temp=saved?.temp || path.join(dir,'.lumadesk-transfer-'+randomUUID()+'.part')
    stream={...base,temp,parent,dir,target,size,key,approved,staged:saved?.staged}
    if(saved){
      if(!sameFile(saved.parent,parent)||!unchanged(saved.staged,await checked(temp))||
         saved.offset>size || saved.offset!==Number(saved.staged.size))return failure('changed')
      const handle=stream.handle=await fs.open(temp,constants.O_RDWR|flags)
      if(!unchanged(saved.staged,await handle.stat({bigint:true})) ||
         !await hashPrefix(handle,saved.offset,stream.hash,current) ||
         stream.hash.copy().digest('hex')!==saved.proof)return failure('integrity')
      stream.offset=saved.offset
      return {ready:true,name,offset:saved.offset,proof:saved.proof}
    }
    const handle=stream.handle=await fs.open(temp,'wx+',0o600)
    stream.staged=await handle.stat({bigint:true})
    if(!unchanged(stream.staged,await checked(temp)) || !current())return failure('changed')
    return {ready:true,name}
  }

  async function finish(job,request,current){
    job.finishing=true
    const digest=job.hash.digest('hex')
    const stat=await job.handle.stat({bigint:true})
    if(!job.temp){
      if(!unchanged(job.item.info,stat)||!unchanged(stat,await checked(job.item.file))||
         !await valid()||!current())return failure('changed')
      await discard()
      return {digest,size:job.offset}
    }
    if(request.digest!==digest)return failure('integrity')
    await job.handle.sync()
    // Verify the received bytes from the file descriptor, not only the
    // data-channel chunks. A pause can be long enough for local changes.
    const check=hash()
    if(!await hashPrefix(job.handle,job.size,check,current)||check.digest('hex')!==digest)return failure('integrity')
    const written=await job.handle.stat({bigint:true})
    await job.handle.close()
    job.handle=null
    const permitted=async()=>await valid() && sameFile(job.parent,await checked(job.dir)) &&
      unchanged(written,await checked(job.temp)) && current()
    if(Number(written.size)!==job.size || !unchanged(stat,written)||!sameFile(job.staged,written)||
       !await permitted())return failure('changed')

    // An explicit local replacement preserves the original with a new
    // name. No other writer is ever overwritten by the publishing step.
    let previous
    if(job.approved){
      const backup=numbered(path.basename(job.target),' (previous '+randomUUID().slice(0,12)+')')
      if(!backup)return failure('name')
      previous=path.join(job.dir,backup)
      if(!unchanged(job.approved,await checked(job.target))||await inspect(previous)||!await permitted())return failure('changed')
      await fs.rename(job.target,previous)
      if(!unchanged(job.approved,await checked(previous)))return failure('backup')
    }
    let copied=false
    try{
      if(!await permitted())throw Error('expired')
      try{await fs.link(job.temp,job.target)}
      catch(err){
        if(!['ENOTSUP','EOPNOTSUPP','ENOSYS'].includes(err.code))throw err
        await fs.copyFile(job.temp,job.target,constants.COPYFILE_EXCL)
        copied=true
      }
    }catch(e){
      if(previous){
        // Preserve the backup if an unrelated file took the final name.
        try{
          if(!await permitted() || !unchanged(job.approved,await checked(previous)))return failure('backup')
          await fs.link(previous,job.target)
          if(sameFile(job.approved,await checked(previous)))await fs.unlink(previous)
        }catch{return failure('backup')}
      }
      throw e
    }
    await discard()
    const saved=await checked(job.target)
    if(!saved?.isFile()||saved.nlink!==1n||Number(saved.size)!==job.size||
       !copied&&!unchanged(written,saved)||!await valid()||!current())return failure('io')
    if(copied){
      const handle=await fs.open(job.target,constants.O_RDONLY|flags)
      const copy=hash()
      try{
        if(!unchanged(saved,await handle.stat({bigint:true}))||!await hashPrefix(handle,job.size,copy,current)||
           copy.digest('hex')!==digest || !unchanged(saved,await checked(job.target)))return failure('integrity')
      }finally{await handle.close()}
    }
    if(!current())return failure('expired')
    return {saved:true,digest,size:job.size,name:path.basename(job.target),previous:previous&&path.basename(previous),
      savedId:receipt?.(job.target,saved)}
  }

  async function perform(request,current){
    if(!current())return failure('expired')
    if(request.op==='readStart'||request.op==='writeStart'){
      if(stream)return failure('busy')
      if(!Number.isSafeInteger(request.job)||request.job<1)return failure('query')
      if(!await valid() || !current())return failure('expired')
      const base={job:request.job,offset:0,hash:hash()}
      return request.op==='readStart'?startRead(base,request.id,current):startWrite(base,request,current)
    }
    const job=stream
    if(!job||job.job!==request.job)return failure('expired')
    if(request.op==='abort'){await discard();return {aborted:true}}
    if(!job.temp && request.op==='readPrefix'){
      const {offset,proof}=request
      if(!binding || job.offset || !Number.isSafeInteger(offset)||offset<=0||offset>job.size||
         !digestValid(proof)||!await hashPrefix(job.handle,offset,job.hash,current)||
         job.hash.copy().digest('hex')!==proof || !unchanged(job.item.info,await checked(job.item.file)))return failure('integrity')
      job.offset=offset
      return {offset}
    }
    if(!job.temp&&request.op==='read'){
      if(job.offset!==request.offset||job.offset>=job.size)return failure('offset')
      const data=Buffer.alloc(Math.min(chunkBytes,job.size-job.offset))
      const {bytesRead}=await job.handle.read(data,0,data.length,job.offset)
      if(bytesRead!==data.length||!current())return failure('changed')
      job.hash.update(data)
      job.offset+=bytesRead
      progress?.()
      return {bytes:data}
    }
    if(job.temp&&request.op==='write'){
      const data=request.bytes
      if(!(data instanceof Uint8Array)||!data.length||data.length>chunkBytes||
         request.offset!==job.offset||data.length>job.size-job.offset)return failure('offset')
      const {bytesWritten}=await job.handle.write(data,0,data.length,job.offset)
      if(bytesWritten!==data.length)return failure('io')
      if(!current())return failure('expired')
      job.offset+=data.length
      job.hash.update(data)
      progress?.()
      return {received:job.offset}
    }
    if(request.op!=='finish'||job.offset!==job.size)return failure('incomplete')
    return finish(job,request,current)
  }
  function request(message,current){
    if(pending>=16)return Promise.resolve(failure('busy'))
    pending++
    const task=chain.then(async()=>{
      let result
      try{result=await perform(message,()=>!closed && current())}catch(error){result=failure(ioError(error))}
      if(result.error&&stream&&stream.job===message.job&&!['expired','busy'].includes(result.error))await discard()
      pending--
      return result
    })
    chain=task.catch(()=>{})
    return task
  }
  return {
    request,
    configure(options){binding=options.binding;confirmReplace=options.confirmReplace;progress=options.progress},
    close(save=false){closed=true;return chain.then(()=>discard(save))}
  }
}
module.exports={transfers,portable,chunkBytes,numbered}
