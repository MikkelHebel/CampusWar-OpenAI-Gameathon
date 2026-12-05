// Local-only anonymous sessions stand in for the identity set by ChatGPT Sites.
import '../build.mjs';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {localDB} from './local-db.js';
const {default:worker}=await import('../dist/server/index.js');
const DB=localDB(new URL('../dist/preview.sqlite',import.meta.url).pathname);
const args=process.argv.slice(2);
const port=Number(args.includes('--port')?args[args.indexOf('--port')+1]:(process.env.PORT||4173));
http.createServer(async(req,res)=>{
 try{
  const headers=new Headers();for(const key of ['origin','content-type'])if(req.headers[key])headers.set(key,req.headers[key]);
  let id=req.headers.cookie?.match(/(?:^|; )campus_preview=([a-f0-9-]{36})(?:;|$)/)?.[1];if(!id){id=randomUUID();res.setHeader('Set-Cookie','campus_preview='+id+'; HttpOnly; SameSite=Lax; Path=/');}
  // The loopback preview already supplies an identity. Sites handles login when hosted.
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/signin-with-chatgpt') {
    const returnTo = url.searchParams.get('return_to');
    const destination = ['/clans', '/?world=classic'].includes(returnTo) ? returnTo : '/';
    res.writeHead(303, { Location: destination }).end();
    return;
  }
  headers.set('oai-authenticated-user-id',id);headers.set('oai-authenticated-user-full-name','Player '+id.slice(0,4));
  let body; if(req.method==='POST'){const parts=[];for await(const chunk of req)parts.push(chunk);body=Buffer.concat(parts);}
  const request=new Request('http://'+req.headers.host+req.url,{method:req.method,headers,body});
  const r=await worker.fetch(request,{DB});res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
 }catch(e){console.error(e);res.writeHead(500).end();}
}).listen(port,'127.0.0.1',()=>console.log('CampusWar preview at http://localhost:'+port));
