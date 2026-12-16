import {useId,useLayoutEffect,useRef,useState,type KeyboardEvent} from 'react';
import {orderedParams,packParams,parameterIssue,parameterNameIssue,suggestedName} from '../electron/effect-params.mjs';
import {parameterText,parseParameter,reorderParameters} from './parameterValues.mjs';
import Icon from './Icon';
import SegmentInput from './SegmentInput';
import {t} from './i18n';
import './parameterInput.css';

type Scalar=string|number|boolean;
type Item={name:string;value:Scalar};
type Edit={index:number;part:'name'|'value';text:string;adding?:boolean};
type Props={value:Record<string,{Value:Scalar;Order:number}>;method?:string;onChange:(value:Props['value'])=>unknown};
const types={number:'数字',string:'字符串',boolean:'布尔值'};
const dragType='application/x-ic-parameter';
const literalHint='输入数字、true、false 或文本。用双引号保留文本类型。';

export default function ParameterInputBox({value,method,onChange}:Props){
 const items:Item[]=orderedParams(value);
 const [edit,setEdit]=useState<Edit|null>(null),[message,setMessage]=useState('');
 const [menu,setMenu]=useState<number|null>(null),[target,setTarget]=useState<number|null>(null);
 const host=useRef<HTMLDivElement>(null),popup=useRef<HTMLDivElement>(null),drag=useRef<number|null>(null);
 const focusAfter=useRef<string|null>(null),cancel=useRef(false);
 const id=useId(),anchor='--parameter-'+id.replace(/[^a-z0-9_-]/gi,'_');
 const malformed=parameterIssue(value);
 const rows=edit?.adding?[...items,{name:'',value:0}]:items;
 let error='',parsed:Scalar='';
 if(edit?.part==='name')error=parameterNameIssue(edit.text.trim(),items.filter((_,i)=>i!==edit.index).map(item=>item.name));
 if(edit?.part==='value'){
  try{parsed=parseParameter(edit.text);}catch(reason){error=(reason as Error).message;}
 }
 const problem=malformed||error||message;
 useLayoutEffect(()=>{
  // An escaped value reuses the same input. Clear its validity when editing ends.
  for(const input of host.current!.querySelectorAll('input')){
   input.setCustomValidity(input.hasAttribute('data-editing')&&error?t(error):'');
  }
  if(focusAfter.current!==null){
   const i=items.findIndex(item=>item.name===focusAfter.current);
   if(i>=0){
    focusAfter.current=null;
    host.current?.querySelector<HTMLInputElement>('[data-value-index="'+i+'"]')?.focus();
   }
  }
 });
 useLayoutEffect(()=>{
  if(menu===null||!popup.current)return;
  popup.current.showPopover();
  popup.current.querySelector<HTMLButtonElement>('button:enabled')?.focus();
 },[menu]);
 function submit(next:Item[]){
  setMessage('');
  try{
   const result=onChange(packParams(next));
   if(result instanceof Promise)result.catch(reason=>{focusAfter.current=null;setMessage(reason.message);});
  }catch(reason){focusAfter.current=null;setMessage((reason as Error).message);}
 }
 function finish(focusValue=false){
  if(!edit||error||cancel.current)return;
  const {part,index,adding}=edit;
  const name=part==='name'?edit.text.trim():items[index].name;
  const next=items.slice();
  if(adding)next.push({name,value:0});
  else if(part==='name')next[index]={...items[index],name};
  else next[index]={name,value:parsed};
  setEdit(null);
  if(part==='name'&&focusValue)focusAfter.current=name;
  if(adding||name!==items[index].name||next[index].value!==items[index].value)submit(next);
 }
 function keyDown(event:KeyboardEvent<HTMLInputElement>){
  if(event.nativeEvent.isComposing)return;
  if(event.key==='Tab'&&error){event.preventDefault();return;}
  if(event.key==='Tab'&&edit?.part==='name'&&!event.shiftKey){
   event.preventDefault();finish(true);cancel.current=true;event.currentTarget.blur();cancel.current=false;return;
  }
  if(!['Enter','Escape'].includes(event.key))return;
  event.preventDefault();event.stopPropagation();
  if(event.key==='Enter'&&error)return;
  if(event.key==='Escape'){setEdit(null);setMessage('');}
  else finish(true);
  cancel.current=true;event.currentTarget.blur();cancel.current=false;
 }
 function begin(index:number,adding=false){
  if(error||malformed){host.current?.querySelector<HTMLInputElement>('[data-editing]')?.focus();return;}
  let proposed=adding?suggestedName(method,index+1):items[index].name;
  if(adding)for(let n=index+1;items.some(item=>item.name===proposed);n++)proposed='Param'+n;
  setMessage('');setEdit({index,part:'name',text:proposed,adding});
 }
 function move(from:number,to:number){
  if(error||from===to||to<0||to>=items.length)return;
  submit(reorderParameters(items,from,to));
 }
 function closeMenu(){popup.current?.hidePopover();setMenu(null);}
 const current=menu===null?null:items[menu];
 function changeType(kind:string){
  const old=current!.value;
  const converted=kind==='string'?String(old):kind==='boolean'?old===true||old==='true'||old===1:
   Number.isFinite(Number(old))?Number(old):0;
  closeMenu();focusAfter.current=current!.name;
  submit(items.map((item,i)=>i===menu?{...item,value:converted}:item));
 }
 return <div ref={host} role="group" aria-label={t('调用参数')} className="formatted-field parameter-field">
  <div className="formatted-box" data-invalid={!!problem}>
   <div className="formatted-expression parameter-expression" onDragOver={event=>{
    if(drag.current!==null){event.preventDefault();event.dataTransfer.dropEffect='move';}
   }} onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node))setTarget(null);}}>
    {!rows.length&&<span className="parameter-empty">{t('无参数')}</span>}
    {!malformed&&rows.map(({name,value:v},i)=>{
     const editing=edit?.index===i,renaming=editing&&edit.part==='name',typing=editing&&edit.part==='value';
     const label=name||t('新参数');
     return <span key={name} className="format-piece parameter-pair" data-drop={target===i} style={menu===i?{anchorName:anchor}:undefined}
      onContextMenu={event=>{event.preventDefault();if(!error&&!edit?.adding){(document.activeElement as HTMLElement)?.blur();setMenu(i);}}}
      onDragOver={event=>{if(drag.current!==null){event.preventDefault();setTarget(i);}}}
      onDrop={event=>{
       if(drag.current===null)return;
       event.preventDefault();move(drag.current,i);drag.current=null;setTarget(null);
      }}>
      {renaming?<SegmentInput autoFocus aria-label={t('参数名')} data-editing="" value={edit.text}
       aria-invalid={!!error} onChange={event=>setEdit({...edit,text:event.target.value})}
       onKeyDown={keyDown} onBlur={()=>finish()}/>:
       <button type="button" className="parameter-name" tabIndex={-1} draggable={!error} aria-label={name}
        title={t('双击重命名，拖动排序，右键管理参数')} onDoubleClick={()=>begin(i)}
        onKeyDown={event=>{
         if(event.key==='Enter'||event.key==='F2'){event.preventDefault();begin(i);}
         if(event.altKey&&['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();move(i,i+(event.key==='ArrowLeft'?-1:1));}
        }}
        onDragStart={event=>{drag.current=i;event.dataTransfer.setData(dragType,name);event.dataTransfer.effectAllowed='move';}}
        onDragEnd={()=>{drag.current=null;setTarget(null);}}>{name}</button>}
      <span aria-hidden="true">:</span>
      <SegmentInput data-value-index={i} data-editing={typing?'':undefined} aria-label={label+' '+t('参数值')}
       title={t(types[typeof v as keyof typeof types])+' · '+t(literalHint)}
       value={typing?edit.text:parameterText(v)} readOnly={!!(error&&!typing)||!!edit?.adding} aria-invalid={typing&&!!error}
       onFocus={()=>{if(!error&&!edit?.adding){setMessage('');setEdit({index:i,part:'value',text:parameterText(v)});}}}
       onChange={event=>setEdit({index:i,part:'value',text:event.target.value})}
       onBlur={()=>{if(typing)finish();}} onKeyDown={event=>{
        if(event.key==='F2'&&!error){event.preventDefault();event.currentTarget.blur();begin(i);return;}
        keyDown(event);
       }}/>
      {i<rows.length-1&&<span aria-hidden="true">,</span>}
     </span>;
    })}
   </div>
   <button type="button" className="format-trigger" title={t('添加调用参数')} aria-label={t('添加调用参数')}
    disabled={!!malformed} onClick={()=>begin(items.length,true)}><Icon name="plus" size={16}/></button>
  </div>
  {problem&&<small className="format-error" role="alert">{t(problem)}</small>}
  {current&&<div ref={popup} className="format-menu parameter-menu" popover="auto" role="menu" aria-label={current.name}
    style={{positionAnchor:anchor}} onToggle={event=>{if(event.newState==='closed')setMenu(null);}}
    onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeMenu();}}}>
    <div className="format-caption">{current.name}</div>
    {Object.entries(types).map(([kind,text])=><button key={kind} type="button" role="menuitemradio"
      aria-checked={typeof current.value===kind} onClick={()=>changeType(kind)}>
      <span>{t(text)}</span>{typeof current.value===kind&&<Icon name="check" size={13}/>}</button>)}
    <button type="button" role="menuitem" onClick={()=>{closeMenu();begin(menu);}}>{t('重命名')}</button>
    <button type="button" role="menuitem" disabled={menu===0} onClick={()=>{closeMenu();move(menu,menu-1);}}>{t('上移参数')}</button>
    <button type="button" role="menuitem" disabled={menu===items.length-1} onClick={()=>{closeMenu();move(menu,menu+1);}}>{t('下移参数')}</button>
    <button type="button" role="menuitem" onClick={()=>{closeMenu();submit(items.filter((_,i)=>i!==menu));}}>{t('移除参数')}</button>
  </div>}
 </div>;
}
