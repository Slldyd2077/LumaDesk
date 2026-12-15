'use strict'

const fs=require('node:fs/promises')
const path=require('node:path')
const {openFolder}=require('../folder.cjs')
const {describe}=require('../displays.cjs')
const C=require('./crypto.cjs')
const {check}=C
function descriptor(item) {
  const {slot,label,width,height,scale}=describe(item)
  const {id,rotation=0,bounds}=item.display
  // Deliberately exclude workArea. Moving the taskbar must not substitute
  // another monitor or invalidate a shared screen.
  const key=C.hash('display',{id:String(id),rotation,bounds,label,width,height,scale})
  return {key,slot,label,width,height,scale}
}
function matching(screens,list){
  const all=list.map(descriptor)
  return screens.every(d=>all.filter(a=>a.key===d.key && a.slot===d.slot).length===1)
}
const under=(base,target)=>{
  const rel=path.relative(base,target)
  return !rel||(!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel))
}
async function folderRecord(chosen,userData){
  const dir=await fs.realpath(chosen)
  const scope=await openFolder(chosen)
  try {
    const info=await fs.lstat(dir,{bigint:true})
    const profile=await fs.realpath(userData)
    check(!under(dir,profile) && !under(profile,dir) && info.isDirectory() &&
      info.ino!==0n && scope.hasIdentity(info) && await scope.stillValid(),'folder')
    return {name:scope.name,path:dir,dev:String(info.dev),ino:String(info.ino),born:String(info.birthtimeNs)}
  } finally {await scope.close()}
}
async function restoreFolder(record,access){
  if (!access.find)return null
  check(record && record.name===access.folder,'folder')
  let folder
  try {
    const info=await fs.lstat(record.path,{bigint:true})
    check(info.isDirectory() && !info.isSymbolicLink() && String(info.dev)===record.dev &&
      String(info.ino)===record.ino && String(info.birthtimeNs)===record.born &&
      await fs.realpath(record.path)===record.path,'folder')
    folder=await openFolder(record.path,{transfer:access.transfer})
    check(folder.hasIdentity(info) && await folder.stillValid(),'folder')
    return folder
  }catch{await folder?.close();throw Error('folder')}
}
function scopeText(scope,zh){
  if(!scope)return zh?'不允许连接':'No access'
  return [scope.control?(zh?'键鼠控制':'Keyboard & mouse'):(zh?'仅查看':'View only'),
    (zh?'屏幕 ':'Displays ')+scope.screens.map(d=>d.slot+' '+d.label).join(', '),
    require('../../ui/inspection.js').describe(scope.inspection,zh),
    scope.agent?(zh?'独立智能体':'Independent agents'):'',
    scope.clipboard?(zh?'该机剪贴板 · ':'Clipboard on this computer · ')+require('../../ui/exchange-policy.js').label(scope.clipboard.mode,zh)+
      (scope.clipboard.automatic?(zh?'（允许重复读取与同步）':' (repeated access and sync allowed)'):(zh?'（每次读取需本机同意）':' (approve each read locally)'))+
      (scope.agent?(zh?' · 独立智能体不共享剪贴板':' · unavailable to independent agents'):''):'',
    scope.find?(scope.transfer?(zh?'查找及收发':'Search & transfer'):(zh?'查找':'Search'))+' · '+scope.folder:''
  ].filter(Boolean).join('  /  ')
}
function consentText(review,folder,zh){
  const {local,peer,code,server}=review
  const info=p=>[p.name,p.platform==='win32'?'Windows':'macOS',p.fingerprint].join(' · ')
  const service=server==='lan'?(zh?'仅局域网':'LAN only'):server
  return [
    (zh?'核对码  ':'Compare  ')+code+'  ·  '+service,info(local),info(peer),'',
    peer.name+' → '+local.name+'    '+scopeText(local.scope,zh),
    local.scope?.find?folder.path:'',
    local.name+' → '+peer.name+'    '+scopeText(peer.scope,zh),'',
    local.scope?(zh?'允许这台电脑以后直接连接，无需每次重新确认。你可以随时在设备管理中暂停或撤销权限。':
      'This computer can connect to your device in future without asking again. Pause or revoke this access in My devices at any time.'):
      (zh?'本机没有授予对方访问权限。':'This device grants no incoming access.'),
    zh?'配对后不会自动共享屏幕。请由本机机主确认。':'Pairing will not start sharing. Only the local owner should confirm.'
  ].join('\n')
}
module.exports={descriptor,matching,folderRecord,restoreFolder,consentText,scopeText}
