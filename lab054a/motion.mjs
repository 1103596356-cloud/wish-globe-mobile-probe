import {tracks} from './tracks.mjs';
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const value=(node,prop,time)=>tracks[node]?.[prop]?.find(frame=>frame[0]===time)?.[1];
function animate(element,frames,opts){
  try{return element.animate(frames,{fill:'both',...opts});}
  catch(error){
    // Older Safari does not support the sampled CSS linear() spring easing.
    if(!opts.easing.startsWith('linear('))throw error;
    const factors=opts.easing.slice(7,-1).split(',').map(Number);
    const from=frames[0],to=frames.at(-1);
    const interpolated=factors.map((factor,index)=>{
      const result={offset:index/(factors.length-1)};
      for(const key of Object.keys(from)){
        const a=String(from[key]),b=String(to[key]);
        const end=b.match(/-?\d*\.?\d+/g)?.map(Number)||[];
        let n=0;
        result[key]=a.replace(/-?\d*\.?\d+/g,number=>{const next=end[n++];return String(Number(number)+(next-Number(number))*factor);});
      }
      return result;
    });
    return element.animate(interpolated,{fill:'both',...opts,easing:'linear'});
  }
}
function segments(el,node,source,property,start,group,map=x=>x){
  const points=tracks[node]?.[source];
  if(!el||!points)return;
  const selected=points.filter((frame,i)=>i<points.length-1&&frame[1]!==points[i+1][1]);
  if(!selected.length)return;
  const left=points.indexOf(selected[0]),right=points.indexOf(selected.at(-1))+1;
  const from=points[left][0],to=points[right][0];
  const frames=points.slice(left,right+1).map(([at,v,easing])=>({[property]:map(v),offset:(at-from)/(to-from),easing}));
  try{group.push(animate(el,frames,{duration:to-from,delay:Math.max(0,from-start),easing:'linear'}));}
  catch{
    // Exceptional engines can still play an individually sampled spring segment.
    if(right-left!==1)throw Error('Unsupported multi-segment Figma easing');
    group.push(animate(el,[{[property]:map(points[left][1])},{[property]:map(points[right][1])}],{duration:to-from,delay:Math.max(0,from-start),easing:points[left][2]}));
  }
}
const x=v=>v+' 0px',y=v=>'0px '+v;
let operation=0;
export const motionLog=[];
export function transition(host,source,target,type){
  const id=++operation;
  if(!source||!type||reduced()){
    source?.remove();
    motionLog.push({id,type,status:reduced()?'REDUCED':'IMMEDIATE',frames:[]});
    return null;
  }
  const reverse=type==='reverse',received=type==='received';
  source.classList.add('outgoing');source.inert=true;source.setAttribute('aria-hidden','true');
  host.classList.add('motion-viewport');
  const ref=received?'1111:762':reverse?'1127:1606':'1127:1376';
  const series=received?['1111:763','1111:788']:reverse?['1127:1607','1127:1651']:['1127:1377','1127:1396'];
  const visible=[...source.querySelectorAll('.photo-slot[data-loaded]')].filter(el=>el.dataset.photoRole!=='thumb');
  const targetPhotos=[...target.querySelectorAll('.photo-slot[data-loaded]')].filter(el=>el.dataset.photoRole!=='thumb');
  const sourceSlot=visible.find(el=>targetPhotos.some(t=>t.dataset.photoId===el.dataset.photoId));
  const sourceImage=sourceSlot?.querySelector('img');
  const targetSlot=sourceSlot&&targetPhotos.find(t=>t.dataset.photoId===sourceSlot.dataset.photoId);
  const root=host.getBoundingClientRect(),a=sourceSlot?.getBoundingClientRect(),b=targetSlot?.getBoundingClientRect();
  const sourceClip=source.querySelector('.scroll-content')?.getBoundingClientRect()||root;
  const targetClip=target.querySelector('.scroll-content')?.getBoundingClientRect()||root;
  const inView=(r,clip)=>r?.width>0&&r.height>0&&r.bottom>clip.top&&r.top<clip.bottom&&r.right>clip.left&&r.left<clip.right;
  const animations=[],restorations=[];
  const entry={id,type,ref,samePhoto:false,originPhoto:sourceSlot?.dataset.photoId??null,targetPhoto:targetSlot?.dataset.photoId??null,status:'STARTED',frames:[],started:performance.now()};
  motionLog.push(entry);
  const start=received?570:490;
  segments(source,series[0],'opacity','opacity',start,animations);
  segments(target,series[1],'opacity','opacity',start,animations);
  segments(source,series[0],'--translateX-transform','translate',start,animations,x);
  segments(target,series[1],'--translateX-transform','translate',start,animations,x);
  if(received){
    segments(source.querySelector('.reminder-dialog'),'1111:871','--translateY-transform','translate',start,animations,y);
    segments(source.querySelector('.reminder-dismiss'),'1111:786','opacity','opacity',start,animations);
    for(const [selector,node] of [['.screen-header','1111:792'],['.intro','1111:793'],['.letter-meta','1111:805'],['.sender','1111:823'],['.sticky-actions','1111:830']]){
      const layer=target.querySelector(selector);
      segments(layer,node,'opacity','opacity',start,animations);
      segments(layer,node,'--translateY-transform','translate',start,animations,y);
    }
  }
  if(sourceImage&&inView(a,sourceClip)&&inView(b,targetClip)){
    entry.samePhoto=sourceImage.currentSrc===targetSlot.querySelector('img').currentSrc || sourceImage.src===targetSlot.querySelector('img').src;
    if(entry.samePhoto){
      const from=received?sourceSlot.closest('.paper-surface'):sourceSlot;
      const to=received?targetSlot.closest('.paper-surface'):targetSlot;
      const first=from.getBoundingClientRect(),last=to.getBoundingClientRect();
      const clone=document.createElement('div');clone.className='motion-clone';clone.setAttribute('aria-hidden','true');clone.dataset.motionOperation=String(id);
      const content=received?from.cloneNode(true):sourceImage.cloneNode(true);clone.append(content);
      if(!received)content.style.opacity='1';
      Object.assign(clone.style,{left:last.left-root.left+'px',top:last.top-root.top+'px',width:last.width+'px',height:last.height+'px'});
      host.append(clone);
      const displacement=`translate(${first.left-last.left}px,${first.top-last.top}px) scale(${first.width/last.width},${first.height/last.height})`;
      const node=received?'1111:894':reverse?'1127:1815':'1127:1573';
      const props=received?tracks[node]['--scale-transform']:tracks[node].width;
      const interval=received?[690,1340]:[550,1120];
      const fromRadius=received?'1px':reverse?'0px':'20px';
      const toRadius=received?'1px':reverse?'20px':'0px';
      animations.push(animate(clone,[{transform:displacement},{transform:'translate(0px,0px) scale(1,1)'}],{duration:interval[1]-interval[0],delay:interval[0]-start,easing:props.find(p=>p[0]===interval[0])[2]}));
      animations.push(animate(clone,[{borderRadius:fromRadius},{borderRadius:toRadius}],{duration:interval[1]-interval[0],delay:interval[0]-start,easing:'linear'}));
      if(!received)segments(clone,node,'opacity','opacity',start,animations);
      from.style.visibility='hidden';to.style.visibility='hidden';
      restorations.push(()=>{from.style.visibility='';to.style.visibility='';clone.remove();});
      entry.bounds={from:[first.x,first.y,first.width,first.height],to:[last.x,last.y,last.width,last.height]};
    }
  }
  let finished=false,frame,last=performance.now();
  function tick(now){if(finished)return;entry.frames.push(now-last);last=now;frame=requestAnimationFrame(tick);}
  function finish(status){
    if(finished)return;finished=true;cancelAnimationFrame(frame);
    for(const a of animations)a.cancel();
    for(const restore of restorations)restore();
    source.remove();host.classList.remove('motion-viewport');entry.status=status;entry.duration=performance.now()-entry.started;
  }
  frame=requestAnimationFrame(tick);
  Promise.allSettled(animations.map(a=>a.finished)).then(()=>finish('FINISHED'));
  return {id,cancel:()=>finish('CANCELLED')};
}

