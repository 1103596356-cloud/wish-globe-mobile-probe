import {runtime,model,feedback} from './runtime.mjs';
import {renderScene} from './scene.mjs';
import {bindings} from './design-bindings.mjs';
import {bindControl} from './interaction.mjs';
let scriptPromise,loadAttempt=0;
function loadTurnstile(){
 if(window.turnstile)return Promise.resolve(window.turnstile);
 if(!scriptPromise){
  const pending=new Promise((resolve,reject)=>{
   const script=document.createElement('script'),callback='mowinkTurnstileReady'+(++loadAttempt);
   script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload='+callback;script.async=true;
   let settled=false;
   function finish(error){if(settled)return;settled=true;clearTimeout(timer);script.onload=script.onerror=null;delete window[callback];if(error){script.remove();reject(error);}else resolve(window.turnstile);}
   const timer=setTimeout(()=>finish(Error('CAPTCHA_TIMEOUT')),15000);
   window[callback]=()=>finish(window.turnstile?null:Error('CAPTCHA_UNAVAILABLE'));
   script.onload=()=>{if(window.turnstile)finish(null);};
   script.onerror=()=>finish(Error('CAPTCHA_UNAVAILABLE'));document.head.append(script);
  });
  scriptPromise=pending;pending.catch(()=>{if(scriptPromise===pending)scriptPromise=null;});
 }
 return scriptPromise;
}
export async function captcha(ui,{onConfirm,onClose}){
 if(ui.captchaOpening||ui.view.scene.querySelector('.privacy-overlay'))return;
 ui.captchaOpening=true;
 let source;try{source=await model('1058:297');}catch{feedback('人机验证暂不可用，请稍后重试');return;}finally{ui.captchaOpening=false;}
 if(!ui.view.scene.isConnected)return;
 const shell=document.createElement('div');shell.className='privacy-overlay';shell.setAttribute('role','dialog');shell.setAttribute('aria-modal','true');shell.setAttribute('aria-label','人机验证');
 const backdrop=document.createElement('div');backdrop.className='privacy-backdrop';shell.append(backdrop);const holder=document.createElement('div');holder.className='privacy-dialog';holder.classList.add('flow-captcha-holder');shell.append(holder);ui.view.scene.append(shell);
 const background=[...ui.view.scene.children].filter(child=>child!==shell).map(element=>({element,inert:element.inert}));for(const {element} of background)element.inert=true;
 const view=renderScene(holder,source,{production:true}),native=bindings(view,source);view.scene.classList.add('flow-captcha-component');
 native.label('SAVE DRAFT','PHONE VERIFICATION');native.label('保存这封愿望？','请完成人机验证');native.label('你还有未保存的内容。保存为草稿，下次可以继续编辑。','');native.label('保存草稿','验证并获取短信');native.label('不保存，直接离开','取消');native.label('点击弹层外部，继续编辑','');
 const primary=native.control(native.textNodes('保存草稿')[0]),secondary=native.control(native.textNodes('不保存，直接离开')[0]);const button=view.elements.get(primary.id),cancel=view.elements.get(secondary.id);button.setAttribute('aria-disabled','true');
 for(const element of [button,cancel]){element.classList.add('flow-captcha-action');const label=element.querySelector('[data-layer="label"]');label?.classList.add('flow-captcha-action-label');}
 for(const name of ['body','dismiss hint']){const node=source.nodes.find(n=>n.name===name);if(node)view.elements.get(node.id)?.remove();}
 const target=document.createElement('div');target.className='flow-captcha-widget';button.before(target);
 const size=holder.getBoundingClientRect().width-32>=300?'flexible':'compact';
 target.classList.toggle('flow-captcha-compact',size==='compact');
 target.setAttribute('aria-live','polite');target.textContent='正在加载人机验证…';
 let token='',widget=null,closed=false;
 function close(){if(closed)return;closed=true;token='';if(widget!==null)window.turnstile?.remove(widget);shell.remove();view.destroy();for(const {element,inert} of background)element.inert=inert;onClose?.();}
 bindControl(backdrop,close,{label:'关闭人机验证'});native.action('不保存，直接离开',close);
 native.action('保存草稿',()=>{if(!token||closed||runtime.busy)return;button.setAttribute('aria-disabled','true');onConfirm(token,close);token='';});
 try{const turnstile=await loadTurnstile();if(!shell.isConnected)return;target.replaceChildren();widget=turnstile.render(target,{sitekey:window.MVP_BACKEND_TEST.captchaSiteKey,size,theme:'dark',callback:value=>{token=value;button.setAttribute('aria-disabled','false');},'expired-callback':()=>{token='';button.setAttribute('aria-disabled','true');},'error-callback':()=>{token='';button.setAttribute('aria-disabled','true');feedback('人机验证暂不可用，请稍后重试');}});}catch{if(!shell.isConnected)return;target.textContent='人机验证暂不可用，请取消后重试。';feedback('人机验证服务不可达，短信尚未发送');}
}
