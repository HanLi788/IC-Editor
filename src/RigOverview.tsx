import {assetFile} from './assetPaths.mjs';
import {rigSpace} from './pipelineViewModel.mjs';
import {rangeChannels,rangeError,channelLimits} from './rangeChannels.mjs';
import {t} from './i18n';
import Fields from './Fields';
import {DetailSection,DetailTables} from './AssetDetailLayout';
import {Fragment} from 'react';
import type {SectionGroup} from './cameraCategories';
import NumericInput from './NumericInput';
import {RatioInput,VectorInput} from './StructuredNumbers';
import {DoubleClickAssetNavigation} from './AssetSlot';
import ValueReferenceInput from './ValueReferenceInput';
import AssetEvents from './AssetEvents';

const defaultLabels=new Map(rangeChannels.map(([key,label])=>[key,label] as const));
const primary=['Distance','FOV','AspectRatio','AnchorLocOffset','RotationPitch','RotationYaw','RotationRoll'];

const referenceFields=['AnchorLocOffset','RotationPitch','RotationYaw','RotationRoll'];
function RigReference({field,references,onTransform}:any){
 return <ValueReferenceInput name={'Defaults.'+field} kind={field==='AnchorLocOffset'?'IdleAnchorDefaults':'IdleDefaults'}
  value={references?.[field]??'World'} onChange={(ref:string)=>onTransform((rig:any)=>({...rig,
   DefaultReferences:{...rig.DefaultReferences,[field]:ref}}))}/>;
}
function RigDefaults({value,references,onField,onTransform,previewNumber,withReferences}:any){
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
 const field=(key:string)=>Object.hasOwn(value,key)&&<tr key={key}><th scope="row">{t(defaultLabels.get(key)||key)}</th>
  <td>{withReferences&&referenceFields.includes(key)?
   <RigReference field={key} references={references} onTransform={onTransform}/>: '——'}</td>
  <td>{control(key)}</td></tr>;
 const table=(label:string,rows:React.ReactNode)=><table className="rig-defaults-table mount-table" aria-label={t(label)}>
  <colgroup><col className="rig-default-label"/><col className="rig-default-reference"/><col/></colgroup>
  <thead><tr><th scope="col">{t('参数')}</th><th scope="col">{t('参考系')}</th><th scope="col">{t('默认值')}</th></tr></thead><tbody>{rows}</tbody>
 </table>;
 const projection=Object.keys(value).filter(key=>!primary.includes(key));
 return <details open className="rig-sheet-group" data-detail-section={t('默认相机参数')}><summary>{t('默认相机参数')}</summary>
  {table('默认相机参数',primary.map(field))}
  {!!projection.length&&<details className="rig-projection"><summary>{t('投影参数')}</summary>{table('投影参数',projection.map(field))}</details>}
 </details>;
}

export default function RigDocument({group,value,assets,path,eventPaths,onNavigate,onField,onTransform,inputCatalog,previewNumber,renderMount}:any){
 const pipeline=assets.find((item:any)=>item.path===assetFile(value.Pipelines?.[0],assets));
 const space=rigSpace({path},pipeline);
 const fields:SectionGroup['fields']=group?.fields??['Events','Defaults','DefaultReferences','Anchor','Screen'].map(path=>({path}));
 const paths=new Set(fields.map(f=>f.path));
 const controls={assets,onNavigate,onField,onTransform,inputCatalog,assetType:'Rig',rigSpace:space};
 const heading=group?.label||'基础配置';
 return <DetailTables type="Rig" heading={heading} literal={group?.localize===false} section={group?.key}>
  <DoubleClickAssetNavigation.Provider value={true}><div className="rig-sheet">
   {!fields.length&&<DetailSection title={heading} literal={group?.localize===false}><p>{t('此装置未配置该类别')}</p></DetailSection>}
   {fields.map(({path:field,mount})=>{
    if(mount)return <Fragment key={field}>{renderMount(mount)}</Fragment>;
    const parts=field.split('.'),key=parts.pop()!,parent=parts.reduce((v,k)=>v&&Object.hasOwn(v,k)?v[k]:undefined,value);
    const data=parent&&Object.hasOwn(parent,key)?parent[key]:undefined;
    if(eventPaths&&(field==='Events'||parts.join('.')==='Events'))return <AssetEvents key={field} paths={eventPaths}
     events={value.Events} phaseFilter={field==='Events'?undefined:key} rigSpace={space} onTransform={onTransform}/>;
    if(field==='Defaults'&&data)return <RigDefaults key={field} value={data} references={value.DefaultReferences} withReferences={paths.has('DefaultReferences')}
     previewNumber={previewNumber} onField={onField} onTransform={onTransform}/>;
    if(field==='DefaultReferences'||parts.join('.')==='DefaultReferences'){
     if(!value.Defaults||field==='DefaultReferences'&&paths.has('Defaults'))return null;
     return <DetailSection key={field} title="参考系">{(field==='DefaultReferences'?referenceFields:[key]).map(name=><label key={name}>
      {t(defaultLabels.get(name)||name)} <RigReference field={name} references={value.DefaultReferences} onTransform={onTransform}/></label>)}</DetailSection>;
    }
    if(data===undefined)return null;
    return <div key={field} className="rig-sheet-group"><Fields {...controls} value={{[key]:data}} parts={parts} path={parts.join('.')}/></div>;
   })}
  </div></DoubleClickAssetNavigation.Provider>
 </DetailTables>;
}
