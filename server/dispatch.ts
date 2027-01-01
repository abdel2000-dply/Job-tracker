import { context } from './runtime.ts';
import { authenticate, auth, json } from './auth.ts';
import * as records from '../app/api/records/route.ts';
import * as imports from '../app/api/imports/route.ts';
import * as files from '../app/api/files/route.ts';
import * as mcp from '../app/mcp/route.ts';

export async function dispatch(request:Request, origin:URL, ip:string):Promise<Response> {
 const {pathname:path}=new URL(request.url);
 const method=request.method;
 if(path==='/health')return json({ok:true});
 const user=await authenticate(request,path==='/mcp');
 return context.run(user,async()=>{
  if(path.startsWith('/api/auth/'))return auth(request,path,ip,origin.protocol==='https:',user);
  if(path!=='/mcp'&&!user)return json({error:'Sign in required'},401);
  const received=request.headers.get('origin');
  if(!['GET','HEAD'].includes(method)&&path!=='/mcp'&&received!==origin.origin)return json({error:'Invalid origin'},403);
  if(path==='/mcp'&&received!==null&&received!==origin.origin)return json({error:'Invalid origin'},403);
  const route:any=path==='/api/records'?records:path==='/api/files'?files:path==='/api/imports'?imports:path==='/mcp'?mcp:null;
  return route?.[method]?route[method](request):json({error:'Not found'},404);
 });
}
