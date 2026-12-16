import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {t} from './i18n';
import {rangeError,parseRangeNumber} from './rangeChannels.mjs';
import {useFieldPreview} from './DraftPreview';
import NumberBox from './NumberBox';
import {useWheelTuning} from './WheelSettings';
import AdjustableInputBox from './AdjustableInputBox';
export default function NumericInput({name,value,onChange,onPreview,previewParts,validate=rangeError,single=false,unit,min=-Infinity,max=Infinity,step=1,integer=false,disabled=false,readOnly=false,onFocus}:any){
 const keys=single?['Value']:['Min','Max'],initial=keys.map(key=>String(value[key]));
 const binding=useWheelTuning(previewParts??name,single?[]:keys.map(key=>previewParts?[...previewParts,key]:name+'.'+key));
 const [draft,setDraft]=useState(initial),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const fields=single?[{name,unit}]:[{name:'Min',unit,upperIndex:1},{name:'Max',unit,lowerIndex:0}];
 const latestCommit=useRef<(texts:string[],wheel?:boolean)=>Promise<any>>(()=>Promise.resolve());
 const wheelEdit=useRef<string[]|null>(null);
 const host=useRef<HTMLDivElement>(null),pending=useRef<{job:Promise<any>,wheel:boolean,texts:string[]}|null>(null);
 const preview=useFieldPreview(previewParts);
 const releasePreview=useRef<null|(()=>void)>(null);
 const release=()=>{releasePreview.current?.();releasePreview.current=null;preview(null);};
 useEffect(()=>release,[name]);
 useEffect(()=>{
  const submitted=wheelEdit.current;wheelEdit.current=null;
  setDraft(old=>initial.map((text:string,i:number)=>submitted&&initial.every((n,j)=>Number(n)===Number(submitted[j]))&&host.current?.contains(document.activeElement)&&old[i]!==submitted[i]?old[i]:text));setError('');
 },[value.Min,value.Max,value.Value]);
 const commit=(texts=draft,wheel=false)=>{
  if(pending.current){
   const active=pending.current;
   if(!active.wheel||texts.every((text,i)=>text===active.texts[i]))return active.job;
   // A click can begin typing while the preceding wheel burst is being accepted.
   return active.job.then(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve())))
    .then(()=>latestCommit.current(texts,wheel));
  }
  const numbers=texts.map(parseRangeNumber),problem=validate(name,...numbers);
  if(problem){setError(problem);return Promise.reject(Error(name+': '+t(problem)));}
  if(texts.every((text,i)=>text===initial[i])){release();return Promise.resolve();}
  wheelEdit.current=wheel?texts:null;if(!wheel)setBusy(true);
  const job=Promise.resolve().then(()=>onChange({...value,...Object.fromEntries(keys.map((key,i)=>[key,numbers[i]]))})).then(result=>{if(result===undefined)throw Error(t('数值修改未提交，请重试'));if(!wheel)setDraft(numbers.map(String));setError('');}).catch(reason=>{setError(reason.message);throw reason;}).finally(()=>{release();pending.current=null;setBusy(false);});pending.current={job,wheel,texts};return job;
 };
 latestCommit.current=commit;
 useLayoutEffect(()=>{const node=host.current;if(!node)return;const handler=(event:Event)=>(event as CustomEvent<Promise<any>[]>).detail.push(commit());node.addEventListener('commit-range',handler);return()=>node.removeEventListener('commit-range',handler);});
 const problem=error||validate(name,...keys.map(key=>value[key]));
 function change(i:number,next:string){return draft.map((old,j)=>j===i?next:old);}
 function previewValues(texts:string[]|null){
  if(texts===null){release();return '';}
  const numbers=texts.map(parseRangeNumber),issue=validate(name,...numbers);
  if(issue){release();return issue;}
  if(previewParts)preview(single?numbers[0]:{...value,...Object.fromEntries(keys.map((k,j)=>[k,numbers[j]]))});
  else if(onPreview){onPreview(name,numbers[0]);releasePreview.current=()=>onPreview(name,null);}
  return '';
 }
 return <div ref={host} className={'adaptive-field numeric-input '+(single?'number-single':'number-range')+(binding&&!readOnly?' wheel-configurable':'')} data-range-interval
  onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();(event.target as HTMLElement).blur();}if(event.key==='Escape'){event.preventDefault();event.stopPropagation();release();setDraft(initial);setError('');}}}>
  <AdjustableInputBox binding={readOnly?null:binding} label={name} defaults={{min,max,step}} integer={integer}
   disabled={disabled||busy} fields={fields} values={draft} preview={previewValues} commit={commit}>
   {display=><div className={'number-fields '+(!single?'number-pair':'')}>{display.map((text,i)=><label key={i}>{!single&&<span>{keys[i]}</span>}<NumberBox unit={unit} wheel={binding?.value} onBlur={()=>void commit().catch(()=>{})} aria-label={single?name:name+'.'+keys[i]} aria-invalid={!!problem} disabled={disabled||busy} readOnly={readOnly} onFocus={onFocus}
   min={!single&&i===1?Math.max(min,value.Min):min} max={!single&&i===0?Math.min(max,value.Max):max} integer={integer} step={step} applied={initial[i]} value={text}
   onValue={(next:string)=>{setDraft(change(i,next));setError('');}} onPreview={(next:string|null)=>previewValues(next===null?null:change(i,next))}
   onFinish={(next:string)=>commit(change(i,next),true).catch(()=>{release();})}/></label>)}</div>}
  </AdjustableInputBox>
  {problem&&<small role="alert" className="range-error">{t(problem)}</small>}
 </div>;
}
