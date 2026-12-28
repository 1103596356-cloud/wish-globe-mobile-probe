import {controlledScenario} from './model.mjs';
import {mediaCache} from './media.mjs';
import {detailScreen,mailboxScreen,reminderScreen,tag} from './ui.mjs';
import {motionLog,paperGesture,transition} from './motion.mjs';

const app=document.querySelector('#app');
const tools=document.querySelector('#lab-tools');
const scenarioControl=document.querySelector('#scenario'),network=document.querySelector('#network');
const note=document.querySelector('#lab-note');
const cache=mediaCache(),readIds=new Set(),scrolls=new Map();
const modes=new Set([...scenarioControl.options].map(option=>option.value));
const query=new URLSearchParams(location.search);
let scenario=modes.has(query.get('case'))?query.get('case'):'single';
let replies=controlledScenario(scenario),active=null,state=null,inFlight=null,scope=new AbortController(),releasePaper=null;
window.labEvidence={type:'CONTROLLED',motion:motionLog};
tools.hidden=query.get('capture')==='1';
scenarioControl.value=scenario;
function layout(){
  const measured=visualViewport?.scale===1?visualViewport.height:innerHeight;
  document.documentElement.style.setProperty('--visible-height',Math.round(measured)+'px');
  document.documentElement.style.setProperty('--tool-height',tools.offsetHeight+'px');
}
visualViewport?.addEventListener('resize',layout);
window.addEventListener('resize',layout);
new ResizeObserver(layout).observe(tools);layout();
function resetContent(){
  cache.reset(network.value);scrolls.clear();readIds.clear();replies=controlledScenario(scenario);
}
function route(view='mail',extra={}){
  return {lab:true,scenario,view,tab:'received',index:0,depth:0,...extra};
}
function urlFor(next){
  const p=new URLSearchParams({view:next.view,tab:next.tab});
  if(next.id)p.set('id',next.id);
  if(next.index)p.set('photo',next.index);
  return '#'+p;
}
function stash(){
  if(!active||state.view!=='mail')return;
  scrolls.set(state.tab,{
    y:active.querySelector('.scroll-content')?.scrollTop||0,
    x:active.querySelector('.mail-strip')?.scrollLeft||0
  });
}
function navigate(next,replace=false){
  stash();
  history[replace?'replaceState':'pushState'](next,'',urlFor(next));
  render(next);
}
function back(){
  if(state.depth>0)history.back();
  else navigate(route('mail'),true);
}
function notify(text){note.textContent=text;layout();}
const boundary=()=>notify('该入口属于 G1 后的业务接入。本 Lab 未执行账号操作或写入。');

