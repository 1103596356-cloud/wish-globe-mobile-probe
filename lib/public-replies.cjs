'use strict';
const crypto=require('node:crypto');const {BASE,KEY,identity,fail,createData,body,only,uuid}=require('./v1-data.cjs');
const BUCKET='task03-reply-photos';let busy=false;
const PROCESSOR_VERSION=2;
async function processPublicImage(input,policy){
 const sharp=require('sharp');if(!['no_people','consented','blur_all'].includes(policy))throw fail(400,'INVALID_PUBLIC_POLICY');
 if(!Buffer.isBuffer(input)||!input.length)throw fail(415,'INVALID_PUBLIC_IMAGE');
 if(input.length>12*1024*1024)throw fail(413,'PUBLIC_IMAGE_TOO_LARGE');
 try{
  const options={limitInputPixels:40000000,failOn:'warning',animated:false};
  const source=await sharp(input,options).metadata();
  if(!['jpeg','png','webp'].includes(source.format)||source.pages>1||!source.width||!source.height||source.width*source.height>40000000)throw fail(415,'INVALID_PUBLIC_IMAGE');
  let b=await sharp(input,options).rotate().resize(1280,1280,{fit:'inside',withoutEnlargement:true}).flatten({background:'#fff'}).jpeg({quality:80}).toBuffer();
  if(policy==='blur_all'){
   const m=await sharp(b).metadata();
   if(Math.min(m.width,m.height)<128||Math.max(m.width,m.height)/Math.min(m.width,m.height)>4)throw fail(422,'PUBLIC_PRIVACY_UNSAFE');
   // A 16x16 mosaic still retains large glyphs and low-frequency identity cues.
   // Strict full-frame redaction removes all spatial structure. Materialize the
   // reduction before starting the independent nearest-neighbour enlargement.
   const tiny=await sharp(b).resize(1,1,{fit:'fill'}).png().toBuffer();
   b=await sharp(tiny).resize(m.width,m.height,{fit:'fill',kernel:'nearest'}).jpeg({quality:75,chromaSubsampling:'4:4:4'}).toBuffer();
   const {data,info}=await sharp(b).raw().toBuffer({resolveWithObject:true});
   if(info.width!==m.width||info.height!==m.height)throw fail(422,'PUBLIC_PRIVACY_UNSAFE');
   const lo=Array(info.channels).fill(255),hi=Array(info.channels).fill(0);
   for(let i=0;i<data.length;i++){const c=i%info.channels;lo[c]=Math.min(lo[c],data[i]);hi[c]=Math.max(hi[c],data[i]);}
   if(hi.some((v,c)=>v-lo[c]>1))throw fail(422,'PUBLIC_PRIVACY_UNSAFE');
  }
  if(b.length>614400)throw fail(413,'PUBLIC_IMAGE_TOO_LARGE');
  const result=await sharp(b).metadata();if(result.format!=='jpeg'||result.exif||result.iptc||result.xmp)throw fail(422,'PUBLIC_PRIVACY_UNSAFE');
  return b;
 }catch(e){if(e.status)throw e;throw fail(415,'INVALID_PUBLIC_IMAGE');}
}
function proof(key,uid,p,sha,bytes){return crypto.createHmac('sha256',key).update(['public-reply-v2',PROCESSOR_VERSION,uid,p.reply_id,p.id,sha,bytes,p.people_policy].join('|')).digest('hex');}
function createPublic({fetcher=fetch,identify=identity,key=()=>process.env.TASK03_PHOTO_ATTESTATION_KEY}={}){const {rpc}=createData(fetcher);
 async function storage(path,{token,method='GET',bytes}={}){const r=await fetcher(BASE+'/storage/v1/object/'+(method==='GET'?'': '')+BUCKET+'/'+path,{method,headers:{apikey:KEY,Authorization:'Bearer '+(token||KEY),...(bytes?{'Content-Type':'image/jpeg','x-upsert':'false'}:{})},...(bytes?{body:bytes}:{}),signal:AbortSignal.timeout(20000),redirect:'error'});if(!r.ok)throw fail(r.status===401||r.status===403||r.status===404?404:502,'PUBLIC_MEDIA_UNAVAILABLE');return r;}
 return {async publish(req,replyId){const {id:uid,token}=await identify(req),d=await body(req);only(d,['request_id','people_policy','rights_confirmed']);if(!uuid(d.request_id||'')||d.rights_confirmed!==true||!['no_people','consented','blur_all'].includes(d.people_policy))throw fail(400,'PUBLIC_CONSENT_REQUIRED');const secret=key();if(!/^[a-f0-9]{64}$/.test(secret||''))throw fail(503,'PHOTO_PROCESSOR_NOT_READY');if(busy)throw fail(429,'PUBLIC_PROCESSOR_BUSY');busy=true;try{
  const p=await rpc('mvp_prepare_publication',{p_reply_id:replyId,p_request_id:d.request_id,p_people_policy:d.people_policy,p_rights_confirmed:true},token);
  if(p.state==='published'){if(p.trusted_processor_version!==PROCESSOR_VERSION)throw fail(409,'PUBLICATION_PROCESSOR_OUTDATED');return {publication_id:p.id,state:p.state,published_at:p.published_at};}
  const reply=await rpc('task04_mailbox_reply',{p_reply_id:replyId},token);const meta=await fetcher(BASE+'/rest/v1/photos?select=id,object_path&id=eq.'+reply.photo_id,{headers:{apikey:KEY,Authorization:'Bearer '+token},signal:AbortSignal.timeout(20000)});if(!meta.ok)throw fail(502,'PHOTO_SOURCE_UNAVAILABLE');const ph=(await meta.json())[0];if(!ph)throw fail(404,'PHOTO_SOURCE_UNAVAILABLE');
  const source=await storage(ph.object_path,{token});let b;try{b=await processPublicImage(Buffer.from(await source.arrayBuffer()),p.people_policy);}catch(e){
   // A deterministic privacy/format failure is never an authorization to publish.
   // Revert intent to private and revoke the reserved publication; keep original.
   if([413,415,422].includes(e.status)){await rpc('mvp_reply_visibility',{p_reply_id:replyId,p_visibility:'private'},token);await fetcher(BASE+'/storage/v1/object/'+BUCKET,{method:'DELETE',headers:{apikey:KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({prefixes:[p.object_path]}),signal:AbortSignal.timeout(20000)}).catch(()=>null);}
   throw e;
  }
  try{await storage(p.object_path,{method:'POST',token,bytes:b});}catch(e){const existing=await storage(p.object_path,{token}).catch(()=>null);if(!existing||!Buffer.from(await existing.arrayBuffer()).equals(b))throw e;}
  const actual=Buffer.from(await(await storage(p.object_path,{token})).arrayBuffer());if(!actual.equals(b))throw fail(409,'PUBLIC_MEDIA_BYTES_MISMATCH');const sha=crypto.createHash('sha256').update(actual).digest('hex');return await rpc('mvp_confirm_publication',{p_id:p.id,p_sha256:sha,p_bytes:actual.length,p_proof:proof(secret,uid,p,sha,actual.length)},token);
 }finally{busy=false;}},
 async own(req,replyId){const {token}=await identify(req);const p=await rpc('mvp_own_publication',{p_reply_id:replyId},token);return p?{publication_id:p.id,state:p.state,people_policy:p.people_policy,published_at:p.published_at}:null;},
 async revoke(req,replyId){const {token}=await identify(req);const p=await rpc('mvp_own_publication',{p_reply_id:replyId},token);if(!p)return {state:'not_published',storage_cleanup:true};const d=await rpc('mvp_revoke_publication',{p_id:p.id},token);let cleanup=false;try{const r=await fetcher(BASE+'/storage/v1/object/'+BUCKET,{method:'DELETE',headers:{apikey:KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({prefixes:[p.object_path]}),signal:AbortSignal.timeout(20000)});cleanup=r.ok;}catch{}return {...d,storage_cleanup:cleanup};},
 async media(req,res,pubId){const p=await rpc('mvp_publication_media',{p_id:pubId});if(p.processor_version!==PROCESSOR_VERSION||!/^public-derivatives\/[a-f0-9-]{36}\.jpg$/.test(p.object_path))throw fail(404,'PUBLICATION_NOT_PUBLIC');const response=await fetcher(BASE+'/functions/v1/public-reply-media?id='+encodeURIComponent(pubId),{signal:AbortSignal.timeout(30000),redirect:'error'});if(!response.ok)throw fail(response.status===404?404:502,'PUBLIC_MEDIA_UNAVAILABLE');const b=Buffer.from(await response.arrayBuffer());if(b.length!==p.bytes||crypto.createHash('sha256').update(b).digest('hex')!==p.sha256)throw fail(502,'PUBLIC_MEDIA_BYTES_MISMATCH');res.setHeader('Content-Type','image/jpeg');res.setHeader('Cache-Control','no-store');res.setHeader('Content-Disposition','inline; filename="public-reply.jpg"');return res.end(b);}
 };
}
module.exports={createPublic,processPublicImage,proof,PROCESSOR_VERSION};
