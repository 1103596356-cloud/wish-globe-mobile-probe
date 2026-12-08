'use strict';
const {uuid}=require('./cloud.cjs');const {identity,fail}=require('./replies.cjs');
const {validateWishText}=require('../client/rules.mjs');
const BASE='https://fpxihvyjajswouvztwwa.supabase.co',KEY='sb_publishable_mn8s2l4JBy4F7MjzFH9nkw_C8VJMQMo';
const WISH_FIELDS=['id','text','region_code','status','reply_limit','receive_days','expires_at','accepting_replies','created_at','updated_at','public_reply_count','discovery_state','can_receive_replies','first_published_at','receive_started_at','publication_time_basis','deleted_at'];
const wishRecord=x=>Object.fromEntries(WISH_FIELDS.map(k=>[k,x[k]]));
const knownErrors=['INVALID_ARGUMENT','WISH_NOT_RECEIVING','WISH_DELETED','INVALID_STATUS_TRANSITION','WISH_NOT_DELETED','WISH_NOT_OWN','REPLY_NOT_OWN','PUBLICATION_NOT_OWN','PUBLICATION_NOT_PUBLIC','PUBLIC_CONSENT_REQUIRED','PUBLICATION_ALREADY_EXISTS','PUBLICATION_PROOF_INVALID','PHOTO_PROCESSING_UNVERIFIED','REQUEST_CONFLICT','REQUEST_ID_REQUIRED','REAL_LOGIN_REQUIRED','INVALID_PATCH','INVALID_QUERY','INVALID_VISIBILITY','INVALID_PROCESSING_RESULT','PUBLICATION_UPLOAD_REQUIRED'];
function createData(fetcher=fetch){
 async function rpc(name,args={},token){const r=await fetcher(BASE+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:KEY,...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(20000),redirect:'error'});const d=await r.json().catch(()=>({}));if(!r.ok){const code=knownErrors.find(x=>String(d.message||'').includes(x))||(['23503','23514','22P02','22P05','22007','23502','22001'].includes(d.code)?'INVALID_ARGUMENT':d.code==='42501'?'FORBIDDEN':'UPSTREAM_ERROR');throw fail(code==='WISH_DELETED'?410:code==='PUBLICATION_NOT_PUBLIC'?404:['REQUEST_CONFLICT','PUBLICATION_ALREADY_EXISTS','WISH_NOT_DELETED'].includes(code)?409:code.includes('NOT_OWN')||code==='FORBIDDEN'?403:code==='REAL_LOGIN_REQUIRED'?401:code==='UPSTREAM_ERROR'?502:400,code);}return d;}
 return {rpc};
}
function params(search,allowed){const q=new URLSearchParams(search),keys=[...q.keys()];if(keys.some(k=>!allowed.includes(k))||new Set(keys).size!==keys.length)throw fail(400,'INVALID_QUERY');return q;}
function page(q){const limit=q.has('limit')?Number(q.get('limit')):20;if(!Number.isInteger(limit)||limit<1||limit>50)throw fail(400,'INVALID_QUERY');let before=null,id=null;if(q.has('cursor'))try{const s=q.get('cursor');if(!/^[A-Za-z0-9_-]{1,500}$/.test(s))throw Error();const c=JSON.parse(Buffer.from(s,'base64url').toString());if(Object.keys(c).sort().join(',')!=='created_at,id'||!uuid(c.id)||!Number.isFinite(Date.parse(c.created_at)))throw Error();before=c.created_at;id=c.id;}catch{throw fail(400,'INVALID_CURSOR');}return {limit,before,id};}
function paginated(rows,limit){const more=rows.length>limit,data=rows.slice(0,limit),last=data.at(-1);return {data,meta:{has_more:more,next_cursor:more?Buffer.from(JSON.stringify({created_at:last.created_at,id:last.id})).toString('base64url'):null}};}
async function body(req,max=8192){let n=0,parts=[];for await(const c of req){n+=c.length;if(n>max)throw fail(413,'BODY_TOO_LARGE');parts.push(c);}try{const d=JSON.parse(Buffer.concat(parts).toString());if(!d||typeof d!=='object'||Array.isArray(d))throw Error();return d;}catch{throw fail(400,'INVALID_JSON');}}
function only(d,keys){if(Object.keys(d).some(k=>!keys.includes(k)))throw fail(400,'INVALID_ARGUMENT');}
function wishInput(d,publishing=false){only(d,publishing?['text','region_code','request_id','status','reply_limit','receive_days']:['text','region_code','status','reply_limit','receive_days','accepting_replies']);
 if(publishing&&(!uuid(d.request_id||'')||typeof d.text!=='string'||typeof d.region_code!=='string'))throw fail(400,'INVALID_ARGUMENT');
 if('status'in d&&(typeof d.status!=='string'||!(publishing?['draft','published']:['draft','published','withdrawn']).includes(d.status)))throw fail(400,'INVALID_STATUS_TRANSITION');
 if(('text'in d&&typeof d.text!=='string')||('region_code'in d&&typeof d.region_code!=='string')||('status'in d&&!['draft','published','withdrawn'].includes(d.status))||('reply_limit'in d&&![null,5,20].includes(d.reply_limit))||('receive_days'in d&&![null,30,90].includes(d.receive_days))||('accepting_replies'in d&&typeof d.accepting_replies!=='boolean'))throw fail(400,'INVALID_ARGUMENT');
 if('text'in d)validateWishText(d.text,{allowEmpty:publishing?d.status==='draft':d.status!=='published'});
}
module.exports={BASE,KEY,uuid,identity,fail,createData,params,page,paginated,body,only,wishRecord,wishInput};
