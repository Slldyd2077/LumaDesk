'use strict'

const fs=require('node:fs')
const {join}=require('node:path')
const {DatabaseSync}=require('node:sqlite')
const C=require('./crypto.cjs')

// The signing and key-agreement identity and the record-encryption key
// live in a separate OS-protected envelope. SQLite never holds a private key.
function systemVault(safeStorage) {
  const grants=require('./keyring.cjs').grants()
  if(process.platform==='darwin'){
    // The helper stores only an encrypted payload. Reading a generic
    // item alone must never return the app's identity or record key.
    return {
      grants,
      async protect(s){
        const handle=C.nonce()
        await requireVault()
        const bytes=await safeStorage.encryptStringAsync(s)
        try{
          await grants.set(C.hash('mac-identity',handle),bytes)
          return Buffer.from('LDK3.'+handle)
        }finally{bytes.fill(0)}
      },
      async recover(buf){
        const ref=buf.toString()
        C.check(ref.startsWith('LDK3.') && C.token(ref.slice(5)),'vault')
        await requireVault()
        const item=C.hash('mac-identity',ref.slice(5))
        const bytes=(await grants.read([item])).get(item)
        C.check(Buffer.isBuffer(bytes),'vault')
        try{return (await safeStorage.decryptStringAsync(bytes)).result}finally{bytes.fill(0)}
      }
    }
  }
  async function requireVault() {
    C.check(['win32','darwin'].includes(process.platform) && await safeStorage.isAsyncEncryptionAvailable(),'vault')
  }
  return {
    grants,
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
// Both endpoints share the grant ID. Bind OS storage to the local public
// identity too so two profiles in the same login never overwrite each other.
const anchor=row=>C.hash('grant-item',[row.local,row.grantId])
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
  #keys=new Map()
  #writing=new Map()
  #cleanup=new Map()
  #closed=false
  #recordKey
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
    C.check(!this.#locked && !this.#closed,'storage')
    if(this.#db)return this.#db
    fs.mkdirSync(this.#dir,{recursive:true,mode:0o700})
    C.check(fs.lstatSync(this.#dir).isDirectory(),'storage')
    regular(this.#path)
    const db=new DatabaseSync(this.#path,{allowExtension:false})
    try{
      db.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=1500; PRAGMA secure_delete=ON; PRAGMA synchronous=FULL;')
      const version=db.prepare('PRAGMA user_version').get().user_version
      C.check(version>=0&&version<=3,'schema')
      if(version===0)db.exec('BEGIN IMMEDIATE; CREATE TABLE devices (key TEXT PRIMARY KEY, payload BLOB NOT NULL) STRICT; CREATE TABLE preferences (id INTEGER PRIMARY KEY CHECK (id=1), value TEXT NOT NULL) STRICT; PRAGMA user_version=1; COMMIT;')
      if(version<2)db.exec('BEGIN IMMEDIATE; CREATE TABLE revoked (grantId TEXT NOT NULL PRIMARY KEY) STRICT; PRAGMA user_version=2; COMMIT;')
      if(version<3)db.exec('BEGIN IMMEDIATE; CREATE TABLE pending_erase (grantId TEXT PRIMARY KEY) STRICT; PRAGMA user_version=3; COMMIT;')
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
      this.#recordKey=C.expand(id.data,C.hash('context',C.pub(id.sign)),'records')
      const rows=saved.map(row=>{
        const r=C.open(this.#recordKey,'record/2/'+row.key,Buffer.from(row.payload))
        C.check(this.#rowKey(r)===row.key && r.local===C.pub(id.sign),'integrity')
        return r
      })
      this.#identity=id
      const active=rows.filter(r=>!r.tomb && !r.revoked)
      if(active.length){
        const anchors=await this.#vault.grants.read(active.map(anchor))
        C.check(!this.#closed,'closed')
        const revoked=this.#db.prepare('SELECT 1 FROM revoked WHERE grantId=?')
        for(const r of active){
          const value=anchors.get(anchor(r))
          if(value===undefined || revoked.get(r.grantId)){
            // Recreate a durable notice after a missing key or a DB rollback.
            r.revoked=true;r.paused=true;r.folder=null
            const notice=require('./grant.cjs').notice(id,r)
            this.write({put:[r,notice],retire:r})
            rows.push(notice)
            continue
          }
          try{
            C.check(Buffer.isBuffer(value),'vault')
            const keys=C.open(this.#recordKey,'grant/2/'+r.grantId,value)
            r.paused=r.paused||keys.paused
            this.#remember(r,keys)
          }catch{
            // Quarantine just this one relationship. Do not destroy
            // unrelated grants or misreport a locked key as deleted.
            Object.defineProperty(r,'keyError',{value:true})
          }
        }
      }
      this.cleanup()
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
      this.#recordKey=C.expand(id.data,C.hash('context',C.pub(id.sign)),'records')
    } catch {throw Error('vault')} finally {this.#pending=false}
  }
  #remember(row,keys) {
    const card=row.grant[row.role]
    const call=C.key(keys.call,'ed25519',true)
    const agent=keys.agent?C.key(keys.agent,'ed25519',true):null
    C.check(C.pub(call)===card.call && (!agent || C.pub(agent)===card.agent) &&
      typeof keys.paused==='boolean' && keys.folder===C.hash('local-folder',row.folder),'integrity')
    this.#keys.set(row.grantId,{call,agent})
  }
  async install(row,call,agent) {
    const id=row.grantId
    C.check(!this.#db.prepare('SELECT 1 FROM revoked WHERE grantId=?').get(id),'revoked')
    const fields={call:C.encode(call),agent:agent?C.encode(agent):null,
      paused:row.paused,folder:C.hash('local-folder',row.folder)}
    C.check(!this.#writing.has(id),'busy')
    const job=Promise.resolve().then(()=>this.#vault.grants.set(anchor(row),C.seal(this.#recordKey,'grant/2/'+id,fields)))
    this.#writing.set(id,job)
    try{
      await job
      C.check(!this.#closed && !this.#db.prepare('SELECT 1 FROM revoked WHERE grantId=?').get(id),'revoked')
      this.#remember(row,fields)
    } finally {this.#writing.delete(id)}
  }
  suspended(row,value) {
    const keys=this.keys(row)
    return this.install({...row,paused:value},keys.call,keys.agent)
  }
  keys(row) {
    const keys=this.#keys.get(row.grantId)
    C.check(keys && !row.revoked,'revoked')
    return keys
  }
  cleanup(){
    if(this.#closed || !this.#db || !this.#identity)return
    const ids=this.#db.prepare('SELECT grantId FROM pending_erase').all()
    for(const {grantId} of ids){
      if(!C.token(grantId) || this.#cleanup.has(grantId))continue
      const item=anchor({grantId,local:C.pub(this.#identity.sign)})
      // A delayed in-flight update must not restore a deleted OS item.
      const purge=async()=>{
        const update=this.#writing.get(grantId)
        if(update)await update.catch(()=>{})
        await this.#vault.grants.remove(item)
        if(!this.#closed)this.#db.prepare('DELETE FROM pending_erase WHERE grantId=?').run(grantId)
        return true
      }
      this.#cleanup.set(grantId,purge().catch(()=>false).finally(()=>this.#cleanup.delete(grantId)))
    }
  }
  pending(grantId){return this.#cleanup.get(grantId)}
  pendingErase(){
    return this.#db?.prepare('SELECT count(*) AS n FROM pending_erase').get().n||0
  }
  savePrefs(prefs){
    this.#database().prepare('INSERT OR REPLACE INTO preferences(id,value) VALUES(1,?)').run(JSON.stringify(preferences(prefs)))
  }
  #rowKey(row){
    C.check(C.token(row.id) && C.token(row.grantId),'storage')
    return row.tomb?'notice/'+row.grantId:'peer/'+row.id
  }
  write({put=[],remove=[],retire}){
    C.check(this.#identity && !this.#locked,'vault')
    const db=this.#database()
    db.exec('BEGIN IMMEDIATE')
    try{
      if(retire){
        C.check(C.token(retire.grantId),'invalid')
        db.prepare('INSERT OR IGNORE INTO revoked(grantId) VALUES(?)').run(retire.grantId)
        db.prepare('INSERT OR IGNORE INTO pending_erase(grantId) VALUES(?)').run(retire.grantId)
      }
      const del=db.prepare('DELETE FROM devices WHERE key=?')
      const set=db.prepare('INSERT OR REPLACE INTO devices(key,payload) VALUES(?,?)')
      for(const row of remove)del.run(this.#rowKey(row))
      for(const row of put){
        const key=this.#rowKey(row)
        C.check(row.local===C.pub(this.#identity.sign),'identity')
        set.run(key,C.seal(this.#recordKey,'record/2/'+key,row))
      }
      db.exec('COMMIT')
    }catch {db.exec('ROLLBACK');throw Error('storage')}
    if(retire){
      this.#keys.delete(retire.grantId)
      this.cleanup()
    }
  }
  close(){
    this.#closed=true
    this.#db?.close()
    this.#db=undefined
    this.#keys.clear()
    this.#recordKey?.fill(0)
    this.#identity?.data.fill(0)
    this.#identity=undefined
  }
}
module.exports={DeviceStore,systemVault,defaults,preferences}
