const {chromium}=require('playwright');
const {PNG}=require('pngjs');
const fs=require('node:fs/promises');
const assert=require('node:assert/strict');
const {join}=require('node:path');
const base=process.env.MOWINK_CHECK_URL||'http://127.0.0.1:9256/h5-preview-053/';
const remote='https://wish-globe-public-read.onrender.com';
const out=process.env.MOWINK_CHECK_OUT||'task053-motion-results';
const frameIds=['850:135','850:260','850:214','850:325','850:325'];

(async()=>{
  await fs.mkdir(out,{recursive:true});
  const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1,recordVideo:{dir:out,size:{width:390,height:844}}});
  const page=await context.newPage();
  if(base.includes('127.0.0.1'))await context.route('**/api/v1/**',async route=>{
    const url=new URL(route.request().url());
    try{
      const response=await context.request.get(remote+url.pathname+url.search,{timeout:18000,maxRetries:1});
      await route.fulfill({status:response.status(),contentType:response.headers()['content-type']||'application/json',body:await response.body()});
      await response.dispose();
    }catch{await route.abort().catch(()=>{});}
  });
  const rows=[],events=[],screens={},metrics={};
  const active=()=>page.locator('#app>.scene:not(.motion-outgoing):not(.motion-pending)').last();
  const controller=()=>active().locator('.globe-native');
  const canvas=()=>controller().locator('canvas');
  const ready=()=>page.waitForFunction(()=>document.querySelector('#app')?.dataset.routeState==='ready',null,{timeout:18000});
  const sequence=()=>page.evaluate(()=>window.MOWINK_MOTION_EVENTS?.at(-1)?.seq||0);
  async function newEvent(seq,kind,label){
    const event=await page.waitForFunction(({seq,kind,label})=>window.MOWINK_MOTION_EVENTS?.find(e=>e.seq>seq&&e.kind===kind&&(e.label||e.source||'').includes(label)),{seq,kind,label},{timeout:6000});
    const value=await event.jsonValue();events.push(value);return value;
  }
  async function pair(seq,label,kind='start',end='finish'){
    const begin=await newEvent(seq,kind,label);
    const tail=await newEvent(begin.seq,end,label);
    assert.equal(begin.operationId,tail.operationId);
    if(tail.frameMs?.length){
      const times=[...tail.frameMs].filter(ms=>ms>0).sort((a,b)=>a-b);
      metrics[label]=(metrics[label]||[]).concat({operationId:tail.operationId,frames:times.length,p50:times[Math.floor(times.length*.5)],p95:times[Math.floor(times.length*.95)],max:times.at(-1)});
    }
    return tail;
  }
  async function check(name,body){
    try{await body();rows.push({name,result:'PASS'});console.log('PASS',name);}
    catch(error){rows.push({name,result:'FAIL',reason:error.message});console.log('FAIL',name,error.message.split('\n')[0]);await page.screenshot({path:join(out,'fail-'+rows.length+'.png')}).catch(()=>{});}
  }
  async function screenshot(frame){
    screens[frame.replace(':','-')]=frame.replace(':','-')+'.png';
    await page.screenshot({path:join(out,screens[frame.replace(':','-')])});
  }
  try{
    await page.goto(base,{waitUntil:'domcontentloaded'});await ready();
    const instance=await canvas().getAttribute('data-canvas-instance');
    await check('four consecutive geographic focus operations with retained Canvas',async()=>{
      await screenshot('850:135');
      for(const [index,label] of ['中国','山东省','青岛市','市南区'].entries()){
        const before=await sequence();
        await active().getByRole('button',{name:new RegExp('^'+label+' ')}).click();
        await ready();
        await pair(before,'focus / reverse zoom','globe-start','globe-settled');
        assert.equal(await active().getAttribute('data-frame'),frameIds[index+1]);
        assert.equal(await canvas().getAttribute('data-canvas-instance'),instance);
        assert.ok(await active().locator('.flow-world-header').evaluate(e=>e.getAnimations().length===0));
        if(index<3)await screenshot(frameIds[index+1]);
      }
      await page.screenshot({path:join(out,'district-850-325.png')});
      const markerData=await controller().evaluate(e=>({visible:Number(e.dataset.markerVisible),total:Number(e.dataset.markerCandidates),positions:[...e.querySelectorAll('button')].filter(b=>getComputedStyle(b).visibility==='visible').map(b=>{const r=b.getBoundingClientRect();return [r.x,r.y,r.width,r.height];})}));
      metrics.district=markerData;
      assert.equal(markerData.visible,markerData.total);
      assert.ok(markerData.visible>0);
    });
    await check('wish sheet layered opening, elastic release and same map on closure',async()=>{
      const originalPose=await controller().getAttribute('data-camera');
      let before=await sequence();
      await active().locator('.globe-point:visible').first().click();
      await ready();await pair(before,'wish sheet open');
      const sheet=active().locator('.flow-wish-sheet');await sheet.waitFor();
      await screenshot(await active().getAttribute('data-frame'));
      const handle=sheet.locator('[data-layer="Sheet / Handle"]').first(),r=await handle.boundingBox();
      const x=r.x+r.width/2,y=r.y+r.height/2;
      await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x,y+16,{steps:4});
      assert.match(await sheet.evaluate(e=>getComputedStyle(e).translate),/16px/);
      await page.mouse.up();
      await sheet.evaluate(e=>Promise.allSettled(e.getAnimations().map(a=>a.finished)));
      assert.equal(await sheet.evaluate(e=>e.style.translate),'');
      before=await sequence();
      await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x,y+64,{steps:7});await page.mouse.up();
      await page.waitForURL(u=>!u.hash.includes('wish='));
      await ready();await pair(before,'wish sheet close');
      assert.equal(await canvas().getAttribute('data-canvas-instance'),instance);
      assert.equal(await controller().getAttribute('data-camera'),originalPose);
      assert.equal(await page.locator('.motion-sheet-exit,.motion-outgoing').count(),0);
    });
    await check('reverse focus and new inertia operation',async()=>{
      let before=await sequence();
      await active().getByRole('button',{name:'返回上一级',exact:true}).click();await ready();
      await pair(before,'focus / reverse zoom','globe-start','globe-settled');
      const pose=await controller().getAttribute('data-camera');
      before=await sequence();
      const point=await canvas().evaluate(canvas=>{
        const r=canvas.getBoundingClientRect();
        for(let y=315;y<r.bottom-220;y+=32)for(let x=22;x<r.right-85;x+=40){
          if(document.elementFromPoint(x,y)===canvas&&document.elementFromPoint(x+60,y+16)===canvas)return {x,y};
        }
        return null;
      });
      assert.ok(point,'unobstructed drag starts on canvas');
      await page.mouse.move(point.x,point.y);await page.mouse.down();
      await page.mouse.move(point.x+60,point.y+16,{steps:4});await page.mouse.up();
      await pair(before,'inertia','globe-start','globe-settled');
      assert.notEqual(await controller().getAttribute('data-camera'),pose);
    });
    await check('two-finger gesture using simulated touch dispatch',async()=>{
      const session=await context.newCDPSession(page);
      const prior=JSON.parse(await controller().getAttribute('data-camera'));
      const pair=(x,y)=>[{x,y:480,id:1},{x:y,y:480,id:2}];
      await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:pair(145,235)});
      for(let j=1;j<=5;j++)await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:pair(145-j*5,235+j*5)});
      await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await page.waitForFunction(zoom=>JSON.parse(document.querySelector('.globe-native').dataset.camera)[2]>zoom,prior[2]);
      await session.detach();
    });
    await check('first changed browser image measured from click',async()=>{
      await page.goto(base+'?performance=1',{waitUntil:'domcontentloaded'});await ready();
      const session=await context.newCDPSession(page),frames=[];
      session.on('Page.screencastFrame',event=>{
        frames.push({data:event.data,epochMs:event.metadata.timestamp*1000});
        session.send('Page.screencastFrameAck',{sessionId:event.sessionId}).catch(()=>{});
      });
      await page.evaluate(()=>{document.addEventListener('pointerdown',event=>{window.clickEpoch=performance.timeOrigin+event.timeStamp;},{capture:true,once:true});});
      await session.send('Page.startScreencast',{format:'png',maxWidth:390,maxHeight:844,everyNthFrame:1});
      // Capture a painted baseline before the click. A marker outside the
      // measurement region requests a compositor frame in a static scene.
      await page.evaluate(()=>{
        const pixel=document.createElement('i');
        pixel.style.cssText='position:fixed;left:0;top:0;width:2px;height:2px;background:#fff;pointer-events:none';
        document.body.append(pixel);
      });
      if(!frames.length)await new Promise(resolve=>{
        const timeout=setTimeout(resolve,2000);
        session.once('Page.screencastFrame',()=>{clearTimeout(timeout);resolve();});
      });
      assert.ok(frames.length,'pre-click paint frame');
      await active().getByRole('button',{name:'搜索国家、城市或地区',exact:true}).click();
      await ready();
      await page.screenshot();
      await session.send('Page.stopScreencast');
      const click=await page.evaluate(()=>window.clickEpoch);
      const previous=frames.findLast(f=>f.epochMs<click)||frames[0];
      assert.ok(previous.epochMs<click,'pre-click frame timestamp');
      const prior=PNG.sync.read(Buffer.from(previous.data,'base64'));
      function delta(frame){
        const png=PNG.sync.read(Buffer.from(frame.data,'base64'));
        const width=Math.min(prior.width,png.width),height=Math.min(prior.height,png.height);
        let changed=0,n=0;
        for(let y=65;y<Math.min(550,height);y+=3)for(let x=20;x<width-20;x+=3){
          const i=(y*prior.width+x)*4,j=(y*png.width+x)*4;
          if(Math.abs(prior.data[i]-png.data[j])+Math.abs(prior.data[i+1]-png.data[j+1])+Math.abs(prior.data[i+2]-png.data[j+2])>36)changed++;
          n++;
        }
        return changed/n;
      }
      const sample=frames.filter(f=>f.epochMs>=click).map(f=>({f,delta:delta(f)})).find(f=>f.delta>.02);
      assert.ok(sample,'visible change observed');
      await fs.writeFile(join(out,'response-before.png'),Buffer.from(previous.data,'base64'));
      await fs.writeFile(join(out,'response-first-change.png'),Buffer.from(sample.f.data,'base64'));
      metrics.firstVisible={method:'Timestamped Chromium screencast pixels; 2% changed sampled pixels in the content region; pointerdown TimeOrigin timestamp',ms:sample.f.epochMs-click,changedFraction:sample.delta,frames:frames.length};
      await session.detach();
    });
  }finally{
    const video=page.video(),timings=await page.evaluate(()=>window.MOWINK_ROUTE_TIMINGS||[]).catch(()=>[]);
    await context.close();if(video)await video.saveAs(join(out,'live-motion.webm'));
    await browser.close();
    await fs.writeFile(join(out,'live-motion.json'),JSON.stringify({base,scope:'Actual public API, desktop Chromium mobile viewport, mouse and CDP simulated touch',rows,events,metrics,screens,timings},null,2));
    if(rows.some(row=>row.result==='FAIL'))process.exitCode=1;
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
