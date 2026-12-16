import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {t} from './i18n';
import FieldDialog from './FieldDialog';
import InputBox from './InputBox';
import {ShelfDialogWindow,ShelfHeading,useShelfLaunch} from './DialogShelf';
import useFieldOverflow from './useFieldOverflow';

function MetadataShelfEditor({name,initial,onChange,validate,close}:{name:string;initial:string;onChange:(value:string)=>unknown;validate:(value:string)=>string;close:()=>void}){
 const [draft,setDraft]=useState(initial),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function save(){
  if(busy)return;
  const problem=validate(draft);
  if(problem){setError(problem);return;}
  if(draft===initial){close();return;}
  setBusy(true);
  try{
   if(await onChange(draft)!==undefined)close();
   else setError('修改未提交，请重试');
  }catch(reason){setError(String(reason instanceof Error?reason.message:reason));}
  finally{setBusy(false);}
 }
 return <ShelfDialogWindow className="modal field-dialog shelf-text-dialog" label={name+' '+t('详情')} onCancel={()=>{if(!busy)close();}}>
  <form onSubmit={event=>{event.preventDefault();void save();}}>
   <ShelfHeading className="shelf-field-heading" disabled={busy}><h2>{name}</h2></ShelfHeading>
   <div className="field-dialog-content"><textarea rows={4} autoFocus aria-label={name} value={draft} aria-invalid={!!error} disabled={busy}
    onChange={event=>{setDraft(event.target.value);setError('');}} onKeyDown={event=>{
     if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();void save();}
    }}/></div>
   {error&&<small className="range-error" role="alert">{t(error)}</small>}
   <div className="modal-actions"><button type="button" disabled={busy} onClick={close}>{t('取消')}</button>
    <button type="submit" className="primary" disabled={busy}>{t('确认')}</button></div>
  </form>
 </ShelfDialogWindow>;
}

export default function MetadataInput({name,value,onChange,validate=()=>'',inline=false,list,previewText,previewTitle,placeholder,inputMode}:any){
 const initial=typeof value==='string'?value:'';
 const launch=useShelfLaunch();
 const [draft,setDraft]=useState(initial),[error,setError]=useState(''),[expanded,setExpanded]=useState(false),[focused,setFocused]=useState(false);
 const [editing,setEditing]=useState(false);
 const host=useRef<HTMLDivElement>(null),pending=useRef<Promise<any>|null>(null),restoreFocus=useRef(false);
 const overflow=useFieldOverflow(host,inline||inputMode==='decimal'?[]:[initial]);
 useEffect(()=>{setDraft(initial);setError('');},[initial]);
 const commit=()=>{if(pending.current)return pending.current;if(draft===initial){return Promise.resolve();}const problem=validate(draft);if(problem){setError(problem);return Promise.reject(Error(name+': '+t(problem)));}const job=Promise.resolve().then(()=>onChange(draft)).then(result=>{if(result===undefined)throw Error(t('修改未提交，请重试'));setError('');}).catch(e=>{setError(e.message);throw e;}).finally(()=>{pending.current=null;});pending.current=job;return job;};
 useLayoutEffect(()=>{const element=host.current;if(!element)return;const handler=(event:Event)=>(event as CustomEvent<Promise<any>[]>).detail.push(commit());element.addEventListener('commit-range',handler);return()=>element.removeEventListener('commit-range',handler);});
 const problem=error||validate(initial),cancel=()=>{setDraft(initial);setError('');setExpanded(false);};
 useLayoutEffect(()=>{
  if(editing||!restoreFocus.current)return;
  restoreFocus.current=false;
  host.current?.querySelector('button')?.focus();
 },[editing]);
 if(inline){
  const close=(focus:boolean)=>{restoreFocus.current=focus;setEditing(false);};
  const finish=(focus:boolean)=>void commit().then(()=>close(focus)).catch(()=>{});
  return <div ref={host} className="adaptive-field metadata-input inline-metadata" data-range-interval>
   {editing?<textarea autoFocus rows={2} aria-label={name} value={draft} aria-invalid={!!problem}
    onChange={event=>{setDraft(event.target.value);setError('');}} onBlur={()=>finish(false)}
    onKeyDown={event=>{
     if(event.nativeEvent.isComposing)return;
     if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();finish(true);}
     if(event.key==='Escape'&&!pending.current){event.preventDefault();event.stopPropagation();cancel();close(true);}
    }}/>:<button type="button" className="metadata-preview" title={previewTitle??initial}
    onDoubleClick={()=>setEditing(true)} onClick={event=>{if(event.detail===0)setEditing(true);}}>
    {(previewText??initial)||'—'}
   </button>}
   {editing&&problem&&<small className="range-error" role="alert">{t(problem)}</small>}
  </div>;
 }
 return <div ref={host} className="adaptive-field metadata-input" data-range-interval onFocusCapture={event=>{if(!expanded&&['INPUT','TEXTAREA'].includes((event.target as HTMLElement).tagName))setFocused(true);}} onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node)){setFocused(false);if(!expanded)void commit().catch(()=>{});}}} onKeyDown={event=>{if(event.key==='Enter'&&!expanded&&!event.nativeEvent.isComposing){event.preventDefault();(event.target as HTMLElement).blur();}if(event.key==='Escape'&&!expanded){event.preventDefault();event.stopPropagation();cancel();}}}>
  {overflow&&!focused||expanded?<button type="button" className="field-details" aria-label={name+' '+t('查看详情')} onClick={()=>{
   if(launch)launch({id:name,kind:'text',title:name+' '+t('详情'),render:close=><MetadataShelfEditor {...{name,initial,onChange,validate,close}}/>});
   else{setDraft(initial);setExpanded(true);}
  }}>{t('查看详情')}</button>:<InputBox onCancel={cancel} inputMode={inputMode} placeholder={placeholder} list={list} aria-label={name} value={draft} aria-invalid={!!problem} onChange={event=>{setDraft(event.target.value);setError('');}}/>}
  {!expanded&&problem&&<small className="range-error" role="alert">{t(problem)}</small>}
  {expanded&&<FieldDialog label={name} error={problem&&t(problem)} onConfirm={()=>void commit().then(()=>setExpanded(false)).catch(()=>{})} onCancel={cancel}><textarea aria-label={name} value={draft} rows={4} onChange={event=>{setDraft(event.target.value);setError('');}}/></FieldDialog>}
 </div>;
}
