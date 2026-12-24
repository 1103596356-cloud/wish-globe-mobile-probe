const layer = name => '[data-layer="'+name+'"]';
const byName = (element,name) => element?.querySelector(layer(name));
const direct = (element,name) => [...element?.children||[]].find(child=>child.dataset.layer===name);
const system = name => name?.startsWith('System /');
const set = (item,name,value) => item.style.setProperty(name,value+'px');

export function installViewport(app){
  const viewport=window.visualViewport;
  let frame=0;
  function update(){
    frame=0;
    const height=viewport?.scale===1?viewport.height:window.innerHeight;
    app.style.setProperty('--app-height',Math.round(height)+'px');
    const top=viewport?.scale===1?viewport.offsetTop:0;
    document.documentElement.style.setProperty('--app-offset',Math.round(top)+'px');
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(update);}
  viewport?.addEventListener('resize',schedule,{passive:true});
  viewport?.addEventListener('scroll',schedule,{passive:true});
  window.addEventListener('resize',schedule,{passive:true});
  update();
}

function flow(element,{left=0,right=0,gap=0,min=0}={}){
  element.classList.add('mobile-flow');
  for(const [name,value] of Object.entries({left,right,gap,min}))set(element,'--flow-'+name,value);
}

// A vertical Figma group contributes spacing and minimum sizes. The browser
// sizes its rows from actual text, form controls, and the parent's content box.
function sequence(parent,models,{children=[...parent.children],bottom=true,deep=false}={}){
  const model=models.get(parent.dataset.node);
  const width=model?.bounds[2]||390;
  parent.classList.add('mobile-sequence');
  let previousEnd=0;
  for(const child of children){
    const node=models.get(child.dataset.node);
    if(!node||system(node.name))continue;
    const [x,y,w,h]=node.bounds;
    flow(child,{left:Math.max(0,x),right:node.type==='TEXT'?0:Math.max(0,width-x-w),gap:Math.max(0,y)-previousEnd,min:h});
    previousEnd=Math.max(0,y)+h;
    if(!deep||node.type==='TEXT'||child.matches(layer('Header / Screen Navigation'))||child.matches('[data-image-hash]'))continue;
    const items=[...child.children].filter(el=>models.has(el.dataset.node));
    if(!items.length||/^Button|^Row|^Field|Postcard|Navigation/.test(node.name))continue;
    const vertical=items.every((item,i)=>{
      const [,y,,h]=models.get(item.dataset.node).bounds;
      return i===items.length-1||models.get(items[i+1].dataset.node).bounds[1]>=y+h-1;
    });
    if(vertical)sequence(child,models,{bottom:true,deep:true});
  }
  if(bottom&&model)set(parent,'--sequence-bottom',Math.max(0,model.bounds[3]-previousEnd));
}

function shell(scene,host,header,content,footer,{top,headerHeight,footerHeight=0}){
  scene.classList.add('mobile-screen');
  const container=document.createElement('div');
  container.className='mobile-shell';
  const masthead=document.createElement('div');
  masthead.className='mobile-masthead';
  set(masthead,'--header-height',headerHeight);
  if(header){header.classList.add('mobile-screen-header');masthead.append(header);}
  const scroller=document.createElement('div');
  scroller.className='mobile-scroll';
  set(scroller,'--scroll-top',Math.max(0,top-headerHeight));
  scroller.append(content);container.append(masthead,scroller);
  if(footer){
    footer.classList.add('mobile-footer');set(footer,'--footer-height',footerHeight);
    container.append(footer);
  }
  host.append(container);
  return scroller;
}

