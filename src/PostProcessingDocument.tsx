import {useId,useState} from 'react';
import {DetailSection} from './AssetDetailLayout';
import Fields from './Fields';
import AssetPicker from './AssetPicker';
import CurveAssetField from './CurveAssetField';
import CheckboxInput from './CheckboxInput';
import {IconButton} from './Icon';
import {assetFile,assetReference,distinguishingDirectory,documentId} from './assetPaths.mjs';
import {filterCurveChoices,filterParameters} from './postFilter.mjs';
import {t} from './i18n';
import {filename,type Asset} from './types';
import './postProcessing.css';

function AssetName({path,label,directory,onNavigate}:{path:string;label:string;directory?:string;onNavigate:(path:string)=>void}){
 return <button type="button" className="post-asset-name" title={path}
  onClick={event=>{if(event.detail===0)onNavigate(path);}} onDoubleClick={()=>onNavigate(path)}>
  <span>{label}</span>{directory&&<small>{directory}</small>}
 </button>;
}

export default function PostProcessingDocument({value,assets,onField,onTransform,onNavigate,onLinkedField,noneFilterId}:any){
 const [adding,setAdding]=useState(false),filterGroup=useId();
 const filter=value.Processors?.Filter;
 const mounts=Array.isArray(filter?.Assets)?filter.Assets:[];
 const findNone=(list:any[])=>noneFilterId?list.find(mount=>documentId(mount.Asset)===noneFilterId):undefined;
 const noneMount=findNone(mounts);
 const rows=noneMount?[noneMount,...mounts.filter((mount:any)=>mount!==noneMount)]:mounts;
 const filters=(assets as Asset[]).filter(asset=>asset.type==='Filter'&&asset.documentId);
 const curves=filterCurveChoices(assets);
 const byId=new Map(filters.map(asset=>[asset.documentId,asset]));
 const selected=documentId(filter?.CurrentAssetKey)??(noneMount?noneFilterId:'');
 const mountedIds=new Set(mounts.map((mount:any)=>documentId(mount.Asset)));
 const candidates=filters.filter(asset=>!mountedIds.has(asset.documentId));
 const enabled=value.bEnabled;
 const noFilter=t('无滤镜');

 const editFilter=(update:(settings:any)=>void)=>onTransform((current:any)=>{
  const settings=current.Processors?.Filter;
  if(!Array.isArray(settings?.Assets))throw Error(t('滤镜挂载已变化，请重试。'));
  const next={...settings};
  update(next);
  return {...current,Processors:{...current.Processors,Filter:next}};
 });
 const changeSelection=(settings:any,mount:any)=>{
  if(mount)settings.CurrentAssetKey=mount.Asset;
  else delete settings.CurrentAssetKey;
  delete settings.WeightOverride;
 };
 const select=(id:string)=>editFilter(settings=>{
  const mount=id?settings.Assets.find((item:any)=>documentId(item.Asset)===id):undefined;
  if(id&&!mount)throw Error(t('滤镜挂载已变化，请重试。'));
  changeSelection(settings,mount);
 });
 const unmount=(id:string)=>editFilter(settings=>{
  if(noneFilterId&&id===noneFilterId)return;
  settings.Assets=settings.Assets.filter((mount:any)=>documentId(mount.Asset)!==id);
  if(documentId(settings.CurrentAssetKey)===id)changeSelection(settings,findNone(settings.Assets));
 });
 const mount=(file:string)=>{
  const ref=assetReference(file,assets);
  setAdding(false);
  void editFilter(settings=>{
   if(!settings.Assets.some((item:any)=>documentId(item.Asset)===documentId(ref)))settings.Assets=[...settings.Assets,{Asset:ref}];
  });
 };
 const changeEnabled=(next:boolean)=>enabled===undefined?
  onTransform((current:any)=>{
   if(current.bEnabled!==undefined&&current.bEnabled!==next)throw Error(t('该字段已被其他窗口修改，请重试'));
   return {...current,bEnabled:next};
  }):onField(['bEnabled'],next,enabled);

 return <div className="post-workbench-form">
  {(enabled!==undefined||!value.Processors?.VirtualInput)&&<div className="fields depth-0" data-detail-section={t('系统设置')}><div className="field">
   <label htmlFor={filterGroup+'-enabled'}>{t('启用后处理系统')}</label>
   <div className="field-control"><CheckboxInput id={filterGroup+'-enabled'} value={enabled!==false} onValueChange={changeEnabled}/></div>
  </div></div>}
  {value.Processors?.VirtualInput&&<DetailSection title="环境输入"><Fields value={value.Processors.VirtualInput} path="Processors.VirtualInput" parts={['Processors','VirtualInput']} assetType="PostProcessing" assets={assets} onNavigate={onNavigate} onField={onField} onTransform={onTransform}/></DetailSection>}
  <div className="post-workbench-grid">
   <section data-detail-section={t('滤镜挂载')} className="post-mount-section" aria-labelledby={filterGroup}>
    <div className="post-mount-heading"><h3 id={filterGroup}>{t('滤镜资产')}</h3>
     <IconButton type="button" icon="plus" label={t('挂载滤镜')} disabled={!Array.isArray(filter?.Assets)} onClick={()=>setAdding(true)}/></div>
    <div className="post-mount-scroll"><table className="post-mount-table post-filter-table" aria-labelledby={filterGroup}>
     <colgroup><col className="post-radio-col"/><col/><col className="post-duration-col"/><col className="post-curve-col"/><col className="post-weight-col"/><col className="post-action-col"/></colgroup>
     <thead><tr><th scope="col" aria-label={t('当前滤镜')}/><th scope="col">{t('资产')}</th><th scope="col">{t('过渡时长（秒）')}</th>
      <th scope="col">{t('过渡曲线')}</th><th scope="col">{t('默认混合权重')}</th><th scope="col" aria-label={t('操作')}/></tr></thead>
     <tbody>
      {!noneMount&&<tr data-selected={!selected}>
       <td><input type="radio" id={filterGroup+'-none'} name={filterGroup} value="" checked={!selected} onChange={()=>void select('')}/></td>
       <th scope="row" colSpan={5}><label className="post-no-filter" htmlFor={filterGroup+'-none'}>{noFilter}</label></th>
      </tr>}
      {rows.map(({Asset}:any)=>{
       const id=documentId(Asset),asset=byId.get(id),label=filename(asset?.path||assetFile(Asset,assets)||t('引用不存在'));
       const fixed=!!noneFilterId&&id===noneFilterId;
       const {Duration,Curve,Weight}=filterParameters(asset?.data,filter);
       const curve=assetFile(Curve,assets);
       return <tr key={id||label} data-selected={selected===id}>
        <td><input type="radio" aria-label={label} name={filterGroup} value={id} checked={selected===id} disabled={!asset} onChange={()=>void select(id)}/></td>
        <th scope="row">{asset?<AssetName label={label} path={asset.path} directory={distinguishingDirectory(asset.path,filters)} onNavigate={onNavigate}/>:<span className="post-missing-filter">{label}</span>}</th>
        <td>{Duration}</td><td className="post-mount-curve">
         <CurveAssetField label={t('过渡曲线')+' · '+label} value={curve} choices={curves} assets={assets} onNavigate={onNavigate}
          onChoose={onLinkedField&&asset?.data?.Blend&&Object.hasOwn(asset.data.Blend,'Curve')?
           path=>onLinkedField(asset.path,['Blend','Curve'],assetReference(path,assets),asset.data.Blend.Curve):undefined}/>
        </td><td>{fixed?1:Weight}</td>
        <td>{!fixed&&<IconButton type="button" icon="trash" label={t('移除挂载')+' · '+label} onClick={()=>void unmount(id)}/>}</td>
       </tr>;
      })}
     </tbody>
    </table></div>
   </section>
  </div>
  {adding&&<AssetPicker type="Filter" mountedPaths={filters.filter(a=>mountedIds.has(a.documentId)).map(a=>a.path)} choices={candidates} onChoose={mount} onClose={()=>setAdding(false)}/>}
 </div>;
}
