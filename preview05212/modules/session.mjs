import {createAuthFetch,createMvpClient} from '/client/mvp-client.mjs';

const config=window.MVP_BACKEND_TEST;
const authFetch=createAuthFetch({supabaseUrl:config.supabaseUrl});
function combinedSignal(signals){
  const valid=signals.filter(Boolean);if(!valid.length)return undefined;
  if(typeof AbortSignal.any==='function')return AbortSignal.any(valid);
  const controller=new AbortController();for(const signal of valid){if(signal.aborted){controller.abort(signal.reason);break;}signal.addEventListener('abort',()=>controller.abort(signal.reason),{once:true});}return controller.signal;
}
async function authTransport(input,options={}){
  const destination=new URL(typeof input==='string'?input:input.url);
  const isUser=destination.pathname==='/auth/v1/user';
  const response=await authFetch(input,{...options,signal:combinedSignal([options.signal,AbortSignal.timeout(isUser?12000:30000)])});
  if(response.ok)return response;
  let payload;try{payload=await response.clone().json();}catch{return response;}
  if(payload?.error&&typeof payload.error==='object'&&payload.error.code){
    return new Response(JSON.stringify({code:payload.error.code,message:payload.error.message,error_code:payload.error.code,msg:payload.error.message}),{status:response.status,headers:{'Content-Type':'application/json','x-supabase-api-version':'2024-01-01'}});
  }
  return response;
}
export const supabase=window.supabase.createClient(config.supabaseUrl,config.publishableKey,{
  auth:{storageKey:'mowink-h5-05212-auth',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false},global:{fetch:authTransport}
});
const getSession=async()=>{const result=await supabase.auth.getSession();if(result.error)throw result.error;return result.data.session;};
export const api=createMvpClient({getSession});
let controller=new AbortController();
export function beginRouteRequests(){controller.abort(new DOMException('Route superseded','AbortError'));controller=new AbortController();return controller.signal;}
function scopedClient(signal){return createMvpClient({getSession,fetcher:(input,options)=>fetch(input,{...options,signal:combinedSignal([options.signal,signal,AbortSignal.timeout(15000)])})});}
export const read=(route,{privateData=true,shared=false}={})=>(shared?scopedClient(null):scopedClient(controller.signal)).request(route,{authenticated:privateData});
export const send=(route,body)=>api.request(route,{method:'POST',body});
export const update=(route,body)=>api.request(route,{method:'PATCH',body});
export const remove=route=>api.request(route,{method:'DELETE'});

let verified=null,verification=null;
export function invalidateIdentity(){verified=null;verification=null;}
supabase.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'||event==='TOKEN_REFRESHED'||event==='USER_UPDATED'||event==='SIGNED_IN')invalidateIdentity();});
export async function currentUser({force=false}={}){
  const session=await getSession();if(!session){invalidateIdentity();return null;}
  const token=session.access_token;
  if(!force&&verified?.token===token&&verified.until>Date.now())return verified.user;
  if(!force&&verification?.token===token)return verification.promise;
  const check=supabase.auth.getUser(token).then(({data,error})=>{
    if(error){if([401,403].includes(error.status))return null;throw error;}
    if(!data.user?.phone_confirmed_at||data.user.is_anonymous)return null;
    const user=data.user;verified={token,user,until:Math.min(Date.now()+60000,(session.expires_at||0)*1000)};return user;
  });
  verification={token,promise:check};try{return await check;}finally{if(verification?.promise===check)verification=null;}
}
