import {createMvpClient,createAuthFetch,validateWishText,countCodePoints} from '/client/mvp-client.mjs';
import {mountGlobe,nearbyCity} from './globe.mjs';

const app=document.querySelector('#app');
const config=window.MVP_BACKEND_TEST;
const sb=window.supabase.createClient(config.supabaseUrl,config.publishableKey,{
  auth:{storageKey:'mowink-h5-auth',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false},
  global:{fetch:createAuthFetch({supabaseUrl:config.supabaseUrl})}
});
const api=createMvpClient({getSession:async()=>(await sb.auth.getSession()).data.session});
const h5='/h5', routes=new Set(['world','search','wish','compose','reply','mail','letter','thanks','earth','other','drafts','manage','login','success']);
const protectedRoutes=new Set(['compose','reply','mail','letter','thanks','earth','drafts','manage','success']);
const regions=new Map();
const forms=new Map();
const worldPose=new Map();
let user=null,summary=null,showNotice=true,viewEpoch=0,formDirty=false,inProgress=false,otpUntil=0;
let media=new Set();
const actualQuery=()=>new URLSearchParams(location.hash.slice(1));
let current;
function readRoute(){
  const q=actualQuery(),page=q.get('p')||'world';
  return Object.fromEntries([['p',routes.has(page)?page:'world'],...[...q].filter(([k])=>k!=='p')]);
}
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const el=(q)=>app.querySelector(q);
const uid=()=>crypto.randomUUID();
const own=(fn)=>api.request(fn);
const pub=(fn)=>api.request(fn,{authenticated:false});
const post=(fn,body)=>api.request(fn,{method:'POST',body});
const patch=(fn,body)=>api.request(fn,{method:'PATCH',body});
const remove=fn=>api.request(fn,{method:'DELETE'});
const enc=encodeURIComponent;
const regionName=code=>regions.get(code)?.display_name||code||'';
const leaf=code=>regions.get(code)?.level==='district';
const validId=id=>/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id||'');
const tabNames={sent:'我寄出的',received:'我收到的',replied:'我回应的'};
const stateNames={open:'正在接收回应',paused:'已暂停接收',full:'接收数量已满',expired:'接收期限已到',draft:'草稿',withdrawn:'已撤回',deleted:'原愿望已删除'};
const errors={
 INVALID_ARGUMENT:'请检查地点和填写内容。',WISH_TEXT_REQUIRED:'请先写下你的愿望。',WISH_TEXT_TOO_LONG:'愿望正文不能超过 500 字。',
 LOGIN_REQUIRED:'请先登录。',AUTH_SESSION_INVALID:'会话已过期，请重新登录。',REAL_LOGIN_REQUIRED:'请重新验证手机号。',
 WISH_NOT_RECEIVING:'这封愿望已停止接收回应。',REPLY_LIMIT_REACHED:'这封愿望的回应数量已满。',WISH_DELETED:'原愿望已删除。',
 INVALID_REPLY:'请检查照片、日期和留言。',INVALID_IMAGE:'无法读取这张照片，请更换。',UNSUPPORTED_IMAGE:'请使用 JPG、PNG 或 WebP 照片。',
 FILE_TOO_LARGE:'照片太大，请选择小于 12 MB 的文件。',SELF_REPLY_FORBIDDEN:'不能回应自己的愿望。',REPLY_TOO_FREQUENT:'你近期回应过这封愿望。',
 PHOTO_PROCESSOR_NOT_READY:'照片服务尚未就绪，请稍后重试。',FORBIDDEN:'你没有查看或操作这条记录的权限。',MAILBOX_REPLY_NOT_FOUND:'这封回柬无法查看。',
 SMS_RATE_LIMIT:'短信请求过于频繁，请稍后再试。',over_sms_send_rate_limit:'短信请求过于频繁，请稍后再试。',
 otp_expired:'验证码已过期或无效，请重新获取。',captcha_failed:'请重新完成人机验证。',EARTH_NOT_AVAILABLE:'对方暂未开放地球。',
 INVALID_STATUS_TRANSITION:'当前状态不能进行这项操作。',PUBLIC_PRIVACY_UNSAFE:'照片未通过公开处理，私密投递保持有效。',
 REQUEST_CONFLICT:'上次请求的内容与当前不一致，请先检查已保存的记录。'
};
function message(err){return errors[err?.code]||'请求未完成，请检查网络或稍后重试。';}
function setFeedback(text){const p=el('dialog[open] [role=status]')||el('#feedback');if(p)p.textContent=text;}
function clearBlobs(){for(const url of media)URL.revokeObjectURL(url);media.clear();}
function btn(text,attrs='',kind=''){return '<button type="button" class="btn '+kind+'" '+attrs+'>'+escape(text)+'</button>';}
function row(title,sub,attr){return '<button type="button" class="row" '+attr+'><strong>'+escape(title)+'</strong><small>'+escape(sub)+'</small></button>';}
function label(text,content){return '<label class="field">'+escape(text)+content+'</label>';}
function navButton(p,text,kind=''){return btn(text,'data-go="'+p+'"',kind);}
const mailboxIcon='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 8.5h18v12H3zM6 8.5v-5h12v5M3 9l9 6 9-6"/></svg>';
function top({brand=false,action='',mail=true}={}){
  return '<header class="top">'+(brand?'<div class="brand">某刻 · MOWINK</div>':'<button type="button" class="plain" data-back aria-label="返回">‹　返回</button>')+
    (action||(mail?'<button type="button" class="icon" aria-label="我的信箱" data-go="mail">'+mailboxIcon+
    ((summary?.received_unread||summary?.thanks_unread)?'<i class="dot"></i>':'')+'</button>':''))+'</header>';
}
const page=(title,sub='',content='')=>'<section class="page"><h1>'+escape(title)+'</h1>'+(sub?'<p class="subtitle">'+escape(sub)+'</p>':'')+content+'</section>';
const feedback='<p id="feedback" class="feedback" role="status"></p>';
const empty=text=>'<p class="empty">'+escape(text)+'</p>';
const date=value=>value?new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value.length===10?value+'T12:00:00':value)):'';
function shell(html){app.innerHTML=html;app.setAttribute('aria-busy','false');}
function ready(id){return id===viewEpoch;}
function failView(err){shell(top()+page('暂时无法载入','',feedback+btn('重新加载','data-retry','primary')));setFeedback(message(err));}
function cacheKey(p=current){return user?.id+' '+p.p+' '+(p.id||p.r||'');}
function draft(){const key=cacheKey();if(!forms.has(key))forms.set(key,{});return forms.get(key);}
function remember(x={},extra={}){
  history.replaceState({...history.state,scroll:window.scrollY,...extra},'',location.href);
  const hash=new URLSearchParams(Object.fromEntries(Object.entries(x).filter(([,v])=>v!=null&&v!==''))).toString();
  return '#'+hash;
}
function leave(){return !inProgress&&(!formDirty||confirm('当前修改尚未保存。要离开吗？'));}
function go(p,options={},flags={}){
  if(!flags.force&&!leave())return;
  const url=remember({p,...options});
  if(flags.replace)history.replaceState({...history.state,scroll:0},'',url);
  else history.pushState({mowink:true,depth:(history.state?.depth||0)+1,scroll:0},'',url);
  formDirty=false;
  render();
}
function back(){if(!leave())return;if(history.state?.depth)history.back();else go('world',{}, {replace:true,force:true});}
function bind(q,event,fn){el(q)?.addEventListener(event,fn);}
async function loadRegions(){
  if(regions.size)return;
  const r=await pub('/regions?limit=100');
  for(const item of r.data)regions.set(item.region_code,item);
}
async function refreshSummary(){
  const id=user?.id;
  if(!id)return;
  try{const r=await own(h5+'/summary');if(user?.id===id)summary=r.data;}catch{if(user?.id===id)summary=null;}
}
function dialog(content,{success=false,kind=''}={}){
  el('dialog')?.remove();
  app.insertAdjacentHTML('beforeend','<dialog '+(success?'class="success"':'')+' data-kind="'+kind+'"><span class="handle"></span>'+content+'</dialog>');
  const dlg=el('dialog');
  dlg.addEventListener('click',e=>{if(e.target===dlg){const b=dlg.getBoundingClientRect();if(e.clientY<b.top||e.clientX<b.left||e.clientX>b.right)dlg.close();}});
  dlg.showModal();
  return dlg;
}
function updateLoading(note='正在读取某刻…'){shell(top({brand:current.p==='world'})+empty(note));app.setAttribute('aria-busy','true');}
async function action(button,work,done){
  if(inProgress)return;
  const epoch=viewEpoch;inProgress=true;button.disabled=true;setFeedback('');
  try{const result=await work();if(ready(epoch)&&done)await done(result);}
  catch(e){if(ready(epoch))setFeedback(message(e));}
  finally{inProgress=false;if(button.isConnected)button.disabled=false;}
}
function chooseNotice(){
  if(!user||!summary||!showNotice)return '';
  const n=summary.received_unread||summary.thanks_unread;
  if(!n)return '';
  return '<aside class="notice"><button type="button" class="plain" data-notice>'+
    escape(summary.received_unread?'收到 '+n+' 封新回柬':'收到 '+n+' 次感谢')+
    '</button><button type="button" class="plain" data-dismiss aria-label="暂时关闭提醒">×</button></aside>';
}
function wishRows(rows){
  return rows.map(w=>row(w.text,regionName(w.region_code)+' · '+(stateNames[w.discovery_state]||'愿望'), 'data-wish="'+w.id+'"')).join('');
}
async function world(epoch){
  await loadRegions();
  const code=regions.has(current.r)?current.r:'global',thisRegion=regions.get(code),isLeaf=leaf(code);
  const children=[...regions.values()].filter(x=>x.parent_code===code);
  const r=isLeaf?await pub('/wishes?region='+enc(code)+'&limit=20'):null;
  if(!ready(epoch))return;
  shell(top({brand:true})+chooseNotice()+'<button type="button" class="search" data-go="search">搜索国家、城市或地区</button>'+
    '<div class="hero"><div class="globe"><canvas aria-label="可拖动的点阵地球"></canvas><div class="markers"></div></div>'+
    '<span class="kicker">'+escape(thisRegion?.level||'WORLD')+' · '+Number(thisRegion?.wish_count||0)+' 封愿望</span>'+
    '<h2>'+(code==='global'?'替远方的人看看此时此刻。':escape(regionName(code)))+'</h2></div>'+
    '<div class="controls">'+(code==='global'?btn('附近的愿望','data-near'):btn('返回上一级','data-region="'+escape(thisRegion.parent_code||'global')+'"'))+
    btn('寄出我的愿望','data-compose','primary arrow')+'</div>'+
    '<div id="world-rows" class="rows">'+(isLeaf?(r.data.length?wishRows(r.data):empty('这里还没有可接收回应的愿望。')):
    children.map(place=>row(place.display_name,place.wish_count+' 封愿望','data-region="'+place.region_code+'"')).join(''))+'</div>'+
    (r?.meta.next_cursor?btn('加载更多','id="world-more"'):'')+feedback);
  mountGlobe(el('.globe'),children.filter(x=>x.wish_count>0).map(x=>({...x,count:x.wish_count})),{
    region:code,pose:worldPose.get(code),onPose:p=>worldPose.set(code,p),onChoose:r=>go('world',{r})
  });
  let cursor=r?.meta.next_cursor;
  bind('#world-more','click',e=>{const b=e.currentTarget;action(b,()=>pub('/wishes?region='+enc(code)+'&limit=20&cursor='+enc(cursor)),v=>{
    el('#world-rows').insertAdjacentHTML('beforeend',wishRows(v.data));cursor=v.meta.next_cursor;b.hidden=!cursor;
  });});
}
async function search(epoch){
  await loadRegions();
  if(!ready(epoch))return;
  const mode=current.mode;
  const selected=current.q||history.state?.query||'';
  shell(top()+page(mode==='near'?'附近的愿望':'你想看看哪里？',mode==='near'?'按选择的城市探索附近愿望。':'',
    '<form id="search-form">'+label('搜索地点','<input class="search" name="q" type="search" placeholder="搜索国家、城市或地区" value="'+escape(selected)+'">')+
    '</form>'+(mode==='near'?btn('尝试定位','id="locate"'):'')+feedback+'<div id="nearby-match"></div><div id="search-results" class="rows"></div>'+btn('更多地点','id="search-more" hidden')));
  let queryKey=0,after=null,resultQuery='';
  function consume(v,append=false){
    const choices=v.data.filter(x=>x.level!=='global');
    const rows=choices.map(x=>row(x.display_name,x.wish_count+' 封愿望','data-region="'+escape(x.region_code)+'"')).join('');
    if(append)el('#search-results').insertAdjacentHTML('beforeend',rows);
    else el('#search-results').innerHTML=rows||empty('没有找到这个地点。');
    after=v.meta.next_after;el('#search-more').hidden=!after;
  }
  async function find(append=false){
    const field=el('#search-form input'),q=field.value.trim(),n=++queryKey;
    if(!append){
      history.replaceState({...history.state,query:q},'',location.href);
      el('#search-results').innerHTML=empty('查找中…');el('#search-more').hidden=true;
    }
    if(append&&q!==resultQuery)return;
    try{const r=await pub('/regions?limit=30'+(q?'&q='+enc(q):mode==='near'?'&level=city':'')+(append&&after?'&after='+enc(after):''));
      if(ready(epoch)&&n===queryKey){setFeedback('');resultQuery=q;consume(r,append);}
    }catch(e){if(ready(epoch)&&n===queryKey){el('#search-results').innerHTML=btn('重试','id="search-retry"');el('#search-retry').onclick=()=>find();setFeedback(message(e));}}
  }
  let timer;
  bind('#search-form','input',()=>{clearTimeout(timer);timer=setTimeout(()=>{if(ready(epoch))find();},250);});
  bind('#search-form','submit',e=>{e.preventDefault();clearTimeout(timer);find();});
  bind('#search-more','click',()=>find(true));
  bind('#locate','click',()=>{
    if(!navigator.geolocation){setFeedback('此浏览器不支持定位，请手动选择城市。');return;}
    setFeedback('正在本机匹配目录城市…');
    navigator.geolocation.getCurrentPosition(position=>{
      if(!ready(epoch))return;
      const city=nearbyCity([...regions.values()].filter(r=>r.level==='city'),position.coords);
      el('#nearby-match').innerHTML=city?row('查看 '+city.display_name,'按目录城市探索','data-region="'+city.region_code+'"'):'';
      setFeedback(city?'已找到附近的目录城市，请确认。':'当前位置附近没有已收录城市，请手动选择。');
    },()=>{
      if(ready(epoch))setFeedback('定位不可用，请手动选择城市。');
    },{enableHighAccuracy:false,timeout:5000,maximumAge:0});
  });
  await find();
}
function photoMarkup(photoId,path,taken){
  if(!photoId&&!path)return '<p class="photo-status">照片目前不可查看。</p>';
  return '<figure class="photo" hidden><img id="media" alt="回柬照片"><figcaption><span>'+escape(date(taken))+'</span><span>某刻 · MOWINK</span></figcaption></figure><p id="media-status" class="photo-status">正在加载照片…</p>';
}
async function presentPhoto(path,authenticated,epoch){
  const node=el('#media');
  if(!node||!path)return false;
  try{
    const blob=await api.photo(path,{authenticated});
    if(!ready(epoch)||!node.isConnected)return false;
    const url=URL.createObjectURL(blob);media.add(url);node.src=url;await node.decode();
    if(!ready(epoch)||!node.isConnected)return false;
    node.closest('figure').hidden=false;el('#media-status').remove();
    return true;
  }catch(e){if(ready(epoch)&&el('#media-status')){
    el('#media-status').innerHTML='照片暂时无法查看。 '+btn('重试','data-retry');
  }return false;}
}
function publicCard(r){
  return row(r.display_title,date(r.taken_on)+' · '+r.anonymous_author_label,'data-public="'+escape(r.id)+'"');
}
async function wish(epoch){
  if(!validId(current.id))throw {code:'INVALID_ARGUMENT'};
  const id=current.id;
  const w=(await pub('/wishes?id='+enc(id))).data[0];
  if(!ready(epoch))return;
  if(!w){shell(top()+page('这封愿望已不可公开查看','',navButton('world','回到世界','primary')));return;}
  const replies=await pub('/public-replies?wish='+enc(id)+'&limit=20');
  if(!ready(epoch))return;
  shell(top()+page('愿望之柬',regionName(w.region_code),'<h2 class="prewrap">'+escape(w.text)+'</h2>'+
    '<p class="muted">'+escape(date(w.first_published_at)||'')+'　'+escape(stateNames[w.discovery_state])+'</p>'+
    btn('回应他的愿望','data-reply="'+id+'"','primary arrow')+
    '<h3>公开回应 '+Number(replies.meta.total_count??w.public_reply_count)+'</h3>'+
    '<div id="public-rows" class="rows">'+(replies.data.length?replies.data.map(publicCard).join(''):empty('还没有公开回应。'))+'</div>'+
    (replies.meta.next_cursor?btn('加载更多公开回应','id="public-more"'):'')+feedback));
  const entries=new Map(replies.data.map(r=>[r.id,r]));let cursor=replies.meta.next_cursor;
  bind('#public-more','click',e=>{const b=e.currentTarget;action(b,()=>pub('/public-replies?wish='+enc(id)+'&limit=20&cursor='+enc(cursor)),v=>{
    for(const r of v.data)entries.set(r.id,r);
    el('#public-rows').insertAdjacentHTML('beforeend',v.data.map(publicCard).join(''));cursor=v.meta.next_cursor;b.hidden=!cursor;
  });});
  el('#public-rows').addEventListener('click',e=>{
    const r=entries.get(e.target.closest('[data-public]')?.dataset.public);
    if(!r)return;
    const slug=/^\/api\/v1\/public-replies\/([0-9a-f-]+)\/photo$/i.exec(r.photo_url||'')?.[1];
    dialog('<h2>'+escape(r.display_title)+'</h2>'+photoMarkup(null,r.photo_url,r.taken_on)+'<p class="prewrap">'+escape(r.text)+'</p>'+
      (validId(slug)?btn('看看回应者的地球','data-other="'+slug+'"'):'')+btn('关闭','data-close'));
    if(slug)presentPhoto(r.photo_url,false,epoch);
  });
}
function regionOptions(selected){
  return '<option value="">请选择区县或街区</option>'+[...regions.values()].filter(r=>r.level==='district').map(r=>'<option value="'+escape(r.region_code)+'" '+(r.region_code===selected?'selected':'')+'>'+escape((r.path||[]).filter(code=>code!=='global').map(regionName).join(' · ')||r.display_name)+'</option>').join('');
}
function options(values,selected){return values.map(([v,n])=>'<option value="'+v+'" '+(String(selected??'')===String(v)?'selected':'')+'>'+n+'</option>').join('');}
function tomorrowLimit(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
function pair(form){return {reply_limit:form.limit.value?Number(form.limit.value):null,receive_days:form.days.value?Number(form.days.value):null};}
const limitOptions=v=>options([['','不限数量'],[5,'最多 5 封'],[20,'最多 20 封']],v);
const durationOptions=v=>options([['','永久接收'],[30,'30 天'],[90,'90 天']],v);

async function compose(epoch){
  await loadRegions();
  const saved=draft(),id=current.id,defaultRegion=leaf(current.r)?current.r:'';
  if(id&&!validId(id))throw {code:'INVALID_ARGUMENT'};
  if(id&&!saved.loaded){
    const r=await own('/me/wishes/'+id);
    if(r.data.status!=='draft'){if(ready(epoch))go('manage',{id},{force:true,replace:true});return;}
    Object.assign(saved,r.data,{loaded:true});
  }
  if(!ready(epoch))return;
  shell(top()+page('寄出一封愿望之柬','写给某个地方，和路过那里的陌生人。',
    '<form id="compose">'+label('愿望地点','<select name="region">'+regionOptions(saved.region_code||defaultRegion)+'</select>')+
    label('希望陌生人替你看什么','<textarea name="text" placeholder="一条街，一家店。或者很久没回去的地方…">'+escape(saved.text)+'</textarea><small class="counter" id="count"></small>')+
    label('希望收到多少次回应','<select name="limit">'+limitOptions(saved.reply_limit)+'</select>')+
    label('接收期限','<select name="days">'+durationOptions(saved.receive_days)+'</select>')+
    feedback+'<div class="actions"><button class="btn primary arrow" type="submit" value="published">寄出我的愿望</button>'+
    '<button class="btn" type="submit" value="draft">保存草稿</button></div></form>'));
  const f=el('#compose');
  function update(){Object.assign(saved,{text:f.text.value,region_code:f.region.value,...pair(f)});el('#count').textContent=countCodePoints(f.text.value.trim())+' / 500';}
  update();
  f.addEventListener('input',()=>{formDirty=true;update();});
  f.addEventListener('submit',e=>{
    e.preventDefault();const status=e.submitter?.value||'published';
    action(e.submitter||f.querySelector('button'),async()=>{
      const text=validateWishText(f.text.value,{allowEmpty:status==='draft'});
      if(!leaf(f.region.value))throw {code:'INVALID_ARGUMENT'};
      const body={text,region_code:f.region.value,status,...pair(f)};
      if(id)return patch('/me/wishes/'+id,body);
      const signature=JSON.stringify(body);
      if(saved.uncertain&&saved.signature!==signature)throw {code:'REQUEST_CONFLICT'};
      if(saved.signature!==signature){saved.signature=signature;saved.request=uid();}
      try{return await post('/wishes',{...body,request_id:saved.request});}
      catch(e){saved.uncertain=!e.status||e.retryable===true;throw e;}
    },r=>{
      forms.delete(cacheKey());formDirty=false;regions.clear();
      if(status==='draft')go('drafts',{saved:r.data.id},{replace:true,force:true});
      else go('success',{kind:'wish',id:r.data.id,r:r.data.region_code},{replace:true,force:true});
    });
  });
}
async function reply(epoch){
  const id=current.id;
  if(!validId(id))throw {code:'INVALID_ARGUMENT'};
  const saved=draft();
  const w=(await pub('/wishes?id='+id)).data[0];
  if(!ready(epoch))return;
  if(!w&&!saved.uncertain){shell(top()+page('这封愿望已停止接收回应','',navButton('world','回到世界','primary')));return;}
  shell(top()+page('替远方的人，看看此刻。',w?.text||'可继续核对上次提交结果。',
    '<form id="reply">'+label('选择你拍摄的照片','<input type="file" name="photo" accept="image/jpeg,image/png,image/webp"><small id="file-state"></small>')+
    '<figure class="photo" id="local-preview" hidden><img alt="你选择的本地照片"><figcaption>所选照片 · 尚未上载</figcaption></figure>'+
    label('拍摄日期','<input type="date" name="taken" min="1900-01-01" max="'+tomorrowLimit()+'" value="'+escape(saved.taken)+'">')+
    label('留下一句话 · 选填','<textarea class="reply" name="text" placeholder="天气、心情和发生的小事…">'+escape(saved.text)+'</textarea>')+
    label('谁可以看','<select name="visibility">'+options([['private','仅寄柬人可见'],['public_authorized','另行授权公开']],saved.visibility||'private')+'</select>')+
    '<section id="rights" hidden>'+label('公开场景','<select name="people">'+options([['no_people','无可识别人像'],['consented','已征得授权'],['blur_all','整张图片遮蔽']],saved.people||'no_people')+'</select>')+
    '<label class="field"><span class="check"><input type="checkbox" name="rights" '+(saved.rights?'checked':'')+'> 我有权授权公开这张照片</span></label>'+
    '<p class="muted">选择整图遮蔽时，公开照片会处理为均匀色块。私密投递仍使用原授权。</p></section>'+
    feedback+'<div class="actions"><button class="btn primary arrow" type="submit">寄出这封回柬</button></div></form>'));
  const f=el('#reply');
  function preview(){
    el('#file-state').textContent=saved.file?saved.file.name:'尚未选择照片';
    if(!saved.file){el('#local-preview').hidden=true;return;}
    const img=el('#local-preview img');
    if(img.src){URL.revokeObjectURL(img.src);media.delete(img.src);}
    const url=URL.createObjectURL(saved.file);media.add(url);img.src=url;el('#local-preview').hidden=false;
  }
  preview();el('#rights').hidden=f.visibility.value==='private';
  f.addEventListener('input',()=>{
    formDirty=true;
    Object.assign(saved,{text:f.text.value,taken:f.taken.value,visibility:f.visibility.value,people:f.people.value,rights:f.rights.checked});
    el('#rights').hidden=saved.visibility==='private';
  });
  f.photo.addEventListener('change',()=>{
    const file=f.photo.files[0];
    if(!file)return;
    if(saved.uncertain){f.photo.value='';setFeedback('先确认上次提交结果，再更换照片。');return;}
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12*1024*1024){f.photo.value='';setFeedback(file.size>12*1024*1024?errors.FILE_TOO_LARGE:errors.UNSUPPORTED_IMAGE);return;}
    if(saved.photoId)remove('/photos/'+saved.photoId).catch(()=>{});
    Object.assign(saved,{file,photoId:null,prepared:null,uploaded:false,submitKey:null,signature:null});preview();setFeedback('');
  });
  f.addEventListener('submit',e=>{
    e.preventDefault();
    action(e.submitter,async()=>{
      const taken=f.taken.value,text=f.text.value,visibility=f.visibility.value,people=f.people.value;
      if(!saved.file||!taken||taken>tomorrowLimit()||taken<'1900-01-01'||countCodePoints(text)>1000)throw {code:'INVALID_REPLY'};
      if(visibility!=='private'&&!f.rights.checked){setFeedback('请确认你拥有明确的公开授权。');return;}
      const signature=JSON.stringify([taken,text,visibility,people]);
      if(saved.uncertain&&signature!==saved.signature)throw {code:'REQUEST_CONFLICT'};
      if(!saved.photoId){
        saved.prepared??=uid();setFeedback('正在为你的照片准备安全上传…');
        saved.photoId=(await post('/photos/prepare',{wish_id:id,request_id:saved.prepared})).data.photo.id;
      }
      if(!saved.uploaded){
        setFeedback('正在上传并检查照片…');
        const r=await api.request('/photos/'+saved.photoId+'/upload',{method:'POST',body:saved.file,binary:true});
        if(!r.data.processed)throw {code:'PHOTO_PROCESSOR_NOT_READY'};
        saved.uploaded=true;
      }
      if(saved.signature!==signature||!saved.submitKey){saved.submitKey=uid();saved.signature=signature;}
      setFeedback('正在寄出回柬…');
      let out;
      try{out=await post('/replies',{wish_id:id,photo_id:saved.photoId,text,taken_on:taken,visibility,request_id:saved.submitKey});}
      catch(e){saved.uncertain=!e.status||e.retryable===true;throw e;}
      let publication;
      if(visibility==='public_authorized'){
        try{publication=(await post('/replies/'+out.data.id+'/publication',
          {request_id:saved.publicationKey??=uid(),people_policy:people,rights_confirmed:true})).data;}
        catch{publication=null;}
      }
      return {id:out.data.id,publicResult:visibility==='private'?'private':publication?.state==='published'?'published':'pending'};
    },r=>{
      if(!r)return;
      forms.delete(cacheKey());formDirty=false;
      go('success',{kind:'reply',id:r.id,public:r.publicResult},{force:true,replace:true});
    });
  });
}

