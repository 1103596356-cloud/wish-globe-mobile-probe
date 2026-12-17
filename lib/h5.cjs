'use strict';
const {params,page,paginated,body,only,uuid,fail}=require('./v1-data.cjs');
const {presentReply}=require('./reply-presentation.cjs');

function createH5({rpc,identify}) {
  return async function h5(req,u,p,ok) {
    const matched=p.match(/^\/h5\/(reply|public-earth)\/([^/]+)(?:\/(read|thank|accept))?$/);
    const publicEarth=matched?.[1]==='public-earth' && !matched[3] && req.method==='GET';
    const token=publicEarth?undefined:(await identify(req)).token;
    const portal=(p_action,p_id=null,p_options={})=>rpc('mowink_h5_portal',{p_action,p_id,p_options},token);
    if(p==='/h5/replies' && req.method==='GET'){
      const q=params(u.search,['tab','limit','cursor','city','wish']);
      const v=page(q);
      const city=q.get('city'),wish=q.get('wish'),tab=q.get('tab')||'received';
      if((city&&!/^[a-z0-9-]+(?:\/[a-z0-9-]+){2}$/.test(city))||(wish&&!uuid(wish))||
         !['received','replied','all'].includes(tab))throw fail(400,'INVALID_QUERY');
      const rows=await portal('replies',wish,{tab,limit:v.limit+1,before:v.before,before_id:v.id,city});
      const result=paginated(rows.map(presentReply),v.limit);
      return ok(result.data,result.meta);
    }
    params(u.search,[]);
    if(p==='/h5/summary' && req.method==='GET')return ok(await portal('summary'));
    if(p==='/h5/earth' && req.method==='GET')return ok(await portal('earth'));
    if(p==='/h5/earth' && req.method==='PATCH'){
      const data=await body(req,1024);
      only(data,['visible']);
      if(typeof data.visible!=='boolean')throw fail(400,'INVALID_ARGUMENT');
      return ok(await portal('save_earth',null,data));
    }
    if(!matched || !uuid(matched[2]))throw fail(404,'API_ROUTE_NOT_FOUND');
    if(publicEarth){
      const data=await portal('public_earth',matched[2]);
      if(!data)throw fail(404,'EARTH_NOT_AVAILABLE');
      return ok(data);
    }
    if(matched[1]!=='reply')throw fail(404,'API_ROUTE_NOT_FOUND');
    if(!matched[3] && req.method==='GET'){
      const data=await portal('reply',matched[2]);
      if(!data)throw fail(404,'MAILBOX_REPLY_NOT_FOUND');
      return ok(presentReply(data));
    }
    const action={read:'read_reply',thank:'thank',accept:'accept_thanks'}[matched[3]];
    if(action && req.method==='POST'){
      const data=await portal(action,matched[2]);
      if(!data)throw fail(404,'THANKS_NOT_FOUND');
      return ok(data);
    }
    throw fail(405,'METHOD_NOT_ALLOWED');
  };
}
module.exports={createH5};
