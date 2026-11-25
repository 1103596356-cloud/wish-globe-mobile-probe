'use strict';
const URL_BASE='https://fpxihvyjajswouvztwwa.supabase.co';
const KEY='sb_publishable_mn8s2l4JBy4F7MjzFH9nkw_C8VJMQMo';
const FIELDS='id,text,region_code,status,reply_limit,receive_days,expires_at,created_at,updated_at';
const uuid=x=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
function params(input) {
  const query=new URLSearchParams({select:FIELDS,status:'eq.published',order:'created_at.desc,id.desc',limit:'6'});
  for(const key of input.keys())if(!['id','region','before','before_id'].includes(key)||input.getAll(key).length!==1)throw new Error('INVALID_QUERY');
  const id=input.get('id'),region=input.get('region'),before=input.get('before'),beforeId=input.get('before_id');
  if(id){if(!uuid(id))throw new Error('INVALID_QUERY');query.set('id','eq.'+id);}
  if(region){if(!/^[a-z][a-z0-9/-]{1,79}$/.test(region))throw new Error('INVALID_QUERY');query.set('region_code','eq.'+region);}
  if(before||beforeId){
    if(!before||!uuid(beforeId||'')||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(before)||!Number.isFinite(Date.parse(before)))throw new Error('INVALID_QUERY');
    query.set('or','(created_at.lt.'+before+',and(created_at.eq.'+before+',id.lt.'+beforeId+'))');
  }
  return query;
}
async function read(input, fetcher=fetch) {
  const query=params(input),controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),8000);
  try {
    const response=await fetcher(URL_BASE+'/rest/v1/wishes?'+query,{headers:{apikey:KEY},signal:controller.signal,redirect:'error'});
    if(!response.ok)throw new Error('UPSTREAM_'+response.status);
    const rows=await response.json();
    if(!Array.isArray(rows)||rows.some(row=>row.status!=='published'))throw new Error('INVALID_UPSTREAM');
    return rows.map(row=>Object.fromEntries(FIELDS.split(',').map(k=>[k,row[k]])));
  } finally { clearTimeout(timer); }
}
module.exports={read,params,uuid};
