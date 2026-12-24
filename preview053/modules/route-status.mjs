let active=null;
const iconUrl='/h5-preview-053/assets/loading.svg';

export function localWait(target,label,{delay=300}={}){
  if(!target)return ()=>{};
  let marker=null;
  const timer=setTimeout(()=>{
    if(!target.isConnected)return;
    marker=document.createElement('span');
    marker.className='local-wait';
    marker.setAttribute('role','status');
    marker.setAttribute('aria-label',label);
    const graphic=document.createElement('img');graphic.src=iconUrl;graphic.alt='';
    marker.append(graphic);target.append(marker);
    target.dataset.pendingRequest='';
  },delay);
  return ()=>{
    clearTimeout(timer);
    if(marker){marker.remove();delete target.dataset.pendingRequest;}
  };
}

export function routeStatus(message,{retry,back}={}){
  clearRouteStatus();
  active=document.createElement('aside');
  active.className='route-status';active.dataset.kind='error';active.setAttribute('role','alert');
  const text=document.createElement('span');text.textContent=message;active.append(text);
  for(const [label,fn] of [['重试',retry],['返回',back]])if(fn){
    const button=document.createElement('button');button.type='button';button.textContent=label;
    button.addEventListener('click',fn);active.append(button);
  }
  document.body.append(active);
  return active;
}
export function clearRouteStatus(){active?.remove();active=null;}
