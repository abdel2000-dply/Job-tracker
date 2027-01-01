import { dispatch } from '../server/dispatch.ts';

function reply(error:string,status:number) {
 return Response.json({error},{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}
export default {
 async fetch(request:Request):Promise<Response> {
  try {
   const url=new URL(request.url);
   const origin=new URL(process.env.PUBLIC_URL||url.origin);
   if(origin.protocol!=='https:'&&process.env.NODE_ENV==='production')return reply('HTTPS required',400);
   if(url.origin!==origin.origin)return reply('Invalid request origin',403);
   // Rewrites may preserve the original path or provide a route through the query.
   const route=url.pathname==='/api/index'||url.pathname==='/api/index.ts'||url.pathname==='/api'
      ? url.searchParams.get('_route') : url.pathname;
   if(!route||!(route==='/health'||route==='/mcp'||route==='/api/records'||route==='/api/files'||route==='/api/imports'||route.startsWith('/api/auth/')))return reply('Not found',404);
   url.pathname=route;url.searchParams.delete('_route');
   const limit=route==='/api/files'?4*1024*1024+64*1024:400000;
   const method=request.method;
   let body:ArrayBuffer|undefined;
   if(!['GET','HEAD'].includes(method)) {
    if(Number(request.headers.get('content-length')||0)>limit)return reply('Request too large',413);
    body=await request.arrayBuffer();
    if(body.byteLength>limit)return reply('Request too large',413);
   }
   const response=await dispatch(new Request(url,{method,headers:request.headers,...(body!==undefined?{body}:{})}),origin,request.headers.get('x-vercel-forwarded-for')?.split(',')[0]||'unknown');
   const headers=new Headers(response.headers);
   headers.set('Cache-Control','private, no-store');
   headers.set('X-Content-Type-Options','nosniff');
   return new Response(response.body,{status:response.status,headers});
  }catch{return reply('Unable to process request.',400);}
 }
};
