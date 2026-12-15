'use strict'

// These are selectable application families, never a list of installed
// software. Requests that do not match an explicit grant remain unavailable.
const Inspection=(()=>{
  const catalog={
    darwin:['finder','textedit','safari','chrome','code'],
    win32:['explorer','notepad','edge','chrome','code']
  }
  const labels={finder:['Finder','访达'],explorer:['File Explorer','资源管理器'],textedit:['TextEdit','文本编辑'],
    notepad:['Notepad','记事本'],safari:['Safari','Safari'],chrome:['Chrome','Chrome'],edge:['Edge','Edge'],code:['VS Code','VS Code']}
  const roles=['address','search','edit','document','other']
  function valid(input,platform){
    if(!input || typeof input!=='object' || Array.isArray(input) ||
       !Array.isArray(input.apps) || !input.apps.length || input.apps.length>5 ||
       new Set(input.apps).size!==input.apps.length || typeof input.verify!=='boolean'||
       typeof input.activate!=='boolean'||Object.keys(input).length!==3)return false
    return input.apps.every(k=>typeof k==='string' && (platform?catalog[platform]?.includes(k):Object.hasOwn(labels,k)))
  }
  const name=(app,zh)=>Object.hasOwn(labels,app)?labels[app][zh?1:0]:''
  function describe(input,zh){
    if(!valid(input))return ''
    return [(zh?'窗口与焦点 · ':'Windows and focus · ')+input.apps.map(k=>name(k,zh)).join(', '),
      input.verify?(zh?'本机核对文字':'Local text comparison'):'',
      input.activate?(zh?'切换已授权窗口':'Activate allowed windows'):''].filter(Boolean).join(' · ')
  }
  function consent(panel,platform,zh){
    const {element:el}=LumaUI
    const detail=el('details',undefined,'scopeOptions')
    const leading=el('summary',zh?'窗口与焦点 · 可选':'Windows and focus · Optional')
    const help=el('p',zh?'只识别允许的应用和屏幕。不发送标题或输入框内容。拒绝受保护的输入框。':
      'Only the selected apps and displays. Titles and field contents stay here. Protected fields are blocked.')
    const list=el('div',undefined,'scopeApps')
    const choices=[]
    function checkbox(parent,id,label){
      const node=el('label'),input=el('input')
      input.type='checkbox'
      input.id='inspect-'+id
      input.value=id
      node.append(input,el('span',label))
      parent.append(node)
      return input
    }
    for(const app of catalog[platform]||[])choices.push(checkbox(list,app,name(app,zh)))
    const extra=el('div',undefined,'inspectionMore')
    const verify=checkbox(extra,'verify',zh?'允许在本机核对整段输入是否一致':'Allow local comparison of the entire field after input')
    const activate=checkbox(extra,'activate',zh?'允许切换至这些应用的窗口':'Allow activating windows of these apps')
    const picked=()=>choices.filter(c=>c.checked).map(c=>c.value)
    detail.onchange=()=>{
      extra.hidden=!picked().length
      if(extra.hidden)verify.checked=activate.checked=false
    }
    detail.append(leading,help,list,extra)
    extra.hidden=true
    panel.replaceChildren(detail)
    return {
      enable(show){
        detail.hidden=!show
        if(!show){
          for(const box of [...choices,verify,activate])box.checked=false
          detail.open=false;extra.hidden=true
        }
      },
      read(){
        const apps=picked()
        return !detail.hidden&&apps.length?{apps,verify:verify.checked,activate:activate.checked}:undefined
      }
    }
  }
  return {valid,name,roles,describe,consent,catalog}
})()
if(typeof module!=='undefined')module.exports=Inspection
else window.Inspection=Inspection
