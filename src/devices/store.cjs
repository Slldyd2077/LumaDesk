'use strict'

const fs=require('node:fs')
const {join}=require('node:path')
const {DatabaseSync}=require('node:sqlite')
const C=require('./crypto.cjs')

// The signing and key-agreement identity and the record-encryption key
// live in a separate OS-protected envelope. SQLite never holds a private key.
function systemVault(safeStorage) {
  async function requireVault() {
    C.check(['darwin','win32'].includes(process.platform) && await safeStorage.isAsyncEncryptionAvailable(),'vault')
  }
  return {
    async protect(s) { await requireVault(); return safeStorage.encryptStringAsync(s) },
    async recover(buf) { await requireVault();return (await safeStorage.decryptStringAsync(buf)).result }
  }
}
function regular(path) {
  try {
    const file=fs.lstatSync(path)
    C.check(file.isFile() && !file.isSymbolicLink() && file.nlink===1,'storage')
    return file
  } catch(e) {
    if(e.code==='ENOENT')return null
    throw e
  }
}
const defaults=()=>({background:false,list:false,sort:'custom'})
function preferences(value){
  C.exact(value,['background','list','sort'])
  C.check(typeof value.background==='boolean' && typeof value.list==='boolean' &&
    ['custom','name','online','recent'].includes(value.sort),'storage')
  return value
}
class DeviceStore {
  #db
  #dir
  #path
  #keyfile
  #vault
  #identity
  #pending
  #locked=false
  constructor(dir,vault) {
    this.#dir=dir
    this.#vault=vault
    this.#path=join(dir,'devices.sqlite')
    this.#keyfile=join(dir,'identity.os')
  }
  get identity(){return this.#identity}
  get locked(){return this.#locked}
  #database(){
    C.check(!this.#locked,'storage')
    if(this.#db)return this.#db
    fs.mkdirSync(this.#dir,{recursive:true,mode:0o700})
    C.check(fs.lstatSync(this.#dir).isDirectory(),'storage')
    regular(this.#path)
    const db=new DatabaseSync(this.#path,{allowExtension:false})
    try{
      db.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=1500; PRAGMA secure_delete=ON; PRAGMA synchronous=FULL;')
      const version=db.prepare('PRAGMA user_version').get().user_version
      C.check(version===0||version===1,'schema')
      if(version===0)db.exec('BEGIN IMMEDIATE; CREATE TABLE devices (key TEXT PRIMARY KEY, payload BLOB NOT NULL) STRICT; CREATE TABLE preferences (id INTEGER PRIMARY KEY CHECK (id=1), value TEXT NOT NULL) STRICT; PRAGMA user_version=1; COMMIT;')
      if(process.platform!=='win32')fs.chmodSync(this.#path,0o600)
      this.#db=db
      return db
    }catch(e){db.close();throw e}
  }
  async load(){
    try{
      if(!fs.existsSync(this.#dir))return {rows:[],prefs:defaults()}
      C.check(fs.lstatSync(this.#dir).isDirectory(),'storage')
      const db=regular(this.#path) ? this.#database():null
      const raw=db?.prepare('SELECT value FROM preferences WHERE id=1').get()?.value
      const prefs=raw?preferences(JSON.parse(raw)):defaults()
      const saved=db?.prepare('SELECT key,payload FROM devices').all()||[]
      const file=regular(this.#keyfile)
      if(!file) {
        C.check(!saved.length,'vault')
        return {rows:[],prefs}
      }
      C.check(file.size>0 && file.size<=16384,'vault')
      const data=JSON.parse(await this.#vault.recover(fs.readFileSync(this.#keyfile)))
      C.check(data?.v===1 && C.token(data.data),'vault')
      const id={sign:C.key(data.sign,'ed25519',true),box:C.key(data.box,'x25519',true),data:Buffer.from(data.data,'base64url')}
      const rows=saved.map(row=>{
        const r=C.open(id.data,'record/1/'+row.key,Buffer.from(row.payload))
        C.check(this.#rowKey(r)===row.key && r.local===C.pub(id.sign),'integrity')
        return r
      })
      this.#identity=id
      return {rows,prefs}
    }catch(e){
      this.#locked=true
      throw Error(e.code==='schema'?'schema':e.code==='storage'?'storage':'vault')
    }
  }
  // Called only after independent proofs from both endpoints have been checked.
  async adopt(id) {
    C.check(!this.#locked && !this.#pending,'vault')
    if(this.#identity) {C.check(this.#identity===id,'identity');return}
    this.#pending=true
    try {
      const encrypted=await this.#vault.protect(JSON.stringify({
        v:1,sign:C.encode(id.sign),box:C.encode(id.box),data:id.data.toString('base64url')
      }))
      C.check(Buffer.isBuffer(encrypted) && encrypted.length>0,'vault')
      this.#database()
      C.check(!regular(this.#keyfile),'vault')
      const tmp=join(this.#dir,C.nonce()+'.tmp')
      try{
        fs.writeFileSync(tmp,encrypted,{flag:'wx',mode:0o600,flush:true})
        fs.linkSync(tmp,this.#keyfile)
      }finally { fs.rmSync(tmp,{force:true}) }
      this.#identity=id
    } catch {throw Error('vault')} finally {this.#pending=false}
  }
  savePrefs(prefs){
    this.#database().prepare('INSERT OR REPLACE INTO preferences(id,value) VALUES(1,?)').run(JSON.stringify(preferences(prefs)))
  }
  #rowKey(row){
    C.check(C.token(row.id) && C.token(row.grantId),'storage')
    return row.tomb?'notice/'+row.grantId:'peer/'+row.id
  }
  write({put=[],remove=[]}){
    C.check(this.#identity && !this.#locked,'vault')
    const db=this.#database()
    db.exec('BEGIN IMMEDIATE')
    try{
      const del=db.prepare('DELETE FROM devices WHERE key=?')
      const set=db.prepare('INSERT OR REPLACE INTO devices(key,payload) VALUES(?,?)')
      for(const row of remove)del.run(this.#rowKey(row))
      for(const row of put){
        const key=this.#rowKey(row)
        C.check(row.local===C.pub(this.#identity.sign),'identity')
        set.run(key,C.seal(this.#identity.data,'record/1/'+key,row))
      }
      db.exec('COMMIT')
    }catch {db.exec('ROLLBACK');throw Error('storage')}
  }
  close(){
    this.#db?.close()
    this.#db=undefined
    this.#identity?.data.fill(0)
    this.#identity=undefined
  }
}
module.exports={DeviceStore,systemVault,defaults,preferences}
