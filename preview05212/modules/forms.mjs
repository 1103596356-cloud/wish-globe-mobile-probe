import {runtime,draw,catalog,editing,regionPath,key,navigate,back,read,send,update,api,imageNodes,errorText,work,feedback,photo} from './runtime.mjs';
import {annotateInput} from './interaction.mjs';
import {nativeChoices} from './choices.mjs';
import {privacyRow} from './privacy.mjs';
const enc=encodeURIComponent;
import {countCodePoints,validateWishText} from '/client/rules.mjs';
const count=countCodePoints;
const limitText=v=>v?'最多 '+v+' 封':'不限数量';
const termText=v=>v?v+'天':'永久开放';
export function fieldIn(ui,name,options){
 const parent=ui.model.nodes.find(n=>n.name===name);if(!parent)return null;
 const child=ui.model.nodes.find(n=>n.parent===parent.id&&n.type==='TEXT');
 if(child){const input=ui.view.input(child.id,options);if(options.multiline){const field=ui.view.elements.get(parent.id);field?.classList.add('flow-textarea-field');ui.view.elements.get(child.id)?.classList.add('flow-textarea-body');}return input;}
 const element=ui.view.elements.get(parent.id);if(!element)return null;
 const input=document.createElement('input');input.className='design-input';input.value=options.value||'';input.placeholder=options.placeholder||'';input.setAttribute('aria-label',options.label||name);input.addEventListener('input',()=>options.onInput?.(input.value));annotateInput(input,parent.id);element.append(input);return input;
}
export function replaceNamed(ui,name,value){for(const n of ui.model.nodes)if(n.type==='TEXT'&&n.name===name)ui.view.text(n.id,value);}
export function backdrop(ui,fn){ui.view.dismissModal=fn;const explicit=ui.model.nodes.filter(n=>/Backdrop|Scrim|Dimmer|遮罩/.test(n.name));const anonymous=ui.model.nodes.filter(n=>n.name==='Container'&&n.bounds[2]>=388&&n.bounds[3]>=840&&ui.model.styles[n.style].fills?.some(p=>p.type==='SOLID'&&p.opacity===.45));const top=[...explicit,...anonymous].at(-1);if(top){const e=ui.view.elements.get(top.id);if(e)e.dataset.modalBackdrop='true';ui.view.on(top.id,fn,'关闭浮层');}}
export async function compose(route,epoch){
 await catalog();const form=route.overlay==='success'?runtime.submission?.form||editing('wish',route.wish):editing('wish',route.wish);runtime.activeForm=form;
 if(route.overlay==='success'&&!runtime.submission){const saved=(await read('/me/wishes/'+route.wish)).data;if(saved.status!=='published')throw {code:'FORBIDDEN'};Object.assign(form,saved,{loaded:true});}
 if(route.wish&&!form.loaded&&route.overlay!=='success'){const out=(await read('/me/wishes/'+enc(route.wish))).data;if(out.status!=='draft'){navigate({page:'own',wish:route.wish},{replace:true,force:true});return;}Object.assign(form,out,{loaded:true});}
 runtime.dirty=Boolean(form.modified);
 form.text??='';form.region_code??=runtime.regions.get(route.region)?.level==='district'?route.region:'';
 if(runtime.locationSelection){form.region_code=runtime.locationSelection;runtime.locationSelection=null;runtime.dirty=true;form.modified=true;}
 const frames={quantity:form.reply_limit?'850:1575':'850:1382',term:form.receive_days?'850:1673':'850:1479',empty:'850:1771',location:'850:2041',saving:'850:1856',success:'850:1939',leave:'1059:2215',saved:'1059:2269'};
 const ui=await draw(frames[route.overlay]||(route.wish?'1059:2130':'850:1297'),{epoch});if(!ui)return;
 replaceNamed(ui,'location',form.region_code?regionPath(form.region_code):'请选择愿望地点');
 for(const n of ui.model.nodes){if(n.type==='TEXT'&&/^\d+ \/ 500$/.test(n.text))ui.view.text(n.id,count(form.text)+' / 500');if(n.type==='TEXT'&&n.name==='value'){if(/不限数量/.test(n.text))ui.view.text(n.id,limitText(form.reply_limit));if(/永久开放/.test(n.text))ui.view.text(n.id,termText(form.receive_days));}}
 const input=fieldIn(ui,'Field / Wish Textarea',{value:form.text,multiline:true,placeholder:'一条街，一家店。\n一片风景···\n或者很久没回去的地方···',onInput:value=>{form.text=value;runtime.dirty=true;form.modified=true;for(const n of ui.model.nodes)if(/^\d+ \/ 500$/.test(n.text||''))ui.view.text(n.id,count(value)+' / 500');}});input?.setAttribute('aria-label','愿望正文');
 if(ui.model.nodes.some(n=>n.name==='Icon / Drafts'))ui.layer(/^Header \/ Action$/,()=>navigate({page:'drafts',source:'compose'}),'草稿箱');
 ui.layer(/^Row \/ Wish Location$/,()=>navigate({page:'search',source:'compose',wish:route.wish,region:form.region_code},{force:true}),'选择愿望地点');
 const settings=ui.model.nodes.filter(n=>n.name==='Row / Wish Setting');
 settings.forEach((n,i)=>ui.view.on(n.id,()=>navigate({...route,overlay:i?'term':'quantity'},{force:true}),'选择'+(i?'开放期限':'回柬数量')));
 ui.action(['取消'],()=>navigate({...route,overlay:null},{replace:true,force:true}));
 backdrop(ui,()=>navigate({...route,overlay:null},{replace:true,force:true}));
 if(route.overlay==='quantity'||route.overlay==='term'){
  const values=route.overlay==='quantity'?[[null,'不限数量'],[5,'最多 5 封'],[20,'最多 20 封']]:[[null,'永远保留'],[30,'30天'],[90,'90天']];
  await nativeChoices(ui,{options:values,selected:form[route.overlay==='quantity'?'reply_limit':'receive_days']??null,onSelect:value=>{form[route.overlay==='quantity'?'reply_limit':'receive_days']=value;runtime.dirty=true;form.modified=true;navigate({...route,overlay:null},{replace:true,force:true});}});
 }
 async function save(status){
  if(count(form.text.trim())>500){feedback('愿望正文不能超过 500 字');return;}
  if(status==='published'&&!form.text.trim()){navigate({...route,overlay:'empty'},{replace:true,force:true});return;}
  if(runtime.regions.get(form.region_code)?.level!=='district'){navigate({...route,overlay:'location'},{replace:true,force:true});return;}
  await work(async()=>{
   const body={text:validateWishText(form.text,{allowEmpty:status==='draft'}),region_code:form.region_code,status,reply_limit:form.reply_limit??null,receive_days:form.receive_days??null};
   const signature=JSON.stringify(body);if(form.uncertain&&form.signature!==signature)throw {code:'REQUEST_CONFLICT'};
   if(form.signature!==signature){form.signature=signature;form.request=key();}
   if(status==='published')await compose({...route,overlay:'saving'},epoch);
   try{return route.wish?await update('/me/wishes/'+route.wish,body):await send('/wishes',{...body,request_id:form.request});}
   catch(error){form.uncertain=!error.status||error.retryable;throw error;}
  },{onSuccess:async out=>{
   runtime.dirty=false;form.modified=false;runtime.regions.clear();form.uncertain=false;form.completed=out.data.id;
   if(status==='draft'){runtime.forms.delete(runtime.user.id+' wish '+(route.wish||'new'));sessionStorage.removeItem('mowink-review05212-form:'+runtime.user.id+' wish '+(route.wish||'new')); navigate({page:'drafts',wish:out.data.id,overlay:'saved',source:route.source},{replace:true,force:true});}
   else{runtime.submission={kind:'wish',id:out.data.id,form};runtime.forms.delete(runtime.user.id+' wish '+(route.wish||'new'));sessionStorage.removeItem('mowink-review05212-form:'+runtime.user.id+' wish '+(route.wish||'new'));navigate({...route,wish:out.data.id,overlay:'success'},{replace:true,force:true});}
  },onFailure:async error=>{await compose({...route,overlay:null},epoch);feedback(errorText(error));}});
 }
 ui.action(['寄出我的愿望','寄出愿望之柬'],()=>save('published'));
 ui.action('保存草稿',()=>save('draft'));
 if(route.overlay==='success'){
  ui.label('LOCAL DEMO / 交互演示','SENT SUCCESS / 愿望寄出成功');
  ui.action(['查看我的信箱'],()=>navigate({page:'mail',tab:'sent',wish:form.completed||route.wish},{force:true}));
 }
 if(route.overlay==='leave'){
  ui.action('不保存，直接离开',()=>{runtime.dirty=false;runtime.forms.delete(runtime.user.id+' wish '+(route.wish||'new'));sessionStorage.removeItem('mowink-review05212-form:'+runtime.user.id+' wish '+(route.wish||'new')); runtime.pendingLeave?.();runtime.pendingLeave=null;});
  backdrop(ui,()=>navigate({...route,overlay:null},{replace:true,force:true}));
 }
 if(route.overlay==='saved'){
  runtime.dirty=false;
  ui.action(['查看草稿箱','返回草稿箱'],()=>navigate({page:'drafts'},{replace:true,force:true}));
 }
}
export async function reply(route,epoch){
 const form=route.overlay==='success'&&runtime.submission?.id===route.reply?runtime.submission.form:editing('reply',route.wish);runtime.activeForm=form;
 const wish=(await read('/wishes?id='+enc(route.wish),{privateData:false})).data[0];
 if(route.overlay==='success'&&route.reply){const saved=(await read('/h5/reply/'+route.reply)).data;if(saved.is_recipient)throw {code:'FORBIDDEN'};Object.assign(form,{text:saved.text,taken_on:saved.taken_on,photoId:saved.photo_id,uploaded:true,completed:saved.id});}
 if(!wish&&!form.uncertain&&route.overlay!=='success')throw {code:'WISH_NOT_RECEIVING',status:404};
 form.text??='';form.visibility??='private';
 const frames={photo:'862:2333',date:'862:2401',saving:'862:2470',success:'1091:1682'};
 const ui=await draw(frames[route.overlay]||(form.file?'862:2256':'862:2151'),{epoch});if(!ui)return;
 for(const n of ui.model.nodes){if(n.type==='TEXT'&&/^回应愿望 /.test(n.text))ui.view.text(n.id,'回应愿望 「'+(wish?.text||'正在核对上次提交结果')+'」');if(n.type==='TEXT'&&n.name==='from')ui.view.text(n.id,'FROM 一位路过的陌生人');if(n.type==='TEXT'&&n.name==='date')ui.view.text(n.id,form.taken_on?.replaceAll('-','.')||'');}
 fieldIn(ui,'Field / Reply Textarea',{value:form.text,multiline:true,onInput:value=>{form.text=value;runtime.dirty=true;form.modified=true;}})?.setAttribute('aria-label','回柬寄语');
 const dateInput=fieldIn(ui,'Field / Capture Date Inline',{value:form.taken_on,label:'拍摄日期',onInput:value=>{form.taken_on=value;runtime.dirty=true;form.modified=true;}});
 if(dateInput){dateInput.type='date';dateInput.min='1900-01-01';dateInput.max=today();dateInput.setAttribute('aria-label','拍摄日期');}
 const fileInput=document.createElement('input');fileInput.type='file';fileInput.accept='image/jpeg,image/png,image/webp';fileInput.hidden=true;fileInput.setAttribute('aria-label','选择照片');fileInput.dataset.controlEvent='change';ui.view.scene.append(fileInput);
 fileInput.addEventListener('change',async()=>{
  const file=fileInput.files[0];if(!file)return;
  if(form.uncertain){feedback('请先核对上次提交结果');return;}
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12*1024*1024){feedback('请选择 12 MB 以内的 JPEG、PNG 或 WebP 照片');return;}
  if(form.photoId)api.request('/photos/'+form.photoId,{method:'DELETE'}).catch(()=>{});
  Object.assign(form,{file,photoId:null,prepared:null,uploaded:false,submitKey:null,signature:null});runtime.dirty=true;form.modified=true;navigate({...route,overlay:null},{replace:true,force:true});
 });
 ui.action(['＋ 更换照片','＋ 选择照片','选择照片'],()=>fileInput.click());
 if(route.overlay!=='success'){
  const section=ui.view.scene.querySelector('[data-layer="Section - 写一封回柬"]');
  const field=ui.view.scene.querySelector('[data-layer="Field / Reply Textarea"]');
  const content=section&&[...section.children].find(child=>child.contains(field));
  if(content){content.classList.add('flow-reply-content','design-scroll');const footer=[...section.children].find(child=>child!==content&&child.querySelector('[data-layer="Button / Primary"]'));footer?.classList.add('flow-reply-footer');}
  await privacyRow(ui,form,route);
 }
 if(form.file){const node=imageNodes(ui).find(n=>n.bounds[2]>200);if(node){const element=ui.view.elements.get(node.id),url=URL.createObjectURL(form.file);runtime.blobs.add(url);element.replaceChildren(Object.assign(document.createElement('img'),{src:url,className:'design-image',alt:'所选照片，尚未寄出'}));}ui.label('示例照片 · 非已上传','本地已选择 · 尚未寄出');}
 ui.action(['给TA回应','寄出这封回柬'],()=>work(async()=>{
  if(!form.file&&!form.uploaded){navigate({...route,overlay:'photo'},{replace:true,force:true});return;}
  if(!form.taken_on||form.taken_on>today()||form.taken_on<'1900-01-01'){navigate({...route,overlay:'date'},{replace:true,force:true});return;}
  if(count(form.text)>1000)throw {code:'INVALID_REPLY'};
  const signature=JSON.stringify([form.text,form.taken_on,form.visibility,form.people]);
  if(form.uncertain&&form.signature!==signature)throw {code:'REQUEST_CONFLICT'};
  if(form.signature!==signature){form.submitKey=key();form.signature=signature;}
  await reply({...route,overlay:'saving'},epoch);
  if(!form.photoId)form.photoId=(await send('/photos/prepare',{wish_id:route.wish,request_id:form.prepared??=key()})).data.photo.id;
  if(!form.uploaded){const result=await api.request('/photos/'+form.photoId+'/upload',{method:'POST',body:form.file,binary:true});if(!result.data.processed)throw {code:'PHOTO_PROCESSOR_NOT_READY'};form.uploaded=true;}
  let out;try{out=await send('/replies',{wish_id:route.wish,photo_id:form.photoId,text:form.text,taken_on:form.taken_on,visibility:form.visibility,request_id:form.submitKey});}catch(error){form.uncertain=!error.status||error.retryable;throw error;}
  if(form.visibility==='public_authorized'&&form.rights){try{await send('/replies/'+out.data.id+'/publication',{request_id:form.publicationKey??=key(),people_policy:form.people||'no_people',rights_confirmed:true});}catch{form.publicationPending=true;}}
  return out;
 },{onSuccess:out=>{if(!out)return;runtime.dirty=false;form.modified=false;form.completed=out.data.id;runtime.submission={kind:'reply',id:out.data.id,form};runtime.forms.delete(runtime.user.id+' reply '+route.wish);sessionStorage.removeItem('mowink-review05212-form:'+runtime.user.id+' reply '+route.wish);navigate({...route,overlay:'success',reply:out.data.id},{replace:true,force:true});},onFailure:async error=>{await reply({...route,overlay:null},epoch);feedback(errorText(error));}}));
 ui.action('作为回信人查看信箱',()=>navigate({page:'mail',tab:'replied',reply:form.completed||route.reply},{force:true}));
 ui.action('保存草稿',()=>{runtime.dirty=false;feedback('照片与填写内容已保留在本次编辑会话中');});
 if(route.overlay==='success'&&!form.file&&form.photoId){const node=imageNodes(ui).find(n=>n.bounds[2]>200);if(node)await photo(ui,node,'/photos/'+form.photoId,{epoch});}
 if(route.overlay==='success'&&form.publicationPending)feedback('回柬已私密寄出，公开授权未完成，可稍后重试');
}
function today(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
