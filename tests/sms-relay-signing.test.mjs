import test from 'node:test';import assert from 'node:assert/strict';import {randomBytes,verify} from 'node:crypto';
import {relayKey,relayPublicKey,relayFetcher,relayCanonical} from '../supabase/functions/send-sms-cn/relay.mjs';
test('Dedicated signing derivation is stable and relay payload is bound to body/id/time',async()=>{
 const secret=randomBytes(32).toString('base64'),a=await relayKey(secret),b=await relayKey(secret);
 assert.equal(relayPublicKey(a),relayPublicKey(b));const p=new URLSearchParams({OutId:crypto.randomUUID(),Action:'SendSmsVerifyCode'});
 const send=relayFetcher(a,async(url,opts)=>{assert.equal(url,'https://wish-globe-public-read.onrender.com/internal/sms-relay');const h=opts.headers;assert(verify(null,Buffer.from(relayCanonical(h['x-sms-at'],h['x-sms-id'],opts.body)),relayPublicKey(a),Buffer.from(h['x-sms-signature'],'base64')));assert(!verify(null,Buffer.from(relayCanonical(h['x-sms-at'],h['x-sms-id'],opts.body+'x')),relayPublicKey(a),Buffer.from(h['x-sms-signature'],'base64')));assert(!JSON.stringify(h).includes(secret));return Response.json({Code:'OK'});});
 await send('https://dypnsapi.aliyuncs.com/',{method:'POST',body:p,signal:AbortSignal.timeout(1000)});
 await assert.rejects(()=>send('https://other.invalid/',{method:'POST',body:p}));
});
test('Relay timeout preserves an uncertain provider outcome',async()=>{
 const key=await relayKey(randomBytes(32).toString('base64'));
 await assert.rejects(()=>relayFetcher(key,async()=>new Response('{}',{status:504}))('https://dypnsapi.aliyuncs.com/',{method:'POST',body:new URLSearchParams({OutId:crypto.randomUUID()})}),e=>e.name==='TimeoutError');
});
