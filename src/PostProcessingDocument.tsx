import {useMemo,useState,type CSSProperties} from 'react';
import Fields from './Fields';
import Icon,{assetIcons} from './Icon';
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
 'Processors.Filter.CurrentAssetKey':'初始滤镜',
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
 async function switchView(next:boolean){
  if(next===editing)return;
  try{
   await flushRangeEdits(props.path);
   await flushDocumentEdits(props.path);
   setEditing(next);
  }catch(error){props.report(error);}
 }
 return <div className="rig-document">
  <div className="rig-mode-toolbar">
   <div className="rig-mode-switch" role="group" aria-label={t('后处理视图')}>
    <button type="button" aria-pressed={!editing} onClick={()=>void switchView(false)}>{t('关系图')}</button>
    <button type="button" aria-pressed={editing} onClick={()=>void switchView(true)}>{t('完整编辑')}</button>
   </div>
  </div>
  <PostGraph path={props.path} assets={props.assets} onNavigate={props.onNavigate} hidden={editing}/>
  {editing&&<div className="asset-form-scroll"><div className="asset-form">
   <Fields {...props} assetType="PostProcessing" path="" parts={[]}/>
  </div></div>}
 </div>;
}
