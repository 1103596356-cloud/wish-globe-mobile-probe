'use strict';
const {verify,createHash}=require('node:crypto');const https=require('node:https');
// Verification key only. Its private counterpart never leaves the Supabase runtime.
const PUBLIC_KEY='-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAu0lGaDeIdJfeofqmHYSws0Jvib5zyUUi+fqwhugFmpY=\n-----END PUBLIC KEY-----\n';
const canonical=(at,id,body)=>['sms-relay-v1','POST','dypnsapi.aliyuncs.com',at,id,createHash('sha256').update(body).digest('hex')].join('|');
function postAli(body){return new Promise(resolve=>{
 const started=Date.now();let phase='connect',done=false;
 const finish=v=>{if(done)return;done=true;clearTimeout(timer);resolve({...v,Relay:{phase,elapsed_ms:Date.now()-started}});};
 const req=https.request({hostname:'dypnsapi.aliyuncs.com',path:'/',port:443,method:'POST',family:4,headers:{'Content-Type':'application/x-www-form-urlencoded; charset=utf-8','Content-Length':Buffer.byteLength(body)}},res=>{
  phase='read_body';const chunks=[];let bytes=0;
  res.on('data',b=>{bytes+=b.length;if(bytes>32768)req.destroy(Object.assign(Error('Response limit'),{code:'RESPONSE_LIMIT'}));else chunks.push(b);});
  res.on('error',()=>finish({status:502,Code:'SMS_RELAY_RESPONSE_ERROR',Success:false}));
  res.on('end',()=>{try{const d=JSON.parse(Buffer.concat(chunks).toString('utf8'));finish({status:res.statusCode,Code:String(d.Code||'UNKNOWN').replace(/[^A-Za-z0-9_.-]/g,'').slice(0,80),Success:d.Success===true,RequestId:/^[A-Za-z0-9-]{1,100}$/.test(d.RequestId||'')?d.RequestId:null});}catch{finish({status:502,Code:'SMS_RELAY_NON_JSON',Success:false});}});
 });
 const timer=setTimeout(()=>req.destroy(Object.assign(Error('Upstream deadline'),{code:'UPSTREAM_TIMEOUT'})),15000);
 req.on('socket',s=>{s.once('connect',()=>phase='tls');s.once('secureConnect',()=>phase='write');});req.once('finish',()=>phase='await_headers');
 req.on('error',e=>finish({status:e.code==='UPSTREAM_TIMEOUT'?504:502,Code:'SMS_RELAY_'+String(e.code||'NETWORK_ERROR').replace(/[^A-Za-z0-9_]/g,'').slice(0,50),Success:false}));
 req.end(body);
});}
function createRelay({publicKey=PUBLIC_KEY,upstream=postAli,now=Date.now}={}){
 const seen=new Map();
 return async(req,res)=>{
  const answer=(status,d)=>{res.statusCode=status;res.setHeader('Content-Type','application/json');res.end(JSON.stringify(d));};
  if(req.method!=='POST')return answer(405,{Code:'METHOD_NOT_ALLOWED',Success:false});
  const at=req.headers['x-sms-at'],id=req.headers['x-sms-id'],signature=req.headers['x-sms-signature'];
  if(req.headers.origin||typeof at!=='string'||!/^\d{13}$/.test(at)||Math.abs(now()-Number(at))>120000||typeof id!=='string'||!/^[A-Za-z0-9_-]{1,200}$/.test(id)||typeof signature!=='string'||!/^[A-Za-z0-9+/]{86}==$/.test(signature))return answer(401,{Code:'SMS_RELAY_UNAUTHORIZED',Success:false});
  const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>8192)return answer(413,{Code:'BODY_LIMIT',Success:false});chunks.push(chunk);}const body=Buffer.concat(chunks).toString('utf8');
  let valid=false;try{valid=verify(null,Buffer.from(canonical(at,id,body)),publicKey,Buffer.from(signature,'base64'));}catch{}
  if(!valid)return answer(401,{Code:'SMS_RELAY_UNAUTHORIZED',Success:false});
  const p=new URLSearchParams(body),keys=[...p.keys()];
  const allowed=new Set(['AccessKeyId','Action','Version','Format','SignatureMethod','SignatureVersion','SignatureNonce','Timestamp','RegionId','CountryCode','PhoneNumber','SignName','TemplateCode','TemplateParam','CodeLength','ValidTime','Interval','DuplicatePolicy','ReturnVerifyCode','AutoRetry','OutId','SecurityToken','Signature']);
  if(keys.some(k=>!allowed.has(k))||new Set(keys).size!==keys.length||p.get('Action')!=='SendSmsVerifyCode'||p.get('Version')!=='2017-05-25'||p.get('Format')!=='JSON'||p.get('OutId')!==id)return answer(400,{Code:'INVALID_RELAY_REQUEST',Success:false});
  // A signed no-recipient/no-OTP probe cannot send. Real requests retain Auth's code and safeguards.
  if(p.has('PhoneNumber')||p.has('TemplateParam')){let t;try{t=JSON.parse(p.get('TemplateParam'));}catch{}
   if(!/^1[3-9]\d{9}$/.test(p.get('PhoneNumber')||'')||!/^\d{6}$/.test(t?.code||'')||p.get('CountryCode')!=='86'||p.get('ReturnVerifyCode')!=='false'||p.get('AutoRetry')!=='0')return answer(400,{Code:'INVALID_SMS_PAYLOAD',Success:false});
  }
  for(const [k,v] of seen)if(v.until<now())seen.delete(k);
  const hash=createHash('sha256').update(body).digest('hex');let item=seen.get(id);
  if(item&&item.hash!==hash)return answer(409,{Code:'SMS_RELAY_REQUEST_CONFLICT',Success:false});
  if(!item){if(seen.size>=1000)return answer(429,{Code:'SMS_RELAY_LIMIT',Success:false});const promise=upstream(body);item={hash,promise,until:now()+600000};seen.set(id,item);}
  const result=await item.promise;return answer(result.status,{Code:result.Code,Success:result.Success,RequestId:result.RequestId||null,Relay:result.Relay});
 };
}
module.exports={createRelay,handle:createRelay(),canonical,PUBLIC_KEY};
