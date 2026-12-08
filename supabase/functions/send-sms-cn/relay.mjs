// Private key is derived in memory from the existing server hook secret with a distinct HKDF domain.
// Only the verification public key is deployed to Render. No Alibaba secret leaves Supabase.
import {createPrivateKey,createPublicKey,sign,createHash} from 'node:crypto';
import {Buffer} from 'node:buffer';
const enc=new TextEncoder();
export async function relayKey(secret){
 const material=await crypto.subtle.importKey('raw',enc.encode(secret),'HKDF',false,['deriveBits']);
 const seed=await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt:enc.encode('wish-globe-sms-relay-v1'),info:enc.encode('ed25519-signing-key')},material,256);
 return createPrivateKey({key:Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),Buffer.from(seed)]),format:'der',type:'pkcs8'});
}
export function relayPublicKey(key){return createPublicKey(key).export({type:'spki',format:'pem'});}
export const relayCanonical=(at,id,body)=>['sms-relay-v1','POST','dypnsapi.aliyuncs.com',at,id,createHash('sha256').update(body).digest('hex')].join('|');
export function relayFetcher(key,fetcher=fetch){
 return async(url,opts)=>{
  if(url!=='https://dypnsapi.aliyuncs.com/'||opts.method!=='POST'||!(opts.body instanceof URLSearchParams))throw Error('INVALID_RELAY_TARGET');
  const body=opts.body.toString(),id=opts.body.get('OutId'),at=String(Date.now());
  if(!/^[A-Za-z0-9_-]{1,200}$/.test(id||''))throw Error('INVALID_RELAY_ID');
  const signature=sign(null,Buffer.from(relayCanonical(at,id,body)),key).toString('base64');
  const response=await fetcher('https://wish-globe-public-read.onrender.com/internal/sms-relay',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','x-sms-at':at,'x-sms-id':id,'x-sms-signature':signature},body,signal:opts.signal});
  if(response.status===504)throw Object.assign(Error('SMS relay transport timed out'),{name:'TimeoutError'});
  return response;
 };
}
