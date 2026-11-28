'use strict';
const assert=require('node:assert/strict');const sharp=require('sharp');const {processImage,identity,authProxy,photoProof}=require('../lib/replies.cjs');
function hasGpsIfd(b){const off=b.subarray(0,6).toString()==='Exif\0\0'?6:0;const le=b.toString('ascii',off,off+2)==='II';const u16=i=>le?b.readUInt16LE(i):b.readUInt16BE(i);const u32=i=>le?b.readUInt32LE(i):b.readUInt32BE(i);const start=off+u32(off+4);for(let i=0;i<u16(start);i++)if(u16(start+2+i*12)===0x8825)return true;return false;}
(async()=>{
 await assert.rejects(()=>identity({headers:{}}),e=>e.status===401);
 await assert.rejects(()=>identity({headers:{authorization:'Bearer not-a-jwt'}}),e=>e.status===401);
 await assert.rejects(()=>processImage(Buffer.from('<svg onload="alert(1)"/>')),e=>e.status===415);
 const input=await sharp({create:{width:2200,height:1700,channels:3,background:'#3498ab'}}).withExif({IFD0:{Artist:'TASK03 synthetic fixture'},IFD3:{GPSLatitudeRef:'N',GPSLatitude:'31/1 12/1 0/1',GPSLongitudeRef:'E',GPSLongitude:'121/1 30/1 0/1'}}).png().toBuffer();const before=await sharp(input).metadata();assert(before.exif);assert(hasGpsIfd(before.exif),'fixture must contain actual GPS IFD, not just generic EXIF');const output=await processImage(input);const m=await sharp(output).metadata();assert.equal(m.format,'jpeg');assert(m.width<=1600&&m.height<=1600);assert(output.length<=614400);assert.equal(m.exif,undefined);
 const proof=photoProof('a'.repeat(64),'u','p','b'.repeat(64),123);assert.equal(proof.length,64);assert.notEqual(proof,photoProof('a'.repeat(64),'u','other','b'.repeat(64),123));
 await assert.rejects(()=>authProxy({url:'/supabase/rest/v1/rpc/evil',method:'POST',headers:{}},{},'/rest/v1/rpc/evil'),e=>e.status===404);
 await assert.rejects(()=>authProxy({url:'/supabase/auth/v1/admin/users',method:'GET',headers:{}},{},'/auth/v1/admin/users'),e=>e.status===404);
 console.log('PASS: no anonymous token fallback; image decode/type rejection; resize/JPEG/EXIF stripping; closed Auth proxy allowlist. Synthetic images, not real phone evidence.');
})().catch(e=>{console.error(e);process.exitCode=1;});
