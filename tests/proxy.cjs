'use strict';
// Preserve the existing Render build command. Install exact locked dependencies
// at build time only; no npm process is launched on a request path.
if(require.main===module){try{require.resolve('sharp');}catch{require('node:child_process').execFileSync('npm',['ci','--ignore-scripts','--no-audit','--no-fund'],{cwd:require('node:path').join(__dirname,'..'),stdio:'inherit'});}}
const assert=require('node:assert/strict');
const {params,read}=require('../lib/cloud.cjs');
const handler=require('../api/wishes.js');
(async()=>{
  for(const query of ['select=*','status=eq.draft','owner_id=x','url=https://example.com','before=bad&before_id=bad','id=x','region=x),id.neq.null','id=a&id=b'])assert.throws(()=>params(new URLSearchParams(query)));
  let called=false;
  const rows=await read(new URLSearchParams(),async(url,options)=>{
    called=true;const target=new URL(url);assert.equal(target.origin,'https://fpxihvyjajswouvztwwa.supabase.co');
    assert.equal(target.searchParams.get('status'),'eq.published');assert.equal(options.headers.Authorization,undefined);assert.equal(options.headers.apikey.startsWith('sb_publishable_'),true);
    return {ok:true,json:async()=>[{id:'test',status:'published',text:'<script>bad</script>',owner_id:'private',phone:'private'}]};
  });
  assert(called);assert.equal('owner_id' in rows[0],false);assert.equal('phone' in rows[0],false);
  const res={setHeader(){},status(code){this.code=code;return this;},json(body){this.body=body;return this;}};
  await handler({method:'POST',url:'/api/wishes'},res);assert.equal(res.code,405);assert.equal(res.body.error,'READ_ONLY');
  await handler({method:'GET',url:'/api/wishes?select=*'},res);assert.equal(res.code,400);
  if(require.main===module)await require('node:util').promisify(require('node:child_process').execFile)(process.execPath,[require('node:path').join(__dirname,'replies.cjs')]);
  if(require.main===module)await require('node:util').promisify(require('node:child_process').execFile)(process.execPath,[require('node:path').join(__dirname,'trusted-upload.cjs')]);
  if(require.main===module)await require('node:util').promisify(require('node:child_process').execFile)(process.execPath,[require('node:path').join(__dirname,'sms-relay.cjs')]);
  if(require.main===module)await require('node:util').promisify(require('node:child_process').execFile)(process.execPath,[require('node:path').join(__dirname,'reply-context.cjs')]);
  if(require.main===module)await require('node:util').promisify(require('node:child_process').execFile)(process.execPath,[require('node:path').join(__dirname,'mailbox.cjs')]);
  if(require.main===module)await require('node:util').promisify(require('node:child_process').execFile)(process.execPath,[require('node:path').join(__dirname,'v1.cjs')]);
  if(require.main===module)await require('node:util').promisify(require('node:child_process').execFile)(process.execPath,[require('node:path').join(__dirname,'upstream-errors.cjs')]);
  if(require.main===module)await require('node:util').promisify(require('node:child_process').execFile)(process.execPath,[require('node:path').join(__dirname,'public-privacy.cjs')]);
  if(require.main===module)await require('node:util').promisify(require('node:child_process').execFile)(process.execPath,[require('node:path').join(__dirname,'publication-v2.cjs')]);
  if(require.main===module)await require('node:util').promisify(require('node:child_process').execFile)(process.execPath,[require('node:path').join(__dirname,'task046.cjs')]);
  console.log('PASS: fixed upstream, anonymous public projection, strict query allowlist, GET-only');
})().catch(e=>{console.error(e);process.exitCode=1;});
