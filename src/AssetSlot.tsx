import {useEditorApi} from './EditorApi';
import {createContext,useContext,useState} from 'react';
import {createPortal} from 'react-dom';
import {assetFile,assetReference,distinguishingDirectory} from './assetPaths.mjs';
import {filename} from './types';
import {t} from './i18n';
import {canMountMapping,imcMappingDirectory} from '../electron/input-paths.mjs';
import AssetPicker from './AssetPicker';
import CurveAssetField from './CurveAssetField';
import Icon,{assetIcons} from './Icon';

export const DoubleClickAssetNavigation=createContext(false);
export default function AssetSlot({value,type,assets,onChange,onNavigate,label,choices:providedChoices,compact=false,caption,hideExtension=false,subtitle,mappingMount,referenceWarning,onRename,onRemove,canRemove=true,allowCreate=true}:any){
 const api=useEditorApi();
 const doubleClick=useContext(DoubleClickAssetNavigation);
 const file=assetFile(value,assets),asset=assets.find((a:any)=>a.path===file);
 const [picker,setPicker]=useState(false),[menu,setMenu]=useState<any>(null),[references,setReferences]=useState(false),[error,setError]=useState('');
 const choices=providedChoices||assets.filter((a:any)=>!type||type==='Asset'||a.type===type);
 const size=/^(Channels|Outputs)\./.test(label)?'cell':/^Rows\./.test(label)?'source':'mount';
 const curveField=type==='Curve'||asset?.type==='Curve';
 const name=filename(file),directory=file&&!mappingMount?distinguishingDirectory(file,assets):'';
 const displayName=hideExtension?name.replace(/\.[^.]+$/,''):name;
 const choose=(path:string)=>{
  try{
   if(mappingMount&&path.endsWith('.mapping')&&!canMountMapping(mappingMount.ownerPath,path)){
    throw Error(filename(mappingMount.ownerPath)+' '+t('只能挂载此目录下的映射')+' · '+imcMappingDirectory(mappingMount.ownerPath)+' · '+path);
   }
   const next=choices.find((a:any)=>a.path===path);
   if(!next||type&&type!=='Asset'&&next.type!==type)throw Error(t('资产类型不匹配'));
   if(!onChange)throw Error(t('此挂载不可修改'));
   onChange(assetReference(path,assets));setPicker(false);setError('');
  }catch(e){setError((e as Error).message);}
 };
 const openMenu=(element:HTMLElement)=>{const box=element.getBoundingClientRect();setMenu({left:Math.max(8,Math.min(innerWidth-190,box.right-180)),top:Math.max(8,Math.min(innerHeight-220,box.bottom+4))});};
 const users=assets.filter((a:any)=>a.refs?.some((ref:any)=>ref.path===file));
 return <div className="asset-field" data-field={label}>
  {!compact&&caption&&<span className="asset-field-label">{t(caption)}</span>}
  <div className="asset-card" data-size={size} data-asset-type={asset?.type||type} data-curve-reference={curveField||undefined} data-asset-card
   onContextMenu={curveField&&onChange?e=>{e.preventDefault();openMenu(e.currentTarget);}:undefined}
   onKeyDown={curveField&&onChange?e=>{if(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10'){e.preventDefault();openMenu(e.currentTarget);}}:undefined}
   onDragOver={e=>{if(onChange&&e.dataTransfer.types.includes('application/x-camera-asset')){e.preventDefault();e.dataTransfer.dropEffect='link';}}} onDrop={e=>{if(onChange&&e.dataTransfer.types.includes('application/x-camera-asset')){e.preventDefault();choose(e.dataTransfer.getData('application/x-camera-asset'));}}}>
   {curveField?<CurveAssetField label={label} value={file} choices={choices} assets={assets} onChoose={onChange?choose:undefined} onNavigate={onNavigate} allowCreate={type==='Curve'&&allowCreate}/>:
    <button className="asset-card-name" aria-label={t('打开挂载资产 ')+label} title={file||t('未挂载资产')} disabled={!asset&&!onChange} onClick={e=>{if(!asset)setPicker(true);else if(!doubleClick||e.detail===0)onNavigate(file);}} onDoubleClick={()=>{if(doubleClick&&asset)onNavigate(file);}}>{referenceWarning?<span role="img" aria-label={referenceWarning} title={referenceWarning} className="mapping-reference-warning"><Icon name="warning" size={15}/></span>:<Icon name={assetIcons[asset?.type||type]||'file'} size={15}/>}<span className="asset-card-text">{displayName||t('未挂载资产')}{(subtitle||directory)&&<small title={[subtitle,directory].filter(Boolean).join(' · ')}>{[subtitle,directory].filter(Boolean).join(' · ')}</small>}</span></button>}
   {!curveField&&<div className="asset-card-actions">{onChange&&size!=='cell'&&<button aria-label={t('替换 ')+label} title={t('替换')} onClick={()=>setPicker(true)}><Icon name="replace" size={14}/></button>}<button aria-label={t('更多操作 ')+label} title={t('更多操作')} aria-haspopup="menu" aria-expanded={!!menu} onClick={e=>openMenu(e.currentTarget)}><Icon name="more" size={14}/></button></div>}
  </div>
  {error&&<small role="alert" className="range-error">{error}</small>}
  {picker&&<AssetPicker type={type} choices={choices} value={file} mount={mappingMount} mountedPaths={mappingMount?[file]:undefined} onChoose={choose} onClose={()=>setPicker(false)}/>}
  {menu&&createPortal(<div className="menu-dismiss" onPointerDown={()=>setMenu(null)} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();setMenu(null);}}}><div className="context-menu asset-card-menu" role="menu" style={menu} onPointerDown={e=>e.stopPropagation()}>
   {onChange&&!curveField&&<button role="menuitem" onClick={()=>{setMenu(null);setPicker(true);}}>{t('替换')}</button>}
   <button role="menuitem" disabled={!asset} autoFocus={curveField&&!!asset} onClick={()=>{setMenu(null);onNavigate(file);}}>{t('打开资产')}</button>
   <button role="menuitem" disabled={!asset} onClick={()=>{setMenu(null);api.reveal(file).catch((e:any)=>setError(e.message));}}>{t('在目录中定位')}</button>
   <button role="menuitem" disabled={!asset} onClick={()=>{setMenu(null);setReferences(true);}}>{t('查看引用')}</button>
   {onRename&&<button role="menuitem" onClick={()=>{setMenu(null);onRename();}}>{t('重命名挂载')}</button>}
   {onRemove&&<button role="menuitem" aria-label={t('移除 ')+label} disabled={!canRemove} onClick={()=>{setMenu(null);onRemove();}}>{t('移除挂载')}</button>}
  </div></div>,document.body)}
  {references&&createPortal(<div className="modal-overlay"><div className="modal" role="dialog" aria-label={t('资产引用')}><h2>{t('资产引用')}</h2>{users.map((a:any)=><button key={a.path} className="reference-file" onClick={()=>{setReferences(false);onNavigate(a.path);}} title={a.path}>{filename(a.path)} {distinguishingDirectory(a.path,assets)}</button>)}{!users.length&&<span>{t('没有引用方')}</span>}<div className="modal-actions"><button onClick={()=>setReferences(false)}>{t('关闭')}</button></div></div></div>,document.body)}
 </div>;
}
