'use strict';
// Portable read-only host for the existing test page. No database admin key.
const http=require('node:http');const fs=require('node:fs');const path=require('node:path');
const page=require('./api/page.js');const wishes=require('./api/wishes.js');
process.chdir(__dirname);
const port=Number(process.env.PORT||8080);
if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid PORT');
const files=new Map([['/health.html',['health.html','text/html; charset=utf-8']],['/public.js',['public.js','application/javascript; charset=utf-8']],['/wish-regions.js',['wish-regions.js','application/javascript; charset=utf-8']]]);
const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  res.status=code=>{res.statusCode=code;return res;};
  res.json=body=>{res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(body));};
  try{
    if(req.url.length>2048)return res.status(414).end('URL too long');
    const pathname=new URL(req.url,'https://local.invalid').pathname;
    if(pathname==='/'||pathname==='/api/page')return await page(req,res);
    if(pathname==='/api/wishes')return await wishes(req,res);
    if(files.has(pathname)){
      if(!['GET','HEAD'].includes(req.method)){res.setHeader('Allow','GET, HEAD');return res.status(405).end('Read only');}
      const [name,type]=files.get(pathname);res.setHeader('Content-Type',type);return res.end(req.method==='HEAD'?'':fs.readFileSync(path.join(__dirname,name)));
    }
    res.status(404).end('Not found');
  }catch{if(!res.headersSent)res.status(500).json({error:'REQUEST_FAILED'});else res.end();}
});
server.listen(port,'0.0.0.0',()=>console.log('Read-only test host listening on port '+port));
process.on('SIGTERM',()=>server.close());
