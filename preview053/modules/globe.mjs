import {curve,sampleCurve,motionEvent,nextMotionOperation,focusMotion} from './motion.mjs';
// Public administrative centers from the existing globe prototype. Wish data comes from the API.
export const centers={
 cn:[104.2,35.5],jp:[137,36],it:[12.5,42.9],fr:[2.2,46.6],gb:[-2,54.5],us:[-98,39],
 shandong:[118,36.5],shanghai:[121.5,31.2],zhejiang:[120.2,29.3],kyoto:[135.77,35.01],
 tokyo:[139.7,35.7],trentino:[11.95,46.5],lazio:[12.8,41.9],'ile-de-france':[2.35,48.85],
 england:[-1.2,52.7],'new-york':[-74,40.7],qingdao:[120.4,36.1],rizhao:[119.5,35.43],
 hangzhou:[120.16,30.25],bolzano:[11.35,46.5],rome:[12.5,41.9],paris:[2.35,48.85],london:[-.12,51.5],
 shinan:[120.4,36.06],shibei:[120.35,36.11],licang:[120.44,36.18],donggang:[119.53,35.44],
 lanshan:[119.35,35.14],pudong:[121.6,31.22],xuhui:[121.43,31.18],xihu:[120.13,30.24],
 shangcheng:[120.2,30.23],higashiyama:[135.79,34.99],sakyo:[135.79,35.08],nakagyo:[135.76,35.01],
 shibuya:[139.7,35.66],shinjuku:[139.7,35.69],taito:[139.78,35.71],'old-town':[11.34,46.5],
 valley:[11.37,46.55],'historic-centre':[12.5,41.9],tiber:[12.46,41.9],3:[2.36,48.86],5:[2.34,48.85],
 18:[2.34,48.89],westminster:[-.13,51.5],shoreditch:[-.08,51.53],manhattan:[-73.98,40.77],brooklyn:[-73.95,40.67]
};
const center=code=>centers[code?.split('/').at(-1)]||[18,38];
const rad=Math.PI/180;
let canvasSequence=0;

