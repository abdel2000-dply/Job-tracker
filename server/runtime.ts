import { AsyncLocalStorage } from 'node:async_hooks';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
export const dataDir=resolve(process.env.DATA_DIR||'./data');
mkdirSync(dataDir,{recursive:true,mode:0o700});
export const db=new DatabaseSync(resolve(dataDir,'tracker.sqlite'));
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
db.exec(`CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS records_owner ON records(user_id,kind);
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, password TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL, kind TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);`);
export type User={userId:string;email:string;displayName:string};
export const context=new AsyncLocalStorage<User|null>();
export const getChatGPTUser=async()=>context.getStore()??null;
const fileDir=resolve(dataDir,'files');mkdirSync(fileDir,{recursive:true,mode:0o700});
function filePath(key:string){if(!/^[a-f0-9-]{36}\/[a-f0-9-]{36}$/.test(key))throw Error('Invalid file key');return resolve(fileDir,key)}
export const env = {
 DB:{prepare(sql:string){return {bind(...args:any[]){return {async all(){return {results:db.prepare(sql).all(...args)}},async run(){return {meta:db.prepare(sql).run(...args)}}}}};}},
 BUCKET:{async put(key:string,bytes:ArrayBuffer,meta:any){const p=filePath(key);mkdirSync(resolve(p,'..'),{recursive:true,mode:0o700});writeFileSync(p,Buffer.from(bytes),{mode:0o600});writeFileSync(p+'.json',JSON.stringify(meta.customMetadata),{mode:0o600});},async get(key:string){let p:string;try{p=filePath(key)}catch{return null}if(!existsSync(p)||!existsSync(p+'.json'))return null;return {body:new Uint8Array(readFileSync(p)),customMetadata:JSON.parse(readFileSync(p+'.json','utf8'))};}}
};
