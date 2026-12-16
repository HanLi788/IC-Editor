import {useId,useLayoutEffect,useRef,useState} from 'react';
import Icon from './Icon';
import {t} from './i18n';
import SegmentInput from './SegmentInput';

type Term={left:string;right:string;values:string[];join:string};
type Option={key:string;label:string;sample:string;selected?:boolean;disabled?:boolean};
type Format={
 separator:string;delimiter:string;
 read:(value:string)=>Term[];write:(terms:Term[])=>string;
 accepts:(text:string)=>boolean;paste:(value:string)=>string;validate:(value:string)=>string;
 options:(terms:Term[],index:number)=>Option[];
 apply:(terms:Term[],index:number,slot:number,key:string)=>{terms:Term[];index:number;slot:number};
};
type Props={
 id?:string;label:string;value:string;format:Format;onChange:(text:string)=>void;
 onCommit?:()=>void;error?:string;
};
const letter=(i:number)=>i<26?String.fromCharCode(97+i):String(i+1);

// Punctuation is ordinary DOM text. Only the slots can receive edits, including
// IME, drag/drop and clipboard input. The owner supplies the expression grammar.
export default function FormattedInputBox({id,label,format,value,onChange,onCommit,error}:Props){
 const key=useId(),menuId=key+'-formats',anchor='--formats-'+key.replace(/[^a-z0-9_-]/gi,'_');
 const box=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement>(null);
 const original=useRef<string|null>(null),restore=useRef(false);
 const [active,setActive]=useState([0,0]),[pasteError,setPasteError]=useState(''),[open,setOpen]=useState(false);
 const [focus,setFocus]=useState<number[]|null>(null);
 const terms=format.read(value);
 const index=Math.min(active[0],terms.length-1),slot=Math.min(active[1],terms[index].values.length-1);
 const options=format.options(terms,index);
 const problem=pasteError||error||format.validate(value);
 const caption=label+' '+t('格式预设');
 function select(i:number,j:number){
  const input=box.current?.querySelector<HTMLInputElement>('[data-slot="'+i+'-'+j+'"]');
  input?.focus();input?.select();
 }
 useLayoutEffect(()=>{if(focus){select(focus[0],focus[1]);setFocus(null);}},[focus]);
 function change(text:string){
  setPasteError('');onChange(text);
 }
 function update(i:number,j:number,text:string){
  if(!format.accepts(text))return;
  terms[i].values[j]=text;
  change(format.write(terms));
 }
 function choose(action:string){
  const result=format.apply(terms,index,slot,action);
  menu.current?.hidePopover();
  change(format.write(result.terms));
  setFocus([result.index,result.slot]);
 }
 return <div className="formatted-field" role="group" aria-label={label} ref={box}
  onFocusCapture={()=>{original.current??=value;}}
  onBlurCapture={event=>{
   if(event.currentTarget.contains(event.relatedTarget as Node))return;
   if(menu.current?.matches(':popover-open')){
    if(!event.relatedTarget)return;
    menu.current.hidePopover();
   }
   original.current=null;setPasteError('');
   if(!restore.current)onCommit?.();
  }}
  onKeyDown={event=>{
   if(event.nativeEvent.isComposing||menu.current?.matches(':popover-open'))return;
   if(event.key==='Escape'||event.key==='Enter'&&event.target instanceof HTMLInputElement){
    event.stopPropagation();event.preventDefault();
    restore.current=event.key==='Escape';
    if(restore.current&&original.current!==null)change(original.current);
    (event.target as HTMLElement).blur();restore.current=false;
   }
  }}>
  <div className="formatted-box" data-invalid={!!problem}>
   <div className="formatted-expression" title={value} onMouseDown={event=>{
    if(event.button!==0||event.target instanceof HTMLInputElement)return;
    event.preventDefault();
    let nearest:HTMLInputElement|undefined,distance=Infinity;
    for(const input of event.currentTarget.querySelectorAll('input')){
     const rect=input.getBoundingClientRect();
     const dx=Math.max(rect.left-event.clientX,event.clientX-rect.right,0);
     const dy=Math.max(rect.top-event.clientY,event.clientY-rect.bottom,0);
     if(dx+dy*3<distance){nearest=input;distance=dx+dy*3;}
    }
    nearest?.focus();nearest?.select();
   }}>
    {terms.map((term,i)=><span key={i} className="format-term" data-current={terms.length>1&&i===index}>
     {i>0&&<span className="format-join" aria-hidden="true">{format.separator}</span>}
     {term.values.map((text,j)=><span className="format-piece" key={j}>
      {!j&&<span aria-hidden="true">{term.left}</span>}
      <SegmentInput id={i===0&&j===0?id:undefined} data-slot={i+'-'+j} inputMode="decimal" value={text} aria-label={label+' '+(i+1)+'.'+letter(j)} placeholder={letter(j)}
       aria-invalid={!!problem} aria-describedby={problem?key+'-error':undefined}
       onFocus={()=>setActive([i,j])}
       onChange={event=>update(i,j,event.currentTarget.value)}
       onPaste={event=>{
        const raw=event.clipboardData.getData('text/plain').trim();
        event.preventDefault();
        if(!raw)return;
        if(format.accepts(raw)){
         const {selectionStart,selectionEnd}=event.currentTarget;
         const start=selectionStart??0;
         update(i,j,text.slice(0,start)+raw+text.slice(selectionEnd??text.length));
         return;
        }
        try{change(format.paste(raw));setFocus([0,0]);}
        catch(reason){setPasteError((reason as Error).message);}
       }}
       onCopy={event=>{
        const input=event.currentTarget;
        if(input.selectionStart===input.selectionEnd){event.preventDefault();event.clipboardData.setData('text/plain',value);}
       }}/>
      <span aria-hidden="true">{j===term.values.length-1?term.right:format.delimiter}</span>
     </span>)}
    </span>)}
   </div>
   <button type="button" ref={trigger} title={caption} className="format-trigger" aria-label={caption}
    aria-expanded={open} aria-controls={menuId} aria-haspopup="menu" popoverTarget={menuId} style={{anchorName:anchor}}>
    <Icon name="books" size={15}/>
   </button>
  </div>
  <div id={menuId} ref={menu} popover="auto" className="format-menu" role="menu" aria-label={caption}
   style={{positionAnchor:anchor}}
   onToggle={event=>{
    const shown=event.newState==='open';setOpen(shown);
    if(shown)(menu.current?.querySelector<HTMLButtonElement>('[aria-checked=true]')??menu.current?.querySelector('button'))?.focus();
   }}
   onKeyDown={event=>{
    const keys=['ArrowDown','ArrowUp','Home','End','Escape'];
    if(!keys.includes(event.key))return;
    event.stopPropagation();event.preventDefault();
    if(event.key==='Escape'){menu.current?.hidePopover();trigger.current?.focus();return;}
    const buttons=[...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled')];
    const pos=buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:(pos+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;
    buttons[next]?.focus();
   }}>
   {terms.length>1&&<div className="format-caption">{label} · {index+1} / {terms.length}</div>}
   {options.map(option=><button type="button" key={option.key} disabled={option.disabled}
    role={option.selected===undefined?'menuitem':'menuitemradio'} aria-checked={option.selected}
    aria-label={t(option.label)} onClick={()=>choose(option.key)}>
    <span className="format-sample">{option.sample}</span><span>{t(option.label)}</span>
    {option.selected&&<Icon name="check" size={13}/>}
   </button>)}
  </div>
  {problem&&<small id={key+'-error'} role="alert" className="format-error">{t(problem)}</small>}
 </div>;
}
