'use strict'
const {execFile}=require('node:child_process')
const {promisify}=require('node:util')
const {fstatSync}=require('node:fs')
const {createConnection}=require('node:net')
const {basename,dirname,join,relative}=require('node:path')
const {randomUUID}=require('node:crypto')
const {serve}=require('./stdio.cjs')
const {permission}=require('../devices/grant.cjs')
const {operations}=require('./tools.cjs')

const fail=error=>({ok:false,version:1,error})
const safe=s=>typeof s==='string'?s.replace(/[\p{Cc}\p{Cf}]/gu,' ').trim().slice(0,100):''
const execute=promisify(execFile)
async function parent(bridge){
  const pid=process.ppid
  if(!Number.isSafeInteger(pid)||pid<=1)throw Error('identity')
  const options={windowsHide:true,timeout:3500,maxBuffer:4096}
  let path,start
  if(process.platform==='darwin'){
    path=(await execute('/bin/ps',['-ww','-p',String(pid),'-o','comm='],options)).stdout.trim()
    start=(await execute('/bin/ps',['-p',String(pid),'-o','lstart='],options)).stdout.trim()
  }else if(process.platform==='win32'){
    const ps=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
    if(!bridge)throw Error('identity')
    const inspect=[
      "$ErrorActionPreference='Stop'",
      "[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding($false)",
      "$broker=Get-Process -Id "+pid,
      "$caller=(Get-CimInstance Win32_Process -Filter 'ProcessId="+pid+"').ParentProcessId",
      "$app=Get-Process -Id $caller",
      "if($app.StartTime -gt $broker.StartTime){throw 'identity'}",
      "[ordered]@{broker=$broker.Path;created=$broker.StartTime.ToFileTimeUtc().ToString();pid=$app.Id;path=$app.Path;start=$app.StartTime.ToFileTimeUtc().ToString()} | ConvertTo-Json -Compress"
    ].join(';')
    const result=await execute(ps,['-NoProfile','-NonInteractive','-Command',inspect],{...options,timeout:8000})
    const info=JSON.parse(result.stdout.replace(/^\ufeff/,''))
    if(pid!==process.ppid||!info.broker||relative(bridge,info.broker)||!info.created||
      !Number.isSafeInteger(info.pid)||info.pid<=1||!info.start||!info.path||/[\p{Cc}\p{Cf}]/u.test(info.path))
      throw Error('identity')
    return {pid:info.pid,path:info.path,start:info.start,display:safe(basename(info.path)),broker:pid,created:info.created}
  }
  if(!path||!start||pid!==process.ppid||/[\p{Cc}\p{Cf}]/u.test(path))throw Error('identity')
  return {pid,path,start,display:safe(basename(path))}
}
const same=(a,b)=>!!a&&!!b&&a.pid===b.pid&&a.path===b.path&&a.start===b.start&&a.broker===b.broker&&a.created===b.created
// Redirected scripts and log files are not MCP clients.
function inherited(stream){
  if(!stream || stream.isTTY)return false
  if(typeof stream.fd!=='number')return false
  try{
    const stat=fstatSync(stream.fd)
    return stat.isFIFO()||stat.isSocket()
  }catch{return false}
}
function channel(app,developmentEntry){
  if(process.platform!=='win32')return {identity:parent,start:client=>client.start(process.stdin,process.stdout)}
  const route=app.commandLine.getSwitchValue('mcp-local')
  if(!/^[a-f0-9]{32}$/.test(route))return null
  const helper=app.isPackaged?join(dirname(process.execPath),'LumaDesk-MCP.exe'):developmentEntry
  if(!helper)return null
  const identity=async()=>{
    const result=await parent(helper)
    if(app.isPackaged){
      const fs=require('node:fs/promises')
      const info=await fs.lstat(helper)
      if(!info.isFile()||info.isSymbolicLink()||info.size>1024*1024)throw Error('identity')
      const bytes=await fs.readFile(helper)
      const hash=require('node:crypto').createHash('sha256').update(bytes).digest('hex')
      if(hash!==await fs.readFile(join(__dirname,'mcp.sha256'),'utf8'))throw Error('identity')
    }
    return result
  }
  let pipe
  return {
    identity,inherited:stream=>!!pipe && stream===pipe,
    async start(client){
      try{
        const caller=await identity()
        const link=createConnection('\\\\.\\pipe\\lumadesk-mcp-'+route)
        pipe=link
        link.on('error',()=>client.close())
        link.once('connect',async()=>{
          try{
            if(!same(caller,await identity()))throw Error('identity')
            client.start(link,link)
          }catch{link.destroy();client.close()}
        })
      }catch{client.close()}
    },
    close:()=>pipe?.destroy()
  }
}
function alive(p){
  try{
    if(!p || (p.broker||p.pid)!==process.ppid)return false
    process.kill(p.pid,0)
    if(p.broker)process.kill(p.broker,0)
    return true
  }catch{return false}
}
const scopesFor=({control,inspection,find,transfer})=>[
  'read','connect',...control&&inspection?['inspect','input']:[],...find?['find']:[],...transfer?['transfer']:[]
]
function credential({device,requested,now,minutes}){
  if(![15,30,60].includes(minutes)||!Array.isArray(requested)||requested.length>6||
    new Set(requested).size!==requested.length || !requested.includes('read') || !requested.includes('connect'))throw Error('scope')
  const scope=permission(device,'agent',false)
  const choices=scopesFor(scope)
  if(requested.some(k=>!choices.includes(k)) ||
     requested.includes('input')&&!requested.includes('inspect') ||
     requested.includes('transfer')&&!requested.includes('find'))throw Error('scope')
  return {key:randomUUID(),deviceId:device.id,grantId:device.grantId,
    scopes:new Set(requested),created:now,expires:now+minutes*60000,active:true,sessionId:null}
}

