// Minimal adapter: reuse task01 auth code and its existing session storage key.
window.WishTask02={init(){},identityChanged(){}};

// Keep the selected wish across the existing login page; never move auth credentials.
(()=>{
 const valid=id=>/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id||'');
 let id=new URLSearchParams(location.search).get('wish');
 if(!id){try{id=sessionStorage.getItem('task03-selected-wish');}catch{}}
 if(valid(id)){try{sessionStorage.setItem('task03-selected-wish',id);}catch{}document.getElementById('replyReturn').href='/replies.html?wish='+encodeURIComponent(id);}
})();

// Fixed internal mailbox destination only; no arbitrary return URLs.
if(new URLSearchParams(location.search).get('return_to')==='mailbox')document.getElementById('replyReturn').href='/mailbox.html';
