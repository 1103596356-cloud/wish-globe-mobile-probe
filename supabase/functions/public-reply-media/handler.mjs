export function createMedia({env,fetcher=fetch}){
 const fail=(status,code)=>new Response(JSON.stringify({error:code}),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 return async req=>{const u=new URL(req.url),id=u.searchParams.get('id');
 if(req.method==='DELETE'&&u.searchParams.has('cleanup_wish')){
  const wish=u.searchParams.get('cleanup_wish'),auth=req.headers.get('authorization')||'';
  if(!/^[a-f0-9-]{36}$/i.test(wish||'')||[...u.searchParams.keys()].some(k=>k!=='cleanup_wish')||u.searchParams.getAll('cleanup_wish').length!==1)return fail(400,'INVALID_QUERY');
  if(!/^Bearer [A-Za-z0-9_.-]{60,8192}$/.test(auth))return fail(401,'LOGIN_REQUIRED');
  try{
   const base=env('SUPABASE_URL'),serverKey=env('SUPABASE_SERVICE_ROLE_KEY'),key='sb_publishable_mn8s2l4JBy4F7MjzFH9nkw_C8VJMQMo';if(!base||!serverKey)return fail(503,'MEDIA_SERVICE_UNAVAILABLE');
   const candidates=async()=>{const r=await fetcher(base+'/rest/v1/rpc/mvp_deleted_derivatives',{method:'POST',headers:{apikey:key,Authorization:auth,'Content-Type':'application/json'},body:JSON.stringify({p_wish_id:wish}),signal:AbortSignal.timeout(10000)});if(!r.ok)throw Object.assign(Error('CLEANUP_FORBIDDEN'),{status:r.status===401?401:403});const rows=await r.json();if(!Array.isArray(rows)||rows.some(p=>!/^[a-f0-9-]{36}$/i.test(p.publication_id||'')||p.object_path!=='public-derivatives/'+p.publication_id+'.jpg'))throw Error('INVALID_DERIVATIVE_PATH');return rows;};
   let rows=await candidates(),attempted=0;
   for(let batch=0;batch<5&&rows.length;batch++){
    const paths=rows.slice(0,100).map(x=>x.object_path);
    const r=await fetcher(base+'/storage/v1/object/task03-reply-photos',{method:'DELETE',headers:{apikey:serverKey,Authorization:'Bearer '+serverKey,'Content-Type':'application/json'},body:JSON.stringify({prefixes:paths}),signal:AbortSignal.timeout(10000)});if(!r.ok)return fail(502,'DERIVATIVE_CLEANUP_FAILED');attempted+=paths.length;rows=await candidates();
   }
   return Response.json({complete:rows.length===0,attempted},{headers:{'Cache-Control':'no-store'}});
  }catch(e){return fail(e.status||502,e.status?'CLEANUP_FORBIDDEN':'DERIVATIVE_CLEANUP_FAILED');}
 }
 if(!['GET','HEAD'].includes(req.method))return fail(405,'METHOD_NOT_ALLOWED');if(!/^[a-f0-9-]{36}$/i.test(id||'')||[...u.searchParams.keys()].some(k=>k!=='id')||u.searchParams.getAll('id').length!==1)return fail(400,'INVALID_QUERY');
 try{const base=env('SUPABASE_URL'),serverKey=env('SUPABASE_SERVICE_ROLE_KEY'),key='sb_publishable_mn8s2l4JBy4F7MjzFH9nkw_C8VJMQMo';if(!base||!serverKey)return fail(503,'MEDIA_SERVICE_UNAVAILABLE');
 const approved=async()=>{const r=await fetcher(base+'/rest/v1/rpc/mvp_publication_media',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({p_id:id}),signal:AbortSignal.timeout(10000)});if(!r.ok)return null;return r.json();};
 const p=await approved();if(!p||p.processor_version!==2||p.object_path!=='public-derivatives/'+id+'.jpg'||!Number.isInteger(p.bytes)||p.bytes<1||p.bytes>614400||!/^[a-f0-9]{64}$/.test(p.sha256||''))return fail(404,'PUBLICATION_NOT_PUBLIC');
 const r=await fetcher(base+'/storage/v1/object/task03-reply-photos/'+p.object_path,{headers:{apikey:serverKey,Authorization:'Bearer '+serverKey},signal:AbortSignal.timeout(10000)});if(!r.ok)return fail(404,'PUBLICATION_NOT_PUBLIC');if(Number(r.headers.get('content-length')||0)>614400)return fail(502,'PUBLIC_MEDIA_INVALID');
 const bytes=await r.arrayBuffer();if(bytes.byteLength!==p.bytes)return fail(502,'PUBLIC_MEDIA_INVALID');const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');if(sha!==p.sha256)return fail(502,'PUBLIC_MEDIA_INVALID');
 const final=await approved();if(!final||final.processor_version!==2||final.sha256!==p.sha256||final.object_path!==p.object_path)return fail(404,'PUBLICATION_NOT_PUBLIC');
 return new Response(req.method==='HEAD'?null:bytes,{status:200,headers:{'Content-Type':'image/jpeg','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Disposition':'inline; filename="public-reply.jpg"'}});
 }catch{return fail(502,'PUBLIC_MEDIA_UNAVAILABLE');}};
}
