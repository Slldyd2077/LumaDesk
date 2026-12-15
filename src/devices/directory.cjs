'use strict'

const C=require('./crypto.cjs')
const G=require('./grant.cjs')
const H=require('./handshake.cjs')
const Profile=require('../../ui/display-profile.js')
const {Presence}=require('./presence.cjs')
const {check}=C
const errors=new Set(['invalid','busy','version','display','folder','network','service','timeout','revoked',
  'paused','locked','permission','asleep','offline','unknown','direction','agent','identity','expired',
  'consent','canceled','scope','vault','storage','schema','integrity','duplicate','unavailable','closed',
  'negotiation','capture','relay','activation','interrupted','idleExpired','sessionLimit','direct','unreachable','picture','verify','limit','replayed'])
const reason=e=>errors.has(e?.message)?e.message:'unavailable'
const last=(...v)=>Math.max(0,...v.filter(Number.isFinite))

// This directory lives only in the main process. The presence layer cannot
// authorize a call, and no network message is allowed to create a pairing.
class Directory {
  constructor(options){
    const {store,network,now=Date.now,status=()=> 'available',changed=()=>{},start,end,open}=options
    Object.assign(this,{store,network,now,status,changed,start,end,open})
    this.rows=new Map()
    this.notices=new Map()
    this.sessions=new Map()
    this.pending=new Map()
    this.failures=new Map()
    this.seen=new Map()
    this.dirty=new Set()
    this.writes=new WeakMap()
    this.fences=new WeakMap()
  }
  async load(){
    const {rows,prefs}=await this.store.load()
    this.prefs=prefs
    for(const row of rows) {
      G.checkRow(row)
      if(row.tomb)this.notices.set(row.grantId,row)
      else this.rows.set(row.id,row)
    }
    if(this.store.identity)this.boot()
    return this
  }
  boot(){
    if(this.bus)return
    this.bus=new Presence({identity:this.store.identity,network:this.network,now:this.now,open:this.open,
      status:r=>this.hostState(r),
      onState:(r,state,detail,seen)=>{
        if(seen && r.lastOnline<seen){r.lastOnline=seen;this.dirty.add(r)}
        if(state==='online' && detail==='paused')this.stop(r,'paused',false)
        this.changed(r.id)
      },onRecord:(row,m)=>this.receive(row,m)})
    this.bus.start([...this.rows.values(),...this.notices.values()])
    this.flushAt=this.now()+300000
    this.timer=setInterval(()=>this.tick(),700)
    this.timer.unref?.()
  }
  hostState(row){
    if(row.keyError)return 'permission'
    if(row.paused || this.failed)return 'paused'
    if(row.awaiting)return 'busy'
    if(this.sessions.has(row.id))return 'busy'
    return this.status(row)
  }
  record(id){
    const r=this.rows.get(id)
    check(r,'revoked')
    return r
  }
  snapshot(r,agent=false,clientKey=null){
    const peer=G.remote(r),self=G.local(r)
    if(agent && (!peer.scope?.agent || r.revoked))return null
    const instance=this.sessions.get(r.id)
    const dial=this.pending.get(r.id)
    const visible=!agent || (instance?.origin==='agent' && !instance.host && (instance.clientKey||null)===clientKey)
    const {phase='unknown',detail=null,last:seen}=this.bus?.state(r.grantId)||{}
    const here=this.hostState(r)
    const online=!!instance?.active || (phase==='online' && detail!=='asleep')
    const status=r.revoked?'revoked':r.keyError?'permission':r.paused||this.failed?'paused':r.awaiting?'syncing':
      instance?.active && visible?'connected':instance && !visible?'busy':instance||dial?'connecting':
      phase==='online'?(detail==='available'?'online':detail):phase
    const access=peer.scope
    const alias=r.alias||peer.name
    return {id:r.id,alias:r.alias,name:alias,original:peer.name,type:r.type,platform:peer.platform,version:peer.version,
      fingerprint:C.fingerprint(peer.sign),pairedAt:r.pairedAt,lastConnected:r.lastConnected,
      lastOnline:last(r.lastOnline,seen),order:r.order,pinned:r.pinned,quality:r.quality,lastScreen:r.lastScreen,
      local:agent?null:self.scope,remote:access,server:peer.server,online,status,here,
      awaiting:!!r.awaiting,paused:r.paused,revoked:r.revoked,canConnect:!this.failed && !!access && status==='online',
      error:r.keyError?'vault':this.failures.get(r.id)||'',hosting:!!instance?.host,origin:visible?instance?.origin:null,
      session:visible && instance?.active?instance.id:null}
  }
  list(agent=false,clientKey=null){
    return [...this.rows.values()].map(r=>this.snapshot(r,agent,clientKey)).filter(Boolean)
  }
  async commit(pair,guard,awaitReceipt=false){
    const row=pair.record()
    row.awaiting=awaitReceipt
    check(!this.failed && guard(),'expired')
    check(!this.rows.has(row.id)||this.rows.get(row.id).revoked,'duplicate')
    await this.store.adopt(pair.identity)
    pair.alive()
    check(guard() && !this.closed,'expired')
    try{
      await this.store.install(row,pair.call,G.remote(row).scope?.agent?pair.agent:null)
      pair.alive()
      check(guard() && !this.closed,'expired')
      this.store.write({put:[row]})
    }catch(e){
      if(!this.closed)this.store.write({retire:row})
      throw e
    }
    pair.call=pair.agent=null
    const old=this.rows.get(row.id)
    this.dirty.delete(old)
    this.rows.set(row.id,row)
    this.failures.delete(row.id)
    if(!this.bus)this.boot()
    else {this.bus.add(row);this.bus.tick()}
    pair.closed=true
    this.changed(row.id)
    return row.id
  }
  receipt(id){
    const r=this.record(id)
    check(!r.revoked,'revoked')
    return {grant:r.grantId,proof:C.signature(this.store.keys(r).call,'stored',r.grantId)}
  }
  acknowledge(id,receipt){
    const r=this.record(id)
    check(!r.revoked && receipt.grant===r.grantId,'expired')
    C.verifyProof(G.remote(r).call,'stored',r.grantId,receipt.proof)
    if(r.awaiting){
      this.update(r,{awaiting:false})
      this.bus.announce(r.grantId)
    }
  }
  update(r,fields){
    check(this.rows.get(r.id)===r,'revoked')
    const next={...r,...fields}
    this.store.write({put:[next]})
    Object.assign(r,fields)
    this.dirty.delete(r)
    this.changed(r.id)
  }
  edit(id,patch){
    const r=this.record(id)
    check(patch && Object.getPrototypeOf(patch)===Object.prototype)
    for(const [name,value] of Object.entries(patch)){
      if(name==='alias')check(value===''||G.clean(value))
      else if(name==='type')check(G.names.includes(value))
      else if(name==='pinned')check(typeof value==='boolean')
      else if(name==='order')check(Number.isSafeInteger(value)&&value>=0)
      else check(false,'scope')
    }
    this.update(r,patch)
  }
  preference(id,slot,quality,profile){
    const s=this.session(id)
    check(s.active && !s.host && ['detail','motion'].includes(quality),'expired')
    const screen=G.remote(s.row).scope.screens.find(x=>x.slot===slot)
    check(screen,'display')
    if(profile){
      const value=Profile.parse(profile)
      s.row.views={...s.row.views,[screen.key]:value}
      this.dirty.add(s.row)
    }
    if(s.row.lastScreen!==screen.key || s.row.quality!==quality){
      s.row.lastScreen=screen.key;s.row.quality=quality
      this.dirty.add(s.row)
    }
  }
  barrier(r){
    return this.fences.get(r)||0
  }
  async pause(id,value,expected) {
    const r=this.record(id)
    check(!r.revoked && typeof value==='boolean','revoked')
    check(!r.keyError,'vault')
    if(value){
      this.fences.set(r,this.barrier(r)+1)
      r.paused=true
      this.stop(r,'paused')
      // Deny and persist immediately, even if the OS is displaying an
      // earlier resume prompt. No await may precede this revocation fence.
      this.update(r,{paused:true})
      this.bus.announce(r.grantId)
    }else check(r.paused && (expected===undefined || expected===this.barrier(r)),'paused')
    const epoch=this.barrier(r)
    const current=()=>!this.closed && !r.revoked && this.rows.get(id)===r
    const prev=this.writes.get(r)
    const job=(async()=>{
      if(prev)await prev.catch(()=>{})
      check(current(),'revoked')
      if(!value)check(this.barrier(r)===epoch,'paused')
      await this.store.suspended(r,value)
      if(!current())throw Error('revoked')
      if(!value){
        // A later pause queues its own durable OS write. Never undo it
        // here, or after a delayed native resume confirmation.
        check(this.barrier(r)===epoch,'paused')
        this.update(r,{paused:false})
        this.bus.announce(r.grantId)
      }
      this.failures.delete(id)
      this.bus?.check(r.grantId)
    })()
    this.writes.set(r,job)
    try{await job}
    catch(e){
      if(current() && e.message!=='paused'){
        r.paused=true
        this.failures.set(id,'vault')
        this.changed(id)
      }
      throw e
    }finally{
      if(this.writes.get(r)===job)this.writes.delete(r)
    }
  }
  revoke(id,remove=false){
    const r=this.record(id)
    if(!r.revoked){
      r.paused=true
      this.stop(r,'revoked')
      const notice=G.notice(this.store.identity,r)
      r.revoked=true;r.folder=null
      this.dirty.delete(r)
      try{this.store.write({put:[notice,...(remove?[]:[r])],remove:remove?[r]:[],retire:r})}
      catch(e){this.failed=true;this.changed(id);throw e}
      this.notices.set(notice.grantId,notice)
      this.bus.add(notice)
      this.bus.tick()
    }else if(remove)this.store.write({remove:[r]})
    if(remove){this.rows.delete(id);this.dirty.delete(r)}
    this.failures.delete(id)
    this.changed(id)
  }
  flush(){
    for(const r of this.rows.values()){
      const seen=this.bus?.state(r.grantId).last
      if(seen && r.lastOnline<seen){r.lastOnline=seen;this.dirty.add(r)}
    }
    if(!this.dirty.size)return
    const put=[...this.dirty].filter(r=>this.rows.get(r.id)===r)
    this.store.write({put})
    this.dirty.clear()
  }
  receive(row,m){
    const grant=row.grantId
    if(m.k==='revoke'){
      C.verifyProof(G.remote(row).sign,'revoke',grant,m.proof)
      if(!row.tomb){
        row.paused=true;row.revoked=true;row.folder=null
        this.stop(row,'revoked',false)
        this.store.write({put:[row],retire:row})
        this.changed(row.id)
      }
      this.bus.send(grant,{k:'revoked',proof:C.signature(this.store.identity.sign,'revoked',grant)})
      if(!row.tomb)this.bus.forget(grant)
      return
    }
    if(row.tomb){
      if(m.k==='revoked'){
        C.verifyProof(row.peer.sign,'revoked',grant,m.proof)
        this.store.write({remove:[row]})
        this.notices.delete(grant)
        this.bus.forget(grant)
      }
      return
    }
    if(row.revoked||row.keyError||this.rows.get(row.id)!==row||this.failed)return
    if(m.k==='saved-query'){
      this.bus.send(grant,{k:'saved',...this.receipt(row.id)})
      return
    }
    if(m.k==='saved'){
      if(row.awaiting)this.acknowledge(row.id,m)
      return
    }
    if(row.awaiting)return
    const identity=this.store.keys(row)
    let p=this.pending.get(row.id)
    const reply=(hash,why)=>this.bus.send(grant,{k:'refused',hash,why})
    if(m.k==='dial'){
      const hash=C.hash('dial',m.body)
      if(p?.host && p.hash===hash){
        if(p.packet)this.bus.send(grant,p.packet)
        return
      }
      if(p||this.pending.size||this.sessions.size)return reply(hash,'busy')
      if(this.seen.has(hash))return reply(hash,'replayed')
      try{
        const state=this.hostState(row)
        check(state==='available',state)
        check(this.seen.size<512,'busy')
        p=H.incoming(identity,row,m,this.now())
        this.seen.set(hash,this.now()+150000)
        this.sendPending(p)
      }catch(e){reply(hash,reason(e))}
      return
    }
    if(!p || p.row!==row)return
    if(m.k==='refused' && p.hash===m.hash){
      this.stop(row,errors.has(m.why)?m.why:'unavailable',false)
      return
    }
    try{
      if(!p.host && m.k==='challenge' && !p.session && m.body?.dial===p.hash){
        H.respond(identity,p,m,this.now())
        this.sendPending(p)
      }else if(p.host && m.k==='finish' && m.id===p.session && !p.verified){
        H.finish(p,m,this.now())
        const state=this.hostState(row)
        check(state==='available',state)
        this.launch(p)
      }else if(!p.host && m.k==='ready' && !p.verified && m.id===p.session){
        H.connected(p,m,this.now())
        this.launch(p,m.server)
      }
    }catch(e){this.stop(row,reason(e))}
  }
  sendPending(p){
    this.pending.set(p.row.id,p)
    this.bus.send(p.row.grantId,p.packet)
    p.retry=this.now()+1600
    this.changed(p.row.id)
  }
  connect(id,origin,clientKey=null) {
    const r=this.record(id)
    check(!this.failed && !this.closed,'storage')
    G.permission(r,origin,false)
    check(!r.awaiting,'consent')
    const existing=this.sessions.get(id)
    if(existing){
      check(!existing.host && existing.origin===origin && (existing.clientKey||null)===clientKey && existing.active,'busy')
      return {focus:existing.id}
    }
    check(!this.pending.size && this.sessions.size<4 && ![...this.sessions.values()].some(s=>s.host),'busy')
    const {phase,detail}=this.bus.state(r.grantId)
    check(this.bus.connected(r.grantId),phase==='online'?'offline':phase)
    check(detail==='available',detail)
    this.failures.delete(id)
    const p=H.outgoing(this.store.keys(r),r,origin,this.now())
    if(clientKey)p.clientKey=clientKey
    this.sendPending(p)
    return {connecting:true}
  }
  launch(p,server) {
    const {row,origin,host,session:id}=p
    const peer=G.remote(row)
    const scope=G.permission(row,origin,host)
    const secret=H.ticket(p,this.now())
    const session={id,row,origin,host,active:false,started:this.now()}
    if(!host && p.clientKey)session.clientKey=p.clientKey
    this.sessions.set(row.id,session)
    const lastScreen=scope.screens.find(x=>x.key===row.lastScreen)?.slot
    const views=host?[]:scope.screens.filter(x=>row.views?.[x.key]).map(x=>({slot:x.slot,profile:Profile.parse(row.views[x.key])}))
    this.start({id,origin,host,device:row.id,...(session.clientKey?{clientKey:session.clientKey}:{}),secret,server:server||peer.server,lan:peer.server==='lan',
      name:row.alias||peer.name,localName:G.local(row).name,platform:peer.platform,scope,
      expiresAt:this.now()+30000,lastScreen,quality:row.quality,views})
    this.changed(row.id)
    this.bus.announce()
  }
  ready(id,server){
    const s=this.session(id)
    const p=this.pending.get(s.row.id)
    check(s.host && p?.session===id && this.now()<p.until,'expired')
    const chosen=G.remote(s.row).server
    check(chosen==='lan'?server.startsWith('ws:'):server===chosen,'service')
    H.ready(p,server,this.now())
    this.sendPending(p)
  }
  session(id){
    const s=[...this.sessions.values()].find(item=>item.id===id)
    check(s && !this.failed && !this.closed,'expired')
    G.permission(s.row,s.origin,s.host)
    return s
  }
  active(id){
    const s=this.session(id)
    if(s.active)return
    const p=this.pending.get(s.row.id)
    check(p?.verified && p.session===id,'expired')
    H.clear(p);this.pending.delete(s.row.id)
    s.active=true
    this.failures.delete(s.row.id)
    this.update(s.row,{lastConnected:this.now(),lastOnline:this.now()})
  }
  stop(r,why,notify=true,initiated=false){
    const p=this.pending.get(r.id)
    if(p){
      this.pending.delete(r.id)
      if(notify)this.bus.send(r.grantId,{k:'refused',hash:p.hash,why:why||'closed'})
      H.clear(p)
    }
    const s=this.sessions.get(r.id)
    if(s){
      this.sessions.delete(r.id)
      if(!initiated)this.end(s,why)
    }
    if(!p&&!s)return
    if(why && !['closed','canceled','revoked','paused'].includes(why))
      this.failures.set(r.id,errors.has(why)?why:'unavailable')
    this.bus.announce()
    this.changed(r.id)
  }
  disconnected(id,why){
    const s=[...this.sessions.values()].find(item=>item.id===id)
    if(s)this.stop(s.row,why,true,true)
  }
  stopAll(why){
    for(const p of [...this.pending.values()])this.stop(p.row,why)
    for(const s of [...this.sessions.values()])this.stop(s.row,why)
  }
  tick(){
    const now=this.now()
    for(const [key,expires] of this.seen)if(expires<=now)this.seen.delete(key)
    for(const p of [...this.pending.values()]){
      if(now>=p.until && !p.used || p.used && now>=p.until+30000){
        this.stop(p.row,'timeout');continue
      }
      if(p.packet && !p.closed && p.retry<=now){
        p.retry=now+1900
        this.bus.send(p.row.grantId,p.packet)
      }
    }
    if(!this.receiptAt || now>=this.receiptAt) {
      this.receiptAt=now+2000
      for(const r of this.rows.values())if(r.awaiting && !r.keyError && !r.revoked && !r.paused && this.bus.connected(r.grantId))
        this.bus.send(r.grantId,{k:'saved-query'})
    }
    if(now>=this.flushAt){
      this.flushAt=now+300000
      try{this.flush()}catch{this.failed=true;this.stopAll('storage')}
    }
  }
  close(){
    if(this.closed)return
    this.closed=true
    clearInterval(this.timer)
    this.stopAll('closed')
    try{this.flush()}finally{this.bus?.shutdown();this.store.close()}
  }
}
module.exports={Directory,reason}
