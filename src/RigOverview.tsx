import {useState} from 'react';
import {assetFile} from './assetPaths.mjs';
import {flushRangeEdits} from './rangeDrafts';
import {flushDocumentEdits} from './documentEdits.mjs';
import {rigSpace} from './pipelineViewModel.mjs';
import {stageLabels} from './pipelineModel.mjs';
import {rangeChannels,rangeError,channelLimits} from './rangeChannels.mjs';
import {t} from './i18n';
import Fields from './Fields';
import MountSlots from './MountSlots';
import MetadataInput from './MetadataInput';
import NumericInput from './NumericInput';
import {RatioInput,VectorInput} from './StructuredNumbers';
import {DoubleClickAssetNavigation} from './AssetSlot';
import RigGraph from './RigGraphView';
import ValueReferenceInput from './ValueReferenceInput';
import AssetEvents from './AssetEvents';

const defaultLabels=new Map(rangeChannels.map(([key,label])=>[key,label] as const));
const primary=['Distance','FOV','AspectRatio','AnchorLocOffset','RotationPitch','RotationYaw','RotationRoll'];

function RigDefaults({value,references,onField,onTransform,previewNumber}:any){
 const control=(key:string)=>{
  if(!Object.hasOwn(value,key))return null;
  const current=value[key],name='Defaults.'+key;
  const update=(next:any)=>onField(['Defaults',key],next,current);
  function validate(_:string,n:number){
   // Runtime normalizes rotations; they are not range-asset angle limits.
   if(!Number.isFinite(n))return '请输入完整的有限数值';
   if(['Distance','FOV','OrthoWidth'].includes(key))return rangeError(key,n,n);
   return '';
  }
  return key==='AnchorLocOffset'?<VectorInput previewParts={['Defaults',key]} name={name} value={current} onChange={update}/>:
    key==='AspectRatio'?<RatioInput previewParts={['Defaults',key]} name={name} value={current} onChange={update}/>:
    <NumericInput unit={key==='Distance'?'cm':key==='FOV'||key.startsWith('Rotation')?'°':undefined} {...(['Distance','FOV','OrthoWidth'].includes(key)?channelLimits(key):{})} single previewParts={['FOV','Distance'].includes(key)?undefined:['Defaults',key]} name={name} value={{Value:current}} validate={validate} onPreview={['Distance','FOV'].includes(key)?previewNumber:undefined} onChange={(v:any)=>update(v.Value)}/>;
 };
 const setReference=(key:string,reference:string)=>onTransform((rig:any)=>({...rig,
  DefaultReferences:{...rig.DefaultReferences,[key]:reference}
 }));
 const field=(key:string)=>Object.hasOwn(value,key)&&<tr key={key}><th scope="row">{t(defaultLabels.get(key)||key)}</th>
  <td>{['AnchorLocOffset','RotationPitch','RotationYaw','RotationRoll'].includes(key)?
   <ValueReferenceInput name={'Defaults.'+key} kind={key==='AnchorLocOffset'?'IdleAnchorDefaults':'IdleDefaults'} value={references?.[key]??'World'} onChange={(ref:string)=>setReference(key,ref)}/>: '——'}</td>
  <td>{control(key)}</td></tr>;
 const table=(label:string,rows:React.ReactNode)=><table className="rig-defaults-table mount-table" aria-label={t(label)}>
  <colgroup><col className="rig-default-label"/><col className="rig-default-reference"/><col/></colgroup>
  <thead><tr><th scope="col">{t('参数')}</th><th scope="col">{t('参考系')}</th><th scope="col">{t('默认值')}</th></tr></thead><tbody>{rows}</tbody>
 </table>;
 const projection=Object.keys(value).filter(key=>!primary.includes(key));
 return <details open className="rig-sheet-group"><summary>{t('默认相机参数')}</summary>
  {table('默认相机参数',primary.map(field))}
  {!!projection.length&&<details className="rig-projection"><summary>{t('投影参数')}</summary>{table('投影参数',projection.map(field))}</details>}
 </details>;
}

