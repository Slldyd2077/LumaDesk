'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const {inventory, describe, authorize, unchanged, matchSource, routeInputs} = require('../src/displays.cjs')
const surfaces = require('../ui/surfaces.js')
const makeScreen = () => {
  const list = [8,15,23].map((id,i) => ({id,scaleFactor:2,rotation:0,bounds:{x:i*100,y:0,width:100,height:80},workArea:{}}))
  return { list, getAllDisplays:()=>list, getPrimaryDisplay:()=>list[1] }
}

test('only selected display slots survive approval and only those sources can be captured', () => {
  const screen = makeScreen()
  const snapshot = inventory(screen)
  assert.deepEqual(describe(snapshot[1]),{slot:2,primary:true,width:200,height:160,scale:200,label:'',device:null})
  for (const selection of [null, [], [1,1], [4], ['1'], [1,2,3,4,5]]) {
    assert.throws(() => authorize(snapshot,selection,screen))
  }
  const chosen = authorize(snapshot,[3,1],screen)
  assert.deepEqual(chosen.map(i => i.display.id),[8,23])
  const one = chosen[0].display
  assert.equal(matchSource(one,[{display_id:'15'}],screen),null)
  assert.equal(matchSource(one,[{display_id:''}],screen),null)
  assert.equal(matchSource(one,[{display_id:'8'},{display_id:'8'}],screen),null)
  const correct = {display_id:'8'}
  assert.equal(matchSource(one,[{display_id:'15'},correct],screen),correct)
  screen.list[1].bounds.x += 42
  assert.ok(unchanged(chosen,screen))
  screen.list[0].bounds.x += 2
  assert.ok(!unchanged(chosen,screen))
  assert.throws(() => authorize(snapshot,[1],screen))
  assert.equal(matchSource(one,[correct],screen),null)
})

test('no input while the old helper is closing, no old generation after reselecting the same screen', async () => {
  let finish
  const delivered = []
  const grants = inventory(makeScreen()).slice(0,2)
  const route = routeInputs({ grants,control:true,open:display => ({
    send(event) { delivered.push([display.id,event.type]); return true },
    close() { return new Promise(resolve => { finish = resolve }) }
  }) })
  const key = {type:'key', slot:1, generation:1}
  assert.ok(!route.send(key))
  await route.select(1,1)
  assert.ok(route.send(key))
  assert.ok(!route.send({...key,slot:2}))
  const parked = route.select(null,2)
  assert.ok(!route.send(key))
  await assert.rejects(route.select(1,3))
  finish()
  await parked
  await assert.rejects(route.select(3,3))
  await route.select(1,3)
  assert.ok(!route.send(key))
  assert.ok(route.send({...key,generation:3}))
  const closing = route.close()
  assert.ok(!route.send({...key,generation:3}))
  finish()
  await closing
  assert.deepEqual(delivered,[[8,'key'],[8,'key']])
  await assert.rejects(route.select(1,4))
})

test('view only never launches a helper, including on display changes', async () => {
  const route = routeInputs({ grants:inventory(makeScreen()),control:false,open:()=>assert.fail() })
  await route.select(1,1)
  await route.select(null,2)
  await route.select(2,3)
  assert.ok(!route.send({type:'text',slot:2,generation:3}))
  await route.close()
})

test('negotiated sources require distinct MIDs, valid dimensions and a matching generation', () => {
  const screen = { slot:1, mid:'0',width:1920,height:1080,primary:true }
  assert.deepEqual(surfaces.parse([screen]),[screen])
  for (const invalid of [[], [screen,screen], [screen,{...screen,slot:2}], [{...screen,mid:'?'}], [{...screen,width:0}]]) {
    assert.throws(()=>surfaces.parse(invalid))
  }
  const s = {selected:screen,generation:7,multi:true}
  assert.equal(surfaces.describesSelection(s,{slot:1,generation:7}),true)
  assert.equal(surfaces.describesSelection(s,{slot:2,generation:7}),false)
  assert.equal(surfaces.describesSelection(s,{slot:1,generation:6}),false)
  assert.equal(surfaces.describesSelection({...s,routing:true},{slot:1,generation:7}),false)
})