const poseKeys=['--rotateX-transform','--rotateY-transform'];
const rotation=(key,time)=>parseFloat(value('1111:433',key,time))||0;
export function paperGesture(actor){
  const surface=actor.querySelector('.paper-surface'),left=surface.querySelector('.left'),right=surface.querySelector('.right'),shadow=actor.querySelector('.paper-shadow');
  const pointer=new AbortController(),signal=pointer.signal;
  const rest=[0,0,0,0,1];
  let gesture,reset=[],pose=rest;
  function transform([x,y,rx,ry,s]){return `translate3d(${x}px,${y}px,0) rotateX(${rx}rad) rotateY(${ry}rad) scale(${s})`;}
  function paint(next){
    pose=next;actor.style.transform=transform(next);
    left.style.opacity=String(Math.max(0,next[3]/.253)*.46);
    right.style.opacity=String(Math.max(0,-next[3]/.183)*.36);
    shadow.style.opacity=String(Math.min(1,Math.abs(next[3])/.253)*.6);
    shadow.style.translate=`${-next[0]*4/3}px ${Math.abs(next[1])}px`;
  }
  function release(){
    if(!gesture)return;gesture=null;
    const frames=tracks['1111:433']['--rotateY-transform'],spring=frames.find(p=>p[0]===1390)[2];
    const effects=[left,right,shadow].map(el=>[el,el.style.opacity||'0']);
    const from=pose;paint(rest);
    if(!reduced()&&from!==rest){
      reset=[animate(actor,[{transform:transform(from)},{transform:transform(rest)}],{duration:590,easing:spring})];
      for(const [el,opacity] of effects)reset.push(animate(el,[{opacity},{opacity:0}],{duration:590,easing:spring}));
      const current=reset;Promise.allSettled(reset.map(a=>a.finished)).then(()=>current.forEach(a=>a.cancel()));
    }
  }
  actor.addEventListener('pointerdown',event=>{
    if(event.target.closest('button')||event.button!==0||reduced())return;
    reset.forEach(a=>a.cancel());gesture={id:event.pointerId,x:event.clientX,y:event.clientY,width:actor.offsetWidth,height:actor.offsetHeight,axis:null};
    actor.setPointerCapture(event.pointerId);
    paint([0,1,...poseKeys.map(key=>rotation(key,240)),.985]);
  },{signal});
  actor.addEventListener('pointermove',event=>{
    if(gesture?.id!==event.pointerId)return;
    const dx=event.clientX-gesture.x,dy=event.clientY-gesture.y;
    if(!gesture.axis&&Math.hypot(dx,dy)>=7)gesture.axis=Math.abs(dx)>Math.abs(dy)*1.15?'paper':'scroll';
    if(gesture.axis==='scroll'){release();return;}
    if(gesture.axis!=='paper')return;
    const clamp=n=>Math.min(1,Math.max(-1,n)),x=clamp(dx/(gesture.width*.35)),y=clamp(dy/(gesture.height*.36));
    paint([3*x,-4*Math.max(Math.abs(x),Math.abs(y)),y<0?-.148*-y:.084*y,x>0?.253*x:.183*x,1+.028*Math.max(Math.abs(x),Math.abs(y))]);
  },{signal});
  for(const type of ['pointerup','pointercancel','lostpointercapture'])actor.addEventListener(type,release,{signal});
  window.addEventListener('blur',release,{signal});
  return ()=>{pointer.abort();reset.forEach(a=>a.cancel());gesture=null;paint(rest);};
}
