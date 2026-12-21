import {cardStrip} from './records.mjs';
import {runtime,draw,read,photo,imageNodes,caption,navigate,regionPath} from './runtime.mjs';
export async function publicLetter(route,epoch){
 const data=await read('/public-replies?wish='+encodeURIComponent(route.wish)+'&limit=50',{privateData:false});
 const item=route.publication?data.data.find(r=>r.id===route.publication):data.data[0];
 if(!item)throw {code:'PUBLIC_REPLY_UNAVAILABLE',status:404};
 const ui=await draw('1092:4964',{epoch});if(!ui)return;
 caption(ui,item);ui.label('共 3 封','共 '+data.data.length+' 封');
 for(const n of ui.model.nodes)if(n.type==='TEXT'){
  if(n.text==='那扇窗，还亮着。')ui.view.text(n.id,item.display_title||'远方的回声');
  if(n.text.includes('今天经过东山区'))ui.view.text(n.id,item.text||'');
  if(/^(意大利 · 南蒂罗尔|日本 · 京都 · 东山区)$/.test(n.text))ui.view.text(n.id,regionPath(item.region_code));
  if(n.text==='等待世界的回音（个性签名）')ui.view.text(n.id,'');
 }
 const main=imageNodes(ui).find(n=>n.bounds[2]>200);if(main){if(item.photo_url)await photo(ui,main,item.photo_url,{privateData:false,epoch});else ui.view.elements.get(main.id)?.replaceChildren();}
 if(epoch!==runtime.epoch)return;
 const profile=()=>navigate({page:'earth',publication:item.id,source:'public-letter',wish:route.wish});
 ui.layer(/^Row \/ Responder Profile$/,profile,'看看回应你的人');
 // O03 has the frozen avatar/name row, rather than the newer named profile instance.
 if(ui.view.elements.has('1092:4992'))ui.view.on('1092:4992',profile,'看看回应你的人');
 cardStrip(ui,{match:/^Card \/ Earth Reply Thumbnail$/,records:data.data,gap:0,bind:(card,record)=>{card.on(()=>false,()=>navigate({...route,publication:record.id},{replace:true}));for(const node of card.nodes)if(card.styles[node.style]?.fills?.some(p=>p.type==='IMAGE')){const element=card.fields.get(node.id);element?.replaceChildren();if(record.photo_url&&element){import('./session.mjs').then(({api})=>api.photo(record.photo_url,{authenticated:false})).then(blob=>{if(epoch!==runtime.epoch||!element.isConnected)return;const url=URL.createObjectURL(blob);runtime.blobs.add(url);element.append(Object.assign(document.createElement('img'),{src:url,className:'design-image',alt:'公开回柬照片'}));}).catch(()=>{});}}}});
 const thank=ui.model.nodes.find(n=>n.name==='Icon / Thank You');if(thank)ui.view.disable(thank.id,'感谢仅限原愿望本人');
}
