import {activeControl} from './interaction.mjs';
const stackKey='mowink-review053-navigation';
const routeData=new Set(['page','region','wish','reply','tab','city','overlay','publication','source']);
export function route(){
  const result={page:'world'};
  for(const [key,value] of new URLSearchParams(location.hash.slice(1)))if(routeData.has(key))result[key]=value;
  return result;
}
export function createNavigation({onChange,canLeave=()=>true}){
  let acceptedState=history.state,restoring=null;
  const accept=()=>{acceptedState=history.state;};
  const scrollArea=()=>document.querySelector("#app>.scene:not(.motion-pending):last-of-type [data-history-scroll]");
  function remember(){
    history.replaceState({...history.state,scrollY:window.scrollY,contentY:scrollArea()?.scrollTop||0},'',location.href);accept();
  }
  function go(target,{replace=false,context=null,force=false}={}){
    if(!force&&!canLeave(target))return false;
    const clean=Object.fromEntries(Object.entries(target).filter(([k,v])=>routeData.has(k)&&v!=null&&v!==''));
    const url='#'+new URLSearchParams(clean);
    if(url===location.hash&&document.querySelector('#app')?.dataset.routeState==='loading')return false;
    remember();
    const state={frozen:true,depth:replace?(history.state?.depth||0):(history.state?.depth||0)+1,scrollY:0,context};
    history[replace?'replaceState':'pushState'](state,'',url);accept();
    onChange({direction:replace?'replace':'push',control:activeControl||document.activeElement});return true;
  }
  function back(){
    if(!canLeave())return;
    if(history.state?.depth)history.back();
    else go({page:'world'},{replace:true,force:true});
  }
  function restore(){
    window.scrollTo(0,history.state?.scrollY||0);
    const area=scrollArea();if(area)area.scrollTop=history.state?.contentY||0;
  }
  const onPop=()=>{
    if(restoring){
      const resume=restoring;restoring=null;accept();
      canLeave(undefined,{pop:true,resume});return;
    }
    if(!canLeave(undefined,{probe:true})){
      // Restore the editor's history entry before opening its native confirmation.
      // Direct hash entries may inherit the same state; a back gesture is one step.
      const delta=(acceptedState?.depth||0)-(history.state?.depth||0)||1;
      restoring=()=>history.go(-delta);
      history.go(delta);return;
    }
    const direction=(history.state?.depth||0)<(acceptedState?.depth||0)?'pop':'push';accept();onChange({direction});
  };
  window.addEventListener('popstate',onPop);
  if(!history.state?.frozen)history.replaceState({frozen:true,depth:0},'',location.href);
  accept();
  return {go,back,remember,restore,destroy:()=>window.removeEventListener('popstate',onPop)};
}
export function clearPrivateNavigation(){
  sessionStorage.removeItem(stackKey);
  history.replaceState({frozen:true,depth:0},'',location.pathname);
}
