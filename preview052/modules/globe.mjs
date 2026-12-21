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
let currentObserver;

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
      const positions=[{x:centerX,y:centerY}];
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
export function mountGlobe(root,rows,{region='global',pose=null,imageTransform=null,onPose=()=>{},onChoose=()=>{},controlledMaterial=null}={}){
  currentObserver?.disconnect();
  const canvas=root.querySelector('canvas'),markers=root.querySelector('.markers'),ctx=canvas.getContext('2d');
  const [baseLon,baseLat]=center(region),depth=region==='global'?0:region.split('/').length,nativeZoom=[1,2.4,7,18,28][depth]||28;
  const children=rows.map(row=>centers[(row.center_code||row.region_code).split('/').at(-1)]).filter(Boolean);
  const focus=depth&&children.length?children.reduce((acc,v)=>[acc[0]+v[0]/children.length,acc[1]+v[1]/children.length],[0,0]):[baseLon,baseLat];
  let [lon,lat,zoom]=pose||[...focus,nativeZoom];const pointers=new Map();let down=null,pinch=null;
  canvas.dataset.controlEvent='pointer drag; two-finger pinch; Ctrl+wheel';canvas.dataset.figmaControl='globe-image';
  function projectAt(v,longitude,latitude){const delta=(v[0]-longitude)*rad,p=v[1]*rad,phi=latitude*rad;return [Math.cos(p)*Math.sin(delta),-(Math.sin(p)*Math.cos(phi)-Math.cos(p)*Math.cos(delta)*Math.sin(phi)),Math.sin(phi)*Math.sin(p)+Math.cos(phi)*Math.cos(p)*Math.cos(delta)];}
  function draw(){
    if(!root.isConnected)return;
    const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;const dpr=Math.min(2,devicePixelRatio);
    canvas.width=w*dpr;canvas.height=h*dpr;ctx.scale(dpr,dpr);
    const [[a,,e],[,d,f]]=imageTransform||[[1,0,0],[0,1,0]],cropScale=a||1;
    const radius=Math.min(w*.395,h*.37),centerX=(.5-(e||0))*w/cropScale,centerY=(.535-(f||0))*h/(d||1);
    const visualZoom=controlledMaterial?.zoom??materialZoom(depth,zoom,nativeZoom),textureRadius=radius*visualZoom/cropScale;
    const pointRadius=1.42+Math.min(1.12,Math.max(0,visualZoom-1)*.30);
    for(const grain of window.GLOBE_GRAINS||[]){
      const [px,py,visible]=projectAt(grain,lon,lat);if(visible<.015)continue;
      const x=centerX+textureRadius*px,y=centerY+textureRadius*py;if(x<0||x>w||y<0||y>h)continue;
      const illumination=clamp(.85-px*.21-py*.13,.45,1.12),land=grain[2]?1:.64;
      const alpha=clamp((.13+.56*visible)*illumination*land*(grain[3]||.62)*1.58*Math.min(1,visible*4),.035,.78);
      ctx.fillStyle='rgba(222,221,216,'+alpha+')';ctx.beginPath();ctx.arc(x,y,pointRadius*(grain[4]||1)*(.75+.25*visible)*(grain[2]?1:.88),0,Math.PI*2);ctx.fill();
    }
    const geoRows=rows.map(row=>({row,coordinates:centers[(row.center_code||row.region_code).split('/').at(-1)]})).filter(x=>x.coordinates);
    const defaultProjection=geoRows.map(x=>projectAt(x.coordinates,...focus));
    const maxX=Math.max(.001,...defaultProjection.map(p=>Math.abs(p[0]))),maxY=Math.max(.001,...defaultProjection.map(p=>Math.abs(p[1])));
    const fit=depth?Math.min(w*.36/maxX,h*.255/maxY):radius;
    const geographicRadius=(controlledMaterial?.markerScale?radius*controlledMaterial.markerScale:(depth?Math.min(radius*nativeZoom*12,fit):radius))*zoom/nativeZoom;
    const candidates=geoRows.map(({row,coordinates})=>{const [px,py,visible]=projectAt(coordinates,lon,lat);return {row,anchorX:centerX+geographicRadius*px,anchorY:centerY+geographicRadius*py,visible};}).filter(x=>x.visible>0&&x.anchorX>=-10&&x.anchorX<=w+10&&x.anchorY>=-10&&x.anchorY<=h+10);
    markers.replaceChildren();
    const labelVisible=controlledMaterial?.labels??(region!=='global'||zoom>=1.5);
    const area={left:8,right:w-8,top:255,bottom:Math.max(300,h-160)};
    const items=candidates.map(item=>{
      const button=document.createElement('button'),dot=document.createElement('i'),group=document.createElement('div'),title=document.createElement('span'),count=document.createElement('span');
      button.type='button';button.className='globe-point';button.dataset.controlEvent='click: open geographic target';button.dataset.figmaControl='globe-image';button.setAttribute('aria-label',item.row.display_name+' '+item.row.count+' 封');button.title=item.row.display_name;
      dot.className='marker-light';dot.setAttribute('aria-hidden','true');group.className='marker-label';title.className='marker-title';title.textContent=item.row.display_name;count.className='marker-count';count.textContent='愿望数量：'+item.row.count;group.append(title,count);button.append(dot,group);if(!labelVisible)button.classList.add('point-only');
      button.addEventListener('click',()=>onChoose(item.row.target||item.row.region_code));markers.append(button);return {...item,button,dotOffset:labelVisible?10:22,width:button.offsetWidth,height:button.offsetHeight};
    });
    let placed=packPoints(items,area);
    if(placed.length!==items.length){
      // At genuinely overcrowded views the existing global light-only variant is
      // used for the colliding points. No row/list is introduced. All lights stay
      // individually selectable and carry their complete accessible labels.
      const full=new Set(placed.map(x=>x.button));const reduced=items.map(x=>{if(full.has(x.button))return x;x.button.classList.add('point-only');return {...x,width:x.button.offsetWidth,height:x.button.offsetHeight,dotOffset:22};});placed=packPoints(reduced,area);
      if(placed.length!==items.length){for(const item of items)item.button.classList.add('point-only');placed=packPoints(items.map(x=>({...x,width:x.button.offsetWidth,height:x.button.offsetHeight,dotOffset:22})),area);}
      if(placed.length!==items.length){for(const item of items)item.button.classList.add('point-dense');placed=packPoints(items.map(x=>({...x,width:x.button.offsetWidth,height:x.button.offsetHeight,dotOffset:x.button.offsetWidth/2})),{...area,top:Math.min(area.top,240),bottom:Math.max(area.bottom,h-140)});}
    }
    const positioned=new Set(placed.map(x=>x.button));
    for(const item of items){if(!positioned.has(item.button))item.button.remove();}
    for(const item of placed){item.button.style.left=item.x+'px';item.button.style.top=item.y+'px';}
    root.dataset.markerCandidates=String(candidates.length);root.dataset.markerVisible=String(placed.length);root.dataset.materialZoom=String(visualZoom);
  }
  function save(){onPose([lon,lat,zoom]);}
  let drawScheduled=false;function scheduleDraw(){if(drawScheduled)return;drawScheduled=true;requestAnimationFrame(()=>{drawScheduled=false;draw();});}
  canvas.addEventListener('pointerdown',e=>{pointers.set(e.pointerId,[e.clientX,e.clientY]);down=[e.clientX,e.clientY];if(pointers.size===2){const pair=[...pointers.values()];pinch=Math.hypot(pair[0][0]-pair[1][0],pair[0][1]-pair[1][1]);}canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,[e.clientX,e.clientY]);if(pointers.size===2){const pair=[...pointers.values()],distance=Math.hypot(pair[0][0]-pair[1][0],pair[0][1]-pair[1][1]);if(pinch){zoom=clamp(zoom*distance/pinch,.8,40);scheduleDraw();}pinch=distance;return;}if(!down)return;const sensitivity=.6*nativeZoom/Math.max(1,zoom);lon-=(e.clientX-down[0])*sensitivity;lat=clamp(lat+(e.clientY-down[1])*.4*nativeZoom/Math.max(1,zoom),-75,75);down=[e.clientX,e.clientY];scheduleDraw();});
  for(const type of ['pointerup','pointercancel'])canvas.addEventListener(type,e=>{pointers.delete(e.pointerId);pinch=null;down=null;save();});
  canvas.addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();zoom=clamp(zoom-e.deltaY*.01,.8,40);scheduleDraw();save();},{passive:false});
  currentObserver=new ResizeObserver(draw);currentObserver.observe(canvas);draw();
}
