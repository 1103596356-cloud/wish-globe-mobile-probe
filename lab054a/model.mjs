const entries=[{
  id:'control-lake',wish_id:'control-lake-wish',photo_id:'control-lake-photo',
  taken_on:'2026-08-12',display_title:'湖水还是那样安静。',
  wish_text:'想再看看那座湖，如今是什么颜色。',
  text:'今天傍晚我经过这里。山顶还留着一点雪，湖边有风。替你拍下了这一眼。',
  region_code:'it/trentino',read_at:null,is_recipient:true
},{
  id:'control-kyoto',wish_id:'control-kyoto-wish',photo_id:'control-kyoto-photo',
  taken_on:'2026-08-12',display_title:'那扇窗，还亮着。',
  wish_text:'那扇窗，还亮着。',
  text:'今天经过东山区，书店的灯还亮着。替你记录了这个傍晚。',
  region_code:'jp/kyoto',read_at:null,is_recipient:true
}];

export function replyView(row,{labelRegion,resolveMedia}){
  return {
    id:row.id,wishId:row.wish_id,title:row.display_title??'',wishText:row.wish_text??'',
    body:row.text??'',date:row.taken_on??'',
    region:labelRegion(row.region_code),sender:'一位路过的陌生人',avatar:'R',
    media:row.photo_id?[resolveMedia(row.photo_id)]:[],readAt:row.read_at??null,
    thankedAt:row.thanked_at??null,isRecipient:row.is_recipient===true
  };
}

const media={
  'control-lake-photo':'lake.png','control-kyoto-photo':'kyoto.png',
  'control-portrait':'portrait.jpeg','control-square':'square.jpeg','control-wide':'wide.jpeg'
};
const regions={'it/trentino':'意大利 · 南蒂罗尔','jp/kyoto':'日本 · 京都 · 东山区'};

export function controlledScenario(name){
  const storage={labelRegion:code=>regions[code]??'',resolveMedia:id=>({id,url:'./assets/'+media[id]})};
  if(name==='empty')return [];
  if(name==='many'){
    const a=replyView(entries[1],storage),b=replyView({...entries[0],wish_id:a.wishId},storage);
    a.media.push(storage.resolveMedia('control-lake-photo'));
    return [a,b];
  }
  const source={...(name==='kyoto'||name==='thanked'?entries[1]:entries[0])};
  if(name==='missing')source.photo_id=null;
  if(name==='long')source.text=[source.text,'路上，风把湖边的声音带得很远。'.repeat(47)].join('\n\n');
  if(name==='thanked')source.thanked_at='2026-08-13';
  if(['portrait','square','wide'].includes(name))source.photo_id='control-'+name;
  return [replyView(source,storage)];
}
