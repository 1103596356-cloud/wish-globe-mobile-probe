/** Phase-one components use intrinsic layout. The remaining screens retain the legacy renderer pending review. */
const worldFrames = new Set(['850:135','850:214','850:260','850:325','850:982','850:1052','850:1124','850:1226','850:537']);
const searchFrames = new Set(['850:372','850:843']);
const authFrames = new Set(['862:3478','862:3530']);
const mailFrames = new Set(['1084:902','1084:875','1092:5032','1008:463','1009:556','1084:860','1092:5057','1092:5072']);
const earthFrames = new Set(['1091:581','1091:641','1091:1011','1091:1078','1091:1147','1091:1216','1091:1339','1093:1490']);
const direct = (element, name) => [...element.children].find(child => child.dataset.layer === name);
const find = (element, name) => [...element.querySelectorAll('[data-layer]')].find(child => child.dataset.layer === name);
function flow(element, className, {width='100%', height='auto'}={}) {
  if (!element) return;
  element.classList.add('flow-item',className);
  element.style.setProperty('--flow-width',width);
  element.style.setProperty('--flow-height',height);
}
function stack(element, className, children) {
  if(!element)return;
  element.classList.add(className);
  for(const [child,cls,dimensions] of children)flow(child,cls,dimensions);
}
function textBlock(element, name) {
  const child=find(element,name);
  flow(child,'flow-text');
  return child;
}
function primary(button) {
  if(!button)return;
  button.classList.add('flow-primary');
  flow(direct(button,'label'),'flow-button-label',{width:'auto'});
  const arrow=direct(button,'Text')||direct(button,'arrow');
  if(arrow)arrow.classList.add('flow-button-arrow');
}
function searchField(field,expanded=false) {
  if(!field)return;
  field.classList.add('flow-search-field');
  const icon=direct(field,'Icon:margin');
  flow(icon,'flow-search-icon',{width:expanded?'39px':'36px',height:'20px'});
  const input=[...field.children].find(child=>child.dataset.layer?.startsWith('Text Input'));
  flow(input,'flow-search-input');
  if(input){for(const child of input.children)flow(child,'flow-text');}
  flow(direct(field,'Icon Button / Clear Search'),'flow-clear',{width:'44px',height:'44px'});
}
function world(scene) {
  const header=find(scene,'Header / Explore');
  if(header){
    header.classList.add('flow-world-header');
    const row=direct(header,'Container'),margin=direct(header,'Container:margin');
    flow(row,'flow-header-row',{height:'40px'});flow(margin,'flow-header-search');
    if(row){flow(direct(row,'Brand / Inline Wordmark'),'flow-brand',{width:'192px',height:'30px'});flow(direct(row,'Icon Button / Mailbox'),'flow-mailbox',{width:'40px',height:'40px'});}
    if(margin){const field=direct(margin,'Field / Search');flow(field,'flow-world-search',{height:'48px'});searchField(field);}
  }
  const footer=find(scene,'Footer');
  if(footer){
    footer.classList.add('flow-world-footer');
    if(scene.dataset.frame==='850:537')footer.classList.add('flow-near-footer');
    for(const child of [...footer.children]){
      if(child.dataset.layer==='Button:margin'){flow(child,'flow-footer-action');const button=direct(child,'Button / Primary');flow(button,'flow-full-button',{height:'56px'});primary(button);}
      else {flow(child,'flow-footer-copy');for(const inner of child.children){flow(inner,'flow-text');for(const text of inner.children)flow(text,'flow-text');}}
    }
  }
  const sheet=find(scene,'Sheet / Wish Preview');
  if(sheet)wishSheet(sheet,scene.dataset.frame);
}
function wishSheet(sheet,id) {
  const children=[...sheet.children];
  const [header,symbol,location,heading,metadata,divider]=children;
  const count=direct(sheet,'Row / Wish Reply Count'),action=direct(sheet,'Button:margin'),handle=direct(sheet,'Sheet / Handle');
  if(!header||!heading||!count||!action)return;
  sheet.classList.add('flow-wish-sheet');
  // The sheet is above the background header in the frozen stacking order.
  const scene=sheet.closest('.scene');scene.append(sheet);
  sheet.setAttribute('role','dialog');sheet.setAttribute('aria-modal','true');sheet.setAttribute('aria-label','愿望详情');
  sheet.classList.toggle('flow-wish-with-photo',id==='850:1052'||id==='850:1124');
  flow(header,'flow-wish-header',{height:'30px'});
  flow(direct(header,'Text'),'flow-wish-eyebrow',{width:'auto',height:'15px'});
  flow(direct(header,'Icon Button / Close'),'flow-close',{width:'30px',height:'30px'});
  const scroll=document.createElement('div');scroll.className='flow-wish-scroll';scroll.tabIndex=0;scroll.setAttribute('aria-label','完整愿望与回柬信息');
  header.after(scroll);
  for(const child of [symbol,location,heading,metadata,divider,count])scroll.append(child);
  flow(symbol,'flow-wish-symbol',{width:'44px',height:'55px'});
  flow(location,'flow-wish-location');textBlock(location,'location');
  flow(heading,'flow-wish-heading');textBlock(heading,'wish-title');
  flow(metadata,'flow-wish-metadata');textBlock(metadata,'metadata');
  flow(divider,'flow-wish-divider',{height:'18px'});
  flow(count,'flow-wish-count',{height:'69px'});
  const countText=direct(count,'Text');flow(countText,'flow-wish-count-text');
  if(countText){const bold=direct(countText,'Bold Text');flow(bold,'flow-wish-count-title');if(bold)for(const child of bold.children)flow(child,'flow-text');for(const child of countText.children)if(child!==bold)flow(child,'flow-text');}
  for(const child of count.children)if(child!==countText)flow(child,'flow-wish-thumb',{width:'70px',height:'71px'});
  flow(action,'flow-wish-action');const button=direct(action,'Button / Primary');flow(button,'flow-full-button',{height:'54px'});primary(button);
  if(handle)handle.classList.add('flow-sheet-handle');
}
function search(scene) {
  const section=find(scene,'Section - 搜索地点')||find(scene,'Section - 选择城市');
  const field=find(scene,'Field / Search Expanded');
  searchField(field,true);
  if(field)field.classList.add('flow-search-expanded');
  const row=find(scene,'Row / Location Search Result');
  if(row){const container=row.parentElement;container.classList.add('flow-search-results');const margin=container.parentElement;const frame=margin.parentElement;frame.classList.add('flow-search-list');flow(margin,'flow-search-list-margin');flow(container,'flow-search-list-scroll');}
  if(section)section.classList.add('flow-search-section');
}
export function layoutSearchRow(card) {
  card.classList.add('flow-location-row');
  const [icon,text,count]=[...card.children];
  flow(icon,'flow-location-icon',{width:'37px',height:'37px'});
  flow(text,'flow-location-name');
  if(text)for(const child of [...text.children]){flow(child,'flow-location-line');for(const leaf of child.children)flow(leaf,'flow-text');}
  flow(count,'flow-location-count',{width:'auto'});
  if(count)for(const leaf of count.children)flow(leaf,'flow-text',{width:'auto'});
}

