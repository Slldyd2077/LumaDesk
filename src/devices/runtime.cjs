'use strict'

const {join}=require('node:path')
const {hostname}=require('node:os')
const C=require('./crypto.cjs')
const G=require('./grant.cjs')
const {Directory,reason}=require('./directory.cjs')
const {DeviceStore,systemVault,defaults,preferences}=require('./store.cjs')
const {descriptor,matching,folderRecord,restoreFolder,consentText}=require('./policy.cjs')
const {check}=C

const defaultName=()=>Array.from(hostname().split('.')[0].replace(/[\p{Cc}\p{Cf}]/gu,' ').trim()).slice(0,32).join('')||
  (process.platform==='win32'?'Windows':'Mac')

// All owner operations originate in the local main frame. Changes that
// create or resume access get a second, native confirmation while idle.
// The structured agent entry point below only accepts a small read/call API.
class DesktopDevices {
  constructor(io) {
    this.io=io
    this.locked=false;this.sleep=false;this.closed=false
    this.agentRequests=new Map()
    const store=new DeviceStore(join(io.profile,'device-library'),systemVault(io.safeStorage))
    this.directory=new Directory({store,network:()=>io.network(),status:r=>this.status(r),
      changed:id=>this.publish(id),start:ticket=>io.send({type:'start',ticket}),
      end:(session,why)=>{io.released?.(session);io.cut(session);io.send({type:'close',id:session.id,why})}})
    this.loaded=this.directory.load().then(()=>{
      if(this.closed)return this.directory.close()
      io.background(this.directory.prefs.background)
    }).catch(e=>{this.fault=reason(e)})
  }
  status(row){
    if(this.sleep)return 'asleep'
    if(this.locked || this.io.locked())return 'locked'
    if(this.pair||this.confirming||this.io.busy())return 'busy'
    const rights=G.local(row).scope
    if(!rights)return 'available'
    if(!this.io.permitted(rights.control))return 'permission'
    if(!this.io.connectedDisplays(rights.screens))return 'display'
    return 'available'
  }
  publish(id){
    if(this.closed)return
    const d=this.directory
    const r=d.rows.get(id)
    this.io.send({type:'row',id,row:r?d.snapshot(r):null})
  }
  async snapshot(){
    await this.loaded
    const d=this.directory
    return {rows:this.fault?[]:d.list(),prefs:d.prefs||defaults(),err:this.fault||'',name:defaultName(),
      login:this.io.login(),supportsLogin:this.io.supportsLogin,version:this.io.version,
      fingerprint:d.store.identity?C.fingerprint(C.pub(d.store.identity.sign)):''}
  }
  idle(){
    return !(this.closed||this.locked||this.sleep||this.io.locked()||this.io.sharing()||
      this.io.remoteActive()||this.directory.sessions.size||this.directory.pending.size)
  }
  available(){
    check(!this.closed && !this.locked && !this.sleep && !this.io.locked(),'locked')
    check(!this.fault && !this.directory.failed,'storage')
  }
  async confirm(lang,title,detail,action){
    check(this.idle() && !this.confirming,'busy')
    this.confirming=true
    try{
      const yes=await this.io.confirm({lang,title,detail,action})
      check(yes && this.idle(),'canceled')
    }finally {this.confirming=false}
  }
  abort(){
    if(this.pair)this.pair.closed=true
    this.pair=null
    this.chosen=null
    this.displays=null
    clearTimeout(this.expiry)
  }
  current(){
    this.available()
    check(this.pair && this.idle(),'busy')
    this.pair.alive()
    return this.pair
  }
  async begin({host,binding,expiresAt,server}) {
    check(this.idle() && !this.pair && typeof host==='boolean','busy')
    const p=this.pair=new G.Pair({identity:this.directory.store.identity,role:host?'host':'guest',
      binding,server,expires:expiresAt,platform:process.platform,version:this.io.version})
    this.expiry=setTimeout(()=>{
      if(this.pair!==p)return
      this.abort()
      this.io.send({type:'pair-expired'})
    },Math.max(1,expiresAt-Date.now()))
    try{
      this.displays=await this.io.inventory()
      check(p===this.current(),'expired')
      return {name:defaultName(),server,platform:process.platform,
        screens:this.displays.map(item=>({...descriptor(item),primary:item.primary})),
        canControl:this.io.control(),canView:this.io.permitted(false),fingerprint:C.fingerprint(C.pub(p.identity.sign))}
    }catch(e){this.abort();throw e}
  }
  async choose(){
    const pair=this.current()
    check(!pair.mine && !this.choosing,'busy')
    this.choosing=true
    try{
      const path=await this.io.pick()
      if(!path)return {canceled:true}
      const info=await folderRecord(path,this.io.profile).catch(()=>{throw Error('folder')})
      check(pair===this.current() && !pair.mine,'expired')
      this.chosen=info
      return {path:info.path,name:info.name}
    }finally{this.choosing=false}
  }
  propose({name,type,incoming,control,agent,find,transfer,slots,clipboard,inspection}){
    const p=this.current()
    check([incoming,control,agent,find,transfer].every(x=>typeof x==='boolean') && Array.isArray(slots),'scope')
    let rights=null
    if(incoming){
      check(this.io.permitted(control),'permission')
      const screens=this.displays.filter(d=>slots.includes(d.slot)).map(descriptor)
      check(screens.length===slots.length && this.io.connectedDisplays(screens),'display')
      if(find)check(this.chosen,'folder')
      rights={screens,control,agent,find,transfer,folder:find?this.chosen.name:null}
      const clip=require('../../ui/exchange-policy.js').grant(clipboard)
      if(clip.mode!=='off')rights.clipboard=clip
      if(inspection!==undefined)rights.inspection=inspection
    }else check(!control && !agent && !find && !transfer && !slots.length,'scope')
    check(incoming || !p.other || p.other.scope,'scope')
    const message=p.propose({name,type,rights,folder:this.chosen})
    return {message,reveal:p.locked?p.reveal():null}
  }
  review(message){
    const p=this.current()
    p.receive(message)
    const other=this.directory.rows.get(G.deviceId(p.other))
    check(!other || other.revoked,'duplicate')
    return p.review()
  }
  async approve({id,code,lang}){
    const p=this.current()
    const review=p.review()
    check(review && review.id===id && code===review.code && !p.proof,'consent')
    const zh=lang==='zh'
    await this.confirm(lang,zh?'确认长期设备配对':'Confirm device pairing',
      consentText(review,p.folder,zh),zh?'确认配对':'Pair devices')
    check(p===this.current(),'expired')
    if(p.mine.scope) {
      check(this.io.permitted(p.mine.scope.control),'permission')
      check(this.io.connectedDisplays(p.mine.scope.screens),'display')
    }
    return p.approve(code)
  }
  async commit(){
    const p=this.current()
    if(p.mine.scope){
      check(this.io.permitted(p.mine.scope.control),'permission')
      check(this.io.connectedDisplays(p.mine.scope.screens),'display')
    }
    if(p.folder){
      const folder=await restoreFolder(p.folder,p.mine.scope)
      await folder.close()
    }
    const id=await this.directory.commit(p,()=>p===this.pair && this.idle(),true)
    const receipt=this.directory.receipt(id)
    this.abort()
    return {id,receipt}
  }
  async activate({id,lang}){
    const d=this.directory
    const s=d.session(id)
    check(s.host && !s.activating && !this.io.sharing() && !this.io.remoteActive(),'busy')
    s.activating=true
    const scope=G.permission(s.row,s.origin,true)
    check(this.io.permitted(scope.control),'permission')
    const screens=await this.io.inventory()
    check(matching(scope.screens,screens),'display')
    const folder=await restoreFolder(s.row.folder,scope)
    try{
      this.available()
      check(d.session(id)===s && !this.io.sharing() && !this.io.remoteActive(),'expired')
      const approval=await this.io.activate({s,lang,scope,screens,folder})
      check(d.session(id)===s,'expired')
      return approval
    }catch(e){await folder?.close();throw e}
  }
  connect(id,origin,clientKey=null){
    this.available()
    check(!this.pair && !this.confirming && !this.io.sharing() && this.io.canDial(),'busy')
    const result=this.directory.connect(id,origin,clientKey)
    if(result.focus)this.io.send({type:'focus',id:result.focus,origin})
    return result
  }
  async action(op,data={}){
    await this.loaded
    if(op==='list')return this.snapshot()
    if(op==='cancel-pair'){this.abort();return true}
    if(op==='disconnect'){
      const s=[...this.directory.sessions.values()].find(x=>x.id===data.id)
      this.directory.disconnected(data.id,data.why)
      if(s)this.io.released?.(s)
      if(s?.host)this.io.cut(s)
      return true
    }
    if(op==='result')return this.answer(data)
    this.available()
    if(op==='claim-command'){
      const req=this.agentRequests.get(data.key)
      if(!req?.task?.claim||req.s.id!==data.id)return false
      return req.task.claim(data.phase)
    }
    const d=this.directory
    const zh=data.lang==='zh'
    switch(op){
      case 'begin':return this.begin(data)
      case 'folder':return this.choose()
      case 'identify':this.current();return this.io.identify(this.displays)
      case 'proposal':return this.propose(data)
      case 'commitment':{
        const p=this.current()
        p.lock(data)
        return p.mine?p.reveal():null
      }
      case 'review':return this.review(data)
      case 'approve':return this.approve(data)
      case 'accept':this.current().accept(data);return true
      case 'commit':return this.commit()
      case 'acknowledge':this.directory.acknowledge(data.id,data.receipt);return true
      case 'connect':return this.connect(data.id,'ui')
      case 'cancel':{
        const r=d.record(data.id)
        check(d.pending.has(r.id),'expired')
        d.stop(r,'canceled');return true
      }
      case 'ready':{
        const s=d.session(data.id)
        if(G.remote(s.row).server==='lan')check(this.io.address()===data.server,'service')
        d.ready(data.id,data.server);return true
      }
      case 'activate':return this.activate(data)
      case 'active':d.active(data.id);this.io.bound?.(d.session(data.id));return true
      case 'preference':d.preference(data.id,data.slot,data.quality,data.profile);this.selected=data.id;return true
      case 'check':{
        const r=d.record(data.id)
        check(!r.revoked,'revoked')
        return d.bus.checkNow(r.grantId)
      }
      case 'network':d.bus?.refresh();return true
      case 'pause':await d.pause(data.id,true);return true
      case 'resume':{
        const r=d.record(data.id)
        check(r.paused && !r.revoked,'paused')
        const epoch=d.barrier(r)
        await this.confirm(data.lang,zh?'恢复设备权限':'Resume device access',
          consentText({local:G.short(G.local(r)),peer:G.short(G.remote(r)),server:G.remote(r).server,
            code:C.fingerprint(G.remote(r).sign)},r.folder,zh).replace(/^[^\n]+\n/,''),
          zh?'恢复授权':'Resume access')
        check(d.record(data.id)===r,'expired')
        await d.pause(data.id,false,epoch);return true
      }
      case 'edit':check(!this.io.sharing(),'busy');d.edit(data.id,data.patch);return true
      case 'revoke':
      case 'remove': {
        const r=d.record(data.id)
        const remove=op==='remove'
        if(this.io.sharing() || this.confirming || this.pair)throw Error('busy')
        const name=r.alias||G.remote(r).name
        const detail=(r.revoked?(zh?'移除这条设备记录。':'Remove this device record.'):
          (zh?'终止会话并解除双向授权。以后需要双方重新配对。':'End the session and revoke access in both directions. Pair again to reconnect.'))+
          '\n\n'+name+'\n'+C.fingerprint(G.remote(r).sign)
        const title=remove?(zh?'移除设备':'Remove device'):(zh?'解除配对':'Unpair device')
        this.confirming=true
        let ok=false
        try{ok=await this.io.confirm({lang:data.lang,title,detail,action:title,restricting:true})}
        finally{this.confirming=false}
        check(ok && !this.io.sharing() && d.record(data.id)===r,'canceled')
        d.revoke(data.id,remove)
        const removed=await d.store.pending(r.grantId)
        return {cleanupPending:removed===false}
      }
      case 'settings':{
        check(!this.io.sharing() && !this.confirming,'busy')
        const prefs=preferences(data.prefs)
        if(typeof data.login!=='boolean')throw Error('invalid')
        const current=this.io.login()
        if((data.login&&!current) || (prefs.background&&!d.prefs.background)){
          await this.confirm(data.lang,zh?'更改运行方式':'Change launch behavior',
            [(prefs.background?(zh?'关闭窗口后保留可见托盘或菜单栏图标。':'Keep the app available in the tray or menu bar when the window closes.'):''),
              data.login?(zh?'登录系统时启动 LumaDesk。':'Start LumaDesk when you sign in.'):''].filter(Boolean).join('\n'),
            zh?'应用设置':'Apply changes')
        }
        if(current!==data.login)this.io.setLogin(data.login)
        if(prefs.background!==d.prefs.background)this.io.background(prefs.background)
        d.store.savePrefs(prefs)
        d.prefs=prefs
        return this.snapshot()
      }
      default:throw Error('invalid')
    }
  }
  async agent(op,id,slot,caller,task){
    await this.loaded
    this.available()
    check(!task?.signal?.aborted,'canceled')
    if(caller)check(caller.active && (!caller.permitted||caller.permitted()),'agent')
    const clientKey=caller?.key||null
    const d=this.directory
    if(op==='list')return d.list(true,clientKey)
    const r=d.record(id)
    check(G.remote(r).scope?.agent && !r.revoked,'agent')
    const info=d.snapshot(r,true,clientKey)
    if(op==='status')return info
    if(op==='capabilities')return {access:info.remote,status:info.status,canConnect:info.canConnect}
    if(op==='screens')return info.remote.screens
    if(op==='connect'){
      if(caller)check((caller.remaining?.()??1000)>100,'expired')
      const result=this.connect(id,'agent',clientKey)
      if(caller&&task)task.committed=true
      return result
    }
    check(['disconnect','diagnostics','select'].includes(op),'agent')
    const s=d.sessions.get(id)
    check(s?.active && s.origin==='agent' && (s.clientKey||null)===clientKey && !s.host && !r.paused,'agent')
    if(op==='select')check(info.remote.screens.some(d=>d.slot===slot),'display')
    return this.forward(s,op,{slot},task)
  }
  forward(s,op,details,task){
    this.available()
    check(this.directory.sessions.get(s.row.id)===s && s.active && !s.host && s.origin==='agent','expired')
    G.permission(s.row,'agent',false)
    check(this.agentRequests.size<8,'busy')
    const key=C.nonce()
    check(!task?.signal?.aborted,'canceled')
    return new Promise(resolve=>{
      const cancel=()=>this.io.send({type:'cancel-command',id:s.id,key})
      const finish=result=>{
        task?.signal?.removeEventListener('abort',cancel)
        this.agentRequests.delete(key);clearTimeout(timer)
        resolve(result)
      }
      const timer=setTimeout(()=>finish({error:'timeout'}),24000)
      this.agentRequests.set(key,{finish,s,op,task})
      task?.signal?.addEventListener('abort',cancel,{once:true})
      this.io.send({type:'agent',key,op,...details,id:s.id,guarded:!!task?.claim})
    })
  }
  answer({key,result}){
    const request=this.agentRequests.get(key)
    if(!request)return false
    const {s,op,finish}=request
    if(op!=='disconnect' && this.directory.sessions.get(s.row.id)!==s)return finish({error:'expired'})
    finish(result)
    return true
  }
  emergency(id) {
    const d=this.directory
    for(const s of [...d.sessions.values()]){
      if(s.id===(id||(s.host?s.id:this.selected))){
        d.pause(s.row.id,true).catch(()=>d.stop(s.row,'paused'))
      }
    }
    d.stopAll('canceled')
  }
  transition(name,enabled){
    this[name]=enabled
    const d=this.directory
    if(enabled){
      this.abort()
      d.stopAll(name==='sleep'?'asleep':'locked')
    }
    d.bus?.announce()
    if(!enabled) {
      d.bus?.refresh()
      for(const r of d.rows.values())if(!r.revoked)d.bus?.check(r.grantId)
    }
  }
  close(){
    if(this.closed)return
    this.closed=true
    this.abort()
    for(const pending of this.agentRequests.values())pending.finish({error:'closed'})
    this.directory.close()
  }
}
module.exports={DesktopDevices}
