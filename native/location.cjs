'use strict'

const {join,dirname,basename}=require('node:path')
// spawn() needs a physical executable. The packaged UI and scripts remain
// inside the integrity-checked archive. No path comes from a remote peer.
const base=dirname(__dirname)
function binary(name){
  if(!['input','trust','update'].includes(name))throw Error('Invalid helper')
  const physical=basename(base)==='app.asar'?base+'.unpacked':base
  return join(physical,'native','bin',name+(process.platform==='win32'?'.exe':''))
}
module.exports={binary}
