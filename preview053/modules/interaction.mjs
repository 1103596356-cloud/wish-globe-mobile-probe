import {bindMotionPress,installWishDrag} from './motion.mjs';
// One binding registry for native layer controls, keyboard activation, and audit metadata.
const handlers=new WeakMap();
export let activeControl=null;
export function bindControl(element,handler,{label,role='button',eventType='click'}={}){
  if(!element)return;
  const previous=handlers.get(element);
  if(previous){element.removeEventListener(previous.type,previous.invoke);element.removeEventListener('keydown',previous.keyboard);}
  element.setAttribute('role',element.getAttribute('role')==='checkbox'?'checkbox':role);
  element.tabIndex=0;
  if(label)element.setAttribute('aria-label',label);
  element.dataset.controlEvent=eventType+' + keyboard';bindMotionPress(element);
  element.style.cursor='pointer';element.style.pointerEvents='auto';
  const invoke=event=>{if(element.inert||element.closest('[inert]')||element.getAttribute('aria-disabled')==='true')return;event.stopPropagation();element.dataset.controlActivations=String(Number(element.dataset.controlActivations||0)+1);const prior=activeControl;activeControl=element;try{handler(event);}finally{activeControl=prior;}};
  const keyboard=event=>{if(event.target===element&&(event.key==='Enter'||event.key===' ')){event.preventDefault();invoke(event);}};
  handlers.set(element,{type:eventType,invoke,keyboard});element.addEventListener(eventType,invoke);element.addEventListener('keydown',keyboard);
}
export function disableControl(element,reason){
  if(!element)return;
  element.setAttribute('role',element.getAttribute('role')||'button');element.setAttribute('aria-disabled','true');element.tabIndex=-1;
  element.dataset.controlEvent='disabled';element.dataset.disabledReason=reason;element.title=reason;element.style.cursor='default';
}
export function annotateInput(input,node){if(!input)return;input.dataset.controlEvent='input/change';input.dataset.figmaControl=node;}
export function topModal(scene){
  const surfaces=[...scene.querySelectorAll('.privacy-overlay,[data-layer^="Dialog /"],[data-layer^="Sheet /"]')].filter(e=>!e.dataset.layer?.includes('Handle')&&e.getBoundingClientRect().width>150&&!e.closest('.record-card'));
  const cancel=scene.querySelector('[data-layer="Button / Cancel Sheet"]');
  if(cancel&&!surfaces.length)surfaces.push(cancel.parentElement.parentElement);
  return surfaces.at(-1)||null;
}
export function settleModal(view){
  if(!view?.scene?.isConnected)return;
  const scene=view.scene,modal=topModal(scene);if(!modal||view.settledModal===modal)return;view.settledModal=modal;
  modal.dataset.modalSurface='true';modal.style.pointerEvents='auto';modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');
  const explicitBackdrops=[...scene.querySelectorAll('[data-control-event][data-layer*="Backdrop"],[data-control-event][data-layer*="Scrim"],[data-control-event][data-layer*="Dimmer"],[data-control-event][data-layer*="遮罩"],[data-modal-backdrop]')];
  const backdrop=explicitBackdrops.at(-1);
  // Inert the globe host itself so freshly drawn marker buttons stay behind the modal.
  for(const host of scene.querySelectorAll('.globe-native'))if(!modal.contains(host)){host.inert=true;host.dataset.modalOccluded='true';}
  for(const control of scene.querySelectorAll('[data-control-event],button,input,textarea,[role=button],[role=radio],[role=checkbox],canvas')){
    if(modal.contains(control)||control.contains(modal)||control===backdrop)continue;
    control.inert=true;control.dataset.modalOccluded='true';
  }
  // Sheet handles are a visual cue in the frozen sheet, and an existing close
  // operation is reused for a downward gesture. The visible handle stays intact.
  const handle=modal.querySelector('[data-layer="Sheet / Handle"]');
  if(handle&&view.dismissModal&&!installWishDrag(view,modal,view.dismissGesture||view.dismissModal)){
    handle.dataset.controlEvent='pointer down/up: swipe down to close';handle.style.pointerEvents='auto';handle.style.touchAction='none';
    let pointer=null;handle.addEventListener('pointerdown',e=>{pointer={id:e.pointerId,y:e.clientY};handle.setPointerCapture(e.pointerId);});
    handle.addEventListener('pointerup',e=>{if(pointer?.id===e.pointerId&&e.clientY-pointer.y>=28)view.dismissModal();pointer=null;});
    handle.addEventListener('pointercancel',()=>{pointer=null;});
  }
  if(view.dismissModal&&!backdrop&&!modal.classList.contains('privacy-overlay'))scene.addEventListener('click',event=>{if(!modal.contains(event.target)&&!event.target.closest('[data-control-event]'))view.dismissModal();},{signal:view.signal});
}
