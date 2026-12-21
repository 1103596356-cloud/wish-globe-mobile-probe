const {chromium}=require('playwright');
const fs=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const assert=require('node:assert/strict');
const origin=process.env.REVIEW_ORIGIN||'http://127.0.0.1:9252';
const root=origin+'/h5-preview-052/';
const out='task052-evidence';
const privateDir=process.env.FROZEN_PRIVATE_DIR||'/Users/wangyijie/Documents/ChatGPT/请帮我看一眼/.local-private/h5-acceptance';
const records=[];
async function settled(p){await p.waitForFunction(()=>document.querySelector('.scene')&&document.querySelector('#app')?.getAttribute('aria-busy')==='false',null,{timeout:90000});await p.evaluate(()=>document.fonts.ready);}
async function open(p,params){await p.goto(root+'#'+new URLSearchParams(params));await settled(p);}
async function login(page,account){
 if(process.env.REVIEW_USE_SAVED_SESSIONS==='1'){
  const cache=path.join(privateDir,account+'.052.browser.json');
  const saved=JSON.parse(await fs.readFile(cache,'utf8').catch(()=>fs.readFile(path.join(privateDir,account+'.browser.json'),'utf8')));
  const source=saved.origins.flatMap(item=>item.localStorage).find(item=>item.name==='mowink-h5-auth');
  if(!source)throw new Error('Saved authorized session missing');
  await page.goto(root+'test-access.html');
  await page.evaluate(value=>localStorage.setItem('mowink-h5-052-auth',value),source.value);
  await page.goto(root);await settled(page);
  const accountCheck=await api(page,'GET','/h5/earth');assert.equal(accountCheck.status,200,'Stored real session is no longer usable');
  // Preserve rotated refresh token locally and privately for the next independent review.
  const replacement=await page.evaluate(()=>localStorage.getItem('mowink-h5-052-auth'));
  source.value=replacement;await fs.writeFile(cache,JSON.stringify(saved),{mode:0o600});
  return;
 }
 const key=(await fs.readFile(path.join(privateDir,'issuer.key'),'utf8')).trim();
 const res=await fetch('https://fpxihvyjajswouvztwwa.supabase.co/functions/v1/mowink-h5-test-issuer?account='+account,{method:'POST',headers:{'x-mowink-test-key':key}});assert.equal(res.status,200);
 await page.goto(root+'test-access.html');await page.locator('input').fill((await res.json()).token_hash);await page.locator('form button').click();await page.waitForURL(u=>u.pathname==='/h5-preview-052/',{timeout:90000});await settled(page);
}
async function api(p,method,route,body){return p.evaluate(async request=>{
 const auth=JSON.parse(localStorage.getItem('mowink-h5-052-auth')||'null');const response=await fetch('/api/v1'+request.route,{method:request.method,headers:{...(auth?.access_token?{Authorization:'Bearer '+auth.access_token}:{}),...(request.body?{'Content-Type':'application/json'}:{})},...(request.body?{body:JSON.stringify(request.body)}:{})});
 return {status:response.status,...await response.json()};
 },{method,route,body});}
