import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {createServer as httpServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
const socket=createServer();await new Promise(r=>socket.listen(0,'127.0.0.1',r));const port=socket.address().port;await new Promise(r=>socket.close(r));
const origin=`http://127.0.0.1:${port}`;
const dir=await mkdtemp(join(tmpdir(),'next-role-test-'));
let child;
let cloudEnv={};
async function start(){child=spawn(process.execPath,['--experimental-strip-types',cloudEnv.VERCEL==='1'?'tests/vercel-harness.mjs':'server/index.ts'],{env:{...process.env,PORT:String(port),PUBLIC_URL:origin,DATA_DIR:dir,NODE_ENV:'test',ALLOW_SIGNUP:'true',...cloudEnv},stdio:['ignore','pipe','pipe']});for(let i=0;i<100;i++){if(child.exitCode!==null)throw Error('Server exited');try{if((await fetch(origin+'/health')).ok)return}catch{}await new Promise(r=>setTimeout(r,50))}throw Error('Server unavailable')}
async function stop(){if(child&&child.exitCode===null){child.kill();await once(child,'exit')}}
async function req(path,{method='GET',body,cookie,token,originHeader=origin,spoof,workspace}={}){const headers={Origin:originHeader,...(cookie?{Cookie:cookie}:{}),...(workspace?{'X-Workspace-Id':workspace}:{}),...(token?{Authorization:'Bearer '+token}:{}),...(spoof?{'oai-authenticated-user-id':spoof,'oai-authenticated-user-email':'fake@example.test'}:{}),...(body&&!(body instanceof FormData)?{'Content-Type':'application/json'}:{})};return fetch(origin+path,{method,headers,body:body instanceof FormData?body:body===undefined?undefined:JSON.stringify(body)});}
const registration=(email,name)=>req('/api/auth/register',{method:'POST',body:{email,name,password:'Long-test-password-123'}});
const cookie=(r)=>r.headers.get('set-cookie').split(';')[0];
const rpc=(name,args,token)=>req('/mcp',{method:'POST',token,body:{jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}}});
const result=async r=>JSON.parse((await r.json()).result.content[0].text);
async function mockTurso(){
 const db=new DatabaseSync(':memory:');
 db.exec('PRAGMA foreign_keys=ON');
 const decode=v=>v.type==='null'?null:v.type==='text'?v.value:v.type==='blob'?Buffer.from(v.base64,'base64'):Number(v.value);
 const encode=v=>v===null?{type:'null'}:typeof v==='string'?{type:'text',value:v}:typeof v==='number'?{type:Number.isInteger(v)?'integer':'float',value:String(v)}:{type:'blob',base64:Buffer.from(v).toString('base64')};
 const server=httpServer(async(req,res)=>{
  if(req.url!=='/v2/pipeline'||req.headers.authorization!=='Bearer mock-test-token'){res.writeHead(401).end();return;}
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const {requests}=JSON.parse(Buffer.concat(chunks).toString());
  const results=requests.map(x=>{
   if(x.type==='close')return {type:'ok',response:{type:'close'}};
   try{const stmt=db.prepare(x.stmt.sql);const args=(x.stmt.args||[]).map(decode);const rows=x.stmt.want_rows?stmt.all(...args):[];const changes=x.stmt.want_rows?0:stmt.run(...args).changes;const cols=rows.length?Object.keys(rows[0]).map(name=>({name})):[];return {type:'ok',response:{type:'execute',result:{cols,rows:rows.map(row=>cols.map(c=>encode(row[c.name]))),affected_row_count:Number(changes)}}};}
   catch{return {type:'error',error:{message:'Mock query failed'}};}
  });
  res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({results}));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 cloudEnv={STORAGE_BACKEND:'turso',TURSO_DATABASE_URL:'http://127.0.0.1:'+server.address().port,TURSO_AUTH_TOKEN:'mock-test-token'};
 return async()=>{await new Promise(r=>server.close(r));db.close();cloudEnv={};};
}
for (const mode of ['local SQLite','Turso HTTP mock','Vercel handler with Turso HTTP mock'])test('independent users, auth, persistence, file and assistant isolation: '+mode,async()=>{const close=mode!=='local SQLite'?await mockTurso():async()=>{};if(mode.startsWith('Vercel'))cloudEnv.VERCEL='1';try{
 await start();assert.equal((await req('/api/records',{spoof:'fake'})).status,401);assert.equal((await req('/')).status,200);
 const a=await registration('alice@example.test','Alice'),b=await registration('bob@example.test','Bob');assert.equal(a.status,201);assert.equal(b.status,201);assert.match(a.headers.get('set-cookie'),/HttpOnly; SameSite=Lax/);const ac=cookie(a),bc=cookie(b);const au=(await a.json()).user,bu=(await b.json()).user;assert.notEqual(au.userId,bu.userId);
 assert.equal((await registration('alice@example.test','Other')).status,409);assert.equal((await req('/api/auth/login',{method:'POST',body:{email:au.email,password:'wrong'}})).status,401);
 const item={id:crypto.randomUUID(),revision:0,kind:'application',company:'Alice company',role:'Developer',status:'Saved',source:'https://example.test/job'};const saved=await req('/api/records',{method:'POST',cookie:ac,body:item});assert.equal(saved.status,200);const record=await saved.json();assert.equal((await req('/api/records',{cookie:bc,spoof:au.userId}).then(r=>r.json())).records.length,0);assert.equal((await req('/api/records',{method:'POST',cookie:bc,body:{...record,status:'Applied'}})).status,409);assert.equal((await req('/api/records',{method:'DELETE',cookie:bc,body:record})).status,409);assert.equal((await req('/api/records',{method:'POST',cookie:ac,originHeader:'https://bad.test',body:item})).status,403);
 const f=new FormData();f.append('file',new File(['private CV'],'cv.txt'));const uploaded=await req('/api/files',{method:'POST',cookie:ac,body:f});assert.equal(uploaded.status,200);const key=(await uploaded.json()).key;assert.equal(await req('/api/files?key='+encodeURIComponent(key),{cookie:ac}).then(r=>r.text()),'private CV');assert.equal((await req('/api/files?key='+encodeURIComponent(key),{cookie:bc})).status,404);
 // Assistant connection status is authenticated and never returns the credential.
 assert.equal((await req('/api/auth/assistant-status')).status,401);
 assert.deepEqual(await req('/api/auth/assistant-status',{cookie:ac}).then(r=>r.json()),{active:false,expiresAt:null});
 const pasted={company:'Pasted role',role:'Engineer',source:'https://example.test/pasted',coverLetter:'Hello team — I am interested.'};
 const batch={jobs:[pasted]};
 const paste=(body,who=ac,workspace=au.userId,originHeader=origin)=>req('/api/imports',{method:'POST',body,cookie:who,workspace,originHeader});
 assert.equal((await paste(batch,undefined,'wrong')).status,409);
 assert.equal((await paste(batch,bc)).status,409);
 assert.equal((await paste(batch,ac,au.userId,'https://evil.test')).status,403);
 assert.equal((await req('/api/imports',{method:'POST',body:batch,workspace:au.userId})).status,401);
 assert.equal((await paste({jobs:[pasted,{...pasted,source:'javascript:alert(1)'}]})).status,400);assert.equal((await paste({jobs:[{...pasted,source:'invalid-url'}]})).status,400);
 assert.equal((await req('/api/records',{cookie:ac}).then(r=>r.json())).records.length,1);
 const receipt=await paste(batch).then(r=>r.json());assert.equal(receipt.added,1);assert.equal(receipt.failed,0);
 const savedPaste=(await req('/api/records',{cookie:ac}).then(r=>r.json())).records.find(r=>r.id===receipt.results[0].id);
 assert.equal(savedPaste.status,'To apply');assert.equal(savedPaste.coverLetter,pasted.coverLetter);assert.equal(savedPaste.importChannel,'paste');
 assert.equal(savedPaste.appliedDate,'');
 const updatedPaste=await req('/api/records',{method:'POST',cookie:ac,body:{...savedPaste,status:'Saved'}}).then(r=>r.json());
 const duplicate=await paste({jobs:[{...pasted,source:pasted.source+'?utm_source=chat',coverLetter:'Do not overwrite'}]}).then(r=>r.json());
 assert.equal(duplicate.existing,1);assert.equal(duplicate.results[0].status,'Saved');
 assert.equal((await req('/api/records',{cookie:ac}).then(r=>r.json())).records.find(r=>r.id===savedPaste.id).coverLetter,pasted.coverLetter);
 const bobImport=await paste(batch,bc,bu.userId).then(r=>r.json());assert.equal(bobImport.added,1);assert.notEqual(bobImport.results[0].id,savedPaste.id);
 const bobRecord=(await req('/api/records',{cookie:bc}).then(r=>r.json())).records[0];
 assert.equal((await req('/api/records',{method:'DELETE',cookie:bc,body:bobRecord})).status,200);
 assert.equal((await req('/api/records',{method:'DELETE',cookie:ac,body:updatedPaste})).status,200);
 const t=await req('/api/auth/token',{method:'POST',cookie:ac});assert.equal(t.status,200);const token=(await t.json()).token;const status=await req('/api/auth/assistant-status',{cookie:ac}).then(r=>r.json());assert.equal(status.active,true);assert.ok(Date.parse(status.expiresAt)>Date.now());assert.deepEqual(Object.keys(status).sort(),['active','expiresAt']);assert.equal((await req('/api/auth/assistant-status',{cookie:bc}).then(r=>r.json())).active,false);assert.equal((await req('/api/auth/token',{method:'POST',cookie:ac,workspace:bu.userId})).status,409);const job={company:'Assistant company',role:'Vue developer',source:'https://example.test/assistant'};assert.equal((await result(await rpc('add_next_role_jobs',{jobs:[job]},token))).added,1);assert.equal((await result(await rpc('add_next_role_jobs',{jobs:[job]},token))).existing,1);assert.equal((await paste({jobs:[job]}).then(r=>r.json())).existing,1);
 const concurrent={company:'Concurrent role',role:'Engineer',source:'https://example.test/concurrent'};
 const [mcpReceipt,browserReceipt]=await Promise.all([rpc('add_next_role_jobs',{jobs:[concurrent]},token).then(result),paste({jobs:[concurrent]}).then(r=>r.json())]);
 assert.equal(mcpReceipt.added+browserReceipt.added,1);assert.equal(mcpReceipt.existing+browserReceipt.existing,1);
 const concurrentRecord=(await req('/api/records',{cookie:ac}).then(r=>r.json())).records.filter(r=>r.source===concurrent.source);assert.equal(concurrentRecord.length,1);assert.equal((await req('/api/records',{method:'DELETE',cookie:ac,body:concurrentRecord[0]})).status,200);
assert.equal((await result(await rpc('list_next_role_jobs',{status:'To apply'},token))).total,1);assert.equal((await rpc('list_next_role_jobs',{},'bad')).status,401);
 const discovered=await req('/mcp',{method:'POST',body:{jsonrpc:'2.0',id:1,method:'tools/list'} }).then(r=>r.json());assert.ok(discovered.result.tools.some(t=>t.name==='set_next_role_cover_letters'));assert.ok(discovered.result.tools.find(t=>t.name==='add_next_role_jobs').inputSchema.properties.jobs.items.properties.coverLetter);
 const letter='Dear team,\n\nI would like to apply.\nThank you.';
 const imported=(await result(await rpc('list_next_role_jobs',{status:'To apply'},token))).jobs[0];
 const savedLetter={id:record.id,revision:record.revision,coverLetter:letter};
 const update={jobs:[savedLetter]};assert.equal((await rpc('set_next_role_cover_letters',update,'bad')).status,401);
 const otherToken=(await req('/api/auth/token',{method:'POST',cookie:bc}).then(r=>r.json())).token;assert.equal((await result(await rpc('set_next_role_cover_letters',update,otherToken))).results[0].outcome,'not_found');
 assert.equal((await result(await rpc('set_next_role_cover_letters',update,token))).updated,1);
 const updated=(await req('/api/records',{cookie:ac}).then(r=>r.json())).records.find(r=>r.id===record.id);assert.deepEqual(updated,{...record,coverLetter:letter,revision:record.revision+1});
 assert.equal((await result(await rpc('set_next_role_cover_letters',update,token))).results[0].outcome,'unchanged');
 const replacement={...savedLetter,revision:updated.revision,coverLetter:'A new draft'};assert.equal((await result(await rpc('set_next_role_cover_letters',{jobs:[replacement]},token))).results[0].outcome,'already_has_letter');
 assert.equal((await result(await rpc('set_next_role_cover_letters',{jobs:[{...replacement,revision:record.revision,replace:true}]},token))).results[0].outcome,'conflict');
 assert.equal((await result(await rpc('set_next_role_cover_letters',{jobs:[{...replacement,replace:true}]},token))).updated,1);
 assert.equal((await result(await rpc('set_next_role_cover_letters',{jobs:[{id:imported.id,revision:imported.revision,coverLetter:' '}]},token))).error,'Invalid arguments');
 assert.equal((await result(await rpc('add_next_role_jobs',{jobs:[{...job,coverLetter:'Do not overwrite'}]},token))).existing,1);
 const newLetterJob={...job,company:'New with letter',source:'https://example.test/new-letter',coverLetter:letter};
 assert.equal((await result(await rpc('add_next_role_jobs',{jobs:[newLetterJob]},token))).added,1);
 const newRecord=(await result(await rpc('list_next_role_jobs',{query:'New with letter'},token))).jobs[0];assert.equal(newRecord.coverLetter,letter);assert.equal(newRecord.status,'To apply');assert.equal((await req('/api/records',{method:'DELETE',cookie:ac,body:newRecord})).status,200);
 if(mode!=='local SQLite'){
 const data=crypto.getRandomValues(new Uint8Array(65536));const payload=Buffer.concat(Array.from({length:18},()=>Buffer.from(data)));const form=new FormData();form.append('file',new File([payload],'large.pdf'));const upload=await req('/api/files',{method:'POST',cookie:ac,body:form});assert.equal(upload.status,200);const largeKey=(await upload.json()).key;const download=await req('/api/files?key='+encodeURIComponent(largeKey),{cookie:ac});assert.deepEqual(Buffer.from(await download.arrayBuffer()),payload);
 }
 await stop();await start();const afterRestart=(await req('/api/records',{cookie:ac}).then(r=>r.json())).records;assert.equal(afterRestart.length,2);assert.equal(afterRestart.find(r=>r.id===record.id).coverLetter,'A new draft');assert.equal((await req('/api/records',{cookie:bc}).then(r=>r.json())).records.length,0);assert.equal(await req('/api/files?key='+encodeURIComponent(key),{cookie:ac}).then(r=>r.text()),'private CV');
 assert.equal((await req('/api/auth/revoke-token',{method:'POST',cookie:ac})).status,200);assert.equal((await rpc('list_next_role_jobs',{},token)).status,401);assert.equal((await req('/api/auth/assistant-status',{cookie:ac}).then(r=>r.json())).active,false);
 assert.equal((await req('/api/auth/logout',{method:'POST',cookie:ac})).status,200);assert.equal((await req('/api/records',{cookie:ac})).status,401);const login=await req('/api/auth/login',{method:'POST',body:{email:au.email,password:'Long-test-password-123'}});assert.equal(login.status,200);assert.equal((await req('/api/auth/me',{cookie:cookie(login)}).then(r=>r.json())).user.userId,au.userId);
 }finally{await stop();await rm(dir,{recursive:true,force:true});await close()}});
