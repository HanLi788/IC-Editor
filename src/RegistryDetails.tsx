import {useRef,useState,type KeyboardEvent} from 'react';
import {createPortal} from 'react-dom';
import CheckboxInput from './CheckboxInput';
import {DetailSection} from './AssetDetailLayout';
import MountSlots from './MountSlots';
import AssetSlot from './AssetSlot';
import MetadataInput from './MetadataInput';
import Fields,{Scalar} from './Fields';
import Icon,{IconButton} from './Icon';
import {flushRangeEdits} from './rangeDrafts';
import {assetFile} from './assetPaths.mjs';
import {filename,type Asset} from './types';
import {t} from './i18n';

export function UsageSection({asset,index,open}:any){
 const owners=(index.owners.get(asset.documentId||asset.path)||[]).map((id:string)=>index.byId.get(id));
 return <DetailSection title="引用此资产">{owners.length?<table className="detail-registry-table"><thead><tr><th>{t('直接引用方')}</th><th>{t('字段')}</th></tr></thead>
  <tbody>{owners.map((a:Asset)=><tr key={a.path}><td><button title={a.path} onClick={()=>open(a.path)}>{filename(a.path)}<Icon name="open" size={12}/></button></td>
   <td>{a.refs.filter(r=>r.path===asset.path).map(r=>r.field).join(', ')}</td></tr>)}</tbody></table>:<p>{t('没有引用方')}</p>}</DetailSection>;
}

export function ShareDetails(props:any){
 const {assets,value,onField,onNavigate}=props,registry=value.Assets;
 if(!Array.isArray(registry))return <Fields {...props} path="" assetType="Share"/>;
 const byPath=new Map(assets.map((a:Asset)=>[a.path,a.data?.ParentType]));
 const parent=(ref:any)=>String(byPath.get(assetFile(ref,assets))||t('其他'));
 const groups=new Set(['Bezier','CubicHermiteSpline',...registry.map(parent)]);
 return <>{Array.from(groups,(group:string)=>{
  const members=registry.filter(ref=>parent(ref)===group);
  const change=(next:any[])=>{
   if(next.length<members.length){
    const retained=new Set(next);
    return onField(['Assets'],registry.filter(ref=>parent(ref)!==group||retained.has(ref)),registry);
   }
   let i=0;
   const merged=registry.map(ref=>parent(ref)===group?next[i++]:ref);
   return onField(['Assets'],[...merged,...next.slice(i)],registry);
  };
  const title=group+' '+t('曲线');
  return <div key={group} data-detail-section={title}><MountSlots path="Assets" title={title} type="Curve" mountedPaths={registry.map(ref=>assetFile(ref,assets))} value={members} assets={assets} onNavigate={onNavigate}
   choiceFilter={(a:Asset)=>(group===t('其他')||a.data?.ParentType===group)&&!registry.some(ref=>assetFile(ref,assets)===a.path)} onChange={change}/></div>;
 })}<Fields {...props} path="" assetType="Share" value={Object.fromEntries(Object.entries(value).filter(([k])=>k!=='Assets'))}/></>;
}

