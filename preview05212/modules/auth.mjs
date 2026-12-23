import {authErrorMessage} from './auth-errors.mjs';
import {runtime,draw,navigate,back,feedback,work,errorText,model} from './runtime.mjs';
import {supabase,currentUser} from './session.mjs';
import {captcha} from './captcha.mjs';
import {renderScene} from './scene.mjs';
export async function login(route,epoch){
 let restored={};try{restored=JSON.parse(sessionStorage.getItem('mowink-review05212-auth')||'{}');}catch{}
 const auth=runtime.auth??={phone:'',code:'',sent:false,...restored};
 const ui=await draw(auth.sent?'862:3530':'862:3478',{epoch});if(!ui)return;
 ui.label('登录方式暂为视觉占位，具体认证方案尚未定稿。',auth.sent?'输入短信中的验证码，完成登录。':'手机号仅用于验证身份。');
 ui.action('先去看看世界',back);
 const input=ui.field('输入手机号',{value:auth.phone,placeholder:'输入手机号',onInput:value=>{auth.phone=value;sessionStorage.setItem('mowink-review05212-auth',JSON.stringify({phone:auth.phone,sent:auth.sent}));}});
 if(input){input.type='tel';input.autocomplete='tel-national';input.setAttribute('aria-label','手机号');}
 if(auth.sent){
  const target=ui.model.nodes.find(n=>n.name==='Field / Phone Number'),element=target?ui.view.elements.get(target.id):null;
  if(element){
   const original=await model('932:79');const host=document.createElement('div');host.className='flow-otp-host';
   element.classList.add('flow-otp-field');element.classList.remove('native-border');element.replaceChildren(host);
   const component=renderScene(host,original,{production:true});component.scene.classList.add('flow-otp-grid');
   ui.view.children.push(component);
   const texts=original.nodes.filter(n=>n.type==='TEXT');
   const digits=[];
   for(const [index,node]of texts.entries()){
    const digit=component.input(node.id,{value:auth.code[index]||'',onInput:value=>{digits[index].value=value.replace(/\D/g,'').slice(0,1);auth.code=digits.map(e=>e.value).join('');if(digits[index].value&&digits[index+1])digits[index+1].focus();}});
    if(digit){digit.addEventListener('keydown',event=>{if(event.key==='Backspace'&&!digit.value&&digits[index-1])digits[index-1].focus();});digit.inputMode='numeric';digit.maxLength=1;digit.autocomplete=index===0?'one-time-code':'off';digit.setAttribute('aria-label','验证码第 '+(index+1)+' 位');digits.push(digit);}
   }
   digits[0]?.addEventListener('paste',event=>{const value=event.clipboardData.getData('text').replace(/\D/g,'').slice(0,6);if(value.length>1){event.preventDefault();auth.code=value;digits.forEach((digit,index)=>digit.value=value[index]||'');digits.at(-1)?.focus();}});
  }
 }
 async function sendSMS(captchaToken){const out=await supabase.auth.signInWithOtp({phone:'+86'+auth.phone.trim(),options:{channel:'sms',shouldCreateUser:true,captchaToken}});if(out.error)throw out.error;auth.sent=true;sessionStorage.setItem('mowink-review05212-auth',JSON.stringify({phone:auth.phone,sent:true}));return null;}
 ui.action('继续',()=>{if(!auth.sent){if(!/^1[3-9]\d{9}$/.test(auth.phone.trim())){feedback('请输入有效的手机号');return;}captcha(ui,{onConfirm:(token,close)=>work(()=>sendSMS(token),{onSuccess:()=>{close();navigate(route,{replace:true,force:true});},onFailure:error=>{close();feedback(authErrorMessage(error,'send'));}})});return;}work(async()=>{

  if(!/^\d{6}$/.test(auth.code))throw {code:'INVALID_ARGUMENT'};
  const out=await supabase.auth.verifyOtp({phone:'+86'+auth.phone.trim(),token:auth.code,type:'sms'});if(out.error)throw out.error;
  const user=await currentUser();if(!user)throw {code:'AUTH_SESSION_INVALID'};return user;
 },{onSuccess:user=>{if(user){runtime.user=user;const intent=JSON.parse(sessionStorage.getItem('mowink-review05212-intent')||'null');sessionStorage.removeItem('mowink-review05212-intent');runtime.auth=null;sessionStorage.removeItem('mowink-review05212-auth');navigate(intent||{page:'mail'},{replace:true,force:true});}else navigate(route,{replace:true,force:true});},onFailure:error=>feedback(authErrorMessage(error,'verify'))});});
}
