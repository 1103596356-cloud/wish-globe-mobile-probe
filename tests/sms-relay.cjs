// Isolated cryptographic/transport mocks only. No provider calls or real recipients.
'use strict';
const assert=require('node:assert/strict');const {Readable}=require('node:stream');const {generateKeyPairSync,sign,createHash,randomUUID}=require('node:crypto');const {createRelay}=require('../lib/sms-relay.cjs');
(async()=>{
 const {privateKey,publicKey}=generateKeyPairSync('ed25519');let calls=0;
 const handler=createRelay({publicKey,upstream:async()=>{calls++;await new Promise(r=>setTimeout(r,5));return {status:400,Code:'MissingPhoneNumber',Success:false,RequestId:randomUUID()};}});
 const id=randomUUID(),at=String(Date.now());
 const params=new URLSearchParams({Action:'SendSmsVerifyCode',Version:'2017-05-25',Format:'JSON',OutId:id,Signature:'offline'});
 const body=params.toString();
 const headers=(text=body,stamp=at)=>({'x-sms-at':stamp,'x-sms-id':id,'x-sms-signature':sign(null,Buffer.from(['sms-relay-v1','POST','dypnsapi.aliyuncs.com',stamp,id,createHash('sha256').update(text).digest('hex')].join('|')),privateKey).toString('base64')});
 const run=async(text=body,h=headers(),method='POST')=>{const req=Object.assign(Readable.from([Buffer.from(text)]),{method,headers:h});const res={statusCode:0,setHeader(){},end(b){this.body=JSON.parse(b);}};await handler(req,res);return res;};
 assert.equal((await run(body,{})).statusCode,401);assert.equal((await run(body,headers(body,String(Date.now()-180000)))).statusCode,401);assert.equal((await run(body+'x',headers())).statusCode,401);assert.equal((await run(body,{...headers(),origin:'https://untrusted.invalid'})).statusCode,401);assert.equal(calls,0);
 const [a,b]=await Promise.all([run(),run()]);assert.equal(a.statusCode,400);assert.equal(a.body.Code,'MissingPhoneNumber');assert.deepEqual(a.body,b.body);assert.equal(calls,1,'duplicate signed requests share one provider attempt');
 const conflict=body+'&CountryCode=86';assert.equal((await run(conflict,headers(conflict))).statusCode,409);assert.equal(calls,1);
 const bad=body.replace('Action=SendSmsVerifyCode','Action=OtherAction');assert.equal((await run(bad,headers(bad))).statusCode,400);assert.equal(calls,1);
 assert.equal((await run(body,headers(),'GET')).statusCode,405);
 console.log('PASS SMS relay: unsigned/stale/tampered/origin denied; fixed target/action; concurrent replay sends once; conflicting replay denied. NO actual SMS.');
})().catch(e=>{console.error(e);process.exitCode=1;});