export function RigMountManager(props:any){
 const {value,assets,onField,onNavigate}=props;
 const [show,setShow]=useState(false),trigger=useRef<HTMLButtonElement|null>(null);
 async function close(){
  try{await flushRangeEdits(props.path);setShow(false);trigger.current?.focus();}catch(error){props.report(error);}
 }
 function handleKey(event:KeyboardEvent<HTMLDivElement>){
  if(event.defaultPrevented||!event.currentTarget.contains(event.target as Node))return;
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();void close();return;}
  if(event.key!=='Tab')return;
  const controls=event.currentTarget.querySelectorAll<HTMLElement>('button:enabled,input:enabled,select:enabled,textarea:enabled');
  const first=controls[0],last=controls[controls.length-1];
  if(event.shiftKey&&event.target===first){event.preventDefault();last.focus();}
  if(!event.shiftKey&&event.target===last){event.preventDefault();first.focus();}
 }
 return <><IconButton icon="sliders" label={t('管理装置挂载')} className="rig-mount-manager-button" aria-haspopup="dialog" onClick={e=>{trigger.current=e.currentTarget;setShow(true);}}/>
  {show&&createPortal(<div className="modal-overlay" data-numeric-document={props.path}><div className="modal rig-mount-manager" role="dialog" aria-modal="true" aria-label={t('管理装置挂载')} onKeyDown={handleKey}>
   <h2>{t('管理装置挂载')}</h2><div className="rig-mount-manager-scroll"><table className="detail-registry-table"><thead><tr>{['相机空间类型','名称','相机装置','操作'].map(label=><th key={label}>{t(label)}</th>)}</tr></thead>
   <tbody>{(Array.isArray(value.Rigs)?value.Rigs:[]).map((row:any,i:number)=>(!props.space||props.rigPaths.includes(assetFile(row.Asset,assets))||!row.Asset&&row.CameraType===props.space)&&<tr key={i}>
    {['CameraType','Name'].map(key=><td key={key}><MetadataInput name={'Rigs.'+i+'.'+key} value={row[key]} onChange={(next:string)=>onField(['Rigs',i,key],next,row[key])}/></td>)}
    <td><AssetSlot compact type="Rig" label={'Rigs.'+i+'.Asset'} value={row.Asset} assets={assets} onNavigate={onNavigate} onChange={(next:any)=>onField(['Rigs',i,'Asset'],next,row.Asset)}/></td>
    <td><button aria-label={t('移除此项')+' '+row.Name} onClick={()=>onField(['Rigs'],value.Rigs.filter((_:any,n:number)=>n!==i),value.Rigs)}><Icon name="trash"/></button></td>
   </tr>)}</tbody></table></div><div className="modal-actions"><button onClick={()=>onField(['Rigs'],[...(Array.isArray(value.Rigs)?value.Rigs:[]),{CameraType:props.space||'Action',Name:'',Asset:null}],value.Rigs)}><Icon name="plus"/>{t('添加项目')}</button>
   <button autoFocus onClick={close}>{t('关闭')}</button></div></div></div>,document.body)}</>;
}

export function CameraDetails({value,onField}:any){
 const known=['Rigs','Idle','Settings','Assets','Name','Description','SchemaVersion'];
 const labels:Record<string,string>={ActionCamera:'动作相机',CameraActor:'相机 Actor',CameraComponent:'相机组件',IdleCamera:'闲置相机'};
 const settings=value.Settings||{};
 function rows(data:any,parts:string[],prefix=''):React.ReactNode{
  return Object.entries(data).map(([key,field])=>{
   const path=[...parts,key],label=prefix+key;
   if(field&&typeof field==='object')return rows(field,path,label+'.');
   const change=(next:unknown)=>onField(path,next,field);
   return <tr key={path.join('.')}><th scope="row">{t(label)}</th><td>{typeof field==='boolean'?
    <CheckboxInput aria-label={path.join('.')} value={field} onValueChange={change}/>:
    <Scalar label={path.join('.')} previewParts={path} value={field} numeric={typeof field==='number'} onChange={change}/>}</td></tr>;
  });
 }
 function table(title:string,content:React.ReactNode){
  return <DetailSection key={title} title={title}><table className="detail-registry-table camera-settings" aria-label={t(title)}>
   <thead><tr><th>{t('参数')}</th><th>{t('值')}</th></tr></thead><tbody>{content}</tbody></table></DetailSection>;
 }
 const extra=Object.fromEntries(Object.entries(value).filter(([key])=>!known.includes(key)));
 return <>{Object.entries(settings).map(([key,data])=>table(labels[key]||key,data&&typeof data==='object'?
  rows(data,['Settings',key]):rows({[key]:data},['Settings'])))}
  {!!Object.keys(extra).length&&table('全局配置',rows(extra,[]))}</>;
}

export function OcclusionDetails(props:any){
 const material=['MaterialSlot','Opacity','FadeHoldDuration'];
 return <>{[['遮挡探测',false],['材质淡出',true]].map(([label,fade])=><DetailSection key={String(label)} title={String(label)}>
  <Fields {...props} path="" assetType="Occlusion" value={Object.fromEntries(Object.entries(props.value).filter(([k])=>material.includes(k)===fade))}/>
 </DetailSection>)}</>;
}