function privateRows(rows){
  return rows.map(r=>{
    const sub=[r.wish_deleted?'原愿望已删除':regionName(r.region_code),date(r.created_at),
      r.is_recipient&&!r.read_at?'未读':null,!r.is_recipient&&r.thanked_at&&!r.accepted_at?'收到新感谢':null].filter(Boolean).join(' · ');
    return row(r.display_title,sub,'data-letter="'+r.id+'"');
  }).join('');
}
async function mail(epoch){
  const storageKey='mowink-h5-tab:'+user.id;
  await refreshSummary();
  if(!ready(epoch))return;
  const explicit=Object.hasOwn(tabNames,current.tab)?current.tab:null;
  const old=localStorage.getItem(storageKey);
  const tab=explicit||(summary?.received_unread?'received':summary?.thanks_unread?'replied':Object.hasOwn(tabNames,old)?old:'sent');
  const base=tab==='sent'?'/mailbox?tab=sent':h5+'/replies?tab='+tab;
  const first=await own(base);
  if(!ready(epoch))return;
  shell(top({mail:false,action:'<button class="icon" aria-label="草稿箱" data-go="drafts">▤</button>'})+
    page('我的信箱','寄往远方的心愿，以及世界寄回的消息。',
      '<nav class="tabs" aria-label="信箱">'+Object.entries(tabNames).map(([k,n])=>'<button type="button" data-tab="'+k+'" aria-selected="'+(tab===k)+'">'+n+
        (k==='received'&&summary?.received_unread?' • '+summary.received_unread:k==='replied'&&summary?.thanks_unread?' • '+summary.thanks_unread:'')+'</button>').join('')+'</nav>'+
      '<div class="rows" id="mail-rows"></div>'+ (first.meta.next_cursor?btn('加载更多','id="mail-more"'):'')+
      feedback+'<div class="actions">'+navButton('earth','查看我的地球','primary arrow')+navButton('world','回到世界')+btn('退出账号','data-logout')+'</div>'));
  function items(data){
    if(tab!=='sent')return privateRows(data);
    return data.map(r=>row(r.text,regionName(r.region_code)+' · '+r.reply_count+' 封回应','data-manage="'+r.id+'"')).join('');
  }
  el('#mail-rows').innerHTML=first.data.length?items(first.data):empty('这里还没有'+(tab==='sent'?'寄出的愿望':tab==='received'?'收到的回应':'回应过的愿望')+'。');
  let cursor=first.meta.next_cursor;
  bind('#mail-more','click',e=>{const b=e.currentTarget;action(b,()=>own(base+'&cursor='+enc(cursor)),v=>{
    el('#mail-rows').insertAdjacentHTML('beforeend',items(v.data));cursor=v.meta.next_cursor;b.hidden=!cursor;
  });});
  app.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{
    localStorage.setItem(storageKey,b.dataset.tab);go('mail',{tab:b.dataset.tab},{replace:true});
  }));
}
async function letter(epoch,thanks=false){
  if(!validId(current.id))throw {code:'INVALID_ARGUMENT'};
  const id=current.id,d=(await own(h5+'/reply/'+id)).data;
  if(!ready(epoch))return;
  if(thanks&&(d.is_recipient||!d.thanked_at)){go('mail',{tab:'replied'},{replace:true,force:true});return;}
  shell(top()+page('远方的回声','同一个地方，不同的人，不同的时刻。',
    photoMarkup(d.photo_id,null,d.taken_on)+'<span class="kicker">A LETTER RETURNED</span><h2>'+escape(d.display_title)+'</h2>'+
    '<p class="prewrap">'+escape(d.text)+'</p><p class="muted">'+escape(d.wish_deleted?'原愿望已删除':d.wish_text)+'</p>'+
    '<p>'+escape(regionName(d.region_code))+' · '+escape(d.anonymous_author_label)+'</p>'+feedback+
    (d.is_recipient?btn(d.thanked_at?'已感谢':'感谢这封回柬','id="thank" '+(d.thanked_at?'disabled':''),'primary'):
      d.thanked_at?btn(d.accepted_at?'已收下感谢':'查看感谢','id="view-thanks"','primary'):'')+
    (d.is_recipient||d.wish_deleted?'':btn('照片公开设置','id="publication-settings"'))+
    '<div class="actions">'+navButton('earth','看看我的地球','arrow')+'</div>'));
  function openThanks(){
    dialog('<span class="kicker">THANK YOU</span><h2>谢谢你回应我！</h2>'+feedback+
      '<div class="actions">'+(d.accepted_at?btn('已收下感谢','disabled'):btn('收下感谢','id="accept-thanks"','primary'))+btn('关闭','data-close')+'</div>',
      {success:true,kind:'thanks'});
    bind('#accept-thanks','click',e=>action(e.currentTarget,()=>post(h5+'/reply/'+id+'/accept'),async r=>{
      d.accepted_at=r.data.accepted_at;el('dialog')?.close();el('#view-thanks').textContent='已收下感谢';await refreshSummary();
    }));
  }
  bind('#view-thanks','click',openThanks);
  if(thanks)openThanks();
  bind('#thank','click',e=>{const b=e.currentTarget;action(b,()=>post(h5+'/reply/'+id+'/thank'),r=>{d.thanked_at=r.data.sent_at;b.textContent='已感谢';b.removeAttribute('id');b.setAttribute('aria-disabled','true');b.replaceWith(b.cloneNode(true));});});
  bind('#publication-settings','click',e=>action(e.currentTarget,()=>own('/replies/'+id+'/publication'),v=>{
    const isPublic=v.data?.state==='published';
    dialog('<h2>照片公开设置</h2><p>'+ (isPublic?'照片正在公开展示。':'当前照片尚未公开。')+'</p>'+
      (isPublic?btn('撤销公开','id="revoke-photo"','primary'):
        '<form id="publication-form">'+label('公开场景','<select name="policy">'+options([['no_people','无可识别人像'],['consented','已征得授权'],['blur_all','整张图片遮蔽']],'no_people')+'</select>')+
        '<label class="field"><span class="check"><input type="checkbox" name="rights" required> 我有权授权公开这张照片</span></label>'+
        '<p class="muted">整图遮蔽会将公开版本处理为均匀色块。</p><button class="btn primary" type="submit">确认授权</button></form>')+
      '<p class="feedback" role="status"></p>'+btn('关闭','data-close'));
    bind('#revoke-photo','click',event=>action(event.currentTarget,()=>remove('/replies/'+id+'/publication'),()=>{
      el('dialog').close();setFeedback('公开展示已撤销。');
    }));
    let pending=null;
    bind('#publication-form','submit',event=>{
      event.preventDefault();
      const form=event.currentTarget,policy=form.policy.value;
      action(event.submitter,async()=>{
        if(!form.rights.checked)return;
        if(!pending||pending.policy!==policy)pending={policy,id:uid()};
        await patch('/replies/'+id+'/visibility',{visibility:'public_authorized'});
        return post('/replies/'+id+'/publication',{request_id:pending.id,rights_confirmed:true,people_policy:policy});
      },r=>{if(r?.data.state==='published'){el('dialog').close();setFeedback('照片已公开。');}});
    });
  }));
  const displayed=d.photo_id?await presentPhoto('/photos/'+d.photo_id,true,epoch):d.wish_deleted;
  if(displayed&&d.is_recipient&&!d.read_at&&ready(epoch)){
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    if(!ready(epoch)||document.visibilityState!=='visible')return;
    try{await post(h5+'/reply/'+id+'/read');await refreshSummary();}
    catch{if(ready(epoch))setFeedback('已读暂未同步，可重新打开本页重试。');}
  }
}
async function drafts(epoch){
  let r=await own('/me/wishes?limit=20');if(!ready(epoch))return;
  shell(top()+page('草稿箱','', '<div id="draft-rows" class="rows"></div>'+btn('加载更多','id="draft-more" hidden')+feedback+navButton('compose','写一封愿望','primary arrow')));
  function apply(append=false){
    const rows=r.data.filter(w=>w.status==='draft').map(w=>row(w.text||'未填写正文',regionName(w.region_code),'data-draft="'+w.id+'"')).join('');
    if(append){el('#draft-rows .empty')?.remove();el('#draft-rows').insertAdjacentHTML('beforeend',rows);}
    else el('#draft-rows').innerHTML=rows||empty('没有草稿。');
    if(!el('#draft-rows').children.length)el('#draft-rows').innerHTML=empty(r.meta.next_cursor?'当前页没有草稿。':'没有草稿。');
    el('#draft-more').hidden=!r.meta.next_cursor;
  }
  apply();
  bind('#draft-more','click',e=>action(e.currentTarget,()=>own('/me/wishes?limit=20&cursor='+enc(r.meta.next_cursor)),v=>{r=v;apply(true);}));
}
async function manage(epoch){
  const id=current.id;
  if(!validId(id))throw {code:'INVALID_ARGUMENT'};
  await loadRegions();
  const w=(await own('/me/wishes/'+id)).data;
  const replies=w.status==='draft'?null:await own(h5+'/replies?tab=received&wish='+id);
  if(!ready(epoch))return;
  shell(top()+page(w.status==='draft'?'愿望草稿':'管理愿望',regionName(w.region_code),
    '<p class="serif prewrap">'+escape(w.text)+'</p><p class="muted" id="wish-status">'+escape(stateNames[w.discovery_state])+'</p>'+
    (w.status==='draft'?btn('继续编辑','data-edit="'+id+'"','primary arrow'):
      '<form id="manage">'+label('回柬数量','<select name="limit">'+limitOptions(w.reply_limit)+'</select>')+
      label('接收期限','<select name="days">'+durationOptions(w.receive_days)+'</select>')+
      label('接收状态','<select name="accepting">'+options([['yes','继续接收'],['no','暂停接收']],w.accepting_replies?'yes':'no')+'</select>')+
      '<button class="btn primary" type="submit">保存设置</button></form>'+
      '<h3>已收到的回应</h3><div id="manage-rows" class="rows">'+(replies.data.length?privateRows(replies.data):empty('还没有人回应。'))+'</div>'+
      (replies.meta.next_cursor?btn('加载更多','id="manage-more"'):'') )+
    feedback+'<div class="actions">'+btn(w.status==='draft'?'删除草稿':'删除愿望','id="delete-wish"','danger')+'</div>'));
  const f=el('#manage');
  f?.addEventListener('input',()=>{formDirty=true;});
  f?.addEventListener('submit',e=>{
    e.preventDefault();
    action(e.submitter,()=>patch('/me/wishes/'+id,{...pair(f),accepting_replies:f.accepting.value==='yes'}),r=>{
      formDirty=false;regions.clear();el('#wish-status').textContent=stateNames[r.data.discovery_state];setFeedback('设置已保存。');
    });
  });
  let cursor=replies?.meta.next_cursor;
  bind('#manage-more','click',e=>{const b=e.currentTarget;action(b,()=>own(h5+'/replies?tab=received&wish='+id+'&cursor='+enc(cursor)),v=>{
    el('#manage-rows').insertAdjacentHTML('beforeend',privateRows(v.data));cursor=v.meta.next_cursor;b.hidden=!cursor;
  });});
  bind('#delete-wish','click',()=>{
    dialog('<h2>'+ (w.status==='draft'?'删除草稿？':'删除愿望？')+'</h2><p>'+
      (w.status==='draft'?'删除后，草稿无法恢复。':'删除后，愿望停止展示与接收。已有回应会保留，原愿望正文将隐藏。')+
      '</p><p class="feedback" role="status" data-modal-feedback></p><div class="actions">'+btn('确认删除','id="confirm-delete"','danger')+btn('取消','data-close')+'</div>');
    bind('#confirm-delete','click',e=>action(e.currentTarget,async()=>{
      try{return await remove('/me/wishes/'+id);}catch(err){const n=el('[data-modal-feedback]');if(n)n.textContent=message(err);throw err;}
    },()=>{formDirty=false;regions.clear();go(w.status==='draft'?'drafts':'mail',w.status==='draft'?{}:{tab:'sent'},{force:true,replace:true});}));
  });
}
function stats(counts){
  return '<div class="stats">'+Object.entries({countries:'国家',cities:'城市',replies:'回应'}).map(([key,name])=>'<div><strong>'+Number(counts[key])+'</strong><small>'+name+'</small></div>').join('')+'</div>';
}
async function earth(epoch,other=false){
  await loadRegions();
  if(other&&!validId(current.id))throw {code:'INVALID_ARGUMENT'};
  let data;
  try{data=(await (other?pub(h5+'/public-earth/'+current.id):own(h5+'/earth'))).data;}
  catch(e){
    if(other&&e.status===404&&ready(epoch)){shell(top()+page('对方暂未开放地球','仅在对方主动开启后可查看。',btn('返回','data-back','primary')));return;}
    throw e;
  }
  if(!ready(epoch))return;
  const cities=data.cities?.map(r=>({...r,display_name:regionName(r.region_code),count:r.replies}))||[];
  shell(top({action:other?'':'<button class="icon" aria-label="展示设置" id="earth-settings">◉</button>'})+
    page(other?'某人的地球':'我的地球',other?'地球主题 · 原初':'寄往远方的心愿，以及世界寄回的消息。',
      stats(data.counts)+'<div class="globe"><canvas aria-label="点阵地球"></canvas><div class="markers"></div></div>'+
      (other?'':cities.length?'<div class="rows">'+cities.map(c=>row(c.display_name,c.replies+' 封回应','data-city="'+c.region_code+'"')).join('')+'</div>':empty('第一封真实回应会点亮你的地球。'))+
      feedback+'<div class="actions">'+navButton('world','回到世界','primary arrow')+btn(other?'我也想拥有这个主题':'装扮我的星球','data-unavailable')+'</div>'));
  const key=other?'other':'earth';
  mountGlobe(el('.globe'),cities,{pose:worldPose.get(key),onPose:v=>worldPose.set(key,v),onChoose:openCity});
  function openSettings(value=data.visible,preview=false){
    dialog(preview?'<span class="kicker">EARTH / PREVIEW</span><h2>某人的地球</h2>'+
      (value?stats(data.counts)+'<p>地球主题 · 原初</p>':'<p>对方暂未开放地球。</p>')+
      btn('返回展示设置','id="preview-return"','primary'):
      '<span class="kicker">EARTH / DISPLAY</span><h2>展示我的地球</h2><p>开启后，其他人可从你的公开回应进入只读地球，只能查看主题和汇总数量。</p>'+
      '<label class="field"><span class="check"><input id="visible" type="checkbox" '+(value?'checked':'')+'> 允许展示主题与汇总数量</span></label>'+
      '<p class="feedback" role="status" data-modal-feedback></p><div class="actions">'+btn('保存设置','id="save-earth"','primary')+
      btn('预览公开效果','id="preview-earth"')+btn('关闭','data-close')+'</div>',{kind:'earth-settings'});
    bind('#preview-return','click',()=>openSettings(value));
    bind('#preview-earth','click',()=>openSettings(el('#visible').checked,true));
    bind('#save-earth','click',e=>{
      const checked=el('#visible').checked;
      action(e.currentTarget,async()=>{
        try{return await patch(h5+'/earth',{visible:checked});}
        catch(error){el('[data-modal-feedback]').textContent=message(error);throw error;}
      },r=>{data.visible=r.data.visible;el('dialog').close();setFeedback('展示设置已保存。');});
    });
  }
  bind('#earth-settings','click',()=>openSettings());
  async function openCity(city){
    const dlg=dialog('<h2>'+escape(regionName(city))+'</h2><div id="city-rows" class="rows">'+empty('正在读取该地点的回应…')+'</div>'+btn('关闭','data-close'),{kind:'city'});
    try{
      const p=h5+'/replies?tab=all&city='+enc(city);
      const result=await own(p);
      if(!dlg.isConnected||!ready(epoch))return;
      el('#city-rows').innerHTML=privateRows(result.data)||empty('这里还没有回应。');
      let cursor=result.meta.next_cursor;
      if(cursor){
        el('#city-rows').after(Object.assign(document.createElement('button'),{id:'city-more',className:'btn',textContent:'加载更多'}));
        bind('#city-more','click',e=>{const b=e.currentTarget;action(b,()=>own(p+'&cursor='+enc(cursor)),v=>{
          el('#city-rows').insertAdjacentHTML('beforeend',privateRows(v.data));cursor=v.meta.next_cursor;b.hidden=!cursor;
        });});
      }
    }catch(e){if(dlg.isConnected)el('#city-rows').innerHTML=empty(message(e))+btn('重试','data-city="'+escape(city)+'"');}
  }
  el('.page')?.addEventListener('click',e=>{const code=e.target.closest('[data-city]')?.dataset.city;if(code)openCity(code);});
  // City sheets can be reopened after an error without changing the map route.
  app.onclick=e=>{const code=e.target.closest('dialog [data-city]')?.dataset.city;if(code)openCity(code);};
}

