'use strict';
console.error('PRODUCTION_CAPTCHA_REQUIRES_NORMAL_CHROME: use native-session.cjs open/capture A|B; this legacy preparation command is disabled and will not request SMS.');process.exit(2);
// Visible genuine login only. Regression runner never requests SMS.
const fs=require('node:fs');const {cfg,hasState,statePath,saveState,identity,openBrowser,sanitize}=require('./runtime.cjs');
const role=process.argv[2];if(!['A','B'].includes(role))throw Error('Usage: node prepare-session.cjs A|B [--request-once]');
(async()=>{
 const browser=await openBrowser(false),context=await browser.newContext({...(hasState(role)?{storageState:statePath(role)}:{}),viewport:{width:1050,height:900}}),page=await context.newPage();let requested=false;const sendMarker=cfg.privateDir+'/'+role+'.sms-request-marker.json';
 // All normal business writes are blocked during login preparation.
 await context.route('**/*',async route=>{const r=route.request(),u=new URL(r.url());if(u.origin==='https://challenges.cloudflare.com')return route.continue();if(!['GET','HEAD','OPTIONS'].includes(r.method())){
  const allowed=u.origin===cfg.origin&&['/supabase/auth/v1/otp','/supabase/auth/v1/verify','/supabase/auth/v1/token'].includes(u.pathname);
  if(!allowed)return route.abort('blockedbyclient');
  if(u.pathname.endsWith('/otp')){if(!process.argv.includes('--request-once')||requested||fs.existsSync(sendMarker))return route.abort('blockedbyclient');requested=true;fs.writeFileSync(sendMarker,JSON.stringify({at:new Date().toISOString(),role}),{mode:0o600});let payload;try{payload=r.postDataJSON();}catch{return route.abort('blockedbyclient');}return route.continue({postData:JSON.stringify({...payload,create_user:false})});}
 }return route.continue();});
 await page.goto(cfg.origin+'/auth/index.html?wish='+cfg.wish,{waitUntil:'domcontentloaded',timeout:90000});
 await page.waitForFunction(()=>document.getElementById('configuration')?.textContent.includes('已配置'),{},{timeout:30000});
 const known=await identity(page).catch(()=>({ok:false}));if(known.ok){if(known.id!==cfg.users[role])throw Error('WRONG_REAL_USER_'+role);await saveState(context,role);console.log(JSON.stringify({role,state:'VALID_REAL_SESSION_REUSED',user_id:known.id}));await browser.close();return;}
 // The caller writes only a phone number into the private preparation input file.
 const input=cfg.privateDir+'/'+role+'.login-input.json';if(fs.existsSync(input)){
  const phone=JSON.parse(fs.readFileSync(input,'utf8')).phone;if(!/^1[3-9]\d{9}$/.test(phone||''))throw Error('INVALID_PRIVATE_PHONE_INPUT');await page.locator('#phone').fill(phone);fs.unlinkSync(input);
 }
 await page.evaluate(role=>{document.title='请帮我看一眼 · 真实账号 '+role+' 一次性登录';const banner=document.createElement('p');banner.textContent='自动验收账号 '+role+'：只在本页输入本人收到的短信验证码。不要在聊天中发送。';banner.setAttribute('role','status');document.querySelector('main').prepend(banner);},role);
 console.log(JSON.stringify({role,state:'VISIBLE_LOGIN_READY',sms_auto_request:process.argv.includes('--request-once')}));
 // User enters OTP in the genuine page. Never inspect/log OTP input or request payloads.
 let saved=false,verifyClicked=false;for(let attempt=0;attempt<600;attempt++){
  if(process.argv.includes('--request-once')&&!requested&&!fs.existsSync(sendMarker)&&await page.locator('#sendCode').isEnabled()){await page.locator('#sendCode').click();console.log(JSON.stringify({role,state:'SMS_REQUEST_CLICKED_ONCE'}));await page.locator('#otp').focus();}
  if(!verifyClicked&&await page.locator('#otp').evaluate(el=>el.validity.valid&&!!el.value)&&await page.locator('#verifyCode').isEnabled()){verifyClicked=true;await page.locator('#verifyCode').click();console.log(JSON.stringify({role,state:'USER_ENTERED_OTP_SUBMITTED_ONCE'}));}
  const result=await identity(page).catch(()=>({ok:false}));if(result.ok){if(result.id!==cfg.users[role])throw Error('WRONG_REAL_USER_'+role);await saveState(context,role);saved=true;console.log(JSON.stringify({role,state:'REAL_SESSION_SAVED',user_id:result.id}));break;}
  await page.waitForTimeout(2000);
 }
 if(!saved)throw Error('MANUAL_LOGIN_TIMEOUT_STATE_NOT_SAVED');await browser.close();
})().catch(e=>{console.error(sanitize(e));process.exitCode=1;});
