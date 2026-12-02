'use strict';
// Isolated Chrome UI regression: SDK and Turnstile fixtures only, all network intercepted.
// Does not bypass production CAPTCHA, create accounts, submit OTPs or send SMS.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.join(__dirname,'..'),wish='bbc8fc25-747b-4604-a77a-6ea1519519c1';
const sdk=`window.supabase={createClient:()=>({auth:{getSession:async()=>{if(window.__deferSession)await new Promise(r=>window.__releaseSession=r);return {data:{session:window.__logged?{fixture:true}:null}}},getUser:async()=>({data:{user:window.__logged?{id:'00000000-0000-4000-8000-000000000001',phone:'8619900000001',phone_confirmed_at:'2026-12-01T00:00:00Z'}:null}}),signInWithOtp:async()=>{window.__otpCalls=(window.__otpCalls||0)+1;await new Promise(r=>setTimeout(r,30));return {error:null}},signOut:async()=>({})}})};`;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
 const results=[];let smsRequests=0;
 try{
 async function scenario(name,{logged=false,apiFail=false,deferSession=false}={},check){
  const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();const errors=[];let settingsFail=apiFail;
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(({logged,deferSession})=>{window.__logged=logged;window.__deferSession=deferSession;},{logged,deferSession});
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.pathname.includes('/otp')||u.pathname.includes('/verify')){smsRequests++;return route.abort();}
   if(u.hostname==='challenges.cloudflare.com')return route.fulfill({contentType:'application/javascript',body:`window.turnstile={render:(_s,o)=>{window.__captcha=o;return 'fixture';},reset:()=>{}};window.onPhoneCaptchaLoad();`});
   if(u.pathname==='/supabase/auth/v1/settings')return route.fulfill({status:settingsFail?503:200,contentType:'application/json',body:JSON.stringify(settingsFail?{}:{external:{phone:true}})});
   if(u.pathname==='/auth/vendor/supabase-2.119.0.js')return route.fulfill({contentType:'application/javascript',body:sdk});
   const file=path.join(root,decodeURIComponent(u.pathname));if(!file.startsWith(root+'/'))return route.abort();
   if(fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({contentType:file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':'application/javascript',body:fs.readFileSync(file)});
   return route.abort();
  });
  await page.goto('https://isolated-auth.invalid/auth/index.html?wish='+wish);
  await page.waitForFunction(()=>window.__captcha);
  await check(page,()=>{settingsFail=false;});
  assert.deepEqual(errors,[],name+': no JS errors');results.push({name,pass:true});await context.close();
 }
 await scenario('restored session explains disabled SMS and retains return wish',{logged:true},async page=>{
  await page.waitForFunction(()=>document.getElementById('sessionStatus').textContent.includes('服务端核验'));
  await page.evaluate(()=>window.__captcha.callback('CAPTCHA_TEST_ONLY'));
  assert(await page.locator('#sendCode').isDisabled());assert.match(await page.locator('#sendStatus').innerText(),/无需再次获取验证码/);
  assert.equal(await page.locator('#sendReturn').getAttribute('href'),'/replies.html?wish='+wish);assert(await page.locator('#sendReturn').isVisible());
 });
 await scenario('guest requires phone + CAPTCHA, expiry disables button',{},async page=>{
  await page.waitForFunction(()=>document.getElementById('authState').textContent.includes('没有会话'));
  assert(await page.locator('#sendCode').isDisabled());await page.locator('#phone').fill('19900000001');assert(await page.locator('#sendCode').isDisabled());
  await page.evaluate(()=>window.__captcha.callback('CAPTCHA_TEST_ONLY'));assert(await page.locator('#sendCode').isEnabled());assert.match(await page.locator('#sendStatus').innerText(),/发送条件已满足/);
  await page.evaluate(()=>window.__captcha['expired-callback']());assert(await page.locator('#sendCode').isDisabled());
 });
 await scenario('API error shows no-SMS retry and recovers',{apiFail:true},async(page,recover)=>{
  await page.waitForFunction(()=>document.getElementById('authState').textContent.includes('没有会话'));
  await page.locator('#phone').fill('19900000001');await page.evaluate(()=>window.__captcha.callback('CAPTCHA_TEST_ONLY'));
  assert(await page.locator('#sendCode').isDisabled());assert.match(await page.locator('#sendStatus').innerText(),/认证服务检查失败/);assert(await page.locator('#sendRetry').isVisible());
  recover();await page.locator('#sendRetry').click();await page.waitForFunction(()=>!document.getElementById('sendCode').disabled);assert(await page.locator('#sendRetry').isHidden());
 });
 await scenario('CAPTCHA cannot enable sending before session restoration completes',{deferSession:true},async page=>{
  await page.waitForFunction(()=>window.__releaseSession);await page.locator('#phone').fill('19900000001');await page.evaluate(()=>window.__captcha.callback('CAPTCHA_TEST_ONLY'));assert(await page.locator('#sendCode').isDisabled());assert.match(await page.locator('#sendStatus').innerText(),/正在恢复/);
  await page.evaluate(()=>window.__releaseSession());await page.waitForFunction(()=>!document.getElementById('sendCode').disabled);
 });
 await scenario('enabled button click reaches SDK once, then cooldown and CAPTCHA reset',{},async page=>{
  await page.waitForFunction(()=>document.getElementById('authState').textContent.includes('没有会话'));
  await page.locator('#phone').fill('19900000001');await page.evaluate(()=>window.__captcha.callback('CAPTCHA_TEST_ONLY'));
  await page.locator('#sendCode').click();await page.waitForFunction(()=>document.getElementById('smsState').textContent.includes('已受理'));
  assert.equal(await page.evaluate(()=>window.__otpCalls),1);assert(await page.locator('#sendCode').isDisabled());assert.match(await page.locator('#sendStatus').innerText(),/冷却/);
 });
 await scenario('cooldown survives page reload without sending',{},async page=>{
  await page.waitForFunction(()=>document.getElementById('authState').textContent.includes('没有会话'));
  await page.evaluate(()=>{localStorage.setItem('wish-task01-phone-fpxihvyjajswouvztwwa-resend-after',JSON.stringify(Date.now()+60000));});
  await page.reload();await page.waitForFunction(()=>window.__captcha&&document.getElementById('authState').textContent.includes('没有会话'));
  await page.locator('#phone').fill('19900000001');await page.evaluate(()=>window.__captcha.callback('CAPTCHA_TEST_ONLY'));assert(await page.locator('#sendCode').isDisabled());assert.match(await page.locator('#sendStatus').innerText(),/冷却/);
 });
 assert.equal(smsRequests,0);console.log(JSON.stringify({browser:'Chrome headless, 390x844',isolated:true,results,actual_sms_requests:smsRequests},null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
