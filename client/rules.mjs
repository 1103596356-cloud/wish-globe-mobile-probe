// MOWINK V1.0: shared deterministic display/validation rules. No AI or truncation on writes.
export const WISH_TEXT_LIMIT=500;
export function countCodePoints(value){
 if(typeof value!=='string')throw Object.assign(Error('INVALID_ARGUMENT'),{code:'INVALID_ARGUMENT',status:400});
 let n=0;for(const c of value){const p=c.codePointAt(0);if(p===0||(p>=0xd800&&p<=0xdfff))throw Object.assign(Error('INVALID_TEXT_ENCODING'),{code:'INVALID_TEXT_ENCODING',status:400});n++;}return n;
}
export function normalizeWishText(value){countCodePoints(value);return value.trim();}
export function validateWishText(value,{allowEmpty=false}={}){
 const text=normalizeWishText(value),n=countCodePoints(text);
 if(n>WISH_TEXT_LIMIT)throw Object.assign(Error('WISH_TEXT_TOO_LONG'),{code:'WISH_TEXT_TOO_LONG',status:400});
 if(!allowEmpty&&n===0)throw Object.assign(Error('WISH_TEXT_REQUIRED'),{code:'WISH_TEXT_REQUIRED',status:400});
 return text;
}
export function replyPresentation(text){
 const raw=typeof text==='string'?text:'';
 const compact=s=>s.trim().replace(/\s+/gu,' '),clip=(s,n)=>{const chars=Array.from(s);return chars.length>n?chars.slice(0,n).join('')+'…':s;};
 const first=raw.split(/\r\n|[\n\r\u2028\u2029]/u).map(compact).find(Boolean)||'';
 return {display_title:first?clip(first,24):'照片回柬',display_excerpt:clip(compact(raw),80),anonymous_author_label:'一位路过的陌生人'};
}
