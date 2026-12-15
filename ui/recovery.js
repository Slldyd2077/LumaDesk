'use strict'

// Recover only a briefly interrupted, authenticated DTLS/SCTP association.
// An ICE failure, replaced channel, explicit stop or expired grant ends the
// session. No signaling-server retry can resume one of those sessions.
const Recovery=(()=>{
  function create({role,binding,key,allow,freeze,ready,fail,send,connected,slot,generation,ttl=8500}){
    let active,closed=false
    const utf8=new TextEncoder()
    const opposite=role==='host'?'viewer':'host'
    const valid=r=>!!r && !closed && active===r && performance.now()<r.until
    const checked=value=>typeof value==='string' && /^[A-Za-z0-9_-]{43}$/.test(value)
    function payload(r,from){
      const [host,viewer]=role==='host'?[r.nonce,r.peer]:[r.peer,r.nonce]
      return utf8.encode(JSON.stringify(['lumadesk/resume/v1',binding,from,r.generation,r.slot,host,viewer]))
    }
    function stop(){
      closed=true;clearTimeout(active?.timer)
      active=null
    }
    function cancel(){
      if(closed)return
      stop();fail()
    }
    function start(){
      if(closed||active)return
      const r=active={nonce:Luma.random(32),slot:slot(),generation:generation(),until:performance.now()+ttl}
      r.timer=setTimeout(cancel,ttl)
      r.frozen=Promise.resolve(freeze()).then(()=>{
        if(!valid(r))return
        r.frozenOK=true
        // A disconnected ICE path can still have a writable ordered
        // channel. Queue only the stop challenge, never an input action.
        send({type:'recover',op:'hello',generation:r.generation,slot:r.slot,nonce:r.nonce})
        advance(r)
      }).catch(cancel)
    }
    function emit(r,op,fields){
      if(!valid(r)||!connected())throw Error('Interrupted')
      send({type:'recover',op,generation:r.generation,slot:r.slot,...fields})
    }
    async function advance(r){
      if(!valid(r)||!r.frozenOK||!connected()||r.running)return
      r.running=true
      try{
        if(!r.peer)return
        if(!r.sent){
          if(!await allow())return cancel()
          if(!valid(r))return
          const proof=await crypto.subtle.sign('HMAC',await key,payload(r,role))
          emit(r,'proof',{proof:Luma.encode(new Uint8Array(proof))})
          r.sent=true
        }
        if(!r.proof||!valid(r))return
        const good=await crypto.subtle.verify('HMAC',await key,Luma.decode(r.proof),payload(r,opposite))
        if(!valid(r))return
        if(!good || !connected() || !await allow())return cancel()
        if(!valid(r))return
        if(role==='viewer' && !r.ok)return
        await ready(r)
        if(!valid(r))return
        if(role==='host')emit(r,'ok',{nonce:r.peer})
        clearTimeout(r.timer)
        active=null
      }catch{cancel()}
      finally{
        r.running=false
        if(valid(r) && r.again){r.again=false;advance(r)}
      }
    }
    function notify(){
      if(active?.running)active.again=true
      else advance(active)
    }
    function receive(event){
      if(closed || event.generation!==generation() || event.slot!==slot())return
      if(event.op==='hello' && checked(event.nonce)){
        start()
        if(!active || active.peer && active.peer!==event.nonce)return cancel()
        active.peer=event.nonce
      }else if(event.op==='proof' && active?.peer && checked(event.proof)){
        if(active.proof)return cancel()
        active.proof=event.proof
      }else if(event.op==='ok' && role==='viewer' && active && event.nonce===active.nonce){
        active.ok=true
      }else return cancel()
      notify()
    }
    return {start,notify,receive,stop,get pending(){return !!active}}
  }
  async function key(secret){
    const raw=await crypto.subtle.importKey('raw',Luma.decode(secret),'HKDF',false,['deriveKey'])
    const utf8=new TextEncoder()
    return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:utf8.encode('LumaDesk'),
      info:utf8.encode('active-channel-resume/1')},raw,{name:'HMAC',hash:'SHA-256'},false,['sign','verify'])
  }
  return {create,key}
})()
if(typeof module!=='undefined')module.exports=Recovery
else window.Recovery=Recovery
