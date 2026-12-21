/** Resolve controls by frozen layer IDs and labels before replacing their business content. */
export function bindings(view,model){
  const nodes=model.nodes,byId=new Map(nodes.map(n=>[n.id,n]));
  function textNodes(value,{contains=false}={}){
    const values=Array.isArray(value)?value:[value];
    return nodes.filter(n=>n.type==='TEXT'&&values.some(v=>contains?n.text?.includes(v):n.text?.trim()===v));
  }
  function ancestor(node,predicate){
    let current=node;
    while(current){
      if(predicate(current))return current;
      current=byId.get(current.parent);
    }
    return node;
  }
  function control(node){
    return ancestor(node,n=>/Button|按钮|Header \/ (Back|Action)|Choice \/|Tab \/ Item|Label -|^Field \/ Search|^Row \/ Location Selection|^Display \/ (save|preview|selection)$|^Save \/ Primary$|^(Primary|Secondary) Action$/.test(n.name));
  }
  return {
    view,model,textNodes,ancestor,
    label(value,newValue,{all=true,contains=false}={}){
      const matches=textNodes(value,{contains});for(const node of all?matches:matches.slice(0,1))view.text(node.id,newValue);
    },
    action(value,handler,{contains=false,all=true}={}){
      const matches=textNodes(value,{contains});
      const ids=new Set((all?matches:matches.slice(0,1)).map(n=>control(n).id));
      for(const id of ids){const text=matches.find(n=>control(n).id===id);const label=view.elements.get(text?.id)?.textContent|| (Array.isArray(value)?value[0]:value);view.on(id,e=>{e.stopPropagation();handler(e);},label);}
      return [...ids];
    },
    layer(pattern,handler,label){
      const found=nodes.find(n=>pattern.test(n.name));
      if(found)view.on(found.id,event=>{event.stopPropagation();handler(event);},label);
      return found?.id;
    },
    field(original,options){
      const node=textNodes(original)[0];
      if(!node)return null;
      return view.input(node.id,options);
    },
    disabled(value,reason){for(const n of textNodes(value))view.disable(control(n).id,reason);},
    hide(pattern){
      for(const node of nodes)if(pattern.test(node.name))view.elements.get(node.id)?.remove();
    },
    control
  };
}
