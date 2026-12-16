import {assetFile} from './assetPaths.mjs';
import {curveTemplate,curveY,clamp} from './curveMath.mjs';

export function privateEffectCurve(value){
 const {ParentType,Points,P1,P2,P3,P4}=structuredClone(value||curveTemplate('Bezier'));
 return ParentType==='CubicHermiteSpline'||ParentType==='LinearPolyline'?{ParentType,Points}:{ParentType:'Bezier',P1,P2,P3,P4};
}

export function effectBinding(){return {Domain:'[0,1]',Range:'[0,1]',Curve:privateEffectCurve()};}

export function effectBindings(row){
 if(row.Bindings)return row.Bindings;
 const {Source,Domain,Range,Curve,Direction,SmoothTime,Reachability}=row;
 return [Object.fromEntries(Object.entries({Source,Domain,Range,Curve,Direction,SmoothTime,Reachability}).filter(([,value])=>value!==undefined))];
}

export function applyEffectBindings(row,bindings){
 const {Type,Reference,Description}=row;
 const channel={bWrite:row.bWrite===true&&bindings.some(binding=>binding.Source)};
 if(Type!==undefined)channel.Type=Type;
 if(Reference!==undefined)channel.Reference=Reference;
 if(Description!==undefined)channel.Description=Description;
 return bindings.length===1&&!row.Bindings?{...channel,...bindings[0]}:{...channel,Bindings:bindings};
}

export function changeEffectCurve(curve,type,direction){
 const next=privateEffectCurve(curveTemplate(type));
 if(!curve)return next;
 const sample=x=>{
  const weight=clamp(curveY(curve,x),0,1);
  return curve.ParentType==='Bezier'&&direction==='Reverse'?1-weight:weight;
 };
 if(type==='Bezier'){
  next.P2.Y=sample(next.P2.X);
  next.P3.Y=sample(next.P3.X);
 }else{
  const xs=new Set([0,.25,.5,.75,1,...(curve.Points||[]).map(point=>point.X)]);
  next.Points=[...xs].sort((a,b)=>a-b).map(X=>({X,Y:sample(X),...(type==='CubicHermiteSpline'?{Tangent:0}:{})}));
 }
 return next;
}

export function effectChannelRow(channel,kind){
 const row={bWrite:false,...effectBinding()};
 if(kind==='Effect'){
  row.Type=channel.type;
  if(channel.component)row.Reference='World';
 }
 return row;
}

export function channelEffect(value,kind,assets){
 if(kind==='PostEffect'||value.SchemaVersion===2)return value;
 if(value.SchemaVersion!==1)throw Error('不支持的效果资产版本');
 const next={...value,SchemaVersion:2,Outputs:{}};
 delete next.Source;
 delete next.Domain;
 delete next.SmoothTime;
 delete next.Reachability;
 for(const [name,output] of Object.entries(value.Outputs)){
  const row={...structuredClone(output),bWrite:true,Source:structuredClone(value.Source),Domain:value.Domain};
  if(output.Curve){
   const curve=output.Curve.ParentType?output.Curve:assets.find(asset=>asset.path===assetFile(output.Curve,assets))?.data;
   if(!curve)throw Error(`无法读取 ${name} 的映射曲线`);
   row.Curve=privateEffectCurve(curve);
  }
  next.Outputs[name]=row;
 }
 return next;
}
