import {useId,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {t} from './i18n';
import Icon from './Icon';
import InputBox from './InputBox';
import type {WheelBinding,WheelTuning} from './WheelSettings';
import {parseTuning,sliderRange,snapSlider} from './adjustmentRange.mjs';
import {parseNumber,stepNumber} from './numericText.mjs';

type Field={name:string;unit?:string;min?:number;max?:number;lowerIndex?:number;upperIndex?:number};
type Props={
 binding:WheelBinding|null;label:string;defaults:Required<WheelTuning>;integer?:boolean;disabled?:boolean;
 fields:Field[];values:string[];children:(display:string[])=>ReactNode;
 preview:(values:string[]|null)=>string;commit:(values:string[])=>Promise<unknown>;
};

// 面板中的值仅预览。保存或切换资产时，未确认的预览不会被普通字段的失焦提交带入。
export default function AdjustableInputBox(props:Props){
 const {binding,label,children,values,disabled}=props;
 const trigger=useRef<HTMLButtonElement>(null);
 const [open,setOpen]=useState(false),[preview,setPreview]=useState<string[]|null>(null);
 const id=useId(),anchor='--wheel-'+id.replace(/[^a-z0-9_-]/gi,'_');
 const visible=open&&binding?.active;
 const title=t('数值调节');
 useLayoutEffect(()=>{setOpen(false);},[binding?.active,binding?.key]);
 return <div className="numeric-editor-row">
  {children(preview??values)}
  {binding&&<button ref={trigger} type="button" className="wheel-settings-trigger"
   style={{anchorName:anchor}} disabled={disabled} title={title} aria-label={label+' '+title}
   aria-haspopup="dialog" aria-expanded={!!visible} aria-controls={visible?id:undefined}
   data-custom={binding.value?true:undefined}
   onKeyDown={event=>{if(event.key==='Enter'||event.key===' ')event.stopPropagation();}}
   onClick={event=>{event.stopPropagation();setOpen(!open);}}><Icon name="edit" size={14}/></button>}
  {visible&&createPortal(<AdjustmentPanel {...props} binding={binding} id={id} anchor={anchor}
    display={setPreview} close={focus=>{setOpen(false);if(focus)trigger.current?.focus();}}/>,
    trigger.current?.closest('dialog')??document.body)}
 </div>;
}

const settings=[['min','滚轮下限'],['max','滚轮上限'],['step','每格步长']] as const;
const textSettings=(value?:WheelTuning)=>({min:String(value?.min??''),max:String(value?.max??''),step:String(value?.step??'')});

function AdjustmentPanel({binding,label,defaults,integer,fields,values,preview,commit,display,close,id,anchor}:
 Props&{binding:WheelBinding;display:(value:string[]|null)=>void;close:(focus:boolean)=>void;id:string;anchor:string}){
 const panel=useRef<HTMLFormElement>(null),saving=useRef(false);
 const [initial]=useState(()=>values.slice());
 const [texts,setTexts]=useState(initial),[index,setIndex]=useState(0);
 const [draft,setDraft]=useState(()=>textSettings(binding.value));
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const latest=useRef(preview);latest.current=preview;
 const field=fields[index];
 const title=t('数值调节');
 useLayoutEffect(()=>{
  const node=panel.current!;
  node.showPopover();
  node.querySelector<HTMLInputElement>('.adjust-current input')?.focus();
  return ()=>{latest.current(null);display(null);};
 },[]);
 let tuning:WheelTuning={},problem='';
 try{tuning=parseTuning(draft,defaults,integer);}
 catch(reason){problem=t((reason as Error).message);}
 const bounds=sliderRange(initial[index],defaults,tuning,field,texts);
 const changed=texts.some((v,i)=>v!==initial[i]);
 function show(next:string[]){
  try{
   next.forEach((text,i)=>{
    const n=parseNumber(text);
    if(integer&&!Number.isSafeInteger(n))throw Error('请输入整数');
    if(n<(fields[i].min??defaults.min))throw Error(t('数值不能小于')+' '+(fields[i].min??defaults.min));
    if(n>(fields[i].max??defaults.max))throw Error(t('数值不能大于')+' '+(fields[i].max??defaults.max));
   });
   const message=preview(next);
   if(message)throw Error(message);
   display(next);setError('');return true;
  }catch(reason){
   preview(null);display(null);setError(t((reason as Error).message));return false;
  }
 }
 function change(text:string){
  const next=texts.map((old,i)=>i===index?text:old);
  setTexts(next);show(next);
 }
 async function apply(){
  if(saving.current||problem)return;
  if(values.some((v,i)=>v!==initial[i])){setError(t('数值已变化，请重新打开调节面板'));return;}
  if(changed&&!show(texts))return;
  const tuneChanged=JSON.stringify(textSettings(binding.value))!==JSON.stringify(textSettings(tuning));
  const persist=(value:WheelTuning|null)=>window.cameraEditor.preferences({wheelSetting:{key:binding.key,value,legacyKeys:binding.legacyKeys}});
  saving.current=true;setBusy(true);
  try{
   if(tuneChanged)await persist(Object.keys(tuning).length?tuning:null);
   try{if(changed)await commit(texts);}
   catch(reason){if(tuneChanged)await persist(binding.value??null);throw reason;}
   close(true);
  }catch(reason){setError((reason as Error).message||t('无法保存滚轮设置，请重试'));}
  finally{setBusy(false);saving.current=false;}
 }
 const update=(key:keyof WheelTuning,value:string)=>{setDraft({...draft,[key]:value});setError('');};
 return <form id={id} ref={panel} popover="auto" className="wheel-settings-panel" style={{positionAnchor:anchor}}
  role="dialog" aria-label={label+' '+title}
  onToggle={event=>{if(event.newState==='closed'&&!saving.current)close(false);}}
  onClick={event=>event.stopPropagation()}
  onKeyDown={event=>{event.stopPropagation();if(event.key==='Escape'){event.preventDefault();if(!busy)close(true);}}}
  onSubmit={event=>{event.preventDefault();event.stopPropagation();void apply();}}>
  <header><strong>{title}</strong><span title={label}>{label}</span></header>
  {fields.length>1&&<div className="adjust-components">{fields.map((part,i)=>
   <button type="button" key={part.name} aria-pressed={i===index} onClick={()=>setIndex(i)}>{part.name}</button>)}</div>}
  <label className="adjust-current"><span>{t('当前值')}{field.unit?' · '+field.unit:''}</span>
   <input type="text" aria-label={t('当前值')} inputMode={integer?'numeric':'decimal'} value={texts[index]}
    onFocus={event=>event.target.select()} disabled={busy} onChange={event=>change(event.target.value)}/></label>
  {bounds?<div className="adjust-track">
   <input type="range" aria-label={t('调节滑条')} min={bounds.min} max={bounds.max} step="any"
    disabled={busy||!!problem||bounds.min===bounds.max} value={Number.isFinite(Number(texts[index]))?Number(texts[index]):bounds.min}
    onKeyDown={event=>{
     const direction=['ArrowUp','ArrowRight'].includes(event.key)?1:['ArrowDown','ArrowLeft'].includes(event.key)?-1:0;
     if(!direction)return;
     event.preventDefault();
     const next=Number(stepNumber(event.currentTarget.value,direction*bounds.step));
     change(String(Math.max(bounds.min,Math.min(bounds.max,next))));
    }}
    onChange={event=>change(String(snapSlider(event.target.valueAsNumber,bounds)))}/>
   <div><span>{bounds.min}</span><span>{bounds.max}</span></div>
  </div>:<small>{t('调节范围与当前分量的合法范围没有交集')}</small>}
  <div className="wheel-settings-fields">{settings.map(([key,caption])=><label key={key}>
   <span>{t(caption)}</span><InputBox inputMode={integer?'numeric':'decimal'} disabled={busy}
    placeholder={Number.isFinite(defaults[key])&&defaults[key]!==Number.MIN_VALUE?String(defaults[key]):t('默认')}
    value={draft[key]} onChange={event=>update(key,event.target.value)}
    onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();void apply();}}}/>
  </label>)}</div>
  {(problem||error)&&<small role="alert">{problem||error}</small>}
  <footer>
   <button type="button" disabled={busy} onClick={()=>{setDraft(textSettings());setError('');}}>{t('恢复默认')}</button>
   <button type="button" disabled={busy} onClick={()=>close(true)}>{t('取消')}</button>
   <button type="submit" className="primary" disabled={busy}>{t('确认')}</button>
  </footer>
 </form>;
}
