'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const wish='bbc8fc25-747b-4604-a77a-6ea1519519c1';
const source=fs.readFileSync(path.join(__dirname,'../replies.js'),'utf8');
const adapter=fs.readFileSync(path.join(__dirname,'../reply-auth.js'),'utf8');
const tick=()=>new Promise(r=>setImmediate(r));
async function page({search='',store=new Map(),logged=true,replyFetch}={}){
 const nodes=new Map();const node=id=>{if(!nodes.has(id))nodes.set(id,{value:'',textContent:'',href:'',disabled:false,before(){},append(){},replaceChildren(){this.cleared=true;}});return nodes.get(id);};let calls=[];
 const context={URL,URLSearchParams,AbortSignal,setTimeout,clearTimeout,Promise,console,TextEncoder,location:{hostname:'wish-globe-public-read.onrender.com',origin:'https://wish-globe-public-read.onrender.com',search,href:'https://wish-globe-public-read.onrender.com/replies.html'+search},history:{replaceState(_a,_b,url){context.lastUrl=String(url);}},document:{getElementById:node,createElement:()=>node('new-'+nodes.size)},sessionStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},window:{MVP_BACKEND_TEST:{supabaseUrl:'https://fpxihvyjajswouvztwwa.supabase.co',publishableKey:'public',projectRef:'test'},supabase:{createClient:()=>({auth:{getUser:async()=>({data:{user:logged?{id:'real-test-fixture'}:null}}),getSession:async()=>({data:{session:logged?{access_token:'fixture-only'}:null}})}})}},fetch:async(url,opts)=>{calls.push(url);if(url.startsWith('/api/wishes'))return{ok:true,json:async()=>({rows:[{id:wish,region_code:'CN'}]})};if(replyFetch)return replyFetch(url,opts);return{ok:true,json:async()=>({rows:[]})};}};
 vm.createContext(context);vm.runInContext(source,context);await tick();await tick();return{context,node,calls,store};
}
(async()=>{
 let p=await page();await p.node('refresh').onclick();assert.match(p.node('readState').textContent,/缺少原愿望/);assert.equal(p.calls.length,0);
 p=await page({search:'?wish='+wish});assert.equal(p.node('wish').value,wish);assert.match(p.node('replyLogin').href,new RegExp(wish));assert.match(p.node('readState').textContent,/已读取 0/);assert.equal(p.node('refresh').disabled,false);
 const authContext={window:{},location:{search:'?wish='+wish},URLSearchParams,document:{getElementById:()=>p.node('replyReturn')},sessionStorage:{getItem:k=>p.store.get(k),setItem:(k,v)=>p.store.set(k,v)}};vm.runInNewContext(adapter,authContext);assert.equal(p.node('replyReturn').href,'/replies.html?wish='+wish);
 const restored=await page({store:p.store});assert.equal(restored.node('wish').value,wish);assert.match(restored.context.lastUrl,new RegExp(wish));
 p=await page({search:'?wish='+wish,logged:false});await p.node('refresh').onclick();assert.match(p.node('readState').textContent,/请先使用现有手机号登录/);assert.equal(p.node('refresh').disabled,false);
 let release;p=await page();p.node('wish').value=wish;p.context.fetch=async()=>new Promise(r=>{release=r;});const first=p.node('refresh').onclick();await tick();assert.equal(p.node('refresh').disabled,true);assert.match(p.node('readState').textContent,/正在核验/);await p.node('refresh').onclick();release({ok:false,status:503,json:async()=>({error:'UPSTREAM_503'})});await first;assert.equal(p.node('refresh').disabled,false);assert.match(p.node('readState').textContent,/HTTP 503/);assert.equal(p.node('replies').cleared,undefined);
 console.log('PASS: wish survives login/return, empty ID prevents requests, refresh progress and duplicate protection, errors preserve list, guest denial');
})().catch(e=>{console.error(e);process.exitCode=1;});
