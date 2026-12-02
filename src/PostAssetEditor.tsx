import {useState} from 'react';
import Fields from './Fields';
import NumericInput from './NumericInput';
import MountSlots from './MountSlots';
import {assetFile} from './assetPaths.mjs';
import EffectTable from './EffectTable';
import {EffectSetField,EffectOutput} from './EffectFields';
import {t,useLanguage} from './i18n';
import {postChannelLabel,postGroupLabel} from './postProcessingLabels.mjs';
import FixedTable,{tableColumns} from './FixedTable';
import PostValueRow from './PostValueRow';
import AssetEvents from './AssetEvents';
export default function PostAssetEditor({value,path,assetType,catalog,assets,onNavigate,onTransform,onField}:any){
 const language=useLanguage();
 const [group,setGroup]=useState(''),[query,setQuery]=useState(''),[presets,setPresets]=useState<any>({});
 const numeric=assetType==='NumEffect',channels=catalog?.postProcessing||[];
 const groups=[...new Set(channels.map((c:any)=>c.group))] as string[];
 const selected=groups.includes(group)?group:groups[0];
 const metadata={...value};delete metadata.Outputs;if(numeric){delete metadata.Source;delete metadata.Domain;}
 const map=assetType==='MapInput',idField=map?'MapId':assetType==='AreaInput'?'AreaId':undefined;
 if(idField)delete metadata[idField];
 if(map)delete metadata.AreaInputs;
 const eventPaths=(idField||assetType==='Filter')&&catalog?.eventPaths;
 if(eventPaths)delete metadata.Events;
 const areas=value.AreaInputs||[];
 const ownedElsewhere=new Set(map?assets.filter((a:any)=>a.type==='MapInput'&&a.path!==path)
  .flatMap((a:any)=>(a.data?.AreaInputs||[]).map((ref:any)=>assetFile(ref,assets))):[]);
 const availableArea=(area:any,index:number)=>!ownedElsewhere.has(area.path)&&!areas.some((ref:any,i:number)=>
  i!==index&&assets.find((a:any)=>a.path===assetFile(ref,assets))?.data?.AreaId===area.data?.AreaId);
 const change=(name:string,fn:any)=>onTransform((current:any)=>({...current,Outputs:{...current.Outputs,[name]:fn(current.Outputs[name])}}));
 const write=(name:string,enabled:boolean)=>onTransform((current:any)=>{const outputs={...current.Outputs};if(enabled)outputs[name]=numeric?{Range:'{0}'}:channels.find((c:any)=>c.name===name)?.default??0;else delete outputs[name];return {...current,Outputs:outputs};});
 const numericCatalog={...catalog,objects:(catalog?.postObjects||[]).map((o:any)=>({...o,interfaces:o.interfaces.filter((i:any)=>i.definition.ReturnType==='number')}))};
 return <div className={'post-asset-editor'+(numeric?' numeric-post-editor':'')}>
  {idField&&<div className="field"><label>{t(map?'地图编号':'区域编号')}</label><div className="field-control"><NumericInput single name={idField} value={{Value:value[idField]}}
   validate={(_:string,n:number)=>Number.isSafeInteger(n)&&n>0?'':'请输入正整数'}
   onChange={(next:any)=>onField([idField],next.Value,value[idField])}/></div></div>}
  {map&&<MountSlots path="AreaInputs" title="区域挂载" type="AreaInput" value={areas} assets={assets} onNavigate={onNavigate}
   choiceFilter={availableArea} onChange={(next:any)=>onField(['AreaInputs'],next,areas)}/>}
  <Fields value={metadata} assetType={assetType} assets={assets} onNavigate={onNavigate} onField={onField}/>
  {eventPaths&&<AssetEvents paths={eventPaths} events={value.Events} onTransform={onTransform}/>}
  {numeric&&<EffectTable value={value} path="" catalog={numericCatalog} onField={onField} onTransform={onTransform} assets={assets} onNavigate={onNavigate} presets={presets} setPresets={setPresets} post numericPost propertiesOnly/>}
  <div className="post-asset-filter"><label>{t('后处理分组')}<select aria-label={t('后处理分组')} value={selected||''} onChange={e=>setGroup(e.target.value)}>{groups.map(g=><option key={g} value={g}>{postGroupLabel(g,language)}</option>)}</select></label><input aria-label={t('搜索通道')} placeholder={t('搜索通道')} value={query} onChange={e=>setQuery(e.target.value)}/></div>
  <FixedTable className={'range-table '+(numeric?'post-numeric-table':'post-value-table')} columns={numeric?tableColumns.numericPost:tableColumns.post}><thead><tr><th>{t('通道')}</th>{!numeric&&<th>{t('调节')}</th>}<th>{t(numeric?'增量值域':'值')}</th>{numeric&&<th>{t('映射曲线')}</th>}<th>{t('是否写入')}</th></tr></thead><tbody>
  {channels.filter((c:any)=>c.group===selected&&(`${c.name} ${postChannelLabel(c,language)}`).toLowerCase().includes(query.toLowerCase())).map((channel:any)=>{const name=channel.name,written=Object.hasOwn(value.Outputs||{},name),output=value.Outputs?.[name];if(!numeric)return <PostValueRow key={name} channel={channel} label={postChannelLabel(channel,language)} value={output} written={written} onValue={(next:number,base:any)=>onField(['Outputs',name],next,base)} onWrite={(enabled:boolean)=>write(name,enabled)}/>;return <tr key={name} data-post-channel={name}><th title={name}>{postChannelLabel(channel,language)}</th>
   <td>{written&&<EffectSetField path={'Outputs.'+name+'.Range'} domain={value.Domain} value={output?.Range} onChange={(range:string)=>onField(['Outputs',name,'Range'],range,output.Range)}/>}</td><td>{written&&output&&<EffectOutput hideRange path={'Outputs.'+name} domain={value.Domain} value={output} assets={assets} onNavigate={onNavigate} onChange={(next:any)=>change(name,()=>next)}/>}</td>
   <td><input type="checkbox" aria-label={'Outputs.'+name+'.Write'} checked={written} onChange={e=>write(name,e.target.checked)}/></td></tr>;})}
  </tbody></FixedTable>
 </div>;
}