// Local action space for one inherited process pipe, one pre-approved
// device grant and at most one outgoing session. There are no stored tokens.
function connector(io){
  const d=io.devices.directory
  const now=io.now||(()=>performance.now())
  let source,claimed='',client,closed=false,approving=false,transport,ticker
  function state(){
    const current=client?.active&&client
    return {available:!closed && !!source,source:source?.display,pid:source?.pid,claimed,
      authorized:!!current,deviceId:current?.deviceId||null,
      seconds:current?Math.max(0,Math.ceil((current.expires-now())/1000)):0,
      minutes:current?(current.expires-current.created)/60000:0,
      scopes:current?[...current.scopes]:[],connected:!!current?.sessionId}
  }
  const publish=()=>io.notify(state())
  function revoke(disconnect=true){
    const old=client
    if(!old)return
    client=null
    old.active=false
    clearInterval(ticker)
    const s=d.sessions.get(old.deviceId),p=d.pending.get(old.deviceId)
    if(disconnect && s && s.clientKey===old.key)d.stop(s.row,'canceled')
    else if(p?.clientKey===old.key)d.stop(p.row,'canceled')
    publish()
  }
  function valid(c){
    if(!c||!c.active||c!==client||closed||io.locked()||!io.visible()||
       now()>=c.expires||now()<c.created||!io.alive(source))return false
    const row=d.rows.get(c.deviceId)
    if(!row||row.grantId!==c.grantId||row.paused||row.revoked||row.keyError||d.failed||d.closed)return false
    try{permission(row,'agent',false)}catch{return false}
    if(c.dialed && !c.sessionId &&
      d.pending.get(c.deviceId)?.clientKey!==c.key && d.sessions.get(c.deviceId)?.clientKey!==c.key)return false
    if(c.sessionId){
      const call=d.sessions.get(c.deviceId)
      if(!call?.active||call.host||call.origin!=='agent'||call.id!==c.sessionId||call.clientKey!==c.key)return false
    }
    return true
  }
  async function approve(data){
    if(!source||closed||client||approving||!io.idle()||!io.foreground())throw Error('busy')
    if(!data||typeof data.id!=='string')throw Error('scope')
    approving=true
    try{
      const row=d.record(data.id)
      const lease=credential({device:row,requested:data.scopes,now:now(),minutes:data.minutes})
      if(!same(source,await io.identity())||closed||!io.foreground()||!io.idle())throw Error('identity')
      const zh=data.lang==='zh'
      const detail=d.snapshot(row,true)
      const labels={read:zh?'设备和会话状态':'Device and session status',connect:zh?'单次连接、选屏和断开':'One connection, display selection and disconnect',
        inspect:zh?'焦点元数据':'Focus metadata',input:zh?'受限文字和快捷键':'Guarded text and shortcuts',
        find:zh?'查找已授权文件':'Search approved folders',transfer:zh?'收发文件':'Send and receive files'}
      const info=[
        (zh?'父进程 ':'Parent process ')+source.display+' · PID '+source.pid,
        source.path,
        (zh?'客户端自报名称 ':'Client-supplied name ')+claimed,
        detail.name+' · '+detail.fingerprint,
        [...lease.scopes].map(scope=>labels[scope]).join(' · '),
        (zh?'有效期 ':'Duration ')+data.minutes+(zh?' 分钟':' minutes'),
        zh?'仅限本次进程和这台设备。工具无法批准配对或新增目录。输入和文件操作需要另行交接。':
          'This process and device only. Tools cannot approve pairing or add folders. Input and file operations require a separate handoff.'
      ].join('\n')
      const approved=await io.confirm({lang:data.lang,title:zh?'允许本地 MCP 客户端？':'Allow this local MCP client?',
        detail:info,action:zh?'允许本次连接':'Allow one session'})
      if(!approved||!same(source,await io.identity())||closed||!io.idle()||!io.foreground()||
        row!==d.record(data.id)||!permission(row,'agent',false))throw Error('canceled')
      lease.created=now()
      lease.expires=lease.created+data.minutes*60000
      lease.permitted=()=>valid(lease)
      lease.remaining=()=>Math.max(0,Math.floor(lease.expires-now()))
      client=lease
      if(!valid(client)){revoke();throw Error('expired')}
      let remaining=data.minutes
      ticker=setInterval(()=>{
        if(!valid(lease)){if(client===lease)revoke();return}
        const next=Math.ceil((lease.expires-now())/60000)
        if(remaining!==next){remaining=next;publish()}
      },1000)
      ticker.unref?.()
      publish()
      return state()
    }finally{approving=false}
  }
  async function call(name,args,signal){
    const c=client
    if(signal?.aborted)return fail('CANCELED')
    if(!valid(c)){revoke();return fail('NOT_ALLOWED')}
    if(!Object.hasOwn(operations,name)||!c.scopes.has(operations[name].policy))return fail('NOT_ALLOWED')
    if(name==='connect_device' && (c.dialed || !io.idle() || !io.canDial()))return fail('BUSY')
    if(name==='find_file' && args?.side==='local'&&!c.scopes.has('transfer'))return fail('NOT_ALLOWED')
    if(name==='connect_device'){
      if(c.dialing)return fail('BUSY')
      c.dialing=true
    }
    let result
    try{result=await io.tools.run(name,args,c,signal)}
    finally{if(name==='connect_device')c.dialing=false}
    if(name==='disconnect_device'&&result.ok)return result
    if(!valid(c)){
      if(c===client)revoke()
      return result?.error==='UNCONFIRMED'?result:fail('NOT_ALLOWED')
    }
    return result
  }
  function bind(session){
    if(!session?.clientKey)return
    const c=client
    if(!valid(c)||session.clientKey!==c.key||c.deviceId!==session.row.id||c.sessionId&&c.sessionId!==session.id){
      d.stop(session.row,'canceled')
      return
    }
    c.sessionId=session.id
    publish()
  }
  function release(session){
    if(session?.clientKey && session.clientKey===client?.key)revoke(false)
  }
  function local(id){
    if(!client || !id)return
    if(client.sessionId===id)revoke(!valid(client))
    else if(!client.sessionId && d.sessions.get(client.deviceId)?.id===id)revoke()
  }
  function close(){
    if(closed)return
    closed=true
    revoke()
    clearInterval(ticker)
    transport?.close()
    io.closeChannel?.()
    source=null
    publish()
  }
  function start(input,output){
    if(transport||closed||!input.readable||!output.writable || !(io.inherited||inherited)(input) || !(io.inherited||inherited)(output))return
    transport=serve({input,output,version:io.version,call,ended:close,
      hello:clientName=>{
        claimed=safe(clientName)
        io.identity().then(info=>{if(!closed){source=info;publish()}}).catch(close)
      }})
  }
  return {start,approve,revoke,release,local,bind,state,close,call}
}
module.exports={connector,parent,credential,scopesFor,inherited,channel,alive}
