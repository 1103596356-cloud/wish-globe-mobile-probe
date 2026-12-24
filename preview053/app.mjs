import {runtime,model,navigate,catalog,errorText,beginPresentation,publishPresentation,resetMotionViews} from './modules/runtime.mjs';
import {createNavigation,route,clearPrivateNavigation} from './modules/navigation.mjs';
import {currentUser,supabase,beginRouteRequests,invalidateIdentity,setDataIdentity} from './modules/session.mjs';
import {world,search,near} from './modules/world.mjs';
import {compose,reply} from './modules/forms.mjs';
import {mail,drafts,own,letter} from './modules/mail.mjs';
import {earth} from './modules/earth.mjs';
import {publicLetter} from './modules/public-letter.mjs';
import {login} from './modules/auth.mjs';
import {routeStatus,clearRouteStatus,localWait} from './modules/route-status.mjs';
import {installViewport} from './modules/mobile-layout.mjs';
const protectedPages=new Set(['compose','reply','mail','drafts','own','letter','thanks','earth']);
const controllers={'public-letter':publicLetter,world,search,near,compose,reply,mail,drafts,own,letter,thanks:(r,e)=>letter({...r,overlay:'thanks'},e),earth,login};
const app=document.querySelector('#app');installViewport(app);app.querySelector('.initial-status')?.remove();
const timings=[];window.MOWINK_ROUTE_TIMINGS=timings;
function timed(promise,ms){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new DOMException('Authentication wait timed out','TimeoutError')),ms);})]).finally(()=>clearTimeout(timer));}
let initialized=false, stopPending=()=>{};
function clearPrivateState(){
  runtime.forms.clear();for(const name of Object.keys(sessionStorage))if(name.startsWith('mowink-review053-form:'))sessionStorage.removeItem(name);
  sessionStorage.removeItem('mowink-review053-auth');sessionStorage.removeItem('mowink-review053-intent');
  for(const url of runtime.blobs)URL.revokeObjectURL(url);runtime.blobs.clear();runtime.activeForm=null;runtime.selectedWish=null;runtime.selectedReply=null;runtime.submission=null;runtime.auth=null;runtime.camera.clear();runtime.mailPositions?.clear();runtime.displayDraft=null;runtime.summary=null;runtime.dirty=false;runtime.noticeDismissed=false;runtime.user=null;resetMotionViews();invalidateIdentity();setDataIdentity(null);
}
function loginRequired(current){
  const intent=JSON.stringify(current);if(runtime.user||protectedPages.has(runtime.presentedRoute?.page))clearPrivateState();sessionStorage.setItem('mowink-review053-intent',intent);navigate({page:'login'},{replace:true,force:true});
}
async function render(options={}){
  const current=route();runtime.current=current;runtime.routeFailure=null;runtime.epoch++;const epoch=runtime.epoch;beginRouteRequests();runtime.pendingEpoch=epoch;beginPresentation(options.direction);
  const ticket={page:current.page,overlay:current.overlay||null,started:performance.now(),sessionMs:null,catalogMs:null,controllerMs:null,stagedDomMs:null,result:'PENDING'};
  runtime.routeTiming=ticket;timings.push(ticket);if(timings.length>100)timings.shift();
  stopPending();clearRouteStatus();
  const source=runtime.presentedView?.scene;
  const anchor=options.control?.closest?.('[data-control-event],.globe-point');
  stopPending=localWait(anchor&&source?.contains(anchor)?anchor:!source?app:null,'正在获取内容');
  app.setAttribute('aria-busy','true');app.dataset.routeState='loading';
  const start=performance.now();
  const regions=current.page==='login'?null:catalog();
  // Both transports start together. Attach a rejection handler before waiting
  // for session verification so a faster catalog failure is always observed.
  regions?.catch(()=>{});
  try{
    const user=await timed(currentUser(),15000);ticket.sessionMs=Math.round(performance.now()-start);if(epoch!==runtime.epoch){ticket.result='CANCELLED';return;}
    if(runtime.user&&runtime.user.id!==user?.id)clearPrivateState();runtime.user=user;setDataIdentity(user?.id||null);
    if(protectedPages.has(current.page)&&!(current.page==='earth'&&current.publication)&&!runtime.user){ticket.result='LOGIN_REDIRECT';loginRequired(current);return;}
    if(regions){const beforeCatalog=performance.now();await regions;ticket.catalogMs=Math.round(performance.now()-beforeCatalog);}
    if(epoch!==runtime.epoch){ticket.result='CANCELLED';return;}
    const beforeController=performance.now();await (controllers[current.page]||world)(current,epoch);ticket.controllerMs=Math.round(performance.now()-beforeController);if(epoch!==runtime.epoch){ticket.result='CANCELLED';return;}
    if(runtime.routeFailure){const failure=runtime.routeFailure;runtime.routeFailure=null;throw failure;}
    publishPresentation(current);runtime.navigation.restore();
    ticket.result='READY';app.dataset.routeState='ready';clearRouteStatus();
  }catch(error){
    if(epoch!==runtime.epoch){ticket.result='CANCELLED';return;}
    if((error?.status===401||['LOGIN_REQUIRED','AUTH_SESSION_INVALID'].includes(error?.code))&&protectedPages.has(current.page)&&!current.publication){ticket.result='LOGIN_REDIRECT';loginRequired(current);return;}
    ticket.result='ERROR';ticket.error=error?.code||error?.name||'REQUEST_FAILED';app.dataset.routeState='error';
    publishPresentation(current,{failed:true});
    routeStatus(errorText(error),{kind:'error',retry:render,back:()=>runtime.navigation.back()});
  }finally{ticket.totalMs=Math.round(performance.now()-ticket.started);if(epoch===runtime.epoch){runtime.pendingEpoch=null;stopPending();app.setAttribute('aria-busy','false');}}
}
runtime.navigation=createNavigation({onChange:render,canLeave:(target,options={})=>{
  if(runtime.busy)return false;
  if(!runtime.dirty)return true;
  if(runtime.current.page==='compose'&&options.probe)return false;
  if(runtime.current.page==='compose'&&options.pop&&runtime.current.overlay==='leave'){
    runtime.navigation.go({...runtime.current,overlay:null},{force:true,replace:true});return false;
  }
  if(runtime.current.page==='compose'&&runtime.current.overlay!=='leave'){
    runtime.pendingLeave=options.resume||(()=>target?runtime.navigation.go(target,{force:true,replace:true}):runtime.navigation.back());
    runtime.navigation.go({...runtime.current,overlay:'leave'},{force:true,replace:true});return false;
  }
  return true;
}});
supabase.auth.onAuthStateChange((event,session)=>{
  if(!initialized)return;
  if(event==='SIGNED_OUT'||runtime.user&&session?.user?.id!==runtime.user.id){clearPrivateState();runtime.epoch++;clearPrivateNavigation();render();}
});
// Start the most visited destination alongside the cold home render. The
// same in-memory promise supplies navigation even while a download is in flight.
if(route().page==='world')model('850:372').catch(()=>{});
await render();initialized=true;
const idle=window.requestIdleCallback||((fn)=>setTimeout(fn,500));idle(async()=>{for(const id of ['850:372','862:3478','850:1297','850:260','850:214','850:325','850:982']){if(document.visibilityState!=='visible')break;try{await model(id);}catch{}}});
let checking=false;async function checkUnread(){if(checking||!runtime.user||document.visibilityState!=='visible'||runtime.pendingEpoch)return;checking=true;try{const {summary}=await import('./modules/runtime.mjs');await summary();}catch{}finally{checking=false;}}
setInterval(checkUnread,30000);document.addEventListener('visibilitychange',checkUnread);
