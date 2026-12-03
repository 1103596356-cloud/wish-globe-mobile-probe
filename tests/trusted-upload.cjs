'use strict';
// Isolated API-handler test: synthetic Auth/Storage transport, actual sharp/HMAC.
// Never counts as a real account, cloud upload, or phone acceptance.
const assert=require('node:assert/strict'),sharp=require('sharp'),{Readable}=require('node:stream');
const {handle,photoProof}=require('../lib/replies.cjs');
(async()=>{
 const uid='03000000-0000-4000-8000-000000000302',id='03000000-0000-4000-8000-000000000305',path=uid+'/'+id+'.jpg';
 const gps=await sharp({create:{width:900,height:700,channels:3,background:'#2388a4'}}).withExif({IFD3:{GPSLatitudeRef:'N',GPSLatitude:'31/1 12/1 0/1',GPSLongitudeRef:'E',GPSLongitude:'121/1 30/1 0/1'}}).jpeg().toBuffer();
 assert((await sharp(gps).metadata()).exif);
 const original=global.fetch,oldKey=process.env.TASK03_PHOTO_ATTESTATION_KEY;process.env.TASK03_PHOTO_ATTESTATION_KEY='a'.repeat(64);
 let object=null,confirm=0,attack=false,removed=false;
 global.fetch=async(url,opts={})=>{
 const p=new URL(url).pathname; const json=d=>new Response(JSON.stringify(d),{status:200,headers:{'Content-Type':'application/json'}});
 if(p==='/rest/v1/rpc/mvp_session_check')return json({valid:true});
 if(p==='/auth/v1/user')return json({id:uid,phone_confirmed_at:'2026-01-01T00:00:00Z'});
 if(p==='/rest/v1/photos')return json([{id,object_path:path,status:'pending',uploader_id:uid}]);
 if(p.includes('/storage/v1/object/')&&opts.method==='POST'){object=Buffer.from(opts.body);return json({});}
 if(p.includes('/storage/v1/object/authenticated/'))return new Response(attack?gps:object,{status:200});
 if(p==='/rest/v1/rpc/task03_confirm_processed_photo'){
 const b=JSON.parse(opts.body);assert.equal(b.p_proof,photoProof('a'.repeat(64),uid,id,b.p_sha256,b.p_bytes));confirm++;return json({photo_id:id,bytes:b.p_bytes,sha256:b.p_sha256,processed:true});}
 if(p==='/rest/v1/rpc/task03_cancel_photo'){const b=JSON.parse(opts.body);return json(b.p_finish?{removed:true}:{object_path:path,status:'deleting'});}
 if(p==='/storage/v1/object/task03-reply-photos'&&opts.method==='DELETE'){object=null;removed=true;return json([]);}
 throw Error('unexpected test transport path '+p);
 };
 const req=()=>Object.assign(Readable.from([gps]),{method:'POST',headers:{authorization:'Bearer '+ 'a'.repeat(80)}});
 const res=()=>({json(d){this.data=d;}});
 try{
 const r=res();await handle(req(),r,'/api/photos/'+id+'/upload');assert(r.data.processed);assert.equal(confirm,1);assert(!(await sharp(object).metadata()).exif);assert.equal(r.data.bytes,object.length);
 attack=true;confirm=0;await assert.rejects(()=>handle(req(),res(),'/api/photos/'+id+'/upload'),e=>e.code==='PHOTO_STORAGE_BYTES_MISMATCH');assert.equal(confirm,0,'mismatching cloud bytes must never receive proof');
 await handle({method:'DELETE',headers:{authorization:'Bearer '+'a'.repeat(80)}},res(),'/api/photos/'+id);assert(removed&&object===null);
 console.log('PASS isolated handler: GPS input -> clean JPEG -> readback -> proof; raced unprocessed bytes rejected; failed unbound file cleanup. NOT real cloud/two-user evidence.');
 }finally{global.fetch=original;if(oldKey===undefined)delete process.env.TASK03_PHOTO_ATTESTATION_KEY;else process.env.TASK03_PHOTO_ATTESTATION_KEY=oldKey;}
})().catch(e=>{console.error(e);process.exitCode=1;});
