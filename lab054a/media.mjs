export function mediaCache(){
  const ready=new Map(),pending=new Map();
  let mode='normal';
  function reset(next=mode){
    mode=next;
    for(const request of pending.values())request.controller.abort();
    for(const photo of ready.values())URL.revokeObjectURL(photo.url);
    pending.clear();ready.clear();
  }
  function retain(ids){
    for(const [id,request] of pending)if(!ids.has(id)){
      pending.delete(id);request.controller.abort();
    }
  }
  function load(photo){
    if(ready.has(photo.id))return Promise.resolve(ready.get(photo.id));
    if(pending.has(photo.id))return pending.get(photo.id).task;
    const controller=new AbortController(),signal=controller.signal;
    const task=(async()=>{
      if(mode==='slow')await new Promise((resolve,reject)=>{
        const timer=setTimeout(resolve,1100);
        signal.addEventListener('abort',()=>{clearTimeout(timer);reject(signal.reason);},{once:true});
      });
      signal.throwIfAborted();
      if(mode==='offline')throw Error('CONTROLLED_OFFLINE');
      const address=new URL(photo.url,location.href);
      if(address.origin!==location.origin||!address.pathname.startsWith(new URL('./assets/',location.href).pathname))throw Error('LAB_ASSET_ONLY');
      const response=await fetch(address,{signal});
      if(!response.ok||!response.headers.get('content-type')?.startsWith('image/'))throw Error('CONTROLLED_IMAGE_UNAVAILABLE');
      const file=await response.blob();
      signal.throwIfAborted();
      const url=URL.createObjectURL(file);
      try{
        const img=new Image();img.src=url;
        await img.decode();
        signal.throwIfAborted();
        const data={url,width:img.naturalWidth,height:img.naturalHeight};
        ready.set(photo.id,data);
        return data;
      }catch(error){URL.revokeObjectURL(url);throw error;}
    })();
    pending.set(photo.id,{task,controller});
    task.finally(()=>{if(pending.get(photo.id)?.task===task)pending.delete(photo.id);}).catch(()=>{});
    return task;
  }
  return {ready,load,reset,retain};
}
