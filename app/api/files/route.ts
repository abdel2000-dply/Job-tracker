import { env, getChatGPTUser } from '../../../server/runtime.ts';
export async function POST(req:Request){
 const user=await getChatGPTUser();if(!user)return Response.json({error:'Please sign in again.'},{status:401});
 if(req.headers.get('origin') && new URL(req.url).origin!==req.headers.get('origin'))return Response.json({error:'Invalid origin'},{status:403});
 const form=await req.formData();const file=form.get('file');
 if(!(file instanceof File)||file.size>10*1024*1024)return Response.json({error:'Choose a file under 10 MB.'},{status:400});
 if(!/\.(pdf|docx|txt|md)$/i.test(file.name))return Response.json({error:'Use PDF, DOCX, TXT, or Markdown.'},{status:400});
 const key=`${encodeURIComponent(user.userId)}/${crypto.randomUUID()}`;
 await env.BUCKET!.put(key,await file.arrayBuffer(),{httpMetadata:{contentType:'application/octet-stream'},customMetadata:{name:file.name}});
 return Response.json({key,name:file.name});
}
export async function GET(req:Request){
 const user=await getChatGPTUser();if(!user)return new Response('Sign in required',{status:401});
 const key=new URL(req.url).searchParams.get('key')||'';
 if(!key.startsWith(`${encodeURIComponent(user.userId)}/`))return new Response('Not found',{status:404});
 const file=await env.BUCKET!.get(key);if(!file)return new Response('Not found',{status:404});
 return new Response(file.body,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(file.customMetadata?.name||'document')}`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
