'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const F=require('../ui/feedback.js')
const Stats=require('../ui/stats.js')
const data={hasFirst:true,sourceLive:true,sourceTotal:100,encodedTotal:80,sentTotal:70,receivedTotal:60,
  decodedTotal:55,presentationTotal:53}
test('presentation freshness is scoped to progress, not wall time on an idle desktop',()=>{
  const state={}
  assert.equal(F.inspect(state,{...data,hasFirst:false},0).frameState,'first')
  assert.equal(F.inspect(state,{...data,presentationTotal:54},1000).frameState,'live')
  for(let i=2;i<=20;i++)assert.equal(F.inspect(state,{...data,presentationTotal:54,active:true},1000*i).frameState,'still')
  for(const [key,value,stage] of [['paused',true,'paused'],['sourceLive',false,'paused'],
    ['switching',true,'switching'],['interrupted',true,'offline']]){
    assert.deepEqual(F.inspect({}, {...data,[key]:value},0).frameState,stage)
  }
})
test('continued upstream work without progress below it asks for a frame and then blocks',()=>{
  for(const [field,reason] of [['sourceTotal','encoding'],['sentTotal','receiving'],['receivedTotal','decoding'],['decodedTotal','rendering']]){
    const s={}
    F.inspect(s,data,0)
    const next=i=>F.inspect(s,{...data,[field]:data[field]+i*15,active:true},1500*i)
    const check=next(1)
    assert.equal(check.frameState,'checking')
    assert.equal(check.refresh,true)
    const blocked=next(2)
    assert.equal(blocked.frameState,reason)
    assert.equal(blocked.blocked,true)
    assert.equal(next(3).freezeCurrentMs,1500)
    assert.equal(F.inspect(s,{...data,presentationTotal:61},6000).blocked,false)
  }
})
test('a receipt or a fresh frame cannot certify an application result',()=>{
  const record={}
  const op=F.event(record,88,50,47)
  F.sent(op,50.75)
  F.ack(record,{type:'received',receipt:81},54)
  assert.equal(F.read(record,56).inputState,'sent')
  F.ack(record,{type:'received',receipt:88},60)
  assert.equal(F.read(record,61).inputReceiveAckMs,10)
  F.observe(record,{presentationTime:48,expectedDisplayTime:55})
  assert.equal(op.observed,false)
  F.ack(record,{type:'posted',receipt:88,nativeMs:1.25,hostMs:3},63)
  F.observe(record,{presentationTime:64,expectedDisplayTime:66})
  const result=Stats.clean({...F.read(record,70),raw:'confidential',inputText:'secret',effect:'verified'})
  assert.equal(result.inputState,'posted')
  assert.equal(result.frameAfterInput,true)
  assert.equal(result.nativeMs,1.25)
  assert.equal(result.inputToNextMs,16)
  assert.equal(result.localInputMs,3)
  assert.equal(result.dataSendMs,.75)
  assert.ok(!JSON.stringify(result).match(/confidential|secret|verified/))
  assert.deepEqual(Stats.clean({frameState:'a file',inputState:'password',nativeMs:-4}),{})
})
test('missing input receipts stay unconfirmed and frame gap percentiles preserve outliers',()=>{
  const record={}
  F.sent(F.event(record,4,10),11)
  assert.equal(F.read(record,5010).inputState,'unconfirmed')
  F.ack(record,{type:'posted',receipt:4},5011)
  assert.equal(F.read(record,5012).inputState,'unconfirmed')
  assert.deepEqual(F.quantiles([9,1,20,7,155]),{p50:9,p95:155,p99:155})
})
