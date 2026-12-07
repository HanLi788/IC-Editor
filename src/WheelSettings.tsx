import {createContext,useContext,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {t} from './i18n';
import {parseNumber} from './numericText.mjs';
import Icon from './Icon';

export type WheelTuning = {min?:number;max?:number;step?:number};
export type WheelSettings = Record<string,WheelTuning>;
export const WheelSettingsContext = createContext<{
 scope:string[];settings:WheelSettings;active:boolean;
}|null>(null);

type Field = string | (string|number)[];
type WheelBinding = {key:string;value?:WheelTuning;active:boolean;legacyKeys:string[]};

export function useWheelTuning(field:Field,legacyFields:Field[]=[]):WheelBinding|null{
 const context=useContext(WheelSettingsContext);
 if(!context)return null;
 const keyFor=(field:Field)=>JSON.stringify([...context.scope,field]);
 const key=keyFor(field);
 const legacyKeys=legacyFields.map(keyFor).filter(old=>Object.hasOwn(context.settings,old));
 return {key,value:context.settings[key]??context.settings[legacyKeys[0]],active:context.active,legacyKeys};
}

export function WheelSettingsButton({binding,label,defaults,integer=false,unit,disabled}:{
 binding:WheelBinding;label:string;defaults:Required<WheelTuning>;
 integer?:boolean;unit?:string;disabled?:boolean;
}){
 const trigger=useRef<HTMLButtonElement>(null),[open,setOpen]=useState(false);
 const id=useId(),anchor='--wheel-'+id.replace(/[^a-z0-9_-]/gi,'_');
 const title=t('滚轮设置');
 useLayoutEffect(()=>{setOpen(false);},[binding.active,binding.key]);

 return <>
  <button ref={trigger} type="button" className="wheel-settings-trigger" style={{anchorName:anchor}} disabled={disabled}
   title={title} aria-label={label+' '+title} aria-haspopup="dialog" aria-expanded={open}
   aria-controls={open?id:undefined} data-custom={binding.value?true:undefined}
   onKeyDown={event=>{if(event.key==='Enter'||event.key===' ')event.stopPropagation();}}
   onClick={event=>{event.stopPropagation();setOpen(!open);}}><Icon name="sliders" size={14}/></button>
  {open&&binding.active&&<WheelSettingsPanel id={id} anchor={anchor} label={label} binding={binding}
   defaults={defaults} integer={integer} unit={unit}
   onClose={restoreFocus=>{setOpen(false);if(restoreFocus)trigger.current?.focus();}}/>}
 </>;
}

const fields = [
 ['min','滚轮下限'],
 ['max','滚轮上限'],
 ['step','每格步长'],
] as const;

function WheelSettingsPanel({id,anchor,label,binding,defaults,integer,unit,onClose}:{
 id:string;anchor:string;label:string;binding:WheelBinding;
 defaults:Required<WheelTuning>;integer:boolean;unit?:string;onClose:(restoreFocus:boolean)=>void;
}){
 const {value}=binding;
 const panel=useRef<HTMLFormElement>(null),saving=useRef(false);
 const [draft,setDraft]=useState({min:String(value?.min??''),max:String(value?.max??''),step:String(value?.step??'')});
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const title=t('滚轮设置');

 useLayoutEffect(()=>{
  panel.current?.showPopover();
  panel.current?.querySelector('input')?.focus();
 },[]);

 async function save(value:WheelTuning|null){
  if(saving.current)return;
  saving.current=true;setBusy(true);setError('');
  try{
   await window.cameraEditor.preferences({wheelSetting:{key:binding.key,value,legacyKeys:binding.legacyKeys}});
   onClose(true);
  }catch{
   setError(t('无法保存滚轮设置，请重试'));setBusy(false);
  }finally{
   saving.current=false;
  }
 }

 function apply(){
  try{
   const tuning:WheelTuning={};
   for(const [key,caption] of fields){
    const text=draft[key].trim();
    if(!text)continue;
    const number=parseNumber(text);
    if(integer&&!Number.isSafeInteger(number))throw Error(t(caption)+' · '+t('请输入整数'));
    if(key==='step'&&number<=0)throw Error(t('每格步长必须大于零'));
    if(key!=='step'&&(number<defaults.min||number>defaults.max))throw Error(t('滚轮上下限必须在参数的合法范围内'));
    tuning[key]=number;
   }
   if((tuning.min??defaults.min)>(tuning.max??defaults.max))throw Error(t('最小值不能大于最大值'));
   void save(Object.keys(tuning).length?tuning:null);
  }catch(reason){
   setError(t((reason as Error).message));
  }
 }

 return createPortal(<form id={id} ref={panel} popover="auto" className="wheel-settings-panel" style={{positionAnchor:anchor}}
  role="dialog" aria-label={label+' '+title}
  onToggle={event=>{if(event.newState==='closed')onClose(false);}}
  onClick={event=>event.stopPropagation()}
  onKeyDown={event=>{event.stopPropagation();if(event.key==='Escape'){event.preventDefault();onClose(true);}}}
  onSubmit={event=>{event.preventDefault();event.stopPropagation();apply();}}>
  <header><strong>{title}</strong><span title={label}>{label}{unit?' · '+unit:''}</span></header>
  <div className="wheel-settings-fields">{fields.map(([key,caption])=><label key={key}>
   <span>{t(caption)}</span><input type="text" inputMode={integer?'numeric':'decimal'} disabled={busy}
    placeholder={Number.isFinite(defaults[key])&&defaults[key]!==Number.MIN_VALUE?String(defaults[key]):t('默认')}
    value={draft[key]} onChange={event=>{setDraft({...draft,[key]:event.target.value});setError('');}}/>
  </label>)}</div>
  {error&&<small role="alert">{error}</small>}
  <footer>
   <button type="button" disabled={busy||!value} onClick={()=>void save(null)}>{t('恢复默认')}</button>
   <button type="submit" className="primary" disabled={busy}>{t('确认')}</button>
  </footer>
 </form>,document.body);
}
