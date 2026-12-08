'use strict';
// Genuine sessions only. No synthetic identities, OTP requests, business creation or uploads.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {allowed}=require('./request-policy.cjs');
const {cfg,hasState,statePath,saveState,identity,openBrowser,sanitize}=require('./runtime.cjs');
const reportDir=path.join(cfg.root,'audit',new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Shanghai'}),'automated-'+new Date().toISOString().replace(/[:.]/g,'-'));
fs.mkdirSync(reportDir,{recursive:true});
const report={stage:'task03_real_two_user',started_at:new Date().toISOString(),source:'real Playwright contexts with genuine Supabase sessions',steps:[],http:[],blocked_requests:[],screenshots_private_images_masked:true,sms_requests:0,new_wishes:0,new_photo_uploads:0};
let browser;const contexts={},pages={};
function persist(){fs.writeFileSync(path.join(reportDir,'report.json'),JSON.stringify(report,null,2));const lines=['# 任务03双真实账号自动化验收',`开始：${report.started_at}`,`整体：${report.outcome||'running'}`,'','| 步骤 | 结果 | 证据/错误 |','|---|---|---|'];for(const s of report.steps)lines.push(`| ${s.name} | ${s.status} | ${JSON.stringify(s.result||s.error||'').replaceAll('|','/')} |`);fs.writeFileSync(path.join(reportDir,'report.md'),lines.join('\n')+'\n');}
async function step(name,fn){const s={name,started_at:new Date().toISOString()};report.steps.push(s);try{s.result=await fn();s.status='PASS';return s.result;}catch(e){s.status=e.blocked?'BLOCKED':'FAIL';s.error=sanitize(e);throw e;}finally{s.ended_at=new Date().toISOString();persist();}}
function block(message){return Object.assign(Error(message),{blocked:true});}
async function api(role,route,{method='GET',body,prefer}={}){
 const p=pages[role];const result=await p.evaluate(async({target,method,body,key,storageKey,prefer})=>{
  const state=JSON.parse(localStorage.getItem(storageKey)||'null');if(!state?.access_token)return {status:0,error:'NO_SESSION'};
  const r=await fetch(target,{method,headers:{apikey:key,Authorization:'Bearer '+state.access_token,...(body?{'Content-Type':'application/json'}:{}),...(prefer?{Prefer:prefer}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(40000)});
  const d=await r.json().catch(()=>null);return {status:r.status,data:d,contentRange:r.headers.get('content-range')};
 },{target:route,method,body,key:cfg.key,storageKey:cfg.storageKey,prefer});
 report.http.push({role,method,path:new URL(route,cfg.origin).pathname,status:result.status,error_code:result.data?.error||result.data?.code||null});return result;
}
async function dbSnapshot(){const rows={};for(const [table,select] of Object.entries({wishes:'id,owner_id,text,region_code,status,reply_limit,receive_days,expires_at,accepting_replies,created_at,updated_at',replies:'id,wish_id,author_id,text,taken_on,photo_id,photo_visibility,created_at,legacy_test',photos:'id,uploader_id,wish_id,status,processing_status,byte_size,sha256,processed_at'})){
 const r=await api('A',table==='wishes'?'/api/v1/me/wishes?limit=50':cfg.supabase+'/rest/v1/'+table+'?select='+select+'&order=id.asc');assert.equal(r.status,200,'Data API '+table);const data=table==='wishes'?r.data.data:r.data;assert(Array.isArray(data));rows[table]=data.sort((a,b)=>a.id.localeCompare(b.id));
 }return {scope:'authenticated A RLS-visible rows via live Supabase Data API (not admin/global Auth dump)',rows,counts:Object.fromEntries(Object.entries(rows).map(([k,v])=>[k,v.length]))};}
async function shot(role,name){const p=pages[role];await p.screenshot({path:path.join(reportDir,name+'.png'),fullPage:true,mask:[p.locator('img'),p.locator('input[type=tel]'),p.locator('#otp')]});}
(async()=>{
 try{
  await step('protected_sessions_present',async()=>{for(const role of ['A','B'])if(!hasState(role))throw block(role+'_REAL_SESSION_MISSING: prepare visible login once');return {both_protected_files_present:true};});
  browser=await openBrowser(!process.argv.includes('--headed'));
  for(const role of ['A','B']){
   contexts[role]=await browser.newContext({storageState:statePath(role),viewport:{width:1100,height:850}});
   // Fail-closed network policy. Login/OTP, all uploads and normal writes forbidden.
   await contexts[role].route('**/*',async route=>{const r=route.request(),u=new URL(r.url()),method=r.method();let body;try{body=r.postDataJSON();}catch{}
    const permitted=allowed(role,method,r.url(),body,report.before?.rows?.wishes?.find(w=>w.id===cfg.wish)?.text);
    if(u.pathname.endsWith('/otp'))report.sms_requests++;
    if(!permitted){report.blocked_requests.push({role,method,path:u.pathname});return route.abort('blockedbyclient');}return route.continue();
   });
   pages[role]=await contexts[role].newPage();
   await step(role+'_real_identity_and_refresh',async()=>{
    const p=pages[role];await p.goto(cfg.origin+'/replies.html?wish='+cfg.wish,{timeout:90000,waitUntil:'domcontentloaded'});await p.locator('#identity').filter({hasText:cfg.users[role]}).waitFor({timeout:60000});let id=await identity(p);assert(id.ok);assert.equal(id.id,cfg.users[role]);await p.reload({timeout:60000,waitUntil:'domcontentloaded'});await p.locator('#identity').filter({hasText:id.id}).waitFor({timeout:60000});await p.waitForFunction(()=>!document.getElementById('refresh').disabled&&document.getElementById('readState').textContent.startsWith('已读取'));const after=await identity(p);assert(after.ok);assert.equal(after.id,id.id);await saveState(contexts[role],role);return {user_id:id.id,refresh_same_real_user:true};
   });
  }
  assert.notEqual(report.steps.find(x=>x.name==='A_real_identity_and_refresh').result.user_id,report.steps.find(x=>x.name==='B_real_identity_and_refresh').result.user_id);
  report.before=await step('database_before_RLS_snapshot',dbSnapshot);
  fs.writeFileSync(path.join(reportDir,'database-before.json'),JSON.stringify(report.before,null,2));
  await step('B_reads_existing_real_reply',async()=>{await pages.B.locator('#refresh').click();const card=pages.B.locator('#replies article').filter({hasText:cfg.reply});await card.waitFor();assert.match(await card.innerText(),new RegExp(cfg.photo));const r=await api('B','/api/replies?wish='+cfg.wish);assert.equal(r.status,200);const reply=r.data.rows.find(x=>x.id===cfg.reply);assert(reply);assert.equal(reply.author_id,cfg.users.B);await shot('B','B-existing-reply');return {reply_id:reply.id,author_id:reply.author_id};});
  await step('A_reads_B_private_photo_UI_API_bytes',async()=>{const p=pages.A;await p.locator('#refresh').click();const card=p.locator('#replies article').filter({hasText:cfg.reply});await card.waitFor();const responsePromise=p.waitForResponse(r=>new URL(r.url()).pathname==='/api/photos/'+cfg.photo,{timeout:60000});await card.getByRole('button',{name:'以当前身份读取私有照片'}).click();const response=await responsePromise;assert.equal(response.status(),200);assert.match(response.headers()['content-type'],/^image\/jpeg/);const bytes=await response.body();const sha=crypto.createHash('sha256').update(bytes).digest('hex');assert.equal(sha,cfg.photoSha);assert.equal(bytes.length,cfg.photoBytes);const image=card.locator('img');await image.waitFor();await image.evaluate(async img=>{await img.decode();if(!img.naturalWidth||!img.naturalHeight)throw Error('IMAGE_DECODE_FAILED');});await shot('A','A-private-photo-read-masked');report.http.push({role:'A',method:'GET',path:'/api/photos/'+cfg.photo,status:200,bytes:bytes.length,sha256:sha});return {photo_id:cfg.photo,status:200,bytes:bytes.length,sha256:sha,image_decoded:true,private_image_saved_to_disk:false};});
  await step('B_seven_day_duplicate_two_requests',async()=>{const existing=report.before.rows.replies.find(r=>r.id===cfg.reply);if(!existing||Date.now()-Date.parse(existing.created_at)>=7*86400000)throw block('EXISTING_REPLY_OUTSIDE_SEVEN_DAYS: no new data created');const body={wish_id:cfg.wish,photo_id:'00000000-0000-4000-8000-000000000000',text:'automated-denial-check',taken_on:new Date().toISOString().slice(0,10),visibility:'private'};const responses=await Promise.all([0,1].map(()=>api('B','/api/replies',{method:'POST',body:{...body,request_id:crypto.randomUUID()}})));for(const r of responses){assert.equal(r.status,429);assert.equal(r.data.error,'REPLY_TOO_FREQUENT');}return {concurrent_requests:2,distinct_request_ids:true,statuses:responses.map(r=>r.status),error_code:'REPLY_TOO_FREQUENT',no_new_photo_or_reply:true};});
  await step('B_cannot_modify_A_wish',async()=>{const original=report.before.rows.wishes.find(w=>w.id===cfg.wish);assert(original);const r=await api('B',cfg.supabase+'/rest/v1/wishes?id=eq.'+cfg.wish,{method:'PATCH',body:{text:original.text},prefer:'return=representation'});const denied=(r.status===200&&Array.isArray(r.data)&&r.data.length===0)||[401,403].includes(r.status);assert(denied,'Unauthorized update unexpectedly affected rows');return {method:'PATCH',no_op_payload:true,status:r.status,affected_rows:Array.isArray(r.data)?r.data.length:null,error_code:r.data?.code||null};});
  await step('A_self_reply_rejected',async()=>{const r=await api('A','/api/replies',{method:'POST',body:{wish_id:cfg.wish,photo_id:'00000000-0000-4000-8000-000000000000',request_id:crypto.randomUUID(),text:'automated-denial-check',taken_on:new Date().toISOString().slice(0,10),visibility:'private'}});assert.equal(r.status,403);assert.equal(r.data.error,'SELF_REPLY_FORBIDDEN');return {status:r.status,error_code:r.data.error};});
  await step('anonymous_private_photo_denied',async()=>{const r=await browser.newContext();try{const response=await r.request.get(cfg.origin+'/api/photos/'+cfg.photo,{timeout:45000});assert.equal(response.status(),401);return {status:response.status()};}finally{await r.close();}});
  report.outcome='PASS';
 }catch(e){report.outcome=e.blocked?'BLOCKED':'FAIL';report.error=sanitize(e);}
 finally{
  if(pages.A){try{const after=await dbSnapshot();report.after=after;fs.writeFileSync(path.join(reportDir,'database-after.json'),JSON.stringify(after,null,2));const unchanged=JSON.stringify(after)===JSON.stringify(report.before);report.steps.push({name:'database_counts_and_key_rows_unchanged',status:unchanged?'PASS':'FAIL',result:{unchanged,before_counts:report.before?.counts,after_counts:after.counts}});if(!unchanged)report.outcome='FAIL';}catch(e){report.steps.push({name:'database_after_snapshot',status:'BLOCKED',error:sanitize(e)});if(report.outcome==='PASS')report.outcome='BLOCKED';}}
  for(const role of ['A','B'])if(contexts[role]){try{const id=await identity(pages[role]);if(id.ok&&id.id===cfg.users[role])await saveState(contexts[role],role);}catch{}}
  if(browser)await browser.close();report.finished_at=new Date().toISOString();persist();console.log(JSON.stringify({outcome:report.outcome,report:path.relative(cfg.root,reportDir),steps:report.steps.map(s=>({name:s.name,status:s.status})),sms_requests:report.sms_requests}));if(report.outcome!=='PASS')process.exitCode=2;
 }
})();
