const uuid=value=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value||'');
// Transport-neutral payload. No permission request, subscription or simulated system notification.
export function notificationContent({unread=0,target=null}={}){
 return {title:'某刻 MOWINK',body:unread>1?'你收到了新的回柬':'远方有了新的回音',tag:'mowink-received',data:{path:'/h5-preview-05212/#'+new URLSearchParams({page:'mail',tab:'received',source:'notification',...(uuid(target)?{reply:target}:{})})}};
}
export function notificationLink(value){const url=new URL(value,location.origin);if(url.origin!==location.origin||url.pathname!=='/h5-preview-05212/')return null;const query=new URLSearchParams(url.hash.slice(1));return {page:'mail',tab:'received',source:'notification',...(uuid(query.get('reply'))?{reply:query.get('reply')}:{})};}
