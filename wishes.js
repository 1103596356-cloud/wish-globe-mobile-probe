import {createMvpClient,createAuthFetch,validateWishText,normalizeWishText,countCodePoints} from './client/mvp-client.mjs';
const $=id=>document.getElementById(id),cfg=window.MVP_BACKEND_TEST;
const sb=window.supabase.createClient(cfg.supabaseUrl,cfg.publishableKey,{auth:{storageKey:'wish-task01-phone-'+cfg.projectRef+'-auth',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false},global:{fetch:createAuthFetch({supabaseUrl:cfg.supabaseUrl})}});
const api=createMvpClient({getSession:async()=>(await sb.auth.getSession()).data.session});
let user=null,posting=false,editing=null,pending=null,cursor=null,more=false,loading=false;
for(const [value,label] of window.WISH_REGIONS||[]){const o=document.createElement('option');o.value=value;o.textContent=label;$('region').append(o);}
function controls(){$('save').disabled=!user||posting;$('refresh').disabled=!user||loading;$('more').disabled=!user||loading||!more;}
function counter(){try{$('counter').textContent=countCodePoints(normalizeWishText($('text').value))+' / 500（trim后Unicode码点）';}catch{$('counter').textContent='正文包含无效Unicode字符';}}
$('text').addEventListener('input',counter);
function reset() {editing=null;pending=null;$('text').value='';$('status').value='draft';$('saved').textContent='';counter();}
$('new').onclick=reset;
function row(w){const el=document.createElement('article'),pre=document.createElement('pre');el.className='wish-card';pre.textContent=JSON.stringify(w,null,2);el.append(pre);const button=(text,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=async()=>{b.disabled=true;try{await fn();await list(true);}catch(e){$('state').textContent=e.code||e.message;}finally{if(b.isConnected)b.disabled=false;}};el.append(b);};
 if(['draft','published'].includes(w.status))button('载入编辑',async()=>{editing=w.id;pending=null;$('text').value=w.text;$('region').value=w.region_code;$('status').value=w.status;$('limit').value=w.reply_limit??'';$('days').value=w.receive_days??'';counter();});
 if(w.status==='published')button(w.accepting_replies?'暂停接收':'恢复接收',()=>api.request('/me/wishes/'+w.id,{method:'PATCH',body:{accepting_replies:!w.accepting_replies}}));
 button('撤回（保留历史）',()=>api.request('/me/wishes/'+w.id,{method:'PATCH',body:{status:'withdrawn'}}));
 button('用户删除（不可恢复）',async()=>{if(!confirm('删除此测试愿望？它将从你的正常列表隐藏，回柬作者仍可看自己发送的内容，不能恢复。'))return;await api.request('/me/wishes/'+w.id,{method:'DELETE'});if(editing===w.id)reset();});
 $('list').append(el);
}
async function list(resetPage=false){if(!user||loading)return;loading=true;controls();try{if(resetPage){cursor=null;$('list').replaceChildren();}const r=await api.request('/me/wishes?limit=10'+(cursor?'&cursor='+encodeURIComponent(cursor):''));for(const w of r.data)row(w);cursor=r.meta.next_cursor;more=r.meta.has_more;if(!$('list').childElementCount)$('list').textContent='暂无未删除的云端愿望。';}finally{loading=false;controls();}}
$('refresh').onclick=()=>list(true).catch(e=>{$('state').textContent=e.code||e.message;});$('more').onclick=()=>list().catch(e=>{$('state').textContent=e.code||e.message;});
$('wishForm').onsubmit=async e=>{e.preventDefault();if(posting||!user)return;posting=true;controls();try{const data={text:$('text').value,region_code:$('region').value,status:$('status').value,reply_limit:$('limit').value?Number($('limit').value):null,receive_days:$('days').value?Number($('days').value):null};validateWishText(data.text,{allowEmpty:data.status==='draft'});const fingerprint=JSON.stringify(data);if(!pending||pending.fingerprint!==fingerprint)pending={fingerprint,request_id:crypto.randomUUID()};const r=await api.request(editing?'/me/wishes/'+editing:'/wishes',{method:editing?'PATCH':'POST',body:editing?data:{...data,request_id:pending.request_id}});editing=r.data.id;$('saved').textContent=JSON.stringify(r.data,null,2);$('state').textContent='云端已确认保存：'+r.data.id;await list(true);}catch(e){$('state').textContent=(e.code||e.message)+'；未显示成功。结果不确定时请先刷新云端列表，再重试原内容。';}finally{posting=false;controls();}};
async function restore(){const {data,error}=await sb.auth.getUser();if(error||!data.user){user=null;editing=null;pending=null;$('list').replaceChildren();$('identity').textContent='游客：发布/管理需要现有手机号账号';}else{if(user&&user.id!==data.user.id)reset();user=data.user;$('identity').textContent='真实Supabase用户ID：'+user.id;await list(true);}controls();}
restore().catch(e=>{$('identity').textContent='会话或网络核验失败：'+(e.code||e.message);controls();});
sb.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'){user=null;reset();$('list').replaceChildren();$('identity').textContent='游客';controls();}});
