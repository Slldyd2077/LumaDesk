'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { returnRequests } = require('../ui/reconnect.js')
const L = require('../ui/protocol.js')
test('one fresh request per approval with a five-minute deadline and no reusable password', async () => {
  let now = 0
  const memory = returnRequests({now:()=>now})
  const item = {secret:L.random(32),server:'ws://127.0.0.1:8080',label:'Office'}
  const first = memory.add(item)
  assert.deepEqual(memory.list(),[{key:first,label:'Office',expiresAt:300000}])
  assert.equal(memory.take(first).secret,item.secret)
  assert.equal(memory.take(first),undefined)
  const second = memory.add(item)
  now = 300000
  assert.equal(memory.take(second),undefined)
  assert.deepEqual(memory.list(),[])
  assert.throws(()=>memory.add({...item,secret:'123456'}))
})
test('forget, lock and restart remove recent entries without restoring access', () => {
  const memory=returnRequests()
  const add=()=>memory.add({secret:L.random(32),server:'wss://0.peerjs.com',label:'Synthetic'})
  const first=add()
  memory.forget(first)
  assert.equal(memory.take(first),undefined)
  for(let n=0;n<6;n++)add()
  assert.equal(memory.list().length,4)
  memory.clear()
  assert.deepEqual(memory.list(),[])
  assert.deepEqual(returnRequests().list(),[])
})
