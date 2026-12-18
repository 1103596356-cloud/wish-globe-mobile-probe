import {runtime,draw,read,photo,imageNodes,caption,navigate,feedback,regionPath} from './runtime.mjs';
export async function publicLetter(route,epoch){
 const data=await read('/public-replies?wish='+encodeURIComponent(route.wish)+'&limit=50',{privateData:false});
 const item=data.data.find(r=>r.id===route.publication)||data.data[0];
 if(!item){feedback('这封公开回柬暂不可访问');return;}
 const ui=await draw('1092:4964',{epoch});if(!ui)return;
 caption(ui,item);ui.label('共 3 封','共 '+data.data.length+' 封');
 for(const n of ui.model.nodes)if(n.type==='TEXT'){
  if(n.text==='那扇窗，还亮着。')ui.view.text(n.id,item.display_title||'远方的回声');
  if(n.text.includes('今天经过东山区'))ui.view.text(n.id,item.text||'');
  if(/^(意大利 · 南蒂罗尔|日本 · 京都 · 东山区)$/.test(n.text))ui.view.text(n.id,regionPath(item.region_code));
  if(n.text==='等待世界的回音（个性签名）')ui.view.text(n.id,'');
 }
 for(const image of imageNodes(ui))if(item.photo_url)await photo(ui,image,item.photo_url,{privateData:false,epoch});
 ui.layer(/^Row \/ Responder Profile$/,()=>navigate({page:'earth',publication:item.id,source:'public-letter',wish:route.wish}),'看看回应你的人');
 ui.layer(/^Icon \/ Thank You$/,()=>{if(!runtime.user)navigate({page:'login'});},'感谢');
}
