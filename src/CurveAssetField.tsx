import {useContext,useEffect,useId,useState} from 'react';
import CurveHoverPreview from './CurveHoverPreview';
import {FieldCreation} from './NewAssetDialog';
import {distinguishingDirectory} from './assetPaths.mjs';
import {filename,type Asset} from './types';
import {t} from './i18n';

type Props={
  label:string;
  value?:string;
  choices?:Asset[];
  assets:Asset[];
  onChoose?:(path:string)=>void;
  onNavigate:(path:string)=>void;
  allowCreate?:boolean;
  mountedPaths?:string[];
  onAlreadyMounted?:()=>void;
};

function curveCaption(path:string,peers:Asset[]){
  const name=filename(path);
  const directory=distinguishingDirectory(path,peers);
  return directory?name+' · '+directory:name;
}

export default function CurveAssetField({label,value='',choices=[],assets,onChoose,onNavigate,allowCreate=true,mountedPaths,onAlreadyMounted}:Props){
  const creation=useContext(FieldCreation);
  const previewId=useId();
  const [anchor,setAnchor]=useState<HTMLElement|null>(null);
  const [created,setCreated]=useState('');
  const [error,setError]=useState('');
  const curve=assets.find(asset=>asset.path===value&&asset.type==='Curve');
  const options=choices.filter(asset=>asset.documentId);
  const canCreate=allowCreate&&creation?.types.includes('Curve');
  useEffect(()=>{
    if(!created||!assets.some(asset=>asset.path===created))return;
    setCreated('');
    if(mountedPaths?.includes(created))onAlreadyMounted?.();
    else if(options.some(asset=>asset.path===created))onChoose?.(created);
    else setError(t('请选择有效的曲线资产'));
  },[created,assets,options,mountedPaths,onAlreadyMounted,onChoose]);

  const current=options.some(asset=>asset.path===value);
  return <>
    <div className="curve-asset-control" data-editable={onChoose?true:undefined}>
      {curve&&<button type="button" role="link" className="curve-asset-link" title={value} aria-describedby={anchor?previewId:undefined}
        onMouseEnter={event=>setAnchor(event.currentTarget)} onMouseLeave={()=>setAnchor(null)}
        onFocus={event=>setAnchor(event.currentTarget)} onBlur={()=>setAnchor(null)}
        onClick={()=>{setAnchor(null);onNavigate(value);}}>{curveCaption(value,assets)}</button>}
      {onChoose&&<select className="curve-asset-select" data-arrow={curve?'true':undefined} aria-label={label} aria-invalid={!!value&&!current}
        title={curve?t('替换')+' · '+label:value||t('选择曲线')} value={value} disabled={!options.length&&!canCreate}
        onChange={event=>{
          const path=event.target.value;
          setError('');
          if(path==='@create')creation?.start('Curve',setCreated,value);
          else onChoose(path);
        }}>
        {!current&&<option value={value} disabled>{value?filename(value):t('选择曲线')}</option>}
        {options.map(asset=><option key={asset.path} value={asset.path} title={asset.path}>{curveCaption(asset.path,options)}</option>)}
        {canCreate&&<option value="@create">{t('新建曲线资产')}…</option>}
      </select>}
      {!onChoose&&!curve&&<span title={value||undefined}>{value?filename(value):'—'}</span>}
    </div>
    {error&&<small role="alert" className="range-error">{error}</small>}
    {anchor&&curve?.data&&<CurveHoverPreview anchor={anchor} data={curve.data} name={filename(value)} id={previewId}/>}
  </>;
}
