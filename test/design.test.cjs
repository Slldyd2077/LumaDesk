'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync,existsSync}=require('node:fs')
const {join}=require('node:path')
const read=file=>readFileSync(join(__dirname,'..',file),'utf8')
const html=read('ui/index.html')
function attrs(source,attr){
  return Array.from(source.matchAll(new RegExp(' '+attr+'="([^"]+)"','g')),m=>m[1])
}

test('the original IDs, translation keys and action hooks are retained', t=>{
  const baseline='dist/ui-before/ui/index.html'
  const ids=attrs(html,'id')
  assert.equal(new Set(ids).size,ids.length)
  for(const id of ['invite','join','host','code','approve','viewOnly','fileDialog','filesButton','sendFiles',
    'receiveFiles','fileQueue','typing','sendText','focusAgent','stats','video','target','stop','endAll'])assert.ok(ids.includes(id))
  if(!existsSync(join(__dirname,'..',baseline))){
    t.diagnostic('Run the design job to compare every 0.3.3 hook')
    return
  }
  for(const attr of ['id','data-t','data-key','class']){
    const split=value=>attr==='class'?value.split(' '):[value]
    const next=new Set(attrs(html,attr).flatMap(split))
    const missing=attrs(read(baseline),attr).flatMap(split).filter(k=>!next.has(k))
    assert.deepEqual(missing,[],attr)
  }
})
function luminance(hex){
  const [r,g,b]=hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255)
    .map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
  return .2126*r+.7152*g+.0722*b
}
function ratio(a,b){
  const x=luminance(a)+.05,y=luminance(b)+.05
  return Math.max(x,y)/Math.min(x,y)
}
test('active text and focus colours stay readable on the surfaces they use',()=>{
  const themes=read('ui/tokens.css').split('@media (prefers-contrast:')[0].split('@media (prefers-color-scheme: dark)')
  assert.equal(themes.length,2)
  let colours={}
  for(const theme of themes){
    colours={...colours,...Object.fromEntries(Array.from(theme.matchAll(/--([a-z-]+):\s*(#[a-f0-9]{3,6});/gi),
      ([,name,rgb])=>[name,rgb.length===4?'#'+rgb.slice(1).split('').map(x=>x+x).join(''):rgb]))}
    for(const fg of ['ink','secondary','muted','accent','success','warning','danger']){
      for(const bg of ['surface','subtle','sidebar','panel']){
        assert.ok(ratio(colours[fg],colours[bg])>=4.5,fg+' on '+bg)
      }
    }
    for(const bg of ['blue','blue-hover','blue-press','danger-fill'])assert.ok(ratio(colours['on-blue'],colours[bg])>=4.5,bg)
    assert.ok(ratio(colours.ring,colours.panel)>=3)
    assert.ok(ratio(colours.accent,colours.selected)>=4.5)
  }
})
test('time-critical input, sharing and transfer feedback use no presentation timers',()=>{
  const styles=['controls','dialogs','connection','remote','files','diagnostics'].map(name=>read('ui/'+name+'.css')).join('\n')
  assert.doesNotMatch(styles,/transition\s*:\s*(all|width|height|left|top|margin|padding)\b/)
  assert.match(styles,/prefers-reduced-motion:\s*reduce/)
  assert.ok(!read('ui/controls.js').includes('animationend'))
  assert.ok(!read('ui/file-channel.js').includes('transitionend'))
})
