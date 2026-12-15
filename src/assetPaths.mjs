export const assetKey=p=>typeof p==='string'&&p.startsWith('Assets/')?p.slice(7):p;
export const workbenchRoots={
 input:['Assets'],
 gameplay:['Assets/GameplayCameraSystem','Assets/Shared'],
 post:['Assets/PostProcessingSystem','Assets/Shared'],
};
const directoryLabels={
 'Assets/GameplayCameraSystem':'玩法相机',
 'Assets/PostProcessingSystem':'后处理',
 'Assets/Shared':'共享资产',
};
export const directoryLabel=path=>directoryLabels[path]??path.split('/').at(-1);
export const directoryBreadcrumbs=path=>path.split('/').map((_,index,parts)=>{
 const directory=parts.slice(0,index+1).join('/');
 return {path:directory,label:directoryLabel(directory)};
});
export const directoryParent=path=>path.slice(0,Math.max(0,path.lastIndexOf('/')));
export const inDirectory=(path,directory)=>path===directory||path.startsWith(directory+'/');
export const documentId=value=>value&&typeof value==='object'&&!Array.isArray(value)?value.$ref?.DocumentId:undefined;
export const assetFile=(value,assets=[])=>{
 const id=documentId(value);
 if(id!==undefined)return assets.find(a=>a.documentId===id)?.path||id;
 return typeof value==='string'&&/^(Shared|GameplayCameraSystem|PostProcessingSystem)\//.test(value)?'Assets/'+value:typeof value==='string'?value:'';
};
export function assetReference(file,assets){
 const asset=assets.find(a=>a.path===file);
 if(!asset?.documentId)throw Error('资产未登记到文档索引：'+file);
 return {$ref:{DocumentId:asset.documentId,Pointer:''}};
}
const suffixes={mapping:'Mapping',imc:'IMC',rig:'Rig',pipeline:'Pipeline',userInput:'Input',transitionInput:'TransitionInput',inputBlend:'InputBlend',transitionValue:'Value',curve:'Curve',effect:'Effect',range:'Range',smooth:'Smooth',sensitivity:'Sensitivity',occlusion:'Occlusion',camera:'Camera',share:'Share',postProcessing:'PostProcessing',channel:'PostChannel',virtualInput:'VirtualInput',mapInput:'MapInput',areaInput:'AreaInput',filter:'Filter'};
export function referenceType(value){
 const id=documentId(value);
 if(typeof id!=='string')return undefined;
 if(id.startsWith('PostProcessingSystem/')&&id.endsWith('.effect'))return 'PostEffect';
 return suffixes[id.split('.').at(-1)];
}
export function collectAssetReferences(value,parts=[],refs=[],assets=[]){
 if(!value||typeof value!=='object')return refs;
 if(Object.hasOwn(value,'$ref')){refs.push({path:assetFile(value,assets),documentId:documentId(value),type:referenceType(value),field:parts.join('.'),parts});return refs;}
 for(const [key,v]of Object.entries(value)){
  if(['Name','Description','Params','PerformanceType'].includes(key))continue;
  const next=[...parts,key];
  if(v&&typeof v==='object')collectAssetReferences(v,next,refs,assets);
 }
 return refs;
}
export const assetExtensions={Rig:'.rig',Pipeline:'.pipeline',Input:'.userInput',TransitionInput:'.transitionInput',InputBlend:'.inputBlend',Value:'.transitionValue',Curve:'.curve',Effect:'.effect',Range:'.range',Smooth:'.smooth',Sensitivity:'.sensitivity',Occlusion:'.occlusion',VirtualInput:'.virtualInput',MapInput:'.mapInput',AreaInput:'.areaInput',Filter:'.filter'};

// Use the shortest parent suffix that distinguishes files with the same name.
export function distinguishingDirectory(path,assets){
 const parts=path.split('/'),name=parts.pop();
 const peers=assets.filter(a=>a.path!==path&&a.path.split('/').at(-1)===name);
 if(!peers.length)return '';
 for(let length=1;length<=parts.length;length++){
  const suffix=parts.slice(-length).join('/');
  if(!peers.some(a=>a.path.split('/').slice(0,-1).slice(-length).join('/')===suffix))return suffix;
 }
 return parts.join('/');
}