async function success(epoch){
  const id=current.id,isReply=current.kind==='reply';
  if(!validId(id))throw {code:'INVALID_ARGUMENT'};
  const r=await own(isReply?h5+'/reply/'+id:'/me/wishes/'+id);
  const data=r.data;
  if(isReply?data.is_recipient:data.status!=='published')throw {code:'FORBIDDEN'};
  let publication='';
  if(isReply&&current.public!=='private'){
    try{
      const p=await own('/replies/'+id+'/publication');
      publication=p.data?.state==='published'?'照片已获授权公开。':'回柬已投递。公开处理尚未确认。';
    }catch{publication='回柬已投递。公开处理尚未确认。';}
  }
  if(!ready(epoch))return;
  shell(top()+page(isReply?'你的此刻已经留下。':'愿望已经去往远方。',publication,
    '<div class="actions">'+(isReply?navButton('earth','查看我的地球','primary arrow'):btn('查看我寄出的','data-go="mail" data-mail-tab="sent"','primary arrow'))+
    navButton('world','继续看看世界')+'</div>'));
}

let captchaLoader;
function loadCaptcha(){
  if(window.turnstile)return Promise.resolve(window.turnstile);
  if(!captchaLoader)captchaLoader=new Promise((resolve,reject)=>{
    const s=document.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';s.async=true;
    const timer=setTimeout(()=>reject(Error('CAPTCHA_TIMEOUT')),12000);
    s.onload=()=>{clearTimeout(timer);if(window.turnstile)resolve(window.turnstile);else reject(Error('CAPTCHA_NOT_READY'));};
    s.onerror=()=>{clearTimeout(timer);s.remove();reject(Error('CAPTCHA_UNAVAILABLE'));};document.head.append(s);
  }).catch(e=>{captchaLoader=null;throw e;});
  return captchaLoader;
}
async function verified(session){
  if(!session?.access_token)return null;
  const r=await sb.auth.getUser(session.access_token);
  return r.data.user?.phone_confirmed_at&&!r.data.user.is_anonymous?r.data.user:null;
}
function login(epoch){
  if(user){
    const next=history.state?.resume;
    go(next?.p||'world',next||{}, {force:true,replace:true});return;
  }
  shell(top({mail:false})+page('世界很大，愿望会有回音。','手机号登录即注册。浏览公开愿望无需登录。',
    '<form id="login">'+label('手机号 +86','<input name="phone" type="tel" inputmode="numeric" autocomplete="tel-national" placeholder="输入 11 位手机号" required>')+
    '<div id="captcha"></div><p id="captcha-info" class="muted"></p>'+btn('获取验证码','id="send-code" disabled','primary')+
    label('短信验证码','<input name="otp" inputmode="numeric" autocomplete="one-time-code" placeholder="输入短信验证码" maxlength="10">')+
    feedback+'<button type="submit" class="btn primary arrow">继续</button></form>'+
    '<div class="actions">'+navButton('world','先去看看世界')+'</div>'+
    '<details><summary class="plain">受控测试账号</summary><form id="test-login">'+
    label('本次测试凭证','<input name="token" type="password" autocomplete="off" required placeholder="由测试管理员签发">')+
    '<button type="submit" class="btn">验证测试凭证</button></form></details>'));
  const f=el('#login'),b=el('#send-code');let challenge='',widget;
  const phone=()=>{const n=f.phone.value.replace(/\s+/g,'');return /^1[3-9]\d{9}$/.test(n)?'+86'+n:null;};
  function available(){
    const left=Math.max(0,Math.ceil((otpUntil-Date.now())/1000));
    b.disabled=inProgress||!challenge||!phone()||left>0;
    b.textContent=left?left+' 秒后可重发':'获取验证码';
  }
  bind('#login','input',available);
  const tick=setInterval(()=>{if(!b.isConnected){clearInterval(tick);return;}available();},1000);
  const loginComplete=async session=>{
    const who=await verified(session);
    if(!who)throw {code:'REAL_LOGIN_REQUIRED'};
    if(!ready(epoch))return;
    user=who;await refreshSummary();
    const next=history.state?.resume;
    go(next?.p||'world',next||{}, {force:true,replace:true});
  };
  b.addEventListener('click',()=>action(b,async()=>{
    if(!phone()||!challenge)throw {code:'captcha_failed'};
    const {error}=await sb.auth.signInWithOtp({phone:phone(),options:{channel:'sms',shouldCreateUser:true,captchaToken:challenge}});
    challenge='';window.turnstile?.reset(widget);
    if(error)throw error;
    otpUntil=Date.now()+60000;
    setFeedback('验证码发送请求已受理，请查看短信。');f.otp.focus();
  }));
  f.addEventListener('submit',e=>{
    e.preventDefault();action(e.submitter,async()=>{
      if(!phone()||!/^\d{6,10}$/.test(f.otp.value.trim()))throw {code:'INVALID_ARGUMENT'};
      const {data,error}=await sb.auth.verifyOtp({phone:phone(),token:f.otp.value.trim(),type:'sms'});
      if(error)throw error;
      return data.session;
    },loginComplete);
  });
  bind('#test-login','submit',e=>{
    e.preventDefault();
    action(e.submitter,async()=>{
      const token=e.currentTarget.token.value.trim();
      if(!/^[a-z0-9_-]{48,160}$/i.test(token))throw {code:'INVALID_ARGUMENT'};
      const {data,error}=await sb.auth.verifyOtp({token_hash:token,type:'magiclink'});
      if(error)throw error;
      return data.session;
    },loginComplete);
  });
  loadCaptcha().then(ts=>{
    if(!ready(epoch))return;
    widget=ts.render('#captcha',{sitekey:config.captchaSiteKey,size:el('#captcha').clientWidth<310?'compact':'normal',
      callback:t=>{challenge=t;available();},'expired-callback':()=>{challenge='';available();},
      'error-callback':()=>{challenge='';available();el('#captcha-info').textContent='人机验证未完成，请检查网络后重试。';}});
  }).catch(()=>{if(ready(epoch))el('#captcha-info').textContent='人机验证暂不可用。短信发送保持关闭。';});
}
async function render(){
  const epoch=++viewEpoch;
  current=readRoute();app.onclick=null;clearBlobs();updateLoading();
  if(protectedRoutes.has(current.p)&&!user){
    const resume=current;
    go('login',{}, {replace:true,force:true});
    history.replaceState({...history.state,resume},'',location.href);
    return;
  }
  const handlers={world,search,wish,compose,reply,mail,letter,thanks:e=>letter(e,true),earth,other:e=>earth(e,true),drafts,manage,login,success};
  try{
    if(['wish','mail','letter','thanks','manage','drafts'].includes(current.p))await loadRegions();
    if(!ready(epoch))return;
    await handlers[current.p](epoch);
    if(ready(epoch))requestAnimationFrame(()=>{if(ready(epoch))window.scrollTo(0,history.state?.scroll||0);});
  }catch(err){if(ready(epoch)){
    if(err?.status===401&&user){const resume=current;user=null;summary=null;forms.clear();go('login',{}, {replace:true,force:true});history.replaceState({...history.state,resume},'',location.href);}
    else failView(err);
  }}
}
app.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||b.disabled)return;
  const d=b.dataset;
  if('close'in d){el('dialog')?.close();return;}
  if('back'in d)return back();
  if('retry'in d)return render();
  if(d.go)return go(d.go,d.mailTab?{tab:d.mailTab}:{});
  if(d.region)return go('world',{r:d.region});
  if('near'in d)return go('search',{mode:'near'});
  if('compose'in d)return go('compose',{r:current.r});
  if(d.wish)return go('wish',{id:d.wish});
  if(d.reply)return go('reply',{id:d.reply});
  if(d.draft||d.manage)return go('manage',{id:d.draft||d.manage});
  if(d.edit)return go('compose',{id:d.edit});
  if(d.letter)return go('letter',{id:d.letter});
  if(d.other)return go('other',{id:d.other});
  if('notice'in d)return summary?.latest_received?go('letter',{id:summary.latest_received}):summary?.latest_thanks?go('thanks',{id:summary.latest_thanks}):go('mail');
  if('dismiss'in d){showNotice=false;b.closest('.notice')?.remove();return;}
  if('unavailable'in d){setFeedback('装扮暂未开放。');return;}
  if('logout'in d){
    action(b,async()=>{const r=await sb.auth.signOut({scope:'local'});if(r.error)throw r.error;},()=>{user=null;summary=null;forms.clear();regions.clear();go('world',{}, {force:true,replace:true});});
  }
});
addEventListener('popstate',()=>{
  const modal=el('dialog[open]');
  if(modal){history.pushState({mowink:true,depth:(history.state?.depth||0)+1,scroll:window.scrollY},'','#'+new URLSearchParams(current));modal.close();return;}
  if(!leave()){history.pushState({mowink:true,depth:(history.state?.depth||0)+1},'','#'+new URLSearchParams(current));return;}
  formDirty=false;render();
});
addEventListener('beforeunload',e=>{if(formDirty||inProgress){e.preventDefault();e.returnValue='';}});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&user)refreshSummary();});
if(!history.state?.mowink)history.replaceState({mowink:true,depth:0,scroll:0},'',location.href);
try{user=await verified((await sb.auth.getSession()).data.session);await refreshSummary();}catch{user=null;}
sb.auth.onAuthStateChange((event,session)=>{
  if(event==='SIGNED_OUT'&&user){
    user=null;summary=null;forms.clear();regions.clear();clearBlobs();
    setTimeout(()=>go('world',{}, {force:true,replace:true}),0);
  }
  if(event==='TOKEN_REFRESHED'&&session?.user?.id!==user?.id&&user){
    user=null;summary=null;forms.clear();clearBlobs();setTimeout(render,0);
  }
});
await render();
