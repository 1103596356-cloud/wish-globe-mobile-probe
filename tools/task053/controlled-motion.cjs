// Local route coverage only. Every API call and identity is intercepted in the isolated context.
const {chromium}=require('playwright');const fs=require('node:fs/promises');const assert=require('node:assert/strict');
const base=process.env.MOWINK_CHECK_URL||'http://127.0.0.1:9256/h5-preview-053/';
const out=process.env.MOWINK_CHECK_OUT||'task053-motion-fixture',district='cn/shandong/qingdao/shinan',city='cn/shandong/qingdao';
const wishId='11111111-1111-4111-8111-111111111111',replyId='22222222-2222-4222-8222-222222222222',pubId='33333333-3333-4333-8333-333333333333';
const regions=[['global','global','全球'],['cn','country','中国'],['cn/shandong','province','山东省'],['cn/shandong/qingdao','city','青岛市'],[district,'district','市南区'],['cn/shandong/rizhao','city','日照市'],['jp','country','日本'],['jp/kyoto','province','京都府']].map(([region_code,level,display_name])=>({region_code,level,display_name,wish_count:3,parent_code:region_code==='global'?null:region_code.includes('/')?region_code.slice(0,region_code.lastIndexOf('/')):'global',path:['global',...region_code==='global'?[]:region_code.split('/').map((_,i,a)=>a.slice(0,i+1).join('/'))]}));
const title='想再看看那条种满梧桐的老街。';const wish={id:wishId,region_code:district,text:title,first_published_at:'2026-12-17T12:00:00Z',created_at:'2026-12-17T12:00:00Z',updated_at:'2026-12-17T12:00:00Z',status:'published',accepting_replies:true,reply_limit:null,receive_days:null,reply_count:1,discovery_state:'open'};
const reply={id:replyId,wish_id:wishId,region_code:district,display_title:title,wish_text:title,text:'今天经过东山区，替你看了一眼。',taken_on:'2026-12-17',created_at:wish.created_at,is_recipient:true,read_at:null,photo_id:'fixture-photo',publication_id:pubId};
let state={};const route=(page,extra={})=>({page,...extra});
(async()=>{await fs.mkdir(out,{recursive:true});const b=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});const context=await b.newContext({viewport:{width:390,height:844},recordVideo:{dir:out,size:{width:390,height:844}}});const p=await context.newPage();
await context.route('**/auth/vendor/supabase-2.119.0.js',r=>{const session=state.anonymous?'null':`{access_token:'ISOLATED_ONLY',expires_at:Date.now()/1000+3600,user:{id:'isolated'}}`;return r.fulfill({contentType:'application/javascript',body:`window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:${session}}}),getUser:async()=>({data:{user:{id:'isolated',phone_confirmed_at:'2026-12-18',is_anonymous:false}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}})}`});});
let readCount=0,submitCount=0;const bytes=await fs.readFile('preview/assets/e341e12e2ffc1e3c334f3d06accc422bcfab7df8.jpeg');await context.route('**/api/v1/**',async r=>{const u=new URL(r.request().url()),path=u.pathname.slice('/api/v1'.length),q=u.searchParams;let data=[],status=200;if(path==='/photos/prepare'&&r.request().method()==='POST'){await new Promise(resolve=>setTimeout(resolve,800));return r.fulfill({contentType:'application/json',body:JSON.stringify({data:{photo:{id:'fixture-photo'}},meta:{},error:null})});}if(path==='/photos/fixture-photo/upload')return r.fulfill({contentType:'application/json',body:JSON.stringify({data:{processed:true},meta:{},error:null})});if(path==='/replies'&&r.request().method()==='POST'){submitCount++;return r.fulfill({contentType:'application/json',body:JSON.stringify({data:{id:replyId},meta:{},error:null})});}if(path==='/photos/fixture-photo')return r.fulfill({status:200,contentType:'image/jpeg',body:bytes});if(path.endsWith('/read')&&r.request().method()==='POST'){readCount++;state.unread=false;reply.read_at='2026-12-23T00:00:00Z';return r.fulfill({contentType:'application/json',body:JSON.stringify({data:{read:true},meta:{},error:null})});}if(path==='/h5/earth'&&state.earthDelay)await new Promise(r=>setTimeout(r,state.earthDelay));const w={...wish,status:state.draft?'draft':'published',discovery_state:state.discovery||'open',reply_count:state.replyCount??1};const item={...reply,is_recipient:state.recipient!==false,thanked_at:state.thanks?'2026-12-18':null,accepted_at:state.accepted?'2026-12-18':null};const replies=Array.from({length:state.replyCount??1},(_,i)=>({...item,id:i?`22222222-2222-4222-8222-22222222222${i}`:replyId}));
if(path==='/regions')data=q.has('q')?regions.filter(x=>x.level!=='global'):regions;else if(path==='/wishes')data=state.empty?[]:[w];else if(path==='/me/wishes/'+wishId){if(q.size===0&&!state.owned&&state.publicCount!==undefined)status=404;else data=w;}else if(path==='/me/wishes')data=state.empty?[]:[w];else if(path==='/mailbox')data=state.empty?[]:[w];else if(path==='/h5/summary')data={received_unread:state.unread?1:0,thanks_unread:state.thanks?1:0,latest_received:replyId,latest_thanks:replyId};else if(path==='/h5/replies')data=state.empty?[]:replies;else if(path==='/h5/reply/'+replyId)data=item;else if(path==='/public-replies')data=Array.from({length:state.publicCount||0},(_,i)=>({...item,id:i?`${pubId.slice(0,-1)}${i}`:pubId,photo_url:null}));else if(path==='/h5/earth')data={visible:!!state.visible,counts:{countries:state.empty?0:1,cities:state.empty?0:1,replies:state.empty?0:1},cities:state.empty?[]:[{region_code:city,replies:1}]};else if(path.startsWith('/h5/public-earth/')){status=state.hidden?404:state.error?500:200;data={counts:{countries:1,cities:1,replies:1}};}else if(r.request().method()!=='GET'){status=400;}
return r.fulfill({status,contentType:'application/json',body:JSON.stringify({data:status===200?data:null,meta:{total_count:Array.isArray(data)?data.length:1},error:status===200?null:{code:status===404?'NOT_FOUND':'ISOLATED_FAILURE'}})});});
const checks=[],errors=[],traces=[];
p.on('pageerror',error=>errors.push(error.message));
let documentCount=0;
const active=()=>p.locator('#app>.scene:not(.motion-pending):not(.motion-outgoing)').last();
const btn=name=>active().getByRole('button',{name,exact:true}).first();
const sequence=()=>p.evaluate(()=>window.MOWINK_MOTION_EVENTS?.at(-1)?.seq||0);
const ready=()=>p.waitForFunction(()=>document.querySelector('#app')?.dataset.routeState==='ready',null,{timeout:16000});
async function visit(target={},sample={}){
  state=sample;
  await p.goto(base+'?controlled='+(++documentCount)+'#'+new URLSearchParams(target),{waitUntil:'domcontentloaded'});
  await ready();
}
async function startAfter(before,label){
  return (await p.waitForFunction(({before,label})=>window.MOWINK_MOTION_EVENTS?.find(e=>e.seq>before&&e.kind==='start'&&e.label.includes(label)),{before,label},{timeout:3500})).jsonValue();
}
async function completed(operationId){
  return (await p.waitForFunction(id=>window.MOWINK_MOTION_EVENTS?.find(e=>e.operationId===id&&['finish','cancel'].includes(e.kind)),operationId,{timeout:4500})).jsonValue();
}
async function transition(label,act,{shared=false,frame}={}){
  const before=await sequence();
  await act();
  const start=await startAfter(before,label);
  if(shared){
    const match=await p.evaluate(id=>window.MOWINK_MOTION_EVENTS.find(e=>e.operationId===id&&e.kind==='shared-photo'),start.operationId);
    assert.ok(match?.samePhoto,'same decoded photo identity in current transition');
  }
  if(frame){await ready();assert.equal(await active().getAttribute('data-frame'),frame);}
  const end=await completed(start.operationId);
  assert.equal(end.kind,'finish');
  traces.push({start,end});
  return end;
}
async function check(name,fn){
  try{await fn();checks.push({name,result:'PASS'});console.log('PASS',name);}
  catch(error){checks.push({name,result:'FAIL',reason:error.message});console.log('FAIL',name,error.message.split('\n')[0]);await p.screenshot({path:out+'/fail-'+checks.length+'.png'}).catch(()=>{});}
}
await check('PUSH 1124:861 home to compose',async()=>{
  await visit();
  await transition('1124:861',()=>btn('寄出我的愿望').click(),{frame:'850:1297'});
});
await check('PUSH and POP 1127:689 and 1127:873',async()=>{
  await visit();
  await transition('1127:689',()=>btn('我的信箱').click(),{frame:'1084:902'});
  await transition('1127:873',()=>btn('返回').click(),{frame:'850:135'});
});
await check('PUSH 1124:1023 wish to reply',async()=>{
  await visit({page:'world',region:district,wish:wishId},{publicCount:0,owned:false});
  await transition('1124:1023',()=>btn('回应他的愿望').click(),{frame:'862:2151'});
});
await check('MATCH 1127:1376 and 1127:1606; paper tilt and restore; 1127:1043 and 1127:1206',async()=>{
  reply.read_at=null;
  await visit({page:'mail',tab:'received'});
  await active().locator('img[data-photo-id="fixture-photo"]').first().waitFor();
  const readRequest=p.waitForResponse(r=>r.url().endsWith('/read')&&r.status()===200,{timeout:5000});
  readRequest.catch(()=>{});
  await transition('1127:1376',()=>active().locator('.record-card').first().click(),{shared:true,frame:'1064:2378'});
  await readRequest;
  assert.equal(readCount,1);
  const article=active().locator('[data-layer="Article:transform"]').first();
  await article.scrollIntoViewIfNeeded();
  const r=await article.boundingBox();
  await p.mouse.move(r.x+r.width*.5,r.y+r.height*.5);await p.mouse.down();
  await p.mouse.move(r.x+r.width*.8,r.y+r.height*.35,{steps:5});
  const tilted=await article.evaluate(e=>({transform:e.style.transform,right:getComputedStyle(e.querySelector('.motion-paper-left')).opacity}));
  assert.match(tilted.transform,/rotateY\(0\./);
  assert.ok(Number(tilted.right)>0);
  await p.screenshot({path:out+'/paper-tilt.png'});
  await p.mouse.up();
  await article.evaluate(e=>Promise.allSettled(e.getAnimations().map(a=>a.finished)));
  assert.match(await article.evaluate(e=>e.style.transform),/rotateY\(0rad\)/);
  await transition('1127:1043',()=>btn('查看我的地球').click(),{frame:'1091:641'});
  await transition('1127:1206',()=>btn('返回').click(),{frame:'1064:2378'});
  await transition('1127:1606',()=>btn('返回').click(),{shared:true,frame:'1092:5032'});
  assert.equal(readCount,1);
});
await check('received 1111:762 references same fixture photo',async()=>{
  reply.read_at=null;
  await visit({}, {unread:true});
  await active().locator('[data-layer="Dialog / New Reply Reminder"] img[data-photo-id="fixture-photo"]').first().waitFor();
  await transition('1111:762',()=>btn('查看新消息').click(),{shared:true,frame:'1064:2378'});
});
await check('S025 icon only spins and upload stays single',async()=>{
  await visit({page:'reply',region:district,wish:wishId},{publicCount:0,owned:false,recipient:false});
  await p.locator('input[type=file]').setInputFiles('preview/assets/e341e12e2ffc1e3c334f3d06accc422bcfab7df8.jpeg');
  await active().locator('[data-layer="Field / Capture Date Inline"] input').waitFor();
  await p.getByLabel('拍摄日期').fill('2026-12-22');
  await active().getByRole('button',{name:/给TA回应|寄出这封回柬/}).first().click();
  const icon=p.locator('#app>.scene[data-frame="862:2470"] [data-layer="Icon / Loading"]');
  await icon.waitFor();
  const animations=await icon.evaluate(e=>[e.getAnimations().length,e.querySelector('.design-vector').getAnimations().length]);
  assert.deepEqual(animations,[0,1]);
  await p.screenshot({path:out+'/S025-submitting.png'});
  await p.waitForURL(u=>u.hash.includes('overlay=success'));await ready();assert.equal(submitCount,1);
});
await check('rapid navigation cancels current outgoing scene',async()=>{
  await visit();
  const sequenceBefore=await sequence();
  await btn('我的信箱').click();
  const start=await startAfter(sequenceBefore,'1127:689');
  await p.goBack({waitUntil:'commit'});
  const completion=await completed(start.operationId);
  assert.equal(completion.kind,'cancel');
  const pop=await startAfter(completion.seq,'1127:873');await completed(pop.operationId);
  assert.equal(await p.locator('#app>.scene').count(),1);
  assert.equal(await p.locator('.motion-outgoing,.motion-dim,[data-motion-shared-photo]').count(),0);
});
const events=await p.evaluate(()=>window.MOWINK_MOTION_EVENTS||[]);
await fs.writeFile(out+'/controlled-motion.json',JSON.stringify({scope:'Isolated controller and image fixture. Evidence does not establish true identity, data writes or device touch.',checks,errors,traces,events,readCount,submitCount},null,2));
const video=p.video();await context.close();if(video)await video.saveAs(out+'/controlled-motion.webm');await b.close();
if(checks.some(row=>row.result==='FAIL')||errors.length)process.exitCode=1;
})().catch(error=>{console.error(error);process.exitCode=1;});
