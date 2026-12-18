import {model} from './runtime.mjs';
import {renderScene} from './scene.mjs';
function subtree(source,root){const ids=new Set([root.id]);for(const node of source.nodes)if(ids.has(node.parent))ids.add(node.id);return {node:root.id,name:root.name,width:root.bounds[2],height:root.bounds[3],styles:source.styles,nodes:source.nodes.filter(n=>ids.has(n.id)).map(n=>n.id===root.id?{...n,parent:null,bounds:[0,0,n.bounds[2],n.bounds[3]]}:n)};}
export async function nativeChoices(ui,{options,selected,onSelect}){
 const rows=[];
 for(const [value,label]of options){const text=ui.textNodes(label).find(n=>ui.ancestor(n,x=>x.name==='数量/期限选择按钮')?.name==='数量/期限选择按钮');if(!text)continue;const button=ui.ancestor(text,x=>x.name==='数量/期限选择按钮');const parent=ui.view.models.get(button.parent);const slot=parent?.name==='Choice / Layout Slot'?parent:button;rows.push({value,label,button,slot});}
 if(rows.length!==options.length)return;
 const container=ui.view.elements.get(rows[0].slot.parent);if(!container)return;
 const plain=rows.find(r=>r.slot===r.button&&r.button.bounds[2]<=340)||rows.at(-1);
 const selectedSource=await model('850:1575');if(!ui.view.scene.isConnected)return;
 const selectedRoot=selectedSource.nodes.find(n=>n.name==='Choice / Layout Slot');
 const selectedModel=subtree(selectedSource,selectedRoot),plainModel=subtree(ui.model,plain.slot);
 for(const row of rows){ui.view.elements.get(row.slot.id)?.remove();const holder=document.createElement('div');holder.className='design-layer';Object.assign(holder.style,{left:row.slot.bounds[0]+'px',top:row.slot.bounds[1]+'px',width:row.slot.bounds[2]+'px',height:row.slot.bounds[3]+'px'});container.append(holder);
  const source=Object.is(row.value,selected)?selectedModel:plainModel;const view=renderScene(holder,source,{production:true});view.scene.style.minHeight=source.height+'px';view.scene.style.height=source.height+'px';for(const node of source.nodes)if(node.type==='TEXT')view.text(node.id,row.label);holder.setAttribute('role','radio');holder.setAttribute('aria-checked',String(Object.is(row.value,selected)));holder.setAttribute('aria-label',row.label);holder.tabIndex=0;holder.addEventListener('click',()=>onSelect(row.value));holder.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onSelect(row.value);}});
 }
}
