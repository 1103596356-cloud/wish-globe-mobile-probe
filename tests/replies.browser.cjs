'use strict';
// Isolated real browser verifies refresh/photo ordering, not genuine Auth or cloud storage.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const wish='bbc8fc25-747b-4604-a77a-6ea1519519c1',reply='f0979edf-9577-48fa-bdb2-067628462dde',photo='805408fe-9a3d-4277-b91e-70c003b2ee2d';
(async()=>{const b=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});try{
 const c=await b.newContext();let hold=null,fail=false,loads=0;const jpeg=await require('sharp')({create:{width:50,height:40,channels:3,background:'#123456'}}).jpeg().toBuffer();
 await c.route('https://isolated.test/**',async route=>{const u=new URL(route.request().url());const send=(body,type='application/javascript')=>route.fulfill({status:200,body,contentType:type});
 if(u.pathname==='/replies.html')return send(fs.readFileSync(path.join(__dirname,'../replies.html')),'text/html');
 if(u.pathname==='/replies.js')return send(fs.readFileSync(path.join(__dirname,'../replies.js')));
 if(u.pathname==='/auth/config.js')return send("window.MVP_BACKEND_TEST={supabaseUrl:'https://backend.test',publishableKey:'TEST_ONLY',projectRef:'isolated'}");
 if(u.pathname.includes('/vendor/'))return send("window.supabase={createClient:()=>({auth:{getUser:async()=>({data:{user:{id:'TEST_ONLY_REAL_BROWSER_STUB'}}}),getSession:async()=>({data:{session:{access_token:'TEST_ONLY'}}})}})}");
 if(u.pathname==='/api/wishes')return send(JSON.stringify({rows:[{id:wish,region_code:'cn/shandong/qingdao/shinan'}]}),'application/json');
 if(u.pathname==='/api/replies'){loads++;if(loads>1)await new Promise(r=>{hold=r;});return route.fulfill({status:fail?503:200,contentType:'application/json',body:JSON.stringify(fail?{error:'UPSTREAM_UNAVAILABLE'}:{rows:[{id:reply,wish_id:wish,photo_id:photo}]})});}
 if(u.pathname==='/api/photos/'+photo)return send(jpeg,'image/jpeg');return send('','text/css');
 });
 const p=await c.newPage();await p.goto('https://isolated.test/replies.html?wish='+wish);await p.waitForFunction(()=>document.getElementById('readState').textContent.startsWith('已读取'));
 await p.locator('#refresh').click();await p.waitForFunction(()=>document.getElementById('refresh').disabled);const btn=p.locator('#replies button');assert(await btn.isDisabled(),'old photo actions must be disabled throughout refresh');while(!hold)await p.waitForTimeout(10);hold();await p.waitForFunction(()=>!document.getElementById('refresh').disabled);await btn.click();await p.locator('#replies img').waitFor();assert.equal(await p.locator('#replies img').evaluate(async x=>{await x.decode();return x.naturalWidth;}),50);
 fail=true;hold=null;await p.locator('#refresh').click();while(!hold)await p.waitForTimeout(10);hold();await p.waitForFunction(()=>!document.getElementById('refresh').disabled);assert.equal(await p.locator('#replies img').count(),1,'failed refresh must preserve visible photo');assert(await p.locator('#replies button').isDisabled(),'already-read action remains disabled after failed refresh');
 console.log('PASS isolated Chrome: stale photo actions disabled while refreshing; replacement card image decodes; failed refresh preserves image and previous button state');
 }finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
