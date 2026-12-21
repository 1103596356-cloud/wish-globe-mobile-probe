import {runtime,draw,navigate,catalog,feedback,errorText} from './modules/runtime.mjs';
import {createNavigation,route,clearPrivateNavigation} from './modules/navigation.mjs';
import {currentUser,supabase} from './modules/session.mjs';
import {world,search,near} from './modules/world.mjs';
import {compose,reply} from './modules/forms.mjs';
import {mail,drafts,own,letter} from './modules/mail.mjs';
import {earth} from './modules/earth.mjs';
import {publicLetter} from './modules/public-letter.mjs';
import {login} from './modules/auth.mjs';
const protectedPages=new Set(['compose','reply','mail','drafts','own','letter','thanks','earth']);
const controllers={'public-letter':publicLetter,world,search,near,compose,reply,mail,drafts,own,letter,thanks:(r,e)=>letter({...r,overlay:'thanks'},e),earth,login};
let initialized=false;
async function render(){
 const current=route();runtime.current=current;runtime.epoch++;const epoch=runtime.epoch;
 document.querySelector('#app').setAttribute('aria-busy','true');
 try{
  runtime.user=await currentUser();if(epoch!==runtime.epoch)return;
  if(protectedPages.has(current.page)&&!(current.page==='earth'&&current.publication)&&!runtime.user){sessionStorage.setItem('mowink-review052-intent',JSON.stringify(current));navigate({page:'login'},{replace:true,force:true});return;}
  await catalog();if(epoch!==runtime.epoch)return;
  await (controllers[current.page]||world)(current,epoch);if(epoch!==runtime.epoch)return;
  runtime.navigation.restore();
 }catch(error){
  if(epoch!==runtime.epoch)return;
  if(!runtime.view)await draw('850:135',{epoch});
  feedback(errorText(error));
 }finally{if(epoch===runtime.epoch)document.querySelector('#app').setAttribute('aria-busy','false');}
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
 if(event==='SIGNED_OUT'||runtime.user&&session?.user?.id!==runtime.user.id){
  runtime.forms.clear();for(const name of Object.keys(sessionStorage))if(name.startsWith('mowink-review052-form:'))sessionStorage.removeItem(name);sessionStorage.removeItem('mowink-review052-auth');sessionStorage.removeItem('mowink-review052-intent');for(const url of runtime.blobs)URL.revokeObjectURL(url);runtime.blobs.clear();runtime.activeForm=null;runtime.selectedWish=null;runtime.selectedReply=null;runtime.submission=null;runtime.auth=null;runtime.camera.clear();runtime.mailPositions?.clear();runtime.displayDraft=null;runtime.summary=null;runtime.dirty=false;runtime.noticeDismissed=false;runtime.user=null;runtime.epoch++;runtime.view?.destroy();runtime.view=null;clearPrivateNavigation();render();
 }
});
await render();initialized=true;

let checking=false;async function checkUnread(){if(checking||!runtime.user||document.visibilityState!=='visible')return;checking=true;try{const {summary}=await import('./modules/runtime.mjs');await summary();}catch{}finally{checking=false;}}
setInterval(checkUnread,30000);document.addEventListener('visibilitychange',checkUnread);
