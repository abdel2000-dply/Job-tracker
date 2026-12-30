import { AsyncLocalStorage } from 'node:async_hooks';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const schema = [
 'CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL)',
 'CREATE INDEX IF NOT EXISTS records_owner ON records(user_id,kind)',
 'CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, password TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL, kind TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL)',
 'CREATE TABLE IF NOT EXISTS file_parts (file_key TEXT NOT NULL, part INTEGER NOT NULL, value TEXT NOT NULL, PRIMARY KEY(file_key, part))'
];
const remote = process.env.VERCEL === '1' || process.env.STORAGE_BACKEND === 'turso' || !!process.env.TURSO_DATABASE_URL || !!process.env.TURSO_AUTH_TOKEN;
const token = process.env.TURSO_AUTH_TOKEN;
let endpoint: URL|undefined;
let local: DatabaseSync|undefined;
let fileDir: string|undefined;
if (remote) {
 if (!process.env.TURSO_DATABASE_URL || !token) throw Error('Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.');
 endpoint = new URL(process.env.TURSO_DATABASE_URL.replace(/^(libsql|turso):\/\//,'https://'));
 const testHost = process.env.NODE_ENV==='test' && endpoint.hostname==='127.0.0.1';
 if (!testHost && (endpoint.protocol!=='https:' || !endpoint.hostname.endsWith('.turso.io'))) throw Error('Use the HTTPS Turso database endpoint.');
 if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash || endpoint.pathname!=='/') throw Error('Invalid Turso database endpoint.');
 endpoint.pathname='/v2/pipeline';
} else {
 const dataDir=resolve(process.env.DATA_DIR||'./data');
 mkdirSync(dataDir,{recursive:true,mode:0o700});
 local=new DatabaseSync(resolve(dataDir,'tracker.sqlite'));
 local.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
 fileDir=resolve(dataDir,'files');mkdirSync(fileDir,{recursive:true,mode:0o700});
}
type Arg = SQLInputValue;
type Row = Record<string,any>;
function encode(v:Arg) {
 if (v===null) return {type:'null'};
 if (typeof v==='string') return {type:'text',value:v};
 if (typeof v==='number' && !Number.isInteger(v)) return {type:'float',value:v};
 if (typeof v==='number'||typeof v==='bigint') return {type:'integer',value:String(v)};
 return {type:'blob',base64:Buffer.from(v.buffer,v.byteOffset,v.byteLength).toString('base64')};
}
function decode(v:any) {
 if(v.type==='null')return null;
 if(v.type==='integer'||v.type==='float')return Number(v.value);
 if(v.type==='blob')return Buffer.from(v.base64,'base64');
 if(v.type==='text')return v.value;
 throw Error('Unexpected database response.');
}
async function query(sql:string,args:Arg[]=[],wantRows=true):Promise<{rows:Row[];changes:number}> {
 if(local) {
  const stmt=local.prepare(sql);
  return wantRows ? {rows:stmt.all(...args),changes:0} : {rows:[],changes:Number(stmt.run(...args).changes)};
 }
 const response=await fetch(endpoint!,{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({requests:[{type:'execute',stmt:{sql,...(args.length?{args:args.map(encode)}:{}),want_rows:wantRows}},{type:'close'}]})});
 if(!response.ok)throw Error('Cloud database unavailable.');
 const payload=await response.json() as any;
 const item=payload.results?.[0];
 if(item?.type!=='ok'||item.response?.type!=='execute')throw Error('Cloud database query failed.');
 const result=item.response.result;
 return {rows:result.rows.map((values:any[])=>Object.fromEntries(result.cols.map((col:any,i:number)=>[col.name,decode(values[i])]))),changes:Number(result.affected_row_count)};
}
for(const sql of schema)await query(sql,[],false);
export const db={
 prepare(sql:string){return {
  async all(...args:Arg[]){return (await query(sql,args)).rows;},
  async get(...args:Arg[]){return (await query(sql,args)).rows[0];},
  async run(...args:Arg[]){return {changes:(await query(sql,args,false)).changes};}
 };}
};
export type User={userId:string;email:string;displayName:string};
export const context=new AsyncLocalStorage<User|null>();
export const getChatGPTUser=async()=>context.getStore()??null;
function validateKey(key:string){if(!/^[a-f0-9-]{36}\/[a-f0-9-]{36}$/.test(key))throw Error('Invalid file key');}
const partSize=512*1024;
export const env = {
 DB:{prepare(sql:string){return {bind(...args:Arg[]){return {async all(){return {results:await db.prepare(sql).all(...args)}},async run(){return {meta:await db.prepare(sql).run(...args)}}}}};}},
 BUCKET:{
  async put(key:string,bytes:ArrayBuffer,meta:any){
   validateKey(key);
   if(!remote) {const p=resolve(fileDir!,key);mkdirSync(resolve(p,'..'),{recursive:true,mode:0o700});writeFileSync(p,Buffer.from(bytes),{mode:0o600});writeFileSync(p+'.json',JSON.stringify(meta.customMetadata),{mode:0o600});return;}
   const data=Buffer.from(bytes);const count=Math.ceil(data.length/partSize);
   try {
    for(let i=0;i<count;i++)await db.prepare('INSERT INTO file_parts VALUES (?,?,?)').run(key,i,data.subarray(i*partSize,(i+1)*partSize).toString('base64'));
    await db.prepare('INSERT INTO file_parts VALUES (?,?,?)').run(key,-1,JSON.stringify({count,size:data.length,customMetadata:meta.customMetadata}));
   }catch(e){try{await db.prepare('DELETE FROM file_parts WHERE file_key=?').run(key)}catch{}throw e;}
  },
  async get(key:string){
   try{validateKey(key)}catch{return null}
   if(!remote){const p=resolve(fileDir!,key);if(!existsSync(p)||!existsSync(p+'.json'))return null;return {body:new Uint8Array(readFileSync(p)),customMetadata:JSON.parse(readFileSync(p+'.json','utf8'))};}
   const entry=await db.prepare('SELECT value FROM file_parts WHERE file_key=? AND part=-1').get(key);
   if(!entry)return null;
   const info=JSON.parse(entry.value);
   if(!Number.isInteger(info.count)||info.count<0||info.count>20||!Number.isInteger(info.size)||info.size<0||info.size>10*1024*1024)throw Error('Invalid stored file.');
   const parts:Buffer[]=[];
   for(let i=0;i<info.count;i++){const row=await db.prepare('SELECT value FROM file_parts WHERE file_key=? AND part=?').get(key,i);if(!row)throw Error('Incomplete stored file.');parts.push(Buffer.from(row.value,'base64'));}
   const body=Buffer.concat(parts);if(body.length!==info.size)throw Error('Incomplete stored file.');
   return {body:new Uint8Array(body),customMetadata:info.customMetadata};
  }
 }
};
