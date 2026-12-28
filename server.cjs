'use strict';
// Existing anonymous wishes route is unchanged. Task03 adds caller-JWT routes only.
const crypto=require('node:crypto');const http=require('node:http');const fs=require('node:fs');const path=require('node:path');
const replies=require('./lib/replies.cjs');
const smsRelay=require('./lib/sms-relay.cjs');
const mailbox=require('./lib/mailbox.cjs');
const v1=require('./lib/v1.cjs');
const page=require('./api/page.js');const wishes=require('./api/wishes.js');
process.chdir(__dirname);
const port=Number(process.env.PORT||8080);
if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid PORT');
const files=new Map([['/health.html',['health.html','text/html; charset=utf-8']],['/public.js',['public.js','application/javascript; charset=utf-8']],['/wish-regions.js',['wish-regions.js','application/javascript; charset=utf-8']]]);
const rates=new Map();
function rate(req,group,limit){const key=group+':'+(req.socket.remoteAddress||'unknown');const now=Date.now();let v=rates.get(key);if(!v||v.until<now){v={n:0,until:now+60000};rates.set(key,v);}if(rates.size>5000)for(const [k,v] of rates)if(v.until<now)rates.delete(k);return ++v.n<=limit;}
for(const f of ['replies.html','replies.js','reply-auth.js','mailbox.html','mailbox.js','mailbox.css','wishes.html','wishes.js','client/rules.mjs','client/mvp-client.mjs'])files.set('/'+f,[f,f.endsWith('.html')?'text/html; charset=utf-8':f.endsWith('.css')?'text/css; charset=utf-8':'application/javascript; charset=utf-8']);
for(const f of ['index.html','config.js','test.js','test.css','vendor/supabase-2.119.0.js'])files.set('/auth/'+f,['auth/'+f,f.endsWith('.html')?'text/html; charset=utf-8':f.endsWith('.css')?'text/css; charset=utf-8':'application/javascript; charset=utf-8']);
const h5Files={
 'index.html':'text/html; charset=utf-8','tokens.css':'text/css; charset=utf-8','styles.css':'text/css; charset=utf-8',
 'app.mjs':'application/javascript; charset=utf-8','globe.mjs':'application/javascript; charset=utf-8',
 'grains.js':'application/javascript; charset=utf-8',
 'fonts/serif.woff2':'font/woff2','fonts/sans.woff2':'font/woff2','fonts/inter.woff2':'font/woff2',
 'fonts/inter-OFL.txt':'text/plain; charset=utf-8','fonts/notosanssc-OFL.txt':'text/plain; charset=utf-8',
 'fonts/notoserifsc-OFL.txt':'text/plain; charset=utf-8'
};
for(const [name,type] of Object.entries(h5Files))files.set('/h5/'+name,['h5/'+name,type]);
files.set('/h5/',['h5/index.html',h5Files['index.html']]);

// The frozen UI candidate has an independent entry point. Register only public frontend files.
const previewTypes=new Map([
 ['.html','text/html; charset=utf-8'],['.mjs','application/javascript; charset=utf-8'],
 ['.css','text/css; charset=utf-8'],['.json','application/json; charset=utf-8'],
 ['.txt','text/plain; charset=utf-8'],['.svg','image/svg+xml'],['.png','image/png'],['.jpeg','image/jpeg'],['.woff2','font/woff2']
]);
function registerPreview(directory){
 for(const entry of fs.readdirSync(path.join(__dirname,directory),{withFileTypes:true})){
  const relative=directory+'/'+entry.name;
  if(entry.isDirectory())registerPreview(relative);
  else if(entry.isFile()&&previewTypes.has(path.extname(relative))){
   if(entry.name==='fixture.html'&&!process.env.FROZEN_VISUAL_FIXTURES)continue;
   files.set('/h5-preview/'+relative.slice('preview/'.length),[relative,previewTypes.get(path.extname(relative))]);
  }
 }
}
registerPreview('preview');
files.set('/h5-preview/',['preview/index.html','text/html; charset=utf-8']);
// Task 05.2 is a separate review route. Shared frozen assets are read-only.
for (const [url,entry] of [...files]) {
  if (url.startsWith('/h5-preview/') && !url.includes('fixture.')) {
    const relative=url.slice('/h5-preview/'.length);
    const candidate='preview052/'+(relative||'index.html');
    files.set('/h5-preview-052/'+relative, fs.existsSync(path.join(__dirname,candidate))?[candidate,entry[1]]:entry);
  }
}
function register052(directory) {
  for (const item of fs.readdirSync(path.join(__dirname,directory), {withFileTypes:true})) {
    const file=directory+'/'+item.name;
    if (item.isDirectory()) register052(file);
    else if (previewTypes.has(path.extname(file))) files.set('/h5-preview-052/'+file.slice('preview052/'.length),[file,previewTypes.get(path.extname(file))]);
  }
}
register052('preview052');
// Phase 1.2 is an independent candidate. Frozen assets and prior previews remain on their original URLs.
function registerMotionPreview(directory, prefix, root = directory) {
  for (const item of fs.readdirSync(path.join(__dirname,directory), {withFileTypes:true})) {
    const file=directory+'/'+item.name;
    if (item.isDirectory()) registerMotionPreview(file,prefix,root);
    else if (previewTypes.has(path.extname(file))) files.set(prefix+file.slice(root.length+1),[file,previewTypes.get(path.extname(file))]);
  }
}
registerMotionPreview('preview05212','/h5-preview-05212/');
files.set('/h5-preview-05212/',['preview05212/index.html','text/html; charset=utf-8']);
registerMotionPreview('preview053','/h5-preview-053/');
files.set('/h5-preview-053/',['preview053/index.html','text/html; charset=utf-8']);
registerMotionPreview('lab054a','/h5-preview-054a/');
files.set('/h5-preview-054a/',['lab054a/index.html','text/html; charset=utf-8']);

