import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { context } from './runtime.ts';
import { authenticate, auth, json } from './auth.ts';
import * as records from '../app/api/records/route.ts';
import * as files from '../app/api/files/route.ts';
import * as mcp from '../app/mcp/route.ts';
const port=Number(process.env.PORT||3000);
const origin=new URL(process.env.PUBLIC_URL||process.env.RENDER_EXTERNAL_URL||`http://localhost:${port}`);
if(process.env.NODE_ENV==='production'&&origin.protocol!=='https:')throw Error('Set PUBLIC_URL to your public HTTPS origin.');
const root=resolve('dist');
const types:Record<string,string>={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.woff2':'font/woff2'};
const server=createServer(async (incoming,out)=>{
 try{
  const url=new URL(incoming.url||'/',origin);if(url.origin!==origin.origin){out.writeHead(400).end();return;}
  const method=incoming.method||'GET';const headers=new Headers();for(const [k,v] of Object.entries(incoming.headers))if(v!==undefined)headers.set(k,Array.isArray(v)?v.join(', '):v);
  const path=url.pathname;let response:Response;
  if(path==='/health')response=json({ok:true});
  else if(path.startsWith('/api/')||path==='/mcp'){
   const max=path==='/api/files'?11*1024*1024:400000;const chunks:Buffer[]=[];let size=0;
   if(!['GET','HEAD'].includes(method)){for await(const chunk of incoming){size+=chunk.length;if(size>max){out.writeHead(413).end('Request too large');return;}chunks.push(chunk);}}
   const request=new Request(url,{method,headers,...(!['GET','HEAD'].includes(method)?{body:Buffer.concat(chunks)}:{})});
   const user=await authenticate(request,path==='/mcp');
   response=await context.run(user,async()=>{
    if(path.startsWith('/api/auth/'))return auth(request,path,incoming.socket.remoteAddress||'unknown',origin.protocol==='https:',user);
    if(path!=='/mcp'&&!user)return json({error:'Sign in required'},401);
    if(!['GET','HEAD'].includes(method)&&path!=='/mcp'&&headers.get('origin')!==origin.origin)return json({error:'Invalid origin'},403);
    if(path==='/mcp'&&headers.has('origin')&&headers.get('origin')!==origin.origin)return json({error:'Invalid origin'},403);
    const route:any=path==='/api/records'?records:path==='/api/files'?files:path==='/mcp'?mcp:null;
    return route?.[method]?route[method](request):json({error:'Not found'},404);
   });
  } else if(['GET','HEAD'].includes(method)){
   const candidate=resolve(root,'.'+decodeURIComponent(path));if(candidate!==root&&!candidate.startsWith(root+sep)){out.writeHead(403).end();return;}
   let file=candidate;try{if(!(await stat(file)).isFile())file=resolve(root,'index.html')}catch{file=resolve(root,'index.html')}
   response=new Response(await readFile(file),{headers:{'Content-Type':types[extname(file)]||'application/octet-stream','Cache-Control':file.includes(`${sep}assets${sep}`)?'public, max-age=31536000, immutable':'no-cache'}});
  }else response=json({error:'Not found'},404);
  out.statusCode=response.status;response.headers.forEach((v,k)=>out.setHeader(k,v));out.setHeader('X-Content-Type-Options','nosniff');out.setHeader('Referrer-Policy','same-origin');out.setHeader('X-Frame-Options','DENY');out.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");if(origin.protocol==='https:')out.setHeader('Strict-Transport-Security','max-age=31536000');
  out.end(method==='HEAD'?undefined:Buffer.from(await response.arrayBuffer()));
 }catch(e){if(!out.headersSent){out.writeHead(400,{'Content-Type':'application/json','Cache-Control':'no-store'});out.end(JSON.stringify({error:'Unable to process request.'}));}else out.end();}
});
server.listen(port,'0.0.0.0',()=>console.log(`Next Role listening on ${port}`));
