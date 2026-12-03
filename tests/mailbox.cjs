'use strict';
const assert=require('node:assert/strict'),{Readable}=require('node:stream'),{queryParams,createHandler}=require('../lib/mailbox.cjs');
const id='f0979edf-9577-48fa-bdb2-067628462dde';
(async()=>{
 for(const q of ['tab=bad','limit=100','limit=0','tab=received&owner_id=x','tab=sent&wish='+id,'tab=received&cursor=bad','tab=sent&tab=received','cursor='+Buffer.from(JSON.stringify({id,created_at:'bad'})).toString('base64url')])assert.throws(()=>queryParams(q));
 const valid=Buffer.from(JSON.stringify({created_at:'2026-12-02T06:00:51Z',id})).toString('base64url');assert.equal(queryParams('tab=received&cursor='+valid).p_before_id,id);
 let calls=[];const handle=createHandler({identify:async()=>({token:'ISOLATED_TEST_ONLY'}),fetcher:async(url,opts)=>{calls.push({url,args:JSON.parse(opts.body)});return {ok:true,json:async()=>({rows:[],has_more:false,next_cursor:null,unread_count:0})};}});
 function req(method,url,body=''){const r=Readable.from([Buffer.from(body)]);r.method=method;r.url=url;return r;}
 const res={json(x){this.value=x;return this;}};
 await handle(req('GET','/api/mailbox?tab=replied&limit=10'),res,'/api/mailbox');assert.equal(calls[0].url,'https://fpxihvyjajswouvztwwa.supabase.co/rest/v1/rpc/task04_mailbox_list');assert.equal(calls[0].args.p_tab,'replied');
 await assert.rejects(handle(req('POST','/api/mailbox/replies/'+id+'/read','{"recipient_id":"spoof"}'),res,'/api/mailbox/replies/'+id+'/read'),e=>e.code==='INVALID_MAILBOX_BODY');
 await handle(req('POST','/api/mailbox/replies/'+id+'/read','{}'),res,'/api/mailbox/replies/'+id+'/read');assert.deepEqual(calls[1].args,{p_reply_id:id});
 const denied=createHandler({identify:async()=>{throw Object.assign(Error('LOGIN_REQUIRED'),{status:401});},fetcher:async()=>{throw Error('Must not fetch');}});await assert.rejects(denied(req('GET','/api/mailbox'),res,'/api/mailbox'),e=>e.status===401);
 console.log('PASS: mailbox query/cursor whitelist, fixed RPC, recipient spoof rejection, anonymous denial');
})().catch(e=>{console.error(e);process.exitCode=1;});
