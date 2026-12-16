'use strict'
const assert=require('node:assert/strict')
const {setTimeout:delay}=require('node:timers/promises')

// A live video element may precede the first confirmed telemetry window.
// Query read-only status. Never replay a file, input or display command.
async function ready(status,session){
  const start=performance.now()
  const initial=await status()
  let state=initial
  for(;;){
    assert.equal(state.sessionId,session.sessionId)
    assert.equal(state.deviceId,session.deviceId)
    assert.equal(state.generation,initial.generation)
    assert.equal(state.display,initial.display)
    assert.equal(state.owner,'tools')
    if(state.canSend && state.confirmed && state.frame>0)return state
    assert.ok(performance.now()-start<10000,'Waiting for active agent target: '+state.state)
    await delay(125)
    state=await status()
  }
}
module.exports={ready}
