export function tag(name,classes='',...children){
  const element=document.createElement(name);
  if(classes)element.className=classes;
  element.append(...children.filter(child=>child!=null));
  return element;
}
function button(classes,label,action,content=label){
  const control=tag('button',classes,content);
  control.type='button';control.setAttribute('aria-label',label);
  control.addEventListener('click',action);
  return control;
}
function icon(asset,classes=''){
  const img=tag('img',classes);
  img.src='./assets/'+asset;img.alt='';return img;
}
export function primary(label,action,secondary=false){
  return button('primary'+(secondary?' secondary':''),label,action,tag('span','cta-label',label,tag('span','arrow','↗')));
}
function screenHeader(actions,unread){
  const mail=button('icon-control','我的信箱',actions.mail,tag('span','mail-icon',icon('mail.svg'),unread?tag('span','unread-dot'):null));
  const back=button('icon-control back','返回',actions.back,'‹');
  return tag('header','screen-header',back,tag('span','eyebrow','EXPLORE / 001'),mail);
}
function shell(header,content,footer,classes=''){
  const body=tag('div','scroll-content',content);body.tabIndex=0;body.setAttribute('aria-label','页面内容');
  return tag('section','screen '+classes,header,body,tag('footer','sticky-actions',...footer));
}
const formatDate=date=>date.replaceAll('-','.');
const ordinal=(index,length)=>String(index+1).padStart(2,'0')+' / '+String(length).padStart(2,'0');

