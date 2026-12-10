import type {ReactNode} from 'react';
import Icon from './Icon';
import {Lane,PrimaryColumn} from './OwnershipColumns';
import {identity} from './assetHierarchy.mjs';
import {documentId} from './assetPaths.mjs';
import {t} from './i18n';
import type {Asset} from './types';

function mountedAssets(entries:unknown,type:string,byId:Map<string,Asset>){
 return Object.entries(entries||{}).flatMap(([name,ref])=>{
  const asset=byId.get(documentId(ref));
  return asset?.type===type?[{name,asset}]:[];
 });
}

export function inputSelection(asset:Asset,root:Asset,byId:Map<string,Asset>,trail:string[],section?:string){
 const contexts=mountedAssets(root.data?.IMCs,'IMC',byId);
 const entry=asset.path===root.path;
 const browsing=!entry||section==='Contexts';
 const context=asset.type==='IMC'?asset:byId.get(trail.at(-2)??'');
 const imc=context?.type==='IMC'?context:undefined;
 const mappings=mountedAssets(imc?.data?.Mappings,'Mapping',byId);
 return {root,asset,contexts,imc,mappings,browsing,navigationOnly:entry&&browsing};
}

type Props={
 context:ReturnType<typeof inputSelection>;toggle:ReactNode;
 open:(path:string,trail:string[],section?:string)=>void;
};

export default function InputHierarchy({context,toggle,open}:Props){
 const {root,asset,contexts,imc,mappings,browsing}=context;
 const rootTrail=[identity(root)];
 const imcTrail=imc&&contexts.some(row=>row.asset===imc)?[...rootTrail,identity(imc)]:imc?[identity(imc)]:[];
 return <div className="detail-drawers ownership-drawers">
  <PrimaryColumn toggle={toggle}>
   <button aria-pressed={!browsing} onClick={()=>open(root.path,rootTrail,'')}><Icon name="sliders"/>{t('全局配置')}</button>
   <button aria-pressed={browsing} onClick={()=>open(root.path,rootTrail,'Contexts')}><Icon name="imc"/>{t('输入上下文')}</button>
  </PrimaryColumn>
  {browsing&&<div className="detail-lanes">
   <Lane label="二级归属" meaning="输入上下文">{contexts.map(row=>
    <div className="detail-hierarchy-item" key={row.name} data-selected={row.asset===imc}>
     <button title={row.asset.path} aria-pressed={row.asset===imc} onClick={()=>open(row.asset.path,[...rootTrail,identity(row.asset)])}>{row.name}</button>
    </div>)}</Lane>
   {imc&&<Lane label="三级归属" meaning="输入映射">
    <div className="detail-hierarchy-item" data-selected={asset===imc}>
     <button aria-pressed={asset===imc} onClick={()=>open(imc.path,imcTrail)}>{t('基础配置')}</button>
    </div>
    {mappings.map(row=><div className="detail-hierarchy-item" key={row.name} data-selected={row.asset===asset}>
     <button title={row.asset.path} aria-pressed={row.asset===asset} onClick={()=>open(row.asset.path,[...imcTrail,identity(row.asset)])}>{row.name}</button>
    </div>)}
   </Lane>}
  </div>}
 </div>;
}