test('a late acknowledgement cannot unlock a later target', async () => {
  const s = {multi:true,generation:0,online:true,ordered:{send(){}}}
  const request = surfaces.request(s,{slot:2})
  surfaces.ack(s,{slot:2,generation:0})
  surfaces.ack(s,{slot:1,generation:1})
  assert.ok(s.transition)
  surfaces.ack(s,{slot:2,generation:1})
  await request
  assert.equal(s.transition,null)
})

test('display device names and physical pixels survive a reversed enumeration at 150% scaling', () => {
  const {monitorRecords} = require('../src/displays.cjs')
  const raw = monitorRecords('1,0,0,2560,1600\r\n2,2560,0,2560,1440\r\n')
  const panel = {id:93,label:'NE160QDM-NYL',scaleFactor:1.5,bounds:{x:0,y:0,width:1707,height:1067}}
  const other = {id:384,label:'G72 Max',scaleFactor:1,bounds:{x:2560,y:0,width:2560,height:1440}}
  const screen={getAllDisplays:()=>[other,panel],getPrimaryDisplay:()=>panel}
  const displays=inventory(screen,raw)
  const main=describe(displays[0])
  assert.deepEqual([main.slot,main.device,main.label,main.width,main.height,main.scale,main.primary],
    [1,1,'NE160QDM-NYL',2560,1600,150,true])
  assert.equal(displays[1].label,'G72 Max')
  const selected=authorize(displays,[1],screen)
  assert.equal(selected.length,1)
  assert.equal(matchSource(selected[0].display,[{display_id:'384'},{display_id:'93'}],screen).display_id,'93')
})

test('Windows physical bounds and click positions preserve both display edges at fractional scale', () => {
  const {translate}=require('../native/index.cjs')
  const {point}=require('../ui/protocol.js')
  const box={left:9,top:46,width:1040,height:700}
  const bounds={x:-2560,y:0,width:2560,height:1600}
  for(const [i,j] of [[0,0],[1039,649],[60,500],[970,54],[518,325]]) {
    const actual=point(box,2560,1600,box.left+i,box.top+25+j)
    const mouse=translate({...actual,type:'button',button:2,down:true},bounds,'win32')
    assert.equal(mouse.x,bounds.x+Math.round(i*2559/1039))
    assert.equal(mouse.y,Math.round(j*1599/649))
  }
})

test('scaled 16:10 and portrait frames retain the same mouse coordinates as native frames',()=>{
  const {point}=require('../ui/protocol.js')
  for(const [width,height] of [[2560,1600],[1600,2560],[1920,1080]]) {
    const rect={left:17,top:51,width:971,height:609}
    const scale=Math.min(1,1280/Math.max(width,height))
    for(const x of [17,106,405,502,794,987]) for(const y of [51,90,140,453,657]) {
      const full=point(rect,width,height,x,y,true)
      const small=point(rect,Math.round(width*scale),Math.round(height*scale),x,y,true)
      assert.ok(Math.abs(full.x-small.x)<1e-8 && Math.abs(full.y-small.y)<1e-8)
    }
  }
})

test('a display permission that expires during synchronous UI work sends nothing and leaves the generation reusable',async()=>{
  const packets=[]
  const s={multi:true,online:true,generation:7,mode:'detail',ordered:{send:value=>packets.push(JSON.parse(value))}}
  assert.equal(await surfaces.request(s,{slot:2},()=>false),false)
  assert.equal(s.transition,null)
  assert.equal(s.generation,7)
  assert.deepEqual(packets,[])
  const resuming=surfaces.request(s,{slot:1},()=>true)
  assert.deepEqual(packets.map(({slot,generation})=>[slot,generation]),[[1,8]])
  surfaces.ack(s,packets[0])
  await resuming
  assert.equal(s.transition,null)
})
