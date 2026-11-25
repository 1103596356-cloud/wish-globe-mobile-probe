'use strict';
const fs=require('node:fs');const path=require('node:path');const {read,uuid}=require('../lib/cloud.cjs');
const regions=require('../lib/regions.json');
const escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
module.exports=async function(req,res){
  res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('X-Content-Type-Options','nosniff');
  if(req.method!=='GET'&&req.method!=='HEAD'){res.setHeader('Allow','GET, HEAD');res.statusCode=405;return res.end('Read only');}
  const id=new URL(req.url,'https://local.invalid').searchParams.get('wish');
  let content='',state='fail',message='云端读取暂未成功，请点击刷新列表重试。';
  try{
    const rows=await read(new URLSearchParams(id&&uuid(id)?{id}:{}));
    const cards=rows.map(row=>'<article><p>'+escape(row.text)+'</p><p>区域：'+escape(regions[row.region_code]||row.region_code)+'</p><p class="id">愿望 ID：'+escape(row.id)+'</p><pre>'+escape(JSON.stringify(row,null,2))+'</pre></article>').join('');
    content='<h3>服务端实时读取结果</h3><p>以下内容由服务器直接查询 Supabase 后返回，关闭 JavaScript 也能看到；不是预置演示内容。</p>'+cards;
    if(!rows.length)content+='<p>没有可公开读取的记录</p>';
    state='pass';message='游客云端查询成功（服务端实时读取），共 '+rows.length+' 条。';
  }catch{}
  let html=fs.readFileSync(path.join(process.cwd(),'template.html'),'utf8');
  html=html.replace('<!--SERVER_RESULTS-->',content).replace('网页已加载，准备连接云端…',escape(message)).replace('id="status"','id="status" data-state="'+state+'"');
  res.statusCode=200;return res.end(req.method==='HEAD'?'':html);
};
