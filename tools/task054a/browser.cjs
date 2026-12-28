const {chromium}=require('playwright');
const {PNG}=require('pngjs');
const {mkdir,writeFile,unlink}=require('node:fs/promises');
const {join}=require('node:path');
const assert=require('node:assert/strict');
const origin=process.env.LAB_URL||'http://127.0.0.1:9257/h5-preview-054a/';
const out=process.env.LAB_OUT||'task054a-evidence';
const points=[[320,568],[375,667],[390,844],[402,650],[430,932]];
(async()=>{
  await mkdir(out,{recursive:true});
  const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
  const checks=[],geometry=[],screens=[],errors=[];
  const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true,recordVideo:{dir:out,size:{width:390,height:844}}});
  const page=await context.newPage();
  page.setDefaultTimeout(9000);
  page.on('pageerror',e=>errors.push(e.message));
  const active=()=>page.locator('#app>.screen:not(.outgoing)').last();
  const photo=()=>active().locator('.photo-slot[data-loaded]').first();
  const clean=()=>page.waitForFunction(()=>!document.querySelector('.outgoing,.motion-clone'),null,{timeout:4500});
  const g=()=>active().evaluate(screen=>{
    const area=screen.querySelector('.scroll-content'),header=screen.querySelector('.screen-header'),footer=screen.querySelector('.sticky-actions');
    const bounds=el=>{const r=el?.getBoundingClientRect();return r?[r.x,r.y,r.width,r.height,r.bottom]:null;};
    const controls=[...header?.querySelectorAll('button')||[]].map(e=>{
      const [x,y,w,h]=bounds(e);const hit=document.elementFromPoint(x+w/2,y+h/2);
      return {label:e.getAttribute('aria-label'),bounds:[x,y,w,h],hit:hit===e||e.contains(hit)};
    });
    return {viewport:[innerWidth,innerHeight],documentWidth:document.documentElement.scrollWidth,header:bounds(header),footer:bounds(footer),area:bounds(area),scrollWidth:area?.scrollWidth,clientWidth:area?.clientWidth,scrollTop:area?.scrollTop,scrollHeight:area?.scrollHeight,controls,photo:bounds(screen.querySelector('.paper-surface')),caption:bounds(screen.querySelector('.photo-caption'))};
  });
  async function visit(kind,view='mail',tools=false){
    await page.goto(origin+'?case='+kind+'&view='+view+'&capture='+(tools?'0':'1'),{waitUntil:'domcontentloaded',timeout:35000});
    await page.waitForSelector('#app[data-view]');
    await page.evaluate(()=>document.fonts.ready);
  }
  async function check(name,run){
    try{await run();checks.push({name,status:'PASS'});console.log('PASS',name);}
    catch(e){checks.push({name,status:'FAIL',error:e.message});console.log('FAIL',name,e.message.split('\n')[0]);await page.screenshot({path:join(out,'fail-'+checks.length+'.png')}).catch(()=>{});}
  }
  async function shot(name,node){
    await page.screenshot({path:join(out,name+'.png')});
    screens.push({name,node,file:name+'.png',scope:'CONTROLLED'});
  }
  async function mark(){return page.evaluate(()=>window.labEvidence.motion.length);}
  async function event(after,kind){
    const result=await page.waitForFunction(({after,kind})=>window.labEvidence.motion.slice(after).find(entry=>entry.type===kind&&entry.status!=='STARTED'),{after,kind},{timeout:4000});
    return result.jsonValue();
  }
  async function assertGeometry(){
    const info=await g();geometry.push(info);
    assert.ok(info.controls.every(e=>e.hit&&e.bounds[2]>=44&&e.bounds[3]>=44));
    assert.ok(info.header[4]<=info.area[1]+.5);
    assert.ok(info.area[4]<=info.footer[1]+.5);
    assert.equal(info.viewport[0],info.documentWidth);
    assert.equal(info.scrollWidth,info.clientWidth);
  }
  for(const [width,height] of points){
    await check('navigation, scroll and CTA '+width+'x'+height,async()=>{
      await page.setViewportSize({width,height});await visit('long','detail');await photo().waitFor();await assertGeometry();
      const area=active().locator('.scroll-content');
      await area.evaluate(el=>el.scrollTop=el.scrollHeight);
      await assertGeometry();
      assert.ok(await area.evaluate(el=>el.scrollTop+el.clientHeight>=el.scrollHeight-1));
      await shot('viewport-'+width,'862:2746');
    });
  }
  await page.setViewportSize({width:390,height:844});
  for(const [kind,node] of [['single','862:2746'],['kyoto','862:2881'],['many','862:3014'],['portrait',null],['square',null],['wide',null],['missing',null],['thanked','1064:2476'],['empty','1092:5057']]){
    await check('controlled visual '+kind,async()=>{
      await visit(kind,kind==='empty'?'mail':'detail');
      if(!['empty','missing'].includes(kind))await photo().waitFor();
      if(kind==='missing')assert.equal(await active().locator('.paper-surface img').count(),0);
      await shot(kind,node);
      if(kind==='single'||kind==='kyoto'){
        await active().locator('.scroll-content').evaluate(e=>e.scrollTop=65);
        await shot(kind+'-scroll',kind==='single'?'862:2818':'862:2952');
      }
      if(kind==='many'){
        const photoId=await photo().getAttribute('data-photo-id');
        await active().getByRole('button',{name:'下一张照片'}).click();
        assert.notEqual(await photo().getAttribute('data-photo-id'),photoId);
        await active().getByRole('button',{name:/查看回柬 湖水/}).click();
        await photo().waitFor();
        assert.equal(await active().locator('.letter-title').textContent(),'湖水还是那样安静。');
      }
    });
  }
  let frameRecords=[];
  await check('ten warm MATCH round trips, browser back and forward, zero visible spinner',async()=>{
    await visit('many');await photo().waitFor();await shot('mailbox','1092:5032');
    await page.evaluate(()=>{
      window.spinnerVisibleFrames=0;
      const inspect=()=>{
        const spinner=[...document.querySelectorAll('.spinner,[role=progressbar]')].some(e=>e.getBoundingClientRect().width&&getComputedStyle(e).visibility!=='hidden');
        if(spinner)window.spinnerVisibleFrames++;
        requestAnimationFrame(inspect);
      };
      inspect();
    });
    for(let i=0;i<10;i++){
      let before=await mark();
      await active().getByRole('button',{name:'打开 那扇窗，还亮着。'}).click();
      const clone=page.locator('.motion-clone');
      if(i===0){await clone.waitFor();await shot('match-mid',null);}
      const open=await event(before,'match');assert.ok(open.samePhoto&&open.bounds);frameRecords.push(open);
      before=await mark();
      if(i%2===0)await page.goBack({waitUntil:'commit'});
      else await active().getByRole('button',{name:'返回',exact:true}).click();
      if(i===0){await clone.waitFor();await shot('reverse-mid',null);}
      const close=await event(before,'reverse');assert.ok(close.samePhoto&&close.bounds);frameRecords.push(close);
      await clean();
    }
    assert.equal(await page.evaluate(()=>window.spinnerVisibleFrames),0);
    assert.equal(await active().locator('.mail-tab[aria-current=true]').textContent(),'我收到的');
    await page.goForward({waitUntil:'commit'});await clean();assert.equal(await active().getAttribute('data-view'),'detail');
  });
  await check('reminder shared-photo transition',async()=>{
    await visit('kyoto','reminder');await photo().waitFor();await shot('reminder','1067:4639');
    const before=await mark();
    await active().getByRole('button',{name:'打开这封回柬'}).click();
    await page.locator('.motion-clone').waitFor();await shot('received-mid',null);
    const read=await event(before,'received');assert.ok(read.samePhoto&&read.bounds);frameRecords.push(read);
  });
  await check('paper tilt, light, cancellation and spring reset',async()=>{
    await visit('single','detail');await photo().waitFor();
    const actor=active().locator('.paper-actor');const r=await actor.boundingBox();
    await page.mouse.move(r.x+110,r.y+100);await page.mouse.down();await page.mouse.move(r.x+165,r.y+74,{steps:5});
    assert.match(await actor.evaluate(e=>e.style.transform),/rotateY\(0\.[1-9]/);
    assert.ok(Number(await actor.locator('.paper-light.left').evaluate(e=>e.style.opacity))>0);
    await shot('paper-tilt','1111:419');
    await page.mouse.up();
    await actor.evaluate(e=>Promise.allSettled(e.getAnimations().map(a=>a.finished)));
    assert.match(await actor.evaluate(e=>e.style.transform),/rotateY\(0rad\)/);
    await page.mouse.move(r.x+100,r.y+100);await page.mouse.down();
    await actor.dispatchEvent('pointercancel');await page.mouse.up();
    assert.match(await actor.evaluate(e=>e.style.transform),/rotateY\(0rad\)/);
  });
  await check('ten paper releases and simulated vertical touch scrolling',async()=>{
    await visit('long','detail');await photo().waitFor();
    const actor=active().locator('.paper-actor');
    const r=await actor.boundingBox();
    for(let i=0;i<10;i++){
      await page.mouse.move(r.x+95,r.y+115);await page.mouse.down();
      await page.mouse.move(r.x+150,r.y+115,{steps:3});await page.mouse.up();
      await actor.evaluate(e=>Promise.allSettled(e.getAnimations().map(a=>a.finished)));
      assert.match(await actor.evaluate(e=>e.style.transform),/rotateX\(0rad\) rotateY\(0rad\)/);
    }
    const cdp=await context.newCDPSession(page);
    const send=(type,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:y===undefined?[]:[{x:r.x+135,y}]});
    await send('touchStart',r.y+140);
    for(let i=1;i<=7;i++)await send('touchMove',r.y+140-12*i);
    await send('touchEnd');
    await page.waitForFunction(()=>document.querySelector('.scroll-content').scrollTop>0);
    assert.match(await actor.evaluate(e=>e.style.transform),/rotateY\(0rad\)/);
    await cdp.detach();
  });
  await check('slow, offline, recovery and stale request cancellation',async()=>{
    await visit('single','mail',true);await photo().waitFor();
    await page.locator('#network').selectOption('slow');
    await page.waitForFunction(()=>document.querySelector('#lab-note').textContent.includes('受控网络'));
    await active().getByRole('button',{name:/打开 湖水/}).click();
    await page.waitForFunction(()=>document.querySelector('#app').dataset.view==='detail'&&!!document.querySelector('.screen:not(.outgoing) .photo-slot[aria-busy=true]'));
    assert.equal(await page.locator('.spinner,[role=progressbar]').count(),0);
    await shot('slow-paper',null);
    await photo().waitFor();
    await active().getByRole('button',{name:'返回',exact:true}).click();await clean();
    await page.locator('#network').selectOption('offline');
    await active().getByRole('button',{name:/打开 湖水/}).click();
    await active().getByRole('button',{name:'照片暂不可用，重试'}).waitFor();
    assert.equal(await active().locator('[aria-busy=true]').count(),0);
    await shot('offline-paper',null);
    await page.locator('#network').selectOption('normal');
    await active().getByRole('button',{name:'照片暂不可用，重试'}).click();await photo().waitFor();
    await active().getByRole('button',{name:'返回',exact:true}).click();await clean();
    await page.locator('#network').selectOption('slow');
    await active().getByRole('button',{name:/打开 湖水/}).click();
    await active().getByRole('button',{name:'返回',exact:true}).click();await clean();
    await photo().waitFor();
    assert.equal(await page.locator('.photo-error').count(),0);
  });
  await check('rapid reverse clears source clones and inert state',async()=>{
    await visit('single');await photo().waitFor();
    await active().getByRole('button',{name:/打开 湖水/}).click();
    await page.locator('.motion-clone').waitFor();
    await page.goBack({waitUntil:'commit'});await clean();
    assert.equal(await page.locator('#app [inert],.motion-clone,.outgoing').count(),0);
    assert.equal(await active().getAttribute('data-view'),'mail');
  });
  await check('system reduce motion skips shared movement',async()=>{
    await page.emulateMedia({reducedMotion:'reduce'});
    await visit('single');await photo().waitFor();
    await active().getByRole('button',{name:/打开 湖水/}).click();await clean();
    assert.equal(await page.evaluate(()=>window.labEvidence.motion.at(-1).status),'REDUCED');
    await page.emulateMedia({reducedMotion:'no-preference'});
  });
  let firstVisible=null;
  await check('first visibly changed browser pixels with warm same-photo navigation',async()=>{
    await visit('single');await photo().waitFor();
    const cdp=await context.newCDPSession(page),frames=[];
    cdp.on('Page.screencastFrame',e=>{frames.push(e);cdp.send('Page.screencastFrameAck',{sessionId:e.sessionId}).catch(()=>{});});
    await cdp.send('Page.startScreencast',{format:'png',maxWidth:390,maxHeight:844,everyNthFrame:1});
    await page.evaluate(()=>{document.addEventListener('pointerdown',e=>{window.tapEpoch=performance.timeOrigin+e.timeStamp;},{once:true,capture:true});const pixel=document.createElement('i');pixel.style.cssText='position:fixed;top:0;left:0;width:2px;height:2px;background:#fff';document.body.append(pixel);});
    if(!frames.length)await new Promise(resolve=>{const timer=setTimeout(resolve,1800);cdp.once('Page.screencastFrame',()=>{clearTimeout(timer);resolve();});});
    await active().getByRole('button',{name:/打开 湖水/}).click();await clean();await page.screenshot();
    await cdp.send('Page.stopScreencast');await cdp.detach();
    const pressed=await page.evaluate(()=>window.tapEpoch);
    const before=frames.findLast(f=>f.metadata.timestamp*1000<pressed);
    assert.ok(before);
    const png=PNG.sync.read(Buffer.from(before.data,'base64'));
    const changed=frames.find(f=>{
      if(f.metadata.timestamp*1000<pressed)return false;
      const after=PNG.sync.read(Buffer.from(f.data,'base64'));
      if(after.width!==png.width||after.height!==png.height)return false;
      let n=0,d=0;
      for(let y=55;y<Math.min(710,png.height);y+=4)for(let x=12;x<png.width-12;x+=4){
        const i=(png.width*y+x)*4;
        if([0,1,2].reduce((v,p)=>v+Math.abs(png.data[i+p]-after.data[i+p]),0)>36)d++;
        n++;
      }
      return d/n>.015;
    });
    assert.ok(changed);
    firstVisible={ms:changed.metadata.timestamp*1000-pressed,method:'CDP compositor PNGs, >1.5% changed ROI pixels, pointer timestamp and actual decoded images'};
    await writeFile(join(out,'before-action.png'),Buffer.from(before.data,'base64'));
    await writeFile(join(out,'first-visible.png'),Buffer.from(changed.data,'base64'));
  });
  const video=page.video();
  await context.close();if(video){const original=await video.path();await video.saveAs(join(out,'controlled-interaction.webm'));await unlink(original).catch(()=>{});}
  await browser.close();
  const percentile=(list,p)=>list[Math.min(list.length-1,Math.floor(p*list.length))];
  const frames=frameRecords.flatMap(r=>r.frames).filter(ms=>ms>0).sort((a,b)=>a-b);
  await writeFile(join(out,'results.json'),JSON.stringify({origin,scope:'CONTROLLED / desktop Chromium mobile viewport and mouse. No production data or identity.',checks,geometry,screens,frameRecords,firstVisible,p50:percentile(frames,.5),p95:percentile(frames,.95),drops:frames.filter(ms=>ms>25).length,errors},null,2));
  if(checks.some(x=>x.status==='FAIL')||errors.length)process.exitCode=1;
})().catch(error=>{console.error(error);process.exitCode=1;});
