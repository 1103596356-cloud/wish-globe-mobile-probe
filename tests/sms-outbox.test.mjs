// Offline only: no real recipient, carrier calls, credentials, or Auth accounts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomInt} from 'node:crypto';
import {createOutbox,payloadKey,sealPayload,openPayload} from '../supabase/functions/send-sms-cn/outbox.mjs';
import {phoneHash} from '../supabase/functions/send-sms-cn/handler.mjs';
const phone='+86'+'13'+'0'.repeat(9),otp=String(randomInt(100000,1000000));
const base={SUPABASE_URL:'https://offline.invalid',SUPABASE_SERVICE_ROLE_KEY:'offline-service',SEND_SMS_HOOK_SECRET:randomBytes(32).toString('base64'),MVP_SMS_SEND_ENABLED:'true',SMS_ALLOWED_PHONE_SHA256:await phoneHash(phone),ALIYUN_ACCESS_KEY_ID:'offline-id',ALIYUN_ACCESS_KEY_SECRET:'offline-secret'};
function harness({send,settings={}}={}){
 const envs={...base,...settings},jobs=new Map(),tasks=[],logs=[];let sends=0,rpcs=0;
 const fetcher=async(url,opts)=>{
  rpcs++;assert.equal(opts.headers.Authorization,'Bearer offline-service');const p=JSON.parse(opts.body);let answer;
  if(url.endsWith('mvp_sms_enqueue')){let j=[...jobs.values()].find(j=>j.hook_id===p.p_hook_id);if(!j){j={id:p.p_id,hook_id:p.p_hook_id,iv:p.p_iv,cipher:p.p_cipher,status:'queued'};jobs.set(j.id,j);}answer={id:j.id,status:j.status};}
  else if(url.endsWith('mvp_sms_claim')){const j=jobs.get(p.p_id);answer=j?.status==='queued'?{...j}:null;if(answer)j.status='processing';}
  else if(url.endsWith('mvp_sms_finish')){const j=jobs.get(p.p_id);Object.assign(j,{status:p.p_outcome,iv:null,cipher:null});answer=true;}
  else throw Error('unexpected RPC');return Response.json(answer);
 };
 const out=createOutbox({env:k=>envs[k],fetcher,waitUntil:p=>tasks.push(p),log:e=>logs.push(e),send:async args=>{sends++;assert.equal(args.phone,phone);assert.equal(args.otp,otp);assert.equal(args.timeoutMs,20000);return send?send(args):{accepted:true,code:'OK',requestId:crypto.randomUUID()};}});
 return {out,jobs,tasks,logs,envs,get sends(){return sends;},get rpcs(){return rpcs;}};
}
test('AES-GCM hides payload and rejects cross-job replay or tampering',async()=>{
 const key=await payloadKey(base.SEND_SMS_HOOK_SECRET),id=crypto.randomUUID(),data={phone,otp};const s=await sealPayload(key,id,data);
 assert.deepEqual(await openPayload(key,id,s.iv,s.cipher),data);assert.ok(!s.cipher.includes(phone));assert.ok(!s.cipher.includes(otp));
 await assert.rejects(()=>openPayload(key,crypto.randomUUID(),s.iv,s.cipher));
 await assert.rejects(()=>openPayload(key,id,s.iv,(s.cipher[0]==='A'?'B':'A')+s.cipher.slice(1)));
});
test('Durable enqueue acknowledgement precedes slow provider; duplicates send once and clear ciphertext',async()=>{
 let done;const gate=new Promise(r=>done=r);const h=harness({send:async()=>{await gate;return {accepted:true,code:'OK',requestId:crypto.randomUUID()};}}),hookId=crypto.randomUUID();
 const a=await h.out.enqueue({phone,otp,hookId});assert.equal(a.deferred,true);assert.equal(a.code,'QUEUED');assert.ok([...h.jobs.values()].some(j=>j.cipher));
 const b=await h.out.enqueue({phone,otp,hookId});assert.equal(b.requestId,a.requestId);done();await Promise.all(h.tasks);assert.equal(h.sends,1);assert.equal(h.jobs.get(a.requestId).status,'provider_accepted');assert.equal(h.jobs.get(a.requestId).cipher,null);
 for(const p of [phone,otp,base.ALIYUN_ACCESS_KEY_SECRET,base.SUPABASE_SERVICE_ROLE_KEY])assert.ok(!JSON.stringify(h.logs).includes(p));
});
test('Provider timeout is persisted as uncertain, never automatically resent',async()=>{
 const h=harness({send:async()=>{throw Object.assign(Error(phone+otp),{name:'TimeoutError'});}});const a=await h.out.enqueue({phone,otp,hookId:crypto.randomUUID()});await Promise.all(h.tasks);await h.out.deliver(a.requestId);assert.equal(h.sends,1);assert.equal(h.jobs.get(a.requestId).status,'uncertain');assert.equal(h.jobs.get(a.requestId).cipher,null);assert.equal(h.logs[0].error_kind,'TimeoutError');
});
test('Worker rechecks live sending switch and rejects anonymous invocation',async()=>{
 const h=harness({settings:{MVP_SMS_SEND_ENABLED:'false'}});const a=await h.out.enqueue({phone,otp,hookId:crypto.randomUUID()});await Promise.all(h.tasks);assert.equal(h.sends,0);assert.equal(h.jobs.get(a.requestId).status,'rejected');
 const before=h.rpcs;assert.equal((await h.out.worker(new Request('https://offline.invalid/worker',{method:'POST',body:'{}'}))).status,401);assert.equal(h.rpcs,before);
});
test('Readiness job traverses encryption/queue/worker without any SMS',async()=>{
 const h=harness();const a=await h.out.readiness();await Promise.all(h.tasks);assert.equal(h.sends,0);assert.equal(h.jobs.get(a.id).status,'diagnostic_ok');assert.equal(h.jobs.get(a.id).cipher,null);
});
