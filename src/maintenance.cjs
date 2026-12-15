'use strict'

const {join,basename}=require('node:path')
const {promisify}=require('node:util')
const exec=promisify(require('node:child_process').execFile)
const fs=require('node:fs/promises')
const {constants}=require('node:fs')
const {installer}=require('./updates/installer.cjs')
const {updater,reason}=require('./updates/manager.cjs')
const {binary}=require('../native/location.cjs')
const mac=process.platform==='darwin'
async function windowsStatus(){
  const ps=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  const cmd=[
    '$id = [Security.Principal.WindowsIdentity]::GetCurrent()',
    '$user = [Security.Principal.WindowsPrincipal]::new($id)',
    '$admin = $user.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)',
    '$number = [Diagnostics.Process]::GetCurrentProcess().SessionId',
    '$enabled = $null',
    'try { $enabled = @(Get-NetFirewallProfile -PolicyStore ActiveStore -ErrorAction Stop | Where-Object { "$($_.Enabled)" -eq "True" }).Count } catch {}',
    '[ordered]@{session=$number; elevated=$admin; profiles=$enabled} | ConvertTo-Json -Compress'
  ].join('; ')
  const {stdout}=await exec(ps,['-NoProfile','-NonInteractive','-Command',cmd],{timeout:8000,maxBuffer:2048,windowsHide:true})
  const result=JSON.parse(stdout)
  return {session:Number.isInteger(result.session)?result.session:null,
    elevated:typeof result.elevated==='boolean'?result.elevated:null,
    profiles:Number.isInteger(result.profiles)?result.profiles:null}
}
function maintenance({electron,win,trust,rehearsal,atRest,lang,accessibility,recording,lan,displays}){
  const {app,ipcMain,desktopCapturer,net,shell,dialog}=electron
  const foreground=()=>!win.isDestroyed() && win.isVisible() && win.isFocused() && !win.isMinimized()
  const idle=()=>!win.isDestroyed() && atRest()
  const confirm=async request=>{
    if(rehearsal || !idle() || !foreground())return false
    const zh=lang()==='zh',back=request.op==='rollback'
    const version=back?request.previous.previous:request.asset.version
    const warning=mac?(zh?'本地临时签名，未经 Apple 公证。':'Ad hoc signature, no Apple notarization.'):
      (zh?'Windows 安装程序未签名。':'The Windows installer is unsigned.')
    const detail=[
      'LumaDesk '+app.getVersion()+' → '+version,
      back?(zh?'上个版本的本机备份':'Previous local backup'):'github.com/Slldyd2077/LumaDesk',
      'SHA-256  '+(back?request.previous.priorHash:request.asset.sha256),warning,'',
      zh?'先保存工作，结束其他任务和媒体播放。确认后会退出本机应用。安装后请手动打开，保留所有系统安全提示。':
        'Save your work and finish any tasks or playback first. Confirmation quits this app. Reopen it yourself afterward and keep all system security checks enabled.'
    ].join('\n')
    const action=zh?(back?'退出并回滚':'退出并安装'):(back?'Quit and restore':'Quit and install')
    const {response}=await dialog.showMessageBox(win,{type:'warning',title:'LumaDesk',
      message:zh?'确认更换这台电脑上的 LumaDesk？':'Change LumaDesk on this computer?',
      detail,buttons:[zh?'取消':'Cancel',action],cancelId:0,defaultId:0,noLink:true})
    return response===1 && idle()
  }
  const io=installer({app,enabled:!rehearsal,idle,foreground,confirm,
    reveal:file=>{if(!rehearsal && idle())shell.showItemInFolder(file)},
    changed:state=>{if(!win.isDestroyed())win.webContents.send('update-state',state)}})
  const updates=updater(io)
  if(io.installed)void updates.status()
  let probing=false
  async function permissions(probe){
    if(!idle()||updates.busy||probing)throw Error('busy')
    probing=true
    try{
      const input=await fs.access(binary('input'),constants.X_OK).then(()=>true,()=>false)
      const data={mac,simulated:rehearsal,current:app.getVersion(),installed:io.installed,
        copy:app.isPackaged?app.getPath('exe'):basename(app.getPath('exe')),input,
        screen:mac&&!rehearsal?recording():'unknown',access:mac&&!rehearsal?accessibility():null,
        internet:rehearsal?null:net.isOnline(),lan:!rehearsal && !!lan(),audio:'unknown'}
      if(rehearsal)return data
      if(!mac){
        const list=await displays().catch(()=>[])
        data.displays=list.length
        data.physical=list.map(d=>d.label).filter(Boolean).slice(0,6)
        if(probe){
          if(!foreground()||!idle())throw Error('activity')
          const info=await windowsStatus().catch(()=>({}))
          Object.assign(data,info)
          if(!foreground() || !idle())throw Error('activity')
          try{
            // Only an explicit local check. No thumbnails are returned, stored,
            // transmitted or attached to diagnostics. A black image is inconclusive.
            const sources=await desktopCapturer.getSources({types:['screen'],thumbnailSize:{width:16,height:16}})
            const usable=sources.filter(s=>s.display_id && !s.thumbnail.isEmpty() &&
              s.thumbnail.toBitmap().some((c,i)=>i%4!==3 && c>0)).length
            data.screen=usable>0 && usable===list.length?'sampled':usable?'partial':'unknown'
          }catch{data.screen='failed'}
        }
      }
      return data
    }finally{probing=false}
  }
  ipcMain.handle('local-settings',async(event,operation,channel)=>{
    if(!trust(event))return {error:'permission'}
    try{
      if(operation==='permissions'||operation==='probe')return {value:await permissions(operation==='probe')}
      if(operation==='accessibility'){
        if(rehearsal||!mac||!idle()||!foreground())throw Error('permission')
        await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility')
        return {value:true}
      }
      if(probing)throw Error('busy')
      if(rehearsal && !['status','cancel'].includes(operation))throw Error('unsupported')
      return {value:await updates.run(operation,channel)}
    }catch(e){return {error:reason(e)}}
  })
  return {get busy(){return probing || updates.busy},stop:updates.stop}
}
module.exports={maintenance}
