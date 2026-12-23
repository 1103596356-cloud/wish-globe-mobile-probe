import {curve,sampleCurve,motionEvents} from './motion.mjs';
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
function overlaps(a,b){return a.x<b.x+b.width+5&&a.x+a.width+5>b.x&&a.y<b.y+b.height+5&&a.y+a.height+5>b.y;}
function packPoints(items,area){
  const orders=[items,[...items].sort((a,b)=>b.width*b.height-a.width*a.height),[...items].reverse()];
  let best=[];
  for(const order of orders){
    const placed=[];
    for(const item of order){
      const right=Math.max(area.left,area.right-item.width),bottom=Math.max(area.top,area.bottom-item.height);
      const centerX=clamp(item.anchorX-item.dotOffset,area.left,right),centerY=clamp(item.anchorY-item.height/2,area.top,bottom);
      const preferred={x:centerX,y:centerY};
      if(!placed.some(other=>overlaps({...preferred,width:item.width,height:item.height},other))){placed.push({...item,...preferred});continue;}
      const positions=[preferred];
      // Search nearby local displacements first, then the whole visible map. There
      // is no list replacement; the marker remains a click target at its light.
      for(let y=area.top;y<=bottom+.1;y+=12)for(let x=area.left;x<=right+.1;x+=12)positions.push({x,y});
      for(const x of [area.left,right])for(let y=area.top;y<=bottom+.1;y+=12)positions.push({x,y});
      positions.sort((a,b)=>((a.x-centerX)**2+(a.y-centerY)**2)-((b.x-centerX)**2+(b.y-centerY)**2));
      const position=positions.find(p=>!placed.some(other=>overlaps({...p,width:item.width,height:item.height},other)));
      if(position)placed.push({...item,...position});
    }
    if(placed.length===items.length)return placed;
    if(placed.length>best.length)best=placed;
  }
  return best;
}
export function mountGlobe(root,initialRows,initialOptions={}){
  const canvas=root.querySelector('canvas'),markers=root.querySelector('.markers'),ctx=canvas.getContext('2d');
  canvas.dataset.controlEvent='pointer drag; inertia; two-finger pinch; Ctrl+wheel';canvas.dataset.figmaControl='globe-image';canvas.dataset.canvasInstance=String(++canvasSequence);
  const vector=v=>{const p=v[1]*rad,l=v[0]*rad,c=Math.cos(p);return[c*Math.cos(l),c*Math.sin(l),Math.sin(p)];};
  const grains=(window.GLOBE_GRAINS||[]).map(g=>({v:vector(g),land:g[2],alpha:g[3],size:g[4]}));
  const pointers=new Map(),buttons=new Map();let config,pose,visual=null,geoRadius=null,animation=null,raf=0,lastFrame=0,lastMarkers=0,down=null,pinch=null,velocity=[0,0],observer,active=true;
  const record=(kind,values={})=>{motionEvents.push({kind,time:performance.now(),canvas:canvas.dataset.canvasInstance,...values});if(motionEvents.length>500)motionEvents.shift();};
  function projected(v,longitude,latitude){const l=longitude*rad,p=latitude*rad,cl=Math.cos(l),sl=Math.sin(l),cp=Math.cos(p),sp=Math.sin(p),x=v[0]*cl+v[1]*sl;return [v[1]*cl-v[0]*sl,-(v[2]*cp-x*sp),v[2]*sp+x*cp];}
  function camera(region,rows,options){const depth=region==='global'?0:region.split('/').length,nativeZoom=[1,2.4,7,18,28][depth]||28;const geo=rows.map(row=>({row,coordinates:centers[(row.center_code||row.region_code).split('/').at(-1)]})).filter(x=>x.coordinates).map(x=>({...x,v:vector(x.coordinates)}));const focus=depth&&geo.length?geo.reduce((acc,x)=>[acc[0]+x.coordinates[0]/geo.length,acc[1]+x.coordinates[1]/geo.length],[0,0]):center(region);return {region,depth,nativeZoom,geo,focus,options};}
  function dimensions(){const w=canvas.clientWidth,h=canvas.clientHeight,radius=Math.min(w*.395,h*.37);const [[a,,e],[,d,f]]=config.options.imageTransform||[[1,0,0],[0,1,0]],crop=a||1;return {w,h,radius,crop,x:(.5-(e||0))*w/crop,y:(.535-(f||0))*h/(d||1)};}
  const visualAt=p=>config.options.controlledMaterial?.zoom??materialZoom(config.depth,p[2],config.nativeZoom);
  function geoAt(p,d){const projections=config.geo.map(x=>projected(x.v,...config.focus));const mx=Math.max(.001,...projections.map(x=>Math.abs(x[0]))),my=Math.max(.001,...projections.map(x=>Math.abs(x[1]))),fit=config.depth?Math.min(d.w*.36/mx,d.h*.255/my):d.radius;return (config.options.controlledMaterial?.markerScale?d.radius*config.options.controlledMaterial.markerScale:config.depth?Math.min(d.radius*config.nativeZoom*12,fit):d.radius)*p[2]/config.nativeZoom;}
  function mark(d){
    const radius=geoRadius??geoAt(pose,d),candidates=config.geo.map(({row,v})=>{const [px,py,visible]=projected(v,pose[0],pose[1]);return {row,anchorX:d.x+radius*px,anchorY:d.y+radius*py,visible};}).filter(x=>x.visible>0&&x.anchorX>=-10&&x.anchorX<=d.w+10&&x.anchorY>=-10&&x.anchorY<=d.h+10);
    const labelVisible=config.options.controlledMaterial?.labels??(config.region!=='global'||pose[2]>=1.5),area={left:8,right:d.w-8,top:255,bottom:Math.max(300,d.h-160)};const keys=new Set();
    const items=candidates.map(item=>{const key=item.row.target||item.row.region_code;keys.add(key);let entry=buttons.get(key);if(!entry){const button=document.createElement('button'),dot=document.createElement('i'),group=document.createElement('div'),title=document.createElement('span'),count=document.createElement('span');button.type='button';button.className='globe-point';button.dataset.controlEvent='click: open geographic target';button.dataset.figmaControl='globe-image';button.dataset.geoTarget=key;dot.className='marker-light';dot.setAttribute('aria-hidden','true');group.className='marker-label';title.className='marker-title';count.className='marker-count';group.append(title,count);button.append(dot,group);button.addEventListener('click',()=>config.options.onChoose?.(key));button.addEventListener('pointerdown',()=>{const t=performance.now();requestAnimationFrame(()=>record('first-visual-response',{layer:'globe-point',ms:performance.now()-t}));});markers.append(button);entry={button,title,count};buttons.set(key,entry);}const {button,title,count}=entry;
      if(title.textContent!==item.row.display_name)title.textContent=item.row.display_name;if(count.textContent!=='愿望数量：'+item.row.count)count.textContent='愿望数量：'+item.row.count;button.setAttribute('aria-label',item.row.display_name+' '+item.row.count+' 封');button.title=item.row.display_name;button.style.visibility='visible';button.classList.toggle('point-only',!labelVisible);button.classList.remove('point-dense');return {...item,button,dotOffset:labelVisible?10:22,width:button.offsetWidth,height:button.offsetHeight};});
    for(const [key,entry] of buttons)if(!keys.has(key))entry.button.style.visibility='hidden';
    let placed=packPoints(items,area);if(placed.length!==items.length){const full=new Set(placed.map(x=>x.button));const reduced=items.map(x=>{if(full.has(x.button))return x;x.button.classList.add('point-only');return {...x,width:x.button.offsetWidth,height:x.button.offsetHeight,dotOffset:22};});placed=packPoints(reduced,area);if(placed.length!==items.length){for(const item of items)item.button.classList.add('point-only');placed=packPoints(items.map(x=>({...x,width:x.button.offsetWidth,height:x.button.offsetHeight,dotOffset:22})),area);}if(placed.length!==items.length){for(const item of items)item.button.classList.add('point-dense');placed=packPoints(items.map(x=>({...x,width:x.button.offsetWidth,height:x.button.offsetHeight,dotOffset:x.button.offsetWidth/2})),{...area,top:Math.min(area.top,240),bottom:Math.max(area.bottom,d.h-140)});}}
    const visible=new Set(placed.map(x=>x.button));const markerAlpha=animation?.label.includes('focus')?sampleCurve('cubic-bezier(0.3, 0.1, 0.3, 1)',Math.min(1,(performance.now()-animation.at)/Math.min(550,animation.duration))):1;for(const item of items)if(!visible.has(item.button))item.button.style.visibility='hidden';for(const item of placed){item.button.style.left=item.x+'px';item.button.style.top=item.y+'px';item.button.style.opacity=String(markerAlpha);item.button.style.pointerEvents=markerAlpha>.2?'auto':'none';}
    root.dataset.markerCandidates=String(candidates.length);root.dataset.markerVisible=String(placed.length);root.dataset.markerDomCount=String(buttons.size);
  }
  function draw(now=performance.now(),force=false){if(!root.isConnected||!active)return;const d=dimensions();if(!d.w||!d.h)return;const dpr=Math.min(2,devicePixelRatio);const w=Math.round(d.w*dpr),h=Math.round(d.h*dpr);if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,d.w,d.h);
    const scale=visual??visualAt(pose),radius=d.radius*scale/d.crop,pointRadius=1.42+Math.min(1.12,Math.max(0,scale-1)*.30);const l=pose[0]*rad,p=pose[1]*rad,cl=Math.cos(l),sl=Math.sin(l),cp=Math.cos(p),sp=Math.sin(p);
    for(const g of grains){const v=g.v,x=v[0]*cl+v[1]*sl,px=v[1]*cl-v[0]*sl,py=-(v[2]*cp-x*sp),z=v[2]*sp+x*cp;if(z<.015)continue;const gx=d.x+radius*px,gy=d.y+radius*py;if(gx<0||gx>d.w||gy<0||gy>d.h)continue;const illumination=clamp(.85-px*.21-py*.13,.45,1.12),land=g.land?1:.64,alpha=clamp((.13+.56*z)*illumination*land*(g.alpha||.62)*1.58*Math.min(1,z*4),.035,.78);ctx.fillStyle='rgba(222,221,216,'+alpha+')';ctx.beginPath();ctx.arc(gx,gy,pointRadius*(g.size||1)*(.75+.25*z)*(g.land?1:.88),0,Math.PI*2);ctx.fill();}
    if(force||now-lastMarkers>=32){mark(d);lastMarkers=now;}root.dataset.materialZoom=String(scale);root.dataset.camera=JSON.stringify(pose);
  }
  function save(){config.options.onPose?.([...pose]);}
  function cancel(){if(animation){record('globe-cancel',{region:config.region,frames:animation.frames});animation=null;}visual=null;geoRadius=null;cancelAnimationFrame(raf);raf=0;}
  function tick(now){raf=0;if(!active||!root.isConnected)return;if(animation){const a=animation,t=Math.min(1,(now-a.at)/a.duration),f=sampleCurve(a.ease,t);pose=a.start.map((v,i)=>v+(a.end[i]-v)*f);visual=a.visualStart+(a.visualEnd-a.visualStart)*f;geoRadius=a.geoStart+(a.geoEnd-a.geoStart)*f;if(lastFrame)a.frames.push(now-lastFrame);lastFrame=now;draw(now,t===1);if(t<1){raf=requestAnimationFrame(tick);}else{record('globe-settled',{region:config.region,source:a.label,duration:a.duration,frameMs:a.frames});animation=null;visual=geoRadius=null;save();}return;}draw(now,true);}
  function schedule(){if(!raf)raf=requestAnimationFrame(tick);}
  function move(end,duration,ease,label,fromVisual=visual??visualAt(pose),fromGeo=geoRadius??geoAt(pose,dimensions())){cancel();if(matchMedia('(prefers-reduced-motion: reduce)').matches){pose=end;draw(performance.now(),true);save();return;}const start=[...pose];let delta=end[0]-start[0];if(delta>180)end[0]-=360;else if(delta<-180)end[0]+=360;animation={at:performance.now(),duration,ease,label,start,end,visualStart:fromVisual,visualEnd:visualAt(end),geoStart:fromGeo,geoEnd:geoAt(end,dimensions()),frames:[]};lastFrame=0;record('globe-start',{region:config.region,source:label,duration});schedule();}
  function update(rows,options={}){const old=config,oldVisual=old&&pose?(visual??visualAt(pose)):null,oldGeo=old&&pose?(geoRadius??geoAt(pose,dimensions())):null;const region=options.region||'global';config=camera(region,rows,options);const end=options.pose?[...options.pose]:[...config.focus,config.nativeZoom];const identity=new Set(config.geo.map(x=>x.row.target||x.row.region_code));for(const [key,entry] of buttons)if(!identity.has(key)){entry.button.remove();buttons.delete(key);}
    if(!pose){pose=end;draw(performance.now(),true);save();return;}const changed=old.region!==region||options.forcePose;if(changed){const duration=[750,750,790,820,690][config.depth]||750;move(end,duration,curve.focus,'1111:954 focus / reverse zoom',oldVisual,oldGeo);}else{if(!animation&&options.pose)pose=end;else if(animation&&options.preservePose){/* Preserve an in-progress geographic focus while attaching a sheet. */}draw(performance.now(),true);save();}}
  canvas.addEventListener('pointerdown',e=>{cancel();pointers.set(e.pointerId,[e.clientX,e.clientY]);down={x:e.clientX,y:e.clientY,at:performance.now()};velocity=[0,0];if(pointers.size===2){const pair=[...pointers.values()];pinch={distance:Math.hypot(pair[0][0]-pair[1][0],pair[0][1]-pair[1][1]),x:(pair[0][0]+pair[1][0])/2,y:(pair[0][1]+pair[1][1])/2};}canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,[e.clientX,e.clientY]);const now=performance.now(),sensitivity=.6*config.nativeZoom/Math.max(1,pose[2]);if(pointers.size===2){const pair=[...pointers.values()],distance=Math.hypot(pair[0][0]-pair[1][0],pair[0][1]-pair[1][1]),x=(pair[0][0]+pair[1][0])/2,y=(pair[0][1]+pair[1][1])/2;if(pinch?.distance){pose[2]=clamp(pose[2]*distance/pinch.distance,.8,40);pose[0]-=(x-pinch.x)*sensitivity;pose[1]=clamp(pose[1]+(y-pinch.y)*sensitivity*.67,-75,75);}pinch={distance,x,y};velocity=[0,0];schedule();return;}if(!down)return;const dt=Math.max(8,now-down.at),dx=-(e.clientX-down.x)*sensitivity,dy=(e.clientY-down.y)*sensitivity*.67;pose[0]+=dx;pose[1]=clamp(pose[1]+dy,-75,75);velocity=[dx/dt,dy/dt];down={x:e.clientX,y:e.clientY,at:now};schedule();});
  for(const type of ['pointerup','pointercancel'])canvas.addEventListener(type,e=>{const wasPinch=!!pinch;pointers.delete(e.pointerId);pinch=null;const current=[...pointers.values()][0];if(current){down={x:current[0],y:current[1],at:performance.now()};velocity=[0,0];return;}const elapsed=performance.now()-(down?.at||0);down=null;if(type==='pointerup'&&!wasPinch&&elapsed<110&&Math.hypot(...velocity)>.01){const end=[pose[0]+clamp(velocity[0]*160,-35,35),clamp(pose[1]+velocity[1]*160,-75,75),pose[2]];move(end,520,curve.coast,'1111:960 inertia');}else{save();schedule();}});
  canvas.addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();cancel();pose[2]=clamp(pose[2]-e.deltaY*.01,.8,40);schedule();save();},{passive:false});
  observer=new ResizeObserver(()=>{if(root.isConnected&&active)schedule();});observer.observe(canvas);update(initialRows,initialOptions);
  return {update,pause(){if(active&&pose)save();active=false;cancel();observer.disconnect();},resume(){active=true;observer.observe(canvas);schedule();},destroy(){active=false;cancel();observer.disconnect();root.remove();},get pose(){return [...pose];}};
}
