import {dismissWish} from './motion.mjs';
import {runtime,draw,revealDataShell,catalog,regionName,regionPath,navigate,back,globe,read,summary,errorText,imageNodes,photo,caption} from './runtime.mjs';
import {nearbyCity} from './globe.mjs';
import {cardStrip} from './records.mjs';
import {routeStatus,clearRouteStatus,localWait} from './route-status.mjs';

const frames={global:'850:135',country:'850:260',province:'850:214',city:'850:325',district:'850:325'};
const labels={global:'全球',country:'国家',province:'省级',city:'城市',district:'区县'};
function bindExplorer(ui,code,{nearby=false,parent='global'}={}){
  const search=()=>navigate({page:'search',source:nearby?'near':'world',region:code});
  const locate=()=>navigate({page:'near',region:code,...(nearby?{overlay:'authorize'}:{})});
  ui.layer(/^Field \/ Search$/,search,'搜索国家、城市或地区');
  ui.action('搜索国家、城市或地区',search);
  ui.layer(/^Icon Button \/ Locate Globe$/,locate,'附近愿望');
  ui.layer(/^Icon Button \/ Location$/,locate,'附近愿望');
  ui.action('返回上一级',()=>navigate({page:'world',region:parent}));
  ui.action('返回全球',()=>navigate({page:'world',region:'global'}));
}

