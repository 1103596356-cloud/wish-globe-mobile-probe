import {createAuthFetch,createMvpClient} from '/client/mvp-client.mjs';

const config=window.MVP_BACKEND_TEST;
const authFetch=createAuthFetch({supabaseUrl:config.supabaseUrl});
async function authTransport(input, options) {
  const response=await authFetch(input,options);
  if(response.ok)return response;
  let payload;
  try{payload=await response.clone().json();}catch{return response;}
  if(payload?.error && typeof payload.error==='object' && payload.error.code){
    return new Response(JSON.stringify({code:payload.error.code,message:payload.error.message,error_code:payload.error.code,msg:payload.error.message}),{status:response.status,headers:{'Content-Type':'application/json','x-supabase-api-version':'2024-01-01'}});
  }
  return response;
}
export const supabase=window.supabase.createClient(config.supabaseUrl,config.publishableKey,{
  auth:{storageKey:'mowink-h5-052-auth',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false},
  global:{fetch:authTransport}
});
export const api=createMvpClient({getSession:async()=> (await supabase.auth.getSession()).data.session});
export const read=(route,{privateData=true}={})=>api.request(route,{authenticated:privateData});
export const send=(route,body)=>api.request(route,{method:'POST',body});
export const update=(route,body)=>api.request(route,{method:'PATCH',body});
export const remove=route=>api.request(route,{method:'DELETE'});

export async function currentUser(){
  const session=(await supabase.auth.getSession()).data.session;
  if(!session)return null;
  const {data,error}=await supabase.auth.getUser(session.access_token);
  if(error||!data.user?.phone_confirmed_at||data.user.is_anonymous)return null;
  return data.user;
}
