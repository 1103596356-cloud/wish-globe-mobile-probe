import {sendAliyun} from './aliyun.mjs';
const json=(status,message)=>new Response(JSON.stringify(status===200?{}:{error:{http_code:status,message}}),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
export const phoneHash=async phone=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(phone)))).map(b=>b.toString(16).padStart(2,'0')).join('');

export function createHandler({env,verify,send=sendAliyun,log=()=>{}}) {
  // Best effort within one isolate only. Auth/provider rate limits remain mandatory.
  const handled=new Map();
  return async request=>{
    if(request.method!=='POST')return json(405,'POST required');
    const secret=env('SEND_SMS_HOOK_SECRET');
    if(!secret)return json(503,'SMS hook is not configured');
    if(Number(request.headers.get('content-length'))>20000)return json(413,'Payload too large');
    const raw=await request.text();if(raw.length>20000)return json(413,'Payload too large');
    let event;
    try{event=await verify(raw,Object.fromEntries(request.headers),secret);}catch{return json(401,'Invalid hook signature');}
    const hookId=request.headers.get('webhook-id')||'';
    if(!/^[A-Za-z0-9_-]{1,200}$/.test(hookId))return json(400,'Invalid hook identifier');
    const number=String(event?.user?.phone||'');
    const phone=number.startsWith('+')?number:'+'+number;
    if(!/^\+861[3-9]\d{9}$/.test(phone)||!/^\d{6}$/.test(event?.sms?.otp||''))return json(400,'Unsupported SMS payload');
    if(env('MVP_SMS_SEND_ENABLED')!=='true')return json(503,'Real SMS sending is not enabled');
    const hashes=(env('SMS_ALLOWED_PHONE_SHA256')||'').split(',').map(s=>s.trim()).filter(s=>/^[a-f0-9]{64}$/.test(s));
    if(!hashes.length)return json(503,'Test recipients are not configured');
    if(!hashes.includes(await phoneHash(phone)))return json(403,'Recipient is outside the test scope');
    const config={accessKeyId:env('ALIYUN_ACCESS_KEY_ID'),accessKeySecret:env('ALIYUN_ACCESS_KEY_SECRET'),securityToken:env('ALIYUN_SECURITY_TOKEN'),signName:env('ALIYUN_PNVS_SIGN_NAME'),templateCode:env('ALIYUN_PNVS_TEMPLATE_CODE')};
    if(!config.accessKeyId||!config.accessKeySecret||!config.signName||!config.templateCode)return json(503,'SMS provider configuration is incomplete');
    const now=Date.now();for(const [key,value] of handled)if(value.expires<now)handled.delete(key);
    if(handled.has(hookId)){const result=await handled.get(hookId).promise;return json(result.status,result.message);}
    if(handled.size>=2000)return json(429,'SMS safety limit reached');
    let resolve;
    const promise=new Promise(done=>{resolve=done;});
    handled.set(hookId,{promise,expires:now+600000});
    let outcome={status:502,message:'SMS provider request failed; do not retry immediately'};
    const started=Date.now();
    try {
      const result=await send({phone,otp:event.sms.otp,hookId,config});
      // Deliberately exclude full payload, phone, OTP, provider message and credentials.
      log({event:result.deferred?'sms_queued':result.accepted?'provider_accepted':'provider_rejected',provider:'aliyun-pnvs',hook_id:hookId,http_status:result.httpStatus,code:result.code,request_id:result.requestId,elapsed_ms:Date.now()-started});
      if(result.accepted)outcome={status:200,message:''};
      else if(['FREQUENCY_FAIL','BUSINESS_LIMIT_CONTROL'].includes(result.code))outcome={status:429,message:'SMS sending rate limit reached'};
    }catch(error){
      // Error messages/causes can contain request data; only allowlisted classes leave memory.
      const kind=['TimeoutError','AbortError','TypeError','ProviderResponseFormatError'].includes(error?.name)?error.name:'OtherError';
      log({event:'provider_request_failure',provider:'aliyun-pnvs',hook_id:hookId,error_kind:kind,elapsed_ms:Date.now()-started});
    }
    finally{resolve(outcome);}
    return json(outcome.status,outcome.message);
  };
}