export async function world(route,epoch){
  await catalog();
  const region=runtime.regions.get(route.region)||runtime.regions.get('global');
  const code=region.region_code;
  if(route.wish)return wishSheet(route,epoch,region);
  const children=[...runtime.regions.values()].filter(r=>r.parent_code===code);
  const ui=await draw(frames[region.level],{epoch});if(!ui)return;
  bindExplorer(ui,code,{parent:region.parent_code||'global'});
  ui.action(['寄出我的愿望','寄出愿望之柬'],()=>navigate({page:'compose',region:code}));
  for(const node of ui.model.nodes){
    if(node.type!=='TEXT')continue;
    if(/(示意|省级 ·|城市 ·|国家 ·)/.test(node.text))ui.view.text(node.id,labels[region.level]+' · '+(['district','global'].includes(region.level)?region.wish_count+' 封愿望':children.length+' 处'));
    if(/^(WORLD|COUNTRY|PROVINCE|CITY) \/ \d+/.test(node.text))ui.view.text(node.id,({global:'WORLD / 001',country:'COUNTRY / 002',province:'PROVINCE / 003',city:'CITY / 004',district:'DISTRICT / 005'})[region.level]);
    if(node.text==='沿着省份继续靠近。'||node.text==='沿着国家继续靠近。')ui.view.text(node.id,region.level==='district'?region.display_name:region.level==='city'?'沿着区县继续靠近。':region.level==='province'?'沿着城市继续靠近。':region.level==='country'?'沿着省份继续靠近。':node.text);
    if(node.text==='轻触国家光点'&&region.level==='country')ui.view.text(node.id,'轻触省级光点');
    if(node.text==='轻触光点继续探索'&&region.level==='district')ui.view.text(node.id,'轻触光点查看愿望');
    if(/个国家 · \d+ 封愿望/.test(node.text))ui.view.text(node.id,children.length+' 个国家 · '+region.wish_count+' 封愿望');
  }
  globe(ui,{region:code,rows:children.filter(r=>r.wish_count>0).map(r=>({...r,count:r.wish_count})),onChoose:next=>navigate({page:'world',region:next})});
  if(region.level==='district'){
    const response=await read('/wishes?region='+encodeURIComponent(code)+'&limit=20',{privateData:false});
    if(epoch!==runtime.epoch)return;
    for(const n of ui.model.nodes)if(n.type==='TEXT'&&/^(省级|城市|国家) ·/.test(n.text))ui.view.text(n.id,'区县 · '+(response.meta.total_count??response.data.length)+' 封愿望');
    globe(ui,{region:code,rows:response.data.map(w=>({region_code:code,center_code:code,target:w.id,display_name:w.text,count:1})),onChoose:wish=>navigate({page:'world',region:code,wish})});
  }
  if(runtime.user){
    await summary();
    const total=runtime.summary?.received_unread||runtime.summary?.thanks_unread||0;
    if(runtime.summary?.received_unread&&!runtime.noticeDismissed&&epoch===runtime.epoch)await notifyWorld(route,epoch,total);
  }
}
async function notifyWorld(route,epoch,total){
  const ui=await draw(total===1?'1067:4639':'1067:4703',{epoch});if(!ui)return;
  for(const n of ui.model.nodes)if(n.type==='TEXT'&&/\d+.*(封|位|人)/.test(n.text)&&!n.text.includes('国家'))ui.view.text(n.id,n.text.replace(/\d+/,String(total)));
  ui.layer(/^Open \/ Latest Reply$/,()=>navigate({page:runtime.summary?.received_unread?'letter':'thanks',reply:runtime.summary?.latest_received||runtime.summary?.latest_thanks}),'查看新消息');
  const dismiss=()=>{runtime.noticeDismissed=true;navigate(route,{replace:true});};ui.view.dismissModal=dismiss;ui.action('×',dismiss);ui.layer(/^Backdrop \/ Dismiss$/,dismiss,'暂时关闭提醒');
  ui.action('寄出我的愿望',()=>navigate({page:'compose',region:route.region||'global'}));
  bindExplorer(ui,route.region||'global');
  const actualRegion=runtime.regions.get(route.region||'global');for(const n of ui.model.nodes)if(n.type==='TEXT'){if(/个国家 · \d+ 封愿望/.test(n.text))ui.view.text(n.id,[...runtime.regions.values()].filter(r=>r.level==='country').length+' 个国家 · '+actualRegion.wish_count+' 封愿望');if(/示意/.test(n.text))ui.view.text(n.id,actualRegion.display_name+' · '+actualRegion.wish_count+' 封愿望');}
  const latest=(await read('/h5/reply/'+runtime.summary.latest_received)).data;if(epoch!==runtime.epoch)return;caption(ui,latest);ui.label('你寄往日本 · 京都 · 东山区的愿望，收到了一封新的回柬。','你寄往'+regionPath(latest.region_code)+'的愿望，收到了一封新的回柬。');for(const n of ui.model.nodes)if(n.type==='TEXT'&&n.name==='Body'&&total>1)ui.view.text(n.id,'你有 '+total+' 封尚未阅读的新回柬。先打开最近的一封。');for(const image of imageNodes(ui))if(latest.photo_id)photo(ui,image,'/photos/'+latest.photo_id,{epoch});
  const children=[...runtime.regions.values()].filter(r=>r.parent_code===(route.region||'global')&&r.wish_count>0);
  globe(ui,{region:route.region||'global',rows:children.map(r=>({...r,count:r.wish_count})),onChoose:code=>navigate({page:'world',region:code})});
}
export async function search(route,epoch){
  await catalog();
  const ui=await draw(route.source==='near'?'850:843':'850:372',{epoch});if(!ui)return;
  runtime.searchTerms??=new Map();const searchContext=route.source||'world';
  const phrase=runtime.searchTerms.get(searchContext)||'';
  const input=ui.field('京',{value:phrase,placeholder:'搜索国家、城市或地区',onInput:value=>{
    runtime.searchQuery=value;runtime.searchTerms.set(searchContext,value);clearTimeout(runtime.searchTimer);
    runtime.searchTimer=setTimeout(()=>refresh(value),250);
  }});
  if(input){input.type='search';input.setAttribute('aria-label','搜索地点');input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();clearTimeout(runtime.searchTimer);refresh(input.value);}});}
  ui.layer(/^Icon Button \/ Clear Search$/,()=>{runtime.searchQuery='';runtime.searchTerms.set(searchContext,'');if(input)input.value='';refresh('');},'清空搜索');
  ui.layer(/Header \/ Action/,()=>navigate({page:'compose',region:route.region}),'寄出愿望');
  let searchRequest;
  async function refresh(query){
    searchRequest?.abort();
    searchRequest=new AbortController();const {signal}=searchRequest;
    const request=runtime.searchVersion=(runtime.searchVersion||0)+1;if(runtime.pendingEpoch!==epoch)clearRouteStatus();
    const prototype=ui.model.nodes.find(n=>n.name==='Row / Location Search Result');const results=prototype?ui.view.elements.get(prototype.parent):null;
    if(results){results.onscroll=null;results.inert=true;results.setAttribute('aria-busy','true');}
    // Retain the native row as a reusable template, then remove its example
    // records immediately. A loading or failed query must never show stale
    // results or the frozen design's sample locations as live data.
    cardStrip(ui,{match:/Row \/ Location Search Result/,records:[],bind:()=>{},gap:0,vertical:true});
    ui.label('3 处','0 处');
    const stop=localWait(ui.view.scene.querySelector('.mobile-results-count'),'正在搜索地点');
    try{
      const data=await read('/regions?q='+encodeURIComponent(query)+'&limit=50',{privateData:false,signal});
      if(epoch!==runtime.epoch||runtime.searchVersion!==request)return;
      const items=data.data.filter(r=>r.level!=='global'&&(route.source!=='near'||['city','district'].includes(r.level)));
      ui.label('3 处',items.length+' 处');ui.label('相关地点','相关地点');
      cardStrip(ui,{match:/Row \/ Location Search Result/,records:items,bind:(card,item)=>{
        card.text(n=>n.name==='title',item.display_name);
        card.text(n=>n.name==='count',item.wish_count+' 封愿望');
        card.text(n=>n.name==='subtitle',regionPath(item.parent_code));
        card.on(()=>false,()=>{
          if(route.source==='compose'){
            if(item.level!=='district'){ui.label('相关地点','请选择区县级地点');return;}
            runtime.locationSelection=item.region_code;navigate({page:'compose',wish:route.wish,region:item.region_code},{replace:true});
          }else if(route.source==='near'){const city=item.level==='city'?item.region_code:(item.path||[]).find(code=>runtime.regions.get(code)?.level==='city');navigate({page:'near',city:city||item.region_code});}else navigate({page:'world',region:item.region_code});
        });
      },gap:0,vertical:true});
      // Search rows use the scroll container's content width.
      const prototype=ui.model.nodes.find(n=>n.name==='Row / Location Search Result');
      const parent=prototype?ui.view.elements.get(prototype.parent):null;
      if(parent){
        parent.querySelector('[data-strip-spacer]')?.remove();
        parent.classList.remove('record-strip');parent.classList.add('design-scroll');parent.style.overflow='auto';runtime.searchPositions??=new Map();const key=searchContext+' '+query;parent.scrollTop=runtime.searchPositions.get(key)||0;parent.onscroll=()=>runtime.searchPositions.set(key,parent.scrollTop);
        parent.classList.add('flow-search-list-scroll');
      }
      if(!items.length)ui.label('相关地点','没有找到这个地点');
    }catch(error){if(!signal.aborted&&epoch===runtime.epoch&&request===runtime.searchVersion){ui.label('相关地点',errorText(error));if(runtime.pendingEpoch===epoch)runtime.routeFailure=error;else routeStatus(errorText(error),{kind:'error',retry:()=>{clearRouteStatus();refresh(query);}});}}
    finally{stop();if(epoch===runtime.epoch&&request===runtime.searchVersion&&results){results.inert=false;results.setAttribute('aria-busy','false');}}
  }
  const results=refresh(phrase);
  revealDataShell(ui.view,epoch);
  await results;
}
export async function near(route,epoch){
 await catalog();
 if(route.city){
  const city=runtime.regions.get(route.city);if(!city){navigate({page:'search',source:'near'},{replace:true});return;}const response=await read('/wishes?region='+encodeURIComponent(route.city)+'&limit=50',{privateData:false});
  const ui=await draw(response.data.length?'850:640':'850:773',{epoch});if(!ui)return;
  for(const n of ui.model.nodes)if(n.type==='TEXT'){if(n.name==='location')ui.view.text(n.id,regionPath(route.city));if(/^共\d+封$/.test(n.text))ui.view.text(n.id,'共'+(response.meta.total_count??response.data.length)+'封');}
  ui.action(['切换城市','切换'],()=>navigate({page:'search',source:'near',city:route.city}));
  ui.layer(/^Row \/ Location Selection$/,()=>navigate({page:'search',source:'near',city:route.city}),'切换城市');
  ui.layer(/^Header \/ Action$/,()=>navigate({page:'compose',region:route.city}),'寄出愿望');
  ui.action('向这里寄出愿望',()=>navigate({page:'compose',region:route.city}));
  const strip=cardStrip(ui,{match:/^Row \/ Nearby Wish$/,records:response.data,vertical:true,gap:0,bind:(card,wish)=>{card.text(n=>n.name==='location',regionPath(wish.region_code));card.text(n=>n.name==='wish',wish.text);card.text(n=>n.name==='status',wish.reply_count?'已有'+wish.reply_count+'封回应':'等待回应');card.on(()=>false,()=>navigate({page:'world',region:wish.region_code,wish:wish.id,source:'near',city:route.city}));}});if(strip){runtime.nearPositions??=new Map();strip.container.scrollTop=runtime.nearPositions.get(route.city)||0;strip.container.onscroll=()=>runtime.nearPositions.set(route.city,strip.container.scrollTop);}
  return;
 }
 if(route.overlay==='authorize'){
  const ui=await draw('850:593',{epoch});if(!ui)return;
  ui.action('开启定位',event=>{
   if(!navigator.geolocation){navigate({page:'search',source:'near'});return;}
   const stop=localWait(event?.currentTarget,'正在获取定位');const fallback=()=>{stop();if(epoch===runtime.epoch)navigate({page:'search',source:'near'});};
   navigator.geolocation.getCurrentPosition(position=>{stop();if(epoch!==runtime.epoch)return;const city=nearbyCity([...runtime.regions.values()].filter(r=>r.level==='city'),position.coords);navigate(city?{page:'near',city:city.region_code}:{page:'search',source:'near'});},fallback,{enableHighAccuracy:false,timeout:5000});
  });return;
 }
 const ui=await draw('850:537',{epoch});if(!ui)return;
 bindExplorer(ui,route.region||'global',{nearby:true});
 globe(ui,{region:route.region||'global',nearby:true,rows:[...runtime.regions.values()].filter(r=>r.parent_code===(route.region||'global')&&r.wish_count>0).map(r=>({...r,count:r.wish_count})),onChoose:region=>navigate({page:'world',region})});
 ui.action(['开启定位看看附近的愿望','开启定位'],()=>navigate({...route,overlay:'authorize'}));
 ui.action(['选择城市','切换城市'],()=>navigate({page:'search',source:'near'}));
}

