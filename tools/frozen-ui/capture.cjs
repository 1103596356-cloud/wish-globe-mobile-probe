const fs=require('node:fs/promises'),path=require('node:path'),{chromium}=require('playwright'),sharp=require('sharp');
(async()=>{
 const inventory=JSON.parse(await fs.readFile('freeze-evidence/figma/inventory.json','utf8')).boards;
 const root='freeze-evidence/visual';await Promise.all(['actual','side-by-side','diff'].map(d=>fs.mkdir(root+'/'+d,{recursive:true})));
 const b=await chromium.launch({executablePath:process.env.FROZEN_CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});let i=0,results=[];
 async function worker(){const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});while(i<inventory.length){const item=inventory[i++],id=item.id.replace(':','-');try{
 await p.goto('http://127.0.0.1:9241/h5-preview/fixture.html?node='+item.id);await p.waitForFunction(()=>window.visualReady);await p.screenshot({path:root+'/actual/'+id+'.png'});
 const bounds=await p.evaluate(()=>[...document.querySelectorAll('[data-node]')].map(e=>({id:e.dataset.node,x:parseFloat(e.style.left),y:parseFloat(e.style.top),w:parseFloat(e.style.width),h:parseFloat(e.style.height)})));
 const source=JSON.parse(await fs.readFile('preview/design/'+id+'.json','utf8'));let max=0;
 for(const node of source.nodes.slice(1)){const actual=bounds.find(b=>b.id===node.id);if(!actual)continue;max=Math.max(max,...['x','y','w','h'].map((k,i)=>Math.abs(actual[k]-node.bounds[i])));}
 const ref='freeze-evidence/figma/reference/'+id+'.png',actual=root+'/actual/'+id+'.png';
 await sharp({create:{width:780,height:844,channels:4,background:'#0d0d0d'}}).composite([{input:await sharp(ref).resize(390,844).toBuffer(),left:0,top:0},{input:await fs.readFile(actual),left:390,top:0}]).png().toFile(root+'/side-by-side/'+id+'.png');
 const a=await sharp(actual).removeAlpha().raw().toBuffer(),r=await sharp(ref).resize(390,844).removeAlpha().raw().toBuffer(),d=Buffer.alloc(a.length);let changed=0,sum=0;
 for(let offset=0;offset<a.length;offset+=3){let delta=0;for(let c=0;c<3;c++){const v=Math.abs(a[offset+c]-r[offset+c]);d[offset+c]=v;delta+=v;sum+=v;}if(delta>60)changed++;}
 await sharp(d,{raw:{width:390,height:844,channels:3}}).png().toFile(root+'/diff/'+id+'.png');
 results.push({node:item.id,name:item.name,type:'ISOLATED_VISUAL_FIXTURE',nativeBoundsMaxDelta:max,rawChangedPixelRatio:changed/(390*844),meanChannelDelta:sum/a.length,exclusions:'OS status/home indicator; Page01 approved font substitution. Raw diff remains unmasked.',result:'REVIEW_REQUIRED'});
 console.log('CAPTURE',item.id,max);
 }catch(e){results.push({node:item.id,result:'FAIL',reason:String(e.message)});console.log('FAIL',item.id,e.message);}}await p.close();}
 await Promise.all([worker(),worker(),worker()]);await b.close();await fs.writeFile(root+'/results.json',JSON.stringify(results,null,2));
})();
