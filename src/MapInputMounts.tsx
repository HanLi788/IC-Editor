import {useState} from 'react';
import {assetFile,assetReference} from './assetPaths.mjs';
import AssetPicker from './AssetPicker';
import AssetSlot from './AssetSlot';
import MountTable from './MountTable';
import MetadataInput from './MetadataInput';
import Icon from './Icon';
import {t} from './i18n';

export default function MapInputMounts({value,assets,onChange,onNavigate}:any){
 const [adding,setAdding]=useState(false);
 const maps=assets.filter((asset:any)=>asset.type==='MapInput');
 const available=(index:number)=>maps.filter((map:any)=>!value.some((mount:any,i:number)=>{
  if(i===index)return false;
  const mounted=maps.find((asset:any)=>asset.path===assetFile(mount.Asset,assets));
  return mounted?.data?.MapId===map.data?.MapId;
 }));
 const replace=(index:number,fields:any)=>onChange(value.map((mount:any,i:number)=>i===index?{...mount,...fields}:mount));
 return <div data-mount="Processors.VirtualInput.Assets">
  <MountTable title="地图挂载" columns={['资产','上下文']} actions={<button aria-label={t('添加地图挂载')} disabled={!available(-1).length} onClick={()=>setAdding(true)}><Icon name="plus"/></button>}>
   {value.map((mount:any,i:number)=><tr key={assetFile(mount.Asset,assets)}>
    <td><AssetSlot compact type="MapInput" label={'Processors.VirtualInput.Assets.'+i+'.Asset'} value={mount.Asset} assets={assets} choices={available(i)}
     onNavigate={onNavigate} onChange={(ref:any)=>replace(i,{Asset:ref})} onRemove={()=>onChange(value.filter((_:any,j:number)=>j!==i))}/></td>
    <td><MetadataInput inline name={'Processors.VirtualInput.Assets.'+i+'.Context'} value={mount.Context} onChange={(Context:string)=>replace(i,{Context})}/></td>
   </tr>)}
  </MountTable>
  {adding&&<AssetPicker type="MapInput" choices={available(-1)} onClose={()=>setAdding(false)} onChoose={(file:string)=>{
   onChange([...value,{Asset:assetReference(file,assets),Context:'World'}]);setAdding(false);
  }}/>}
 </div>;
}
