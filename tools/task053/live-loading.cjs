const {chromium}=require('playwright');
const fs=require('node:fs/promises');
const assert=require('node:assert/strict');
const {join}=require('node:path');
const base=process.env.MOWINK_CHECK_URL||'http://127.0.0.1:9255/h5-preview-053/';
const output=process.env.MOWINK_CHECK_OUT||'task053-loading-results';
const remote='https://wish-globe-public-read.onrender.com';

(async()=>{
  const rows=[];
  await fs.mkdir(output,{recursive:true});
  const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,recordVideo:{dir:output}});
  const page=await context.newPage();page.on('pageerror',error=>console.log('pageerror',error.message));
  let searchMode='none',calls=0,finishSlow,wasCancelled=false;
  await context.route('**/api/v1/**',async route=>{
    const url=new URL(route.request().url()),query=url.pathname.endsWith('/regions')&&url.searchParams.has('q');
    if(query){
      calls++;
      if(searchMode==='fail'){await route.abort('internetdisconnected');return;}
      if(searchMode==='hold')await new Promise(resolve=>{finishSlow=resolve;});
    }
    try{
      const response=await context.request.get(remote+url.pathname+url.search,{timeout:18000,maxRetries:1});
      await route.fulfill({status:response.status(),contentType:response.headers()['content-type']||'application/json',body:await response.body()});
      await response.dispose();
    }catch(error){wasCancelled=true;console.log('read-through request:',error.message.split('\n')[0]);await route.abort().catch(()=>{});}
  });
  const search=()=>page.getByRole('button',{name:'搜索国家、城市或地区',exact:true});
  const home=()=>page.locator('#app>.scene[data-frame="850:135"]:not(.motion-pending):not(.motion-outgoing)');
  async function ready(frame){
    await page.waitForFunction(id=>document.querySelector('#app').dataset.routeState==='ready'&&!!document.querySelector('#app>.scene[data-frame="'+id+'"]:not(.motion-pending):not(.motion-outgoing)'),frame,{timeout:22000});
  }
  async function check(name,task){
    try{await task();rows.push({name,result:'PASS'});console.log('PASS',name);}
    catch(error){rows.push({name,result:'FAIL',reason:error.message});console.log('FAIL',name,error.message.split('\n')[0]);}
  }
  try{
    await page.goto(base);await ready('850:135');
    await check('slow search: local icon only, nearby control stays operable',async()=>{
      searchMode='hold';
      await search().click();
      await page.locator('.mobile-results-count[data-pending-request] .local-wait').waitFor({timeout:4000});
      assert.equal(await page.locator('body>.motion-loading,#app>.local-wait').count(),0);
      const pendingSearch=page.locator('#app>.scene[data-frame="850:372"]:not(.motion-pending)');
      assert.equal(await pendingSearch.getAttribute('inert'),null);
      await page.screenshot({path:join(output,'slow-local.png')});
      await pendingSearch.getByRole('button',{name:'返回',exact:true}).click();finishSlow?.();
      await ready('850:135');
      await home().getByRole('button',{name:'附近愿望',exact:true}).click();await ready('850:537');
      assert.equal(await page.locator('.local-wait').count(),0);
    });
    await check('injected offline failure and real retry',async()=>{
      searchMode='fail';
      await search().click();
      await page.getByRole('alert').waitFor({timeout:12000});
      assert.equal(await page.locator('.local-wait').count(),0);
      assert.equal(await page.locator('#app').getAttribute('data-route-state'),'error');
      searchMode='none';
      await page.getByRole('button',{name:'重试'}).click();
      await ready('850:843');
      assert.ok(await page.locator('.record-card').count()>0);
    });
    await check('cache back and re-entry: no network repeat or waiting symbol',async()=>{
      const before=calls;
      await page.evaluate(()=>{
        window.observedWait=0;
        new MutationObserver(()=>{window.observedWait+=document.querySelectorAll('.local-wait').length;}).observe(document.body,{childList:true,subtree:true});
      });
      await page.getByRole('button',{name:'返回',exact:true}).click();
      await ready('850:537');
      await search().click();
      await ready('850:843');
      assert.equal(calls,before);
      assert.equal(await page.evaluate(()=>window.observedWait),0);
    });
  }finally{
    finishSlow?.();
    const timings=await page.evaluate(()=>window.MOWINK_ROUTE_TIMINGS||[]).catch(()=>[]);
    const video=page.video();
    await context.close();
    if(video)await video.saveAs(join(output,'loading-run.webm'));
    await browser.close();
    await fs.writeFile(join(output,'results.json'),JSON.stringify({base,scope:'Browser with real public API read-through. Failure and timing deliberately injected. No mocked data.',rows,calls,wasCancelled,timings},null,2));
    if(rows.some(row=>row.result==='FAIL'))process.exitCode=1;
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
