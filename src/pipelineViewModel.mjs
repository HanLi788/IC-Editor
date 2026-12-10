import {assetFile,collectAssetReferences} from './assetPaths.mjs';
import {stageLabels} from './pipelineModel.mjs';
export const commonRigSections=[{key:'Ranges',label:'范围资产',icon:'range'},{key:'Pipelines',label:'管线资产',icon:'pipeline'}];
export const rigSectionLabel=section=>commonRigSections.find(item=>item.key===section)?.label||stageLabels[section]||section;
const spaceOrder=['Action','Battle','Idle','Interactive','Preview','Roam'];
export function rigSpace(rig,pipeline){
 const declared=pipeline?.type==='Pipeline'?pipeline.data?.SpaceType:undefined;
 const directory=/\/CameraAssets\/(Action|Battle|Idle|Interactive|Preview|Roam)Camera\//.exec(rig?.path||'')?.[1];
 return spaceOrder.includes(declared)?declared:directory||'Unassigned';
}
export const rigTransitionRoles=space=>space==='Idle'?[]:space==='Roam'?['Enter','Exit']:['Enter','Change','Exit'];
export function rigStages(value,pipeline){
 const names=list=>Array.isArray(list)?list.filter(name=>typeof name==='string'):[];
 return [...new Set([...names(pipeline?.data?.Flow),...names(pipeline?.data?.Disabled),...Object.keys(value?.Processors||{})])];
}
export function rigChoicesBySpace(assets){
 const index=new Map(assets.map(a=>[a.path,a])),groups=new Map();
 for(const rig of assets.filter(a=>a.type==='Rig')){
  const pipeline=index.get(assetFile(rig.data?.Pipelines?.[0]||'',assets));
  const space=rigSpace(rig,pipeline);
  const name=typeof rig.data?.Name==='string'&&rig.data.Name.trim()?rig.data.Name:rig.path.split('/').at(-1).replace(/\.rig$/,'');
  if(!groups.has(space))groups.set(space,[]);
  groups.get(space).push({path:rig.path,name});
 }
 return [...groups].sort(([a],[b])=>spaceOrder.concat('Unassigned').indexOf(a)-spaceOrder.concat('Unassigned').indexOf(b)).map(([space,rigs])=>({space,rigs:rigs.sort((a,b)=>a.name.localeCompare(b.name)||a.path.localeCompare(b.path))}));
}
export function processorPipeline(assets,rigPath){
 const rig=assets.find(a=>a.path===rigPath&&a.type==='Rig');
 const pipelinePath=assetFile(rig?.data?.Pipelines?.[0]||'',assets);
 const pipeline=assets.find(a=>a.path===pipelinePath&&a.type==='Pipeline');
 const stages=pipeline?.data?.Stages||{};
 const names=value=>Array.isArray(value)?value.filter(n=>typeof n==='string'):[];
 const make=(name,enabled)=>({name,enabled,implementation:stages[name]?.Implementation||'',configured:Object.hasOwn(rig?.data?.Processors||{},name)});
 return {rig,pipeline,pipelinePath,flow:names(pipeline?.data?.Flow).map(n=>make(n,true)),disabled:names(pipeline?.data?.Disabled).map(n=>make(n,false))};
}
export function processorReferences(rig,stage,assets=[]){
 const value=commonRigSections.some(item=>item.key===stage)?rig?.data?.[stage]:rig?.data?.Processors?.[stage];
 return collectAssetReferences({value},[],[],assets).map(r=>r.path);
}
