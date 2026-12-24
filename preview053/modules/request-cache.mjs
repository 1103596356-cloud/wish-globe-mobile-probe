const superseded=()=>new DOMException('Request superseded','AbortError');

export function createReadCache({max=96,copy=value=>value}={}){
  const entries=new Map(),pending=new Map();
  const discard=entry=>{
    if(pending.get(entry.key)===entry)pending.delete(entry.key);
    entry.connection.abort(superseded());
  };
  function clear(predicate=()=>true){
    for(const key of entries.keys())if(predicate(key))entries.delete(key);
    // Existing readers can finish. A write detaches their pending result
    // immediately so nobody can observe it through a subsequent read.
    for(const [key,entry] of pending)if(predicate(key)){pending.delete(key);entry.cacheable=false;}
  }
  function read(key,load,{signal,ttl=0}={}){
    if(signal?.aborted)return Promise.reject(signal.reason);
    const hit=entries.get(key);
    if(hit?.expires>Date.now())return Promise.resolve(copy(hit.value));
    if(hit)entries.delete(key);
    let entry=pending.get(key);
    if(!entry){
      entry={key,connection:new AbortController(),users:0,cacheable:true};
      entry.promise=Promise.resolve().then(()=>load(entry.connection.signal)).then(value=>{
        if(ttl&&entry.cacheable&&!entry.connection.signal.aborted){
          entries.set(key,{value,expires:Date.now()+ttl});
          if(entries.size>max)entries.delete(entries.keys().next().value);
        }
        return value;
      }).finally(()=>{if(pending.get(key)===entry)pending.delete(key);});
      pending.set(key,entry);
    }
    entry.users++;
    return new Promise((resolve,reject)=>{
      function release(){
        signal?.removeEventListener('abort',cancel);
        if(--entry.users===0&&pending.get(key)===entry)discard(entry);
      }
      function cancel(){release();reject(signal.reason);}
      signal?.addEventListener('abort',cancel,{once:true});
      entry.promise.then(value=>{if(!signal?.aborted){release();resolve(copy(value));}},error=>{if(!signal?.aborted){release();reject(error);}});
    });
  }
  return {read,clear};
}
