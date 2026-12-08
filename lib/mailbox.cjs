'use strict';
const {identity,fail}=require('./replies.cjs');const {uuid}=require('./cloud.cjs');
const {presentReply}=require('./reply-presentation.cjs');
const BASE='https://fpxihvyjajswouvztwwa.supabase.co',KEY='sb_publishable_mn8s2l4JBy4F7MjzFH9nkw_C8VJMQMo';
function queryParams(search){const q=new URLSearchParams(search),keys=[...q.keys()];if(keys.some(k=>!['tab','limit','cursor','wish','unread_only'].includes(k))||new Set(keys).size!==keys.length)throw fail(400,'INVALID_MAILBOX_QUERY');
 const tab=q.get('tab')||'sent',limit=q.has('limit')?Number(q.get('limit')):10;if(!['sent','received','replied'].includes(tab)||!Number.isInteger(limit)||limit<1||limit>30)throw fail(400,'INVALID_MAILBOX_QUERY');
 let before=null,beforeId=null;if(q.has('cursor')){try{const raw=q.get('cursor');if(!/^[A-Za-z0-9_-]{1,400}$/.test(raw))throw Error();const c=JSON.parse(Buffer.from(raw,'base64url').toString());if(Object.keys(c).sort().join(',')!=='created_at,id'||!uuid(c.id)||typeof c.created_at!=='string'||!Number.isFinite(Date.parse(c.created_at)))throw Error();before=c.created_at;beforeId=c.id;}catch{throw fail(400,'INVALID_MAILBOX_CURSOR');}}
 const wish=q.get('wish');if(q.has('wish')&&(!uuid(wish||'')||tab!=='received'))throw fail(400,'INVALID_MAILBOX_QUERY');if(q.has('unread_only')&&(tab!=='received'||!['true','false'].includes(q.get('unread_only'))))throw fail(400,'INVALID_MAILBOX_QUERY');return{p_tab:tab,p_limit:limit,p_before:before,p_before_id:beforeId,p_wish_id:wish,p_unread_only:q.get('unread_only')==='true'};}
function createHandler({identify=identity,fetcher=fetch}={}){
 async function rpc(name,args,token){const r=await fetcher(BASE+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(20000),redirect:'error'});const data=await r.json().catch(()=>({}));if(!r.ok){const message=String(data.message||'');const code=['MAILBOX_READ_FORBIDDEN','MAILBOX_REPLY_NOT_FOUND','REAL_LOGIN_REQUIRED','INVALID_MAILBOX_QUERY'].find(x=>message.includes(x))||'MAILBOX_UPSTREAM_'+r.status;throw fail(code==='MAILBOX_REPLY_NOT_FOUND'?404:code==='INVALID_MAILBOX_QUERY'?400:code==='MAILBOX_READ_FORBIDDEN'||code==='REAL_LOGIN_REQUIRED'?403:r.status===401?401:502,code);}return data;}
 return async(req,res,path)=>{const {token}=await identify(req),url=new URL(req.url,'https://local.invalid');
  if(path==='/api/mailbox/summary'&&req.method==='GET'){if(url.search)throw fail(400,'INVALID_MAILBOX_QUERY');return res.json(await rpc('task04_mailbox_summary',{},token));}
  if(path==='/api/mailbox'&&req.method==='GET'){const d=await rpc('mvp_mailbox_list',queryParams(url.search),token);return res.json({...d,rows:d.rows.map(x=>x.photo_id?presentReply(x):x),next_cursor:d.next_cursor?Buffer.from(JSON.stringify(d.next_cursor)).toString('base64url'):null});}
  const m=path.match(/^\/api\/mailbox\/replies\/([a-f0-9-]{36})(\/read)?$/i);if(m&&uuid(m[1])){
   if(url.search)throw fail(400,'INVALID_MAILBOX_QUERY');
   if(req.method==='GET'&&!m[2])return res.json(presentReply(await rpc('task04_mailbox_reply',{p_reply_id:m[1]},token)));
   if(req.method==='POST'&&m[2]){let size=0,chunks=[];for await(const c of req){size+=c.length;if(size>1024)throw fail(413,'MAILBOX_BODY_LIMIT');chunks.push(c);}let d;try{d=JSON.parse(Buffer.concat(chunks).toString()||'{}');}catch{throw fail(400,'INVALID_MAILBOX_BODY');}if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).length)throw fail(400,'INVALID_MAILBOX_BODY');return res.json(await rpc('task04_mailbox_mark_read',{p_reply_id:m[1]},token));}
  }throw fail(405,'METHOD_NOT_ALLOWED');
 };
}
module.exports={queryParams,createHandler,handle:createHandler()};
