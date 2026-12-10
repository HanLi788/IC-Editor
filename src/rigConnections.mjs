import {assetFile} from './assetPaths.mjs';
import {readAt,wireEnds} from './rigGraphModel.mjs';
import {isSequenceInput,targetChoiceAllowed} from './transitionTargets.mjs';

export const ownedEffectBinding=(rig,binding)=>rig?.type==='Rig'&&rig.data?.SchemaVersion===2&&
 binding?.parts?.[0]==='Processors'&&binding.parts[1]==='Effects';

export function appendSlot(node,section,rig){
 let owner=rig, parts, type, limit=Infinity;
 if(node.kind==='asset'){
  owner=node.asset;
  const fields={TransitionInput:['ValueAssets','Value'],Input:['SensitivityAssets','Sensitivity']};
  const field=fields[owner?.type];
  if(!field||field[0]!==section)return null;
  parts=[section];type=field[1];
 }else{
  if(section==='Effects'&&rig.data?.SchemaVersion===2)return null;
  const types={Input:'Input',Ranges:'Range',Pipelines:'Pipeline',Effects:'Effect',Smooth:'Smooth',Occlusion:'Occlusion'};
  if(section==='Input'&&rig.documentId?.startsWith('Camera/RoamCamera/'))return null;
  type=types[section];
  parts=section==='Input'?['Processors','Input','Assets']:['Ranges','Pipelines'].includes(section)?[section]:['Processors',section];
  if(['Pipelines','Occlusion'].includes(section))limit=1;
 }
 const list=readAt(owner.data,parts);
 if(!type||!Array.isArray(list)||list.length>=limit)return null;
 return {owner:owner.path,parts,type,section,append:true};
}

export function acceptsAsset(asset,binding,assets){
 if(!asset||!binding||asset.type!==binding.type||asset.path===binding.owner)return false;
 const owner=assets.find(item=>item.path===binding.owner);
 if(!owner||ownedEffectBinding(owner,binding))return false;
 const parent=readAt(owner.data,binding.append?binding.parts:binding.parts.slice(0,-1));
 const index=binding.append?-1:Number(binding.parts.at(-1));
 if(Array.isArray(parent)&&parent.some((ref,i)=>i!==index&&assetFile(ref,assets)===asset.path))return false;
 if(owner.type==='TransitionInput'&&asset.type==='Value'&&binding.parts[0]==='ValueAssets'){
  if(!Array.isArray(parent))return false;
  const sequence=isSequenceInput(owner.data,assets)||owner.documentId?.startsWith('Camera/RoamCamera/');
  return targetChoiceAllowed(asset,parent,assets,index,sequence);
 }
 if(owner.type==='Rig'&&asset.type==='Pipeline'){
  const current=assets.find(item=>item.path===assetFile(owner.data.Pipelines?.[0],assets));
  if(current&&asset.data.SpaceType!==current.data.SpaceType)return false;
 }
 if(owner.type==='Rig'&&asset.type==='TransitionInput'){
  const input=owner.data.Processors.Input;
  return !Object.hasOwn(asset.data,'DefaultValueAsset')&&isSequenceInput(asset.data,assets)===owner.documentId?.startsWith('Camera/RoamCamera/')&&
   !['Enter','Change','Exit'].some(role=>role!==binding.parts.at(-1)&&assetFile(input[role],assets)===asset.path);
 }
 return true;
}
export function routedSegments(edge,nodes,points,automatic){
 if(!points?.length)return [automatic];
 const [start,end]=wireEnds(edge,nodes);
 const stops=[start,...points,end];
 return stops.slice(1).map((end,i)=>{
  const start=stops[i],bend=Math.max(16,Math.abs(end.x-start.x)*.45);
  return `M ${start.x} ${start.y} C ${start.x+bend} ${start.y},${end.x-bend} ${end.y},${end.x} ${end.y}`;
 });
}
