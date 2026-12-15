'use strict'

// Every network address starts from this build's source pin. The renderer
// supplies a channel name, never a repository, URL, path or command.
const https=require('node:https')
const fs=require('node:fs/promises')
const {constants}=require('node:fs')
const {createHash}=require('node:crypto')
const {join}=require('node:path')
const repo='Slldyd2077/LumaDesk'
const source='https://github.com/'+repo
const cdn=new Set(['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com'])
const max=512*1024*1024
const validVersion=value=>typeof value==='string' && /^(?:0|[1-9][0-9]{0,4})(?:\.(?:0|[1-9][0-9]{0,4})){2}$/.test(value)
function check(ok,code='manifest'){if(!ok)throw Error(code)}
function compare(a,b){
  check(validVersion(a)&&validVersion(b))
  const left=a.split('.').map(Number),right=b.split('.').map(Number)
  return left[0]-right[0] || left[1]-right[1] || left[2]-right[2]
}
function pin(channel){
  check(['preview','stable'].includes(channel))
  return 'https://raw.githubusercontent.com/'+repo+'/main/'+(channel==='preview'?'install.json':'install-stable.json')
}
function parse(data,channel,platform){
  check(['macos_arm64','windows_x64'].includes(platform),'unsupported')
  check(data && data.repository===repo && data.schemaVersion===1 && data.channel===channel && validVersion(data.version))
  const {version,release}=data
  check(typeof release==='string' && (channel==='preview'?
    release.startsWith('v'+version+'-preview.') && /^v\d+\.\d+\.\d+-preview\.[1-9]\d{0,4}$/.test(release):
    channel==='stable' && release==='v'+version))
  const mac=platform==='macos_arm64'
  const asset=data.platforms?.[platform]
  const file=mac?'LumaDesk-macOS-arm64-'+version+'.zip':'LumaDesk-Setup-x64.exe'
  check(asset?.file===file&&typeof asset.sha256==='string'&&/^[a-f0-9]{64}$/.test(asset.sha256))
  check(Number.isSafeInteger(asset.size)&&asset.size>0&&asset.size<=max)
  // These preview builds have no pinned commercial signing certificate.
  // A future signed channel needs a separate signer allowlist.
  check(channel==='preview' && (mac?asset.signature==='ad-hoc'&&asset.notarized===false:asset.signature==='unsigned'),'signature')
  return Object.freeze({channel,version,tag:release,platform,file,size:asset.size,sha256:asset.sha256,signature:asset.signature,
    url:source+'/releases/download/'+release+'/'+file})
}
function match(asset,release){
  check(release?.tag_name===asset.tag && release.draft===false &&
    release.prerelease===(asset.channel==='preview') && release.html_url===source+'/releases/tag/'+asset.tag)
  const matches=Array.isArray(release.assets)&&release.assets.filter(v=>v.name===asset.file)
  check(matches.length===1)
  const a=matches[0]
  check(a.state==='uploaded' && a.size===asset.size && a.digest==='sha256:'+asset.sha256 &&
    a.browser_download_url===asset.url,'integrity')
  const notes=typeof release.body==='string'?release.body.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202a-\u202e\u2066-\u2069]/g,'').slice(0,6400):''
  return Object.freeze({...asset,notes})
}
function redirect(link){
  const url=new URL(link)
  check(url.protocol==='https:' && cdn.has(url.hostname) && !url.port && !url.username && !url.password &&
    !url.hash && (url.hostname!=='github.com'||url.pathname.startsWith('/'+repo+'/releases/download/')),'source')
  return url.href
}
function get(link,signal){
  return new Promise((resolve,reject)=>{
    const request=https.get(link,{signal,headers:{'User-Agent':'LumaDesk-Updates','Accept-Encoding':'identity'}},resolve)
    request.setTimeout(20000,()=>request.destroy(Error('timeout')))
    request.on('error',reject)
  })
}
async function request(link,{signal,asset=false,missing=false}={}){
  for(let hop=0;hop<4;hop++){
    const res=await get(link,signal)
    if(res.statusCode===200)return res
    res.resume()
    if(missing&&res.statusCode===404)return null
    check(asset&&[301,302,303,307,308].includes(res.statusCode)&&res.headers.location,'network')
    link=redirect(res.headers.location)
  }
  throw Error('source')
}
async function json(src,signal,missing=false){
  const stream=await request(src,{signal,missing})
  if(stream===null)return null
  const parts=[]
  let n=0
  for await(const chunk of stream){
    n+=chunk.length
    check(n<=256*1024)
    parts.push(chunk)
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'))
}
async function catalog(channel,platform,signal,read=json){
  const data=await read(pin(channel),signal,channel==='stable')
  if(data===null && channel==='stable')return null
  const asset=parse(data,channel,platform)
  return match(asset,await read('https://api.github.com/repos/'+repo+'/releases/tags/'+asset.tag,signal))
}
async function verify(file,asset,signal){
  signal?.throwIfAborted()
  const before=await fs.lstat(file)
  check(before.isFile()&&!before.isSymbolicLink()&&before.nlink===1&&before.size===asset.size,'integrity')
  const handle=await fs.open(file,constants.O_RDONLY|(constants.O_NOFOLLOW||0))
  try{
    const hash=createHash('sha256')
    for await(const chunk of handle.createReadStream({autoClose:false})){
      signal?.throwIfAborted()
      hash.update(chunk)
    }
    const after=await handle.stat()
    check(hash.digest('hex')===asset.sha256 && before.ino===after.ino && before.dev===after.dev &&
      after.size===before.size && after.mtimeMs===before.mtimeMs && after.nlink===1,'integrity')
    return true
  }finally{await handle.close()}
}
async function download(dir,asset,progress,signal,open=request){
  const path=join(dir,asset.file)
  const disk=await fs.statfs(dir)
  check(disk.bavail*disk.bsize>asset.size*2+512*1024**2,'space')
  const handle=await fs.open(path,'wx',0o600)
  try{
    const response=await open(redirect(asset.url),{signal,asset:true})
    const length=response.headers?.['content-length']
    if(length && Number(length)!==asset.size){response.destroy?.();throw Error('integrity')}
    let received=0
    const digest=createHash('sha256')
    for await(const chunk of response){
      signal?.throwIfAborted()
      check(received+chunk.length<=asset.size,'integrity')
      await handle.writeFile(chunk)
      digest.update(chunk)
      received+=chunk.length
      progress(received)
    }
    check(received===asset.size&&digest.digest('hex')===asset.sha256,'integrity')
    await handle.sync()
    await handle.close()
    await verify(path,asset,signal)
    return path
  }catch(err){
    await handle.close().catch(()=>{})
    await fs.unlink(path).catch(()=>{})
    throw err
  }
}
module.exports={catalog,compare,validVersion,download,verify,parse,match,redirect,pin,repo}