async function capture(page,name,selectors){
 await settled(page);const metrics=await page.evaluate(selectors=>{
  const rect=e=>{const a=e.getBoundingClientRect();return {x:a.x,y:a.y,width:a.width,height:a.height,right:a.right,bottom:a.bottom};};
  const textRect=e=>{const range=document.createRange();range.selectNodeContents(e);return rect(range);};
  const items=[];for(const selector of selectors)for(const e of document.querySelectorAll(selector)){
   const r=rect(e),s=getComputedStyle(e);const hit=document.elementFromPoint(r.x+r.width/2,Math.min(innerHeight-1,r.y+r.height/2));
   if(r.width>0&&r.height>0)items.push({selector,layer:e.dataset.layer||null,rect:r,scrollWidth:e.scrollWidth,clientWidth:e.clientWidth,scrollHeight:e.scrollHeight,clientHeight:e.clientHeight,display:s.display,position:s.position,overflowX:s.overflowX,overflowY:s.overflowY,text:e.classList.contains('design-text')?textRect(e):null,centerHit:e.contains(hit)||hit===e});
  }
  const markers=[...document.querySelectorAll('.markers button')].map(rect);let overlap=0;for(let i=0;i<markers.length;i++)for(let j=i+1;j<markers.length;j++){const a=markers[i],b=markers[j];if(a.x<b.right&&a.right>b.x&&a.y<b.bottom&&a.bottom>b.y)overlap++;}
  return {frame:document.querySelector('.scene')?.dataset.frame,viewport:{width:innerWidth,height:innerHeight},rootOverflow:document.documentElement.scrollWidth>innerWidth,items,markerCount:markers.length,markerOverlap:overlap};
 },selectors);
 await page.screenshot({path:out+'/actual/'+name+'.png'});await fs.writeFile(out+'/metrics/'+name+'.json',JSON.stringify(metrics,null,2));
 console.log('CAPTURE',name,metrics.frame,'overflow',metrics.rootOverflow,'markers',metrics.markerCount,'overlap',metrics.markerOverlap);records.push({name,...metrics});return metrics;
}
(async()=>{
 const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
 const [G,A,B]=await Promise.all([0,1,2].map(async()=>{const c=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});const p=await c.newPage();p.setDefaultTimeout(45000);p.on('pageerror',e=>console.log('PAGE_ERROR',e.message));return p;}));
 try{
 if(process.env.REVIEW_A_ONLY!=='1'){
 await open(G,{page:'world'});await capture(G,'home-390',['.flow-world-header','.flow-search-field','.flow-world-footer','.flow-primary','.markers button']);
 await G.getByRole('button',{name:'搜索国家、城市或地区',exact:true}).first().click();await G.getByLabel('搜索地点').fill('京');await G.locator('.record-card').first().waitFor();await G.waitForTimeout(600);await capture(G,'search-390',['.flow-search-expanded','.flow-location-row','.flow-location-name','.flow-location-count','.flow-search-list-scroll']);
 await open(G,{page:'login'});await capture(G,'auth-390',['.flow-auth-main','.flow-phone','.flow-phone-input','.flow-primary','.flow-auth-footer']);
 }
 if(process.env.REVIEW_PUBLIC_ONLY==='1'){
  const ids=JSON.parse(await fs.readFile(out+'/review-wishes.json','utf8'));const long=ids.find(x=>x.label==='long').id,short=ids.find(x=>x.label==='short').id;
  for(const [width,height] of [[390,844],[320,640],[375,640],[430,900]]){
   await G.setViewportSize({width,height});
   await open(G,{page:'world',wish:short,region:'cn/shandong/qingdao/shinan'});await capture(G,`public-wish-short-${width}x${height}`,['.flow-wish-sheet','.flow-wish-scroll','.flow-wish-heading','.flow-wish-metadata','.flow-wish-count','.flow-wish-action','.flow-wish-action .flow-primary']);
   await open(G,{page:'world',wish:long,region:'cn/shandong/qingdao/shinan'});await capture(G,`public-wish-long-${width}x${height}`,['.flow-wish-sheet','.flow-wish-scroll','.flow-wish-heading','.flow-wish-metadata','.flow-wish-count','.flow-wish-action','.flow-wish-action .flow-primary']);
   await G.locator('.flow-wish-scroll').evaluate(e=>e.scrollTop=e.scrollHeight);await capture(G,`public-wish-long-scrolled-${width}x${height}`,['.flow-wish-sheet','.flow-wish-scroll','.flow-wish-metadata','.flow-wish-count','.flow-wish-action','.flow-wish-action .flow-primary']);
   await open(G,{page:'world',region:'cn/shandong/qingdao/shinan'});await capture(G,`public-district-${width}x${height}`,['.markers button','.flow-world-header','.flow-world-footer']);
   await open(G,{page:'search'});await G.getByLabel('搜索地点').fill('京');await G.locator('.record-card').first().waitFor();await G.waitForTimeout(500);await capture(G,`public-search-${width}x${height}`,['.flow-search-list-scroll','.flow-location-row','.flow-location-name','.flow-location-count']);
   await G.getByLabel('搜索地点').fill('TASK052_EMPTY_SEARCH_RESULT');await G.waitForFunction(()=>document.querySelectorAll('.record-card').length===0);await capture(G,`public-search-empty-${width}x${height}`,['.flow-search-list-scroll','.flow-search-list']);
   await open(G,{page:'login'});await G.getByLabel('手机号').focus();await capture(G,`public-auth-${width}x${height}`,['.flow-phone','.flow-phone-input','.flow-primary','.flow-auth-footer']);
  }
  return;
 }
 if(process.env.REVIEW_A_ONLY==='1'){
  await login(A,'A');
  for(const [width,height] of [[390,844],[320,640],[375,640],[430,900]]){
   await A.setViewportSize({width,height});
   await open(A,{page:'mail',tab:'sent'});await capture(A,`private-mail-${width}x${height}`,['.flow-mail-container','.flow-mail-tabs','.flow-record-strip','.flow-postcard','.flow-card-body','.flow-card-top','.flow-card-bottom','.flow-primary','[data-layer="Button / Secondary Navigation"]']);
   if(await A.locator('.flow-record-strip').count()){
    await A.locator('.flow-mail-container').evaluate(e=>e.scrollTop=e.scrollHeight);await A.locator('.flow-record-strip').evaluate(e=>e.scrollLeft=e.scrollWidth);await capture(A,`private-mail-long-${width}x${height}`,['.flow-mail-container','.flow-postcard','.flow-card-body','.flow-card-bottom','.flow-primary']);
   }
   await open(A,{page:'mail',tab:'received'});await A.waitForTimeout(900);await capture(A,`private-received-${width}x${height}`,['.flow-mail-tabs','.flow-record-strip','.flow-postcard','.flow-card-body','.flow-card-bottom','.flow-card-visual','.flow-primary']);
   await open(A,{page:'mail',tab:'replied'});await capture(A,`private-replied-${width}x${height}`,['.flow-mail-tabs','.flow-record-strip','.flow-postcard','.flow-card-body','.flow-card-bottom','.flow-primary']);
   await open(A,{page:'compose',region:'cn/shandong/qingdao/shinan'});await A.getByLabel('愿望正文').fill('TASK052 未保存确认测试');await A.getByRole('button',{name:'草稿箱'}).click();await A.waitForFunction(()=>document.querySelector('.scene')?.dataset.frame==='1059:2215');await capture(A,`private-confirm-${width}x${height}`,['.flow-confirm-dialog','.flow-confirm-title','.flow-confirm-body','.flow-confirm-dialog .flow-primary']);await A.getByRole('button',{name:'不保存，直接离开'}).click();await settled(A);
   await open(A,{page:'earth',overlay:'display'});await capture(A,`private-earth-${width}x${height}`,['.flow-earth-sheet','.flow-earth-body','.flow-earth-option','.flow-earth-sheet .flow-primary']);
   const checkbox=A.getByRole('button',{name:'允许展示主题与汇总数量',exact:true}).first();if(await checkbox.count())await checkbox.click();await settled(A);await capture(A,`private-earth-changed-${width}x${height}`,['.flow-earth-sheet','.flow-earth-body','.flow-earth-option','.flow-earth-sheet .flow-primary']);
   // A checkbox toggle is only a local display draft. Never click Save in this visual review.
  }
  return;
 }
 await Promise.all([login(A,'A'),login(B,'B')]);
 let ids;try{ids=JSON.parse(await fs.readFile(out+'/review-wishes.json','utf8'));}catch{}
 if(!ids){ids=[];for(const [label,text] of [['long','TASK052 验收长正文。'+('想再看看小时候常经过的街道、旧书店和候车站，尤其想知道今天的树荫与那时有什么不同。'.repeat(11))],['short','TASK052 验收愿望：想看看此刻的街道。'],['second','TASK052 验收光点：想看看远方的老街。']]){const response=await api(A,'POST','/wishes',{text:text.slice(0,490),region_code:'cn/shandong/qingdao/shinan',status:'published',request_id:crypto.randomUUID()});assert.ok([200,201].includes(response.status),JSON.stringify({status:response.status,error:response.error?.code}));ids.push({label,id:response.data.id});await fs.writeFile(out+'/review-wishes.json',JSON.stringify(ids,null,2));}}
 const long=ids.find(x=>x.label==='long').id,short=ids.find(x=>x.label==='short').id;
 await open(B,{page:'world',region:'cn/shandong/qingdao/shinan',wish:short});await capture(B,'wish-short-390',['.flow-wish-sheet','.flow-wish-scroll','.flow-wish-heading','.flow-wish-metadata','.flow-wish-count','.flow-wish-action']);
 await open(B,{page:'world',region:'cn/shandong/qingdao/shinan',wish:long});await capture(B,'wish-long-390',['.flow-wish-sheet','.flow-wish-scroll','.flow-wish-heading','.flow-wish-heading .design-text','.flow-wish-metadata','.flow-wish-count','.flow-wish-action']);
 await B.locator('.flow-wish-scroll').evaluate(e=>e.scrollTop=e.scrollHeight);await capture(B,'wish-long-scrolled-390',['.flow-wish-sheet','.flow-wish-scroll','.flow-wish-metadata','.flow-wish-count','.flow-wish-action']);
 await open(B,{page:'world',region:'cn/shandong/qingdao/shinan'});await capture(B,'district-390',['.markers button','.flow-world-header','.flow-world-footer']);
 await open(A,{page:'mail',tab:'sent'});await capture(A,'mail-390',['.flow-record-strip','.flow-postcard','.flow-card-body','.flow-card-top','.flow-card-bottom']);
 await A.locator('.flow-record-strip').evaluate(e=>e.scrollLeft=e.scrollWidth);await capture(A,'mail-long-card-390',['.flow-record-strip','.flow-postcard','.flow-card-body','.flow-card-bottom']);
 await open(A,{page:'compose',region:'cn/shandong/qingdao/shinan'});await A.getByLabel('愿望正文').fill('TASK052 未保存确认测试');await A.getByRole('button',{name:'草稿箱'}).click();await A.waitForFunction(()=>document.querySelector('.scene')?.dataset.frame==='1059:2215');await capture(A,'confirm-390',['.flow-confirm-dialog','.flow-confirm-title','.flow-confirm-body','.flow-confirm-dialog .flow-primary']);await A.getByRole('button',{name:'不保存，直接离开'}).click();await settled(A);
 await open(A,{page:'earth',overlay:'display'});await capture(A,'earth-settings-390',['.flow-earth-sheet','.flow-earth-body','.flow-earth-option','.flow-earth-sheet .flow-primary']);
 const choice=A.getByRole('button',{name:'允许展示主题与汇总数量',exact:true}).first();if(await choice.count())await choice.click();await settled(A);await capture(A,'earth-settings-changed-390',['.flow-earth-sheet','.flow-earth-body','.flow-earth-option','.flow-earth-sheet .flow-primary']);
 for(const width of[320,375,430])for(const height of[640,900]){
  await Promise.all([G,A,B].map(p=>p.setViewportSize({width,height})));
  await open(G,{page:'search'});await G.getByLabel('搜索地点').fill('中国');await G.locator('.record-card').first().waitFor();await G.waitForTimeout(500);await capture(G,`search-${width}x${height}`,['.flow-search-list-scroll','.flow-location-row','.flow-location-name','.flow-location-count']);
  await open(B,{page:'world',region:'cn/shandong/qingdao/shinan',wish:long});await capture(B,`wish-long-${width}x${height}`,['.flow-wish-sheet','.flow-wish-scroll','.flow-wish-heading','.flow-wish-metadata','.flow-wish-count','.flow-wish-action']);
  await open(A,{page:'mail',tab:'sent'});await capture(A,`mail-${width}x${height}`,['.flow-record-strip','.flow-postcard','.flow-card-body','.flow-card-bottom']);
  await open(G,{page:'login'});await G.getByLabel('手机号').focus();await capture(G,`auth-${width}x${height}`,['.flow-phone','.flow-phone-input','.flow-primary','.flow-auth-footer']);
  await open(A,{page:'earth',overlay:'display'});await capture(A,`earth-settings-${width}x${height}`,['.flow-earth-sheet','.flow-earth-body','.flow-earth-option','.flow-earth-sheet .flow-primary']);
 }
 }catch(error){console.log('FAIL',error.message);process.exitCode=1;for(const [name,p]of [['A',A],['B',B],['G',G]])await p.screenshot({path:out+'/actual/fail-'+name+'.png'}).catch(()=>{});}
 finally{await fs.writeFile(out+'/metrics/'+(process.env.REVIEW_PUBLIC_ONLY==='1'?'run-public.json':process.env.REVIEW_A_ONLY==='1'?'run-private-A.json':'run.json'),JSON.stringify({origin,records},null,2));await browser.close();}
})();
