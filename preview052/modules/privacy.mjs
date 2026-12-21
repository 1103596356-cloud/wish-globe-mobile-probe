import {runtime,model,navigate} from './runtime.mjs';
import {renderScene} from './scene.mjs';
import {bindControl} from './interaction.mjs';
import {bindings} from './design-bindings.mjs';
export async function privacyRow(ui,form,route){
 const source=await model('1013:70');if(!ui.view.scene.isConnected)return;
 const field=ui.model.nodes.find(n=>n.name==='Field / Reply Textarea');const element=field?ui.view.elements.get(field.id):null;if(!element)return;
 const holder=document.createElement('div');holder.className='design-layer flow-privacy-row';Object.assign(holder.style,{left:'0',top:'127px',width:'100%',height:'63px'});element.parentElement.append(holder);
 const content=holder.closest('.flow-reply-content');if(content){const spacer=document.createElement('div');spacer.className='flow-reply-spacer';const h=holder.getBoundingClientRect().bottom-content.getBoundingClientRect().top+content.scrollTop+20;spacer.style.top=Math.ceil(h)+'px';content.append(spacer);}
 const view=renderScene(holder,source,{production:true});view.scene.style.minHeight='63px';view.scene.style.height='63px';
 for(const n of source.nodes)if(n.type==='TEXT')view.text(n.id,n.name==='label'?'可见范围':n.name==='value'?(form.visibility==='public_authorized'?'已授权公开':'仅寄柬人可见'):n.text);
 view.on(source.nodes[0].id,()=>navigate({...route,overlay:'visibility'},{force:true}),'选择可见范围');
 if(['visibility','people','rights'].includes(route.overlay))await privacyOverlay(ui,form,route);
}
async function privacyOverlay(ui,form,route){
 const confirmation=route.overlay==='rights';const source=await model(confirmation?'1058:297':route.overlay==='people'?'1052:268':'1052:300');
 if(!ui.view.scene.isConnected)return;
 const shell=document.createElement('div');shell.className='privacy-overlay';shell.setAttribute('role','dialog');shell.setAttribute('aria-modal','true');
 const backdrop=document.createElement('div');backdrop.className='privacy-backdrop';shell.append(backdrop);
 const holder=document.createElement('div');holder.className=confirmation?'privacy-dialog':'privacy-sheet';holder.style.height=source.height+'px';shell.append(holder);ui.view.scene.append(shell);
 const view=renderScene(holder,source,{production:true});view.scene.style.minHeight=source.height+'px';view.scene.style.height=source.height+'px';const control=bindings(view,source);
 const close=()=>navigate({...route,overlay:null},{replace:true,force:true});backdrop.dataset.modalBackdrop='true';bindControl(backdrop,close,{label:'关闭浮层'});
 if(route.overlay==='visibility'){
  control.label('是否继续接收回柬？','谁可以看这封回柬？');control.label('持续开放','仅寄柬人可见');control.label('暂停接收','明确授权后公开');
  control.action('持续开放',()=>{form.visibility='private';form.rights=false;runtime.dirty=true;close();});
  control.action('暂停接收',()=>navigate({...route,overlay:'people'},{replace:true,force:true}));
 }else if(route.overlay==='people'){
  control.label('希望收到多少回信？','公开照片中的人像授权');
  const pairs=[['不限数量','无可识别人像','no_people'],['最多 5 封','已征得人像授权','consented'],['最多 20 封','整张照片遮蔽','blur_all']];
  for(const [original,label,policy]of pairs){control.label(original,label);control.action(original,()=>{form.pendingPolicy=policy;navigate({...route,overlay:'rights'},{replace:true,force:true});});}
 }else{
  control.label('SAVE DRAFT','PHOTO AUTHORIZATION');control.label('保存这封愿望？','授权公开这张照片？');control.label('你还有未保存的内容。保存为草稿，下次可以继续编辑。','我确认有权公开此照片，并按所选方式处理人像。未经确认，照片保持私密。');control.label('保存草稿','确认授权');control.label('不保存，直接离开','保持私密');control.label('点击弹层外部，继续编辑','');
  control.action('保存草稿',()=>{form.visibility='public_authorized';form.people=form.pendingPolicy;form.rights=true;runtime.dirty=true;close();});control.action('不保存，直接离开',()=>{form.visibility='private';form.rights=false;close();});
 }
 control.action('取消',close);
}
