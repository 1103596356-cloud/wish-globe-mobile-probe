import {tracks} from './motion-data.mjs';
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
export const curve={push:tracks['1124:862']['--translateX-transform'][1].easing,pop:tracks['1127:898']['--translateX-transform'][1].easing,match:tracks['1127:1573'].width[1].easing,alpha:tracks['1127:1377'].opacity[1].easing,focus:tracks['1111:960']['--scale-transform'][4].easing,coast:tracks['1111:960']['--rotate-transform'][2].easing,sheet:tracks['1119:635']['--translateY-transform'][1].easing,content:tracks['1119:645']['--translateY-transform'][1].easing,press:tracks['1124:882']['--scale-transform'][1].easing,release:tracks['1124:882']['--scale-transform'][2].easing,paper:tracks['1111:433']['--rotateY-transform'][5].easing};
export const motionEvents=[];window.MOWINK_MOTION_EVENTS=motionEvents;
let sequence=0,operation=0;
export function nextMotionOperation(){return ++operation;}
export function motionEvent(kind,details={}){
  motionEvents.push({kind,seq:++sequence,time:performance.now(),...details});
  if(motionEvents.length>700)motionEvents.shift();
}
const event=motionEvent;
export function focusMotion(from,to){
  const node=['1111:960','1111:960','1111:983','1111:1007','1111:1029'][Math.max(from,to)]||'1111:1029';
  const scale=tracks[node]['--scale-transform'];
  const end=scale.at(-2),start=scale.at(-3);
  return {node,duration:end.ms-start.ms,easing:start.easing};
}
export function sampleCurve(easing,t){
 t=Math.max(0,Math.min(1,t));if(easing.startsWith('linear(')){const values=easing.slice(7,-1).split(',').map(Number),i=t*(values.length-1),a=Math.floor(i);return values[a]+((values[Math.min(a+1,values.length-1)]-values[a])*(i-a));}
 const values=easing.match(/cubic-bezier\(([^)]+)\)/)?.[1].split(',').map(Number);if(!values)return t;
 const [x1,y1,x2,y2]=values;const cubic=(a,b,u)=>3*(1-u)**2*u*a+3*(1-u)*u*u*b+u**3;let l=0,r=1;for(let i=0;i<18;i++){const m=(l+r)/2;if(cubic(x1,x2,m)<t)l=m;else r=m;}return cubic(y1,y2,(l+r)/2);
}
export function play(el,frames,{duration,easing='linear',delay=0,fill='both'}={}){
 if(!el||!el.isConnected)return null;if(reduced())duration=1,delay=0;
 // Figma exports springs as linear() samples. On older Safari use the same
 // sampled easing as per-frame offsets rather than replacing it with a bezier.
 try{return el.animate(frames,{duration,delay,easing,fill});}catch(error){
  if(!easing.startsWith('linear('))throw error;
  const a=frames[0],b=frames.at(-1),values=easing.slice(7,-1).split(',').map(Number);const key=Object.keys(a)[0];
  const nums=v=>String(v).match(/-?\d*\.?\d+/g)?.map(Number)||[];const first=nums(a[key]),last=nums(b[key]);
  const sampled=values.map((t,i)=>{let k=0;return {[key]:String(a[key]).replace(/-?\d*\.?\d+/g,()=>String(first[k]+(last[k]-first[k++])*t)),offset:i/(values.length-1)};});return el.animate(sampled,{duration,delay,fill});
 }
}
function group(label,animations,cleanup,operationId=nextMotionOperation()){
 const list=animations.filter(Boolean);let done=false,raf=0,last=performance.now(),times=[];const started=last;
 event('start',{label,operationId});
 const tick=now=>{times.push(now-last);last=now;if(!done)raf=requestAnimationFrame(tick);};raf=requestAnimationFrame(tick);
 const finish=cancelled=>{if(done)return;done=true;cancelAnimationFrame(raf);for(const a of list)a.cancel();cleanup?.();event(cancelled?'cancel':'finish',{label,operationId,frames:times.length,frameMs:times,elapsed:performance.now()-started});};
 const settled=Promise.allSettled(list.map(a=>a.finished));
 settled.then(results=>finish(results.some(result=>result.status==='rejected')));
 return {operationId,cancel:()=>finish(true),finished:settled};
}
const pressInstalled=new WeakSet();
export function bindMotionPress(el){
 if(!el||pressInstalled.has(el)||!/(Button \/ Primary|Icon Button \/ Mailbox|Header \/ Back|Open \/ Latest Reply|Card \/ Wish Summary)/.test(el.dataset.layer||''))return;
 pressInstalled.add(el);let animation=null,pressed=false;const card=el.dataset.layer==='Card / Wish Summary',minimum=card?.98:.965;
 const down=()=>{if(el.closest('[inert]')||el.getAttribute('aria-disabled')==='true')return;pressed=true;animation?.cancel();animation=play(el,[{scale:1},{scale:minimum}],{duration:card?100:100,easing:curve.press});};
 const up=()=>{if(!pressed)return;pressed=false;const value=Number(getComputedStyle(el).scale)||minimum;animation?.cancel();animation=play(el,[{scale:value},{scale:1}],{duration:card?80:110,easing:card?curve.press:curve.release});const a=animation;a?.finished.then(()=>{if(animation===a)a.cancel();},()=>{});};
 el.addEventListener('pointerdown',down);for(const name of ['pointerup','pointercancel','pointerleave'])el.addEventListener(name,up);el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' ')down();});el.addEventListener('keyup',up);el.addEventListener('click',up);
}
function imagePair(source,target){
 const before=[...source.querySelectorAll('img[data-photo-id]')].filter(e=>e.complete&&e.naturalWidth),after=[...target.querySelectorAll('img[data-photo-id]')].filter(e=>e.dataset.photoId);
 for(const a of before){const b=after.find(x=>x.dataset.photoId===a.dataset.photoId);if(!b)continue;const x=a.getBoundingClientRect(),y=b.getBoundingClientRect();if(x.width>20&&x.height>20&&y.width>20&&y.height>20&&x.bottom>0&&x.top<innerHeight&&x.right>0&&x.left<innerWidth&&y.bottom>0&&y.top<innerHeight)return {a,b,x,y};}return null;
}
function sharedPhoto(pair,animations,cleanup,{received=false,back=false,operationId}={}){
 if(!pair)return;const {a,b,x,y}=pair,clone=document.createElement('img');clone.src=a.currentSrc||a.src;clone.alt='';clone.dataset.motionSharedPhoto=a.dataset.photoId;clone.className='motion-shared-photo';
 const radius=back?0:20,finalRadius=back?20:0;const rect=r=>({left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});Object.assign(clone.style,rect(x),{borderRadius:radius+'px'});document.body.append(clone);a.style.visibility='hidden';b.style.visibility='hidden';
 animations.push(play(clone,[{...rect(x),borderRadius:radius+'px'},{...rect(y),borderRadius:finalRadius+'px'}],{duration:received?650:570,delay:received?40:60,easing:received?curve.sheet:curve.match}));
 animations.push(play(clone,[{opacity:1,offset:0},{opacity:1,offset:.87},{opacity:0,offset:1}],{duration:received?780:810,easing:curve.alpha}));
 cleanup.push(()=>{a.style.visibility='';b.style.visibility='';clone.remove();});event('shared-photo',{operationId,direction:back?'pop':'push',samePhoto:true});
}
function sharedPostcard(pair,animations,cleanup,operationId){
 if(!pair)return;const from=pair.a.closest('[data-layer="Preview / Latest Reply"]'),to=pair.b.closest('[data-layer="Card / Postcard Surface"]');if(!from||!to){sharedPhoto(pair,animations,cleanup,{received:true,operationId});return;}
 const x=from.getBoundingClientRect(),y=to.getBoundingClientRect(),clone=from.cloneNode(true);clone.classList.add('motion-shared-postcard');clone.dataset.motionSharedPhoto=pair.a.dataset.photoId;clone.inert=true;clone.setAttribute('aria-hidden','true');Object.assign(clone.style,{position:'fixed',left:x.left+'px',top:x.top+'px',width:x.width+'px',height:x.height+'px',transformOrigin:'0 0',zIndex:'160',pointerEvents:'none'});document.body.append(clone);from.style.visibility='hidden';to.style.visibility='hidden';const dx=y.left-x.left,dy=y.top-x.top,sx=y.width/x.width,sy=y.height/x.height;
 animations.push(play(clone,[{transform:'translate(0px,0px) scale(1)'},{transform:'translate(0px,1px) scale(.992)',offset:120/770,easing:curve.sheet},{transform:`translate(${dx}px,${dy}px) scale(${sx},${sy})`}],{duration:770,easing:'linear'}));
 const timer=setTimeout(()=>{to.style.visibility='';clone.style.visibility='hidden';},reduced()?0:770);cleanup.push(()=>{clearTimeout(timer);from.style.visibility='';to.style.visibility='';clone.remove();});event('shared-photo',{operationId,samePhoto:true,direction:'received',surface:'postcard'});
}
function mapped(el,animations,{translate,opacity,duration,delay=0,easing}){if(!el)return;if(translate)animations.push(play(el,[{translate:translate[0]},{translate:translate[1]}],{duration,delay,easing}));if(opacity)animations.push(play(el,[{opacity:opacity[0]},{opacity:opacity[1]}],{duration,delay,easing}));}
const pageTracks={
 'world-compose':['1124:861','1124:862','1124:909'],
 'world-reply':['1124:1023','1124:1024','1124:1129'],
 'world-mail':['1127:689','1127:690','1127:714'],
 'mail-world':['1127:873','1127:874','1127:898'],
 'letter-earth':['1127:1043','1127:1044','1127:1089'],
 'earth-letter':['1127:1206','1127:1207','1127:1252']
};
// Product transitions use the active intervals of the looping Figma timelines.
// Scene layout stays native, and the actual outgoing view survives until completion.
export function transitionScenes(source,target,previous,current,direction,finish){
 const a=source?.scene,b=target?.scene;if(!a||a===b||!a.isConnected||!b?.isConnected){finish();return null;}
 const push=(previous?.page==='world'&&['compose','mail'].includes(current.page))||(previous?.page==='near'&&current.page==='mail')||(previous?.page==='world'&&previous.wish&&current.page==='reply')||(previous?.page==='letter'&&current.page==='earth');
 const pop=(previous?.page==='mail'&&current.page==='world')||(previous?.page==='earth'&&current.page==='letter')||(direction==='pop'&&previous?.page==='compose'&&current.page==='world')||(direction==='pop'&&previous?.page==='reply'&&current.page==='world'&&current.wish);
 const match=(previous?.page==='mail'&&current.page==='letter')||(previous?.page==='letter'&&current.page==='mail');
 const reminder=a.querySelector('[data-layer="Dialog / New Reply Reminder"]'),received=!!reminder&&current.page==='letter';
 if(!push&&!pop&&!match&&!received){finish();return null;}
 const operationId=nextMotionOperation();const oldRect=a.getBoundingClientRect(),appRect=a.parentElement.getBoundingClientRect();a.parentElement.classList.add('motion-viewport');a.classList.add('motion-outgoing');Object.assign(a.style,{left:oldRect.left-appRect.left+'px',width:oldRect.width+'px',top:oldRect.top-appRect.top+'px'});a.inert=true;b.style.position='relative';b.style.zIndex='2';a.style.zIndex='1';
 const animations=[],cleanup=[];let label='';const width=b.clientWidth;
 if(received){label='1111:762 received';const backdrop=a.querySelector('[data-layer="Backdrop / Dismiss"]');mapped(reminder,animations,{translate:['0 0','0 12px'],opacity:[1,0],duration:450,easing:curve.press});animations.push(play(reminder,[{scale:1},{scale:.965}],{duration:470,easing:'cubic-bezier(0.22, 0.62, 0.24, 1)'}));mapped(backdrop,animations,{opacity:[1,0],duration:480,delay:50,easing:curve.press});mapped(b,animations,{opacity:[0,1],duration:230,delay:70,easing:curve.press});
  mapped(a,animations,{opacity:[1,0],duration:480,delay:70,easing:curve.press});const album=b.querySelector('[data-layer="Section - 回柬相册"]'),containers=album?[...album.children].filter(e=>e.dataset.layer==='Container'):[];const primary=b.querySelector('[data-layer="Button / Primary"]');const layers=[b.querySelector('[data-layer="Header / Screen Navigation"]'),containers[0],containers[1],containers[2],primary?.parentElement];const ids=['1111:792','1111:793','1111:805','1111:823','1111:830'];layers.forEach((el,i)=>{const t=tracks[ids[i]],m=t['--translateY-transform'],o=t.opacity;mapped(el,animations,{translate:[`0 ${m[0].value}`,'0 0'],duration:m[2].ms-m[1].ms,delay:m[1].ms-650,easing:m[1].easing});mapped(el,animations,{opacity:[0,1],duration:o[2].ms-o[1].ms,delay:o[1].ms-650,easing:o[1].easing});});sharedPostcard(imagePair(a,b),animations,cleanup,operationId);
 }else if(match){label=previous.page==='mail'?'1127:1376 MATCH push':'1127:1606 MATCH pop';const reverse=previous.page==='letter',sign=reverse?-1:1;const pair=imagePair(a,b);mapped(a,animations,{translate:['0 0',`${-28*sign}px 0`],duration:580,easing:curve.match});mapped(a,animations,{opacity:[1,0],duration:540,delay:90,easing:curve.alpha});mapped(b,animations,{translate:[`${18*sign}px 0`,'0 0'],duration:580,delay:30,easing:curve.match});mapped(b,animations,{opacity:[0,1],duration:500,delay:30,easing:curve.alpha});if(pair){const sourceCard=pair.a.closest(reverse?'[data-layer="Card / Postcard Surface"]':'.record-card'),targetCard=pair.b.closest(reverse?'.record-card':'[data-layer="Card / Postcard Surface"]');mapped(sourceCard,animations,{opacity:[1,0],duration:150,delay:40,easing:curve.alpha});mapped(targetCard,animations,{opacity:[0,1],duration:250,delay:540,easing:curve.alpha});sharedPhoto(pair,animations,cleanup,{back:reverse,operationId});const badge=b.querySelector(reverse?'[data-layer="Badge / Count"]':'[data-layer="Badge / Photo Index"]');mapped(badge,animations,{opacity:[0,1],duration:210,delay:660,easing:curve.press});}else event('shared-photo-unavailable',{operationId,reason:'no identical decoded business photo',direction:reverse?'pop':'push'});
 }else{
  const reverse=Boolean(pop||direction==='pop');
  const key=reverse?(previous.page==='earth'?'earth-letter':'mail-world')
    :current.page==='compose'?'world-compose':current.page==='reply'?'world-reply':current.page==='earth'?'letter-earth':'world-mail';
  const [frame,sourceNode,targetNode]=pageTracks[key];
  const source=tracks[sourceNode]['--translateX-transform'],target=tracks[targetNode]['--translateX-transform'];
  const sourceOffset=parseFloat(source[2].value),targetOffset=parseFloat(target[1].value),unit=width/390;
  const duration=source[2].ms-source[1].ms,easing=source[1].easing;
  label=frame+' '+(reverse?'POP':'PUSH');
  const dim=document.createElement('div');dim.className='motion-dim';(reverse?b:a).append(dim);cleanup.push(()=>dim.remove());
  if(reverse){
    a.style.zIndex='2';b.style.zIndex='1';
    mapped(a,animations,{translate:['0 0',parseFloat(target[2].value)*unit+'px 0'],duration,easing:target[1].easing});
    mapped(b,animations,{translate:[-sourceOffset*unit+'px 0','0 0'],duration,easing});
    mapped(dim,animations,{opacity:[.24,0],duration,easing});
  }else{
    mapped(a,animations,{translate:['0 0',sourceOffset*unit+'px 0'],duration,easing});
    mapped(b,animations,{translate:[targetOffset*unit+'px 0','0 0'],duration:target[2].ms-target[1].ms,easing:target[1].easing});
    mapped(dim,animations,{opacity:[0,.24],duration,easing});
  }
 }
 return group(label,animations,()=>{for(const fn of cleanup)fn();b.style.zIndex='';b.style.position='';a.classList.remove('motion-outgoing');a.parentElement?.classList.remove('motion-viewport');finish();},operationId);
}
function wishParts(sheet){return [sheet.querySelector('.flow-wish-header'),sheet.querySelector('.flow-wish-symbol'),sheet.querySelector('.flow-wish-location'),sheet.querySelector('.flow-wish-heading'),sheet.querySelector('.flow-wish-metadata'),sheet.querySelector('.flow-wish-divider')].filter(Boolean);}
export function enterWishSheet(view){const sheet=view.scene.querySelector('.flow-wish-sheet');if(!sheet)return null;const globe=view.scene.querySelector('.globe-native');const animations=[play(globe,[{scale:1.025},{scale:1}],{duration:430,easing:curve.content}),play(sheet,[{translate:`0 ${sheet.getBoundingClientRect().height}px`},{translate:'0 0'}],{duration:560,delay:130,easing:curve.sheet})];const ids=['1119:636','1119:640','1119:643','1119:645','1119:647','1119:649'];wishParts(sheet).forEach((el,i)=>{const t=tracks[ids[i]],move=t['--translateY-transform'],op=t.opacity;const delay=move[1].ms-4430; mapped(el,animations,{translate:[`0 ${move[0].value}`,'0 0'],duration:move[2].ms-move[1].ms,delay,easing:move[1].easing});mapped(el,animations,{opacity:[0,1],duration:op[2].ms-op[1].ms,delay:op[1].ms-4430,easing:op[1].easing});});return group('1119:635 wish sheet open',animations);}
const sheetStates=new WeakMap();
export function installWishDrag(view,modal,dismiss){const handle=modal.querySelector('[data-layer="Sheet / Handle"]'),header=modal.querySelector('.flow-wish-header');if(!handle||!modal.classList.contains('flow-wish-sheet'))return false;let pointer=null,offset=0,animation=null;const state={close};sheetStates.set(modal,state);const surfaces=[handle,header].filter(Boolean);function apply(y){offset=Math.max(0,y);modal.style.translate=`0 ${offset}px`;}
 function close(){
  if(state.closing)return;
  state.closing=true;animation?.cancel();
  const current=getComputedStyle(modal).translate;
  if(current!=='none')offset=parseFloat(current.split(' ').at(-1))||offset;
  modal.style.translate=`0 ${offset}px`;
  dismiss();
 }
 function release(cancel=false){if(!pointer)return;pointer=null;if(!cancel&&offset>=28){close();return;}animation?.cancel();animation=play(modal,[{translate:`0 ${offset}px`},{translate:'0 0'}],{duration:560,easing:curve.sheet});offset=0;modal.style.translate='';const a=animation;a?.finished.then(()=>a.cancel(),()=>{});}
 for(const surface of surfaces){surface.style.touchAction='none';surface.style.pointerEvents='auto';surface.addEventListener('pointerdown',e=>{if(e.target.closest('[role=button],button')&&e.target!==handle)return;animation?.cancel();for(const a of modal.getAnimations())a.cancel();pointer={id:e.pointerId,y:e.clientY};surface.setPointerCapture(e.pointerId);e.stopPropagation();});surface.addEventListener('pointermove',e=>{if(pointer?.id===e.pointerId)apply(e.clientY-pointer.y);});surface.addEventListener('pointerup',e=>{if(pointer?.id===e.pointerId)release();});surface.addEventListener('pointercancel',()=>release(true));}const scroll=modal.querySelector('.flow-wish-scroll');if(scroll){let touch=null;scroll.addEventListener('touchstart',e=>{if(e.touches.length===1&&scroll.scrollTop<=0&&!e.target.closest('[role=button],button'))touch={y:e.touches[0].clientY};},{passive:true});scroll.addEventListener('touchmove',e=>{if(!touch)return;const dy=e.touches[0].clientY-touch.y;if(dy>4&&scroll.scrollTop<=0){if(e.cancelable)e.preventDefault();if(!pointer){pointer={id:'touch',y:touch.y};animation?.cancel();}apply(dy);}else if(dy<0)touch=null;},{passive:false});scroll.addEventListener('touchend',()=>{if(pointer?.id==='touch')release();touch=null;},{passive:true});scroll.addEventListener('touchcancel',()=>{if(pointer?.id==='touch')release(true);touch=null;},{passive:true});}handle.dataset.controlEvent='pointer drag / threshold / spring return';return true;}
