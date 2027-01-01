import { env, getChatGPTUser } from '../../../server/runtime.ts';
import { canonicalSource, sameSource, sourceId } from '../../../server/job-identity.ts';
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(){
 const user=await getChatGPTUser(); if(!user)return reply({error:'Please sign in to load your workspace.'},401);
 const result=await env.DB!.prepare('SELECT id, kind, data, revision FROM records WHERE user_id = ? ORDER BY updated_at DESC').bind(user.userId).all();
 return reply({records:result.results.map((r:any)=>({...JSON.parse(r.data),id:r.id,kind:r.kind,revision:r.revision}))});
}
export async function POST(req:Request){
 const user=await getChatGPTUser();if(!user)return reply({error:'Please sign in again.'},401);
 if(req.headers.get('origin') && new URL(req.url).origin!==req.headers.get('origin'))return reply({error:'Invalid origin'},403);
 const item:any=await req.json(); let {id,kind,revision=0,...data}=item;
 if(typeof id!=='string'||id.length>100||!['application','material','profile'].includes(kind)||JSON.stringify(data).length>200000)return reply({error:'Invalid record.'},400);
 if(kind==='application'&&(typeof data.company!=='string'||typeof data.role!=='string'||!data.company.trim()||!data.role.trim()))return reply({error:'Company and role are required.'},400);
 if(data.source&&!/^https?:\/\//i.test(data.source))return reply({error:'Use an http or https source link.'},400);
 const now=new Date().toISOString();
 if(revision===0){
  if(kind==='application'&&data.source){
   const sourceKey=canonicalSource(data.source);if(!sourceKey)return reply({error:'Use a valid listing URL without credentials.'},400);
   const existing=await env.DB!.prepare('SELECT id, data FROM records WHERE user_id = ? AND kind = ? ORDER BY updated_at DESC').bind(user.userId,'application').all();
   const match=existing.results.find((row:any)=>sameSource(JSON.parse(row.data).source,data.source));
   if(match)return reply({error:'This listing is already in your workspace. Open the existing job to update it.',duplicateId:match.id},409);
   id=await sourceId(user.userId,sourceKey);
  }
  const r=await env.DB!.prepare('INSERT OR IGNORE INTO records (id,user_id,kind,data,revision,updated_at) VALUES (?,?,?,?,1,?)').bind(id,user.userId,kind,JSON.stringify(data),now).run();
  if(!r.meta.changes)return reply({error:'This record or listing already exists. Reload before trying again.'},409);
 }else{
  const r=await env.DB!.prepare('UPDATE records SET data=?, revision=revision+1, updated_at=? WHERE id=? AND user_id=? AND revision=? AND kind=?').bind(JSON.stringify(data),now,id,user.userId,revision,kind).run();
  if(!r.meta.changes)return reply({error:'This record changed on another device. Reload before trying again.'},409);
 }
 return reply({...data,id,kind,revision:revision+1});
}
export async function DELETE(req:Request){
 const user=await getChatGPTUser();if(!user)return reply({error:'Please sign in again.'},401);
 if(req.headers.get('origin') && new URL(req.url).origin!==req.headers.get('origin'))return reply({error:'Invalid origin'},403);
 const {id,revision}=await req.json() as {id:string;revision:number};
 const result=await env.DB!.prepare('DELETE FROM records WHERE id=? AND user_id=? AND revision=?').bind(id,user.userId,revision).run();
 return result.meta.changes?reply({ok:true}):reply({error:'Record changed. Reload before deleting.'},409);
}
