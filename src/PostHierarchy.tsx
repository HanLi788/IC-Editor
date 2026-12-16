import type {ReactNode} from 'react';
import Icon from './Icon';
import {Lane,PrimaryColumn} from './OwnershipColumns';
import {identity} from './assetHierarchy.mjs';
import {documentId,distinguishingDirectory} from './assetPaths.mjs';
import {postGroupLabel} from './postProcessingLabels.mjs';
import {postCatalogAsset,postSections,postText} from './postChannelCatalog.mjs';
import {filename,type Asset} from './types';
import {t,useLanguage} from './i18n';

const categories={PostChannel:'分组通道',Filter:'滤镜',PostEffect:'效果'};
type Category=keyof typeof categories;
type Index={byId:Map<string,Asset>;byPath:Map<string,Asset>};

export function postSelection(asset:Asset,root:Asset,index:Index,section:string,catalog:any,value:any){
 const entry=asset.path===root.path;
 const [categoryKey,...idParts]=(section||'').split(':');
 const kind=entry?categoryKey:asset.type;
 const channelAsset=asset.type==='PostChannel'?asset:index.byPath.get('Assets/PostProcessingSystem/Framework.channel');
 const category:Category|undefined=kind==='PostChannel'||kind==='Filter'||kind==='PostEffect'?kind:undefined;
 if(category==='PostChannel'){
  const sections=postSections(value);
  const currentSection=sections.find(item=>item.Group===(section||'Basic'))??sections.find(item=>item.Group==='Basic');
  return {root,category,channelAsset,members:[],selected:channelAsset,sections,currentSection,
   group:currentSection?.Group==='Basic'?undefined:currentSection?.Group,navigationOnly:false};
 }
 const mounts=root.data.Processors?.[category==='Filter'?'Filter':'Effects']?.Assets;
 const members:Asset[]=[];
 for(const mount of Array.isArray(mounts)?mounts:[]){
  const member=index.byId.get(documentId(mount?.Asset));
  if(member&&member.type===category&&!members.includes(member))members.push(member);
 }
 const selected=entry?members.find(member=>identity(member)===idParts.join(':')):asset;
 if(!entry&&!members.includes(asset))return undefined;
 const declaration=postCatalogAsset(entry?selected?.data:value,index.byId);
 const sections=postSections(declaration?.data).filter((section:any)=>
  selected?.documentId!==catalog?.noneFilterId||section.Group==='Basic');
 const currentSection=!entry?sections.find(({Group})=>Group===(section||'Basic')):undefined;
 const group=currentSection?.Group==='Basic'?undefined:currentSection?.Group;
 return {root,category,channelAsset,members,selected,sections,currentSection,group,navigationOnly:entry&&!!category};
}
export type PostSelection=NonNullable<ReturnType<typeof postSelection>>;

export default function PostHierarchy({context,toggle,open}:{context:PostSelection;toggle:ReactNode;open:(path:string,trail:string[],section:string)=>void}){
 const {root,category,channelAsset,members,selected,sections,currentSection}=context;
 const rootTrail=[identity(root)],language=useLanguage();
 const browse=(section:string)=>open(root.path,rootTrail,section);
 const view=(section:string)=>selected&&open(selected.path,[...rootTrail,identity(selected)],section);
 return <div className="detail-drawers ownership-drawers">
  <PrimaryColumn toggle={toggle}>
   <button aria-pressed={!category} onClick={()=>browse('')}><Icon name="sliders"/>{t('全局配置')}</button>
   {channelAsset&&<button aria-pressed={category==='PostChannel'} onClick={()=>open(channelAsset.path,[identity(channelAsset)],'')}>
    <Icon name="post-layers"/>{t(categories.PostChannel)}</button>}
   {(['Filter','PostEffect'] as const).map(key=><button key={key} aria-pressed={category===key} onClick={()=>browse(key)}>
    <Icon name={key==='Filter'?'filter':'effect'}/>{t(categories[key])}</button>)}
  </PrimaryColumn>
  {category&&<div className="detail-lanes">
   {category!=='PostChannel'&&<Lane label="二级归属" meaning={categories[category]}>{members.map(member=>{
    const name=member.data.Name?.trim()||filename(member.path).replace(/\.[^.]+$/,'');
    const directory=distinguishingDirectory(member.path,members),current=selected===member;
    return <div className="detail-hierarchy-item" key={member.path} data-selected={current}>
     <button aria-pressed={current} title={member.path} onClick={()=>browse(category+':'+identity(member))}>
      {name}{directory&&' · '+directory}</button></div>;
   })}</Lane>}
   {selected&&<Lane label={category==='PostChannel'?'二级归属':'三级归属'} meaning="后处理分组">
    {sections.map((section:any)=><div className="detail-hierarchy-item" key={section.Group} data-selected={currentSection?.Group===section.Group}>
     <button aria-pressed={currentSection?.Group===section.Group} title={postText(section.Description,language)||undefined}
      onClick={()=>view(section.Group==='Basic'?'':section.Group)}>{postGroupLabel(section.Group,language,section.DisName??section.Label)}
      {section.Type==='MPC'&&<small className="post-expand" aria-hidden="true">expand</small>}</button></div>)}
   </Lane>}
  </div>}
 </div>;
}