function formLayout(scene,section,models){
  const field=byName(section,section.dataset.layer.includes('回柬')?'Field / Reply Textarea':'Field / Wish Textarea');
  if(!field)return;
  const content=[...section.children].find(child=>child.contains(field));
  const footer=[...section.children].find(child=>child!==content&&byName(child,'Button / Primary'));
  const header=byName(scene,'Header / Screen Navigation');
  if(!content||!footer||!header)return;
  for(const control of section.parentElement.parentElement.querySelectorAll('[data-layer="Button / Save Draft"]')){
    if(!section.contains(control))header.append(control);
  }
  const [,top]=models.get(content.dataset.node).bounds;
  const footerHeight=models.get(footer.dataset.node).bounds[3];
  shell(scene,section,header,content,footer,{top,headerHeight:models.get(header.dataset.node).bounds[3],footerHeight});
  sequence(content,models,{bottom:false,deep:true});
  // Field wrappers are authored as separate labeled rows. Keep the approved
  // visibility control in the same flow as the reply textarea.
  if(section.dataset.layer.includes('回柬')){
    field.parentElement.classList.add('mobile-reply-fields');
    flow(field,{min:models.get(field.dataset.node).bounds[3]});
    const title=[...content.querySelectorAll('.design-text')].find(e=>e.textContent.startsWith('回应愿望 '));
    if(title){
      title.classList.add('mobile-text');
      const group=title.closest('.mobile-flow');
      group?.classList.add('mobile-text-group');
    }
  }
  for(const element of content.querySelectorAll(layer('Row / Wish Setting')+','+layer('Row / Wish Location'))){
    layoutValueRow(element);
  }
}

export function layoutValueRow(element){
  const label=byName(element,'label')||byName(element,'location');
  const text=byName(element,'value');
  const arrow=[...element.querySelectorAll('.design-text')].find(e=>e.textContent.trim()==='›');
  if(!label||!arrow)return;
  element.classList.add('mobile-value-row');
  const pin=byName(element,'Icon / Pin');
  if(pin){
    element.classList.add('mobile-location-row');
    pin.classList.add('mobile-value-part');
    element.append(pin,label,arrow);
  }else if(text&&text!==label)element.append(label,text,arrow);
  else element.append(label,arrow);
  for(const item of [label,text,arrow].filter(Boolean))item.classList.add('mobile-value-part');
  if(text&&text!==label)text.classList.add('mobile-value');
  arrow.classList.add('mobile-chevron');
}

function albumLayout(scene,album,models){
  const header=direct(album,'Header / Screen Navigation')||byName(scene,'Header / Screen Navigation');
  const children=[...album.children].filter(child=>child!==header);
  const photo=children.find(item=>item.dataset.layer?.startsWith('回柬主照片'));
  if(!header||!photo)return;
  const sticky=byName(scene,'Sticky Navigation / Surface');
  const footer=[...children,...scene.children].find(e=>{
    const model=models.get(e.dataset.node);
    return model?.bounds[1]===739&&byName(e,'Button / Primary');
  });
  const heading=children.find(e=>byName(e,'Heading 1'));
  // G01–G03 are framed further down the album. The route starts from the
  // actual heading and restores any saved scroll after visiting a card.
  const first=models.get(heading?.dataset.node);
  const headerHeight=models.get(header.dataset.node).bounds[3];
  const top=Math.max(headerHeight,first?.bounds[1]||0);
  const scroll=shell(scene,album.parentElement,header,album,footer,{top,headerHeight,footerHeight:footer?models.get(footer.dataset.node).bounds[3]:0});
  scroll.dataset.historyScroll='album';
  if(sticky){sticky.classList.add('mobile-header-surface');header.before(sticky);}
  album.classList.add('mobile-album');
  // Ignore the authoring offset baked into the scrolled frame. All other
  // authored distances remain relative to the previous section.
  const albumItems=children.filter(e=>e!==footer&&models.get(e.dataset.node));
  for(const [index,item] of albumItems.entries()){
    const [x,y,width,height]=models.get(item.dataset.node).bounds;
    const prev=index?models.get(albumItems[index-1].dataset.node).bounds:null;
    flow(item,{left:x,right:Math.max(0,390-x-width),gap:prev?Math.max(0,y-prev[1]-prev[3]):0,min:height});
    if(item!==photo)sequence(item,models,{deep:true});
  }
  photo.classList.add('mobile-album-photo');
  const article=byName(photo,'Article:transform');
  if(article)article.classList.add('mobile-photo-article');
  const imageSurface=byName(photo,'Card / Postcard Surface')||byName(photo,'Postcard / Surface');
  if(imageSurface)imageSurface.classList.add('mobile-photo-surface');
}

