import {useLayoutEffect,useRef,type ReactNode} from 'react';
import Icon from './Icon';
import {Lane,PrimaryColumn} from './OwnershipColumns';
import type {Asset} from './types';
import {distinguishingDirectory} from './assetPaths.mjs';
import {identity} from './assetHierarchy.mjs';
import type {SectionGroup} from './cameraCategories';
import {t} from './i18n';

const spaces:Record<string,string>={Action:'动作',Battle:'战斗',Idle:'空闲',Interactive:'交互',Preview:'预览',Roam:'漫游',Unassigned:'未识别空间'};
type Group={space:string;rigs:{name:string;path:string}[]};
type Props={
 camera:{root:Asset;groups:Group[]}; index:{byId:Map<string,Asset>;byPath:Map<string,Asset>};
 context:{rig?:Asset;space:string;rigTrail:string[];sections:SectionGroup[];selectedGroup?:SectionGroup;navigationOnly:boolean};
 trail:string[];active:boolean;mountManager?:ReactNode;toggle:ReactNode;open:(path:string,trail:string[],section:string)=>void;
};


export default function CameraHierarchy({camera,index,context,trail,active,mountManager,open,toggle}:Props){
 const {root,groups}=camera,rootId=identity(root),{rig,rigTrail,space,sections,selectedGroup}=context;
 const browsing=!!rig||context.navigationOnly;
 const global=trail.at(-1)===rootId&&!browsing;
 const rigs=groups.find(group=>group.space===space)?.rigs||[];
 const lanes=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{
  if(!active)return;
  for(const list of lanes.current?.querySelectorAll<HTMLElement>('.detail-lane-list')||[]){
   const row=list.querySelector<HTMLElement>('[data-selected=true]');
   if(row)list.scrollTop+=Math.min(0,row.offsetTop-list.scrollTop)+Math.max(0,row.offsetTop+row.offsetHeight-list.scrollTop-list.clientHeight);
  }
 },[active,rig?.path,selectedGroup?.key,space]);
 return <div className="detail-drawers camera-drawers ownership-drawers">
  <PrimaryColumn toggle={toggle}>
   <button aria-pressed={global} onClick={()=>open(root.path,[rootId],'')}><Icon name="sliders"/><span>{t('全局配置')}</span></button>
   <button aria-pressed={!!browsing} onClick={()=>open(root.path,[rootId],'Rigs')}><Icon name="camera"/><span>{t('相机装置')}</span></button>
  </PrimaryColumn>
  {browsing&&<div className="detail-lanes" ref={lanes}>
   <Lane label="二级归属" meaning="相机空间">{groups.map(group=><div key={group.space} className="detail-hierarchy-item" data-selected={group.space===space}>
    <button className="camera-space-row" aria-pressed={group.space===space} onClick={()=>open(root.path,[rootId],'Space:'+group.space)}>
     {t(spaces[group.space]||group.space)}</button></div>)}</Lane>
   <Lane label="三级归属" meaning="相机装置" action={mountManager}>{rigs.map(item=>{
    const target=index.byPath.get(item.path);
    if(!target)return null;
    const directory=distinguishingDirectory(item.path,rigs);
    return <div key={item.path} className="detail-hierarchy-item camera-rig-row" data-selected={item.path===rig?.path}>
     <button title={item.path} aria-current={item.path===rig?.path?'true':undefined} aria-pressed={item.path===rig?.path} onClick={()=>open(root.path,[rootId],'Rig:'+identity(target))}>
      <Icon name="camera"/><span><b>{item.name}</b>{directory&&' · '+directory}</span>
     </button></div>;
   })}</Lane>
   <Lane label="四级归属" meaning="装置配置项">{sections.map(item=>{
    const selected=item===selectedGroup;
    return <div className="detail-hierarchy-item" key={item.key} data-selected={selected}>
     <button aria-pressed={selected} onClick={()=>{
      const first=item.fields.length===1?item.fields[0].mount?.members[0]:undefined;
      if(rig)open(first?.asset.path||rig.path,first?.trail||rigTrail,first||!item.basic?item.key:'');
     }}>{item.localize?t(item.label):item.label}</button></div>;
   })}</Lane>
  </div>}
 </div>;
}
