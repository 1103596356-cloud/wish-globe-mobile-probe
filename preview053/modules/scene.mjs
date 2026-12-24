import {bindControl,disableControl,annotateInput} from './interaction.mjs';
import {applyMobileLayout} from './mobile-layout.mjs';
import {applyRepresentativeLayout} from './representative-layout.mjs';
const NS='http://www.w3.org/2000/svg';
const textProperties=['fontFamily','fontWeight','fontSize','lineHeight','letterSpacing','color','textAlign','textTransform','textDecoration'];
const hiddenSystemLayers=/^(System \/ (Status Bar|Home Indicator)|Status Bar|Home Indicator)$/i;
const cssColor=(value,alpha=1)=>'rgba('+['r','g','b'].map(key=>Math.round((value[key]||0)*255)).join(',')+','+((value.a??1)*alpha)+')';
const paintColor=paint=>paint?.color?cssColor(paint.color,(paint.opacity??1)):null;
function family(font){
  const original=font?.family||'Inter';
  if(['Songti SC','Georgia','STSong'].includes(original))return '"Noto Serif SC",serif';
  if(['PingFang SC'].includes(original))return '"Noto Sans SC",sans-serif';
  return JSON.stringify(original)+(['Noto Serif SC'].includes(original)?',serif':',sans-serif');
}
function fills(style,text=false,bounds=null){
  const paints=style.fills?.filter(p=>p.visible!==false)||[];
  const layers=[];
  for(const p of [...paints].reverse()){
    if(p.type==='SOLID'){
      const color=paintColor(p);
      if(text)return {color};
      layers.push('linear-gradient('+color+','+color+')');
    }
    if(p.type==='GRADIENT_RADIAL'&&p.gradientStops){
      const [[a,c,e],[b,d,f]]=p.gradientTransform||[[1,0,0],[0,1,0]],det=a*d-b*c;
      if(det){const ia=d/det,ic=-c/det,ib=-b/det,id=a/det,tx=-(ia*e+ic*f),ty=-(ib*e+id*f);const cx=ia*.5+ic*.5+tx,cy=ib*.5+id*.5+ty,rx=.5*Math.hypot(ia,ic),ry=.5*Math.hypot(ib,id);layers.push('radial-gradient(ellipse '+rx*100+'% '+ry*100+'% at '+cx*100+'% '+cy*100+'%,'+p.gradientStops.map(s=>cssColor(s.color,p.opacity??1)+' '+s.position*100+'%').join(',')+')');}
    }
    if(p.type==='GRADIENT_LINEAR'&&p.gradientStops){
      const [a,c]=p.gradientTransform?.[0]||[0,1,0];
      const width=bounds?.[2]||1,height=bounds?.[3]||1;
      const angle=Math.atan2(a/width,-c/height)*180/Math.PI;
      layers.push('linear-gradient('+angle+'deg,'+p.gradientStops.map(s=>cssColor(s.color,p.opacity??1)+' '+s.position*100+'%').join(',')+')');
    }
  }
  return text?{}:layers.length?{backgroundImage:layers.join(',')}:{};
}
function effectStyles(effects=[]){
  const out={},shadow=[];
  for(const effect of effects){
    if(effect.visible===false)continue;
    const type=effect.type;
    if(type==='BACKGROUND_BLUR'){out.backdropFilter='blur('+effect.radius/2+'px)';out.webkitBackdropFilter=out.backdropFilter;}
    if(type==='LAYER_BLUR')out.filter='blur('+effect.radius/2+'px)';
    if(type==='DROP_SHADOW'||type==='INNER_SHADOW'){
      shadow.push((type==='INNER_SHADOW'?'inset ':'')+(effect.offset?.x||0)+'px '+(effect.offset?.y||0)+'px '+effect.radius+'px '+(effect.spread||0)+'px '+cssColor(effect.color));
    }
  }
  if(shadow.length)out.boxShadow=shadow.join(',');
  return out;
}
function fontStyle(style){
  const size=style.fontSize||14;
  let tracking=style.letterSpacing?.value||0;
  if(style.letterSpacing?.unit==='PERCENT')tracking=tracking*size/100;
  const weight=style.fontWeight||style.fontName?.variationSettings?.wght||
    ({Regular:400,Medium:500,'Semi Bold':600,Bold:700}[style.fontName?.style]||400);
  return {
    fontFamily:family(style.fontName),fontWeight:weight,fontSize:size+'px',
    lineHeight:style.lineHeight?.unit==='PIXELS'?style.lineHeight.value+'px':style.lineHeight?.unit==='PERCENT'?style.lineHeight.value+'%':'normal',
    letterSpacing:tracking+'px',textAlign:style.textAlignHorizontal?.toLowerCase()||'left',
    textTransform:style.textCase==='UPPER'?'uppercase':style.textCase==='LOWER'?'lowercase':'none',
    textDecoration:style.textDecoration==='UNDERLINE'?'underline':style.textDecoration==='STRIKETHROUGH'?'line-through':'none',
    ...fills(style,true)
  };
}
function applyStyle(el,style,node){
  const out={opacity:style.opacity??1,...fills(node.type==='TEXT'||node.vectorPaths?{}:style,false,node.bounds),...effectStyles(style.effects)};
  // Painted decorations stay transparent to hit testing; explicit controls and modal surfaces own pointers.
  if(/^(Dialog \/|Sheet \/)/.test(node.name)&&!node.name.includes('Handle'))out.pointerEvents='auto';
  const stroke=style.strokes?.find(p=>p.visible!==false);
  if(stroke?.type==='SOLID'&&!node.vectorPaths){
    el.classList.add('native-border');el.style.setProperty('--native-stroke',paintColor(stroke));el.style.setProperty('--native-edges',(node.edges||Array(4).fill(style.strokeWeight??1)).map(n=>n+'px').join(' '));
    if(style.strokeAlign==='OUTSIDE'){el.style.setProperty('--native-inset','-'+(style.strokeWeight??1)+'px');}
  }
  const radius=style.cornerRadius??0;
  out.borderRadius=[style.topLeftRadius??radius,style.topRightRadius??radius,style.bottomRightRadius??radius,style.bottomLeftRadius??radius].map(n=>n+'px').join(' ');
  if(style.clipsContent)out.overflow='hidden';
  if(node.type==='ELLIPSE')out.borderRadius='50%';
  if(node.type==='TEXT'){Object.assign(out,fontStyle(style));if(style.textAutoResize==='WIDTH_AND_HEIGHT')out.whiteSpace='pre';}
  if(node.transform)out.transform='matrix('+node.transform.join(',')+',0,0)';else if(node.rotation)out.transform='rotate('+(-node.rotation)+'deg)';
  for(const [key,val] of Object.entries(out))if(val!==undefined)el.style[key]=val;
}
function vector(node,style){
  const root=document.createElementNS(NS,'svg');
  root.classList.add('design-vector');
  root.setAttribute('viewBox','0 0 '+node.bounds[2]+' '+node.bounds[3]);
  for(const vector of node.vectorPaths||[]){
    const path=document.createElementNS(NS,'path');
    path.setAttribute('d',vector.data);
    path.setAttribute('fill-rule',vector.windingRule==='EVENODD'?'evenodd':'nonzero');
    path.setAttribute('fill',paintColor(style.fills?.find(p=>p.visible!==false))||'none');
    const stroke=style.strokes?.find(p=>p.visible!==false);
    if(stroke){path.setAttribute('stroke',paintColor(stroke)||'none');path.setAttribute('stroke-width',style.strokeWeight??1);}
    root.append(path);
  }
  return root;
}
function sceneElement(node,style){
  if(node.type==='VECTOR'||node.type==='BOOLEAN_OPERATION'&&node.vectorPaths)return vector(node,style);
  const el=document.createElement('div');
  if(node.type==='TEXT'){
    el.classList.add('design-text');
    if(node.ranges){
      for(const range of node.ranges){
        const span=document.createElement('span');
        span.textContent=range.characters;Object.assign(span.style,fontStyle({...style,...range}));el.append(span);
      }
    }else el.textContent=node.text;
  }
  return el;
}