export function nearbyCity(cities,{longitude,latitude}){
  let match=null,min=65;
  for(const city of cities){
    const coordinates=centers[city.region_code.split('/').at(-1)];
    if(!coordinates)continue;
    const [lon,lat]=coordinates;
    const a=Math.sin((lat-latitude)*rad/2)**2+
      Math.cos(lat*rad)*Math.cos(latitude*rad)*Math.sin((lon-longitude)*rad/2)**2;
    const distance=12742*Math.asin(Math.min(1,Math.sqrt(a)));
    if(distance<min){match=city;min=distance;}
  }
  return match;
}
// Separate material scale from the geographic marker projection. The frozen
// design shows a progressively cropped point sphere, while administrative
// coordinates must remain accurate relative to each other.
export function materialZoom(depth,zoom,nativeZoom){const baseline=[1,2.9,3.9,4.6,4.6][depth]||4.6;return Math.max(.8,Math.min(7,baseline*zoom/nativeZoom));}
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const goldenAngle=Math.PI*(3-Math.sqrt(5));
function stablePhase(id){
  let hash=2166136261;
  for(const character of id){hash^=character.codePointAt(0);hash=Math.imul(hash,16777619);}
  return (hash>>>0)/4294967296;
}
function overlaps(a,b){
  return a.x<b.x+b.width+4&&a.x+a.width+4>b.x&&a.y<b.y+b.height+4&&a.y+a.height+4>b.y;
}
function placeMarker(item,area,placed,dimensions){
  const {width,height,dotOffset}=dimensions;
  if(height>area.bottom-area.top||width>area.right-area.left)return null;
  function candidate(dx,dy){
    const box={
      ...dimensions,dx,dy,
      x:clamp(item.anchorX-dotOffset+dx,area.left,area.right-width),
      y:clamp(item.anchorY-height/2+dy,area.top,area.bottom-height)
    };
    return placed.some(other=>overlaps(box,other))?null:box;
  }
  // Offsets describe screen rendering only. Every wish still uses its public
  // administrative center and carries no inferred address or coordinates.
  const previous=item.entry.position;
  if(previous?.width===width){
    const position=candidate(previous.dx,previous.dy);
    if(position)return position;
  }
  const angle=item.entry.phase*Math.PI*2;
  for(let i=0;i<180;i++){
    const radius=11*Math.sqrt(i),theta=angle+goldenAngle*i;
    const position=candidate(radius*Math.cos(theta),radius*Math.sin(theta));
    if(position)return position;
  }
  return null;
}
export function mountGlobe(root,initialRows,initialOptions={}){
  const canvas=root.querySelector('canvas'),markers=root.querySelector('.markers'),ctx=canvas.getContext('2d');
  canvas.dataset.controlEvent='pointer drag; inertia; two-finger pinch; Ctrl+wheel';canvas.dataset.figmaControl='globe-image';canvas.dataset.canvasInstance=String(++canvasSequence);
  const vector=v=>{const p=v[1]*rad,l=v[0]*rad,c=Math.cos(p);return[c*Math.cos(l),c*Math.sin(l),Math.sin(p)];};
  const grains=(window.GLOBE_GRAINS||[]).map(g=>({v:vector(g),land:g[2],alpha:g[3],size:g[4]}));
  const pointers=new Map(),buttons=new Map();let config,pose,visual=null,geoRadius=null,animation=null,raf=0,lastFrame=0,lastMarkers=0,down=null,pinch=null,velocity=[0,0],observer,active=true;
  const record=(kind,values={})=>motionEvent(kind,{canvas:canvas.dataset.canvasInstance,...values});
  function projected(v,longitude,latitude){const l=longitude*rad,p=latitude*rad,cl=Math.cos(l),sl=Math.sin(l),cp=Math.cos(p),sp=Math.sin(p),x=v[0]*cl+v[1]*sl;return [v[1]*cl-v[0]*sl,-(v[2]*cp-x*sp),v[2]*sp+x*cp];}
  function camera(region,rows,options){const depth=region==='global'?0:region.split('/').length,nativeZoom=[1,2.4,7,18,28][depth]||28;const geo=rows.map(row=>({row,coordinates:centers[(row.center_code||row.region_code).split('/').at(-1)]})).filter(x=>x.coordinates).map(x=>({...x,v:vector(x.coordinates),key:x.row.target||x.row.region_code})).sort((a,b)=>stablePhase(a.key)-stablePhase(b.key));const focus=depth&&geo.length?geo.reduce((acc,x)=>[acc[0]+x.coordinates[0]/geo.length,acc[1]+x.coordinates[1]/geo.length],[0,0]):center(region);const projectedGeo=geo.map(x=>projected(x.v,...focus));const extent=[0,1].map(i=>Math.max(.001,...projectedGeo.map(p=>Math.abs(p[i]))));return {region,depth,nativeZoom,geo,focus,extent,options};}
  function dimensions(){const w=canvas.clientWidth,h=canvas.clientHeight,radius=Math.min(w*.395,h*.37);const [[a,,e],[,d,f]]=config.options.imageTransform||[[1,0,0],[0,1,0]],crop=a||1;return {w,h,radius,crop,x:(.5-(e||0))*w/crop,y:(.535-(f||0))*h/(d||1)};}
  const visualAt=p=>config.options.controlledMaterial?.zoom??materialZoom(config.depth,p[2],config.nativeZoom);
  function geoAt(p,d){const [mx,my]=config.extent,fit=config.depth?Math.min(d.w*.36/mx,d.h*.255/my):d.radius;return (config.options.controlledMaterial?.markerScale?d.radius*config.options.controlledMaterial.markerScale:config.depth?Math.min(d.radius*config.nativeZoom*12,fit):d.radius)*p[2]/config.nativeZoom;}
  function mark(d){
    const radius=geoRadius??geoAt(pose,d),visibleKeys=new Set(),placed=[];
    const labels=config.options.controlledMaterial?.labels??(config.region!=='global'||pose[2]>=1.5);
    const top=Math.min(255,d.h*.30),bottom=Math.max(top+46,d.h-Math.min(160,d.h*.22));
    const area={left:8,right:d.w-8,top,bottom};
    for(const [index,{row,v,key}] of config.geo.entries()){
      const [px,py,front]=projected(v,pose[0],pose[1]);
      const anchorX=d.x+radius*px,anchorY=d.y+radius*py;
      if(front<=0||anchorX< -10||anchorX>d.w+10||anchorY< -10||anchorY>d.h+10)continue;
      visibleKeys.add(key);
      let entry=buttons.get(key);
      if(!entry){
        const button=document.createElement('button'),dot=document.createElement('i');
        const group=document.createElement('div'),title=document.createElement('span'),count=document.createElement('span');
        button.type='button';button.className='globe-point';
        button.dataset.controlEvent='click: open geographic target';
        button.dataset.figmaControl='globe-image';button.dataset.geoTarget=key;
        dot.className='marker-light';dot.setAttribute('aria-hidden','true');
        group.className='marker-label';title.className='marker-title';count.className='marker-count';
        group.append(title,count);button.append(dot,group);
        button.addEventListener('click',()=>config.options.onChoose?.(key));
        markers.append(button);
        entry={button,title,count,phase:stablePhase(key),position:null,dimensions:null};buttons.set(key,entry);
      }
      const {button,title,count}=entry;
      const captions=[row.display_name,'愿望数量：'+row.count],changed=title.textContent!==captions[0]||count.textContent!==captions[1];
      if(changed||!entry.dimensions){
        title.textContent=captions[0];count.textContent=captions[1];
        button.setAttribute('aria-label',row.display_name+' '+row.count+' 封');
        button.title=row.display_name;button.classList.remove('point-only','point-dense');
        entry.dimensions={width:button.offsetWidth,height:button.offsetHeight,dotOffset:8};
      }
      const item={anchorX,anchorY,entry};
      const showLabel=labels&&(config.depth<4||config.geo.length<3||index===0);
      let position=showLabel?placeMarker(item,area,placed,entry.dimensions):null;
      const compact=!position;
      if(compact)position=placeMarker(item,area,placed,{width:44,height:44,dotOffset:22});
      if(!position){button.style.visibility='hidden';continue;}
      placed.push(position);entry.position=position;
      button.classList.toggle('point-only',compact);button.style.visibility='visible';
      button.style.transform=`translate3d(${position.x.toFixed(1)}px,${position.y.toFixed(1)}px,0)`;
    }
    for(const [key,entry] of buttons)if(!visibleKeys.has(key))entry.button.style.visibility='hidden';
    root.dataset.markerCandidates=String(visibleKeys.size);root.dataset.markerVisible=String(placed.length);root.dataset.markerDomCount=String(buttons.size);
  }
  function draw(now=performance.now(),force=false){if(!root.isConnected||!active)return;const d=dimensions();if(!d.w||!d.h)return;const dpr=Math.min(2,devicePixelRatio);const w=Math.round(d.w*dpr),h=Math.round(d.h*dpr);if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,d.w,d.h);
    const scale=visual??visualAt(pose),radius=d.radius*scale/d.crop,pointRadius=1.42+Math.min(1.12,Math.max(0,scale-1)*.30);const l=pose[0]*rad,p=pose[1]*rad,cl=Math.cos(l),sl=Math.sin(l),cp=Math.cos(p),sp=Math.sin(p);
    for(const g of grains){const v=g.v,x=v[0]*cl+v[1]*sl,px=v[1]*cl-v[0]*sl,py=-(v[2]*cp-x*sp),z=v[2]*sp+x*cp;if(z<.015)continue;const gx=d.x+radius*px,gy=d.y+radius*py;if(gx<0||gx>d.w||gy<0||gy>d.h)continue;const illumination=clamp(.85-px*.21-py*.13,.45,1.12),land=g.land?1:.64,alpha=clamp((.13+.56*z)*illumination*land*(g.alpha||.62)*1.58*Math.min(1,z*4),.035,.78);ctx.fillStyle='rgba(222,221,216,'+alpha+')';ctx.beginPath();ctx.arc(gx,gy,pointRadius*(g.size||1)*(.75+.25*z)*(g.land?1:.88),0,Math.PI*2);ctx.fill();}
    if(force||now-lastMarkers>=32){mark(d);lastMarkers=now;}root.dataset.materialZoom=String(scale);root.dataset.camera=JSON.stringify(pose);
  }
  function save(){config.options.onPose?.([...pose]);}
  function cancel(){if(animation){record('globe-cancel',{region:config.region,operationId:animation.operationId,frames:animation.frames});animation=null;}visual=null;geoRadius=null;cancelAnimationFrame(raf);raf=0;}
  function tick(now){raf=0;if(!active||!root.isConnected)return;if(animation){const a=animation,t=Math.min(1,(now-a.at)/a.duration),f=sampleCurve(a.ease,t);pose=a.start.map((v,i)=>v+(a.end[i]-v)*f);visual=a.visualStart+(a.visualEnd-a.visualStart)*f;geoRadius=a.geoStart+(a.geoEnd-a.geoStart)*f;if(lastFrame)a.frames.push(now-lastFrame);lastFrame=now;draw(now,t===1);if(t<1){raf=requestAnimationFrame(tick);}else{record('globe-settled',{region:config.region,source:a.label,operationId:a.operationId,duration:a.duration,frameMs:a.frames});animation=null;visual=geoRadius=null;save();}return;}draw(now,true);}
  function schedule(){if(!raf)raf=requestAnimationFrame(tick);}
  function move(end,duration,ease,label,fromVisual=visual??visualAt(pose),fromGeo=geoRadius??geoAt(pose,dimensions())){cancel();if(matchMedia('(prefers-reduced-motion: reduce)').matches){pose=end;draw(performance.now(),true);save();return;}const start=[...pose];let delta=end[0]-start[0];if(delta>180)end[0]-=360;else if(delta<-180)end[0]+=360;animation={at:performance.now(),operationId:nextMotionOperation(),duration,ease,label,start,end,visualStart:fromVisual,visualEnd:visualAt(end),geoStart:fromGeo,geoEnd:geoAt(end,dimensions()),frames:[]};lastFrame=0;record('globe-start',{region:config.region,source:label,operationId:animation.operationId,duration});schedule();}
  function update(rows,options={}){const old=config,oldVisual=old&&pose?(visual??visualAt(pose)):null,oldGeo=old&&pose?(geoRadius??geoAt(pose,dimensions())):null;const region=options.region||'global';config=camera(region,rows,options);const end=options.pose?[...options.pose]:[...config.focus,config.nativeZoom];const identity=new Set(config.geo.map(x=>x.row.target||x.row.region_code));for(const [key,entry] of buttons)if(!identity.has(key)){entry.button.remove();buttons.delete(key);}
    if(!pose){pose=end;draw(performance.now(),true);save();return;}const changed=old.region!==region||options.forcePose;if(changed){const focus=focusMotion(old.depth,config.depth);move(end,focus.duration,focus.easing,focus.node+' focus / reverse zoom',oldVisual,oldGeo);}else{if(!animation&&options.pose)pose=end;else if(animation&&options.preservePose){/* Preserve an in-progress geographic focus while attaching a sheet. */}draw(performance.now(),true);save();}}
  canvas.addEventListener('pointerdown',e=>{cancel();pointers.set(e.pointerId,[e.clientX,e.clientY]);down={x:e.clientX,y:e.clientY,at:performance.now()};velocity=[0,0];if(pointers.size===2){const pair=[...pointers.values()];pinch={distance:Math.hypot(pair[0][0]-pair[1][0],pair[0][1]-pair[1][1]),x:(pair[0][0]+pair[1][0])/2,y:(pair[0][1]+pair[1][1])/2};}canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,[e.clientX,e.clientY]);const now=performance.now(),sensitivity=.6*config.nativeZoom/Math.max(1,pose[2]);if(pointers.size===2){const pair=[...pointers.values()],distance=Math.hypot(pair[0][0]-pair[1][0],pair[0][1]-pair[1][1]),x=(pair[0][0]+pair[1][0])/2,y=(pair[0][1]+pair[1][1])/2;if(pinch?.distance){pose[2]=clamp(pose[2]*distance/pinch.distance,.8,40);pose[0]-=(x-pinch.x)*sensitivity;pose[1]=clamp(pose[1]+(y-pinch.y)*sensitivity*.67,-75,75);}pinch={distance,x,y};velocity=[0,0];schedule();return;}if(!down)return;const dt=Math.max(8,now-down.at),dx=-(e.clientX-down.x)*sensitivity,dy=(e.clientY-down.y)*sensitivity*.67;pose[0]+=dx;pose[1]=clamp(pose[1]+dy,-75,75);velocity=[dx/dt,dy/dt];down={x:e.clientX,y:e.clientY,at:now};schedule();});
  for(const type of ['pointerup','pointercancel'])canvas.addEventListener(type,e=>{const wasPinch=!!pinch;pointers.delete(e.pointerId);pinch=null;const current=[...pointers.values()][0];if(current){down={x:current[0],y:current[1],at:performance.now()};velocity=[0,0];return;}const elapsed=performance.now()-(down?.at||0);down=null;if(type==='pointerup'&&!wasPinch&&elapsed<110&&Math.hypot(...velocity)>.01){const end=[pose[0]+clamp(velocity[0]*160,-35,35),clamp(pose[1]+velocity[1]*160,-75,75),pose[2]];move(end,520,curve.coast,'1111:960 inertia');}else{save();schedule();}});
  canvas.addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();cancel();pose[2]=clamp(pose[2]-e.deltaY*.01,.8,40);schedule();save();},{passive:false});
  observer=new ResizeObserver(()=>{if(root.isConnected&&active)schedule();});observer.observe(canvas);update(initialRows,initialOptions);
  return {update,pause(){if(active&&pose)save();active=false;cancel();observer.disconnect();},resume(){active=true;observer.observe(canvas);schedule();},destroy(){active=false;cancel();observer.disconnect();root.remove();},get pose(){return [...pose];}};
}
