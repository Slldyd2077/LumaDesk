'use strict'
// Capability evidence is tracked per scope. A prototype, a hosted client
// exercise and physical user acceptance cannot promote one another.
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const dir=path.join(__dirname,'../docs')
const stages=['plan','source','build','auto','sim','desktop','physical','agent','release']
const sheet=JSON.parse(fs.readFileSync(path.join(dir,'acceptance.json'),'utf8'))
function matrix(rows,lang){
  const zh=lang==='zh'
  const out=zh?[
    '# LumaDesk 功能验收矩阵','',
    '[English](acceptance.md) · [同条件复测](comparison.zh-CN.md) · [现场记录](field-note.zh-CN.md) · [原始清单](acceptance.json)','',
    '每行的结论只适用于列明的场景。云端和本机的隔离桌面程序都不等同于物理双机，演练输入不能证明目标应用已执行任务。','',
    '九个标记依次对应 **设计、实现、编译、自动测试、模拟、桌面客户端、物理双机、真实智能体、发布**。实心表示已有相应证据，空心表示待验证。各项独立记录。箭头指向已发布该基础能力的预览版，后续改进仍须单独验证。','',
    '| 优先级与功能 | 验证阶段 | 现状、问题与结果 | 方案与依赖 | 权限 · 开销 · 智能体 | 自动化入口 | 真机待验与边界 |'
  ]:[
    '# LumaDesk acceptance matrix','',
    '[简体中文](acceptance.zh-CN.md) · [Controlled trials](comparison.md) · [Field notes](field-note.md) · [Source](acceptance.json)','',
    'Evidence applies only to the named scenario. A desktop process on a hosted runner or in a local fixture cannot establish physical two-machine or operator success.','',
    'Read the nine positions as **design, implementation, build, automation, simulation, desktop client, physical pair, real agent, release**. Filled marks indicate evidence. Open marks remain unverified. Stages are independent. Arrows link to a preview containing the base feature. Later changes need separate verification.','',
    '| Priority and feature | Evidence | Result and limitations | Approach and dependencies | Permission · Cost · Agent | Automation | Physical checks still required |'
  ]
  out.push('| --- | --- | --- | --- | --- | --- | --- |')
  const keys=new Set()
  for(const row of rows){
    const {id,priority,evidence,tests}=row
    assert(!keys.has(id)&&/^[a-z][a-z-]+$/.test(id))
    keys.add(id)
    assert(['P0','P1','P2'].includes(priority))
    assert(evidence.every(k=>stages.includes(k)))
    if(evidence.includes('auto'))assert(tests.length)
    if(evidence.some(k=>['physical','agent','release'].includes(k)))assert(row.proof)
    const values=row[lang]
    assert.equal(values.length,5)
    assert(values.every(t=>typeof t==='string' && !/[|\n]/.test(t) && t.length>1))
    const marks=stages.map(k=>evidence.includes(k)?'●':'○')
    const links=tests.map(file=>{
      assert(fs.existsSync(path.join(dir,'..',file)),file)
      return '['+path.basename(file).replace(/\.cjs$/,'')+'](../'+file+')'
    })
    const vector=[0,3,6].map(i=>marks.slice(i,i+3).join('')).join(' ')
    const link=evidence.includes('release')?' [↗]('+row.proof+')':''
    out.push('| '+[priority+' · **'+values[0]+'**','\u0060'+vector+'\u0060'+link,values[1],values[2],values[3],links.join(' · ')||'—',values[4]].join(' | ')+' |')
  }
  out.push('',zh?'更新清单时同步维护两种语言。运行 \u0060node scripts/acceptance.cjs\u0060 生成页面，运行 \u0060node scripts/acceptance.cjs --check\u0060 检查差异。':'Edit both languages in the source. Run \u0060node scripts/acceptance.cjs\u0060 to regenerate and \u0060node scripts/acceptance.cjs --check\u0060 to check for drift.')
  return out.join('\n')+'\n'
}
if(require.main===module){
  for(const lang of ['zh','en']){
    const file=path.join(dir,lang==='zh'?'acceptance.zh-CN.md':'acceptance.md')
    const body=matrix(sheet,lang)
    if(process.argv.includes('--check'))assert.equal(fs.readFileSync(file,'utf8'),body)
    else fs.writeFileSync(file,body)
  }
  console.log('Checked',sheet.length,'capabilities in two languages')
}
module.exports={matrix,stages}
