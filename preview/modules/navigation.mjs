const stackKey='mowink-frozen-navigation';
const routeData=new Set(['page','region','wish','reply','tab','city','overlay','publication','source']);
export function route(){
  const result={page:'world'};
  for(const [key,value] of new URLSearchParams(location.hash.slice(1)))if(routeData.has(key))result[key]=value;
  return result;
}
export function createNavigation({onChange,canLeave=()=>true}){
  function remember(){
    history.replaceState({...history.state,scrollY:window.scrollY},'',location.href);
  }
  function go(target,{replace=false,context=null,force=false}={}){
    if(!force&&!canLeave(target))return false;
    remember();
    const clean=Object.fromEntries(Object.entries(target).filter(([k,v])=>routeData.has(k)&&v!=null&&v!==''));
    const url='#'+new URLSearchParams(clean);
    const state={frozen:true,depth:replace?(history.state?.depth||0):(history.state?.depth||0)+1,scrollY:0,context};
    history[replace?'replaceState':'pushState'](state,'',url);
    onChange();return true;
  }
  function back(){
    if(!canLeave())return;
    if(history.state?.depth)history.back();
    else go({page:'world'},{replace:true,force:true});
  }
  function restore(){window.scrollTo(0,history.state?.scrollY||0);}
  const onPop=()=>{
    if(!canLeave()){history.forward();return;}
    onChange();
  };
  window.addEventListener('popstate',onPop);
  if(!history.state?.frozen)history.replaceState({frozen:true,depth:0},'',location.href);
  return {go,back,remember,restore,destroy:()=>window.removeEventListener('popstate',onPop)};
}
export function clearPrivateNavigation(){
  sessionStorage.removeItem(stackKey);
  history.replaceState({frozen:true,depth:0},'',location.pathname);
}
