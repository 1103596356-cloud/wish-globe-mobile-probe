// The existing frozen inline-feedback banner carries transitional state when a
// route has no dedicated loading/error board. It is independent of remote models.
let active=null;
export function routeStatus(message,{kind='loading',retry,back}={}){
  if(!active){active=document.createElement('aside');active.className='route-status';active.setAttribute('aria-live','polite');document.body.append(active);}
  active.dataset.kind=kind;active.replaceChildren();
  const text=document.createElement('span');text.textContent=message;active.append(text);
  for(const [label,fn]of [['重试',retry],['返回',back]])if(fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',fn);active.append(b);}
  active.setAttribute('role',kind==='error'?'alert':'status');return active;
}
export function clearRouteStatus(){active?.remove();active=null;}
