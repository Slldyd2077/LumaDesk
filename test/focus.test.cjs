'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const {packet,result}=require('../src/agent/focus.cjs')
const inspection=require('../ui/inspection.js')
const {translate}=require('../native/index.cjs')

const permission={apps:['notepad','explorer','edge'],verify:true,activate:false}
const data={origin:'agent',permission,slot:1,grants:[1,2].map(slot=>({slot,display:{
  bounds:{x:100*(slot-1),y:0,width:100,height:200},scaleFactor:1}}))}
test('application inspection grants default to none and are restricted by OS and field set',()=>{
  assert.equal(inspection.valid(permission,'win32'),true)
  assert.equal(inspection.valid(permission,'darwin'),false)
  for(const value of [{apps:['any']},{apps:[]},{apps:['notepad','notepad']},{values:true},{verify:0}]){
    assert.equal(inspection.valid({...permission,...value}),false)
  }
  assert.equal(inspection.valid(),false)
  assert.equal(translate({type:'assist',op:'send_text'},{},'win32'),null)
})
test('focus requests can only resolve host-authorized screens, apps and fixed shortcut key codes',()=>{
  const focusId=randomUUID()
  const cmd={op:'send_shortcut',shortcut:'browserAddress',focusId,codes:[999],rects:[999],apps:['other']}
  const valid=packet(data,cmd,'win32')
  assert.deepEqual(valid.apps,permission.apps)
  assert.deepEqual(valid.codes,[0x1d,0x26])
  assert.deepEqual(valid.rects,[1,0,0,100,200,2,100,0,100,200])
  assert.equal(packet({...data,origin:'ui'},cmd,'win32'),null)
  assert.equal(packet({...data,slot:3},cmd,'win32'),null)
  assert.equal(packet(data,{...cmd,op:'activate',windowId:randomUUID()},'win32'),null)
  for(const shortcut of ['paste','copy','other','switch','explorer'])assert.equal(packet(data,{...cmd,shortcut},'win32'),null)
  for(const text of ['','x'.repeat(4097),'a\0','\ud800','\x1b'])assert.equal(packet(data,{op:'send_text',text,focusId},'win32'),null)
  assert.ok(packet(data,{op:'send_text',text:'LumaDesk test 中文  🌞',focusId},'win32'))
})
test('native replies are reduced to authorized metadata even if a helper returns unrelated fields',()=>{
  const record={app:'notepad',windowId:randomUUID(),display:1,focusId:randomUUID(),
    role:'edit',canType:true,multiline:false,value:'private',title:'private',pid:123}
  const r=result(data,record)
  assert.ok(r.canType)
  assert.equal(r.value,undefined)
  assert.equal(r.title,undefined)
  assert.equal(r.pid,undefined)
  assert.equal(result(data,{...record,app:'other'}).error,'focus')
  assert.equal(result(data,{...record,role:'password'}).error,'focus')
  assert.equal(result(data,{...record,display:3}).error,'focus')
  const elsewhere=result(data,{...record,display:2})
  assert.deepEqual(elsewhere,{app:record.app,windowId:record.windowId,display:2,elsewhere:true,canType:false})
  assert.equal(result(data,{windows:[record,{...record,display:3}]}).error,'denied')
  const noReadback={...data,permission:{...permission,verify:false}}
  assert.equal(result(noReadback,{posted:true,match:true}).verified,false)
  assert.equal(result(data,{posted:true,match:false}).verified,false)
})
