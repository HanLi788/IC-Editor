import {useState,type ReactNode} from 'react';
import NumericInput from './NumericInput';
import MetadataInput from './MetadataInput';
import SelectInput from './SelectInput';
import CheckboxInput from './CheckboxInput';
import {DoubleClickAssetNavigation} from './AssetSlot';
import {IconButton} from './Icon';
import KeySequencePicker,{bindingUnits,formatKeySequence,splitBinding,type SequenceSide} from './KeySequencePicker';
import InputMountTable from './InputMountTable';
import {useShelfLaunch} from './DialogShelf';
import {t} from './i18n';

function FormCard({title,children}:{title:string;children:ReactNode}){
 return <section className="mapping-card" data-detail-section={t(title)}><h3>{t(title)}</h3><div className="mapping-card-body">{children}</div></section>;
}

function FormField({label,children}:{label:string;children:ReactNode}){
 return <div className="mapping-field"><span>{t(label)}</span><div className="mapping-field-control">{children}</div></div>;
}

function choice(label:string,current:string,options:string[],change:(v:string)=>unknown){
 return <SelectInput aria-label={label} value={current} onValueChange={change}>
  {[...new Set([current,...options])].map(v=><option key={v} value={v}>{v||t('无')}</option>)}</SelectInput>;
}

function KeyBinding({value,catalog,onChange}:any){
 const launch=useShelfLaunch();
 const [editing,setEditing]=useState<{side:SequenceSide;value:string}|null>(null);
 const parsed=splitBinding(value);
 const field=(side:SequenceSide,label:string,action:string)=>{
  const sequence=parsed?formatKeySequence(parsed[side],side==='primary'&&parsed.axes):'—';
  return <FormField label={label}>
   <div className="mapping-sequence">
    <output aria-label={t(label)}>{sequence}</output>
    <IconButton label={t(action)} icon="edit" disabled={!parsed} onClick={()=>{
     if(launch)launch({id:side,kind:'sequence',title:t(action),render:close=><KeySequencePicker side={side} value={value} catalog={catalog}
      onChange={next=>onChange(next,value)} onClose={close}/>});
     else setEditing({side,value});
    }}/>
   </div>
  </FormField>;
 };
 return <FormCard title="按键绑定">
  {field('secondary','副序列','编辑副序列')}
  {field('primary','主序列','编辑主序列')}
  <FormField label="单位"><output aria-label={t('单位')}>{bindingUnits(value,catalog.signalInfo)}</output></FormField>
  <FormField label="键位表达式"><MetadataInput name="KeyName" value={value} onChange={(v:string)=>onChange(v,value)}/></FormField>
  {editing&&<KeySequencePicker side={editing.side} value={editing.value} catalog={catalog}
   onChange={v=>onChange(v,editing.value)} onClose={()=>setEditing(null)}/>}
 </FormCard>;
}
export default function InputSystemDocument({path,assetType,value,assets,onField,onLinkedField,onDuplicateMapping,onLocate,onNavigate,inputCatalog,inputLive}:any){
 const get=(key:string)=>key.split('.').reduce((v,k)=>v?.[k],value);
 const write=(key:string,v:any)=>onField(key.split('.'),v,get(key));
 const num=(key:string,integer=false)=><NumericInput integer={integer} single name={key} value={{Value:get(key)}} validate={(_:string,v:number)=>!Number.isFinite(v)?'请输入有限数值':integer&&!Number.isSafeInteger(v)?'请输入整数':''} onChange={(v:any)=>write(key,v.Value)}/>;
 const check=(key:string)=><CheckboxInput aria-label={key} value={get(key)} onValueChange={(v:boolean)=>write(key,v)}/>;
 const select=(key:string,options:string[])=>choice(key,get(key),options,v=>write(key,v));
 let content;
 if(assetType==='IMC'||assetType==='InputSystem'){
  content=<>{assetType==='IMC'&&<div className="input-system-settings" data-detail-section={t('上下文设置')}><label>IMC {t('优先级')}{inputLive?value.IMCPriority:num('IMCPriority',true)}</label><label>{inputLive?<input type="checkbox" checked={value.bKeepActiveOnClear} disabled/>:check('bKeepActiveOnClear')}{t('清除时保持激活')}</label></div>}
   <InputMountTable {...{path,assetType,value,assets,onNavigate,onField,onLinkedField,onDuplicateMapping,onLocate,inputCatalog,inputLive}}/>
  </>;
 }else{
  content=<div className="mapping-form">
   <KeyBinding value={value.KeyName} catalog={inputCatalog} onChange={(next:string,base:string)=>onField(['KeyName'],next,base)}/>
   <FormCard title="映射参数">
    <FormField label="映射优先级">{num('MappingPriority',true)}</FormField>
    <FormField label="激活键策略">{select('ActiveKeyPolicy',['InheritActiveState','RequireNewLifecycle'])}</FormField>
   </FormCard>
   <FormCard title="手势">
    {['Tap','Hold'].map(name=>{
     const key='GestureMeta.'+name,gesture=value.GestureMeta?.[name]||{};
     return <section className="mapping-gesture" key={name}>
      <h4>{name}</h4>
      <FormField label="启用">{check(key+'.bEnabled')}</FormField>
      {Object.hasOwn(gesture,'MaxPressDuration')&&<FormField label="最长按压时间（秒）">{num(key+'.MaxPressDuration')}</FormField>}
      {Object.hasOwn(gesture,'MaxInterval')&&<FormField label="最大间隔（秒）">{num(key+'.MaxInterval')}</FormField>}
     </section>;
    })}
   </FormCard>
  </div>;
 }
 return <DoubleClickAssetNavigation.Provider value={true}><div className="input-system-document">{content}</div></DoubleClickAssetNavigation.Provider>;
}

