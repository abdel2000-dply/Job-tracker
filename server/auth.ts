import { randomBytes, randomUUID, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { db, type User } from './runtime.ts';
const derive=promisify(scrypt);
const hashToken=(s:string)=>createHash('sha256').update(s).digest('hex');
const randomToken=()=>randomBytes(32).toString('base64url');
const sessionAge=30*24*60*60*1000;
const cookieName='next_role_session';
const opts={N:32768,r:8,p:1,maxmem:64*1024*1024};
async function passwordHash(password:string,salt=randomBytes(16).toString('hex')) { const key=await (derive as any)(password,salt,64,opts) as Buffer; return salt+':'+key.toString('hex'); }
const dummySalt='00000000000000000000000000000000';
export function json(data:unknown,status=200,headers:HeadersInit={}){return Response.json(data,{status,headers:{'Cache-Control':'no-store',...headers}})}
export function cookie(token:string,maxAge:number,secure:boolean){return `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure?'; Secure':''}`;}
function sessionToken(req:Request){return req.headers.get('cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.split('=')[1]||'';}
export async function authenticate(req:Request,allowApi=false):Promise<User|null> {
 const bearer=allowApi?req.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1]:undefined;
 const token=bearer||sessionToken(req); if(!/^[A-Za-z0-9_-]{43}$/.test(token))return null;
 const row=await db.prepare('SELECT u.id,u.email,u.name FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>? AND s.kind=?').get(hashToken(token),Date.now(),bearer?'api':'web') as any;
 return row?{userId:row.id,email:row.email,displayName:row.name}:null;
}
async function limit(key:string,max:number,windowMs:number) {
 const now=Date.now();await db.prepare('DELETE FROM limits WHERE expires<=?').run(now);
 const row=await db.prepare('INSERT INTO limits(key,count,expires) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').get(key,now+windowMs) as any;
 return row.count<=max;
}
async function newSession(userId:string,kind:'web'|'api',age:number){const token=randomToken();await db.prepare('INSERT INTO sessions VALUES (?,?,?,?)').run(hashToken(token),userId,Date.now()+age,kind);return token;}
export async function auth(req:Request,path:string,ip:string,secure:boolean,user:User|null){
 if(path==='/api/auth/me'&&req.method==='GET')return json({user});
 if(path==='/api/auth/assistant-status'&&req.method==='GET'){
  if(!user)return json({error:'Sign in required'},401);
  const row=await db.prepare("SELECT MAX(expires) AS expires FROM sessions WHERE user_id=? AND kind='api' AND expires>?").get(user.userId,Date.now()) as {expires:number|null};
  return json({active:!!row?.expires,expiresAt:row?.expires?new Date(row.expires).toISOString():null});
 }
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 if(req.headers.get('origin')!==new URL(req.url).origin)return json({error:'Invalid origin'},403);
 if(path==='/api/auth/logout'){const token=sessionToken(req);if(token)await db.prepare('DELETE FROM sessions WHERE token_hash=? AND kind=\'web\'').run(hashToken(token));return json({ok:true},200,{'Set-Cookie':cookie('',0,secure)});}
 if(path==='/api/auth/token'||path==='/api/auth/revoke-token'){
  if(!user)return json({error:'Sign in required'},401);
  const expected=req.headers.get('X-Workspace-Id');
  if(expected!==null&&expected!==user.userId)return json({error:'Workspace changed. Sign in again.'},409);
  await db.prepare("DELETE FROM sessions WHERE user_id=? AND kind='api'").run(user.userId);
  return path.endsWith('revoke-token')?json({ok:true}):json({token:await newSession(user.userId,'api',365*24*60*60*1000),expiresInDays:365});
 }
 if(!['/api/auth/register','/api/auth/login'].includes(path))return json({error:'Not found'},404);
 const {email,password,name}=await req.json() as any;
 const address=typeof email==='string'?email.trim().toLowerCase():'';
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)||address.length>254||typeof password!=='string'||password.length>128)return json({error:'Enter a valid email and password.'},400);
 if(!await limit('ip:'+ip,150,15*60*1000)||!await limit('email:'+hashToken(address),10,15*60*1000))return json({error:'Too many attempts. Try again in 15 minutes.'},429);
 if(path.endsWith('/register')){
  if(process.env.ALLOW_SIGNUP==='false')return json({error:'Registration is closed.'},403);
  if(password.length<12||typeof name!=='string'||!name.trim()||name.trim().length>100)return json({error:'Enter a name and a password of 12–128 characters.'},400);
  const id=randomUUID();const hashed=await passwordHash(password);
  const result=await db.prepare('INSERT OR IGNORE INTO users VALUES (?,?,?,?)').run(id,address,name.trim(),hashed);
  if(!result.changes)return json({error:'Unable to register. If you already have an account, sign in.'},409);
  return json({user:{userId:id,email:address,displayName:name.trim()}},201,{'Set-Cookie':cookie(await newSession(id,'web',sessionAge),sessionAge/1000,secure)});
 }
 const row=await db.prepare('SELECT * FROM users WHERE email=?').get(address) as any;
 const candidate=await passwordHash(password,row?.password.split(':')[0]||dummySalt);
 if(!row||!timingSafeEqual(Buffer.from(candidate),Buffer.from(row.password)))return json({error:'Invalid email or password.'},401);
 return json({user:{userId:row.id,email:row.email,displayName:row.name}},200,{'Set-Cookie':cookie(await newSession(row.id,'web',sessionAge),sessionAge/1000,secure)});
}
