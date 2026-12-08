'use strict';
// Render never receives the Storage service credential. The existing Edge runtime
// authorizes the current owner and deletes only revoked public derivative paths.
const BASE='https://fpxihvyjajswouvztwwa.supabase.co';
function createCleanupDeleted(fetcher=fetch){return async(id,token)=>{try{const r=await fetcher(BASE+'/functions/v1/public-reply-media?cleanup_wish='+encodeURIComponent(id),{method:'DELETE',headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(18000)});if(!r.ok)return false;return (await r.json()).complete===true;}catch{return false;}};}
module.exports={createCleanupDeleted};
