import {createAuthFetch,createMvpClient} from '/client/mvp-client.mjs';

const config=window.MVP_BACKEND_TEST;
export const supabase=window.supabase.createClient(config.supabaseUrl,config.publishableKey,{
  auth:{storageKey:'mowink-h5-auth',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false},
  global:{fetch:createAuthFetch({supabaseUrl:config.supabaseUrl})}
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
