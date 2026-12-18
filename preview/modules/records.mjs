/** Clone only the frozen card subtree, retaining its geometry and internal layer hierarchy. */
export function cardStrip(ui,{match,records,bind,gap=10}){
  const model=ui.model,prototype=model.nodes.find(n=>n.type==='INSTANCE'&&match.test(n.name));
  if(!prototype)return null;
  ui.stripTemplates??=new Map();
  const original=ui.view.elements.get(prototype.id),cached=ui.stripTemplates.get(prototype.id),container=cached?.container||original?.parentElement;
  if(!container)return null;
  const siblings=model.nodes.filter(n=>n.parent===prototype.parent);
  const frozenWidth=model.nodes.find(n=>n.id===prototype.parent)?.bounds[2]||390;
  const nodes=[];
  const descendants=new Set([prototype.id]);
  for(const n of model.nodes)if(descendants.has(n.parent))descendants.add(n.id);
  for(const n of model.nodes)if(descendants.has(n.id))nodes.push(n);
  const template=cached?.template||original.cloneNode(true);
  if(!cached){for(const sibling of siblings)ui.view.elements.get(sibling.id)?.remove();ui.stripTemplates.set(prototype.id,{template,container});}
  for(const child of container.querySelectorAll(':scope > .record-card,:scope > [data-strip-spacer]'))child.remove();
  container.classList.add('record-strip');
  const width=prototype.bounds[2],height=prototype.bounds[3],x=prototype.bounds[0];
  const cards=[];
  for(const [index,record] of records.entries()){
    const card=template.cloneNode(true);card.classList.add('record-card');
    card.dataset.record=record.id;
    Object.assign(card.style,{left:x+index*(width+gap)+'px',top:prototype.bounds[1]+'px',width:width+'px',height:height+'px'});
    const fields=new Map();
    fields.set(prototype.id,card);
    for(const element of card.querySelectorAll('[data-node]'))fields.set(element.dataset.node,element);
    const handle={
      card,nodes,fields,
      text(pattern,value){for(const n of nodes)if(n.type==='TEXT'&&pattern(n)){const e=fields.get(n.id);if(e)e.textContent=value??'';}},
      on(pattern,fn){
        const n=nodes.find(pattern);const e=n?fields.get(n.id):card;
        if(!e)return;
        e.setAttribute('role','button');e.tabIndex=0;e.style.cursor='pointer';
        e.addEventListener('click',event=>{event.stopPropagation();fn(record,index);});
        e.addEventListener('keydown',event=>{if(event.key==='Enter')fn(record,index);});
      }
    };
    container.append(card);bind(handle,record,index);cards.push(handle);
  }
  const full=Math.max(frozenWidth,x+records.length*(width+gap));
  // The existing strip is a viewport over native-positioned cards, not a replacement list.
  container.style.width=Math.min(frozenWidth,ui.view.scene.clientWidth)+'px';
  const spacer=document.createElement('div');spacer.setAttribute('aria-hidden','true');spacer.dataset.stripSpacer='true';
  Object.assign(spacer.style,{position:'absolute',left:full+'px',top:'0',width:'1px',height:'1px'});container.append(spacer);
  return {container,cards};
}
