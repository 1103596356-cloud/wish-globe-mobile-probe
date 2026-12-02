(() => {
  'use strict';
  const cfg = window.MVP_BACKEND_TEST;
  const $ = id => document.getElementById(id);
  const records = {};
  const events = [];
  let client = null, user = null, previewUrl = null;
  let sending=false, verifying=false, phoneEnabled=false, captchaToken='', captchaWidget=null;
  let authChecked=false, phoneCheck='pending';
  const busy = new Set();
  const root = cfg?.supabaseUrl || '';
  const ns = 'wish-task01-phone-' + (cfg?.projectRef || 'unconfigured');
  const expectedKey = ns + '-expected-user';
  const pendingKey = ns + '-pending-files';
  const cooldownKey = ns + '-resend-after';
  const actions = ['sendCode','verifyCode','recheck','signOut','checkApi','checkDb','checkStorage','cleanup'];
  const sanitize = value => String(value || '').replace(/Bearer\s+\S+|eyJ[A-Za-z0-9_.-]+|sb_(?:secret|publishable)_[A-Za-z0-9_-]+/g,'[redacted]').replace(/(?:\+?86)?1[3-9]\d{9}/g,'[phone]').replace(/\b\d{6,10}\b/g,'[digits]').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[email]').slice(0,350);
  function record(id, state, detail) {
    const value = { state, detail: sanitize(detail), checkedAt: new Date().toISOString(), userId: user?.id || null };
    records[id] = value;
    $(id).dataset.state = state;
    $(id).textContent = value.detail;
    events.unshift(value.checkedAt + ' ' + id + ' ' + state + ': ' + value.detail);
    $('events').textContent = events.slice(0,16).join('\n');
  }
  function read(storage, key, fallback) { try { return JSON.parse(storage.getItem(key) || 'null') ?? fallback; } catch { return fallback; } }
  function write(storage, key, value) { storage.setItem(key,JSON.stringify(value)); }
  async function request(input, options = {}) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (options.signal?.aborted) controller.abort();
    options.signal?.addEventListener('abort',abort,{once:true});
    const timer = setTimeout(abort,15000);
    try {
      const original=new URL(typeof input==='string'?input:input.url,root);
      const target=original.origin===root?'/supabase'+original.pathname+original.search:input;
      const response=await fetch(target,{...options,signal:controller.signal});
      const pathname=new URL(typeof input==='string'?input:input.url,root).pathname;
      if(['/auth/v1/otp','/auth/v1/verify','/auth/v1/logout'].includes(pathname)) {
        events.unshift(new Date().toISOString()+' '+pathname+' HTTP '+response.status+' request_id='+sanitize(response.headers.get('x-request-id')||response.headers.get('sb-request-id')||'不可见'));
      }
      return response;
    }
    finally { clearTimeout(timer); options.signal?.removeEventListener('abort',abort); }
  }
  const timeout = promise => {
    let timer;
    return Promise.race([promise,new Promise((_,reject) => {timer=setTimeout(() => reject(new Error('操作超时，请检查当前网络；未判定为通过')),20000);})]).finally(() => clearTimeout(timer));
  };
  function resetAuth() {
    user = null;
    window.WishTask02?.identityChanged(null);
    $('sessionStatus').textContent = '尚未登录';
    $('userId').textContent = '用户 UUID：—';
    $('sessionPhone').textContent = '';
  }
  const cooldown=()=>Math.max(0,Math.ceil((Number(read(localStorage,cooldownKey,0))-Date.now())/1000));
  function readyToSend(){return !!client&&cfg.smsReady===true&&phoneEnabled&&!!cfg.captchaSiteKey&&!!captchaToken&&!user&&authChecked&&/^1[3-9]\d{9}$/.test($('phone').value.trim());}
  function buttons() {
    const available = !!client;
    for (const id of actions) $(id).disabled = !available;
    const seconds=cooldown();
    $('sendCode').disabled = !readyToSend() || seconds>0 || sending;
    $('sendCode').textContent=user?'当前已登录':seconds>0?'等待 '+seconds+' 秒后可重发':'获取短信验证码';
    let reason='';
    if(!available)reason='认证页面尚未就绪，请查看下方配置状态。';
    else if(user)reason='当前会话已由 Supabase 核验，无需再次获取验证码；请直接返回回柬页。';
    else if(sending)reason='正在提交本次短信请求，请勿重复点击。';
    else if(phoneCheck==='pending'||phoneCheck==='checking')reason='正在检查认证服务；检查完成前暂不发送短信。';
    else if(!phoneEnabled)reason=phoneCheck==='disabled'?'测试项目尚未启用手机号认证，未开放发送。':'认证服务检查失败，不能发送短信。请点击下方“重新检查认证服务”，该操作不发短信。';
    else if(!authChecked)reason='正在恢复并核验现有登录会话，请稍候；尚未发送短信。';
    else if(cfg.smsReady!==true)reason='测试站短信发送配置未就绪。';
    else if(seconds>0)reason='发送冷却中，还需等待 '+seconds+' 秒。';
    else if(!/^1[3-9]\d{9}$/.test($('phone').value.trim()))reason='请填写有效的 11 位中国大陆手机号。';
    else if(!cfg.captchaSiteKey||!captchaToken)reason='请完成人机验证；过期后需重新验证。';
    else reason='发送条件已满足；点击后才会请求真实短信。';
    $('sendStatus').textContent=reason;
    $('sendCode').setAttribute('aria-describedby','sendStatus');
    $('sendRetry').hidden=!!user||!['failed','disabled'].includes(phoneCheck);
    $('sendRetry').disabled=busy.has('checkApi');
    $('sendReturn').hidden=!user;
    $('sendReturn').href=$('replyReturn').getAttribute('href')||'/replies.html';
    if(user)$('captchaStatus').textContent='当前会话已登录，无需重复人机验证或发送短信。';
    $('verifyCode').disabled=!available||!phoneEnabled||cfg.smsReady!==true||verifying||!!user;
    for (const id of ['signOut','checkDb','checkStorage','cleanup']) $(id).disabled = !available || !user;
    for(const id of busy)$(id).disabled=true;
  }
  async function run(id, button, fn) {
    if(busy.has(button.id))return;
    busy.add(button.id);
    button.disabled=true;
    const started=performance.now();
    record(id,'running','正在请求真实服务…');
    try { await fn(); if(records[id]?.state==='running') throw new Error('未获得有效测试结果'); }
    catch(e) {
      const status=e?.status ? 'HTTP '+e.status+' ' : '';
      const code=e?.code?' ['+sanitize(e.code)+'] ':'';
      record(id,'fail','未通过：'+status+code+(e?.message||e?.name||'未知错误'));
    } finally {
      if(records[id]) records[id].elapsedMs=Math.round(performance.now()-started);
      busy.delete(button.id);buttons();
    }
  }
  async function validateUser(restoring=false) {
    const { data:stored, error:storedError } = await timeout(client.auth.getSession());
    if(storedError) throw storedError;
    if(!stored.session) {
      resetAuth(); record('authState','pending','尚未登录；没有会话');
      if(restoring && read(localStorage,expectedKey,null)) record('restoreState','fail','未恢复：本机之前的会话已不存在');
      buttons(); return null;
    }
    const {data,error}=await timeout(client.auth.getUser());
    if(error) { resetAuth(); throw error; }
    if(!data.user?.id) throw new Error('服务端未返回有效用户');
    if(!/^\+?861[3-9]\d{9}$/.test(data.user.phone||'')||!data.user.phone_confirmed_at)throw new Error('当前会话不是已验证的中国大陆手机号账号');
    if(user && user.id!==data.user.id)for(const id of ['dbState','storageState','restoreState'])record(id,'pending','账号已改变；需要按当前身份重新验证');
    user=data.user;
    window.WishTask02?.identityChanged(user.id);
    $('sessionStatus').textContent='已由 Supabase 服务端核验身份';
    $('userId').textContent='用户 UUID：'+user.id;
    $('sessionPhone').textContent='已验证号码：+86 '+user.phone.replace(/^\+?86/,'').replace(/^(\d{3})\d{4}(\d{4})$/,'$1****$2');
    record('authState','pass','已通过：服务端返回真实用户 UUID 及手机号已验证状态');
    const expected=read(localStorage,expectedKey,null);
    if(restoring && expected) {
      record('restoreState',expected===user.id?'pass':'fail',expected===user.id?'已通过：刷新后会话恢复，服务端 UUID 与上次一致':'未通过：恢复后的 UUID 与上次不同');
    }
    write(localStorage,expectedKey,user.id);
    buttons(); return user;
  }
  async function requireUser() {
    const current=await validateUser(false);
    if(!current) throw new Error('请先完成手机短信验证码登录');
    return current;
  }
  async function databaseProbe() {
    const current=await requireUser();
    const {data,error}=await timeout(client.rpc('stage01_probe'));
    if(error)throw error;
    if(data?.stage!=='task-01'||data?.user_id!==current.id||!data?.database_time||!Number.isFinite(Date.parse(data.database_time)))throw new Error('数据库响应不符合测试环境或当前身份预期');
    return data;
  }
  const phone=()=>{
    const value=$('phone').value.trim();
    if(!/^1[3-9]\d{9}$/.test(value))throw new Error('请输入 11 位中国大陆手机号');
    return '+86'+value;
  };
  $('recipientHashButton').addEventListener('click',async()=>{
    if(!$('sendForm').reportValidity())return;
    try{
      const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(phone()));
      $('recipientHashOutput').textContent=Array.from(new Uint8Array(bytes)).map(b=>b.toString(16).padStart(2,'0')).join('');
    }catch{$('recipientHashOutput').textContent='未能生成，请使用 HTTPS 页面和有效的 11 位手机号。';}
  });
  function resetCaptcha(){captchaToken='';if(captchaWidget!==null&&window.turnstile)window.turnstile.reset(captchaWidget);buttons();}
  $('sendForm').addEventListener('submit',event => {
    event.preventDefault(); if(!readyToSend()||sending||cooldown()>0||!$('sendForm').reportValidity())return;
    sending=true;
    run('smsState',$('sendCode'),async () => {
      const number=phone();
      write(localStorage,cooldownKey,Date.now()+60000);
      try {
        const {error}=await timeout(client.auth.signInWithOtp({phone:number,options:{channel:'sms',shouldCreateUser:true,captchaToken}}));
        if(error)throw error;
        $('otp').value='';
        record('smsState','pending','发送请求已受理；请确认手机实际收到短信，再输入验证码。尚未判定送达或登录通过');
      }finally{sending=false;resetCaptcha();}
    }).finally(()=>{sending=false;buttons();});
  });
  $('verifyForm').addEventListener('submit',event => {
    event.preventDefault();if(!client||user||verifying||!phoneEnabled||cfg.smsReady!==true||!$('sendForm').reportValidity()||!$('verifyForm').reportValidity())return;
    verifying=true;
    run('authState',$('verifyCode'),async () => {
      let result;
      try{result=await timeout(client.auth.verifyOtp({phone:phone(),token:$('otp').value.trim(),type:'sms'}));}finally{$('otp').value='';}
      const {data,error}=result;
      if(error)throw error;
      if(!data.session)throw new Error('验证码响应未建立真实会话');
      await validateUser(false);
      record('smsState','pass','已通过：本机用户输入短信验证码，并由 Supabase 验证成功；仅代表当前号码');
      record('restoreState','pending','已登录；请刷新本页后验证恢复，不要先退出');
    }).finally(()=>{verifying=false;buttons();});
  });
  async function checkPhoneApi() {
    phoneCheck='checking';buttons();
    try {
      const response=await request(root+'/auth/v1/settings',{headers:{apikey:cfg.publishableKey},cache:'no-store'});
      if(!response.ok)throw Object.assign(new Error('Auth API 请求失败'),{status:response.status});
      const body=await timeout(response.json());
      if(!body.external||typeof body.external.phone!=='boolean')throw new Error('响应不是预期的 Supabase Auth 设置');
      phoneEnabled=body.external.phone;phoneCheck=phoneEnabled?'ready':'disabled';
      if(!phoneEnabled)throw new Error('Auth API 可达，但项目的 Phone Auth 尚未启用；不能发送短信');
      record('apiState','pass','已通过：真实 Auth API 可达且 Phone Auth 开启；不代表短信已送达');
    }catch(e){phoneEnabled=false;if(phoneCheck!=='disabled')phoneCheck='failed';throw e;}finally{buttons();}
  }
  $('phone').addEventListener('input',buttons);
  $('sendRetry').addEventListener('click',()=>$('checkApi').click());
  $('checkApi').addEventListener('click',() => client&&run('apiState',$('checkApi'),checkPhoneApi));
  $('recheck').addEventListener('click',() => client&&run('authState',$('recheck'),async () => {await validateUser(false);}));
  $('checkDb').addEventListener('click',() => client&&run('dbState',$('checkDb'),async () => {
    const data=await databaseProbe();
    record('dbState','pass','已通过：真实 Postgres RPC 返回服务器时间 '+data.database_time+'，身份匹配');
  }));
  const pending=()=>read(sessionStorage,pendingKey,[]);
  const savePending=values=>write(sessionStorage,pendingKey,values);
  async function cleanupFiles(uid) {
    const paths=pending().filter(p=>typeof p==='string'&&p.startsWith(uid+'/probe-')&&p.endsWith('.png'));
    if(!paths.length)return;
    const {data,error}=await timeout(client.storage.from(cfg.storageBucket).remove(paths));
    if(error)throw error;
    const deleted=new Set((data||[]).map(x=>x.name));
    if(paths.some(p=>!deleted.has(p)))throw new Error('Storage 未确认删除全部本机测试对象，请核查权限');
    savePending(pending().filter(p=>!paths.includes(p)));
  }
  const hash=async blob => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))).map(x=>x.toString(16).padStart(2,'0')).join('');
  $('checkStorage').addEventListener('click',() => client&&run('storageState',$('checkStorage'),async () => {
    const current=await requireUser();
    await databaseProbe();
    const binary=atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=');
    const blob=new Blob([Uint8Array.from(binary,c=>c.charCodeAt(0))],{type:'image/png'});
    const path=current.id+'/probe-'+crypto.randomUUID()+'.png';
    const uploaded=await timeout(client.storage.from(cfg.storageBucket).upload(path,blob,{contentType:'image/png',upsert:false,cacheControl:'0'}));
    if(uploaded.error)throw uploaded.error;
    savePending([...pending(),path]);
    let passed=false;
    try {
      const downloaded=await timeout(client.storage.from(cfg.storageBucket).download(path));
      if(downloaded.error)throw downloaded.error;
      if(!downloaded.data||await hash(downloaded.data)!==await hash(blob))throw new Error('下载文件与上传字节不一致');
      const denied=await request(root+'/storage/v1/object/authenticated/'+cfg.storageBucket+'/'+path,{headers:{apikey:cfg.publishableKey},cache:'no-store'});
      if(![400,401,403,404].includes(denied.status))throw new Error('匿名访问未按预期被拒绝，HTTP '+denied.status);
      if(previewUrl)URL.revokeObjectURL(previewUrl);
      previewUrl=URL.createObjectURL(downloaded.data);
      $('probePreview').src=previewUrl;$('probePreview').hidden=false;
      passed=true;
    } finally {
      try {await cleanupFiles(current.id);$('cleanupStatus').textContent='本次及本机遗留测试对象已清理。';}
      catch(e){$('cleanupStatus').textContent='清理未完成，请点击清理按钮重试。';throw e;}
    }
    if(passed)record('storageState','pass','已通过：真实上传、下载字节校验、匿名访问拒绝及对象清理');
  }));
  $('cleanup').addEventListener('click',() => client&&run('storageState',$('cleanup'),async () => {
    const current=await requireUser();await cleanupFiles(current.id);
    $('cleanupStatus').textContent='已清理本机会话登记的测试对象。';
    record('storageState','pending','已完成清理；完整 Storage 验证请重新运行');
  }));
  $('signOut').addEventListener('click',() => client&&run('logoutState',$('signOut'),async () => {
    const {error}=await timeout(client.auth.signOut({scope:'local'}));if(error)throw error;
    const {data:after,error:afterError}=await timeout(client.auth.getSession());
    if(afterError)throw afterError;if(after.session)throw new Error('退出后本机仍存在会话');
    localStorage.removeItem(expectedKey);resetAuth();
    if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;$('probePreview').hidden=true;
    for(const id of ['dbState','storageState','restoreState'])record(id,'pending','已退出；等待当前账号重新验证');
    record('authState','pending','已退出本机测试会话；不影响另一台手机');
    record('logoutState','pass','已通过：服务端退出请求完成，本机会话已清除；请刷新复核。已签发的访问 JWT 在到期前仍可能有效');
  }));
  $('export').addEventListener('click',() => {
    const report={stage:'task-01',projectName:cfg?.projectName||null,projectRef:cfg?.projectRef||null,pageOrigin:location.origin,exportedAt:new Date().toISOString(),userId:user?.id||null,results:records,events:events.slice(0,64).map(sanitize),remainingLocalTestObjects:pending().length,scope:'仅本机真实请求结果；不代表两台手机均通过'};
    const href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=href;a.download='wish-task01-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(href),1000);
  });
  async function init() {
    if(!cfg||cfg.stage!=='task-01'||cfg.authMode!=='phone'||cfg.projectRef!=='fpxihvyjajswouvztwwa'||root!=='https://fpxihvyjajswouvztwwa.supabase.co'||!cfg.publishableKey?.startsWith('sb_publishable_')||cfg.storageBucket!=='mvp-connectivity-test') {
      $('configuration').textContent='未配置有效的独立测试项目，所有服务测试均未通过。';buttons();return;
    }
    $('projectName').textContent=cfg.projectName;$('projectUrl').textContent=root;
    if(!window.supabase?.createClient){$('configuration').textContent='Supabase SDK 未加载，无法测试。';buttons();return;}
    client=window.supabase.createClient(root,cfg.publishableKey,{auth:{storageKey:ns+'-auth',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false},global:{fetch:request}});
    window.WishTask02?.init({client,requireUser});
    $('configuration').textContent='已配置独立测试项目；尚未测试的服务不会显示通过。';
    $('smsSetup').textContent=cfg.smsSetupMessage||'短信通道尚未完成配置和真实验收';
    if(cfg.smsReady===true&&cfg.captchaSiteKey) {
      $('captchaStatus').textContent='正在加载人机验证…';
      const captchaLoadTimer=setTimeout(()=>{$('captchaStatus').textContent='人机验证加载超时，暂不能发送短信；请检查网络后刷新。';},15000);
      window.onPhoneCaptchaLoad=()=>{
        clearTimeout(captchaLoadTimer);
        $('captchaStatus').textContent='请完成人机验证后获取短信。';
        captchaWidget=window.turnstile.render('#captcha',{sitekey:cfg.captchaSiteKey,size:$('captcha').clientWidth<300?'compact':'normal',callback:token=>{captchaToken=token;$('captchaStatus').textContent='人机验证完成；令牌只用于本次认证请求';buttons();},'expired-callback':()=>{captchaToken='';$('captchaStatus').textContent='人机验证已过期，请重新验证';buttons();},'error-callback':()=>{captchaToken='';$('captchaStatus').textContent='人机验证加载失败，不能发送短信；请检查网络';buttons();}});
      };
      const script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onPhoneCaptchaLoad&render=explicit';script.async=true;script.onerror=()=>{clearTimeout(captchaLoadTimer);$('captchaStatus').textContent='人机验证服务不可达；未开放短信发送';};document.head.append(script);
    }
    setInterval(buttons,1000);
    window.addEventListener('storage',event=>{if(event.key===cooldownKey)buttons();});
    buttons();
    await run('apiState',$('checkApi'),checkPhoneApi);
    try {await validateUser(true);}catch(e){record('authState','fail','会话核验未通过：'+(e.message||e.name));record('restoreState','fail','未完成服务端会话恢复验证');}finally{authChecked=true;buttons();}
  }
  init().catch(e=>{$('configuration').textContent='初始化失败：'+sanitize(e.message);buttons();});
})();