const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  res.status=code=>{res.statusCode=code;return res;};
  res.json=body=>{res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(body));};
  try{
    if(req.url.length>2048)return res.status(414).end('URL too long');
    const pathname=new URL(req.url,'https://local.invalid').pathname;
    if(pathname==='/internal/sms-relay'){
      if(!rate(req,'signed-sms-relay',20))return res.status(429).json({Code:'SMS_RELAY_LIMIT',Success:false});
      return await smsRelay.handle(req,res);
    }
    const origin=req.headers.origin;
    const trustedOrigin='https://wish-globe-backend-test-01.slopedclout1.chatgpt.site';
    if(origin===trustedOrigin&&pathname.startsWith('/api/')){res.setHeader('Access-Control-Allow-Origin',trustedOrigin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');res.setHeader('Access-Control-Allow-Methods','GET, POST, DELETE, OPTIONS');if(req.method==='OPTIONS')return res.status(204).end();}
    if(pathname==='/api/v1'||pathname.startsWith('/api/v1/')){
      const deny=(status,code,retryable)=>{const id=crypto.randomUUID();res.setHeader('X-Request-Id',id);return res.status(status).json({data:null,meta:{api_version:'1',request_id:id},error:{code,message:code,request_id:id,retryable}});};
      const allowed=new Set(['https://wish-globe-public-read.onrender.com',...(process.env.FRONTEND_ORIGINS||'').split(',').map(x=>x.trim()).filter(Boolean)]);
      if(origin&&!allowed.has(origin))return deny(403,'ORIGIN_DENIED',false);
      if(origin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type, apikey, x-client-info, x-supabase-api-version');res.setHeader('Access-Control-Allow-Methods','GET, POST, PATCH, DELETE, OPTIONS');res.setHeader('Access-Control-Expose-Headers','X-Request-Id');}
      if(req.method==='OPTIONS')return res.status(204).end();
      if(!rate(req,'api-v1',120))return deny(429,'RATE_LIMIT',true);
      if(pathname==='/api/v1/auth/otp'&&!rate(req,'sms',2))return deny(429,'SMS_RATE_LIMIT',false);
      return await v1.handle(req,res);
    }
    if(pathname.startsWith('/api/mailbox')||pathname.startsWith('/api/photos')||pathname==='/api/replies'||pathname.startsWith('/supabase/')){
      if(!rate(req,'api',60))return res.status(429).json({error:'RATE_LIMIT'});
      if(req.method!=='GET'&&req.headers.origin&&req.headers.origin!==trustedOrigin&&req.headers.origin!=='https://wish-globe-public-read.onrender.com'&&!/^http:\/\/127\.0\.0\.1(?::[0-9]+)?$/.test(req.headers.origin))return res.status(403).json({error:'ORIGIN_DENIED'});
      if(pathname.startsWith('/supabase/')){if(pathname.endsWith('/otp')&&!rate(req,'sms',2))return res.status(429).json({error:'SMS_RATE_LIMIT'});return await replies.authProxy(req,res,pathname.slice(9));}
      if(pathname.startsWith('/api/mailbox'))return await mailbox.handle(req,res,pathname);
      return await replies.handle(req,res,pathname);
    }
    if(pathname==='/'||pathname==='/api/page')return await page(req,res);
    if(pathname==='/api/wishes')return await wishes(req,res);
    if(pathname==='/h5')return res.status(308).setHeader('Location','/h5/').end();
    if(files.has(pathname)){
      if(!['GET','HEAD'].includes(req.method)){res.setHeader('Allow','GET, HEAD');return res.status(405).end('Read only');}
      const [name,type]=files.get(pathname);
      if(name.startsWith('h5/'))res.setHeader('X-Robots-Tag','noindex, nofollow');
      res.setHeader('Content-Type',type);return res.end(req.method==='HEAD'?'':fs.readFileSync(path.join(__dirname,name)));
    }
    res.status(404).end('Not found');
  }catch(e){if(!res.headersSent)res.status(e.status||502).json({error:e.code||'REQUEST_FAILED'});else res.end();}
});
server.requestTimeout=45000;server.headersTimeout=15000;
server.listen(port,'0.0.0.0',()=>console.log('Isolated test host listening on port '+port));
process.on('SIGTERM',()=>server.close());