function searchLayout(scene,models){
  const section=byName(scene,'Section - 搜索地点')||byName(scene,'Section - 选择城市');
  const search=byName(section,'Field / Search Expanded');
  if(!section||!search)return;
  const heading=[...section.children].find(child=>byName(child,'Heading 1'));
  const list=section.querySelector('.flow-search-list');
  const header=byName(section,'Header / Screen Navigation');
  if(!heading||!list||!header)return;
  const content=document.createElement('div');content.className='mobile-search';
  for(const item of [heading,search,list])content.append(item);
  shell(scene,section,header,content,null,{top:132,headerHeight:119});
  for(const [item,gap] of [[heading,0],[search,13.5],[list,28]]){
    const height=models.get(item.dataset.node).bounds[3];
    flow(item,{gap,min:item===list?0:height});
  }
  heading.classList.add('mobile-search-heading');
  list.firstElementChild?.classList.add('mobile-results-count');
}

function mailboxLayout(scene,models){
  const content=scene.querySelector('.flow-mail-container');
  if(!content)return;
  const actions=[...scene.children].filter(item=>/^(Button \/ (Primary|Secondary Navigation)|Container)$/.test(item.dataset.layer||'')&&item!==content);
  if(!actions.length)return;
  const footer=document.createElement('div');footer.className='mobile-mail-footer';
  for(const item of actions.sort((a,b)=>(models.get(a.dataset.node)?.bounds[1]||0)-(models.get(b.dataset.node)?.bounds[1]||0))){
    if(item.dataset.layer==='Container')item.classList.add('mobile-mail-footer-surface');
    else item.classList.add('mobile-mail-action');
    footer.append(item);
  }
  scene.classList.add('mobile-mailbox');
  scene.append(footer);
}

function draftsLayout(scene,models){
  const header=direct(scene,'Header / Screen Navigation');
  const intro=direct(scene,'Mailbox / Intro');
  const list=direct(scene,'Drafts / Horizontal List');
  const empty=direct(scene,'Empty State / Mailbox');
  if(!header||!intro||!(list||empty))return;
  const footerButton=direct(scene,'Button / Primary');
  const footer=footerButton?document.createElement('div'):null;
  if(footer){footer.className='mobile-draft-footer';footer.append(footerButton);}
  const flowContent=document.createElement('div');flowContent.className='mobile-drafts';
  const items=[intro,direct(scene,'Mailbox / List Metadata'),list||empty,direct(scene,'List / Hint')].filter(Boolean);
  const previous=list||empty;
  const mount=document.createElement('div');mount.className='mobile-draft-mount';previous.before(mount);
  flowContent.append(...items);
  const top=models.get(intro.dataset.node).bounds[1];
  const scroll=shell(scene,mount,header,flowContent,footer,{top,headerHeight:65,footerHeight:84});
  scroll.dataset.historyScroll='drafts';
  let end=top;
  for(const item of items){
    const [x,y,width,height]=models.get(item.dataset.node).bounds;
    flow(item,{left:x,right:Math.max(0,390-x-width),gap:Math.max(0,y-end),min:height});
    end=y+height;
  }
}

function compactDialogs(scene,models){
  for(const dialog of scene.querySelectorAll('[data-layer^="Dialog /"]')){
    const node=models.get(dialog.dataset.node);
    if(!node||node.bounds[2]>=390||node.bounds[3]<150||dialog.classList.contains('flow-confirm-dialog'))continue;
    dialog.classList.add('mobile-scroll-dialog');
    set(dialog,'--dialog-width',node.bounds[2]);
    set(dialog,'--dialog-height',node.bounds[3]);
    sequence(dialog,models,{deep:true});
  }
}

export function applyMobileLayout(scene,models){
  const editor=byName(scene,'Section - 寄出愿望之柬')||byName(scene,'Section - 写一封回柬');
  const album=byName(scene,'Section - 回柬相册');
  for(const layer of scene.querySelectorAll('[data-coordinate-scroll]')){
    if(!editor&&!album&&!scene.querySelector('.flow-search-list'))break;
    layer.classList.remove('design-scroll');layer.style.overflowY='';
  }
  if(editor)formLayout(scene,editor,models);
  else if(album)albumLayout(scene,album,models);
  else if(scene.querySelector('.flow-search-list'))searchLayout(scene,models);
  else if(scene.classList.contains('flow-mail-screen'))mailboxLayout(scene,models);
  else if(scene.dataset.frame.startsWith('1059:')||scene.dataset.frame==='1060:2312')draftsLayout(scene,models);
  compactDialogs(scene,models);
}
