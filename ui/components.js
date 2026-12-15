'use strict'

// Original 24-unit paths. Icons never supply a control's accessible name.
// All user-provided names go through textContent in their owning component.
const LumaUI = (() => {
  const paths = {
    list:'M4 6h.2M9 6h11M4 12h.2M9 12h11M4 18h.2M9 18h11',
    grid:'M4 4h6v6H4ZM14 4h6v6h-6ZM4 14h6v6H4ZM14 14h6v6h-6Z',
    more:'M5 12h.3m6.5 0h.3m6.6 0h.3M5.15 11.7v.6M12 11.7v.6M18.85 11.7v.6',
    star:'m12 3 2.8 5.6 6.2.9-4.5 4.4 1.1 6.1-5.6-3-5.6 3 1.1-6.1L3 9.5l6.2-.9Z',
    preferences:'M9.1 3h5.8l.6 2.5 2.3 1.3 2.4-.6 2.1 4.1-1.9 1.9v2l1.2 1.8-2.3 3.5-2.3-.9-2 1.1-.5 2.1h-5L9 19.7l-2-1.1-2.3.9L2.4 16l1.2-1.8v-2l-1.9-1.9 2.1-4.1 2.4.6 2.3-1.3ZM15.5 12.3a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
    network:'M4 7h7m5 0h4M4 17h4m5 0h7M16 7a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0M13 17a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0',
    globe:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3c-5 4-5 14 0 18 5-4 5-14 0-18',
    agent:'M4 5v12q0 3 3 3h13L4 5ZM14 6c2.3 0 4-1.8 4-4 0 2.2 1.6 4 4 4-2.4 0-4 1.8-4 4 0-2.2-1.7-4-4-4ZM8 14v1.6m3-1.3v1.3',
    link:'m9 15 6-6m-2.5 7-3 3A4.6 4.6 0 0 1 3 12.5l3-3M11.5 8l3-3a4.6 4.6 0 0 1 6.5 6.5l-3 3',
    arrow:'M4 12h16m-6-6 6 6-6 6',
    back:'M20 12H4m6-6-6 6 6 6',
    up:'M12 20V4m-7 7 7-7 7 7',
    previous:'m15 5-7 7 7 7',
    next:'m9 5 7 7-7 7',
    add:'M5 12h14M12 5v14',
    monitor:'M5 4h14q2 0 2 2v9q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM12 17v3m-4 0h8',
    laptop:'M5 17V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v11M2 17h20l-1 2q-.5 1-2 1H5q-1.5 0-2-1Z',
    device:'M20 10V6q0-2-2-2H5Q3 4 3 6v9q0 2 2 2h7m-2 0v3M7 20h6m2-4h7m-3.5-3.5v7',
    lock:'M7.5 10V7a4.5 4.5 0 0 1 9 0v3M6 10h12q1.5 0 1.5 2v7q0 2-1.5 2H6q-1.5 0-1.5-2v-7q0-2 1.5-2ZM12 14v3',
    shield:'M12 2 4 5v6q0 7 8 11 8-4 8-11V5Zm-3.5 10 2.3 2.3 5-5',
    check:'m5 12 4.5 4.5 9.5-10',
    copy:'M10 8h9q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2v-9q0-2 2-2ZM15 5a2 2 0 0 0-2-2H5q-2 0-2 2v8q0 2 2 2',
    pulse:'M2 12h5l3-8 4 16 3-8h5',
    quality:'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2Zm1 12 3-3 2 2 5-6 2 3M8 8h.1',
    keys:'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2Zm2 4h.2m3.8 0h.2m3.8 0h.2m3.8 0h.2M6 12h.2m3.8 0h.2m3.8 0h.2m3.8 0h.2M8 15h8',
    text:'M4 8V5h16v3M12 5v14m-4 0h8',
    full:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
    power:'M12 3v9M6.8 5.8a8.5 8.5 0 1 0 10.4 0',
    stop:'M7 5h10q2 0 2 2v10q0 2-2 2H7q-2 0-2-2V7q0-2 2-2Z',
    folder:'M3 7V6q0-2 2-2h5l2.5 3H19q2 0 2 2v9q0 2-2 2H5q-2 0-2-2V7Zm1 3h16',
    file:'M6 3h8l5 5v12q0 1-1 1H6q-1 0-1-1V4q0-1 1-1Zm7 0v6h6m-10 4h6m-6 3h4',
    package:'M3 7 12 2l9 5v10l-9 5-9-5Zm0 0 9 5 9-5M12 12v10m-4.5-17.5 9 5V13',
    photo:'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM4 17l5-5 4 4 3-3 5 5M17 9a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
    transfer:'M3 8h16m-5-5 5 5-5 5M21 16H5m5 5-5-5 3-3',
    search:'M17 10.5A6.5 6.5 0 1 1 4 10.5a6.5 6.5 0 1 1 13 0ZM15.5 15.5 21 21',
    refresh:'M20 10a8 8 0 1 0-.5 6M20 4v6h-6',
    reveal:'M20 11V8q0-2-2-2h-5l-2-2H5q-2 0-2 2v11q0 2 2 2h5M19 16a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Zm-1 2 3 3',
    queue:'M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5',
    history:'M3 5v5h5M3.5 10a8.5 8.5 0 1 1 1 6M12 7v5l3 2',
    pause:'M8 5v14M16 5v14',
    play:'M6 4v16l13-8Z',
    close:'M6 6l12 12M6 18 18 6',
    warning:'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18Zm0 5v5m0 3h.01',
    clock:'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18Zm0 5v4l3 2',
    export:'M12 3v12m-5-5 5 5 5-5M4 15v4q0 1 2 1h12q2 0 2-1v-4',
    edit:'M4 20h4L20 8q1-1 0-2l-2-2q-1-1-2 0L4 16Zm10-14 4 4',
    windows:'M3 5l18-3v20L3 19ZM11 4v16M3 12h18',
    pointer:'M5 3l15 10-7 1 3 6-3 1.5-3-6.5L5 20Z',
    pin:'M12 3v4m0 10v4M3 12h4m10 0h4M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM12 12h.01'
  }
  const ns='http://www.w3.org/2000/svg'
  function icon(name,size=18) {
    const el=document.createElementNS(ns,'svg')
    if(!Object.hasOwn(paths,name)) throw Error('Unknown icon')
    el.setAttribute('class','icon i'+size+' ic-'+name)
    el.setAttribute('viewBox','0 0 24 24')
    el.setAttribute('aria-hidden','true')
    el.setAttribute('focusable','false')
    const path=document.createElementNS(ns,'path')
    path.setAttribute('d',paths[name])
    el.append(path)
    return el
  }
  function describe(el,name,tooltip=name) {
    if (el.getAttribute('aria-label')!==name) el.setAttribute('aria-label',name)
    if (el.title!==tooltip) el.title=tooltip
    return el
  }
  function update(el,value) {
    if (el.textContent!==value) el.textContent=value
    return el
  }
  function element(tag,text,cls) {
    const node=document.createElement(tag)
    if (text!==undefined) node.textContent=text
    if (cls) node.className=cls
    return node
  }
  for (const placeholder of document.querySelectorAll('[data-icon]')) {
    placeholder.replaceWith(icon(placeholder.dataset.icon,Number(placeholder.dataset.size)||18))
  }
  document.documentElement.dataset.platform = window.desk?.platform ||
    (navigator.platform.startsWith('Win')?'win32':'darwin')
  return Object.freeze({icon,describe,update,element})
})()
