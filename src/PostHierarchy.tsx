import type {ReactNode} from 'react';
import Icon from './Icon';
import {Lane,PrimaryColumn} from './OwnershipColumns';
import {identity} from './assetHierarchy.mjs';
import {documentId,distinguishingDirectory} from './assetPaths.mjs';
import {postGroupLabel} from './postProcessingLabels.mjs';
import {filename,type Asset} from './types';
import {t,useLanguage} from './i18n';

const categories={Filter:'滤镜',PostEffect:'效果'};
type Category=keyof typeof categories;
type Index={byId:Map<string,Asset>;byPath:Map<string,Asset>};

export function postSelection(asset:Asset,root:Asset,index:Index,section:string,catalog:any){
 const entry=asset.path===root.path;
 const [categoryKey,...idParts]=(section||'').split(':');
 const kind=entry?categoryKey:asset.type;
 const category:Category|undefined=kind==='Filter'||kind==='PostEffect'?kind:undefined;
 const mounts=root.data.Processors?.[category==='Filter'?'Filter':'Effects']?.Assets;
 const members:Asset[]=[];
 for(const mount of Array.isArray(mounts)?mounts:[]){
  const member=index.byId.get(documentId(mount?.Asset));
  if(member&&member.type===category&&!members.includes(member))members.push(member);
 }
 const selected=entry?members.find(member=>identity(member)===idParts.join(':')):asset;
 if(!entry&&!members.includes(asset))return undefined;
 const groups=selected&&selected.documentId!==catalog?.noneFilterId?
  [...new Set<string>((catalog?.postProcessing||[]).map((channel:{group:string})=>channel.group).filter(Boolean))]:[];
 const group=!entry&&groups.includes(section)?section:undefined;
 return {root,category,members,selected,groups,group,navigationOnly:entry&&!!category};
}
export type PostSelection=NonNullable<ReturnType<typeof postSelection>>;

export default function PostHierarchy({context,toggle,open}:{context:PostSelection;toggle:ReactNode;open:(path:string,trail:string[],section:string)=>void}){
 const {root,category,members,selected,groups,group,navigationOnly}=context;
 const rootTrail=[identity(root)],language=useLanguage();
 const browse=(section:string)=>open(root.path,rootTrail,section);
 const view=(section:string)=>selected&&open(selected.path,[...rootTrail,identity(selected)],section);
 return <div className="detail-drawers ownership-drawers">
  <PrimaryColumn toggle={toggle}>
   <button aria-pressed={!category} onClick={()=>browse('')}><Icon name="sliders"/>{t('全局配置')}</button>
   {(['Filter','PostEffect'] as const).map(key=><button key={key} aria-pressed={category===key} onClick={()=>browse(key)}>
    <Icon name={key==='Filter'?'filter':'effect'}/>{t(categories[key])}</button>)}
  </PrimaryColumn>
  {category&&<div className="detail-lanes">
   <Lane label="二级归属" meaning={categories[category]}>{members.map(member=>{
    const name=member.data.Name?.trim()||filename(member.path).replace(/\.[^.]+$/,'');
    const directory=distinguishingDirectory(member.path,members),current=selected===member;
    return <div className="detail-hierarchy-item" key={member.path} data-selected={current}>
     <button aria-pressed={current} title={member.path} onClick={()=>browse(category+':'+identity(member))}>
      {name}{directory&&' · '+directory}</button></div>;
   })}</Lane>
   {selected&&<Lane label="三级归属" meaning="后处理分组">
    <div className="detail-hierarchy-item" data-selected={!navigationOnly&&!group}>
     <button aria-pressed={!navigationOnly&&!group} onClick={()=>view('')}>{t('基础配置')}</button></div>
    {groups.map(key=><div className="detail-hierarchy-item" key={key} data-selected={group===key}>
     <button aria-pressed={group===key} onClick={()=>view(key)}>{postGroupLabel(key,language)}</button></div>)}
   </Lane>}
  </div>}
 </div>;
}
