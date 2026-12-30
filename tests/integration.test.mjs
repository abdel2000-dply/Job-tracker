import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createServer} from 'node:net';
const socket=createServer();await new Promise(r=>socket.listen(0,'127.0.0.1',r));const port=socket.address().port;await new Promise(r=>socket.close(r));
const origin=`http://127.0.0.1:${port}`;
const dir=await mkdtemp(join(tmpdir(),'next-role-test-'));
let child;
async function start(){child=spawn(process.execPath,['--experimental-strip-types','server/index.ts'],{env:{...process.env,PORT:String(port),PUBLIC_URL:origin,DATA_DIR:dir,NODE_ENV:'test',ALLOW_SIGNUP:'true'},stdio:['ignore','pipe','pipe']});for(let i=0;i<100;i++){if(child.exitCode!==null)throw Error('Server exited');try{if((await fetch(origin+'/health')).ok)return}catch{}await new Promise(r=>setTimeout(r,50))}throw Error('Server unavailable')}
async function stop(){if(child&&child.exitCode===null){child.kill();await once(child,'exit')}}
async function req(path,{method='GET',body,cookie,token,originHeader=origin,spoof}={}){const headers={Origin:originHeader,...(cookie?{Cookie:cookie}:{}),...(token?{Authorization:'Bearer '+token}:{}),...(spoof?{'oai-authenticated-user-id':spoof,'oai-authenticated-user-email':'fake@example.test'}:{}),...(body&&!(body instanceof FormData)?{'Content-Type':'application/json'}:{})};return fetch(origin+path,{method,headers,body:body instanceof FormData?body:body===undefined?undefined:JSON.stringify(body)});}
const registration=(email,name)=>req('/api/auth/register',{method:'POST',body:{email,name,password:'Long-test-password-123'}});
const cookie=(r)=>r.headers.get('set-cookie').split(';')[0];
const rpc=(name,args,token)=>req('/mcp',{method:'POST',token,body:{jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}}});
const result=async r=>JSON.parse((await r.json()).result.content[0].text);
test('independent users, auth, persistence, file and assistant isolation',async()=>{try{
 await start();assert.equal((await req('/api/records',{spoof:'fake'})).status,401);assert.equal((await req('/')).status,200);
 const a=await registration('alice@example.test','Alice'),b=await registration('bob@example.test','Bob');assert.equal(a.status,201);assert.equal(b.status,201);assert.match(a.headers.get('set-cookie'),/HttpOnly; SameSite=Lax/);const ac=cookie(a),bc=cookie(b);const au=(await a.json()).user,bu=(await b.json()).user;assert.notEqual(au.userId,bu.userId);
 assert.equal((await registration('alice@example.test','Other')).status,409);assert.equal((await req('/api/auth/login',{method:'POST',body:{email:au.email,password:'wrong'}})).status,401);
 const item={id:crypto.randomUUID(),revision:0,kind:'application',company:'Alice company',role:'Developer',status:'Saved',source:'https://example.test/job'};const saved=await req('/api/records',{method:'POST',cookie:ac,body:item});assert.equal(saved.status,200);const record=await saved.json();assert.equal((await req('/api/records',{cookie:bc,spoof:au.userId}).then(r=>r.json())).records.length,0);assert.equal((await req('/api/records',{method:'POST',cookie:bc,body:{...record,status:'Applied'}})).status,409);assert.equal((await req('/api/records',{method:'DELETE',cookie:bc,body:record})).status,409);assert.equal((await req('/api/records',{method:'POST',cookie:ac,originHeader:'https://bad.test',body:item})).status,403);
 const f=new FormData();f.append('file',new File(['private CV'],'cv.txt'));const uploaded=await req('/api/files',{method:'POST',cookie:ac,body:f});assert.equal(uploaded.status,200);const key=(await uploaded.json()).key;assert.equal(await req('/api/files?key='+encodeURIComponent(key),{cookie:ac}).then(r=>r.text()),'private CV');assert.equal((await req('/api/files?key='+encodeURIComponent(key),{cookie:bc})).status,404);
 const t=await req('/api/auth/token',{method:'POST',cookie:ac});assert.equal(t.status,200);const token=(await t.json()).token;const job={company:'Assistant company',role:'Vue developer',source:'https://example.test/assistant'};assert.equal((await result(await rpc('add_next_role_jobs',{jobs:[job]},token))).added,1);assert.equal((await result(await rpc('add_next_role_jobs',{jobs:[job]},token))).existing,1);assert.equal((await result(await rpc('list_next_role_jobs',{status:'To apply'},token))).total,1);assert.equal((await rpc('list_next_role_jobs',{},'bad')).status,401);
 await stop();await start();assert.equal((await req('/api/records',{cookie:ac}).then(r=>r.json())).records.length,2);assert.equal((await req('/api/records',{cookie:bc}).then(r=>r.json())).records.length,0);assert.equal(await req('/api/files?key='+encodeURIComponent(key),{cookie:ac}).then(r=>r.text()),'private CV');
 assert.equal((await req('/api/auth/revoke-token',{method:'POST',cookie:ac})).status,200);assert.equal((await rpc('list_next_role_jobs',{},token)).status,401);
 assert.equal((await req('/api/auth/logout',{method:'POST',cookie:ac})).status,200);assert.equal((await req('/api/records',{cookie:ac})).status,401);const login=await req('/api/auth/login',{method:'POST',body:{email:au.email,password:'Long-test-password-123'}});assert.equal(login.status,200);assert.equal((await req('/api/auth/me',{cookie:cookie(login)}).then(r=>r.json())).user.userId,au.userId);
 }finally{await stop();await rm(dir,{recursive:true,force:true})}});
