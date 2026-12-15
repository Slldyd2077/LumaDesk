'use strict'

const C=require('../src/devices/crypto.cjs')

// Route opaque datagrams to an ephemeral socket. There is no enumeration,
// lookup API, offline queue or plaintext device state. A fresh signature
// prevents another client from registering an existing inbox.
function mailboxes(capacity) {
  const peers=new Map()
  const bySource=new Map()
  return function connect(socket,source) {
    const count=bySource.get(source)||0
    if(count>=Math.min(32,capacity))return socket.close(1008)
    bySource.set(source,count+1)
    socket.once('close',()=>{
      const next=bySource.get(source)-1
      if(next)bySource.set(source,next)
      else bySource.delete(source)
    })
    const challenge=C.nonce()
    let id,deadline=Date.now()+9000,windowAt=Date.now(),sent=0
    socket.send(JSON.stringify({challenge}))
    const check=setInterval(()=>{
      if(Date.now()>deadline)socket.terminate()
    },4000)
    check.unref?.()
    socket.once('close',()=>{
      clearInterval(check)
      if(peers.get(id)===socket)peers.delete(id)
    })
    socket.on('message',(buffer,binary)=>{
      try{
        const now=Date.now()
        if(now-windowAt>=10000){windowAt=now;sent=0}
        if(binary || ++sent>1024 || buffer.length>2100)throw Error()
        const msg=JSON.parse(buffer.toString())
        if(!id){
          C.exact(msg,['inbox','proof'])
          C.verifyProof(msg.inbox,'mailbox',challenge,msg.proof)
          if(!peers.has(msg.inbox) && peers.size>=capacity)throw Error()
          id=msg.inbox
          peers.get(id)?.terminate()
          peers.set(id,socket)
          socket.send('ready')
        }else if(msg==='ping'){
          socket.send('"pong"')
        }else{
          C.exact(msg,['to','envelope'])
          if(typeof msg.to!=='string'||msg.to.length>80||typeof msg.envelope!=='string'||
            !/^[\w-]{22}\.[\w-]{40,1800}$/.test(msg.envelope))throw Error()
          const other=peers.get(msg.to)
          if(other && other!==socket && other.readyState===1 && other.bufferedAmount<131072)
            other.send(JSON.stringify({envelope:msg.envelope}))
        }
        deadline=now+30000
      }catch{socket.close(1008)}
    })
  }
}
module.exports={mailboxes}
