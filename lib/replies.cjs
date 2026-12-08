'use strict';
const {uuid}=require('./cloud.cjs');
const {countCodePoints}=require('../client/rules.mjs');
const {presentReply}=require('./reply-presentation.cjs');
const crypto=require('node:crypto');
const BASE='https://fpxihvyjajswouvztwwa.supabase.co';
const KEY='sb_publishable_mn8s2l4JBy4F7MjzFH9nkw_C8VJMQMo';
const BUCKET='task03-reply-photos';
let processing=0;
const fail=(status,code)=>Object.assign(new Error(code),{status,code});
async function upstream(path,{token,method='GET',body,headers={},raw=false}={}){
 const h={apikey:KEY,...headers};if(token)h.Authorization='Bearer '+token;
 if(body!==undefined&&!Buffer.isBuffer(body)){h['Content-Type']='application/json';body=JSON.stringify(body);}
 const r=await fetch(BASE+path,{method,headers:h,body,redirect:'error',signal:AbortSignal.timeout(20000)});
 if(raw&&r.ok)return r;
 const data=await r.json().catch(()=>({}));
 if(!r.ok){const codes=['WISH_NOT_RECEIVING','REPLY_LIMIT_REACHED','PHOTO_NOT_OWN_PENDING','PHOTO_UPLOAD_REQUIRED','REQUEST_CONFLICT','PHOTO_BOUND_OR_NOT_OWN','PHOTO_HOURLY_LIMIT','STORAGE_DELETE_REQUIRED','SELF_REPLY_FORBIDDEN','REPLY_TOO_FREQUENT','PHOTO_PROCESSING_UNVERIFIED','PHOTO_PROCESSING_PROOF_INVALID'];const code=codes.find(c=>String(data.message||'').includes(c))||'UPSTREAM_'+r.status;const status=code==='REPLY_TOO_FREQUENT'||code==='PHOTO_HOURLY_LIMIT'?429:code==='REQUEST_CONFLICT'?409:r.status>=500?502:([401,403].includes(r.status)?r.status:400);throw fail(status,r.status>=500&&code.startsWith('UPSTREAM_')?'UPSTREAM_UNAVAILABLE':code);}
 return data;
}
async function identity(req){
 const auth=req.headers.authorization||'';if(!/^Bearer [A-Za-z0-9_.-]{60,8192}$/.test(auth))throw fail(401,'LOGIN_REQUIRED');
 const token=auth.slice(7);let user;try{user=await upstream('/auth/v1/user',{token});}catch(e){if([401,403].includes(e.status))throw fail(401,'AUTH_SESSION_INVALID');throw e;}
 if(!uuid(user.id||'')||user.is_anonymous||!user.phone_confirmed_at)throw fail(403,'REAL_PHONE_LOGIN_REQUIRED');
 try{const check=await upstream('/rest/v1/rpc/mvp_session_check',{method:'POST',token,body:{}});if(check.valid!==true)throw fail(401,'AUTH_SESSION_INVALID');}catch(e){if([401,403].includes(e.status))throw fail(401,'AUTH_SESSION_INVALID');throw e;}
 return {id:user.id,token};
}
async function body(req,max=16384){let size=0;const chunks=[];for await(const c of req){size+=c.length;if(size>max)throw fail(413,'FILE_TOO_LARGE');chunks.push(c);}return Buffer.concat(chunks);}
async function json(req){try{return JSON.parse((await body(req)).toString());}catch(e){if(e.status)throw e;throw fail(400,'INVALID_JSON');}}
const rpc=(name,args,token)=>upstream('/rest/v1/rpc/'+name,{method:'POST',body:args,token});
async function processImage(input){
 const sharp=require('sharp');sharp.concurrency(1);sharp.cache({memory:16,items:20,files:0});let metadata;try{metadata=await sharp(input,{limitInputPixels:40000000,failOn:'warning',animated:false}).metadata();}catch{throw fail(415,'INVALID_IMAGE');}
 if(!['jpeg','png','webp'].includes(metadata.format)||metadata.pages>1)throw fail(415,'UNSUPPORTED_IMAGE');
 // Default sharp output strips EXIF/GPS. Rotate from EXIF before metadata removal.
 for(const quality of [82,65,45]){const b=await sharp(input,{limitInputPixels:40000000,failOn:'warning'}).rotate().resize(1600,1600,{fit:'inside',withoutEnlargement:true}).flatten({background:'#ffffff'}).jpeg({quality}).toBuffer();if(b.length<=614400)return b;}
 throw fail(413,'COMPRESSED_IMAGE_TOO_LARGE');
}
async function cleanup(id,token){
 const p=await rpc('task03_cancel_photo',{p_photo_id:id,p_finish:false},token);if(p.removed)return p;
 await upstream('/storage/v1/object/'+BUCKET,{method:'DELETE',token,body:{prefixes:[p.object_path]}});
 return rpc('task03_cancel_photo',{p_photo_id:id,p_finish:true},token);
}
async function handle(req,res,path){
 const {token,id:uid}=await identity(req);
 if(path==='/api/replies'&&req.method==='GET'){
  const q=new URL(req.url,'https://local.invalid').searchParams;const wish=q.get('wish');if(!uuid(wish||'')||[...q.keys()].some(k=>k!=='wish'))throw fail(400,'INVALID_WISH');
  const data=await rpc('mvp_private_replies',{p_wish_id:wish,p_limit:50,p_before:null,p_before_id:null},token);return res.json({rows:data.map(presentReply)});
 }
 if(path==='/api/replies'&&req.method==='POST'){
  const d=await json(req);if(!d||typeof d!=='object'||Array.isArray(d)||!uuid(d.wish_id||'')||!uuid(d.photo_id||'')||!uuid(d.request_id||'')||typeof d.text!=='string'||countCodePoints(d.text)>1000||!/^\d{4}-\d{2}-\d{2}$/.test(d.taken_on||'')||!['private','public_authorized'].includes(d.visibility)||Object.keys(d).some(k=>!['wish_id','photo_id','request_id','text','taken_on','visibility'].includes(k)))throw fail(400,'INVALID_REPLY');
  const data=await rpc('task03_submit_reply',{p_wish_id:d.wish_id,p_photo_id:d.photo_id,p_text:d.text,p_taken_on:d.taken_on,p_visibility:d.visibility,p_request_id:d.request_id},token);return res.json({reply:presentReply(data)});
 }
 if(path==='/api/photos/prepare'&&req.method==='POST'){
  const d=await json(req);if(!d||typeof d!=='object'||Array.isArray(d)||!uuid(d.wish_id||'')||!uuid(d.request_id||'')||Object.keys(d).some(k=>!['wish_id','request_id'].includes(k)))throw fail(400,'INVALID_PHOTO');
  return res.json({photo:await rpc('task03_prepare_photo',{p_wish_id:d.wish_id,p_request_id:d.request_id},token)});
 }
 if(path==='/api/photos/pending'&&req.method==='GET')return res.json({rows:await upstream('/rest/v1/photos?select=id,status,created_at&or=(status.in.(pending,deleting),wish_id.is.null)&order=created_at.asc&limit=50',{token})});
 const m=path.match(/^\/api\/photos\/([a-f0-9-]{36})(\/upload)?$/);if(m&&uuid(m[1])){
  const id=m[1];
  if(req.method==='DELETE'&&!m[2])return res.json(await cleanup(id,token));
  const rows=await upstream('/rest/v1/photos?select=id,object_path,status,uploader_id&id=eq.'+id,{token});const p=rows[0];if(!p)throw fail(404,'PHOTO_NOT_FOUND');
  if(req.method==='POST'&&m[2]){
   if(p.uploader_id!==uid)throw fail(403,'PHOTO_NOT_OWN_PENDING');
   const signingKey=process.env.TASK03_PHOTO_ATTESTATION_KEY;
   if(!/^[a-f0-9]{64}$/.test(signingKey||''))throw fail(503,'PHOTO_PROCESSOR_NOT_READY');
   if(p.status!=='pending')throw fail(409,'PHOTO_ALREADY_BOUND');
   if(processing>=1)throw fail(429,'UPLOAD_BUSY_RETRY_LATER');
   processing++;try{
   const input=await body(req,12*1024*1024);const b=await processImage(input);
   try{await upstream('/storage/v1/object/'+BUCKET+'/'+p.object_path,{method:'POST',token,body:b,headers:{'Content-Type':'image/jpeg','x-upsert':'false'}});}catch(e){
    // Immutable object retry: only succeed when uploaded bytes are identical.
    const old=await upstream('/storage/v1/object/authenticated/'+BUCKET+'/'+p.object_path,{token,raw:true}).catch(()=>null);
    if(!old||!Buffer.from(await old.arrayBuffer()).equals(b))throw e;
   }
   // Mandatory read-back prevents pre-upload/race attacks: the proof binds only
   // the exact clean bytes currently stored at this immutable object path.
   const stored=await upstream('/storage/v1/object/authenticated/'+BUCKET+'/'+p.object_path,{token,raw:true});
   const actual=Buffer.from(await stored.arrayBuffer());
   if(!actual.equals(b))throw fail(409,'PHOTO_STORAGE_BYTES_MISMATCH');
   const sha256=crypto.createHash('sha256').update(actual).digest('hex');
   const proof=photoProof(signingKey,uid,id,sha256,actual.length);
   const verified=await rpc('task03_confirm_processed_photo',{p_photo_id:id,p_sha256:sha256,p_bytes:actual.length,p_proof:proof},token);
   if(verified.processed!==true)throw fail(502,'PHOTO_PROCESSING_UNVERIFIED');
   return res.json(verified);
   }finally{processing--;}
  }
  if(req.method==='GET'&&!m[2]){
   const r=await upstream('/storage/v1/object/authenticated/'+BUCKET+'/'+p.object_path,{token,raw:true});res.setHeader('Content-Type','image/jpeg');res.setHeader('Content-Disposition','inline; filename="reply-photo.jpg"');return res.end(Buffer.from(await r.arrayBuffer()));
  }
 }
 throw fail(405,'METHOD_NOT_ALLOWED');
}
const authPaths=new Map([['GET /auth/v1/settings',false],['POST /auth/v1/otp',false],['POST /auth/v1/verify',false],['POST /auth/v1/token',false],['GET /auth/v1/user',true],['POST /auth/v1/logout',true],['POST /rest/v1/rpc/stage01_probe',true]]);
async function authProxy(req,res,path){
 const u=new URL(req.url,'https://local.invalid');const key=req.method+' '+path;const needsAuth=authPaths.get(key);
 const probe=/^\/storage\/v1\/object\/(?:authenticated\/)?mvp-connectivity-test(?:\/[a-z0-9-]+\/probe-[a-zA-Z0-9.-]+\.png)?$/.test(path)&&['POST','GET','DELETE'].includes(req.method);
 if(needsAuth===undefined&&!probe)throw fail(404,'PROXY_PATH_DENIED');
 const token=(req.headers.authorization||'').replace(/^Bearer /,'');if((needsAuth||probe)&&!token)throw fail(401,'LOGIN_REQUIRED');
 if(u.search&&!(path==='/auth/v1/token'&&u.search==='?grant_type=refresh_token')&&!(path==='/auth/v1/logout'&&u.search==='?scope=local'))throw fail(400,'QUERY_DENIED');
 const b=['POST','DELETE'].includes(req.method)?await body(req,150000):undefined;
 // Fixed Auth destination; preserve only protocol headers, never log payloads.
 const targetSearch=path==='/auth/v1/logout'&&!u.search?'?scope=local':u.search;
 const r=await fetch(BASE+path+targetSearch,{method:req.method,headers:{apikey:KEY,...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':req.headers['content-type']||'application/json',...(req.headers['x-supabase-api-version']?{'x-supabase-api-version':req.headers['x-supabase-api-version']}: {})},body:b,redirect:'error',signal:AbortSignal.timeout(20000)});
 res.statusCode=r.status;res.setHeader('Content-Type',r.headers.get('content-type')||'application/json');res.end(Buffer.from(await r.arrayBuffer()));
}
function photoProof(key,uid,id,sha,bytes){return crypto.createHmac('sha256',key).update(['task03-photo-v1',uid,id,sha,bytes].join('|')).digest('hex');}
module.exports={handle,authProxy,processImage,identity,body,fail,photoProof};
