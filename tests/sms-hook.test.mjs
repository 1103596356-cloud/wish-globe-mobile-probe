// Offline contract/security tests only. Never contact a carrier or create Auth users.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomInt,createHmac} from 'node:crypto';
import {createHandler,phoneHash} from '../supabase/functions/send-sms-cn/handler.mjs';
import {sendAliyun,signRpc} from '../supabase/functions/send-sms-cn/aliyun.mjs';
import {Webhook} from '../supabase/functions/send-sms-cn/vendor/standardwebhooks.mjs';
const secret=randomBytes(32).toString('base64');
const number='+86'+'13'+'0'.repeat(9); // Offline payload, never sent to any service.
const otp=String(randomInt(100000,1000000));
const body=JSON.stringify({user:{id:crypto.randomUUID(),phone:number.slice(1)},sms:{otp}});
const wh=new Webhook(secret);
const settings={SEND_SMS_HOOK_SECRET:'v1,whsec_'+secret,MVP_SMS_SEND_ENABLED:'true',SMS_ALLOWED_PHONE_SHA256:await phoneHash(number),ALIYUN_ACCESS_KEY_ID:'offline-id',ALIYUN_ACCESS_KEY_SECRET:'offline-secret',ALIYUN_PNVS_SIGN_NAME:'离线契约测试',ALIYUN_PNVS_TEMPLATE_CODE:'offline-template'};
const verify=(raw,headers,key)=>new Webhook(key.replace(/^v1,whsec_/, '')).verify(raw,headers);
function req({signed=true,id=crypto.randomUUID(),payload=body,when=new Date()}={}){
  const headers={'webhook-id':id,'webhook-timestamp':String(Math.floor(when.getTime()/1000))};
  if(signed)headers['webhook-signature']=wh.sign(id,when,payload);
  return new Request('https://offline.invalid/hook',{method:'POST',headers,body:payload});
}
test('Unsigned, tampered and expired hooks cannot trigger provider calls',async()=>{
  let calls=0;const handler=createHandler({env:k=>settings[k],verify,send:()=>{calls++;throw Error();}});
  assert.equal((await handler(req({signed:false}))).status,401);
  assert.equal((await handler(req({when:new Date(Date.now()-600000)}))).status,401);
  const changed=req();assert.equal((await handler(new Request(changed.url,{method:'POST',headers:changed.headers,body:body+' '}))).status,401);
  assert.equal(calls,0);
});
test('Missing secrets, disabled sending and missing recipient list fail closed',async()=>{
  for(const override of [{SEND_SMS_HOOK_SECRET:''},{MVP_SMS_SEND_ENABLED:'false'},{SMS_ALLOWED_PHONE_SHA256:''},{ALIYUN_ACCESS_KEY_SECRET:''}]){
    let calls=0;const config={...settings,...override};const handler=createHandler({env:k=>config[k],verify,send:()=>{calls++;}});
    assert.equal((await handler(req())).status,503);assert.equal(calls,0);
  }
});
test('A non-allowlisted or non-mainland recipient is rejected',async()=>{
  const handler=createHandler({env:k=>k==='SMS_ALLOWED_PHONE_SHA256'?'a'.repeat(64):settings[k],verify});
  assert.equal((await handler(req())).status,403);
  assert.equal((await handler(req({payload:JSON.stringify({user:{phone:'+12025550199'},sms:{otp}})}))).status,400);
});
test('Valid signed payload forwards the Supabase OTP once; logs have no phone/OTP/key',async()=>{
  let calls=0;const logs=[];
  const handler=createHandler({env:k=>settings[k],verify,log:e=>logs.push(e),send:async args=>{calls++;assert.equal(args.phone,number);assert.equal(args.otp,otp);return {accepted:true,code:'OK',requestId:crypto.randomUUID(),httpStatus:200};}});
  const id=crypto.randomUUID();const [a,b]=await Promise.all([handler(req({id})),handler(req({id}))]);
  assert.equal(a.status,200);assert.equal(b.status,200);assert.equal(calls,1);
  const result=JSON.stringify(logs);for(const item of [number,number.slice(3),otp,settings.ALIYUN_ACCESS_KEY_SECRET])assert.ok(!result.includes(item));
  assert.equal(logs[0].event,'provider_accepted'); // Not handset delivery.
});
test('Provider rejection and frequency errors remain failures',async()=>{
  for(const [code,status] of [['BALANCE_NOT_ENOUGH',502],['FREQUENCY_FAIL',429]]){
    const handler=createHandler({env:k=>settings[k],verify,send:async()=>({accepted:false,code,httpStatus:200})});
    assert.equal((await handler(req())).status,status);
  }
});
test('Provider transport uses direct Supabase code and rejects HTTP 200 with business error',async()=>{
  let params;
  const args={phone:number,otp,hookId:crypto.randomUUID(),config:{accessKeyId:'offline-id',accessKeySecret:'offline-secret',signName:'离线契约测试',templateCode:'offline-template'},fetcher:async(url,options)=>{assert.equal(url,'https://dypnsapi.aliyuncs.com/');params=options.body;return Response.json({Code:'BALANCE_NOT_ENOUGH',Success:false});}};
  assert.equal((await sendAliyun(args)).accepted,false);
  assert.deepEqual(JSON.parse(params.get('TemplateParam')),{code:otp,min:'5'});
  assert.equal(params.get('ReturnVerifyCode'),'false');assert.equal(params.get('AutoRetry'),'0');assert.equal(params.get('Interval'),'60');
});
test('RPC signing agrees with independent Node HMAC for frozen canonical input',async()=>{
  const params={Action:'SendSmsVerifyCode',SignName:'中文 空格+*',Version:'2017-05-25'};
  const canonical='Action=SendSmsVerifyCode&SignName=%E4%B8%AD%E6%96%87%20%E7%A9%BA%E6%A0%BC%2B%2A&Version=2017-05-25';
  const expected=createHmac('sha1','offline-secret&').update('POST&%2F&'+encodeURIComponent(canonical)).digest('base64');
  assert.equal(await signRpc(params,'offline-secret'),expected);
});
test('Failed calls are not automatically repeated and diagnostics exclude arbitrary error data',async()=>{
  for(const name of ['TimeoutError','ProviderResponseFormatError',number+otp]){
    let calls=0;const logs=[];
    const handler=createHandler({env:k=>settings[k],verify,log:e=>logs.push(e),send:async()=>{calls++;throw Object.assign(new Error(number+otp+settings.ALIYUN_ACCESS_KEY_SECRET),{name});}});
    const id=crypto.randomUUID();assert.equal((await handler(req({id}))).status,502);assert.equal((await handler(req({id}))).status,502);assert.equal(calls,1);
    assert.equal(logs[0].event,'provider_request_failure');assert.equal(logs[0].error_kind,name===number+otp?'OtherError':name);
    assert.ok(Number.isFinite(logs[0].elapsed_ms));for(const value of [number,otp,settings.ALIYUN_ACCESS_KEY_SECRET])assert.ok(!JSON.stringify(logs).includes(value));
  }
});
test('Non-JSON upstream response is diagnosed separately, without logging or retrying it',async()=>{
  let calls=0;
  await assert.rejects(()=>sendAliyun({phone:number,otp,hookId:crypto.randomUUID(),config:{accessKeyId:'offline-id',accessKeySecret:'offline-secret',signName:'test',templateCode:'test'},fetcher:async(_url,options)=>{calls++;assert.ok(options.signal instanceof AbortSignal);return new Response('<html>'+number+otp+'</html>',{status:502});}}),e=>e.name==='ProviderResponseFormatError'&&!e.message.includes(number));
  assert.equal(calls,1);
});