function RigForm({value,assets,onNavigate,onField,onTransform,inputCatalog,eventPaths,space,pipeline,previewNumber}:any){
 const flow=pipeline?.data?.Flow,disabled=pipeline?.data?.Disabled;
 const stages=[...new Set<string>([...(Array.isArray(flow)?flow:[]),...(Array.isArray(disabled)?disabled:[]),...Object.keys(value.Processors||{})])].filter(k=>Object.hasOwn(value.Processors||{},k));
 const other=Object.fromEntries(Object.entries(value).filter(([k])=>!['Name','Description','Defaults','DefaultReferences','Ranges','Processors','Pipelines','SchemaVersion'].includes(k)));
 if(eventPaths)delete other.Events;
 const controls={assets,onNavigate,onField,onTransform,inputCatalog,assetType:'Rig',rigSpace:space};
 const metadata=(key:'Name'|'Description')=><div className="rig-property"><span>{t(key==='Name'?'名称':'描述')}</span><MetadataInput previewParts={[key]} name={key} value={value[key]} validate={(text:string)=>key==='Name'&&!text.trim()?'名称不能为空':''} onChange={(text:string)=>onField([key],text,value[key])}/></div>;
 return <DoubleClickAssetNavigation.Provider value={true}><div className="asset-form-scroll rig-sheet-scroll"><div className="rig-sheet">
  <div className="rig-property-grid">{metadata('Name')}{metadata('Description')}</div>
  {eventPaths&&<AssetEvents paths={eventPaths} events={value.Events} rigSpace={space} onTransform={onTransform}/>}
  {value.Defaults&&<RigDefaults previewNumber={previewNumber} value={value.Defaults} references={value.DefaultReferences} onField={onField} onTransform={onTransform}/>}
  {!!Object.keys(other).length&&<div className="rig-sheet-group"><Fields {...controls} value={other}/></div>}
  <details open className="rig-sheet-group"><summary>{t('资产引用')}</summary>
   <MountSlots path="Ranges" type="Range" title="范围" value={value.Ranges||[]} assets={assets} onNavigate={onNavigate} onChange={(next:any)=>onField(['Ranges'],next,value.Ranges)}/>
   {stages.map(stage=><details key={stage} open={stage==='Input'} className="rig-stage"><summary>{t(stageLabels[stage]||stage)}{Array.isArray(disabled)&&disabled.includes(stage)&&<small>{t('已禁用')}</small>}</summary>
    <Fields {...controls} value={value.Processors[stage]} path={'Processors.'+stage} parts={['Processors',stage]}/>
   </details>)}
  </details>
  <details className="rig-sheet-group"><summary>{t('高级配置')}</summary><MountSlots path="Pipelines" type="Pipeline" title="管线" value={value.Pipelines||[]} assets={assets} onNavigate={onNavigate} choiceFilter={(asset:any)=>space==='Unassigned'||asset.data?.SpaceType===space} onChange={(next:any)=>onField(['Pipelines'],next,value.Pipelines)}/></details>
 </div></div></DoubleClickAssetNavigation.Provider>;
}

export default function RigDocument(props:any){
 const {value,assets,path,report}=props;
 const [editing,setEditing]=useState(false),[toolbarHost,setToolbarHost]=useState<HTMLDivElement|null>(null);
 const pipeline=assets.find((item:any)=>item.path===assetFile(value.Pipelines?.[0],assets));
 const space=rigSpace({path},pipeline);
 async function switchView(next:boolean){
  if(editing===next)return;
  try{await flushRangeEdits(path);await flushDocumentEdits(path);setEditing(next);}
  catch(reason){report(reason);}
 }
 return <div className="rig-document">
  <div className="rig-mode-toolbar"><div hidden={editing} ref={setToolbarHost}/>
   <div className="rig-mode-switch" role="group" aria-label={t('装置视图')}>{[false,true].map(full=><button key={String(full)} aria-pressed={editing===full} onClick={()=>void switchView(full)}>{t(full?'完整编辑':'关系图')}</button>)}</div>
  </div>
  <div className="rig-graph-pane" hidden={editing}><RigGraph {...props} active={props.active&&!editing} space={space} toolbarHost={toolbarHost}/></div>
  {editing&&<RigForm {...props} space={space} pipeline={pipeline}/>}
 </div>;
}