function photoNode(photo,slides,{role='image',cycle}={}){
  const slot=tag('div','photo-slot');
  if(photo){
    slot.dataset.photoId=photo.id;
    slot.dataset.photoUrl=photo.url;
    slot.dataset.photoRole=role;
    const img=tag('img');img.alt='回柬照片';img.decoding='async';img.draggable=false;slot.prepend(img);
  }
  if(slides){
    const {index,length}=slides;
    let badge;
    if(length>1)badge=button('photo-badge','下一张照片',cycle,ordinal(index,length));
    else badge=tag('span','photo-badge',ordinal(index,length));
    slot.append(badge);
  }
  return slot;
}
export function postcard(reply,index=0,{cycle,kind='detail'}={}){
  const photo=reply.media[index];
  const frame=tag('figure','postcard postcard-'+kind);
  const actor=tag('div','paper-actor');
  const caption=tag('figcaption','photo-caption',tag('time','',formatDate(reply.date)),tag('span','','FROM '+reply.sender));
  const photoSlot=photoNode(photo,kind==='detail'&&photo?{index,length:reply.media.length}:null,{cycle});
  const surface=tag('div','paper-surface',photoSlot,caption,tag('span','paper-light left'),tag('span','paper-light right'));
  actor.append(tag('span','paper-shadow'),surface);frame.append(actor);
  if(photo)surface.dataset.paperPhotoId=photo.id;
  if(!photo)photoSlot.classList.add('missing');
  return frame;
}
function intro(mail){
  const eye=mail?'A PLACE FOR YOUR LETTERS':'FROM SOMEWHERE ON EARTH';
  const title=mail?'我的记录':'远方的回声';
  return tag('section','intro',
    tag('p','eyebrow',eye),tag('h1','',title),
    tag('p','intro-body',mail?'寄往远方的心愿，以及世界寄回的消息。':'同一个地方，不同的人，不同的时刻。'));
}
function gallery(replies,active,actions){
  const list=tag('div','gallery-track');
  for(const reply of replies){
    const photo=reply.media[0];
    const thumb=button('gallery-thumb','查看回柬 '+reply.title,()=>actions.detail(reply.id,'switch'),photoNode(photo,null,{role:'thumb'}));
    if(reply.id===active.id)thumb.setAttribute('aria-current','true');
    list.append(thumb);
  }
  return tag('section','gallery',tag('div','gallery-heading',tag('h2','','后来经过的人'),tag('span','','共 '+replies.length+' 封')),list);
}
export function detailScreen(reply,related,index,actions,{unread,thanks}){
  const article=tag('article','detail',
    intro(false),
    postcard(reply,index,{cycle:actions.cycle}),
    tag('div','letter-meta',tag('span','eyebrow','A LETTER RETURNED'),tag('time','',formatDate(reply.date))),
    reply.title?tag('h2','letter-title',reply.title):null,
    reply.body?tag('p','letter-body',reply.body):null,
    button('sender','看看回应你的人',actions.boundary,
      tag('span','sender-inner',tag('span','avatar',reply.avatar),tag('span','sender-copy',tag('span','',reply.sender),tag('small','',reply.region)))),
    gallery(related,reply,actions)
  );
  const footer=[primary('看看我的地球',actions.boundary)];
  if(thanks)footer.unshift(button('thanks','已感谢',actions.boundary,icon('thanks.svg')));
  return shell(screenHeader(actions,unread),article,footer,'detail-screen');
}
function mailCard(reply,index,unread,actions){
  const card=button('mail-card','打开 '+reply.title,()=>actions.detail(reply.id,'match'),tag('span','mail-card-title',reply.wishText||reply.title));
  card.dataset.recordId=reply.id;
  card.prepend(photoNode(reply.media[0],null,{role:'cover'}),tag('span','mail-card-wash'));
  card.append(tag('span','mail-card-top',String(index+1).padStart(2,'0')+' / '+(reply.region?.startsWith('意大利')?'ITALY':'JAPAN')),
    tag('span','mail-card-bottom',tag('span','',reply.region),tag('span','',unread?'有新的回应　›':'查看回应　›')));
  if(unread)card.append(tag('span','count-badge',String(unread)));
  return card;
}
export function mailboxScreen(replies,tab,actions,readIds){
  const unread=replies.filter(reply=>!readIds.has(reply.id)).length;
  const tabs=tag('nav','mail-tabs');tabs.setAttribute('aria-label','信箱标签');
  for(const [value,label] of [['sent','我寄出的'],['received','我收到的'],['replied','我回应的']]){
    const tabButton=button('mail-tab',label,()=>actions.tab(value),tag('span','',label,value==='received'&&unread?tag('span','tab-dot'):null));
    tabButton.setAttribute('aria-current',String(tab===value));tabs.append(tabButton);
  }
  const visible=tab==='received'?replies:[];
  const content=tag('div','mail-content',intro(true),tabs);
  if(visible.length){
    const strip=tag('div','mail-strip');strip.tabIndex=0;strip.setAttribute('aria-label','回柬卡片');
    for(const [index,reply] of visible.entries())strip.append(mailCard(reply,index,readIds.has(reply.id)?0:1,actions));
    content.append(tag('div','mail-summary',tag('p','eyebrow','MY WISHES / 依寄出时间'),tag('span','','共 '+visible.length+' 封')),
      tag('section','mail-intro',tag('h2','','远方的回声'),tag('p','','每一封愿望，都留着最初的文字。')),strip);
  }else{
    content.append(tag('section','mail-empty',icon('empty.svg'),
      tag('h2','','还没有收到远方的回信。'),tag('p','','可以从地球上看别人的回信。'),
      button('empty-action','去看看地球',actions.boundary,'去看看地球 ↗')));
  }
  const footer=visible.length?[primary('回到世界',actions.reminder,true),primary('查看我的地球',actions.boundary)]:[primary('查看我的地球',actions.boundary)];
  return shell(screenHeader(actions,unread>0),content,footer,'mail-screen');
}
export function reminderScreen(reply,actions){
  const backdrop=tag('div','reminder-underlay',
    tag('div','underlay-header',tag('div','brand','某刻 · MOWINK'),tag('span','mail-icon',icon('mail.svg'))),
    tag('div','underlay-search',icon('search.svg'),'搜索国家、城市或地区'),
    tag('div','underlay-region',tag('span','eyebrow','WORLD / 001'),icon('near.svg')),
    tag('div','underlay-footer',tag('span','','替远方的人看看此时此刻。'),tag('div','primary','寄出我的愿望'))
  );
  backdrop.inert=true;
  const layer=tag('div','reminder-layer');
  const modal=tag('section','reminder-dialog',
    tag('p','eyebrow','A LETTER FOR YOU / 001'),tag('h1','','有人回应了你的愿望！'),
    postcard(reply,0,{kind:'reminder'}),tag('p','reminder-copy','你寄往'+reply.region+'的愿望，收到了一封新的回柬。'),
    primary('打开这封回柬',()=>actions.detail(reply.id,'received')));
  modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-label','收到回柬提醒');
  modal.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();actions.mail();}
    if(event.key==='Tab'){event.preventDefault();modal.querySelector('button').focus();}
  });
  layer.append(button('reminder-dismiss','暂时关闭提醒',actions.mail,''),modal);
  return tag('section','screen reminder-screen',backdrop,layer);
}
