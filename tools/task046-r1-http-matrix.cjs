'use strict';
// Actual genuine A HTTPS state transitions. Full cross-interface snapshots are
// independently checked for each source/target in wish-state-r1.sql (rolled back).
const fs=require('fs'),assert=require('node:assert/strict'),crypto=require('crypto');const {session,call,good,R,save,cfg}=require('./task046-r1-cloud.cjs');
const out=cfg.root+'/audit/2026-12-08/task046-r1/http-state-matrix.json',rows=[],extras=[],id=n=>'04718000-0000-4000-8000-'+String(n).padStart(12,'0');let last=0;
async function http(p,m='GET',b){const left=900-(Date.now()-last);if(left>0)await new Promise(r=>setTimeout(r,left));last=Date.now();return call(p,m,b);}
async function state(w){const r=await http('/api/v1/me/wishes/'+w);return r.status===200?r.data.data:{http_status:r.status,code:r.data.error.code};}
function store(){fs.writeFileSync(out,JSON.stringify({scope:'real A JWT HTTP; full-state count uses explicit SQL/Storage-metadata fixture, no actual C photo; no SMS',rows,extras},null,2));}
async function operation(source,target,w,{method='PATCH',status,code,body}={}){const before=await state(w),r=await http('/api/v1/me/wishes/'+w,method,method==='PATCH'?body||{status:target}:undefined),after=await state(w);const row={source,target,method,wish_id:w,expected_http_status:status,actual_http_status:r.status,error_code:r.data?.error?.code||null,before,after,passed:r.status===status&&(!code||r.data?.error?.code===code)&&(status>=400?JSON.stringify(before)===JSON.stringify(after):true)};rows.push(row);store();assert(row.passed,JSON.stringify({source,target,status:r.status,code:row.error_code}));console.log('PASS '+source+' -> '+target+' '+r.status);}
(async()=>{try{await session();const sources=['draft','open','paused','expired','full','withdrawn','deleted'];
for(let n=1;n<=sources.length;n++){const source=sources[n-1],w=id(n),denied=source==='deleted'?410:400,code=source==='deleted'?'WISH_DELETED':'INVALID_STATUS_TRANSITION';for(const target of ['open','paused','expired','full'])await operation(source,target,w,{status:denied,code});
 if(source==='deleted'){for(const target of ['draft','published','withdrawn'])await operation(source,target,w,{status:410,code:'WISH_DELETED'});await operation(source,'deleted',w,{method:'DELETE',status:200});continue;}
 if(source==='draft'){await operation(source,'withdrawn',w,{status:400,code:'INVALID_STATUS_TRANSITION'});await operation(source,'draft',w,{status:200});await operation(source,'deleted',id(8),{method:'DELETE',status:200});await operation(source,'published',w,{status:200});await http('/api/v1/me/wishes/'+w,'DELETE');continue;}
 await operation(source,'draft',w,{status:400,code:'INVALID_STATUS_TRANSITION',body:{status:'draft',text:''}});
 if(source==='withdrawn'){await operation(source,'withdrawn',w,{status:200});await operation(source,'published',w,{status:200});await http('/api/v1/me/wishes/'+w,'PATCH',{status:'withdrawn'});}
 else{await operation(source,'published',w,{status:200});await operation(source,'withdrawn',w,{status:200});await http('/api/v1/me/wishes/'+w,'PATCH',{status:'published'});}
 await operation(source,'deleted',w,{method:'DELETE',status:200});}
for(const target of ['withdrawn','deleted','open','paused','expired','full']){const body={text:'TEST_ONLY R1 invalid create',region_code:'cn/shandong/qingdao/shinan',status:target,request_id:crypto.randomUUID()},r=await http('/api/v1/wishes','POST',body);extras.push({target,status:r.status,code:r.data?.error?.code});store();assert.equal(r.status,400);assert.equal(r.data.error.code,'INVALID_STATUS_TRANSITION');}
assert.equal(rows.length,56);R.steps.push({name:'56_real_HTTP_state_combinations',status:'PASS'});save();store();console.log('PASS all 56 HTTP source/target combinations and six forbidden creates');
}catch(e){fs.writeFileSync(out+'.failure.txt',String(e.message));console.error(e);process.exitCode=2;}})();