function hydrate(screen){
  const signal=scope.signal;
  for(const slot of screen.querySelectorAll('.photo-slot[data-photo-id]')){
    const photo={id:slot.dataset.photoId,url:slot.dataset.photoUrl};
    const img=slot.querySelector('img');
    function show(asset){
      if(signal.aborted)return;
      img.src=asset.url;slot.dataset.loaded='';
      slot.removeAttribute('aria-busy');
    }
    function load(){
      slot.querySelector('.photo-error')?.remove();
      const hit=cache.ready.get(photo.id);
      if(hit){show(hit);return;}
      slot.setAttribute('aria-busy','true');
      cache.load(photo).then(show,()=>{
        if(signal.aborted)return;
        slot.removeAttribute('aria-busy');
        if(slot.dataset.photoRole!=='image')return;
        const retry=tag('button','photo-error','照片暂不可用，重试');
        retry.type='button';
        retry.addEventListener('click',load);
        slot.append(retry);
      });
    }
    load();
  }
}
function restoreMailbox(screen,tab){
  const prior=scrolls.get(tab);
  if(!prior)return;
  screen.querySelector('.scroll-content').scrollTop=prior.y;
  const strip=screen.querySelector('.mail-strip');
  if(strip)strip.scrollLeft=prior.x;
}
function render(next){
  if(next.scenario!==scenario){
    scenario=next.scenario;scenarioControl.value=scenario;resetContent();
  }
  inFlight?.cancel();inFlight=null;releasePaper?.();releasePaper=null;
  scope.abort();scope=new AbortController();
  const old=active,previous=state;
  state=next;
  const reply=replies.find(record=>record.id===state.id)||replies[0];
  const actions={
    back,boundary,
    mail:()=>state.view==='detail'&&state.depth>0&&state.from==='mail'?back():navigate(route('mail',{tab:state.tab}),true),
    reminder:()=>navigate(route(replies.length?'reminder':'mail')),
    tab:tab=>tab==='received'?navigate({...state,tab},true):boundary(),
    detail:(id,type)=>navigate(route('detail',{id,tab:state.tab,depth:type==='switch'?state.depth:state.depth+1,from:type==='switch'?state.from:state.view}),type==='switch'),
    cycle:()=>{
      if(reply?.media.length>1){
        const before=active.querySelector('.scroll-content').scrollTop;
        navigate({...state,index:(state.index+1)%reply.media.length},true);
        active.querySelector('.scroll-content').scrollTop=before;
        active.querySelector('button.photo-badge')?.focus({preventScroll:true});
      }
    }
  };
  // Only the Lab's local read model changes. No network or authentication writes occur.
  if(next.view==='detail'&&reply)readIds.add(reply.id);
  const detail=next.view==='detail'&&reply;
  const reminder=next.view==='reminder'&&reply;
  active=detail?detailScreen(reply,replies,next.index%Math.max(reply.media.length,1),actions,{unread:replies.some(r=>!readIds.has(r.id)),thanks:!!reply.thankedAt})
    :reminder?reminderScreen(reply,actions):mailboxScreen(replies,next.tab,actions,readIds);
  active.dataset.view=detail?'detail':reminder?'reminder':'mail';
  if(old)old.classList.add('outgoing');
  app.append(active);
  cache.retain(new Set([...active.querySelectorAll('.photo-slot[data-photo-id]')].map(e=>e.dataset.photoId)));
  hydrate(active);
  if(active.dataset.view==='mail')restoreMailbox(active,next.tab);
  const kind=old?.dataset.view==='mail'&&detail?'match':old?.dataset.view==='detail'&&active.dataset.view==='mail'?'reverse':old?.dataset.view==='reminder'&&detail?'received':null;
  inFlight=transition(app,old,active,kind);
  if(detail)releasePaper=paperGesture(active.querySelector('.paper-actor'));
  if(reminder)active.querySelector('.reminder-dialog button').focus({preventScroll:true});
  else if(previous?.view==='detail'&&active.dataset.view==='mail'){
    [...active.querySelectorAll('[data-record-id]')].find(card=>card.dataset.recordId===previous.id)?.focus({preventScroll:true});
  }
  app.dataset.view=active.dataset.view;
}
window.addEventListener('popstate',event=>{stash();render(event.state?.lab?event.state:route());});
scenarioControl.addEventListener('change',()=>{
  scenario=scenarioControl.value;
  resetContent();navigate(route(),true);
});
network.addEventListener('change',()=>{
  cache.reset(network.value);notify(/normal/.test(network.value)?'正常网络模式。照片重试仍在当前画板。':'已启用受控网络模式。');
});
document.querySelector('#cold').addEventListener('click',()=>{cache.reset(network.value);notify('已清空本地解码缓存。下一次打开时重新解码。');});
document.querySelector('#mail-scene').addEventListener('click',()=>navigate(route('mail'),true));
document.querySelector('#reminder-scene').addEventListener('click',()=>navigate(route(replies.length?'reminder':'mail'),true));
const start=new URLSearchParams(location.hash.slice(1));
const initial=route(query.get('view')||start.get('view')||'mail',{id:start.get('id')||replies[0]?.id,index:Number(start.get('photo'))||0});
history.replaceState(initial,'',urlFor(initial));render(initial);
