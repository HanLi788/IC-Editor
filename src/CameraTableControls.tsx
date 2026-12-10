import {useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import AssetPicker from './AssetPicker';
import {DetailSection,DetailTables} from './AssetDetailLayout';
import Icon,{IconButton} from './Icon';
import {assetFile,assetReference,distinguishingDirectory} from './assetPaths.mjs';
import {identity} from './assetHierarchy.mjs';
import {mountChoices,type Category,type Owner} from './cameraCategories';
import {filename,type Asset} from './types';
import {t,tt} from './i18n';

type Props={
 category:Category;assets:Asset[];rig:Asset;rigTrail:string[];trail:string[];space:string;path:string;active:boolean;children:ReactNode;
 open:(path:string,trail:string[],key:string)=>void;
 edit:(owner:string,parts:string[],value:any,base:any,origin:string)=>Promise<unknown>;report:(error:unknown)=>void;
};
const fileLabel=(asset:Asset,peers:Asset[])=>[filename(asset.path),distinguishingDirectory(asset.path,peers)].filter(Boolean).join(' · ');
const orderType='application/x-camera-table-order';

export default function CameraTableControls({category,assets,rig,rigTrail,trail,space,path,active,children,open,edit,report}:Props){
 const {owners}=category,empty=!category.members.length;
 const [picker,setPicker]=useState<{mode:'add'|'replace';owner:string}|null>(null);
 const drag=useRef<{ownerPath:string;value:string;index:number}|null>(null);
 const list=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{
  const container=list.current,row=container?.querySelector<HTMLElement>('[aria-current="page"]')?.parentElement;
  if(!active||!container||!row)return;
  if(row.offsetTop<container.scrollTop)container.scrollTop=row.offsetTop;
  else if(row.offsetTop+row.offsetHeight>container.scrollTop+container.clientHeight)container.scrollTop=row.offsetTop+row.offsetHeight-container.clientHeight;
 },[active,path,category.members.length,trail]);
 const refs=(owner:Owner):any[]=>owner.array?owner.value:[owner.value];
 const indexOf=(owner:Owner,file:string)=>refs(owner).findIndex(ref=>assetFile(ref,assets)===file);
 const currentOwners=owners.filter(owner=>indexOf(owner,path)>=0);
 const current=currentOwners.find(owner=>identity(owner.asset)===trail.at(-2))||currentOwners[0]||owners[0];
 const owned=current&&owners.length>1?refs(current).flatMap(ref=>{
  const file=assetFile(ref,assets);
  return category.members.filter(member=>member.asset.path===file);
 }):[];
 const members=owned.length?[...new Set([...owned,...category.members])]:category.members;
 const pickingOwner=owners.find(owner=>owner.asset.path===picker?.owner);
 const route=(owner:Owner,asset:Asset)=>[...rigTrail,...(owner.asset.path===rig.path?[]:[identity(owner.asset)]),identity(asset)];
 const show=(owner:Owner,asset:Asset)=>open(asset.path,route(owner,asset),category.tabKey);
 async function write(owner:Owner,next:any,origin:string){
  if(owner.value===undefined||next===undefined){
   const parts=owner.parts.slice(0,-1),key=owner.parts.at(-1)!;
   const base=parts.reduce((data,name)=>data[name],owner.asset.data),parent={...base};
   if(next===undefined)delete parent[key];else parent[key]=next;
   await edit(owner.asset.path,parts,parent,base,origin);
  }else await edit(owner.asset.path,owner.parts,next,owner.value,origin);
 }
 async function choose(file:string){
  const owner=pickingOwner,asset=assets.find(a=>a.path===file);
  if(!picker||!asset||!owner||!mountChoices(category,owner,space,assets).includes(asset))return;
  const mode=picker.mode;
  setPicker(null);
  try{
   const ref=assetReference(file,assets);
   let next:any=ref;
   if(owner.array){
    next=[...owner.value];
    const index=category.single?0:mode==='add'?next.length:indexOf(owner,path);
    if(index<0)return;
    next.splice(index,category.single||mode==='replace'?1:0,ref);
   }
   await write(owner,next,file);
   show(owner,asset);
  }catch(error){report(error);}
 }
 async function remove(){
  if(!current)return;
  const index=indexOf(current,path);
  if(index<0)return;
  const otherOwner=currentOwners.find(owner=>owner!==current);
  const adjacent=members[members.findIndex(m=>m.asset.path===path)+1]||members.find(m=>m.asset.path!==path);
  const destination=otherOwner?members.find(m=>m.asset.path===path):adjacent;
  try{
   await write(current,current.array?current.value.filter((_:any,i:number)=>i!==index):undefined,destination?.asset.path||rig.path);
   if(otherOwner&&destination)show(otherOwner,destination.asset);
   else open(destination?.asset.path||rig.path,destination?.trail||rigTrail,destination?category.tabKey:category.key);
  }catch(error){report(error);}
 }
 function reorder(owner:Owner,from:number,to:number){
  if(from===to||to<0||to>=owner.value.length)return;
  const next=[...owner.value];
  next.splice(to,0,...next.splice(from,1));
  void write(owner,next,path).catch(report);
 }
 const action=(icon:string,label:string,click:()=>void,withText=false)=><IconButton className={withText?'camera-empty-add':'camera-table-action'}
  icon={icon} label={t(label)} onClick={click}>{withText&&t(label)}</IconButton>;
 const add=category.canMount&&current&&(!category.single||empty)&&action('plus',empty?'添加资产':'添加',()=>setPicker({mode:'add',owner:current.asset.path}),empty);
 const replace=category.canMount&&current&&!empty&&action('replace','替换',()=>setPicker({mode:'replace',owner:current.asset.path}));
 const removable=!!currentOwners.length&&category.canRemove;
 const files=members.map(member=>member.asset);
 const memberActions=<>
  {currentOwners.length>1&&<select aria-label={t('挂载到用户输入')} value={current.asset.path} onChange={e=>{
   const owner=currentOwners.find(item=>item.asset.path===e.target.value)!;
   show(owner,files.find(asset=>asset.path===path)!);
  }}>{currentOwners.map(({asset})=><option key={asset.path} value={asset.path}>{fileLabel(asset,currentOwners.map(o=>o.asset))}</option>)}</select>}
  {members.length===1&&add}{replace}{removable&&action('trash','移除挂载',remove)}
 </>;
 return <div className="camera-table-area">
  {members.length>1&&<nav className="camera-table-navigation" aria-label={t('表格导航')}>
   <header className="detail-table-heading"><strong>{t('表格导航')}</strong>{add}</header>
   <div className="camera-table-list" ref={list}>{members.map(member=>{
    const {asset}=member,file=asset.path;
    const owner=current&&indexOf(current,file)>=0?current:owners.find(item=>indexOf(item,file)>=0)!;
    const index=indexOf(owner,file),sortable=category.canMount&&!category.single&&owner.value.length>1;
    return <div key={file} className="camera-table-row" onDragOver={e=>{
     if(sortable&&drag.current?.ownerPath===owner.asset.path&&e.dataTransfer.types.includes(orderType))e.preventDefault();
    }} onDrop={e=>{
     const source=drag.current;drag.current=null;
     if(sortable&&source?.ownerPath===owner.asset.path&&e.dataTransfer.types.includes(orderType)){
      e.preventDefault();
      if(source.value===JSON.stringify(owner.value))reorder(owner,source.index,index);
     }
    }}>
     {sortable&&<button type="button" draggable className="drag-handle" aria-label={tt`排序 ${filename(file)}`} title={t('拖动排序；也可用上下方向键调整')}
      onDragStart={e=>{drag.current={ownerPath:owner.asset.path,value:JSON.stringify(owner.value),index};e.dataTransfer.setData(orderType,file);e.dataTransfer.effectAllowed='move';}}
      onDragEnd={()=>{drag.current=null;}} onKeyDown={e=>{
       if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();reorder(owner,index,index+(e.key==='ArrowUp'?-1:1));}
      }}><Icon name="grip" size={14}/></button>}
     <button className="camera-table-file" title={file} aria-current={file===path?'page':undefined} onClick={()=>show(owner,asset)}>{fileLabel(asset,files)}</button>
    </div>;
   })}</div>
  </nav>}
  <DetailTables type={category.type} section={category.key} action={memberActions}>
   {empty?<DetailSection title={category.label}>{add||<p>{t(category.type==='Sensitivity'&&!owners.length?'请先挂载用户输入':'此装置未配置该类别')}</p>}</DetailSection>:children}
  </DetailTables>
  {picker&&pickingOwner&&category.canMount&&<AssetPicker mount={{ownerPath:pickingOwner.asset.path,space:space!=='Unassigned'&&['Pipeline','TransitionInput'].includes(category.type)?space:undefined}} type={category.type} choices={mountChoices(category,pickingOwner,space,assets)}
    value={picker.mode==='replace'?path:undefined} onChoose={choose} onClose={()=>setPicker(null)}>
   {picker.mode==='add'&&owners.length>1&&<label className="camera-mount-owner">{t('挂载到用户输入')}<select value={pickingOwner.asset.path} onChange={e=>setPicker({...picker,owner:e.target.value})}>
    {owners.map(({asset})=><option key={asset.path} value={asset.path}>{fileLabel(asset,owners.map(o=>o.asset))}</option>)}
   </select></label>}
  </AssetPicker>}
 </div>;
}
