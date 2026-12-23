import {runtime,draw,model,read,send,update,remove,editing,navigate,back,summary,regionPath,date,imageNodes,photo,api,caption,markRead,errorText,work,feedback} from './runtime.mjs';
import {nativeChoices} from './choices.mjs';
import {cardStrip} from './records.mjs';
import {renderScene} from './scene.mjs';
import {replaceNamed,backdrop} from './forms.mjs';
const enc=encodeURIComponent;
export function bindTabs(ui){for(const [tab,text]of Object.entries({sent:'我寄出的',received:'我收到的',replied:'我回应的'}))ui.action([text,tab==='replied'?'我回过的':text],()=>{localStorage.setItem('mowink-review05212-tab:'+runtime.user.id,tab);runtime.dirty=false;navigate({page:'mail',tab},{replace:true});});}
export function wishCards(ui,items,{tab='sent',onOpen}={}){
 for(const n of ui.model.nodes)if(n.type==='TEXT'&&/^共 \d+ 封$/.test(n.text))ui.view.text(n.id,'共 '+items.length+' 封');
 return cardStrip(ui,{match:tab==='sent'?/^Card \/ Wish (Text|Summary)$/:/^Card \/ Wish (Summary|Text)$/,records:items,bind:(card,item,index)=>{
  card.text(n=>['wish','wish-title'].includes(n.name),item.wish_deleted?'原愿望已删除':(tab==='sent'?item.text:item.wish_text)||item.display_title||'');
  card.text(n=>n.name==='location',regionPath(item.region_code));
  card.text(n=>n.name==='date',date(item.first_published_at||item.created_at).slice(5));
  card.text(n=>n.name==='eyebrow',(index+1).toString().padStart(2,'0')+' / '+(item.wish_deleted?'ARCHIVED':'A LETTER'));
  card.text(n=>n.name==='count',String(item.unread_count||0));
  card.text(n=>n.name==='status',tab==='sent'?(item.reply_count?'收到'+item.reply_count+'封回应　›':'等待回应　›'):item.is_recipient?((item.unread_count||!item.read_at)?'有新的回应　›':'查看回应　›'):item.thanked_at?(!item.accepted_at?'收到新感谢　›':'已收下感谢　›'):'已寄出回应　›');
  for(const node of card.nodes)if(card.styles[node.style]?.fills?.some(p=>p.type==='IMAGE')){const element=card.fields.get(node.id);if(!element)continue;for(const old of element.querySelectorAll(':scope > img'))old.remove();if(item.photo_id){const epoch=runtime.epoch;const loading=api.photo('/photos/'+item.photo_id).then(async blob=>{if(epoch!==runtime.epoch||!element.isConnected)return;const url=URL.createObjectURL(blob);ui.view.blobs.add(url);const img=Object.assign(document.createElement('img'),{src:url,className:'design-image',alt:'回柬照片预览'});img.dataset.photoId=item.photo_id;Object.assign(img.style,{position:'absolute',inset:'0',pointerEvents:'none'});element.prepend(img);await img.decode();}).catch(()=>{});if(runtime.routeSource?.scene.querySelector('img[data-photo-id="'+CSS.escape(item.photo_id)+'"]'))ui.view.sharedPhotoPromise=loading;}}
  card.on(()=>false,()=>onOpen?onOpen(item):navigate(tab==='sent'?{page:'own',wish:item.id,source:'mail'}:{page:'letter',reply:item.target_reply||item.id,source:'mail',tab,...(!item.is_recipient&&item.thanked_at&&!item.accepted_at?{overlay:'thanks'}:{})}));
 }});
}
export async function mail(route,epoch){
 await summary();
 const preference=localStorage.getItem('mowink-review05212-tab:'+runtime.user.id);
 const tab=['sent','received','replied'].includes(route.tab)?route.tab:runtime.summary?.received_unread?'received':runtime.summary?.thanks_unread?'replied':preference||'sent';
 const endpoint=tab==='sent'?'/mailbox?tab=sent':'/h5/replies?tab='+tab;
 const first=await read(endpoint+'&limit=20');while(first.meta.next_cursor){const next=await read(endpoint+'&limit=20&cursor='+enc(first.meta.next_cursor));if(epoch!==runtime.epoch)return;first.data.push(...next.data);first.meta=next.meta;}if(epoch!==runtime.epoch)return;
 let frame=tab==='sent'?(first.data.length?'1084:902':'1084:860'):tab==='received'?(first.data.length?(runtime.summary.received_unread?'1084:875':'1092:5032'):'1092:5057'):(first.data.length?(runtime.summary.thanks_unread?'1008:463':'1009:556'):'1092:5072');
 const ui=await draw(frame,{epoch});if(!ui)return;bindTabs(ui);
 if(frame==='1092:5032'||frame==='1084:875'){
  // These boards have only the photo example. Reuse the frozen text card for actual
  // archive records with no retained photo; this avoids displaying a fabricated cover.
  const reference=await model('1084:902');if(epoch!==runtime.epoch)return;
  const seed=reference.nodes.find(node=>node.name==='Card / Wish Text');
  const ids=new Set([seed.id]);for(const node of reference.nodes)if(ids.has(node.parent))ids.add(node.id);
  const nodes=reference.nodes.filter(node=>ids.has(node.id));
  const fragment={node:seed.id,width:seed.bounds[2],height:seed.bounds[3],styles:reference.styles,nodes:[{...seed,parent:null,bounds:[0,0,seed.bounds[2],seed.bounds[3]]},...nodes.slice(1)]};
  const holder=document.createElement('div'),native=renderScene(holder,fragment,{production:false});
  const template=native.scene.cloneNode(true);template.classList.remove('scene');template.classList.add('design-layer');template.dataset.node=seed.id;template.dataset.layer=seed.name;template.style.minHeight='0';native.destroy();
  ui.postcardVariants=[{seed,nodes,styles:reference.styles,template}];
 }
 let raw=first.data,items=tab==='sent'?raw:groupReplies(raw),cursor=first.meta.next_cursor,loading=false;
 if(tab==='sent'&&raw.some(item=>item.reply_count>0)){
  // Use the owner's existing authenticated reply list for cover photos. Never reuse the design sample image.
  try{const received=(await read('/h5/replies?tab=received&limit=50')).data;if(epoch!==runtime.epoch)return;
    const covers=new Map();for(const reply of received)if(reply.photo_id&&!covers.has(reply.wish_id))covers.set(reply.wish_id,reply.photo_id);
    for(const item of raw)if(covers.has(item.id))item.photo_id=covers.get(item.id);
  }catch(error){if(epoch!==runtime.epoch)return;feedback(errorText(error));}
 }
 if(route.reply){const group=items.find(item=>raw.some(r=>r.id===route.reply&&r.wish_id===item.wish_id));if(group){group.target_reply=route.reply;group.photo_id=raw.find(r=>r.id===route.reply)?.photo_id;}}
 let strip=wishCards(ui,items,{tab});
 if(strip){const targetIndex=route.wish?items.findIndex(item=>item.id===route.wish):route.reply?items.findIndex(item=>item.target_reply===route.reply):-1;const saved=targetIndex>=0?targetIndex*248:runtime.mailPositions?.get(tab)||0;strip.container.scrollLeft=saved;strip.container.addEventListener('scroll',async()=>{
  runtime.mailPositions??=new Map();runtime.mailPositions.set(tab,strip.container.scrollLeft);
  if(loading||!cursor||strip.container.scrollLeft+strip.container.clientWidth<strip.container.scrollWidth-300)return;
  loading=true;try{const next=await read(endpoint+'&limit=20&cursor='+enc(cursor));if(epoch!==runtime.epoch)return;raw.push(...next.data);items=tab==='sent'?raw:groupReplies(raw);cursor=next.meta.next_cursor;const position=strip.container.scrollLeft;strip=wishCards(ui,items,{tab});strip.container.scrollLeft=position;}catch(e){feedback(errorText(e));}finally{loading=false;}
 });}

 ui.action('新建愿望',()=>navigate({page:'compose'}));
 ui.action(['寄出我的愿望','去寄出愿望 ↗'],()=>navigate({page:'compose'}));
 ui.action('去看看地球 ↗',()=>navigate({page:'world'}));
 ui.action('附近的愿望 ↗',()=>navigate({page:'near'}));
 const vertical=ui.view.scene.querySelector('.flow-mail-container');if(vertical){runtime.mailVertical??=new Map();vertical.scrollTop=runtime.mailVertical.get(tab)||0;vertical.addEventListener('scroll',()=>runtime.mailVertical.set(tab,vertical.scrollTop),{passive:true});}
 if(ui.view.sharedPhotoPromise)await ui.view.sharedPhotoPromise;
}
export async function drafts(route,epoch){
 let all=[],cursor=null;do{const response=await read('/me/wishes?limit=30'+(cursor?'&cursor='+enc(cursor):''));all.push(...response.data);cursor=response.meta.next_cursor;}while(cursor&&epoch===runtime.epoch);
 const items=all.filter(item=>item.status==='draft');
 const frame=route.overlay==='delete'?'1059:2282':route.overlay==='saved'?'1059:2269':items.length?(route.overlay==='deleted'?'1060:2312':'1059:2009'):'1059:2085';
 const ui=await draw(frame,{epoch});if(!ui)return;
 for(const n of ui.model.nodes)if(n.type==='TEXT'&&/^共 \d+ 封$/.test(n.text))ui.view.text(n.id,'共 '+items.length+' 封');
 cardStrip(ui,{match:/^Card \/ Wish Draft$/,records:items,bind:(card,item,index)=>{
  card.text(n=>n.name==='wish',item.text||'');card.text(n=>n.name==='location',regionPath(item.region_code));card.text(n=>n.name==='date',date(item.updated_at).slice(5));card.text(n=>n.name==='eyebrow','DRAFT / '+String(index+1).padStart(3,'0'));
  card.on(n=>n.name==='Card / Wish Text',()=>navigate({page:'compose',wish:item.id,source:'drafts'}));
  card.on(n=>n.name==='Button / Delete Draft',()=>navigate({page:'drafts',wish:item.id,overlay:'delete'}));
 }});
 ui.action(['新建愿望','去写愿望 ↗'],()=>navigate({page:'compose',source:'drafts'}));
 if(route.overlay==='delete'){
  const dialog=ui.model.nodes.find(n=>n.name==='Dialog / Draft Decision');
  for(const n of ui.textNodes('删除草稿')){const control=ui.ancestor(n,x=>x.parent===dialog?.id);ui.view.on(control.id,()=>work(()=>remove('/me/wishes/'+route.wish),{onSuccess:()=>navigate({page:'drafts',overlay:'deleted'},{replace:true,force:true}),onFailure:e=>feedback(errorText(e))}),'确认删除草稿');}
  ui.action('取消',()=>navigate({page:'drafts'},{replace:true}));backdrop(ui,()=>navigate({page:'drafts'},{replace:true}));
 }
}
const detailStates={paused:'1053:1085',full:'1053:1191',expired:'1053:1297'};
export async function own(route,epoch){
 const wish=(await read('/me/wishes/'+enc(route.wish))).data;
 const responses=(await read('/h5/replies?tab=received&wish='+enc(wish.id)+'&limit=30')).data;
 const form=editing('manage',wish.id);if(!form.loaded)Object.assign(form,{reply_limit:wish.reply_limit,receive_days:wish.receive_days,accepting_replies:wish.accepting_replies,loaded:true});
 runtime.dirty=Boolean(form.modified);
 const overlays={manage:runtime.dirty?'1053:1508':'1053:1403',quantity:'1053:1616',term:'1053:1738',receive:'1053:1860',delete:'1074:3271',deleted:'1074:3302'};
 const ui=await draw(overlays[route.overlay]||detailStates[wish.discovery_state]||(responses.length>1?'1053:978':responses.length?'1053:874':'1053:773'),{epoch});if(!ui)return;
 const mailbox=(await read('/mailbox?tab=sent&limit=30')).data;if(epoch!==runtime.epoch)return;
 wishCards(ui,mailbox);bindTabs(ui);
 replaceNamed(ui,'location',regionPath(wish.region_code));
 for(const n of ui.model.nodes)if(n.type==='TEXT'){
  if(n.name==='wish-title'||n.name==='wish'||n.text==='想再看看那条种满梧桐的老街。')ui.view.text(n.id,wish.text);
  if(/^共 \d+ 封$/.test(n.text))ui.view.text(n.id,'共 '+responses.length+' 封');
 }
 if(!route.overlay){backdrop(ui,back);ui.view.dismissModal=back;}
 if(!route.overlay)ui.action('管理此愿望',()=>navigate({...route,overlay:'manage'},{force:true}));
 for(const [index,node]of imageNodes(ui).entries()){const item=responses[index%Math.max(1,responses.length)];if(item?.photo_id)photo(ui,node,'/photos/'+item.photo_id,{epoch});else{const element=ui.view.elements.get(node.id);if(element?.isConnected)for(const img of element.querySelectorAll(':scope > img'))img.remove();}}
 const row=ui.model.nodes.find(n=>n.name==='Row / Wish Reply Count');if(row&&responses[0])ui.view.on(row.id,()=>navigate({page:'letter',reply:responses[0].id,source:'own',wish:wish.id}),'打开这封回柬');else if(row)ui.view.disable(row.id,'尚无回柬');
 const nativeReply=ui.model.nodes.find(n=>/^Card \/ (Reply Postcard|Postcard Surface|Earth Reply Thumbnail)$/.test(n.name));
 if(nativeReply&&responses.length){const image=imageNodes(ui).find(n=>n.bounds[2]<350);if(image&&responses[0].photo_id)photo(ui,image,'/photos/'+responses[0].photo_id,{epoch});ui.view.on(nativeReply.id,()=>navigate({page:'letter',reply:responses[0].id,source:'own',wish:wish.id}),'打开这封回柬');}
 if(route.overlay){
  const property={quantity:'reply_limit',term:'receive_days',receive:'accepting_replies'}[route.overlay];
  for(const [name,overlay]of [['Setting / Quantity','quantity'],['Setting / Term','term'],['Setting / Receive','receive']])ui.layer(new RegExp('^'+name+'$'),()=>navigate({...route,overlay},{replace:true,force:true}),name);
  for(const n of ui.model.nodes)if(n.type==='TEXT'&&n.name==='value'){
   const ancestor=ui.ancestor(n,p=>/^Setting \//.test(p.name));
   if(ancestor.name==='Setting / Quantity')ui.view.text(n.id,form.reply_limit?'最多 '+form.reply_limit+' 封':'不限数量');
   if(ancestor.name==='Setting / Term')ui.view.text(n.id,form.receive_days?form.receive_days+'天':'永久开放');
   if(ancestor.name==='Setting / Receive')ui.view.text(n.id,form.accepting_replies?'持续开放':'暂停接收');
  }
  if(property){
   const values=property==='reply_limit'?[[null,'不限数量'],[5,'最多 5 封'],[20,'最多 20 封']]:property==='receive_days'?[[null,'永久开放'],[30,'30天'],[90,'90天']]:[[true,'持续开放'],[false,'暂停接收']];
   await nativeChoices(ui,{options:values,selected:form[property]??null,onSelect:value=>{form[property]=value;form.modified=true;runtime.dirty=true;navigate({...route,overlay:'manage'},{replace:true,force:true});}});
   ui.action('取消',()=>navigate({...route,overlay:'manage'},{replace:true,force:true}));backdrop(ui,()=>navigate({...route,overlay:'manage'},{replace:true,force:true}));
  }else backdrop(ui,()=>{runtime.dirty=false;runtime.forms.delete(runtime.user.id+' manage '+wish.id);navigate({...route,overlay:null},{replace:true,force:true});});
  ui.action('保存设置',()=>work(()=>update('/me/wishes/'+wish.id,{reply_limit:form.reply_limit,receive_days:form.receive_days,accepting_replies:form.accepting_replies}),{onSuccess:()=>{runtime.dirty=false;runtime.forms.delete(runtime.user.id+' manage '+wish.id);navigate({...route,overlay:null},{replace:true,force:true});},onFailure:e=>feedback(errorText(e))}));
  ui.action('删除愿望',()=>navigate({...route,overlay:'delete'},{replace:true,force:true}));
  if(route.overlay==='delete'){
   ui.action(['确认删除','删除这封愿望'],()=>work(()=>remove('/me/wishes/'+wish.id),{onSuccess:async()=>{runtime.dirty=false;runtime.regions.clear();const success=await draw('1074:3302',{epoch});if(success){const remaining=(await read('/mailbox?tab=sent&limit=30')).data;wishCards(success,remaining);bindTabs(success);setTimeout(()=>{if(runtime.epoch===epoch)navigate({page:'mail',tab:'sent'},{replace:true,force:true});},1000);}},onFailure:e=>feedback(errorText(e))}));
   ui.action(['取消','暂不删除'],()=>navigate({...route,overlay:'manage'},{replace:true,force:true}));
  }
 }
}
export async function letter(route,epoch){
 const item=(await read('/h5/reply/'+enc(route.reply))).data;
 if(!item.is_recipient&&item.thanked_at&&!item.accepted_at&&route.overlay!=='thanks'){navigate({...route,overlay:'thanks'},{replace:true,force:true});return;}
 let frame=route.overlay==='thank-failed'?'1064:2574':item.is_recipient?(item.thanked_at?'1064:2476':'1064:2378'):route.overlay==='thanks'&&!item.accepted_at?'1064:2857':route.overlay==='accepted'?'1064:2766':'862:2746';
 if(route.source==='earth'&&!item.thanked_at)frame='1091:837';
 const ui=await draw(frame,{epoch});if(!ui)return;
 if(route.overlay==='accepted'){const mailbox=(await read('/h5/replies?tab=replied&limit=30')).data;if(epoch!==runtime.epoch)return;wishCards(ui,groupReplies(mailbox),{tab:'replied'});bindTabs(ui);return;}
 const album=ui.model.nodes.find(n=>n.name==='Section - 回柬相册');if(album){const container=ui.view.elements.get(album.id);container.classList.add('design-scroll');container.style.height=Math.max(300,innerHeight-105)+'px';container.style.overflowY='auto';for(const node of ui.model.nodes.filter(n=>n.parent===album.id)){if(node.name==='Header / Screen Navigation'||node.bounds[1]===739){const el=ui.view.elements.get(node.id);ui.view.scene.append(el);if(node.bounds[1]===739)el.style.top=(innerHeight-105)+'px';}}const max=Math.max(...ui.model.nodes.filter(n=>n.parent===album.id&&n.bounds[1]!==739).map(n=>n.bounds[1]+n.bounds[3]));const spacer=document.createElement('div');Object.assign(spacer.style,{position:'absolute',top:max+20+'px',width:'1px',height:'1px'});container.append(spacer);}
 caption(ui,item);
 for(const n of ui.model.nodes)if(n.type==='TEXT'){
  if(n.text==='那扇窗，还亮着。'||n.text==='想再看看那座湖，如今是什么颜色。')ui.view.text(n.id,item.display_title||'原愿望已删除');
  if(n.text.includes('今天经过东山区')||n.text.includes('今天傍晚经过')||n.text.includes('今天的湖水'))ui.view.text(n.id,item.text||'');
  if(n.text==='意大利 · 南蒂罗尔')ui.view.text(n.id,regionPath(item.region_code));
  if(n.text==='等待世界的回音（个性签名）')ui.view.text(n.id,'');
 }
 if(item.wish_deleted){for(const n of ui.model.nodes)if(n.type==='TEXT'&&['wish','wish-title'].includes(n.name))ui.view.text(n.id,'原愿望已删除');}
 const image=imageNodes(ui).find(n=>n.bounds[2]>200);
 let displayed=false;
 if(image){if(item.photo_id)displayed=await photo(ui,image,'/photos/'+item.photo_id,{epoch});else{ui.view.elements.get(image.id)?.replaceChildren();displayed=Boolean(item.wish_deleted);}}
 if(epoch!==runtime.epoch)return;
 if(item.is_recipient){
  const thank=()=>{if(item.thanked_at)return;work(()=>send('/h5/reply/'+item.id+'/thank'),{onSuccess:()=>navigate({...route,overlay:null},{replace:true,force:true}),onFailure:()=>navigate({...route,overlay:'thank-failed'},{replace:true,force:true})});};
  if(item.thanked_at){const thanked=ui.model.nodes.find(n=>n.name==='Icon / Thank You');if(thanked)ui.view.disable(thanked.id,'已感谢');ui.disabled('已感谢','已感谢');}
  else{ui.layer(/^Icon \/ Thank You$/,thank,'感谢这封回柬');ui.action(['感谢这封回柬','重试感谢'],thank);}
  if(item.photo_id&&!displayed)feedback('照片暂无法加载，请返回后重试');await markRead(item,{displayed});
 }else if(item.thanked_at){
  ui.layer(/^Icon \/ Thank You$/,()=>navigate({...route,overlay:'thanks'},{force:true}),'查看感谢');
  ui.action(['查看感谢','收到新的感谢'],()=>navigate({...route,overlay:'thanks'},{force:true}));
  if(route.overlay==='thanks'&&!item.accepted_at){
   const mailbox=(await read('/h5/replies?tab=replied&limit=30')).data;if(epoch!==runtime.epoch)return;wishCards(ui,groupReplies(mailbox),{tab:'replied'});bindTabs(ui);
   ui.action('收下感谢',()=>work(()=>send('/h5/reply/'+item.id+'/accept'),{onSuccess:()=>navigate({...route,overlay:'accepted'},{replace:true,force:true}),onFailure:e=>feedback(errorText(e))}));
   const dismiss=()=>navigate({page:'mail',tab:'replied',reply:item.id},{replace:true,force:true});backdrop(ui,dismiss);ui.action('返回世界',()=>navigate({page:'world'},{force:true}));
   const dialog=ui.model.nodes.find(n=>n.name==='Dialog / Gratitude Received');if(dialog){const element=ui.view.elements.get(dialog.id);element?.addEventListener('click',event=>{if(event.target===element)dismiss();});}
   return;
  }
 }
 const profile=()=>{if(!item.publication_id){feedback('对方暂未开放地球');return;}navigate({page:'earth',publication:item.publication_id,reply:item.id,source:'letter'});};
 ui.layer(/^Row \/ Responder Profile$/,profile,'看看回应你的人');
 ui.action('我也想回柬',()=>navigate({page:'world',region:item.region_code}));
 // A preview thumbnail never submits a read mutation. Opening the target detail does.
 const all=(await read('/h5/replies?tab='+ (item.is_recipient?'received':'replied')+'&wish='+item.wish_id+'&limit=30')).data;
 if(epoch!==runtime.epoch)return;
 ui.label('共 3 封','共 '+all.length+' 封');
 cardStrip(ui,{match:/^Card \/ Earth Reply Thumbnail$/,records:all,gap:0,bind:(card,record)=>{card.on(()=>false,()=>navigate({...route,reply:record.id},{replace:true}));for(const node of card.nodes)if(card.styles[node.style]?.fills?.some(p=>p.type==='IMAGE')){const element=card.fields.get(node.id);element?.replaceChildren();if(record.photo_id&&element)api.photo('/photos/'+record.photo_id).then(blob=>{if(epoch!==runtime.epoch||!element.isConnected)return;const url=URL.createObjectURL(blob);runtime.blobs.add(url);element.append(Object.assign(document.createElement('img'),{className:'design-image',src:url,alt:'回柬缩略图'}));}).catch(()=>{});}}});
 const thumbnail=ui.model.nodes.find(n=>n.name==='回柬弹窗照片icon');if(thumbnail){const children=new Set([thumbnail.id]);for(const n of ui.model.nodes)if(children.has(n.parent))children.add(n.id);for(const n of imageNodes(ui))if(children.has(n.id)){if(item.photo_id)photo(ui,n,'/photos/'+item.photo_id,{epoch});else ui.view.elements.get(n.id)?.replaceChildren();}}if(thumbnail){if(all.length>1)ui.view.on(thumbnail.id,()=>{const index=all.findIndex(r=>r.id===item.id);const next=all[(index+1)%all.length];if(next)navigate({...route,reply:next.id},{replace:true});},'查看下一封回柬');else ui.view.disable(thumbnail.id,'没有其他回柬');}
}

function groupReplies(rows){
 const groups=new Map();for(const item of rows){const existing=groups.get(item.wish_id);if(!existing)groups.set(item.wish_id,{...item,target_reply:item.id,reply_count:1,unread_count:item.is_recipient&&!item.read_at?1:0});else{existing.reply_count++;if(item.is_recipient&&!item.read_at){existing.unread_count++;existing.target_reply=item.id;existing.photo_id=item.photo_id;}if(!item.is_recipient&&item.thanked_at&&!item.accepted_at){existing.target_reply=item.id;existing.photo_id=item.photo_id;existing.thanked_at=item.thanked_at;existing.accepted_at=null;}}}return [...groups.values()];
}
