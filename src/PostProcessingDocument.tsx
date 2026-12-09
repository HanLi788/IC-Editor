import {useId,useMemo,useState,type CSSProperties} from 'react';
import Fields from './Fields';
import CheckboxInput from './CheckboxInput';
import Icon,{assetIcons,IconButton} from './Icon';
import {distinguishingDirectory,documentId} from './assetPaths.mjs';
import {t} from './i18n';
import {filename,type Asset} from './types';
import {buildPostTree,layoutRigTree} from './rigGraph.mjs';
import {flushRangeEdits} from './rangeDrafts';
import {flushDocumentEdits} from './documentEdits.mjs';
import './postProcessingGraph.css';

const stageIcons:Record<string,string>={
 'group:Processors.VirtualInput':'input',
 'group:Processors.Filter':'outputs',
 'group:Processors.Effects':'effect',
};
const graphSize={showGroups:true,width:204,height:32,step:264,gap:6,padding:20,top:20};
const issues:Record<string,string>={missing:'引用不存在',cycle:'循环引用',limit:'更多引用'};
const filterRelations:Record<string,string>={
 'Processors.Filter.CurrentAssetKey':'当前滤镜',
 'Processors.Filter.Blend.Curve':'混合曲线',
};

function PostGraph({path,assets,onNavigate,hidden}:{
 path:string;assets:Asset[];onNavigate:(path:string)=>void;hidden:boolean;
}){
 const layout=useMemo(()=>{
  const tree=buildPostTree(assets,path);
  return layoutRigTree(tree,new Set(tree.nodes.keys()),graphSize);
 },[assets,path]);

 return <div className="post-reference-graph" hidden={hidden} role="region" aria-label={t('后处理关系图')} tabIndex={0}>
  <div className="post-reference-board" style={{width:layout.width,height:layout.height}}>
   <svg className="post-reference-wires" width={layout.width} height={layout.height} aria-hidden="true">
    {layout.links.map(({from,to})=>{
     const x=from.x+from.width,y=from.y+from.height/2,end=to.y+to.height/2,mid=(x+to.x)/2;
     return <path key={to.node.id} d={`M ${x} ${y} C ${mid} ${y}, ${mid} ${end}, ${to.x} ${end}`}/>;
    })}
   </svg>
   {layout.nodes.map(({node,x,y,width,height})=>{
    const style:CSSProperties={left:x,top:y,width,height};
    if(node.kind==='group')return <div key={node.id} className="post-reference-node post-reference-stage" data-post-stage={node.id.split('.').at(-1)} style={style}>
     <Icon name={stageIcons[node.id]||'link'}/><span>{t(node.label)}</span>{!node.children.length&&<small>{t('未挂载')}</small>}
    </div>;
    if(node.id==='root')return <div key={node.id} className="post-reference-node post-reference-root" data-asset-type="PostProcessing" style={style}>
     <Icon name="outputs"/><span>{t('后处理入口')}</span>
    </div>;
    const label=node.path?filename(node.path):t(issues[node.issue]);
    if(!node.asset)return <div key={node.id} className="post-reference-node post-reference-issue" title={node.path} style={style}>
     <Icon name="warning"/><span>{label}</span>{node.path&&<small>{t(issues[node.issue])}</small>}
    </div>;
    const note=issues[node.issue]||filterRelations[node.edge];
    return <button key={node.id} type="button" className="post-reference-node post-reference-asset" style={style} title={node.path}
     data-asset-type={node.asset.type} data-post-node={node.path}
     onDoubleClick={()=>onNavigate(node.path)} onClick={event=>{if(event.detail===0)onNavigate(node.path);}}>
     <Icon name={assetIcons[node.asset.type]||'file'}/><span>{label}</span>{note&&<small>{t(note)}</small>}
    </button>;
   })}
  </div>
 </div>;
}

