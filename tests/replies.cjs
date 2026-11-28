'use strict';
const assert=require('node:assert/strict');const sharp=require('sharp');const {processImage,identity,authProxy}=require('../lib/replies.cjs');
(async()=>{
 await assert.rejects(()=>identity({headers:{}}),e=>e.status===401);
 await assert.rejects(()=>identity({headers:{authorization:'Bearer not-a-jwt'}}),e=>e.status===401);
 await assert.rejects(()=>processImage(Buffer.from('<svg onload="alert(1)"/>')),e=>e.status===415);
 const input=await sharp({create:{width:2200,height:1700,channels:3,background:'#3498ab'}}).withExif({IFD0:{Artist:'TASK03 synthetic fixture'}}).png().toBuffer();const output=await processImage(input);const m=await sharp(output).metadata();assert.equal(m.format,'jpeg');assert(m.width<=1600&&m.height<=1600);assert(output.length<=614400);assert.equal(m.exif,undefined);
 await assert.rejects(()=>authProxy({url:'/supabase/rest/v1/rpc/evil',method:'POST',headers:{}},{},'/rest/v1/rpc/evil'),e=>e.status===404);
 await assert.rejects(()=>authProxy({url:'/supabase/auth/v1/admin/users',method:'GET',headers:{}},{},'/auth/v1/admin/users'),e=>e.status===404);
 console.log('PASS: no anonymous token fallback; image decode/type rejection; resize/JPEG/EXIF stripping; closed Auth proxy allowlist. Synthetic images, not real phone evidence.');
})().catch(e=>{console.error(e);process.exitCode=1;});
