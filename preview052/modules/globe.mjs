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
export function mountGlobe(root,rows,{region='global',pose=null,imageTransform=null,onPose=()=>{},onChoose=()=>{}}={}){
  currentObserver?.disconnect();
  const canvas=root.querySelector('canvas'),markers=root.querySelector('.markers'),ctx=canvas.getContext('2d');
  const [baseLon,baseLat]=center(region);
  const depth=region==='global'?0:region.split('/').length;const nativeZoom=[1,2.4,7,18,28][depth]||28;
  let [lon,lat,zoom]=pose||[baseLon,baseLat,nativeZoom];
  let down=null;const pointers=new Map();let pinch=null;
  function draw(){
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,devicePixelRatio);
    canvas.width=w*dpr;canvas.height=h*dpr;
    ctx.scale(dpr,dpr);
    const [[a,c,e],[b,d,f]]=imageTransform||[[1,0,0],[0,1,0]];const cropScale=a||1;
    const R=Math.min(w*.395,h*.37)*zoom/cropScale,phi=lat*rad,centerX=(.5-(e||0))*w/cropScale,centerY=(.535-(f||0))*h/(d||1);
    function project(v,scale=R){
      const l=(v[0]-lon)*rad,p=v[1]*rad;
      return [centerX+scale*Math.cos(p)*Math.sin(l),centerY-scale*(Math.sin(p)*Math.cos(phi)-Math.cos(p)*Math.cos(l)*Math.sin(phi)),Math.sin(phi)*Math.sin(p)+Math.cos(phi)*Math.cos(p)*Math.cos(l)];
    }
    for(const g of window.GLOBE_GRAINS||[]){
      const textureScale=Math.min(R,Math.min(w*.395,h*.37)*5.5);
      const [x,y,d]=project(g,textureScale);
      if(d<.02||x<0||x>w||y<0||y>h)continue;
      ctx.fillStyle='rgba(223,222,217,'+Math.max(.04,(g[2]?.60:.35)*(g[3]||.6)*(d*.62+.18)*1.5*Math.min(1,d*3))+')';
      ctx.beginPath();ctx.arc(x,y,(g[2]?1.7:1.42)*(.72+.28*d),0,Math.PI*2);ctx.fill();
    }
    const previousScroll=markers.scrollTop;
    markers.replaceChildren();markers.classList.remove('marker-overflow');
    // Keep geographic positions as anchors. Pack measured label rectangles (and their
    // full click targets), not the distance between points. Every row remains selectable.
    const placed=[],halos=[];let packingFailed=false;
    const candidates=rows.map(row=>{
      const coordinates=centers[(row.center_code||row.region_code).split('/').at(-1)];
      return coordinates?{row,point:project(coordinates)}:null;
    }).filter(item=>item&&item.point[2]>0&&item.point[0]>=20&&item.point[0]<=w-20&&item.point[1]>=20&&item.point[1]<=h-20);
    const occupied=(x,y,width,height)=>placed.some(r=>x<r.x+r.width+5&&x+width+5>r.x&&y<r.y+r.height+5&&y+height+5>r.y);
    for(const {row,point} of candidates){
      const [anchorX,anchorY]=point;
      const btn=document.createElement('button'),label=document.createElement('span');
      btn.type='button';btn.setAttribute('aria-label',row.display_name+' '+row.count+' 封');
      const dot=document.createElement('i');dot.className='marker-light';dot.setAttribute('aria-hidden','true');
      label.className='marker-title';label.textContent=region==='global'?'':row.display_name;
      const group=document.createElement('div');group.className='marker-label';group.append(label);
      if(region!=='global'){const count=document.createElement('span');count.className='marker-count';count.textContent='愿望数量：'+row.count;group.append(count);}
      btn.append(dot,group);markers.append(btn);
      const width=btn.offsetWidth,height=btn.offsetHeight;
      const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
      const slots=[[0,0]];
      for(let step=1;step<=8;step++)for(const [dx,dy]of [[0,1],[0,-1],[1,0],[-1,0],[1,1],[-1,1],[1,-1],[-1,-1]])slots.push([dx*step*(width+6),dy*step*(height+6)]);
      let chosen;
      for(const [dx,dy] of slots){
        const x=clamp(anchorX-width/2+dx,8,w-width-8),y=clamp(anchorY-height/2+dy,205,Math.max(205,h-height-162));
        if(!occupied(x,y,width,height)){chosen={x,y,width,height};break;}
      }
      if(!chosen){packingFailed=true;}else{placed.push(chosen);btn.style.left=chosen.x+'px';btn.style.top=chosen.y+'px';}
      if(!halos.some(([x,y])=>Math.hypot(anchorX-x,anchorY-y)<12)){halos.push([anchorX,anchorY]);
      const halo=ctx.createRadialGradient(anchorX,anchorY,0,anchorX,anchorY,region==='global'?42:31);
      halo.addColorStop(0,'rgba(239,155,91,.9)');halo.addColorStop(.35,'rgba(239,155,91,.35)');halo.addColorStop(1,'rgba(239,155,91,0)');
      ctx.fillStyle=halo;ctx.beginPath();ctx.arc(anchorX,anchorY,region==='global'?42:31,0,Math.PI*2);ctx.fill();}
      btn.addEventListener('click',()=>onChoose(row.target||row.region_code));
    }
    // Co-located markers can exceed the available map area on small screens. Reflow
    // every visible marker into its existing map area, with vertical scrolling if needed.
    // This preserves the native light and label and every actual wish entry.
    if(packingFailed){markers.classList.add('marker-overflow');markers.scrollTop=previousScroll;}
  }
  function save(){onPose([lon,lat,zoom]);}
  canvas.addEventListener('pointerdown',e=>{pointers.set(e.pointerId,[e.clientX,e.clientY]);down=[e.clientX,e.clientY];if(pointers.size===2){const pair=[...pointers.values()];pinch=Math.hypot(pair[0][0]-pair[1][0],pair[0][1]-pair[1][1]);}canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener('pointermove',e=>{
    if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,[e.clientX,e.clientY]);if(pointers.size===2){const pair=[...pointers.values()],distance=Math.hypot(pair[0][0]-pair[1][0],pair[0][1]-pair[1][1]);if(pinch){zoom=Math.max(.8,Math.min(40,zoom*distance/pinch));draw();}pinch=distance;return;}
    if(!down)return;
    lon-=(e.clientX-down[0])*.6;lat=Math.max(-75,Math.min(75,lat+(e.clientY-down[1])*.4));
    down=[e.clientX,e.clientY];draw();
  });
  for(const name of ['pointerup','pointercancel'])canvas.addEventListener(name,e=>{pointers.delete(e.pointerId);pinch=null;down=null;save();});
  canvas.addEventListener('wheel',e=>{
    if(!e.ctrlKey)return;
    e.preventDefault();zoom=Math.max(.8,Math.min(40,zoom-e.deltaY*.01));draw();save();
  },{passive:false});
  currentObserver=new ResizeObserver(draw);
  currentObserver.observe(canvas);draw();
}
