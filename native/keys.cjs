'use strict'

// KeyboardEvent.code identifies physical keys. Use Windows Scan 1 make codes
// (0xe0 prefix for extended keys) and macOS CGKeyCode values respectively.
// Layout-sensitive text is carried separately as Unicode.
const keys = new Map()
function row(names, windows, mac) {
  const list = names.split(' ')
  const codes = typeof windows === 'number' ? list.map((_, i) => windows + i) : windows
  if (codes.length !== list.length || mac.length !== list.length) throw new Error('Incomplete key table')
  list.forEach((name, i) => keys.set(name, { win32: codes[i], darwin: mac[i] }))
}

row('Escape Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace Tab',
  1, [53, 18, 19, 20, 21, 23, 22, 26, 28, 25, 29, 27, 24, 51, 48])
row('KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Enter ControlLeft',
  16, [12, 13, 14, 15, 17, 16, 32, 34, 31, 35, 33, 30, 36, 59])
row('KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Backquote ShiftLeft Backslash',
  30, [0, 1, 2, 3, 5, 4, 38, 40, 37, 41, 39, 50, 56, 42])
row('KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash ShiftRight NumpadMultiply AltLeft Space CapsLock',
  44, [6, 7, 8, 9, 11, 45, 46, 43, 47, 44, 60, 67, 58, 49, 57])
row('F1 F2 F3 F4 F5 F6 F7 F8 F9 F10', 59, [122, 120, 99, 118, 96, 97, 98, 100, 101, 109])
row('Numpad7 Numpad8 Numpad9 NumpadSubtract Numpad4 Numpad5 Numpad6 NumpadAdd Numpad1 Numpad2 Numpad3 Numpad0 NumpadDecimal',
  71, [89, 91, 92, 78, 86, 87, 88, 69, 83, 84, 85, 82, 65])
row('IntlBackslash F11 F12', 86, [10, 103, 111])
row('NumpadEnter ControlRight NumpadDivide AltRight', [0xe01c, 0xe01d, 0xe035, 0xe038], [76, 62, 75, 61])
row('Home ArrowUp PageUp ArrowLeft ArrowRight End ArrowDown PageDown Insert Delete',
  [0xe047, 0xe048, 0xe049, 0xe04b, 0xe04d, 0xe04f, 0xe050, 0xe051, 0xe052, 0xe053],
  [115, 126, 116, 123, 124, 119, 125, 121, 114, 117])
row('MetaLeft MetaRight ContextMenu', 0xe05b, [55, 54, 110])

module.exports = { keyNumber: (code, platform) => keys.get(code)?.[platform] }
