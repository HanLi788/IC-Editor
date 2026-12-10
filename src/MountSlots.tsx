import {FieldCreation} from './NewAssetDialog';
import {useContext,useRef,useState} from 'react';
import {assetReference,assetFile} from './assetPaths.mjs';
import {t,tt} from './i18n';
import AssetSlot from './AssetSlot';
import AssetPicker from './AssetPicker';
import CurveAssetField from './CurveAssetField';
import MountTable from './MountTable';
import Icon from './Icon';

export default function MountSlots({value,onChange,assets,onNavigate,path,type,title=path,minItems=0,choiceFilter=()=>true,allowAdd=true,mountedPaths}:any){
 const [adding,setAdding]=useState(false);
 const drag=useRef<{index:number;signature:string}|null>(null);
 const [insertion,setInsertion]=useState<number|null>(null);
 const max=path==='Pipelines'||path==='Processors.Occlusion'?1:Infinity;
 const choices=assets.filter((a:any)=>!type||type==='Asset'||a.type===type);
 const available=choices.filter((a:any)=>!value.some((ref:any)=>assetFile(ref,assets)===a.path)&&choiceFilter(a,-1));
 const creation=useContext(FieldCreation);
 const canAdd=allowAdd&&value.length<max&&(available.length>0||creation?.types.includes(type));
 const sortable=max>1&&value.length>1;
 function add(file:string){
  if(!canAdd)return;
  onChange([...value,assetReference(file,assets)]);
  setAdding(false);
 }
 function reorder(from:number,to:number){
  if(from===to||to<0||to>=value.length)return;
  const next=[...value];
  next.splice(to,0,...next.splice(from,1));
  onChange(next);
 }
 function finish(){drag.current=null;setInsertion(null);}
 function dragRow(event:React.DragEvent<HTMLTableRowElement>,index:number,drop:boolean){
  const source=drag.current;
  if(!source||!event.dataTransfer.types.includes('application/x-camera-mount-order'))return;
  event.preventDefault();event.stopPropagation();
  const rect=event.currentTarget.getBoundingClientRect();
  const boundary=event.clientY<rect.top+rect.height/2?index:index+1;
  if(drop){
   if(sortable&&source.signature===JSON.stringify(value))reorder(source.index,boundary>source.index?boundary-1:boundary);
   finish();
  }else{
   event.dataTransfer.dropEffect='move';
   setInsertion(boundary===source.index||boundary===source.index+1?null:boundary);
  }
 }
 return <div data-detail-section={['AreaInputs','SensitivityAssets'].includes(path)?t(title):undefined} data-mount={path} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setInsertion(null);}}>
 <MountTable title={title} kind={path} columns={sortable?['','顺序','资产']:['资产']} actions={<button disabled={!canAdd} aria-label={t('添加挂载 ')+path} onClick={()=>setAdding(true)}><Icon name="plus"/></button>}>
  {value.map((ref:any,index:number)=><tr key={JSON.stringify(ref)} data-insert={insertion===index?'before':insertion===value.length&&index===value.length-1?'after':undefined}
    onDragOverCapture={e=>dragRow(e,index,false)} onDropCapture={e=>dragRow(e,index,true)}>
   {sortable&&<><td className="mount-grip-cell"><button type="button" className="drag-handle" draggable aria-label={tt`排序 ${path}.${index}`} title={t('拖动排序；也可用上下方向键调整')}
    onDragStart={e=>{drag.current={index,signature:JSON.stringify(value)};e.dataTransfer.setData('application/x-camera-mount-order',String(index));e.dataTransfer.effectAllowed='move';}}
    onDragEnd={finish} onKeyDown={e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();reorder(index,index+(e.key==='ArrowUp'?-1:1));}}}><Icon name="grip" size={15}/></button></td><td className="mount-order">{index+1}</td></>}
   <td><AssetSlot compact value={ref} type={type} label={path+'.'+index} assets={assets} allowCreate={!mountedPaths} choices={choices.filter((a:any)=>a.path===assetFile(ref,assets)||!value.some((other:any)=>assetFile(other,assets)===a.path)&&choiceFilter(a,index))} onNavigate={onNavigate} onChange={(next:any)=>onChange(value.map((other:any,i:number)=>i===index?next:other))} onRemove={()=>onChange(value.filter((_:any,i:number)=>i!==index))} canRemove={value.length>Math.max(minItems,path==='Pipelines'?1:0)}/></td>
  </tr>)}
  {adding&&type==='Curve'&&<tr><td colSpan={sortable?3:1}><div className="curve-mount-add">
   <CurveAssetField label={t('选择曲线')} choices={available} assets={assets} onNavigate={onNavigate} onChoose={add} mountedPaths={mountedPaths} onAlreadyMounted={()=>setAdding(false)}/>
   <button type="button" onClick={()=>setAdding(false)}>{t('取消')}</button>
  </div></td></tr>}
  {!value.length&&!(adding&&type==='Curve')&&<tr><td><button className="empty-mount" disabled={!canAdd} onClick={()=>setAdding(true)}>{t('添加或拖入资产')}</button></td></tr>}
 </MountTable>{adding&&type!=='Curve'&&<AssetPicker type={type} mountedPaths={mountedPaths} choices={available} onChoose={add} onClose={()=>setAdding(false)}/>}</div>;
}
