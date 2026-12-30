import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import handler from '../api/index.ts';
const port=Number(process.env.PORT),base=new URL(process.env.PUBLIC_URL);
createServer(async(req,res)=>{
 const url=new URL(req.url,base);
 if(url.pathname==='/'){res.writeHead(200,{'Content-Type':'text/html'}).end(await readFile('dist/index.html'));return}
 const route=url.pathname;url.pathname='/api/index';url.searchParams.set('_route',route);
 const chunks=[];for await(const x of req)chunks.push(x);
 const method=req.method;
 const response=await handler.fetch(new Request(url,{method,headers:req.headers,...(!['GET','HEAD'].includes(method)?{body:Buffer.concat(chunks)}:{})}));
 res.writeHead(response.status,Object.fromEntries(response.headers)).end(Buffer.from(await response.arrayBuffer()));
}).listen(port,'127.0.0.1');
