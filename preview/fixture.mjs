// Isolated visual evidence only. The server publishes fixture.html only with FROZEN_VISUAL_FIXTURES.
import {renderScene} from './modules/scene.mjs';
const query=new URLSearchParams(location.search);
const id=query.get('node');
const [model,assets]=await Promise.all([
  fetch('./design/'+id.replace(':','-')+'.json').then(r=>r.json()),
  fetch('./assets.json').then(r=>r.json())
]);
renderScene(document.querySelector('#app'),model,{
  production:query.has('responsive'),assetManifest:assets,omitSystem:query.get('system')!=='include'
});
await document.fonts.ready;
for(const image of document.images)await image.decode();
window.visualReady=true;
