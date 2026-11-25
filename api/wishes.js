'use strict';
const {read}=require('../lib/cloud.cjs');
module.exports=async function(req,res){
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({error:'READ_ONLY'});}
  try {
    const rows=await read(new URL(req.url,'https://local.invalid').searchParams);
    return res.status(200).json(rows);
  } catch(e) {
    const invalid=e.message==='INVALID_QUERY';
    return res.status(invalid?400:502).json({error:invalid?'INVALID_QUERY':'CLOUD_READ_FAILED',message:invalid?'查询参数无效':'服务端连接云端失败，请稍后重试'});
  }
};
