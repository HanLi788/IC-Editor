import {t,tt} from './i18n';
import {useContext,useEffect,useState,type ReactNode} from 'react';
import {FieldCreation,type MountContext} from './NewAssetDialog';
import {createPortal} from 'react-dom';
import {distinguishingDirectory} from './assetPaths.mjs';
import {Asset,typeNames,filename} from './types';
import Icon,{IconButton,assetIcons} from './Icon';

export default function AssetPicker({type,choices,value,onChoose,onClose,mountedPaths,mount,children}: {type:string;choices:Asset[];value?:string;onChoose:(path:string)=>void;onClose:()=>void;mountedPaths?:string[];mount?:MountContext;children?:ReactNode}){
  const [query,setQuery]=useState('');
  const creation=useContext(FieldCreation);
  const [created,setCreated]=useState('');
  useEffect(()=>{
    if(!created)return;
    if(mountedPaths?.includes(created)){setCreated('');onClose();}
    else if(choices.some(a=>a.path===created)){setCreated('');onChoose(created);}
  },[created,choices,mountedPaths,onChoose,onClose]);
  const matches=choices.filter(a=>`${a.path} ${a.data?.Name||''}`.toLowerCase().includes(query.toLowerCase()));
  return createPortal(<div className="modal-overlay" onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();onClose();}}}>
    <div className="modal asset-picker" role="dialog" aria-label={type?t('选择')+(typeNames[type]||t('引用资产')):t('打开资产')}>
      <h2>{type?t('选择')+(typeNames[type]||t('引用资产')):t('打开资产')}</h2>
      {children}
      <input autoFocus aria-label={t("筛选引用资产")} placeholder={t("名称或路径")} value={query} onChange={e=>setQuery(e.target.value)}/>
      <div className="picker-list">{matches.map(a=><button key={a.path} title={a.path} onClick={()=>onChoose(a.path)}><span className={'type-'+a.type}><Icon name={assetIcons[a.type]} size={26}/></span><div><b>{filename(a.path)}</b><small>{distinguishingDirectory(a.path,choices)||t(typeNames[a.type]||a.type)}</small></div>{a.path===value&&<Icon name="check"/>}</button>)}{!matches.length&&<p className="notice">{t("没有可选资产")}</p>}</div>
      <div className="modal-actions">{creation?.types.includes(type)&&<button onClick={()=>creation.start(type,file=>{setQuery(file);setCreated(file);},value,mount)}><Icon name="plus"/>{t("新建资产")}</button>}<IconButton icon="close" label={t("取消")} onClick={onClose}>{t("取消")}</IconButton></div>
    </div>
  </div>,document.querySelector('dialog.asset-detail-dialog[open]')||document.body);
}