export function layoutNearbyRow(card){
  const icon=direct(card,'Icon Button / Location'),location=direct(card,'location'),wish=direct(card,'wish'),status=direct(card,'status'),chevron=direct(card,'chevron');
  if(!icon||!location||!wish||!status||!chevron)return;
  card.classList.add('flow-near-row');
  const main=document.createElement('div');main.className='flow-near-copy';main.append(location,wish);
  const tail=document.createElement('div');tail.className='flow-near-status';tail.append(status,chevron);
  card.append(icon,main,tail);flow(icon,'flow-location-icon',{width:'37px',height:'37px'});flow(location,'flow-text');flow(wish,'flow-near-wish');flow(status,'flow-text',{width:'auto'});flow(chevron,'flow-text',{width:'auto'});
}

function auth(scene){
  const section=find(scene,'Section - 登录或注册'),form=find(scene,'Form');
  if(!section||!form)return;
  const main=form.parentElement,footer=[...section.children].find(n=>n!==main&&find(n,'Button / Tertiary'));
  section.classList.add('flow-auth-section');
  flow(main,'flow-auth-main');
  const parts=[...main.children];
  for(const child of parts){
    if(child===form){flow(child,'flow-auth-form');continue;}
    if(find(child,'Brand / Symbol')){flow(child,'flow-auth-symbol',{width:'50px',height:'50px'});continue;}
    flow(child,'flow-auth-copy');for(const c of child.children)flow(c,'flow-text');
  }
  const label=direct(form,'Label'),wrap=direct(form,'Container'),button=direct(form,'Button / Primary');
  flow(label,'flow-auth-label');if(label)for(const c of label.children)flow(c,'flow-text');
  flow(wrap,'flow-auth-field-wrap');const field=wrap&&direct(wrap,'Field / Phone Number');
  flow(field,'flow-phone',{height:'54px'});
  if(field){const [country,separator,placeholder]=field.children;flow(country,'flow-phone-country',{width:'21px'});flow(separator,'flow-phone-separator',{width:'1px',height:'20px'});flow(placeholder,'flow-phone-input');}
  flow(button,'flow-full-button',{height:'56px'});primary(button);
  if(footer){flow(footer,'flow-auth-footer');for(const child of footer.children){flow(child,'flow-auth-footer-item',{width:child.dataset.layer==='Button / Tertiary'?'min(232px,100%)':'100%',height:child.dataset.layer==='Button / Tertiary'?'39px':'30px'});if(child.dataset.layer==='Paragraph')for(const c of child.children)flow(c,'flow-text');}}
}
export function layoutMailCard(card) {
  const body=find(card,'wish')||find(card,'wish-title');
  if(!body)return;
  card.classList.add('flow-postcard');
  const head=find(card,'eyebrow'),date=find(card,'date'),location=find(card,'location'),status=find(card,'status');
  const top=document.createElement('div'),middle=document.createElement('div'),bottom=document.createElement('div');
  top.className='flow-card-top';middle.className='flow-card-body';bottom.className='flow-card-bottom';
  if(head){top.append(head);flow(head,'flow-text',{width:'auto'});}
  if(date){top.append(date);flow(date,'flow-text',{width:'auto'});}
  middle.append(body);flow(body,'flow-text');
  if(location){bottom.append(location);flow(location,'flow-card-location');}
  if(status){bottom.append(status);flow(status,'flow-card-status',{width:'auto'});}
  const images=[...card.children].filter(c=>c.dataset.imageHash||c.querySelector('img')||(c.style.backgroundImage&&parseFloat(c.style.width)>=230&&parseFloat(c.style.height)>=300));
  for(const layer of images)layer.classList.add('flow-card-visual');
  for(const child of [...card.children])if(!images.includes(child))child.remove();
  card.append(top,middle,bottom);
}
function dialogue(scene){
  const dialog=find(scene,'Dialog / Draft Decision');if(!dialog)return;
  dialog.classList.add('flow-confirm-dialog');
  const [eyebrow,title,body,button,secondary]=dialog.children;
  flow(eyebrow,'flow-confirm-eyebrow');flow(title,'flow-confirm-title');flow(body,'flow-confirm-body');
  flow(button,'flow-full-button',{height:'56px'});primary(button);
  flow(secondary,'flow-confirm-secondary',{height:'43px'});primary(secondary);
}
function earth(scene){
  const sheet=find(scene,'Sheet / Earth Display');if(!sheet)return;
  sheet.classList.add('flow-earth-sheet');
  const eyebrow=direct(sheet,'Eyebrow'),title=direct(sheet,'Title'),body=direct(sheet,'Body');
  const option=direct(sheet,'Option'),selection=direct(sheet,'Display / selection'),save=direct(sheet,'Display / save'),preview=direct(sheet,'Display / preview');
  flow(eyebrow,'flow-earth-eyebrow');flow(title,'flow-earth-title');flow(body,'flow-earth-body');
  if(option&&selection){const row=document.createElement('div');row.className='flow-earth-option';option.before(row);row.append(option,selection);flow(option,'flow-earth-option-text');flow(selection,'flow-earth-check',{width:'32px',height:'32px'});}
  flow(save,'flow-full-button',{height:'56px'});primary(save);flow(preview,'flow-earth-preview',{height:'43px'});primary(preview);
}

