// Waiting is independent of error banners and is suppressed for fast requests.
let active=null,timer=null,pending=null;
export function routeStatus(message,{kind='loading',retry,back}={}){
  if(kind==='loading'){
    if(timer||pending)return pending;
    if(active){active.remove();active=null;}
    timer=setTimeout(()=>{timer=null;pending=document.createElement('aside');pending.className='motion-loading';pending.setAttribute('role','status');pending.setAttribute('aria-label',message);const img=document.createElement('img');img.src='/h5-preview-05212/assets/loading.svg';img.alt='';pending.append(img);document.body.append(pending);},160);
    return null;
  }
  clearRouteStatus();active=document.createElement('aside');active.className='route-status';active.setAttribute('aria-live','polite');document.body.append(active);
  active.dataset.kind=kind;const text=document.createElement('span');text.textContent=message;active.append(text);
  for(const [label,fn]of [['重试',retry],['返回',back]])if(fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',fn);active.append(b);}
  active.setAttribute('role','alert');return active;
}
export function clearRouteStatus(){clearTimeout(timer);timer=null;pending?.remove();pending=null;active?.remove();active=null;}
