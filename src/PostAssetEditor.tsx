import {useState} from 'react';
import Fields from './Fields';
import NumericInput from './NumericInput';
import MountSlots from './MountSlots';
import {assetFile} from './assetPaths.mjs';
import EffectTable from './EffectTable';
import {t} from './i18n';
import PostChannelGroups from './PostChannelGroups';
import AssetEvents from './AssetEvents';
export default function PostAssetEditor({value,path,assetType,catalog,assets,onNavigate,onTransform,onField}:any){
 const [presets,setPresets]=useState<any>({});
 const numeric=assetType==='NumEffect',channels=catalog?.postProcessing||[];
 const metadata={...value};delete metadata.Outputs;if(numeric){delete metadata.Source;delete metadata.Domain;}
 const map=assetType==='MapInput',idField=map?'MapId':assetType==='AreaInput'?'AreaId':undefined;
 if(idField)delete metadata[idField];
 if(map)delete metadata.AreaInputs;
 const filter=assetType==='Filter';
 const eventPaths=(idField||(filter&&catalog?.filterEvents))&&catalog?.eventPaths;
 const staleFilterEvents=filter&&catalog?.filterEvents===false&&Object.hasOwn(value,'Events');
 if(eventPaths||staleFilterEvents)delete metadata.Events;
 const areas=value.AreaInputs||[];
 const ownedElsewhere=new Set(map?assets.filter((a:any)=>a.type==='MapInput'&&a.path!==path)
  .flatMap((a:any)=>(a.data?.AreaInputs||[]).map((ref:any)=>assetFile(ref,assets))):[]);
 const availableArea=(area:any,index:number)=>!ownedElsewhere.has(area.path)&&!areas.some((ref:any,i:number)=>
  i!==index&&assets.find((a:any)=>a.path===assetFile(ref,assets))?.data?.AreaId===area.data?.AreaId);
 return <div className={'post-asset-editor'+(numeric?' numeric-post-editor':'')}>
  {idField&&<div className="field"><label>{t(map?'地图编号':'区域编号')}</label><div className="field-control"><NumericInput min={1} integer previewParts={[idField]} single name={idField} value={{Value:value[idField]}}
   validate={(_:string,n:number)=>Number.isSafeInteger(n)&&n>0?'':'请输入正整数'}
   onChange={(next:any)=>onField([idField],next.Value,value[idField])}/></div></div>}
  {map&&<MountSlots path="AreaInputs" title="区域挂载" type="AreaInput" value={areas} assets={assets} onNavigate={onNavigate}
   choiceFilter={availableArea} onChange={(next:any)=>onField(['AreaInputs'],next,areas)}/>}
  <Fields value={metadata} assetType={assetType} assets={assets} onNavigate={onNavigate} onField={onField}/>
  {eventPaths&&<AssetEvents paths={eventPaths} events={value.Events} onTransform={onTransform}/>}
  {staleFilterEvents&&<div className="notice">
   <span>{t('当前 Lua 工作区已移除滤镜事件绑定。')}</span>
   <button type="button" onClick={()=>onTransform((asset:any)=>{const next={...asset};delete next.Events;return next;})}>{t('清除旧滤镜事件')}</button>
  </div>}
  {numeric&&<EffectTable value={value} path="" catalog={catalog} onField={onField} onTransform={onTransform} assets={assets} onNavigate={onNavigate} presets={presets} setPresets={setPresets} post numericPost propertiesOnly/>}
  <PostChannelGroups key={path} channels={channels} outputs={value.Outputs||{}} numeric={numeric} domain={value.Domain}
   assets={assets} onNavigate={onNavigate} onField={onField} onTransform={onTransform}/>
 </div>;
}
