import assert from 'node:assert/strict';
import {createReadCache} from '../../preview053/modules/request-cache.mjs';

const cache=createReadCache({copy:structuredClone});
const first=new AbortController(),second=new AbortController();
let finish,connection,requests=0;
function load(signal){
  requests++;connection=signal;
  return new Promise(resolve=>{finish=resolve;});
}
const a=cache.read('public:regions',load,{signal:first.signal,ttl:30000});
const b=cache.read('public:regions',load,{signal:second.signal,ttl:30000});
await Promise.resolve();
first.abort();
await assert.rejects(a,{name:'AbortError'});
assert.equal(connection.aborted,false);
finish({result:[1]});
const result=await b;
result.result.push(2);
assert.deepEqual(await cache.read('public:regions',load),{result:[1]});
assert.equal(requests,1);
cache.clear();
assert.deepEqual(await cache.read('public:regions',()=>({result:[3]})),{result:[3]});

const abort=new AbortController();
const pending=cache.read('private:wishes',load,{signal:abort.signal});
await Promise.resolve();
abort.abort();await assert.rejects(pending,{name:'AbortError'});
assert.equal(connection.aborted,true);
const old=cache.read('private:wishes',load,{ttl:30000});
await Promise.resolve();
cache.clear(key=>key.startsWith('private:'));
const fresh=cache.read('private:wishes',()=>({result:[5]}),{ttl:30000});
finish({result:[4]});
assert.deepEqual(await old,{result:[4]});
assert.deepEqual(await fresh,{result:[5]});
assert.deepEqual(await cache.read('private:wishes',load),{result:[5]});
console.log('read cache: deduplication, per-consumer cancellation, copy isolation and write invalidation passed');
