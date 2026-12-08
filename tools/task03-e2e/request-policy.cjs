'use strict';
const cfg=require('./config.cjs');
function allowed(role,method,target,body,baselineText){
 const u=new URL(target);if(['GET','HEAD','OPTIONS'].includes(method))return true;
 if(method==='POST'&&u.origin===cfg.origin&&u.pathname==='/supabase/auth/v1/token'&&u.searchParams.get('grant_type')==='refresh_token')return true;
 if(method==='POST'&&u.origin===cfg.origin&&u.pathname==='/api/replies')return !!body&&body.wish_id===cfg.wish&&body.text==='automated-denial-check'&&body.photo_id==='00000000-0000-4000-8000-000000000000'&&body.visibility==='private'&&Object.keys(body).sort().join(',')==='photo_id,request_id,taken_on,text,visibility,wish_id';
 if(method==='PATCH'&&role==='B'&&u.origin===cfg.supabase&&u.pathname==='/rest/v1/wishes'&&u.searchParams.get('id')==='eq.'+cfg.wish)return typeof baselineText==='string'&&!!body&&Object.keys(body).join(',')==='text'&&body.text===baselineText;
 return false;
}
module.exports={allowed};
