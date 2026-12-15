'use strict'
// Only the isolated test entry point imports this file. It substitutes a
// tiny, in-memory editor for the OS boundary. No accessibility APIs run.
const {randomUUID}=require('node:crypto')
function synthetic(state){
  const app=process.platform==='darwin'?'textedit':'notepad'
  const ids=[randomUUID(),randomUUID()]
  let focus
  state.actions||=0
  const item=display=>({app,display,windowId:ids[display-1]})
  return async command=>{
    if(!command.apps.includes(app))return {error:'denied'}
    const slot=state.front||command.slot
    if(command.op==='windows')return {windows:[item(1),item(2)]}
    if(command.op==='activate')return {activated:command.target===ids[command.slot-1]}
    if(state.sensitive)return {error:'sensitive'}
    if(command.op==='inspect'){
      focus={...item(slot),focusId:randomUUID(),role:'document',canType:true,multiline:true}
      return {...focus,title:'Private title',value:'Withheld text',pid:882}
    }
    const before=focus
    focus=null
    if(before?.focusId!==command.target||command.slot!==slot || state.stolen)return {error:'focus'}
    state.actions++
    if(command.op==='send_shortcut'){state.shortcut=command.codes;return {posted:true}}
    state.units=command.text.length
    return {posted:true,match:command.verify&&!state.mismatch}
  }
}
module.exports={synthetic}
