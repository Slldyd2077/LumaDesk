'use strict'

const C=require('./crypto.cjs')
const {remote}=require('./grant.cjs')
const transport=require('./transport.cjs')
const period=7000,lease=22000
const allowed=['available','busy','paused','locked','asleep','permission','display','version','folder']
const routeOf=(key,epoch)=>C.mac(key,'route',epoch).slice(0,22)
function keys(identity,row){
  const peer=remote(row)
  const secret=C.agree(identity.box,peer.box,row.grantId,'presence')
  const direction=pub=>C.expand(secret,C.hash('sender',pub),'datagram')
  try {
    const tx=direction(row.local),rx=direction(peer.sign)
    return {rx,tx}
  }finally{secret.fill(0)}
}
class Presence {
  constructor({identity,network,status,onState,onRecord,now=Date.now,open=transport.open}){
    Object.assign(this,{identity,network,status,onState,onRecord,now,open})
    this.channels=new Map()
    this.routes=new Map()
    this.links=new Map()
    this.boot=C.nonce().slice(0,16)
    this.stats={sent:0,received:0,bytesOut:0,bytesIn:0,retries:0}
  }
  start(rows){
    for(const row of rows)this.add(row)
    this.refresh()
    this.timer=setInterval(()=>this.tick(),1000)
    this.timer.unref?.()
  }
  add(row) {
    if(row.revoked && !row.tomb)return
    const peer=remote(row)
    const old=this.links.get(row.grantId)
    if(old){
      old.row=row
      old.next=0
      return
    }
    const link={row,peer,keys:keys(this.identity,row),sent:0,seen:new Map(),probes:new Map(),next:0,
      phase:'unknown',start:null,last:null,remote:null,lastHint:0,probeAt:0,checks:new Map()}
    this.links.set(row.grantId,link)
    this.rotate(link)
    if(!this.channels.has(peer.server)){
      this.channels.set(peer.server,{server:peer.server,key:C.transportKey(this.identity,peer.server),
        attempt:0,connected:false,next:0})
    }
  }
  rotate(link){
    const epoch=Math.floor(this.now()/300000)
    if(link.epoch===epoch)return
    for(const route of link.tags||[])this.routes.delete(route)
    link.epoch=epoch
    link.tags=[this.boot,epoch-1,epoch,epoch+1].map(n=>routeOf(link.keys.rx,n))
    for(const tag of link.tags)this.routes.set(tag,link)
  }
  forget(grant){
    const l=this.links.get(grant)
    if(!l)return
    for(const finish of l.checks.values())finish('revoked')
    for(const tag of l.tags)this.routes.delete(tag)
    l.keys.rx.fill(0);l.keys.tx.fill(0)
    this.links.delete(grant)
    const name=l.peer.server
    if(!Array.from(this.links.values()).some(other=>other.peer.server===name)) {
      const channel=this.channels.get(name)
      this.channels.delete(name)
      channel.socket?.close()
    }
  }
  phase(link,value,detail=null){
    if(link.row.tomb)return
    if(link.phase===value && link.remote===detail)return
    link.phase=value;link.remote=detail
    if(['network','service','offline'].includes(value))for(const finish of link.checks.values())finish(value)
    this.onState(link.row,value,detail,link.last)
  }
  each(channel,cb){
    for(const link of this.links.values())if(link.peer.server===channel.server)cb(link)
  }
  refresh(){
    let net
    try{net=this.network()}catch{net={}}
    const {address,online}=net
    for(const ch of this.channels.values()){
      const ok=online && (ch.server!=='lan'||address)
      const key=ok?(address||'internet'):null
      if (ch.network!==key) {
        ch.network=key
        ch.token=null
        ch.socket?.close()
        ch.socket=null;ch.connected=false;ch.attempt=0;ch.next=0
        this.each(ch,l=>{
          l.start=null;l.probes.clear()
          this.phase(l,key?(l.last?'reconnecting':'unknown'):'network')
        })
      }
      if(ok && !ch.socket && this.now()>=ch.next)this.dial(ch,address)
    }
  }
  dial(ch,address){
    const attempt=ch.token={}
    const valid=()=>!this.stopped && ch.token===attempt && this.channels.get(ch.server)===ch
    const down=()=>{
      if(!valid())return
      ch.token=null;ch.socket=null;ch.connected=false
      ch.next=this.now()+Math.min(30000,750*2**Math.min(6,ch.attempt++))*(.8+.4*Math.random())
      this.stats.retries++
      this.each(ch,l=>{l.probes.clear();l.start=null;this.phase(l,'service')})
    }
    const up=()=>{
      if(!valid())return
      ch.connected=true;ch.attempt=0
      this.each(ch,l=>{
        l.start=this.now()
        this.phase(l,l.last?'reconnecting':'unknown')
        this.probe(l)
      })
    }
    try {
      ch.socket=this.open({server:ch.server,sign:ch.key,address,
        onReady:()=>queueMicrotask(up),onClose:()=>queueMicrotask(down),
        onMessage:wire=>{if(valid() && ch.connected)this.receive(ch,wire)}})
    } catch {down()}
  }
  state(grant){
    const l=this.links.get(grant)
    return l?{phase:l.phase,detail:l.remote,last:l.last}:{phase:'unknown'}
  }
  connected(grant){
    const l=this.links.get(grant)
    return !!(l && this.channels.get(l.peer.server)?.connected && l.phase==='online' && this.now()-l.last<lease)
  }
  send(grant,body){
    const link=this.links.get(grant)
    if(!link||this.stopped)return false
    const ch=this.channels.get(link.peer.server)
    if(!ch?.connected)return false
    const frame={b:this.boot,n:++link.sent,t:this.now(),m:body}
    const boot=!link.row.tomb && link.phase==='online' && (link.respondedTo||link.peerBoot)
    const tag=routeOf(link.keys.tx,boot||Math.floor(this.now()/300000))
    const payload=tag+'.'+C.seal(link.keys.tx,tag,frame).toString('base64url')
    if(!ch.socket.send(link.peer.inbox,payload))return false
    this.stats.sent++
    this.stats.bytesOut+=payload.length
    return true
  }
  probe(link){
    if(link.row.tomb){
      this.send(link.row.grantId,{k:'revoke',proof:link.row.proof})
      link.next=this.now()+60000
      return
    }
    const nonce=C.nonce().slice(0,22)
    const now=this.now()
    if(link.start===null)link.start=now
    link.probes.set(nonce,now)
    while(link.probes.size>4)link.probes.delete(link.probes.keys().next().value)
    link.probeAt=now
    this.send(link.row.grantId,{k:'probe',nonce})
    // New sockets can open a few hundred milliseconds apart. Retry the
    // initial probe quickly before falling back to the idle cadence.
    const starting=link.phase!=='online' && now-link.start<4000
    const idle=link.last && now-link.last<120000 ? 2100 : 25000
    link.next=now+(starting ? 1000 : link.phase==='offline'?idle:period)
    return nonce
  }
  checkNow(grant){
    const link=this.links.get(grant)
    C.check(link && !link.row.tomb,'revoked')
    const ch=this.channels.get(link.peer.server)
    if(!ch.connected){this.check(grant);return {status:ch.network?'service':'network'}}
    C.check(!link.checks.size,'busy')
    return new Promise(resolve=>{
      const sent=this.now()
      const finish=status=>{
        clearTimeout(timer);link.checks.delete(sent)
        resolve({status,elapsed:this.now()-sent})
      }
      const timer=setTimeout(()=>finish('unknown'),5200)
      link.checks.set(sent,finish)
      this.probe(link)
    })
  }
  check(grant){
    const link=this.links.get(grant)
    if(!link)return
    const ch=this.channels.get(link.peer.server)
    if(!ch.socket){ch.next=0;this.refresh()}
    if(ch.connected && this.now()-link.probeAt>=500)this.probe(link)
  }
  receive(ch,wire){
    if(typeof wire!=='string' || wire.length>1850 || wire[22]!=='.')return
    const link=this.routes.get(wire.slice(0,22))
    if(!link || link.peer.server!==ch.server)return
    const now=this.now()
    if(!ch.window || now-ch.window>=1000){ch.window=now;ch.budget=0}
    if(++ch.budget>2048)return
    try {
      const {b,n,t,m}=C.open(link.keys.rx,wire.slice(0,22),Buffer.from(wire.slice(23),'base64url'))
      if(typeof b!=='string'||!/^[\w-]{16}$/.test(b)||!Number.isSafeInteger(n)||n<1||
        !Number.isSafeInteger(t)||Math.abs(t-now)>120000||typeof m?.k!=='string')return
      if(n<=(link.seen.get(b)||0))return
      if(!link.window || now-link.window>=1000){link.window=now;link.requests=0}
      if(++link.requests>40)return
      link.seen.set(b,n)
      if(link.seen.size>8)link.seen.delete(link.seen.keys().next().value)
      this.stats.received++
      this.stats.bytesIn+=wire.length
      const grant=link.row.grantId
      if(link.row.tomb && m.k!=='revoked' && m.k!=='revoke'){
        // Offline revocation is delivered on the next authenticated probe,
        // without sending online state or issuing session challenges.
        if(now-link.lastHint>=500){link.lastHint=now;this.probe(link)}
        return
      }
      if(m.k==='probe'){
        if(typeof m.nonce!=='string'||!/^[\w-]{22}$/.test(m.nonce))return
        // A peer can restart without sending a goodbye. Reply on the new
        // authenticated boot route before adopting its online lease.
        const fresh=link.respondedTo!==b
        link.respondedTo=b
        const state=this.status(link.row)
        this.send(grant,{k:'pong',echo:m.nonce,state})
        if(fresh || ((link.phase!=='online'||link.remote==='asleep'||link.remote==='locked') && now-link.probeAt>500))this.probe(link)
      } else if(m.k==='pong'){
        const sent=link.probes.get(m.echo)
        if(sent===undefined || now-sent>12000 || !allowed.includes(m.state))return
        link.probes.clear()
        link.peerBoot=link.respondedTo=b;link.last=now;link.next=now+period
        this.phase(link,'online',m.state)
        for(const [started,finish] of link.checks)if(sent>=started)finish(m.state==='available'?'online':m.state)
      } else if(m.k==='bye' || m.k==='state'){
        if(link.peerBoot!==b || link.phase!=='online')return
        if(m.k==='bye'){
          link.probes.clear()
          this.phase(link,'offline')
        } else if(allowed.includes(m.state)) {
          this.phase(link,'online',m.state)
        for(const [started,finish] of link.checks)if(sent>=started)finish(m.state==='available'?'online':m.state)
        }
      } else {
        this.onRecord(link.row,m)
      }
    }catch{ /* Ignore traffic outside the authenticated protocol. */ }
  }
  announce(grant){
    for(const l of this.links.values()){
      if(l.row.tomb || (grant && grant!==l.row.grantId))continue
      this.send(l.row.grantId,{k:'state',state:this.status(l.row)})
    }
  }
  tick(){
    if(this.stopped)return
    this.refresh()
    const now=this.now()
    for(const l of this.links.values()){
      this.rotate(l)
      const ch=this.channels.get(l.peer.server)
      if(!ch?.connected)continue
      if(!l.row.tomb && l.start!==null && l.phase!=='offline' && now-Math.max(l.start,l.last||0)>=lease){
        this.phase(l,'offline')
        // A probe immediately before expiry may have left the normal
        // seven-second cadence armed. Take a fresh reading after the outage.
        l.next=Math.min(l.next,now+1000)
      }
      if(now>=l.next)this.probe(l)
    }
  }
  counters(){
    return {...this.stats,connections:[...this.channels.values()].filter(c=>c.connected).length}
  }
  shutdown(){
    if(this.stopped)return
    for(const l of this.links.values())if(!l.row.tomb)this.send(l.row.grantId,{k:'bye'})
    this.stopped=true;clearInterval(this.timer)
    for(const c of this.channels.values())c.socket?.close()
    for(const l of this.links.values()){
      for(const finish of l.checks.values())finish('closed')
      l.keys.rx.fill(0);l.keys.tx.fill(0)
    }
    this.routes.clear();this.channels.clear();this.links.clear()
  }
}
module.exports={Presence,period,lease,keys}
