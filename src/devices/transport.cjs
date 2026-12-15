'use strict'

const dgram=require('node:dgram')
const {randomUUID}=require('node:crypto')
const WebSocket=require('ws')
const C=require('./crypto.cjs')
const publicService='wss://0.peerjs.com'
const group='239.255.76.68'
const port=48716
const valid=frame=>typeof frame==='string' && /^[\w-]{22}\.[\w-]{40,1800}$/.test(frame)
const formatId=inbox=>'ld2-'+Buffer.from(C.hash('inbox',inbox),'base64url').toString('hex')

// Each service has a single connection, regardless of the number of pairs.
// LAN datagrams are pair-specific and include no readable device metadata.
function lan({address,onMessage,onReady,onClose,localPort=port}) {
  const socket=dgram.createSocket({type:'udp4',reuseAddr:true})
  let closed=false,pending=0
  const drain=()=>{try{socket.close()}catch{}}
  const shutdown=()=>{
    if(closed)return
    closed=true
    // dgram.send queues work even for literal IPv4 addresses. Let already
    // accepted final state notices reach the socket before closing it.
    if(!pending)drain()
    else setTimeout(drain,200).unref()
    onClose()
  }
  socket.on('error',shutdown)
  socket.on('message',data=>{
    if (closed || data.length>1420) return
    const frame=data.toString()
    if(valid(frame))onMessage(frame)
  })
  socket.bind(localPort,'0.0.0.0',()=>{
    if(closed)return
    try{
      socket.setMulticastInterface(address)
      socket.setMulticastTTL(1)
      socket.setMulticastLoopback(true)
      socket.addMembership(group,address)
      onReady()
    }catch{shutdown()}
  })
  return {
    close:shutdown,
    send(_inbox,frame){
      if(closed || !valid(frame) || frame.length>1420)return false
      try {
        pending++
        socket.send(frame,localPort,group,e=>{
          pending--
          if(closed && !pending)drain()
          else if(e)shutdown()
        })
        return true
      }catch{pending--;shutdown();return false}
    }
  }
}
function online({server,sign,onMessage,onReady,onClose,ws=WebSocket}) {
  const shared=server===publicService
  const inbox=C.pub(sign)
  const id=formatId(inbox)
  const url=shared?server+'/peerjs?'+new URLSearchParams({key:'peerjs',id,token:randomUUID(),version:'1.5.5'}):server+'/v2/presence'
  const socket=new ws(url,{handshakeTimeout:7000,maxPayload:8192,perMessageDeflate:false,followRedirects:false})
  let closed=false,ready=false,reason='service',last=Date.now()
  const send=obj=>{
    if(socket.readyState!==1 || socket.bufferedAmount>131072)return false
    try{socket.send(JSON.stringify(obj));return true}catch{return false}
  }
  const shutdown=()=>{
    if(closed)return
    closed=true
    clearInterval(tick)
    try{socket.close()}catch{}
    const cleanup=setTimeout(()=>socket.terminate(),1500)
    cleanup.unref?.()
    onClose(reason)
  }
  const tick=setInterval(()=>{
    if (Date.now()-last>(ready?15000:9000))return shutdown()
    if (!ready || socket.readyState!==1)return
    if(shared) {
      send({type:'HEARTBEAT'})
      try{socket.ping()}catch{shutdown()}
    } else send('ping')
  },5000)
  tick.unref?.()
  socket.on('error',shutdown)
  socket.on('close',shutdown)
  socket.on('pong',()=>{last=Date.now()})
  socket.on('message',(data,binary)=>{
    if (closed||binary||data.length>8192)return
    last=Date.now()
    try {
      if(!shared && data.toString()==='ready' && !ready) {ready=true;return onReady()}
      const msg=JSON.parse(data.toString())
      if(!shared){
        if(!ready && C.token(msg?.challenge)) {
          send({inbox,proof:C.signature(sign,'mailbox',msg.challenge)})
        }else if(ready && valid(msg?.envelope))onMessage(msg.envelope)
        return
      }
      if(msg?.type==='OPEN' && !ready) {ready=true;return onReady()}
      if(['ID-TAKEN','INVALID-KEY','ERROR'].includes(msg?.type))return shutdown()
      // EXPIRE/LEAVE are untrusted provider hints. Only an authenticated
      // response or lease expiry changes the state of a particular device.
      const body=msg?.payload
      if(!ready || msg?.type!=='CANDIDATE'||body?.type!=='data'||body.connectionId!=='lumadesk_presence_2')return
      const packet=body.candidate?.candidate
      if(valid(packet))onMessage(packet)
    } catch { /* No caller-controlled error text enters diagnostics. */ }
  })
  return {
    close:shutdown,
    send(target,frame) {
      if(!ready||closed||!valid(frame))return false
      if(!shared)return send({to:target,envelope:frame})
      return send({type:'CANDIDATE',dst:formatId(target),payload:{type:'data',connectionId:'lumadesk_presence_2',
        candidate:{candidate:frame,sdpMid:'0',sdpMLineIndex:0}}})
    }
  }
}
function open(opts){return opts.server==='lan'?lan(opts):online(opts)}
module.exports={open,lan,online,publicService}
