'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {measure}=require('./clock-bounds.cjs')
test('one-way measurement reports clock skew instead of turning negative samples into zero',()=>{
  const raw=[-.8,1.2],read=times=>times
  const x=measure(raw,[-1.5,-.9],[-1.3,-.9],read)
  assert.equal(x.bounds.negativeRaw,1)
  assert.equal(x.bounds.uncertaintyMs,.3)
  assert.ok(Math.abs(x.estimate[0]-.4)<.001)
  assert.equal(measure(raw,[-1,1],[-1,1],read).estimate,null)
  assert.equal(measure(raw,[-2,-1],[1,2],read).error,'unstable-clock')
  assert.throws(()=>measure(raw,[-.5,.5],[-.1,.3],read),/outside measured/)
  assert.throws(()=>measure([],null,null,read))
})
