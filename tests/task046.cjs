'use strict';
// Task04.6 isolated contract/handler regression. Auth and DB transports below
// are explicit stubs; this file never sends OTP, calls a carrier or writes cloud data.
const assert=require('node:assert/strict'),{Readable}=require('node:stream');
const {wishInput}=require('../lib/v1-data.cjs');
const {presentReply}=require('../lib/reply-presentation.cjs');
const {createV1}=require('../lib/v1.cjs');
const {createHandler:createMailbox}=require('../lib/mailbox.cjs');
const id='04660000-0000-4000-8000-000000000001',other='04660000-0000-4000-8000-000000000002',requestId='04660000-0000-4000-8000-000000000003';
function req(method,url,d){return Object.assign(Readable.from(d===undefined?[]:[Buffer.from(JSON.stringify(d))]),{method,url,headers:{}});}
function res(){return {statusCode:200,headers:{},setHeader(k,v){this.headers[k]=v;},json(d){this.data=d;return this;},end(d){this.body=d;return this;}};}
let assertions=0;function check(name,fn){try{fn();assertions++;}catch(e){e.test_step=name;e.message='['+name+'] '+e.message;throw e;}}
function publish(text,status='published'){return {text,status,region_code:'cn/shandong/qingdao/shinan',request_id:requestId};}
const expect400=fn=>assert.throws(fn,e=>e.status===400);
(async()=>{
 for(const n of [0,1,300,301,499,500,501])check('codepoint_'+n,()=>{const d=publish('中'.repeat(n));if(n===0||n===501)expect400(()=>wishInput(d,true));else{wishInput(d,true);assert.equal(d.text,'中'.repeat(n),'do not silently truncate');}});
 for(const [name,text]of [['English','a'.repeat(500)],['Emoji','😀'.repeat(500)],['combining','e\u0301'.repeat(250)],['ZWJ','👩‍💻'.repeat(166)+'ab']])check(name+'_500',()=>{const d=publish(text);wishInput(d,true);assert.equal(d.text,text);});
 check('combining_502_reject',()=>expect400(()=>wishInput(publish('e\u0301'.repeat(251)),true)));
 check('ZWJ_501_reject',()=>expect400(()=>wishInput(publish('👩‍💻'.repeat(167)),true)));
 check('NUL_reject',()=>expect400(()=>wishInput(publish('a\u0000b'),true)));
 check('unpaired_surrogate_reject',()=>expect400(()=>wishInput(publish('a\ud800b'),true)));
 check('unicode_ends_trim_count',()=>{const d=publish('\ufeff\u00a0'+'中'.repeat(500)+'\u3000');wishInput(d,true);assert.equal(Array.from(d.text.trim()).length,500);});
 check('blank_draft_allowed',()=>wishInput(publish('\ufeff \t\r\n','draft'),true));
 check('blank_formal_rejected',()=>expect400(()=>wishInput(publish('\ufeff\u00a0\u3000'),true)));
 check('default_published_nonempty',()=>{const d=publish('');delete d.status;expect400(()=>wishInput(d,true));});
 check('PATCH_overlength_rejected',()=>expect400(()=>wishInput({text:'x'.repeat(501)})));
 check('client_cannot_patch_trusted_clock_or_delete',()=>{for(const key of ['first_published_at','receive_started_at','publication_time_basis','deleted_at','owner_id'])expect400(()=>wishInput({[key]:'spoof'}));expect400(()=>wishInput({status:'deleted'}));});
 check('draft_can_save_empty_PATCH',()=>wishInput({text:'',status:'draft'}));
 check('empty_reply_placeholder',()=>{const d=presentReply({id,text:''});assert.equal(d.display_title,'照片回柬');assert.equal(d.display_excerpt,'');assert.equal(d.anonymous_author_label,'一位路过的陌生人');assert.equal(d.text,'');});
 check('no_AI_title_first_nonempty_line',()=>{const text=' \r\n \tHello <script> & "\nNext  line\tword ';const d=presentReply({id,text});assert.equal(d.display_title,'Hello <script> & "');assert.equal(d.display_excerpt,'Hello <script> & " Next line word');assert.equal(d.text,text,'presentation must not edit original text');});
 check('display_24_80_codepoints',()=>{const d=presentReply({text:'😀'.repeat(25)+'\n'+'中'.repeat(90)});assert.equal(d.display_title,'😀'.repeat(24)+'…');assert.equal(d.display_excerpt,'😀'.repeat(25)+' '+'中'.repeat(54)+'…');});
 check('short_whitespace_collapse',()=>{const d=presentReply({text:'  a\t\t b  '});assert.equal(d.display_title,'a b');assert.equal(d.display_excerpt,'a b');});
 check('unicode_line_terminators',()=>{for(const sep of ['\r','\n','\r\n','\u2028','\u2029'])assert.equal(presentReply({text:sep+'first'+sep+'second'}).display_title,'first');});
 check('read_only_derived_fields_deterministic',()=>assert.deepEqual(presentReply({text:'a\nb'}),presentReply({text:'a\nb'})));
 const calls=[];let authCalls=0;
 const identify=async()=>{authCalls++;return {id:'TEST_ONLY_ACCOUNT',token:'TEST_ONLY_TOKEN'};};
 const firstReply={id,wish_id:other,text:'first\nsecond',taken_on:'2026-12-07',region_code:'cn/shandong/qingdao/shinan',created_at:'2026-12-07T10:00:00Z',photo_url:'/api/v1/public-replies/'+id+'/photo'};
 const secondReply={...firstReply,id:other,created_at:'2026-12-07T09:00:00Z'};
 const wish={id,text:'wish',status:'published',region_code:'cn/shandong/qingdao/shinan',reply_limit:5,receive_days:30,expires_at:'2027-01-06T10:00:00Z',created_at:'2026-12-06T10:00:00Z',updated_at:'2026-12-07T10:00:00Z',first_published_at:'2026-12-07T10:00:00Z',receive_started_at:'2026-12-07T10:00:00Z',publication_time_basis:'verified',deleted_at:null,discovery_state:'open',can_receive_replies:true,public_reply_count:17,owner_id:'DO_NOT_EXPOSE',idempotency_key:'DO_NOT_EXPOSE'};
 const fetcher=async(url,o)=>{const name=new URL(url).pathname.split('/').at(-1),a=JSON.parse(o.body||'{}');calls.push({name,args:a,hasAuth:!!o.headers.Authorization});
  let data;
  if(name==='mvp_public_wishes')data=[wish];
  else if(name==='mvp_my_wishes')data=[wish];
  else if(name==='mvp_public_reply_page')data={rows:[firstReply,secondReply],total_count:17};
  else if(name==='mvp_delete_wish')data={id,status:'deleted',deleted_at:'2026-12-07T10:05:00Z',public_derivative_cleanup_required:false};
  else if(name==='mvp_manage_wish')data=wish;
  else if(name==='task02_publish_wish')data={...wish,text:a.p_text.trim()};
  else if(name==='mvp_mailbox_list')data={rows:[{...firstReply,photo_id:other,read_at:null,wish_deleted:false,wish_status:'published'}],total_count:11,has_more:true,next_cursor:{id,created_at:firstReply.created_at},unread_count:7};
  else if(name==='task04_mailbox_summary')data={sent_count:3,received_count:11,replied_count:2,unread_count:7,unread_reply_count:7,unread_sender_count:2,latest_unread_reply_id:id};
  else throw Error('Unexpected synthetic transport RPC '+name);
  return Response.json(data);
 };
 const api=createV1({fetcher,identify,mailHandler:createMailbox({identify,fetcher})});
 let r=res();await api(req('GET','/api/v1/wishes?id='+id),r);check('public_Wish_new_fields_and_no_owner',()=>{assert.equal(r.statusCode,200);const w=r.data.data[0];assert.equal(w.public_reply_count,17);for(const k of ['discovery_state','can_receive_replies','first_published_at','receive_started_at','publication_time_basis','deleted_at'])assert.equal(w[k],wish[k]);assert(!('owner_id'in w));assert(!('idempotency_key'in w));assert.equal(authCalls,0);});
 r=res();await api(req('GET','/api/v1/public-replies?wish='+id+'&limit=1'),r);let cursor=r.data?.meta?.next_cursor;check('public_count_all_matches_not_page_size',()=>{assert.equal(r.statusCode,200);assert.equal(r.data.data.length,1);assert.equal(r.data.meta.total_count,17);assert.equal(r.data.meta.has_more,true);assert(cursor);const call=calls.at(-1);assert.equal(call.name,'mvp_public_reply_page');assert.equal(call.args.p_limit,2);assert.equal(call.hasAuth,false);assert.equal(r.data.data[0].display_title,'first');});
 r=res();await api(req('GET','/api/v1/public-replies?wish='+id+'&limit=1&cursor='+cursor),r);check('public_cursor_total_count_unchanged',()=>{assert.equal(r.data.meta.total_count,17);assert.equal(calls.at(-1).args.p_before,firstReply.created_at);assert.equal(calls.at(-1).args.p_before_id,id);});
 r=res();await api(req('DELETE','/api/v1/me/wishes/'+id),r);check('delete_dedicated_RPC_not_withdraw_PATCH',()=>{assert.equal(r.statusCode,200);assert.equal(calls.at(-1).name,'mvp_delete_wish');assert.equal(calls.at(-1).args.p_id,id);assert.deepEqual(Object.keys(r.data.data).sort(),['deleted_at','id','public_derivative_cleanup','public_derivative_cleanup_required','status']);assert.equal(r.data.data.status,'deleted');assert.equal(r.data.data.public_derivative_cleanup_required,false);});
 r=res();await api(req('GET','/api/v1/mailbox?tab=received&limit=1&unread_only=true'),r);check('private_total_and_unread_passed',()=>{assert.equal(r.statusCode,200);assert.equal(r.data.meta.total_count,11);assert.equal(r.data.meta.unread_count,7);assert.equal(calls.at(-1).name,'mvp_mailbox_list');assert.equal(calls.at(-1).args.p_unread_only,true);assert.equal(r.data.data[0].display_title,'first');});
 for(const q of ['tab=sent&unread_only=true','tab=replied&unread_only=false','tab=received&unread_only=1','tab=received&unread_only=yes']){r=res();await api(req('GET','/api/v1/mailbox?'+q),r);check('invalid_unread_query_'+q,()=>assert.equal(r.statusCode,400));}
 r=res();await api(req('GET','/api/v1/mailbox/summary'),r);check('summary_counts_dedup_fields',()=>{assert.equal(r.statusCode,200);assert.equal(r.data.data.unread_reply_count,r.data.data.unread_count);assert.equal(r.data.data.unread_sender_count,2);assert.equal(r.data.data.latest_unread_reply_id,id);for(const k of ['sent_count','received_count','replied_count'])assert.equal(typeof r.data.data[k],'number');});
 r=res();await api(req('POST','/api/v1/wishes',publish('😀'.repeat(500))),r);check('HTTP_handler_500_emoji_not_truncated',()=>{assert.equal(r.statusCode,200);assert.equal(r.data.data.text,'😀'.repeat(500));});
 const previousCalls=calls.length;r=res();await api(req('POST','/api/v1/wishes',publish('x'.repeat(501))),r);check('HTTP_handler_rejects_501_before_DB',()=>{assert.equal(r.statusCode,400);assert.equal(calls.length,previousCalls);});
 const sdk=await import('../client/mvp-client.mjs'),rules=await import('../client/rules.mjs');
 check('SDK_reexports_same_rule_functions',()=>{for(const key of ['countCodePoints','normalizeWishText','validateWishText','replyPresentation'])assert.equal(sdk[key],rules[key]);assert.equal(sdk.WISH_TEXT_LIMIT,500);});
 let sdkFetch=0,sdkSessions=0,sdkBody=null;
 const client=sdk.createMvpClient({getSession:async()=>{sdkSessions++;return {access_token:'TEST_ONLY'};},fetcher:async(_url,o)=>{sdkFetch++;sdkBody=JSON.parse(o.body);return Response.json({data:{id,text:sdkBody.text},meta:{api_version:'1'},error:null});}});
 for(const [name,text]of [['too_long','x'.repeat(501)],['unpaired','a\ud800b'],['NUL','a\u0000b']]){await assert.rejects(()=>client.request('/wishes',{method:'POST',body:publish(text)}),e=>e.status===400);check('SDK_'+name+'_rejects_before_auth_or_fetch',()=>{assert.equal(sdkFetch,0);assert.equal(sdkSessions,0);});}
 const emoji500='😀'.repeat(500);await client.request('/wishes',{method:'POST',body:publish(emoji500)});check('SDK_500_emoji_unchanged',()=>{assert.equal(sdkFetch,1);assert.equal(sdkBody.text,emoji500);});
 const rawReply='  😀'.repeat(333)+'x';assert.equal(Array.from(rawReply).length,1000);await client.request('/replies',{method:'POST',body:{wish_id:other,photo_id:id,request_id:requestId,text:rawReply,taken_on:'2026-12-07',visibility:'private'}});check('SDK_reply_1000_codepoints_not_trimmed',()=>assert.equal(sdkBody.text,rawReply));
 const beforeBad=sdkFetch;await assert.rejects(()=>client.request('/replies',{method:'POST',body:{text:'😀'.repeat(1001)}}),e=>e.status===400);check('SDK_reply_1001_rejected_before_fetch',()=>assert.equal(sdkFetch,beforeBad));
 await assert.rejects(()=>client.request('/replies',{method:'POST',body:{text:'a\u0000b'}}),e=>e.code==='INVALID_TEXT_ENCODING');check('SDK_reply_NUL_rejected_before_fetch',()=>assert.equal(sdkFetch,beforeBad));
 const legacy=require('../lib/replies.cjs'),originalFetch=global.fetch;let submitCalls=0,storedRaw;
 global.fetch=async(url,o={})=>{const p=new URL(url).pathname;if(p==='/auth/v1/user')return Response.json({id,phone_confirmed_at:'2026-12-07T00:00:00Z'});if(p.endsWith('/mvp_session_check'))return Response.json({valid:true});if(p.endsWith('/task03_submit_reply')){submitCalls++;storedRaw=JSON.parse(o.body).p_text;return Response.json({id,wish_id:other,text:storedRaw});}throw Error('unexpected synthetic legacy endpoint');};
 try{const payload={wish_id:other,photo_id:id,request_id:requestId,text:rawReply,taken_on:'2026-12-07',visibility:'private'};const q=req('POST','/api/replies',payload);q.headers.authorization='Bearer '+'a'.repeat(80);const out=res();await legacy.handle(q,out,'/api/replies');check('legacy_reply_handler_1000_codepoints_keeps_raw',()=>{assert.equal(submitCalls,1);assert.equal(storedRaw,rawReply);assert.equal(out.data.reply.text,rawReply);});
 for(const text of ['😀'.repeat(1001),'a\u0000b','a\ud800b']){const q=req('POST','/api/replies',{...payload,text});q.headers.authorization='Bearer '+'a'.repeat(80);await assert.rejects(()=>legacy.handle(q,res(),'/api/replies'),e=>e.status===400);check('legacy_bad_reply_no_submit',()=>assert.equal(submitCalls,1));}}
 finally{global.fetch=originalFetch;}
 check('presentation_strips_internal_identities',()=>{const d=presentReply({text:'body',owner_id:'internal',author_id:'internal',uploader_id:'internal',idempotency_key:'internal'});for(const k of ['owner_id','author_id','uploader_id','idempotency_key'])assert(!(k in d));});
 const deletionFetcher=async()=>Response.json({id,status:'deleted',deleted_at:'2026-12-08T03:00:00Z',public_derivative_cleanup_required:true});
 for(const complete of [true,false]){let attempted=0;const a=createV1({identify,fetcher:deletionFetcher,cleanupDeleted:async(w,t)=>{attempted++;assert.equal(w,id);assert.equal(t,'TEST_ONLY_TOKEN');return complete;}}),o=res();await a(req('DELETE','/api/v1/me/wishes/'+id),o);check('delete_commits_even_if_derivative_cleanup_'+complete,()=>{assert.equal(o.statusCode,200);assert.equal(attempted,1);assert.equal(o.data.data.public_derivative_cleanup,complete?'complete':'pending');assert.equal(o.data.data.public_derivative_cleanup_required,!complete);assert.equal(o.data.data.status,'deleted');});}
 const photoApi=createV1({identify,replyHandler:async(q,o,p)=>p.endsWith('/prepare')?o.json({photo:{id,wish_id:other,status:'pending',processing_status:'awaiting_upload',mime_type:'image/jpeg',byte_size:null,sha256:null,created_at:'2026-12-08T00:00:00Z',processed_at:null,uploader_id:'SECRET_USER',object_path:'SECRET_PATH',request_id:'SECRET_REQUEST'}}):o.json({photo_id:id,processed:true,sha256:'0'.repeat(64),bytes:400})});
 let photoRes=res();await photoApi(req('POST','/api/v1/photos/prepare',{wish_id:other,request_id:requestId}),photoRes);check('prepare_DTO_never_contains_internal_photo_fields',()=>{assert.equal(photoRes.statusCode,200);for(const key of ['object_path','uploader_id','request_id'])assert(!(key in photoRes.data.data.photo));assert.equal(Object.keys(photoRes.data.data.photo).length,9);});
 photoRes=res();await photoApi(req('POST','/api/v1/photos/'+id+'/upload'),photoRes);check('upload_confirmation_is_not_misclassified_as_reply',()=>{assert.equal(photoRes.statusCode,200);assert.equal(photoRes.data.data.processed,true);assert(!('display_title'in photoRes.data.data));assert.equal(Object.keys(photoRes.data.data).length,4);});
 for(const [code,status,retryable]of [['REPLY_TOO_FREQUENT',429,false],['PHOTO_HOURLY_LIMIT',429,false],['UPLOAD_BUSY_RETRY_LATER',429,true],['PHOTO_PROCESSOR_NOT_READY',503,false],['UPSTREAM_UNAVAILABLE',502,true]]){const a=createV1({identify,replyHandler:async()=>{throw Object.assign(Error(code),{code,status});}}),o=res();await a(req('POST','/api/v1/replies',{}),o);check('retryability_'+code,()=>{assert.equal(o.statusCode,status);assert.equal(o.data.error.retryable,retryable);});}
 const {createData}=require('../lib/v1-data.cjs');for(const [db,code,status]of [[{code:'22023',message:'INVALID_ARGUMENT'},'INVALID_ARGUMENT',400],[{code:'23503',message:'foreign key violation'},'INVALID_ARGUMENT',400],[{code:'XX000',message:'hidden database detail'},'UPSTREAM_ERROR',502]]){const rpc=createData(async()=>Response.json(db,{status:400})).rpc;await assert.rejects(()=>rpc('fixture',{}),e=>e.code===code&&e.status===status);check('DB_argument_mapping_'+db.code,()=>assert(true));}
 console.log(JSON.stringify({evidence_type:'isolated_Node_handlers_and_synthetic_Auth_DB_transports_NOT_real_cloud_sessions',assertions,all_passed:true}));
})().catch(e=>{console.error(JSON.stringify({evidence_type:'isolated_Node_handlers_and_synthetic_transports',failed_step:e.test_step||'setup_or_transport',error:e.message}));console.error(e);process.exitCode=1;});
