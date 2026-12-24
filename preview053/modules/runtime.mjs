import {transitionScenes,enterWishSheet,installPostcard,leaveWishSheet} from './motion.mjs';
import {settleModal} from './interaction.mjs';
import {routeStatus,clearRouteStatus,localWait} from './route-status.mjs';
import {renderScene} from './scene.mjs';
import {bindings} from './design-bindings.mjs';
import {mountGlobe} from './globe.mjs';
import {read,send,imageBlob} from './session.mjs';
export {read,send,api,update,remove,imageBlob} from './session.mjs';

const modelCache=new Map();
let assetsPromise,catalogPromise;
export const runtime={
  user:null,epoch:0,current:null,view:null,ui:null,navigation:null,
  regions:new Map(),forms:new Map(),camera:new Map(),blobs:new Set(),
  summary:null,selectedReply:null,selectedWish:null,displayDraft:null,
  dirty:false,busy:false,error:null,noticeDismissed:false,lastManualTab:null,presentedView:null,presentedRoute:null,routeSource:null,activeTransition:null,globeHosts:new Map()
};
async function fetchDesign(path){const response=await fetch(path,{signal:AbortSignal.timeout(12000)});if(!response.ok)throw Object.assign(Error('FROZEN_DESIGN_MISSING'),{code:'FROZEN_DESIGN_MISSING',status:response.status});return response.json();}
export async function model(id){
  if(!modelCache.has(id)){
    const pending=fetchDesign('/h5-preview/design/'+id.replace(':','-')+'.json').then(value=>{if(!value.nodes)throw Error('FROZEN_DESIGN_INCOMPLETE');return value;});
    modelCache.set(id,pending);pending.catch(()=>{if(modelCache.get(id)===pending)modelCache.delete(id);});
  }
  return modelCache.get(id);
}
export async function catalog(){
  if(runtime.regions.size)return runtime.regions;
  if(!catalogPromise){
    const pending=(async()=>{const next=new Map();let after=null;do{const response=await read('/regions?limit=100'+(after?'&after='+encodeURIComponent(after):''),{privateData:false,shared:true});for(const item of response.data)next.set(item.region_code,item);after=response.meta?.next_after;}while(after);runtime.regions=next;return next;})();
    catalogPromise=pending;pending.finally(()=>{if(catalogPromise===pending)catalogPromise=null;}).catch(()=>{});
  }
  return catalogPromise;
}
export const regionName=code=>runtime.regions.get(code)?.display_name||code||'';
export const regionPath=code=>runtime.regions.get(code)?.path?.filter(x=>x!=='global').map(regionName).join(' · ')||regionName(code);
export const date=value=>{
  if(!value)return '';
  const parsed=new Date(value.length===10?value+'T12:00:00':value);
  return Number.isFinite(parsed.getTime())?new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit'}).format(parsed).replaceAll('/','.'): '';
};
export const key=()=>crypto.randomUUID();
export const validId=value=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value||'');
export const privateRoute=()=>Boolean(runtime.user);
export function editing(kind,id='new'){
  const name=runtime.user?.id+' '+kind+' '+id;
  if(!runtime.forms.has(name)){const saved=sessionStorage.getItem('mowink-review053-form:'+name);let data={};try{data=JSON.parse(saved||'{}');}catch{}
 const proxy=new Proxy(data,{set(target,key,value){target[key]=value;const {file,...safe}=target;sessionStorage.setItem('mowink-review053-form:'+name,JSON.stringify(safe));return true;}});runtime.forms.set(name,proxy);}
  return runtime.forms.get(name);
}
export function navigate(target,options){return runtime.navigation.go(target,options);}
export function back(){runtime.navigation.back();}
function disposeView(view){
  if(!view)return;
  for(const url of view.blobs||[])URL.revokeObjectURL(url);
  view.blobs?.clear();
  for(const asset of view.photoAssets?.values()||[])if(--asset.refs===0)URL.revokeObjectURL(asset.src);
  view.photoAssets?.clear();view.destroy();
}
export function resetMotionViews(){runtime.activeTransition?.cancel();runtime.activeTransition=null;for(const view of new Set([runtime.view,runtime.presentedView,runtime.routeSource]))if(view)disposeView(view);for(const entry of runtime.globeHosts.values())entry.controller.destroy();runtime.globeHosts.clear();runtime.view=runtime.presentedView=runtime.routeSource=null;runtime.presentedRoute=null;}
export function beginPresentation(direction){
  runtime.activeTransition?.cancel();runtime.activeTransition=null;
  if(runtime.view&&runtime.view!==runtime.presentedView)disposeView(runtime.view);
  runtime.view=runtime.presentedView;runtime.routeSource=runtime.presentedView;runtime.motionDirection=direction||'replace';
}
export function publishPresentation(current,{failed=false}={}){
  const target=runtime.view,source=runtime.routeSource,previous=runtime.presentedRoute;
  if(!target){runtime.routeSource=null;return;}
  if(target===runtime.presentedView&&!source)return;
  if(failed&&source){
    if(target!==source)disposeView(target);
    runtime.view=source;runtime.ui=source.bindings;source.scene.inert=false;runtime.routeSource=null;
    return;
  }
  if(target===source){target.scene.inert=false;runtime.routeSource=null;return;}
  target.scene.classList.remove('motion-pending');target.scene.style.visibility='';
  if(target.globeConfig)attachGlobe(target,target.globeConfig,source);else for(const entry of runtime.globeHosts.values())entry.controller.pause();
  settleModal(target);target.scene.inert=failed;
  runtime.presentedView=target;runtime.presentedRoute={...current};runtime.routeSource=null;
  if(['letter','public-letter'].includes(current.page))installPostcard(target);
  const epoch=runtime.epoch;
  const finish=()=>{if(source&&source!==target)disposeView(source);if(!failed&&runtime.epoch===epoch&&runtime.presentedView===target){for(const fn of target.afterPresent||[])Promise.resolve().then(fn).catch(error=>feedback(errorText(error)));}};
  if(failed||source?.scene.dataset.frame==='1091:908'||source?.scene.style.visibility==='hidden'){finish();return;}
  if(target.globeConfig&&source?.globeConfig){
    if(previous?.wish&&!current.wish)runtime.activeTransition=leaveWishSheet(source,target);
    else if(current.wish&&!previous?.wish)runtime.activeTransition=enterWishSheet(target);
    finish();return;
  }
  if(current.wish&&target.scene.querySelector('.flow-wish-sheet')){finish();runtime.activeTransition=enterWishSheet(target);return;}
  runtime.activeTransition=transitionScenes(source,target,previous,current,runtime.motionDirection,finish);
}
export function revealDataShell(view,epoch){
  if(runtime.pendingEpoch===epoch&&runtime.view===view&&view.scene.classList.contains('motion-pending')){
    publishPresentation(runtime.current);
  }
}
export async function draw(id,{epoch=runtime.epoch,interim=false,condition=()=>true}={}){
  if(!assetsPromise){const pending=fetchDesign('/h5-preview/assets.json');assetsPromise=pending;pending.catch(()=>{if(assetsPromise===pending)assetsPromise=null;});}
  const [scene,assets]=await Promise.all([model(id),assetsPromise]);
  if(epoch!==runtime.epoch||!condition())return null;
  const staging=runtime.pendingEpoch===epoch;
  if(!staging){runtime.activeTransition?.cancel();runtime.activeTransition=null;disposeView(runtime.view);runtime.routeSource=null;}
  else {if(runtime.routeSource?.scene.dataset.frame==='1091:908'){runtime.activeTransition?.cancel();runtime.activeTransition=null;}if(runtime.view&&runtime.view!==runtime.routeSource)disposeView(runtime.view);}
  const view=renderScene(document.querySelector('#app'),scene,{production:true,assetManifest:assets,append:staging});
  view.blobs=new Set();view.photoAssets=new Map();view.afterPresent=[];runtime.blobs=view.blobs;
  runtime.view=view;runtime.ui=view.bindings=bindings(view,scene);
  if(staging&&!interim)view.scene.classList.add('motion-pending');
  if(!staging){runtime.presentedView=view;runtime.presentedRoute={...runtime.current};}
  if(interim||['862:2470','850:1856','1091:908','1093:1490'].includes(id))clearRouteStatus();
  if(interim){view.scene.classList.add('motion-interim');const source=runtime.routeSource,previous=runtime.presentedRoute;runtime.presentedView=view;runtime.presentedRoute={...runtime.current};runtime.routeSource=view;runtime.activeTransition=transitionScenes(source,view,previous,runtime.current,runtime.motionDirection,()=>{if(source&&source!==view)disposeView(source);});}
  if(runtime.pendingEpoch===epoch||runtime.busy){view.scene.inert=true;runtime.routeTiming&&(runtime.routeTiming.stagedDomMs??=Math.round(performance.now()-runtime.routeTiming.started));}
  view.scene.dataset.state=id;
  // All navigation controls retain their frozen layer positions.
  runtime.ui.action('返回上一级',back);
  // The same chevron glyph appears inside responder-profile rows; only native
  // header back controls navigate backward. The profile row owns its chevron.
  for(const node of scene.nodes)if(node.name==='Header / Back')view.on(node.id,back,'返回');
  runtime.ui.action(['回到世界','返回世界','继续看看世界','先去看看世界','作为陌生人回去看看'],()=>navigate({page:'world'}));
  runtime.ui.action(['看看我的地球','查看我的地球'],()=>navigate({page:'earth'}));
  runtime.ui.action(['我的信箱','查看我的信箱'],()=>navigate({page:'mail'}));
  if(scene.nodes.some(n=>n.name==='我的信箱 / Original'))runtime.ui.layer(/^Header \/ Action$/,()=>navigate({page:'mail'}),'我的信箱');
  runtime.ui.layer(/^Icon Button \/ Mailbox$/,()=>navigate({page:'mail'}),'我的信箱');
  if(runtime.summary)unreadIndicator(runtime.ui,runtime.summary);
  return runtime.ui;
}
export async function summary(){
  if(!runtime.user)return null;
  const user=runtime.user.id;
  const response=await read('/h5/summary');
  if(user===runtime.user?.id){runtime.summary=response.data;unreadIndicator(runtime.ui,response.data);}
  return response.data;
}
export function globe(ui,{region='global',rows=[],onChoose=()=>{},privateMap=false,nearby=false}={}){
  const root=ui.model.nodes.find(n=>ui.model.styles[n.style].fills?.some(p=>p.type==='IMAGE')&&n.bounds[2]===390&&n.bounds[3]===844);if(!root)return;
  const element=ui.view.elements.get(root.id);if(!element)return;const area=privateMap?'private':'public';
  const stateKey=nearby?'near:'+region:privateMap?'earth':region;
  const config={element,area,region,stateKey,rows,onChoose,nearby,imageTransform:ui.model.styles[root.style].fills?.find(p=>p.type==='IMAGE')?.imageTransform};ui.view.globeConfig=config;
  if(runtime.pendingEpoch!==runtime.epoch)attachGlobe(ui.view,config,null);
}
function attachGlobe(view,c,source){
  for(const child of [...c.element.children])if(child.classList.contains('design-image')||child.classList.contains('globe-native'))child.remove();
  let entry=runtime.globeHosts.get(c.area);const prior=source?.globeConfig;
  if(runtime.current?.wish&&prior?.region===c.region&&prior.area===c.area){c.rows=prior.rows;c.onChoose=prior.onChoose;}
  const options={region:c.region,pose:runtime.camera.get(c.stateKey)||(c.nearby&&c.region==='global'?[104.2,35.5,1.8]:undefined),imageTransform:c.imageTransform,onPose:pose=>runtime.camera.set(c.stateKey,pose),onChoose:c.onChoose,forcePose:!!(entry&&entry.stateKey!==c.stateKey&&entry.region===c.region),preservePose:true};
  if(!entry){const host=document.createElement('div');host.className='globe-native';host.innerHTML='<canvas aria-label="可拖动的点阵地球"></canvas><div class="markers"></div>';c.element.prepend(host);entry={host,controller:mountGlobe(host,c.rows,options),stateKey:c.stateKey,region:c.region};runtime.globeHosts.set(c.area,entry);}
  else{entry.host.inert=false;delete entry.host.dataset.modalOccluded;for(const e of entry.host.querySelectorAll('[inert]')){e.inert=false;delete e.dataset.modalOccluded;}c.element.prepend(entry.host);entry.controller.resume();entry.controller.update(c.rows,options);entry.stateKey=c.stateKey;entry.region=c.region;}
  // Other private/public canvases may be detached and retained without active redraws.
  for(const [area,other] of runtime.globeHosts)if(area!==c.area)other.controller.pause();
}
function photoKey(url,privateData){
  return (privateData?'private:':'public:')+url.replace(/^\/api\/v1/,'');
}
export async function displayPhoto(view,element,url,{privateData=true,epoch=runtime.epoch,alt='回柬照片'}={}){
  if(!element?.isConnected)return false;
  const key=photoKey(url,privateData);
  let asset=view.photoAssets.get(key)||runtime.routeSource?.photoAssets.get(key);
  const stop=localWait(element,'正在读取照片');
  element.classList.add('photo-loading');
  try{
    if(!asset){
      const blob=await imageBlob(url,{authenticated:privateData,signal:view.signal});
      if(epoch!==runtime.epoch||!element.isConnected)return false;
      asset=view.photoAssets.get(key)||{src:URL.createObjectURL(blob),refs:0};
    }
    if(!view.photoAssets.has(key)){asset.refs++;view.photoAssets.set(key,asset);}
    const image=document.createElement('img');image.className='design-image';image.alt=alt;image.src=asset.src;
    image.dataset.userPhoto='';
    const id=url.match(/\/photos\/([^/?#]+)/)?.[1];if(id)image.dataset.photoId=id;
    element.prepend(image);
    await image.decode();
    return epoch===runtime.epoch&&element.isConnected;
  }catch{return false;}finally{stop();element.classList.remove('photo-loading');}
}
export function photo(ui,node,url,options){
  const element=ui.view.elements.get(node.id);
  element?.replaceChildren();
  return displayPhoto(ui.view,element,url,options);
}
export function imageNodes(ui){
  return ui.model.nodes.filter(n=>ui.model.styles[n.style].fills?.some(p=>p.type==='IMAGE')&&!(n.bounds[2]===390&&n.bounds[3]===844));
}
export function caption(ui,item){
  for(const node of ui.model.nodes){
    if(node.type!=='TEXT')continue;
    if(/^20\d{2}[.\/-]\d{2}[.\/-]\d{2}$/.test(node.text))ui.view.text(node.id,date(item.taken_on));
    if(/^FROM /.test(node.text))ui.view.text(node.id,'FROM 一位路过的陌生人');
  }
}
export const messages={
 LOGIN_REQUIRED:'请先登录',AUTH_SESSION_INVALID:'会话已过期，请重新登录',
 WISH_NOT_RECEIVING:'这封愿望已停止接收回应',WISH_DELETED:'原愿望已删除',
 REPLY_LIMIT_REACHED:'回应数量已满',REPLY_TOO_FREQUENT:'你近期已回应过这封愿望',
 INVALID_ARGUMENT:'请检查填写内容',INVALID_REPLY:'请检查照片、日期和留言',
 PHOTO_PROCESSOR_NOT_READY:'照片服务暂未就绪，请稍后重试',INVALID_IMAGE:'无法读取这张照片，请更换',
 PUBLIC_PRIVACY_UNSAFE:'照片未通过公开处理，仍保持私密',FORBIDDEN:'没有访问权限',
 REQUEST_CONFLICT:'请先核对上次提交结果',UPSTREAM_TIMEOUT:'请求超时，请重试',SERVICE_STARTING_OR_INVALID_RESPONSE:'服务正在启动，请重试',FROZEN_DESIGN_MISSING:'页面资源暂不可用，请重试',PHOTO_UNAVAILABLE:'照片暂不可用，请重试',PUBLIC_REPLY_UNAVAILABLE:'这封公开回柬暂不可访问'
};
export function errorText(error){return messages[error?.code]||(['TimeoutError','AbortError'].includes(error?.name)?'请求超时，请重试':error?.status>=500?'服务暂不可用，请重试':'网络连接暂不可用，请重试');}
export async function work(task,{onSuccess,onFailure}={}){
  if(runtime.busy)return;
  const epoch=runtime.epoch;runtime.busy=true;
  const stop=localWait(document.activeElement?.closest?.('[data-control-event]'),'正在提交');
  try{const result=await task();if(epoch===runtime.epoch)await onSuccess?.(result);}
  catch(error){if(epoch===runtime.epoch){runtime.error=error;await onFailure?.(error);}}
  finally{stop();runtime.busy=false;if(runtime.epoch===epoch){if(runtime.view){settleModal(runtime.view);runtime.view.scene.inert=false;}clearRouteStatus();}}
}
export function applyStatistics(ui,counts){
  const keys={';1090:316':'countries',';1090:318':'cities',';1090:320':'replies'};
  for(const node of ui.model.nodes)for(const [suffix,key] of Object.entries(keys))if(node.id.endsWith(suffix))ui.view.text(node.id,String(counts[key]||0));
}
export async function markRead(item,{displayed=false}={}){
  if(!item.is_recipient||item.read_at||!displayed)return;
  const epoch=runtime.epoch;
  if(runtime.pendingEpoch===epoch&&runtime.view?.scene.classList.contains('motion-pending')){runtime.view.afterPresent.push(()=>{if(runtime.epoch===epoch)return markRead(item,{displayed:true});});return;}
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  if(epoch!==runtime.epoch||document.visibilityState!=='visible')return;
  await send('/h5/reply/'+item.id+'/read');
  await summary();
}
export async function feedback(message){
 const epoch=runtime.epoch,current=runtime.view?.scene.isConnected?runtime.view:runtime.presentedView;if(!current){routeStatus(message,{kind:'error'});return;}
 let reference;try{reference=await model('862:2333');}catch{routeStatus(message,{kind:'error'});return;}if(epoch!==runtime.epoch)return;
 const host=document.createElement('div');const layer=renderScene(host,reference,{production:false});
 const node=reference.nodes.find(n=>n.name==='Banner / Inline Feedback');
 const element=node?layer.elements.get(node.id):null;
 if(element){for(const n of reference.nodes)if(n.type==='TEXT'&&n.name==='message')layer.text(n.id,message);current.scene.querySelector('[data-feedback]')?.remove();element.dataset.feedback='true';element.classList.add('flow-feedback');element.setAttribute('role','status');element.style.zIndex='100';current.scene.append(element);}
 layer.destroy();
}
async function unreadIndicator(ui,state){
 if(!ui?.view.scene.isConnected||!state)return;
 const unread=(state.received_unread||0)+(state.thanks_unread||0)>0;
 const global=ui.model.nodes.find(n=>n.name==='Icon Button / Mailbox')||(!ui.model.nodes.some(n=>/Earth Display|Icon \/ Drafts/.test(n.name))?ui.model.nodes.find(n=>n.name==='Header / Action'&&ui.model.nodes.some(c=>c.parent===n.id&&c.name==='我的信箱 / Original')):null);
 if(!unread&&global){const element=ui.view.elements.get(global.id);if(element?.dataset.unreadBound){element.querySelector('[data-layer="Ellipse 1"]')?.remove();element.dataset.unreadBound='';}}
 if(unread&&global&&!ui.view.elements.get(global.id)?.dataset.unreadBound){const element=ui.view.elements.get(global.id),source=await model('922:22');if(!element?.isConnected)return;element.replaceChildren();element.dataset.unreadBound='true';const view=renderScene(element,source,{production:true});view.scene.style.minHeight='40px';view.scene.style.height='40px';}
 for(const [name,count] of [['Received',state.received_unread],['Replied',state.thanks_unread]]){
  const tab=ui.model.nodes.find(n=>n.name==='Tab / Item / '+name),element=tab?ui.view.elements.get(tab.id):null;if(element){for(const dot of element.querySelectorAll('[data-unread-dot],[data-layer="Unread / Badge"]'))dot.style.display=count?'':'none';}if(!element||!count||element.querySelector('[data-unread-dot]')||[...element.querySelectorAll('[data-layer]')].some(e=>e.dataset.layer==='Unread / Badge'))continue;
  const source=await model('922:22'),dot=source.nodes.find(n=>n.name==='Ellipse 1');if(!element.isConnected||!dot)continue;
  const fragment={node:dot.id,name:'Unread / Badge',width:6,height:6,styles:source.styles,nodes:[{...dot,parent:null,bounds:[0,0,6,6]}]};
  const holder=document.createElement('div');holder.dataset.unreadDot='true';Object.assign(holder.style,{position:'absolute',left:'80px',top:'9px',width:'7px',height:'7px'});element.append(holder);const view=renderScene(holder,fragment,{production:true});view.scene.style.minHeight='6px';view.scene.style.height='6px';
 }
}