/** Render the frozen native hierarchy. Business modules bind real fields and actions to its node IDs. */
export function renderScene(host,model,{production=true,assetManifest={},omitSystem=true,append=false}={}){
  const owner=host.closest('.scene')?._designView;
  const scene=document.createElement('section');
  scene.className='scene';scene.dataset.frame=model.node;
  const fullScreen=host.id==='app'&&model.height>=800;
  const root=model.nodes[0];
  const elements=new Map([[root.id,scene]]),models=new Map(model.nodes.map(n=>[n.id,n]));
  const omitted=new Set();
  const images=[],lifetime=new AbortController();
  applyStyle(scene,model.styles[root.style],{...root,rotation:0});
  for(const node of model.nodes.slice(1)){
    if(omitted.has(node.parent)||omitSystem&&hiddenSystemLayers.test(node.name)){
      omitted.add(node.id);continue;
    }
    const style=model.styles[node.style],parent=elements.get(node.parent);
    if(!parent)continue;
    const element=sceneElement(node,style);element.classList.add('design-layer');
    element.dataset.node=node.id;element.dataset.layer=node.name;
    const [x,y,width,height]=node.bounds;
    Object.assign(element.style,{left:x+'px',top:y+'px',width:width+'px',height:height+'px'});
    applyStyle(element,style,node);
    const image=style.fills?.find(p=>p.type==='IMAGE'&&p.visible!==false);
    if(image){
      element.dataset.imageHash=image.imageHash;
      const asset=assetManifest[node.id]||assetManifest[image.imageHash];const src=typeof asset==='string'?asset:asset?.src;
      if(src){
        const img=document.createElement('img');img.className='design-image';img.alt='';img.src=src;
        if(asset?.original&&image.scaleMode==='CROP'&&image.imageTransform){const [[a,c,e],[b,d,f]]=image.imageTransform;if(!b&&!c&&a&&d){Object.assign(img.style,{position:'absolute',objectFit:'fill',width:100/a+'%',height:100/d+'%',left:-e/a*100+'%',top:-f/d*100+'%'});element.style.overflow='hidden';}}
        element.append(img);images.push(img);
      }
    }
    if(production&&node.name==='Container'&&x===0&&y>80&&width===390&&height>300&&height<800){element.classList.add('design-scroll');element.dataset.coordinateScroll='';element.style.overflowY='auto';}
    parent.append(element);elements.set(node.id,element);
  }
  if(append)host.append(scene);else host.replaceChildren(scene);
  function resize(){
    const viewportWidth=host.clientWidth||model.width;
    const viewportHeight=fullScreen?host.clientHeight||window.innerHeight:model.height;
    // Fixed edges follow native constraints. Interior paper proportions remain those of the frozen design.
    scene.style.minHeight=viewportHeight+'px';
    for(const node of model.nodes.slice(1)){
      const element=elements.get(node.id);if(!element)continue;
      const parentModel=models.get(node.parent),parent=elements.get(node.parent);
      if(!parentModel||!parent)continue;
      const parentWidth=node.parent===root.id?viewportWidth:parent.classList.contains('mobile-flow')?parent.clientWidth:parseFloat(parent.style.width)||parent.clientWidth;
      const parentHeight=node.parent===root.id?viewportHeight:parent.classList.contains('mobile-flow')?parent.clientHeight:parseFloat(parent.style.height)||parent.clientHeight;
      const deltaX=parentWidth-parentModel.bounds[2],deltaY=parentHeight-parentModel.bounds[3];
      const [x,y,width,height]=node.bounds;
      const constraints=model.styles[node.style].constraints||{};
      let left=x,top=y,w=width,h=height;
      const horizontal=constraints.horizontal||'MIN',vertical=constraints.vertical||'MIN';
      if(horizontal==='MAX')left+=deltaX;
      if(horizontal==='CENTER')left+=deltaX/2;
      if(horizontal==='STRETCH')w+=deltaX;
      if(horizontal==='SCALE'){left=x*parentWidth/parentModel.bounds[2];w=width*parentWidth/parentModel.bounds[2];}
      if(vertical==='MAX')top+=deltaY;
      if(vertical==='CENTER')top+=deltaY/2;
      if(vertical==='STRETCH')h+=deltaY;
      if(vertical==='SCALE'){top=y*parentHeight/parentModel.bounds[3];h=height*parentHeight/parentModel.bounds[3];}
      if(width===parentModel.bounds[2]&&x===0)w=parentWidth;
      if(height===parentModel.bounds[3]&&y===0)h=parentHeight;
      if(horizontal==='MIN'&&deltaX!==0&&viewportWidth!==model.width){const right=parentModel.bounds[2]-x-width;if(x>parentModel.bounds[2]/2&&right>=0&&right<=32&&width<150)left+=deltaX;else if(deltaX<0&&x+width>parentWidth)w=Math.max(0,parentWidth-x-Math.max(0,right));}
      if(parentModel.bounds[2]===390&&width>=300&&width<390&&horizontal==='MIN'&&deltaX>0)w=width+deltaX;
      if(production&&vertical==='MIN'&&deltaY!==0&&parentModel.bounds[3]>=800){const bottom=parentModel.bounds[3]-y-height;if((bottom>=0&&bottom<=1&&y>0)||(y>parentModel.bounds[3]*.7&&bottom>=0&&bottom<=40))top+=deltaY;else if(y>80&&height>300&&height<parentModel.bounds[3]&&bottom<=150)h+=deltaY;}
      if(production&&deltaY!==0&&/^Dialog \/ /.test(node.name)&&height<800&&y>0){top=Math.max(20,Math.min(viewportHeight-Math.min(height,viewportHeight-40)-20,y+deltaY/2));h=Math.min(height,viewportHeight-40);element.style.overflowY='auto';}
      if(deltaX!==0){const parentStyle=model.styles[parentModel.style],ownStyle=model.styles[node.style];if(ownStyle.layoutPositioning!=='ABSOLUTE'){
        if(parentStyle.layoutMode==='HORIZONTAL'){
          if(parentStyle.primaryAxisAlignItems==='CENTER')left=x+deltaX/2;
          if(parentStyle.primaryAxisAlignItems==='MAX')left=x+deltaX;
          if(parentStyle.primaryAxisAlignItems==='SPACE_BETWEEN'){const siblings=model.nodes.filter(n=>n.parent===node.parent&&model.styles[n.style].layoutPositioning!=='ABSOLUTE'),index=siblings.findIndex(n=>n.id===node.id);if(siblings.length>1)left=x+deltaX*index/(siblings.length-1);}
        }
        if(parentStyle.layoutMode==='VERTICAL'&&parentStyle.counterAxisAlignItems==='CENTER')left=x+deltaX/2;
        if(parentStyle.layoutMode==='VERTICAL'&&parentStyle.counterAxisAlignItems==='MAX')left=x+deltaX;
        if(ownStyle.layoutSizingHorizontal==='FILL')w=width+deltaX;
      }}
      if(node.type==='TEXT'&&(model.styles[node.style].fontSize||0)>=23&&model.styles[node.style].textAutoResize==='WIDTH_AND_HEIGHT'){const ratio=Math.min(1,viewportWidth/model.width);element.style.fontSize=model.styles[node.style].fontSize*ratio+'px';}
      Object.assign(element.style,{left:left+'px',top:top+'px',width:Math.max(0,w)+'px',height:Math.max(0,h)+'px'});
    }
  }
  const observer=new ResizeObserver(resize);observer.observe(host);resize();
  const result={
    scene,elements,models,images,resize,children:[],signal:lifetime.signal,dismissModal:null,
    destroy(){lifetime.abort();for(const child of this.children)child.destroy();this.children=[];observer.disconnect();scene.remove();},
    text(id,value){const element=elements.get(id);if(element)element.textContent=value??'';},
    on(id,handler,label){const element=elements.get(id);if(element&&!element.dataset.node)element.dataset.figmaControl=id;bindControl(element,handler,{label});},
    disable(id,reason){disableControl(elements.get(id),reason);},
    input(id,{value='',multiline=false,placeholder='',onInput=()=>{}}={}){
      const element=elements.get(id);if(!element)return;
      const input=document.createElement(multiline?'textarea':'input');
      input.className='design-input';input.value=value;input.placeholder=placeholder;
      for(const property of textProperties)input.style[property]=element.style[property];
      input.addEventListener('input',()=>onInput(input.value));
      annotateInput(input,id);element.replaceChildren(input);return input;
    }
  };
  if(production){applyRepresentativeLayout(scene);if(fullScreen){applyMobileLayout(scene,models);resize();}}
  scene._designView=result;owner?.children.push(result);return result;
}
