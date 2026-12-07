function graphView(value){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('关系图设置无效');
 const result={positions:{},expanded:{}};
 if(value.direction==='ltr')result.direction='ltr';
 for(const [id,position]of Object.entries(value.positions||{})){
  if(id.length>2048||Object.keys(result.positions).length>=512||!position||![position.x,position.y].every(v=>Number.isFinite(v)&&Math.abs(v)<1000000))throw Error('节点位置无效');
  Object.defineProperty(result.positions,id,{value:{x:position.x,y:position.y},enumerable:true});
 }
 for(const [id,expanded]of Object.entries(value.expanded||{})){
  if(id.length>2048||Object.keys(result.expanded).length>=512||typeof expanded!=='boolean')throw Error('展开设置无效');
  Object.defineProperty(result.expanded,id,{value:expanded,enumerable:true});
 }
 if(value.placed){
  if(!Array.isArray(value.placed)||value.placed.length>512||value.placed.some(id=>typeof id!=='string'||id.length>512))throw Error('画板资产无效');
  result.placed=[...new Set(value.placed)];
 }
 if(value.routes){
  const entries=Object.entries(value.routes);
  if(entries.length>1024)throw Error('转接点过多');
  result.routes=Object.fromEntries(entries.map(([key,points])=>{
   if(key.length>4096||!Array.isArray(points)||points.length>128)throw Error('转接点无效');
   return [key,points.map(({x,y})=>{
    if(![x,y].every(v=>Number.isFinite(v)&&Math.abs(v)<1000000))throw Error('转接点位置无效');
    return {x,y};
   })];
  }));
 }
 if(value.viewport){const {x,y,zoom}=value.viewport;if(![x,y,zoom].every(Number.isFinite)||Math.abs(x)>=1000000||Math.abs(y)>=1000000||zoom<.2||zoom>2)throw Error('视图位置无效');result.viewport={x,y,zoom};}
 return result;
}
function wheelSetting({key,value,legacyKeys=[]}){
 const validKey=key=>typeof key==='string'&&key.length>0&&key.length<=4096;
 if(!validKey(key)||!Array.isArray(legacyKeys)||legacyKeys.length>12||!legacyKeys.every(validKey))throw Error('滚轮设置无效');
 if(value===null)return {key,value,legacyKeys};
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('滚轮设置无效');
 const {min,max,step}=value;
 if([min,max,step].some(n=>n!==undefined&&!Number.isFinite(n))||
    (min!==undefined&&max!==undefined&&min>max)||(step!==undefined&&step<=0))throw Error('滚轮设置无效');
 return {key,value:{min,max,step},legacyKeys};
}
module.exports={graphView,wheelSetting};
