import {useFieldPreview} from './DraftPreview';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {t} from './i18n';
import {rangeError} from './rangeChannels.mjs';
import {parseNumber,formatRatio,parseRatio,vectorValues} from './numericText.mjs';
import NumberBox from './NumberBox';
import {useWheelTuning} from './WheelSettings';
import AdjustableInputBox from './AdjustableInputBox';

// A compound field commits all of its components as one document edit.
function CompoundNumbers({name,previewParts,values,groups,onChange,parse,validate=()=>'',className=''}:any){
 const preview=useFieldPreview(previewParts);
 const signature=JSON.stringify(values),initial=values.map(String);
 const [draft,setDraft]=useState<string[]>(initial),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const fields=groups.flatMap((group:any)=>group.fields);
 const binding=useWheelTuning(previewParts??name,fields.map((field:any)=>previewParts?[...previewParts,...field.name.split('.')]:name+'.'+field.name));
 const defaults={
  min:Math.min(...fields.map((field:any)=>field.min??-Infinity)),
  max:Math.max(...fields.map((field:any)=>field.max??Infinity)),
  step:1,
 };
 const latestCommit=useRef<(texts:string[],wheel?:boolean)=>Promise<any>>(()=>Promise.resolve());
 const wheelEdit=useRef<string[]|null>(null);
 const host=useRef<HTMLDivElement>(null),pending=useRef<{job:Promise<any>,wheel:boolean,texts:string[]}|null>(null);
 useEffect(()=>{
  const submitted=wheelEdit.current;wheelEdit.current=null;
  setDraft(old=>initial.map((text:string,i:number)=>submitted&&host.current?.contains(document.activeElement)&&old[i]!==submitted[i]?old[i]:text));setError('');
 },[signature]);
 const commit=(texts=draft,wheel=false)=>{
  if(pending.current){
   const active=pending.current;
   if(!active.wheel||texts.every((text,i)=>text===active.texts[i]))return active.job;
   // A click can begin typing while the preceding wheel burst is being accepted.
   return active.job.then(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve())))
    .then(()=>latestCommit.current(texts,wheel));
  }
  if(texts.every((text,i)=>text===initial[i])){preview(null);return Promise.resolve();}
  let next:any;
  try{next=parse(texts);const issue=validate(next);if(issue)throw Error(issue);}
  catch(reason){const message=(reason as Error).message;setError(message);return Promise.reject(Error(name+': '+t(message)));}
  wheelEdit.current=wheel?texts:null;if(!wheel)setBusy(true);
  const job=Promise.resolve().then(()=>onChange(next)).then(result=>{if(result===undefined)throw Error(t('数值修改未提交，请重试'));setError('');}).catch(reason=>{setError(reason.message);throw reason;}).finally(()=>{preview(null);pending.current=null;setBusy(false);});
  pending.current={job,wheel,texts};return job;
 };
 latestCommit.current=commit;
 useLayoutEffect(()=>{const node=host.current;if(!node)return;const handler=(event:Event)=>(event as CustomEvent<Promise<any>[]>).detail.push(commit());node.addEventListener('commit-range',handler);return()=>node.removeEventListener('commit-range',handler);});
 const change=(index:number,text:string)=>draft.map((old,i)=>i===index?text:old);
 function previewValues(texts:string[]|null){
  if(!texts){preview(null);return '';}
  try{const next=parse(texts),issue=validate(next);preview(issue?null:next);return issue;}
  catch(reason){preview(null);return (reason as Error).message;}
 }
 return <div ref={host} data-range-interval role="group" aria-label={name} className={'compound-numbers '+className+(binding?' wheel-configurable':'')}
  onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();(event.target as HTMLElement).blur();}if(event.key==='Escape'){event.preventDefault();event.stopPropagation();preview(null);setDraft(initial);setError('');}}}>
  <AdjustableInputBox binding={binding} label={name} defaults={defaults} disabled={busy} fields={fields.map((field:any)=>({
    ...field,min:field.lowerIndex===undefined?field.min:undefined,max:field.upperIndex===undefined?field.max:undefined
   }))}
   values={draft} preview={previewValues} commit={commit}>
   {display=><div className="compound-number-rows">{groups.map((group:any,index:number)=><div key={index} className="compound-number-row">{group.label&&<span className="compound-group-label">{group.label}</span>}{group.fields.map((field:any)=><label key={field.index} className="compound-number">{field.label&&<span>{field.label}</span>}
   <NumberBox unit={field.unit} wheel={binding?.value} onBlur={()=>void commit().catch(()=>{})} aria-label={name+'.'+field.name} aria-invalid={!!error} disabled={busy} value={display[field.index]??''} applied={initial[field.index]} min={field.min} max={field.max}
    onValue={(text:string)=>{setDraft(change(field.index,text));setError('');}} onPreview={(text:string|null)=>previewValues(text===null?null:change(field.index,text))}
    onFinish={(text:string)=>commit(change(field.index,text),true).catch(()=>preview(null))}/>{field.separator&&<span className="compound-separator">{field.separator}</span>}</label>)}</div>)}</div>}
  </AdjustableInputBox>
  {error&&<small className="range-error" role="alert">{t(error)}</small>}
 </div>;
}
const axes=['X','Y','Z'];
const vectorFields=(offset=0,prefix='')=>axes.map((axis,index)=>({index:index+offset,name:prefix+axis,label:axis}));
export function VectorInput({name,value,onChange,previewParts,axes:components=axes}:any){
 return <CompoundNumbers previewParts={previewParts} name={name} className="inline-vector" values={Array.isArray(value)?value:components.map((axis:string)=>value?.[axis])} groups={[{fields:components.map((axis:string,index:number)=>({index,name:axis,label:axis,unit:/AnchorLocOffset|CameraLoc/.test(name)?'cm':undefined}))}]} parse={(draft:string[])=>{const numbers=draft.map(parseNumber);return Array.isArray(value)?numbers:Object.fromEntries(components.map((axis:string,i:number)=>[axis,numbers[i]]));}} onChange={onChange}/>;
}
export function VectorRangeInput({name,value,onChange,previewParts}:any){
 return <CompoundNumbers previewParts={previewParts} name={name} className="inline-vector vector-range" values={[...vectorValues(value.Min),...vectorValues(value.Max)]} groups={[{label:'Min',fields:vectorFields(0,'Min.').map((f,i)=>({...f,upperIndex:i+3,max:vectorValues(value.Max)[i]}))},{label:'Max',fields:vectorFields(3,'Max.').map((f,i)=>({...f,lowerIndex:i,min:vectorValues(value.Min)[i]}))}]} parse={(draft:string[])=>{const numbers=draft.map(parseNumber);return {...value,Min:numbers.slice(0,3),Max:numbers.slice(3)};}} validate={(next:any)=>next.Min.some((number:number,i:number)=>number>next.Max[i])?'最小值不能大于最大值':''} onChange={onChange}/>;
}
const ratioFields=(offset=0,prefix='',positive=true)=>[{index:offset,name:prefix+'Numerator',min:positive?Number.MIN_VALUE:undefined,separator:'/'},{index:offset+1,name:prefix+'Denominator',min:Number.MIN_VALUE}];
export function RatioInput({name,value,onChange,previewParts,validate=(number:number)=>rangeError('AspectRatio',number,number)}:any){
 return <CompoundNumbers previewParts={previewParts} name={name} className="inline-ratio" values={formatRatio(value).split(' / ')} groups={[{fields:ratioFields(0,'',!!validate(0))}]} parse={(draft:string[])=>parseRatio(draft.join('/'))} validate={validate} onChange={onChange}/>;
}
export function RatioRangeInput({name,value,onChange,previewParts}:any){
 return <CompoundNumbers previewParts={previewParts} name={name} className="inline-ratio ratio-range" values={[...formatRatio(value.Min).split(' / '),...formatRatio(value.Max).split(' / ')]} groups={[{label:'Min',fields:ratioFields(0,'Min.')},{label:'Max',fields:ratioFields(2,'Max.')}]} parse={(draft:string[])=>({...value,Min:parseRatio(draft.slice(0,2).join('/')),Max:parseRatio(draft.slice(2).join('/'))})} validate={(next:any)=>rangeError('AspectRatio',next.Min,next.Max)} onChange={onChange}/>;
}
