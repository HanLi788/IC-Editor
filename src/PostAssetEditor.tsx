import {DetailSection} from './AssetDetailLayout';
import Fields from './Fields';
import NumericInput from './NumericInput';
import MountSlots from './MountSlots';
import {assetFile,assetReference} from './assetPaths.mjs';
import {t} from './i18n';
import PostChannelGroups from './PostChannelGroups';
import AssetEvents from './AssetEvents';
import AssetSlot from './AssetSlot';
import {filterCurveChoices,filterParameters} from './postFilter.mjs';

function FilterParameters({value,assets,onNavigate,onField,isNoneFilter}:any){
 const processor=assets.find((asset:any)=>asset.type==='PostProcessing')?.data?.Processors?.Filter;
 const {Duration,Curve,Weight}=filterParameters(value,processor);
 const curves=filterCurveChoices(assets);
 const linear=curves.find((asset:any)=>asset.documentId==='Shared/CurveAssets/Bezier/Linear.curve');
 const initialCurve=Curve??(linear&&assetReference(linear.path,assets));
 const changeBlend=(key:string,next:any)=>value.Blend?
  onField(['Blend',key],next,value.Blend[key]):
  onField(['Blend'],{Duration,Curve:initialCurve,[key]:next},value.Blend);
 const validateNumber=(min:number,max:number)=>(_:string,n:number)=>!Number.isFinite(n)?'请输入完整的有限数值':
  n<min?t('数值不能小于')+' '+min:n>max?t('数值不能大于')+' '+max:'';
 return <>
  <div className="filter-parameter">
   <span>{t('过渡时长（秒）')}</span>
   <NumericInput single name={t('过渡时长（秒）')} previewParts={['Blend','Duration']} value={{Value:Duration}} min={0} step={.01}
    disabled={!initialCurve} validate={validateNumber(0,Infinity)} onChange={(next:any)=>changeBlend('Duration',next.Value)}/>
  </div>
  <div className="filter-parameter filter-parameter-curve">
   <span>{t('过渡曲线')}</span>
   <AssetSlot compact value={Curve} type="Curve" label={t('过渡曲线')} assets={assets} choices={curves} onNavigate={onNavigate}
    onChange={(next:any)=>changeBlend('Curve',next)}/>
  </div>
  <div className="filter-parameter">
   <span>{t('默认混合权重')}</span>
   {isNoneFilter?<input className="filter-fixed-weight" type="text" aria-label={t('默认混合权重')} value="1" readOnly/>:
    <NumericInput single name={t('默认混合权重')} previewParts={['Weight']} value={{Value:Weight}} min={0} max={1} step={.01}
     validate={validateNumber(0,1)} onChange={(next:any)=>onField(['Weight'],next.Value,value.Weight)}/>}
  </div>
 </>;
}

export default function PostAssetEditor({value,path,assetType,catalog,catalogLink,channels,assets,onNavigate,onTransform,onField,isNoneFilter,grouped,selectedGroup}:any){
 if(grouped&&selectedGroup)return <PostChannelGroups key={path+':'+selectedGroup} channels={channels.filter((channel:{group:string})=>channel.group===selectedGroup)}
  outputs={value.Outputs||{}} onField={onField} onTransform={onTransform} showHeading={false}/>;
 const metadata={...value};delete metadata.Outputs;delete metadata.ChannelCatalog;
 const blends=Object.fromEntries(Object.entries(metadata).filter(([key])=>assetType!=='Filter'&&['Blend','BlendIn','BlendOut'].includes(key)));
 for(const key of Object.keys(blends))delete metadata[key];
 const map=assetType==='MapInput',idField=map?'MapId':assetType==='AreaInput'?'AreaId':undefined;
 if(idField)delete metadata[idField];
 if(map)delete metadata.AreaInputs;
 const filter=assetType==='Filter';
 if(filter){delete metadata.Blend;delete metadata.Weight;}
 const eventPaths=(idField||(filter&&catalog?.filterEvents))&&catalog?.eventPaths;
 const staleFilterEvents=filter&&catalog?.filterEvents===false&&Object.hasOwn(value,'Events');
 if(eventPaths||staleFilterEvents)delete metadata.Events;
 const areas=value.AreaInputs||[];
 const ownedElsewhere=new Set(map?assets.filter((a:any)=>a.type==='MapInput'&&a.path!==path)
  .flatMap((a:any)=>(a.data?.AreaInputs||[]).map((ref:any)=>assetFile(ref,assets))):[]);
 const availableArea=(area:any,index:number)=>!ownedElsewhere.has(area.path)&&!areas.some((ref:any,i:number)=>
  i!==index&&assets.find((a:any)=>a.path===assetFile(ref,assets))?.data?.AreaId===area.data?.AreaId);
 const metadataFields=<Fields value={metadata} assetType={assetType} assets={assets} onNavigate={onNavigate} onField={onField}/>;
 return <div className="post-asset-editor" data-filter={filter}>
  {filter?<DetailSection title="滤镜过渡"><div className="filter-metadata">
   {catalogLink}
   {metadataFields}
   {catalog?.filterTransitions&&<FilterParameters value={value} assets={assets} onNavigate={onNavigate} onField={onField} isNoneFilter={isNoneFilter}/>}
  </div></DetailSection>:<DetailSection title={map?'地图设置':idField?'区域设置':'输入设置'}>
  {idField&&<div className="field"><label>{t(map?'地图编号':'区域编号')}</label><div className="field-control"><NumericInput min={1} integer previewParts={[idField]} single name={idField} value={{Value:value[idField]}}
   validate={(_:string,n:number)=>Number.isSafeInteger(n)&&n>0?'':'请输入正整数'}
   onChange={(next:any)=>onField([idField],next.Value,value[idField])}/></div></div>}
   {metadataFields}
  </DetailSection>}
  {map&&<MountSlots path="AreaInputs" title="区域挂载" type="AreaInput" value={areas} assets={assets} onNavigate={onNavigate}
   choiceFilter={availableArea} onChange={(next:any)=>onField(['AreaInputs'],next,areas)}/>}
  {!!Object.keys(blends).length&&<DetailSection title="混合过渡"><Fields value={blends} assetType={assetType} assets={assets} onNavigate={onNavigate} onField={onField}/></DetailSection>}
  {eventPaths&&<AssetEvents paths={eventPaths} events={value.Events} onTransform={onTransform}/>}
  {staleFilterEvents&&<div className="notice">
   <span>{t('当前 Lua 工作区已移除滤镜事件绑定。')}</span>
   <button type="button" onClick={()=>onTransform((asset:any)=>{const next={...asset};delete next.Events;return next;})}>{t('清除旧滤镜事件')}</button>
  </div>}
  {isNoneFilter?<p className="filter-none-note">{t('过渡完成后释放滤镜对画面的贡献。')}</p>:
   !grouped&&<PostChannelGroups key={path} channels={channels} outputs={value.Outputs||{}} onField={onField} onTransform={onTransform}/>}
 </div>;
}
