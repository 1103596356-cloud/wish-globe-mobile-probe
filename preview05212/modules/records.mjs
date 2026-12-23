import {bindControl} from './interaction.mjs';
import {layoutSearchRow,layoutMailCard,layoutNearbyRow} from './representative-layout.mjs';
/** Clone only the frozen card subtree, retaining its geometry and internal layer hierarchy. */
export function cardStrip(ui,{match,records,bind,gap=10,vertical=false}){
  const model=ui.model,prototype=model.nodes.find(n=>n.type==='INSTANCE'&&match.test(n.name));
  if(!prototype)return null;
  ui.stripTemplates??=new Map();
  const original=ui.view.elements.get(prototype.id),cached=ui.stripTemplates.get(prototype.id),container=cached?.container||original?.parentElement;
  if(!container)return null;
  const siblings=model.nodes.filter(n=>n.parent===prototype.parent);
  const postcardRows=/^Card \/ Wish (Text|Summary)$/.test(prototype.name)&&['1084:902','1084:875','1092:5032','1008:463','1009:556'].includes(model.node);
  const frozenWidth=model.nodes.find(n=>n.id===prototype.parent)?.bounds[2]||390;
  const nodes=[];
  const descendants=new Set([prototype.id]);
  for(const n of model.nodes)if(descendants.has(n.parent))descendants.add(n.id);
  for(const n of model.nodes)if(descendants.has(n.id))nodes.push(n);
  const template=cached?.template||original.cloneNode(true);
  let variants=cached?.variants;
  if(!cached){
    // Preserve both actual native card variants. The selected card follows real photo data.
    variants=postcardRows?siblings.filter(n=>/^Card \/ Wish (Text|Summary)$/.test(n.name)).map(seed=>{
      const ids=new Set([seed.id]);for(const node of model.nodes)if(ids.has(node.parent))ids.add(node.id);
      return {seed,nodes:model.nodes.filter(node=>ids.has(node.id)),styles:model.styles,template:ui.view.elements.get(seed.id).cloneNode(true)};
    }):[];
    if(postcardRows)for(const variant of ui.postcardVariants||[])if(!variants.some(v=>v.seed.name===variant.seed.name))variants.push(variant);
    for(const sibling of siblings)ui.view.elements.get(sibling.id)?.remove();
    ui.stripTemplates.set(prototype.id,{template,container,variants});
  }
  for(const child of container.querySelectorAll(':scope > .record-card,:scope > [data-strip-spacer]'))child.remove();
  container.classList.toggle('record-strip',!vertical);if(vertical){container.classList.add('design-scroll');container.style.overflowY='auto';container.style.overflowX='hidden';}
  const width=prototype.bounds[2],height=prototype.bounds[3],x=prototype.bounds[0];
  const searchRows=prototype.name==='Row / Location Search Result',nearbyRows=prototype.name==='Row / Nearby Wish';
  if(nearbyRows)container.classList.add('flow-near-track');
  if(postcardRows)container.classList.add('flow-record-strip');
  const cards=[];
  for(const [index,record] of records.entries()){
    const preferred=record.photo_id?'Card / Wish Summary':'Card / Wish Text';
    const variant=variants.find(v=>v.seed.name===preferred);
    const card=(variant?.template||template).cloneNode(true);card.classList.add('record-card');
    card.dataset.record=record.id;
    Object.assign(card.style,{left:(vertical?x:x+index*(width+gap))+'px',top:(vertical?prototype.bounds[1]+index*(height+gap):prototype.bounds[1])+'px',width:width+'px',height:height+'px'});
    const fields=new Map();
    const activeNodes=variant?.nodes||nodes;
    fields.set(variant?.seed.id||prototype.id,card);
    for(const element of card.querySelectorAll('[data-node]'))fields.set(element.dataset.node,element);
    const handle={
      card,nodes:activeNodes,styles:variant?.styles||model.styles,fields,
      text(pattern,value){for(const n of activeNodes)if(n.type==='TEXT'&&pattern(n)){const e=fields.get(n.id);if(e)e.textContent=value??'';}},
      on(pattern,fn){
        const n=activeNodes.find(pattern);const e=n?fields.get(n.id):card;
        if(!e)return;
        const label=n&&n.name==='Button / Delete Draft'?'删除草稿':e.getAttribute('aria-label')||record.display_name||record.text||record.wish_text||'打开记录';
        bindControl(e,()=>fn(record,index),{label});
      }
    };
    container.append(card);bind(handle,record,index);
    if(searchRows)layoutSearchRow(card);
    if(nearbyRows)layoutNearbyRow(card);
    if(postcardRows)layoutMailCard(card);
    cards.push(handle);
  }
  const full=Math.max(frozenWidth,x+records.length*(width+gap)-gap+x);
  // The existing strip is a viewport over native-positioned cards, not a replacement list.
  // Retain the width already resolved from the frozen responsive hierarchy.
  if(searchRows||nearbyRows||postcardRows)return {container,cards};
  const spacer=document.createElement('div');spacer.setAttribute('aria-hidden','true');spacer.dataset.stripSpacer='true';
  Object.assign(spacer.style,{position:'absolute',left:(vertical?0:full)+'px',top:(vertical?prototype.bounds[1]+records.length*(height+gap):0)+'px',width:'1px',height:'1px'});container.append(spacer);
  return {container,cards};
}
