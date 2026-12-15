'use strict'

const {Authority}=require('./authority.cjs')
const {MemoryVault}=require('./vault.cjs')
const {check,nonce}=require('./proofs.cjs')

const virtualDevices=[
  {name:'Orchid',platform:'darwin',screens:[
    {id:'orchid-one',name:'Retina',width:2560,height:1600,scale:200},
    {id:'orchid-two',name:'Studio',width:2560,height:1440,scale:100}]},
  {name:'Atlas',platform:'win32',screens:[
    {id:'atlas-one',name:'Laptop',width:2560,height:1600,scale:150},
    {id:'atlas-two',name:'Monitor',width:2560,height:1440,scale:100}]}
]

// A user can play both owners in this isolated lab. The simulated wire never
// connects a socket. Only display-safe fields can cross the review preload.
class Simulator {
  #devices
  #vaults=[new MemoryVault(),new MemoryVault()]
  #online=[true,true]
  #locked=[false,false]
  #pending
  #proofs={}
  #active
  #now
  #documents=[['',''],['','']]
  constructor(now=Date.now) {
    this.#now=now
    this.#devices=[this.#boot(0),this.#boot(1)]
  }
  #boot(i){
    const device=new Authority({...virtualDevices[i],vault:this.#vaults[i],now:this.#now})
    device.setAvailable({online:this.#online[i],locked:this.#locked[i]})
    return device
  }
  #peer(i){ return 1-i }
  #resetPair(){
    for (const d of this.#devices) d.cancelPair()
    this.#pending=undefined
    this.#proofs={}
  }
  #end(){
    for (const d of this.#devices) d.disconnect()
    this.#active=undefined
  }
  #available(){return this.#online.every(Boolean) && !this.#locked.some(Boolean)}
  #sync(){
    if (!this.#available()) return
    for (const [i,d] of this.#devices.entries()) {
      for (const notice of d.notices()) this.#devices[1-i].receiveRevocation(notice)
    }
  }
  #expire(){
    if(this.#active && this.#devices.some(d=>!d.active())) this.#end()
    if(this.#pending && this.#pending.offer.expires<=this.#now()) this.#resetPair()
  }
  state(){
    this.#expire()
    return {inSession:!!this.#active, pairing:!!this.#pending,devices:this.#devices.map((d,i)=>{
      const {name,platform,screens}=virtualDevices[i]
      const exposed=d.list().map(row=>{
        let status='online'
        if (this.#active?.id===row.id) status='connected'
        else if (row.paused) status='paused'
        else if (!this.#online.every(Boolean)) status='offline'
        else if (this.#locked.some(Boolean)) status='locked'
        else {
          const other=this.#devices[1-i].list().find(r=>r.id===row.id)
          if(!other) status='unavailable'
          else if (other.paused) status='peerPaused'
          else if (!row.displayMatches || !other.displayMatches) status='display'
        }
        return {...row,status}
      })
      const session=this.#active && {
        id:this.#active.id,origin:this.#active.origin,screen:this.#active.screen,
        value:this.#documents[this.#active.host][this.#active.selected],epoch:this.#active.epoch
      }
      return {name,platform,screens:screens.map(s=>s.name),online:this.#online[i],locked:this.#locked[i],
        grants:exposed,pending:d.pending(),invited:this.#pending?.host===1-i && !d.pending(),session}
    })}
  }
  #connect(i,id,origin){
    check(!this.#active && !this.#pending,'busy')
    const viewer=this.#devices[i], host=this.#devices[1-i]
    this.#sync()
    try {
      const request=viewer.connect(id,origin)
      const challenge=host.challenge(request)
      const response=viewer.respond(challenge)
      const ack=host.finish(response)
      viewer.connected(ack)
      const key=viewer.active().session
      check(host.active()?.session===key,'identity')
      const row=host.list().find(r=>r.id===id)
      this.#active={id,viewer:i,host:1-i,origin,epoch:nonce(),screen:0,
        selected:virtualDevices[1-i].screens.findIndex(s=>s.name===row.screens[0].name)}
    } catch(error) {
      this.#end()
      throw error
    }
  }
  // `agent` is a separate restricted command entry point. Neither the
  // actor nor the origin is taken from a user-provided request body.
  agent(i,data){ return this.#act(i,'agent',data) }
  owner(i,data){ return this.#act(i,'owner',data) }
  async #act(i,actor,data){
    check(i===0 || i===1)
    this.#expire()
    const here=this.#devices[i],there=this.#devices[this.#peer(i)]
    const {op,id}=data
    if(actor==='agent') check(['connect','sample','select','disconnect'].includes(op),'owner')
    const origin=actor==='agent'?'agent':'ui'
    const active=this.#active
    if (op==='online' || op==='locked' || op==='restart') {
      this.#end()
      this.#resetPair()
      if (op==='online') this.#online[i]=!this.#online[i]
      if (op==='locked') this.#locked[i]=!this.#locked[i]
      if (op==='restart') this.#devices[i]=this.#boot(i)
      else here.setAvailable({online:this.#online[i],locked:this.#locked[i]})
      this.#sync()
      return this.state()
    }
    check(!this.#locked[i],'locked')
    if (op==='connect') this.#connect(i,id,origin)
    else if(op==='invite'){
      check(!active && !this.#pending,'busy')
      check(typeof data.control==='boolean' && typeof data.agent==='boolean','scope')
      check(Array.isArray(data.screens) && data.screens.every(n=>n===0||n===1),'scope')
      const ids=data.screens.map(n=>virtualDevices[i].screens[n].id)
      const offer=here.invite(actor,{ids,access:data.control?'control':'view',agent:data.agent===true})
      this.#pending={host:i,offer}
    } else if(op==='request'){
      check(this.#pending?.host===1-i,'expired')
      const request=here.requestPair(actor,this.#pending.offer)
      there.reviewRequest(request)
    } else if(op==='approve'){
      check(this.#pending && data.compared===true && data.code,'consent')
      const role=here.pending()?.role
      check(role && !this.#proofs[role],'expired')
      try {
        this.#proofs[role]=here.approve(actor,data.code)
        if (this.#proofs.host && this.#proofs.viewer) {
          const first=here.accept(this.#proofs)
          try {
            check(there.accept(this.#proofs)===first,'identity')
          } catch (error) { this.#vaults[i].remove(first); throw error }
          this.#resetPair()
        }
      } catch(error) { this.#resetPair(); throw error }
    } else if(op==='cancel') this.#resetPair()
    else if(op==='pause' || op==='resume' || op==='revoke'){
      if (op==='revoke') here.revoke(actor,id)
      else here.pause(actor,id,op==='pause')
      if (active?.id===id) this.#end()
      this.#sync()
    } else if(op==='stop') {
      check(active?.host===i && id===active.id && data.epoch===active.epoch,'expired')
      here.pause(actor,id)
      this.#end()
    } else {
      check(active && data.epoch===active.epoch && active.id===id,'expired')
      if (actor==='agent') check(active.origin==='agent' && active.viewer===i,'agent')
      if(op==='disconnect') {
        check(i===active.viewer,'direction')
        this.#end()
      } else {
        check(active.viewer===i && origin===active.origin,'direction')
        check(data.screen===active.screen,'display')
        if(op==='select'){
          const row=there.list().find(r=>r.id===id)
          const selected=Number.isInteger(data.target) && row.screens[data.target]
          check(selected,'display')
          active.epoch=nonce()
          active.screen=data.target
          active.selected=virtualDevices[1-i].screens.findIndex(s=>s.name===selected.name)
        } else if(op==='sample'){
          const screen=active.screen
          const payload=await here.send({op:'sample',screen,value:data.value})
          const result=await there.receive(payload)
          check(this.#active===active && active.epoch===data.epoch && active.screen===result.screen,'expired')
          this.#documents[1-i][active.selected]=result.value
        } else throw Error('scope')
      }
    }
    return this.state()
  }
  destroy(){
    this.#end()
    this.#resetPair()
    for (const vault of this.#vaults) vault.destroy()
  }
}

module.exports={Simulator,virtualDevices}
