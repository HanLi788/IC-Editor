import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {InputCatalog} from './types';
import {t} from './i18n';

const mouseButtons=['LeftMouseButton','MiddleMouseButton','RightMouseButton'];
const keyboardRows=[
 'Escape F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12',
 'One Two Three Four Five Six Seven Eight Nine Zero Hyphen Equals BackSpace',
 'Tab Q W E R T Y U I O P LeftBracket RightBracket Backslash',
 'CapsLock A S D F G H J K L Semicolon Apostrophe Enter',
 'LeftShift Z X C V B N M Comma Period Slash RightShift',
 'LeftControl LeftAlt SpaceBar RightAlt RightControl',
 'Insert Home PageUp Delete End PageDown Left Up Down Right',
 'NumPadZero NumPadOne NumPadTwo NumPadThree NumPadFour NumPadFive NumPadSix NumPadSeven NumPadEight NumPadNine'
].map(row=>row.split(' '));
const keyLabels:Record<string,string>={One:'1',Two:'2',Three:'3',Four:'4',Five:'5',Six:'6',Seven:'7',Eight:'8',Nine:'9',Zero:'0',Hyphen:'−',Equals:'=',LeftBracket:'[',RightBracket:']',Backslash:'\\',Semicolon:';',Apostrophe:"'",Comma:',',Period:'.',Slash:'/',SpaceBar:'Space',LeftShift:'L Shift',RightShift:'R Shift',LeftControl:'L Ctrl',RightControl:'R Ctrl',LeftAlt:'L Alt',RightAlt:'R Alt',Left:'←',Right:'→',Up:'↑',Down:'↓',LeftMouseButton:'左键',MiddleMouseButton:'中键',RightMouseButton:'右键',MouseScrollWheel:'滚轮'};
keyboardRows[7].forEach((name,i)=>keyLabels[name]='Num '+i);
export type SequenceSide='secondary'|'primary';

export function splitBinding(value:string){
 const match=/^\[([^\]]*)\]\+\[([^\]]+)\]$/.exec(value);
 if(!match)return null;
 const secondary=match[1]?match[1].split(','):[];
 const signal=/^[^\s,{}\[\]+]+$/;
 if(!secondary.every(name=>signal.test(name)))return null;
 const main=match[2];
 if(signal.test(main))return {secondary,primary:[main],axes:false};
 const pairs=Array.from(main.matchAll(/\{([^,{}]+),([^,{}]+)\}/g));
 if(!pairs.length||pairs.length>3||pairs.map(pair=>pair[0]).join(',')!==main)return null;
 const primary=pairs.flatMap(pair=>[pair[1],pair[2]]);
 return primary.every(name=>signal.test(name))?{secondary,primary,axes:true}:null;
}

export function formatKeySequence(keys:string[],axes=false,separator=', '){
 const values=axes?keys.flatMap((key,i)=>i%2?[]:['{'+key+separator+keys[i+1]+'}']):keys;
 return '['+values.join(separator)+']';
}

function toggleAxisKey(keys:string[],key:string){
 const selected=keys.indexOf(key),next=keys.slice();
 if(selected>=0){
  next[selected]='';
  while(next.length&&!next.at(-1)&&!next.at(-2))next.length-=2;
  return next;
 }
 const empty=keys.indexOf('');
 if(empty>=0)next[empty]=key;
 else if(next.length<6)next.push(key,'');
 return next;
}
const unitLabels:Record<string,string> = {
 Unitless:'无量纲', Count:'计数', CountPerSecond:'计数/秒', Step:'滚轮刻度', StepPerSecond:'刻度/秒'
};

export function bindingUnits(binding:string, info:Record<string,{unit:string;outputUnit:string}> = {}) {
 const primary = splitBinding(binding)?.primary;
 const signal = primary && info[primary[0]];
 if (!signal || !primary?.every(name => info[name]?.unit === signal.unit)) return '—';
 const label = (unit:string) => t(unitLabels[unit] || unit);
 return signal.unit === signal.outputUnit ? label(signal.unit) : label(signal.unit)+' → '+label(signal.outputUnit);
}

