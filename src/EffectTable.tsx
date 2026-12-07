import NumericInput from './NumericInput';
import FixedTable,{tableColumns} from './FixedTable';
import SelectInput from './SelectInput';
import {useEffect,useId,useRef,useState} from 'react';
import {t} from './i18n';
import Icon,{IconButton} from './Icon';
import CallParams from './CallParams';
import MetadataInput from './MetadataInput';
import HelpTip from './HelpTip';
import EffectChannelTable from './EffectChannelTable';
import {EffectSetField} from './EffectFields';
import {effectOutputTemplate} from './effectSets.mjs';
import {rangeChannels} from './rangeChannels.mjs';
function ParamsDialog({source,onChange,onClose}:any){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{ref.current?.showModal();return()=>ref.current?.close();},[]);
 return <dialog className="effect-params-dialog" ref={ref} aria-label={t('调用参数')} onCancel={e=>{e.preventDefault();onClose();}} onKeyDown={e=>{if(e.key==='Escape')e.stopPropagation();}}>
  <header><b>{source.Branch}.{source.Interface}</b><IconButton icon="close" label={t('关闭参数')} onClick={onClose}/></header>
  <CallParams value={source.Params??[]} onChange={onChange}/>
 </dialog>;
}
export default function EffectTable({value,catalog,onField,onTransform,assets,onNavigate,presets,setPresets,path,propertiesOnly=false,post=false,numericPost=false}:any){
 const [paramsOpen,setParamsOpen]=useState(false),[refreshError,setRefreshError]=useState('');
 const filterList=useId();
 const branches=catalog?.branches||[],filters=catalog?.filters||[],source=value.Source||{};
 const branch=branches.find((item:any)=>item.name===source.Branch);
 const interfaces:string[]=branch?.interfaces||[];
 const outputs=value.Outputs&&typeof value.Outputs==='object'&&!Array.isArray(value.Outputs)?value.Outputs:null;
 const unknown=Object.keys(value).filter(k=>!['SchemaVersion','Name','Description','Source','Domain','Outputs',...(post?['Reachability','SmoothTime']:[])].includes(k));
 const sourceUnknown=Object.keys(source).filter(k=>!['Branch','Filter','Interface','Params'].includes(k));
 const field=(key:string,next:any)=>onField([key],next,value[key]);
 const selectBranch=(name:string)=>{
  const methods:string[]=branches.find((item:any)=>item.name===name).interfaces;
  return onTransform((current:any)=>({...current,Source:{
   Branch:name, Filter:current.Source?.Filter||filters[0], Interface:methods.includes(current.Source?.Interface)?current.Source.Interface:methods[0]||'', Params:[]
  }}));
 };
 const descriptors=catalog?.outputs||[],basicNames=descriptors.map((output:any)=>output.name);
 const template=(name:string)=>({...effectOutputTemplate(value.Domain,assets,name),Type:descriptors.find((output:any)=>output.name===name)?.type||'Scalar'});
 const preset=(name:string)=>Object.hasOwn(presets,name)?presets[name]:template(name);
 const outputRange=(name:string,range:string)=>onField(['Outputs',name,'Range'],range,outputs[name].Range);
 const output=(name:string,update:any)=>onTransform((current:any)=>{
  if(!Object.hasOwn(current.Outputs,name))return current;
  return {...current,Outputs:{...current.Outputs,[name]:update(current.Outputs[name])}};
 });
 const writeOutput=(name:string,enabled:boolean)=>{
  const next=structuredClone(preset(name));
  if(enabled&&descriptors.some((item:any)=>item.name===name&&item.component))next.Reference??='World';
  onTransform((current:any)=>{const result={...current.Outputs};if(enabled){if(!Object.hasOwn(result,name))result[name]=next;}else{if(Object.hasOwn(result,name)){const previousValue=structuredClone(result[name]);setPresets((previous:any)=>({...previous,[name]:previousValue}));}delete result[name];}return {...current,Outputs:result};});
 };
 const heading=(label:string,hint?:string)=><span className="field-label">{t(label)}{hint&&<HelpTip label={t(label)+' '+t('说明')}>{t(hint)}</HelpTip>}</span>;
 const outputReference=(name:string,reference:string)=>onField(['Outputs',name],{...outputs[name],Reference:reference},outputs[name]);
 const row=(name:string)=>{
  const descriptor=descriptors.find((item:any)=>item.name===name),component=descriptor?.component;
  const channel=rangeChannels.find(([key])=>key===descriptor?.channel);
  const written=!!outputs&&Object.hasOwn(outputs,name);
  let label=name;
  if(channel){
   const [key,title]=channel;
   label=t(key==='FOV'?'FOV':key==='RotationYaw'?'偏航角':title)+t('增量')+(component?' '+component:'');
  }
  return {name,component,label,icon:component?'channel-axis'+component:channel?'channel-'+channel[2]:'effect',
   written,value:written?outputs[name]:preset(name),unknown:!descriptor};
 };
 const table=(names:string[],title:string)=><EffectChannelTable title={t(title)} domain={value.Domain} assets={assets}
  onNavigate={onNavigate} onOutput={output} onRange={outputRange} onReference={outputReference} onWrite={writeOutput} rows={names.map(row)}/>;
 return <div className="effect-editor">
  <section className="effect-card" aria-label={t(post?'后处理属性':'效果属性')}>
  <header className="effect-table-heading"><h3><Icon name="sliders" size={18}/>{t(post?'后处理属性':'效果属性')}</h3><IconButton icon="reset" label={t('刷新效果接口')} onClick={()=>{setRefreshError('');window.cameraEditor.snapshot().catch(e=>setRefreshError(String(e)));}}/></header>
  {(catalog?.issues||[]).map((i:any,n:number)=><p key={n} className="range-error" role="alert">{i.message}</p>)}{refreshError&&<p role="alert">{refreshError}</p>}
  {value.SchemaVersion!==1&&<p className="range-error" role="alert">{t('效果资产版本必须为 1')}</p>}
  {(unknown.length>0||sourceUnknown.length>0)&&<p className="range-error" role="alert">{t('存在旧版或未知字段：')}{[...unknown,...sourceUnknown.map(k=>'Source.'+k)].join(', ')}</p>}
  {post&&!numericPost&&<div className="post-mode-fields"><label>{t('混合模式')}<SelectInput aria-label="Mode" value={value.Mode} onValueChange={(next:string)=>field('Mode',next)}><option>Target</option><option>Add</option></SelectInput></label><label>{t('优先级')}<NumericInput single name="Priority" previewParts={['Priority']} disabled={value.Mode==='Add'} value={{Value:value.Priority??0}} validate={(_:string,n:number)=>Number.isFinite(n)?'':'请输入完整的有限数值'} onChange={(next:any)=>field('Priority',next.Value)}/></label></div>}
  <div className="range-table-scroll"><FixedTable columns={tableColumns.properties} className="range-table effect-properties" aria-label={t(post?'后处理属性':'效果属性')}><thead><tr><th>{t('托管分支')}</th><th>{t('实例筛选')}</th><th>{t('接口名称')}</th><th>{t('调用参数')}</th><th>{heading('定义域','支持区间、单点和并集，例如 [0,300] or [600,999) or {500}。域外当帧不贡献，所有片段共享上下界归一化；false / true 按 0 / 1 处理。')}</th></tr></thead><tbody><tr>
   <td><SelectInput aria-label="Source.Branch" aria-invalid={!branch} value={source.Branch??''} onValueChange={selectBranch}>
    {!branch&&<option value={source.Branch??''}>{source.Branch||'—'}</option>}
    {branches.map((item:any)=><option key={item.name}>{item.name}</option>)}
   </SelectInput></td>
   <td><MetadataInput name="Source.Filter" list={filterList} value={source.Filter} onChange={(filter:string)=>onField(['Source','Filter'],filter,source.Filter)}/>
    <datalist id={filterList}>{filters.map((filter:string)=><option key={filter} value={filter}/>)}</datalist></td>
   <td><SelectInput aria-label="Source.Interface" value={source.Interface??''} aria-invalid={!interfaces.includes(source.Interface)}
    onValueChange={(name:string)=>onTransform((current:any)=>({...current,Source:{...current.Source,Interface:name,Params:[]}}))}>
    {!interfaces.includes(source.Interface)&&<option value={source.Interface??''}>{source.Interface||'—'}</option>}
    {interfaces.map(name=><option key={name}>{name}</option>)}
   </SelectInput></td>
   <td><button disabled={!interfaces.includes(source.Interface)} onClick={()=>setParamsOpen(true)}>{t('参数')} ({source.Params?.length??0})</button></td>
   <td><EffectSetField path="Domain" value={value.Domain} onChange={(next:any)=>field('Domain',next)}/></td>
  </tr></tbody></FixedTable></div>
  </section>
  {!propertiesOnly&&<section className="effect-card" aria-label={t('基本通道')}>
  <header className="effect-table-heading"><h3><Icon name="outputs" size={18}/>{t('基本通道')}</h3></header>
  {outputs?<>{Object.keys(outputs).length===0&&<p className="range-error" role="alert">{t('至少勾选一个写入通道')}</p>}{table([...basicNames,...Object.keys(outputs).filter(name=>!basicNames.includes(name))],'基本通道')}
   </>:<p role="alert">{t('通道配置无效，请修复资产后重新载入')}</p>}
  </section>}
  {paramsOpen&&<ParamsDialog source={source} onClose={()=>setParamsOpen(false)} onChange={(params:any)=>onField(['Source','Params'],params,source.Params)}/>}
 </div>;
}
