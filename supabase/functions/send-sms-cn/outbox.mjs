// Auth keeps generating/verifying OTPs. This module only transports encrypted jobs.
import {sendAliyun} from './aliyun.mjs';
const enc=new TextEncoder();
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b)));
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
export const safeKind=e=>['TimeoutError','AbortError','TypeError','ProviderResponseFormatError','OperationError'].includes(e?.name)?e.name:'OtherError';
export async function payloadKey(secret){
 const k=await crypto.subtle.importKey('raw',enc.encode(secret),'HKDF',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:enc.encode('wish-globe-sms-outbox-v1'),info:enc.encode('encrypted-delivery-payload')},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function sealPayload(key,id,payload){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 return {iv:b64(iv),cipher:b64(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(id)},key,enc.encode(JSON.stringify(payload))))};
}
export async function openPayload(key,id,iv,cipher){
 return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv),additionalData:enc.encode(id)},key,unb64(cipher))));
}
export function createOutbox({env,fetcher=fetch,send=sendAliyun,waitUntil,log=()=>{}}){
 let key;
 const service=()=>env('SUPABASE_SERVICE_ROLE_KEY');
 const secret=()=>env('SEND_SMS_HOOK_SECRET');
 async function rpc(name,data){
  const token=service();if(!token||!env('SUPABASE_URL'))throw Error('SMS_QUEUE_NOT_CONFIGURED');
  const r=await fetcher(env('SUPABASE_URL')+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:token,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(1800)});
  if(!r.ok)throw Error('SMS_QUEUE_RPC_FAILED');
  return r.json();
 }
 async function getKey(){if(!secret())throw Error('SMS_QUEUE_KEY_MISSING');return key??=await payloadKey(secret());}
 function config(){return {accessKeyId:env('ALIYUN_ACCESS_KEY_ID'),accessKeySecret:env('ALIYUN_ACCESS_KEY_SECRET'),securityToken:env('ALIYUN_SECURITY_TOKEN'),signName:env('ALIYUN_PNVS_SIGN_NAME'),templateCode:env('ALIYUN_PNVS_TEMPLATE_CODE')};}
 async function deliver(id,wakeToken){
  let job;try{job=await rpc('mvp_sms_claim',{p_id:id,...(wakeToken?{p_token:wakeToken}:{})});}catch{log({event:'sms_claim_failed',job_id:id});return;}
  if(!job)return;const t=Date.now();let outcome='uncertain',code='',requestId=null,kind='';
  try{
   const data=await openPayload(await getKey(),job.id,job.iv,job.cipher);
   if(data.kind==='diagnostic'){
    outcome='diagnostic_ok';code='NO_SMS_DIAGNOSTIC';
   }else{
    if(data.kind!=='sms'||!/^\+861[3-9]\d{9}$/.test(data.phone||'')||!/^\d{6}$/.test(data.otp||'')||data.hookId!==job.hook_id)throw Error('INVALID_ENCRYPTED_JOB');
    // Recheck switches and scope immediately before the one permitted provider attempt.
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(data.phone)))).map(b=>b.toString(16).padStart(2,'0')).join('');
    if(env('MVP_SMS_SEND_ENABLED')!=='true'||!(env('SMS_ALLOWED_PHONE_SHA256')||'').split(',').map(x=>x.trim()).includes(hash)){
     outcome='rejected';code='SCOPE_OR_SWITCH_BLOCKED';
    }else{
     const r=await send({phone:data.phone,otp:data.otp,hookId:data.hookId,config:config(),timeoutMs:20000});
     outcome=r.accepted?'provider_accepted':'rejected';code=r.code;requestId=r.requestId;
    }
   }
  }catch(e){kind=safeKind(e);}
  const ms=Date.now()-t;
  // No payloads, credentials, upstream bodies or exception messages in logs.
  log({event:'sms_delivery_result',job_id:id,outcome,provider_code:code,provider_request_id:requestId,error_kind:kind,elapsed_ms:ms});
  try{await rpc('mvp_sms_finish',{p_id:id,p_outcome:outcome,p_code:code,p_request_id:requestId,p_error_kind:kind,p_elapsed_ms:ms});}catch{log({event:'sms_result_persist_failed',job_id:id});}
 }
 async function enqueuePayload(hookId,payload){
  if(typeof waitUntil!=='function')throw Error('SMS_BACKGROUND_UNAVAILABLE');
  const id=crypto.randomUUID(),sealed=await sealPayload(await getKey(),id,payload);
  const job=await rpc('mvp_sms_enqueue',{p_id:id,p_hook_id:hookId,p_iv:sealed.iv,p_cipher:sealed.cipher});
  if(job.status==='queued')waitUntil(deliver(job.id).catch(()=>log({event:'sms_background_failed',job_id:job.id})));
  return job;
 }
 return {
  async enqueue({phone,otp,hookId}){
   const job=await enqueuePayload(hookId,{kind:'sms',phone,otp,hookId});
   return {accepted:true,deferred:true,code:'QUEUED',requestId:job.id,httpStatus:202};
  },
  deliver,
  // Server-only diagnostic. Contains no phone/OTP; never calls the provider.
  async readiness(){return enqueuePayload('diagnostic-'+crypto.randomUUID(),{kind:'diagnostic'});},
  async worker(req){
   // A one-job nonce is validated atomically by the DB claim. Never forward an admin key through pg_net.
   const token=req.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
   if(!token)return new Response('{}',{status:401,headers:{'Content-Type':'application/json'}});
   let id;try{id=(await req.json()).job_id;}catch{}
   if(req.method!=='POST'||!/^[a-f0-9-]{36}$/.test(id||''))return new Response('{}',{status:400,headers:{'Content-Type':'application/json'}});
   await deliver(id,token);return new Response('{}',{headers:{'Content-Type':'application/json'}});
  }
 };
}
