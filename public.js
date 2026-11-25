(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const labels = new Map(window.WISH_REGIONS);
  const validId = id => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  let cursor = null, busy = false;
  function status(state, text) { $('status').dataset.state=state;$('status').textContent=text; }
  async function query(extra) {
    const params = new URLSearchParams(extra),controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    try {
      const response = await fetch('/api/wishes?'+params,{cache:'no-store',signal:controller.signal});
      if(!response.ok)throw new Error('云端查询 HTTP '+response.status);
      const rows=await response.json();if(!Array.isArray(rows))throw new Error('云端返回格式异常');return rows;
    } finally { clearTimeout(timer); }
  }
  function error(e) { status('fail','云端读取失败：'+(e.name==='AbortError'?'12 秒连接超时':e.message)+'。如上方已有服务端结果，可直接核对该记录。'); }
  function render(row) {
    const card=document.createElement('article');
    const text=document.createElement('p');text.textContent=row.text;
    const region=document.createElement('p');region.textContent='区域：'+(labels.get(row.region_code)||row.region_code);
    const id=document.createElement('p');id.className='id';id.textContent='愿望 ID：'+row.id;
    const button=document.createElement('button');button.textContent='查看详情';button.onclick=()=>detail(row.id);
    card.append(text,region,id,button);$('list').append(card);
  }
  async function feed(reset) {
    if(busy)return;busy=true;$('refresh').disabled=true;$('more').disabled=true;$('region').disabled=true;
    if(reset){cursor=null;$('list').replaceChildren();}
    status('running','游客正在连接 Supabase，读取公开愿望…');
    try {
      const filter={};
      if($('region').value)filter.region=$('region').value;
      if(cursor){filter.before=cursor.created_at;filter.before_id=cursor.id;}
      const rows=await query(filter),page=rows.slice(0,5);
      page.forEach(render);if(page.length)cursor=page.at(-1);
      $('more').disabled=rows.length<=5;
      status('pass','游客云端查询成功，本页 '+page.length+' 条。数据来自真实 Supabase API。');
    } catch(e) { error(e); }
    finally { busy=false;$('refresh').disabled=false;$('region').disabled=false; }
  }
  async function detail(id) {
    if(!validId(id)){status('fail','请输入完整的愿望 UUID');return;}
    $('wishId').value=id;$('detail').textContent='正在读取云端详情…';
    try {
      const rows=await query({id});
      if(!rows.length){$('detail').textContent='没有可公开读取的记录';status('pass','游客查询完成：记录不存在或未公开。');return;}
      const row=rows[0];$('detail').textContent=JSON.stringify({...row,region_label:labels.get(row.region_code)||row.region_code},null,2);
      const url=new URL(location.href);url.searchParams.set('wish',id);history.replaceState(null,'',url);
      status('pass','游客已读取真实云端愿望 '+row.id+'；请核对文字与区域。');
    } catch(e) { $('detail').textContent='';error(e); }
  }
  for(const [code,label] of labels){const option=document.createElement('option');option.value=code;option.textContent=label;$('region').append(option);}
  $('refresh').onclick=()=>feed(true);$('region').onchange=()=>feed(true);$('more').onclick=()=>feed(false);
  $('lookup').onclick=()=>detail($('wishId').value.trim());
  (async()=>{await feed(true);const id=new URL(location.href).searchParams.get('wish');if(id)await detail(id);})();
})();