async function wishSheet(route,epoch,region){
  const response=await read('/wishes?id='+encodeURIComponent(route.wish),{privateData:false});
  const wish=response.data[0];
  if(!wish){navigate({page:'world',region:route.region||'global'},{replace:true});return;}
  let owned=false;if(runtime.user){try{await read('/me/wishes/'+wish.id);owned=true;}catch(error){if(![403,404].includes(error.status))throw error;}}
  const replies=await read('/public-replies?wish='+wish.id+'&limit=20',{privateData:false});
  const count=replies.meta.total_count||0;
  const ui=await draw(owned?'850:1226':count===0?'850:982':count===1?'850:1052':'850:1124',{epoch});if(!ui)return;
  if(count>0)ui.label('还没有陌生人留下照片','来自不同时刻的某刻');
  runtime.selectedWish=wish;
  if(owned)ui.disabled('这是我寄出的愿望','不能回应本人愿望');
  ui.label('意大利 · 南蒂罗尔一带',regionPath(wish.region_code));
  for(const n of ui.model.nodes)if(n.name==='wish-title')ui.view.text(n.id,wish.text);
  for(const n of ui.model.nodes)if(n.name==='location')ui.view.text(n.id,regionPath(wish.region_code));
  for(const n of ui.model.nodes){
    if(n.type!=='TEXT')continue;
    if(/^寄出于 /.test(n.text))ui.view.text(n.id,'寄出于 '+(dateText(wish.first_published_at)||'日期未知')+' · '+(wish.reply_limit?'最多 '+wish.reply_limit+' 封':'不限数量')+' · '+(wish.receive_days?wish.receive_days+' 天':'永久开放'));
    if(/^\d+\s*封(回应|回柬)$/.test(n.text))ui.view.text(n.id,count+' 封回应');
  }
  const close=()=>route.source==='near'?navigate({page:'near',city:route.city},{replace:true}):back();
  const dismiss=()=>dismissWish(ui.view,close);ui.view.dismissGesture=close;ui.view.dismissModal=dismiss;ui.action('×',dismiss);
  ui.action(['回应他的愿望','回应愿望'],()=>navigate({page:'reply',wish:wish.id,region:wish.region_code}));
  const replyRow=ui.model.nodes.find(n=>n.name==='Row / Wish Reply Count');
  if(replyRow&&replies.data[0])ui.view.on(replyRow.id,()=>navigate({page:'public-letter',wish:wish.id,publication:replies.data[0].id,region:route.region}),'查看公开回柬');
  else if(replyRow)ui.view.disable(replyRow.id,'尚无公开回柬');
  for(const n of imageNodes(ui))if(replies.data[0]?.photo_url)photo(ui,n,replies.data[0].photo_url,{privateData:false,epoch});
  if(route.overlay==='detail'&&!owned){
    ui.label('查看愿望详情','回应他的愿望');
    ui.action('查看愿望详情',()=>navigate({page:'reply',wish:wish.id,region:wish.region_code}));
    const title=ui.model.nodes.find(n=>n.name==='wish-title');const text=title?ui.view.elements.get(title.id):null;if(text){text.tabIndex=0;text.setAttribute('aria-label','完整愿望正文');}
  }else ui.action('查看愿望详情',()=>navigate({...route,overlay:'detail'}));
  ui.action('寄出愿望之柬',()=>navigate({page:'compose',region:route.region}));
  bindExplorer(ui,route.region||wish.region_code,{parent:runtime.regions.get(wish.region_code)?.parent_code||'global'});
  const actual=runtime.regions.get(wish.region_code);
  for(const n of ui.model.nodes)if(n.type==='TEXT'){if(/^(WORLD|COUNTRY|PROVINCE|CITY) \/ \d+/.test(n.text))ui.view.text(n.id,'DISTRICT / 005');if(/^(省级|城市|国家) ·/.test(n.text))ui.view.text(n.id,'区县 · '+(actual?.wish_count??0)+' 封愿望');}
  globe(ui,{region:wish.region_code,rows:[{region_code:wish.region_code,display_name:actual?.display_name||'',count:actual?.wish_count||1}],onChoose:()=>navigate({page:'world',region:wish.region_code})});
}
function dateText(value){if(!value)return '';const d=new Date(value);return Number.isFinite(d.getTime())?[d.getFullYear(),d.getMonth()+1,d.getDate()].map((v,i)=>i?String(v).padStart(2,'0'):v).join('.') : '';}