function mailbox(scene){
  scene.classList.add('flow-mail-screen');
  const container=direct(scene,'Container'),main=container&&direct(container,'Main Content');
  if(main){
    container.classList.add('flow-mail-container');main.classList.add('flow-mail-main');
    const header=direct(main,'Header / Screen Navigation'),intro=direct(main,'Mailbox / Intro');
    const tabMargin=[...main.children].find(c=>c.dataset.layer?.startsWith('Tab List'));
    const panel=direct(main,'Tab Panel');
    flow(header,'flow-mail-header',{height:'65px'});flow(intro,'flow-mail-intro',{height:'132px'});
    flow(tabMargin,'flow-mail-tab-margin',{height:'51.5px'});
    const tabs=tabMargin&&direct(tabMargin,'Tabs / Mailbox');
    if(tabs){flow(tabs,'flow-mail-tabs',{height:'44.5px'});for(const tab of tabs.children){flow(tab,'flow-mail-tab',{height:'44px'});for(const item of tab.children){flow(item,'flow-mail-tab-item',{height:'44px'});for(const label of item.children)if(label.dataset.layer==='label')flow(label,'flow-mail-tab-label',{width:'auto'});}}}
    if(panel){
      flow(panel,'flow-mail-panel');
      for(const child of panel.children){
        const name=child.dataset.layer||'';
        if(name==='Mailbox / List Metadata'){
          flow(child,'flow-mail-metadata',{height:'14px'});
          for(const n of child.children){flow(n,'flow-mail-meta-text',{width:'auto'});for(const leaf of n.children)flow(leaf,'flow-text',{width:'auto'});}
        }else if(name==='Mailbox / List Heading')flow(child,'flow-mail-heading',{height:'71.7px'});
        else if(name.includes('卡片')&&name.endsWith(':margin')){flow(child,'flow-mail-card-margin');for(const n of child.children)flow(n,'flow-mail-card-track',{height:'325px'});}
        else if(name==='Mailbox / List Hint')flow(child,'flow-mail-hint',{height:'43px'});
      }
    }
  }
  for(const button of scene.querySelectorAll('[data-layer="Button / Primary"]'))primary(button);
}

export function applyRepresentativeLayout(scene){
  const id=scene.dataset.frame;
  if(worldFrames.has(id))world(scene);
  else if(/^1053:(773|874|978|1085|1191|1297)$/.test(id)){
    const sheet=find(scene,'Sheet / Wish Preview');if(sheet)wishSheet(sheet,id);
  }
  if(searchFrames.has(id))search(scene);
  if(authFrames.has(id))auth(scene);
  if(mailFrames.has(id))mailbox(scene);
  if(id==='1059:2215')dialogue(scene);
  if(earthFrames.has(id))earth(scene);
  // Reuse button content centering for existing primary controls across active boards.
  for(const button of scene.querySelectorAll('[data-layer="Button / Primary"]'))if(!button.classList.contains('flow-primary'))primary(button);
}
