// Kept in sync with CameraFramework.Shared.EffectSourceMigration. Only the
// first argument of these existing interfaces has a known semantic name.
const firstNames=new Map(Object.entries({
 GetSpeedValue:'Mode',GetVelocityComponentValue:'Axis',GetCameraLocationComponent:'Axis',
 GetCameraRotationComponent:'Axis',IsMoving:'bHorizontal',IsRigTransitioning:'RigName'
}));
const legacyFilters=new Map([['Viewpoint','CurrentViewpoint'],['Actor','CurrentViewpoint'],['CurrentTarget','CurrentTarget']]);
export function suggestedName(method,position){
 return (position===1&&firstNames.get(method))||'Param'+position;
}
export function namedSource(source){
 if(!source)return {};
 const legacyFilter=legacyFilters.get(source.Object),old=!!legacyFilter||source.Branch==='CameraViewpointSpeed';
 const result={...source};
 if(legacyFilter){delete result.Object;result.Filter=legacyFilter;}
 if(old)result.Branch='CameraViewpoint';
 if(Array.isArray(source.Params)){
  result.Params=Object.fromEntries(source.Params.map((Value,i)=>{
   if(!i&&old&&source.Interface==='GetSpeedValue'&&typeof Value==='boolean')Value=Value?'Horizontal':'Spatial';
   return [suggestedName(source.Interface,i+1),{Value,Order:i+1}];
  }));
 }
 return result;
}
// Apply to a private, already validated document when it is written. Merely
// opening or previewing a document must never rewrite its on-disk contents.
export function migrateEffectParams(asset){
 let changed=false;
 function migrate(row){
  if(!Array.isArray(row?.Source?.Params))return;
  row.Source=namedSource(row.Source);changed=true;
 }
 migrate(asset);
 for(const row of Object.values(asset?.Outputs??{})){
  migrate(row);
  if(Array.isArray(row?.Bindings))row.Bindings.forEach(migrate);
 }
 return changed;
}
export function orderedParams(params){
 return Object.entries(params??{}).sort(([,a],[,b])=>a?.Order-b?.Order).map(([name,p])=>({name,value:p?.Value}));
}
export function parameterNameIssue(name,others){
 if(!name.trim())return '参数名不能为空';
 if(name==='$ref')return '参数名不能是 $ref';
 if(others.includes(name))return '参数名已存在';
 return '';
}
export function parameterIssue(params){
 if(params===undefined)return '';
 if(!params||typeof params!=='object'||Array.isArray(params))return '调用参数必须为具名参数表';
 const entries=Object.entries(params),orders=new Set();
 for(const [name,p] of entries){
  const issue=parameterNameIssue(name,[]);
  if(issue)return issue;
  if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>k!=='Order'&&k!=='Value'))return '调用参数仅支持 Value 和 Order';
  if(!Number.isInteger(p.Order)||p.Order<1||p.Order>entries.length||orders.has(p.Order))return '参数顺序必须从 1 开始连续且不重复';
  orders.add(p.Order);
  if(!Number.isFinite(p.Value)&&typeof p.Value!=='string'&&typeof p.Value!=='boolean')return '参数值必须为有限数字、字符串或布尔值';
 }
 return '';
}
export function packParams(items){
 const names=new Set();
 for(const {name} of items){
  const issue=parameterNameIssue(name,[]);
  if(issue||names.has(name))throw Error(issue||'参数名已存在');
  names.add(name);
 }
 const result=Object.fromEntries(items.map(({name,value},i)=>[name,{Value:value,Order:i+1}]));
 const issue=parameterIssue(result);
 if(issue)throw Error(issue);
 return result;
}
