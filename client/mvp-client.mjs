// Figma frontend integration helper. Auth state belongs to the existing Supabase SDK only.
export function createMvpClient({apiBase='/api/v1',getSession,fetcher=fetch}){
 const base=apiBase.replace(/\/$/,'');
 async function send(path,{method='GET',body,authenticated=true,binary=false}={}){
  const session=authenticated?await getSession():null;if(authenticated&&!session?.access_token)throw Object.assign(Error('LOGIN_REQUIRED'),{code:'LOGIN_REQUIRED',status:401});
  const headers={...(session?{Authorization:'Bearer '+session.access_token}:{}),...(body!==undefined&&!binary?{'Content-Type':'application/json'}:{}),...(binary?{'Content-Type':body.type||'image/jpeg'}:{})};
  const response=await fetcher(base+path,{method,headers,...(body!==undefined?{body:binary?body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(35000)});
  if(!response.headers.get('content-type')?.includes('application/json'))throw Object.assign(Error('SERVICE_STARTING_OR_INVALID_RESPONSE'),{code:'SERVICE_STARTING_OR_INVALID_RESPONSE',status:response.status,retryable:true});
  const result=await response.json();if(!response.ok||result.error)throw Object.assign(Error(result.error?.message||'REQUEST_FAILED'),{code:result.error?.code||'REQUEST_FAILED',status:response.status,request_id:result.meta?.request_id,retryable:!!result.error?.retryable});return result;
 }
 return {request:send,async photo(path,{authenticated=true}={}){const s=authenticated?await getSession():null;if(authenticated&&!s?.access_token)throw Object.assign(Error('LOGIN_REQUIRED'),{code:'LOGIN_REQUIRED'});const r=await fetcher(path.startsWith('/api/v1/')?base+path.slice('/api/v1'.length):base+path,{headers:s?{Authorization:'Bearer '+s.access_token}:{},signal:AbortSignal.timeout(35000)});if(!r.ok||!r.headers.get('content-type')?.startsWith('image/'))throw Object.assign(Error('PHOTO_UNAVAILABLE'),{status:r.status});return r.blob();}};
}
export function createAuthFetch({apiBase='/api/v1',supabaseUrl,fetcher=fetch}){return (input,options)=>{const u=new URL(typeof input==='string'?input:input.url);if(u.origin!==supabaseUrl||!u.pathname.startsWith('/auth/v1/'))throw Error('USE_UNIFIED_API_FOR_BUSINESS_DATA');return fetcher(apiBase.replace(/\/$/,'')+'/auth/'+u.pathname.slice('/auth/v1/'.length)+u.search,options);};}