type PickerProps={
 side:SequenceSide;
 value:string;
 catalog:Pick<InputCatalog,'signals'|'signalInfo'>;
 onChange:(value:string)=>unknown;
 onClose:()=>void;
};

export default function KeySequencePicker({side,value,catalog,onChange,onClose}:PickerProps){
 const binding=splitBinding(value)!;
 const primary=side==='primary';
 const [axis,setAxis]=useState(primary&&binding.axes),[keys,setKeys]=useState<string[]>(binding[side]);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const node=dialog.current;node.showModal();return()=>node.close();},[]);
 const info=catalog.signalInfo||{},signals:string[]=catalog.signals||[];
 const available=new Set(signals);
 const mouse=signals.filter(s=>info[s]?.mouse);
 const extra=signals.filter(s=>!mouse.includes(s)&&!keyboardRows.some(row=>row.includes(s)));
 const valid=(!primary||(axis?keys.length>0&&keys.every(s=>info[s]?.button):keys.length===1))&&keys.every(s=>available.has(s));
 const fullAxis=axis&&keys.length===6&&!keys.includes('');
 const keycap=(s:string)=>{
  const positions=keys.flatMap((key,i)=>key===s?[i+1]:[]);
  const selected=positions.length>0;
  return <button type="button" key={s} aria-label={s} title={s} aria-pressed={selected}
   aria-description={selected?t('选中顺序')+' '+positions.join(', '):undefined}
   disabled={busy||axis&&!selected&&(!info[s]?.button||fullAxis)}
   onClick={()=>setKeys(current=>{
    if(axis)return toggleAxisKey(current,s);
    const at=current.indexOf(s);
    if(at>=0)return current.filter((_,i)=>i!==at);
    return primary?[s]:[...current,s];
   })}>
   {t(keyLabels[s]||s)}
   {selected&&<span className="key-order" aria-hidden="true">{positions.map(position=><span key={position}>{position}</span>)}</span>}
  </button>;
 };
 async function confirm(){
  if(!valid||busy)return;
  const secondary=formatKeySequence(primary?binding.secondary:keys,false,',');
  const main=formatKeySequence(primary?keys:binding.primary,primary?axis:binding.axes,',');
  setBusy(true);
  try{
   if(await onChange(secondary+'+'+main)!==undefined)onClose();
   else setError(t('修改未提交，请重试'));
  }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
 }
 const title=t(primary?'编辑主序列':'编辑副序列');
 const preview=keys.map(key=>key||'—').join(', ');
 return createPortal(<dialog ref={dialog} className="field-dialog key-sequence-dialog" aria-label={title} onCancel={e=>{e.preventDefault();if(!busy)onClose();}}>
  <h2>{title}</h2>
  {primary&&<div className="sequence-mode">{[false,true].map(v=><button key={String(v)} aria-pressed={axis===v} disabled={busy} onClick={()=>{if(v!==axis){setAxis(v);setKeys([]);}}}>{t(v?'方向轴':'单个信号')}</button>)}</div>}
  <input className="chosen-signals" aria-label={t('所选信号')} readOnly value={preview} title={preview} placeholder={t(primary?'请选择主信号':'无副键')}/>
  {axis&&<p>{t('按每轴负向、正向的顺序选键，最多三组。')}</p>}
  <div className="virtual-devices"><section><h3>{t('键盘')}</h3>{[...keyboardRows,extra].map((row,i)=><div key={i} className="virtual-key-row">{row.filter(s=>available.has(s)).map(keycap)}</div>)}</section>
  <section><h3>{t('鼠标')}</h3><div className="virtual-mouse-body">{mouseButtons.filter(s=>mouse.includes(s)).map(keycap)}</div><div className="virtual-mouse">{mouse.filter(s=>!mouseButtons.includes(s)).map(keycap)}</div></section></div>
  {error&&<p role="alert">{error}</p>}
  <div className="modal-actions"><button onClick={onClose} disabled={busy}>{t('取消')}</button><button className="primary" disabled={!valid||busy} onClick={confirm}>{t('确认')}</button></div>
 </dialog>,document.body);
}
