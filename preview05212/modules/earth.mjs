import {runtime,draw,read,update,work,applyStatistics,navigate,back,globe,regionName,imageNodes,photo,caption,markRead} from './runtime.mjs';
import {cardStrip} from './records.mjs';

export async function earth(route,epoch){
  if(route.publication)return other(route,epoch);
  let state;
  try{const request=read('/h5/earth');let settled=false;const completion=request.then(()=>{settled=true;},()=>{settled=true;});if(!route.overlay&&!route.city){await Promise.race([completion,new Promise(resolve=>setTimeout(resolve,160))]);if(!settled)await draw('1091:908',{epoch,interim:true,condition:()=>!settled});}state=(await request).data;}
  catch(error){
    if(error.status===401||['LOGIN_REQUIRED','AUTH_SESSION_INVALID'].includes(error.code))throw error;
    const ui=await draw('1091:955',{epoch});if(!ui)return;
    ui.action(['重新加载','重试','重新加载 ↗','重试 ↗'],()=>navigate(route,{replace:true}));ui.disabled('装扮我的星球','商业化本期未开放');const settings=ui.model.nodes.find(n=>n.name==='Icon Button / Earth Display');if(settings)ui.view.disable(settings.id,'需成功加载地球后编辑设置');return;
  }
  if(epoch!==runtime.epoch)return;
  let frame=state.counts.replies?'1091:641':'1091:581';
  let replies=[];
  if(route.city){
    replies=(await read('/h5/replies?tab=all&city='+encodeURIComponent(route.city)+'&limit=50')).data;
    frame=replies.length>1?'1091:770':'1091:695';
  }
  const draft=runtime.displayDraft??{visible:state.visible,saved:state.visible};
  if(route.overlay==='display'){
    runtime.displayDraft=draft;
    frame=runtime.displaySaving?'1093:1490':runtime.displayError?'1091:1339':
      draft.visible===state.visible?(state.visible?'1091:1147':'1091:1011'):
      draft.visible?'1091:1078':'1091:1216';
  }
  if(route.overlay==='preview'){return preview(route,epoch,state,draft);}
  if(route.overlay==='saved')frame='1091:1283';
  const ui=await draw(frame,{epoch});if(!ui)return;
  applyStatistics(ui,state.counts);
  const places=(state.cities||[]).map(c=>({...c,display_name:regionName(c.region_code),count:c.replies}));
  globe(ui,{rows:places,privateMap:true,onChoose:city=>navigate({page:'earth',city})});
  ui.layer(/^Icon Button \/ Earth Display$/,()=>{
    runtime.displayDraft={visible:state.visible,saved:state.visible};navigate({page:'earth',overlay:'display'});
  },'展示设置');
  ui.disabled(['装扮我的星球','我也想拥有这个主题'],'商业化本期未开放');
  if(route.overlay==='display'){
    const selection=ui.model.nodes.find(n=>n.name==='Display / selection');
    if(selection){
      const el=ui.view.elements.get(selection.id);
      el?.setAttribute('role','checkbox');el?.setAttribute('aria-checked',String(draft.visible));
      ui.view.on(selection.id,()=>{draft.visible=!draft.visible;runtime.displayError=false;navigate({...route},{replace:true});},'允许展示主题与汇总数量');
    }
    ui.action('允许展示主题与汇总数量',()=>{draft.visible=!draft.visible;runtime.displayError=false;navigate({...route},{replace:true});});
    ui.action('保存设置',()=>work(async()=>{
      runtime.displaySaving=true;
      await earth(route,epoch);
      return update('/h5/earth',{visible:draft.visible});
    },{onSuccess:()=>{runtime.displaySaving=false;runtime.displayDraft=null;runtime.displayError=false;navigate({page:'earth',overlay:'saved'},{replace:true,force:true});},
      onFailure:()=>{runtime.displaySaving=false;runtime.displayError=true;navigate(route,{replace:true,force:true});}}));
    ui.action('预览公开效果',()=>navigate({page:'earth',overlay:'preview'}));
    backdrop(ui,()=>{runtime.displayDraft=null;runtime.displayError=false;navigate({page:'earth'},{replace:true});});
  }
  if(route.city){
    ui.action(['返回我的地球'],()=>navigate({page:'earth'},{replace:true}));
    if(replies[0])ui.action('展开回应详情',()=>navigate({page:'letter',reply:replies[0].id,source:'earth',city:route.city}));else ui.disabled('展开回应详情','暂无有效回应');
    const thumbnails=cardStrip(ui,{match:/Card \/ Earth Reply Thumbnail/,records:replies,bind:(card,item)=>{
      card.on(()=>false,()=>navigate({page:'letter',reply:item.id,source:'earth',city:route.city}));
      const image=card.nodes.find(n=>ui.model.styles[n.style]?.fills?.some(p=>p.type==='IMAGE'));
      if(image&&item.photo_id)loadCardPhoto(card.fields.get(image.id),item.photo_id,epoch);
    },gap:0});
    ui.label('共 3 封','共 '+replies.length+' 封');
    if(replies.length===1){
      caption(ui,replies[0]);
      const image=imageNodes(ui).find(n=>n.bounds[2]<120);
      if(image&&replies[0].photo_id)await photo(ui,image,'/photos/'+replies[0].photo_id,{epoch});
    }
    backdrop(ui,()=>navigate({page:'earth'},{replace:true}));
  }
}
function backdrop(ui,close){
  const n=ui.model.nodes.find(n=>/^Overlay \/ Earth Sheet Backdrop$/.test(n.name));
  ui.view.dismissModal=close;if(n)ui.view.on(n.id,close,'关闭浮层');
}
async function preview(route,epoch,state,draft){
  const ui=await draw(draft.visible?'1091:1410':'1091:1455',{epoch});if(!ui)return;
  applyStatistics(ui,state.counts);
  globe(ui,{rows:[]});
  ui.layer(/^Header \/ Back$/,()=>navigate({page:'earth',overlay:'display'},{replace:true}),'返回展示设置');
  ui.action(['返回设置','返回展示设置','返回'],()=>navigate({page:'earth',overlay:'display'},{replace:true}));
}
async function other(route,epoch){
  let data;
  try{data=(await read('/h5/public-earth/'+route.publication,{privateData:false})).data;}
  catch(error){
    const ui=await draw(error.status===404?'1091:1549':'1091:1641',{epoch});if(!ui)return;
    ui.action(['重试','重新加载','重新加载 ↗','重试 ↗'],()=>navigate(route,{replace:true}));ui.action('去寄出愿望 ↗',()=>navigate({page:'compose'}));return;
  }
  const ui=await draw('1091:1500',{epoch});if(!ui)return;
  applyStatistics(ui,data.counts);
  globe(ui,{rows:[]});
  ui.disabled('我也想拥有这个主题','商业化本期未开放');
}
async function loadCardPhoto(element,id,epoch){
  if(!element)return;
  element.replaceChildren();
  try{
    const {api}=await import('./session.mjs');
    const blob=await api.photo('/photos/'+id);
    if(epoch!==runtime.epoch||!element.isConnected)return;
    const url=URL.createObjectURL(blob);runtime.blobs.add(url);
    const image=document.createElement('img');image.className='design-image';image.alt='回柬缩略图';image.src=url;element.append(image);
  }catch{}
}