export default function PostProcessingDocument(props:any){
 const [editing,setEditing]=useState(false);
 const filterLabel=useId();
 const {bEnabled,...fields}=props.value;
 const showEnabled=bEnabled!==undefined||!fields.Processors?.VirtualInput;
 const filter=fields.Processors?.Filter;
 const mounts=Array.isArray(filter?.Assets)?filter.Assets:[];
 const availableFilters=(props.assets as Asset[]).filter(asset=>asset.type==='Filter'&&asset.documentId&&
  mounts.some((mount:any)=>documentId(mount?.Asset)===asset.documentId));
 const selectedId=filter?.CurrentAssetKey===undefined?'':documentId(filter.CurrentAssetKey)||'#invalid';
 const selected=availableFilters.find(asset=>asset.documentId===selectedId);
 function changeFilter(id:string){
  return props.onTransform((current:any)=>{
   const settings=current?.Processors?.Filter;
   if(!Array.isArray(settings?.Assets))throw Error(t('滤镜挂载已变化，请重试。'));
   const mount=id?settings.Assets.find((item:any)=>documentId(item?.Asset)===id):undefined;
   if(id&&!mount)throw Error(t('滤镜挂载已变化，请重试。'));
   const next={...settings};
   if(mount)next.CurrentAssetKey=mount.Asset;
   else delete next.CurrentAssetKey;
   return {...current,Processors:{...current.Processors,Filter:next}};
  });
 }
 function changeEnabled(value:boolean){
  if(bEnabled!==undefined)return props.onField(['bEnabled'],value,bEnabled);
  return props.onTransform((current:any)=>{
   if(current.bEnabled!==undefined&&current.bEnabled!==value)throw Error(t('该字段已被其他窗口修改，请重试'));
   return {...current,bEnabled:value};
  });
 }
 async function switchView(next:boolean){
  if(next===editing)return;
  try{
   await flushRangeEdits(props.path);
   await flushDocumentEdits(props.path);
   setEditing(next);
  }catch(error){props.report(error);}
 }
 return <div className="rig-document">
  <div className="rig-mode-toolbar post-mode-toolbar">
   {Array.isArray(filter?.Assets)&&<div className="post-filter-control">
    <label htmlFor={filterLabel}>{t('当前滤镜')}</label>
    <select id={filterLabel} value={selectedId} onChange={event=>void changeFilter(event.target.value)}>
     <option value="">{t('关闭滤镜')}</option>
     {selectedId&&!selected&&<option value={selectedId} disabled>{t('当前滤镜不可用')}</option>}
     {availableFilters.map(asset=>{
      const directory=distinguishingDirectory(asset.path,availableFilters);
      return <option key={asset.documentId} value={asset.documentId} title={asset.path}>
       {filename(asset.path).replace(/\.filter$/,'')}{directory?' · '+directory:''}
      </option>;
     })}
    </select>
    <IconButton icon="open" label={t('打开当前滤镜')} disabled={!selected} onClick={()=>{if(selected)props.onNavigate(selected.path);}}/>
   </div>}
   <div className="rig-mode-switch" role="group" aria-label={t('后处理视图')}>
    <button type="button" aria-pressed={!editing} onClick={()=>void switchView(false)}>{t('关系图')}</button>
    <button type="button" aria-pressed={editing} onClick={()=>void switchView(true)}>{t('完整编辑')}</button>
   </div>
  </div>
  <PostGraph path={props.path} assets={props.assets} onNavigate={props.onNavigate} hidden={editing}/>
  {editing&&<div className="asset-form-scroll"><div className="asset-form">
   {showEnabled&&<div className="fields depth-0"><div className="field">
    <label htmlFor="post-processing-enabled">{t('启用后处理系统')}</label>
    <div className="field-control"><CheckboxInput id="post-processing-enabled" value={bEnabled!==false} onValueChange={changeEnabled}/></div>
   </div></div>}
   <Fields {...props} value={fields} assetType="PostProcessing" path="" parts={[]}/>
  </div></div>}
 </div>;
}
