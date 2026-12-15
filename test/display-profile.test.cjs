'use strict'
const assert=require('node:assert/strict')
const {test}=require('node:test')
const P=require('../ui/display-profile.js')
const {point}=require('../ui/protocol.js')
const Q=require('../ui/quality.js')
const {translate}=require('../native/index.cjs')
test('zoom keeps a single display-space transform through mixed DPI and negative monitor origins',()=>{
  for(const dpr of [1,1.25,1.5,1.75,2])for(const [width,height] of [[720,540],[1040,580],[1440,860]]){
    for(const [videoWidth,videoHeight] of [[1920,1080],[900,1600],[2560,1600],[3840,2160]]){
      for(const [zoom,percent] of [['fit',100],['pixel',100],['custom',50],['custom',175],['custom',400]]){
        const r=P.geometry({width,height,videoWidth,videoHeight,dpr},{zoom,percent})
        if(zoom==='pixel')assert.equal(r.scale*dpr,1)
        for(const direction of [-1,0,1]){
          const pan=P.offset(r,direction*100000,direction*100000)
          const rect={left:(width-r.width)/2+pan.x,top:(height-r.height)/2+pan.y,width:r.width,height:r.height}
          const remote={x:-2560,y:-160,width:2560,height:1600}
          for(const [x,y] of [[0,0],[.5,.5],[1,1],[.1,.85]]){
            const pos=point(rect,videoWidth,videoHeight,rect.left+x*(rect.width-1),rect.top+y*(rect.height-1),true)
            const cmd=translate({type:'move',...pos},remote,'win32')
            assert.ok(Math.abs(cmd.x-(remote.x+x*(remote.width-1)))<=1)
            assert.ok(Math.abs(cmd.y-(remote.y+y*(remote.height-1)))<=1)
          }
          assert.equal(point(rect,videoWidth,videoHeight,rect.left-1,rect.top-1),null)
        }
      }
    }
  }
})
test('invalid preferences and arbitrary stored data cannot select a display or device',()=>{
  for(const bad of [{fps:3},{fps:62},{mbps:101},{percent:1000},{resolution:'any'},{hardware:true},{codec:'unverified'}])
    assert.throws(()=>P.parse(bad))
  assert.deepEqual(P.parseList([{slot:-1,profile:{}},{slot:3,profile:{codec:'a'}}]),{})
  assert.equal(P.parse({secret:'never retained'}).secret,undefined)
  assert.equal(P.policy({zoom:'pixel'}).zoom,undefined)
  assert.equal(P.geometry({width:20,height:50,videoWidth:0,videoHeight:0}),null)
})
test('source-resolution requests cannot silently inherit a compact or adaptive downscale',()=>{
  for(let rung=0;rung<=3;rung++)for(const mode of ['detail','motion','interactive']){
    const budget=Q.budget(mode,rung,3840,{compact:true,profile:{resolution:'native'}})
    assert.equal(budget.scaleResolutionDownBy,1)
  }
  assert.equal(Q.budget('preview',0,3840,{compact:true,profile:{resolution:'native'}}).maxFramerate,2)
})