export function dismissWish(view,fn){const sheet=view?.scene?.querySelector('.flow-wish-sheet'),state=sheetStates.get(sheet);if(state)state.close();else fn();}
const paperTrack=tracks['1111:433']['--rotateY-transform'];
const paperReturn={duration:paperTrack[6].ms-paperTrack[5].ms,easing:paperTrack[5].easing};
export function installPostcard(view){const article=view.scene.querySelector('[data-layer="Article:transform"]');if(!article||article.dataset.paperMotion)return;article.dataset.paperMotion='1111:419';article.parentElement.style.perspective='950px';article.style.transformOrigin='50% 50%';article.style.touchAction='pan-y';article.style.pointerEvents='auto';article.style.transformStyle='preserve-3d';
 const shadow=document.createElement('div'),left=document.createElement('div'),right=document.createElement('div');shadow.className='motion-paper-shadow';left.className='motion-paper-left';right.className='motion-paper-right';article.prepend(shadow);article.append(left,right);let p=null,pose={x:0,y:0,rx:0,ry:0,s:1},release=[];const rest={x:0,y:0,rx:0,ry:0,s:1};const transform=v=>`translate3d(${v.x}px,${v.y}px,0) rotateX(${v.rx}rad) rotateY(${v.ry}rad) scale(${v.s})`;function set(v){pose=v;article.style.transform=transform(v);shadow.style.opacity=String(Math.min(.6,Math.abs(v.ry)/.253*.6));shadow.style.translate=`${-v.x*4/3}px ${Math.abs(v.y)}px`;left.style.opacity=String(Math.max(0,v.ry/.253*.46));right.style.opacity=String(Math.max(0,-v.ry/.183*.36));}
 function settle(){if(!p)return;p=null;const from={...pose};release.forEach(a=>a?.cancel());release=[play(article,[{transform:transform(from)},{transform:transform(rest)}],{duration:paperReturn.duration,easing:paperReturn.easing}),...([shadow,left,right].map(e=>play(e,[{opacity:Number(getComputedStyle(e).opacity)},{opacity:0}],{duration:paperReturn.duration,easing:paperReturn.easing})))];set(rest);const active=release;Promise.allSettled(active.map(a=>a?.finished)).then(()=>{if(release===active)active.forEach(a=>a?.cancel());});}
 article.addEventListener('pointerdown',e=>{if(e.target.closest('button,[role=button]')||reduced())return;release.forEach(a=>a?.cancel());const r=article.getBoundingClientRect();p={id:e.pointerId,x:e.clientX,y:e.clientY,w:r.width,h:r.height};set({x:0,y:1,rx:-.026,ry:.044,s:.985});article.setPointerCapture(e.pointerId);event('paper-press',{node:'1111:433'});});article.addEventListener('pointermove',e=>{if(p?.id!==e.pointerId)return;const x=Math.max(-1,Math.min(1,(e.clientX-p.x)/(p.w*.35))),y=Math.max(-1,Math.min(1,(e.clientY-p.y)/(p.h*.35)));set({x:3*x,y:-4*Math.max(Math.abs(x),Math.abs(y)),rx:y<0?-.148*-y:.084*y,ry:x>0?.253*x:.183*x,s:1+.028*Math.max(Math.abs(x),Math.abs(y))});});for(const name of ['pointerup','pointercancel','lostpointercapture'])article.addEventListener(name,settle);
}

export function leaveWishSheet(source,target){
 const sheet=source?.scene.querySelector('.flow-wish-sheet');
 if(!sheet||!target?.scene.isConnected)return null;
 const rect=sheet.getBoundingClientRect(),translate=getComputedStyle(sheet).translate;
 const offset=translate==='none'?0:parseFloat(translate.split(' ').at(-1))||0;
 const mount=document.createElement('div');
 mount.className='motion-sheet-exit';
 mount.inert=true;mount.setAttribute('aria-hidden','true');
 Object.assign(mount.style,{left:rect.left+'px',top:rect.top-offset+'px',width:rect.width+'px',height:rect.height+'px'});
 mount.append(sheet);target.scene.append(mount);
 sheet.style.translate='';
 const duration=Math.max(160,560*(1-offset/rect.height));
 const move=play(sheet,[{translate:`0 ${offset}px`},{translate:`0 ${rect.height}px`}],{duration,easing:curve.sheet});
 return group('1119:635 wish sheet close',[move],()=>mount.remove());
}
