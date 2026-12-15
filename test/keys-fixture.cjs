'use strict'
const { translate } = require('../native/index.cjs')
const assert = require('node:assert/strict')
function key(code,down) {
  const packet = translate({ type:'key',code,down },{},'win32')
  assert.ok(packet)
  console.log(JSON.stringify(packet))
}
for (const char of 'LumaDesk test') {
  const shift = /[A-Z]/.test(char)
  const code = char === ' ' ? 'Space' : 'Key'+char.toUpperCase()
  if (shift) key('ShiftLeft',true)
  key(code,true)
  key(code,false)
  if (shift) key('ShiftLeft',false)
}
