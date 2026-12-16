import {createContext,useCallback,useContext,useLayoutEffect,useRef,useState,type PointerEvent,type ReactNode,type SyntheticEvent} from 'react';
import {createPortal} from 'react-dom';
import {WheelSettingsContext,type WheelSettings} from './WheelSettings';
import Icon,{IconButton} from './Icon';
import {filename} from './types';
import {t,useLanguage} from './i18n';
import {animateShelfTransfer,type ShelfTransfer} from './dialogShelfFlight';
import './dialogShelf.css';

const capacity=10;
type Kind='effect'|'sequence'|'text';
export type DialogTarget={workspace:string;system:'input'|'gameplay'|'post';path:string;trail?:string[];section?:string;pane?:string};
type Request={wheelSettings?:WheelSettings;id:string;title:string;kind:Kind;asset?:string;render:(close:()=>void)=>ReactNode};
type Entry=Request&{key:string;target:DialogTarget;slot?:number};
type Drag={key:string;pointer:number;x:number;y:number;over:boolean;slot?:number};
type Navigator=(target:DialogTarget)=>Promise<void>;

const Target=createContext<DialogTarget|null>(null);
export const DialogTargetProvider=Target.Provider;
const Current=createContext<{entry:Entry;active:boolean}|null>(null);
const Shelf=createContext<{
 entries:Entry[];expanded:boolean;setExpanded:(value:boolean)=>void;drag:Drag|null;
 error:string;restoring:boolean;transfer:ShelfTransfer|null;landedKey:string;nextSlot:number;
 launch:(target:DialogTarget,request:Request)=>void;park:(key:string,slot?:number)=>void;
 restore:(key:string)=>Promise<void>;discard:(key:string)=>void;
 startDrag:(key:string,event:PointerEvent<HTMLElement>)=>void;moveDrag:(event:PointerEvent<HTMLElement>)=>void;
 endDrag:(event:PointerEvent<HTMLElement>,cancel?:boolean)=>void;
 finishTransfer:(transfer:ShelfTransfer)=>void;
 register:(id:string,navigate:Navigator)=>()=>void;hasPending:(splitOnly?:boolean)=>boolean;discardSplitDrafts:()=>void;
}|null>(null);

export const useDialogShelf=()=>useContext(Shelf);
export function useShelfLaunch(){
 const shelf=useDialogShelf(),target=useContext(Target),wheel=useContext(WheelSettingsContext);
 return shelf&&target?(request:Request)=>shelf.launch(target,{...request,wheelSettings:wheel?.settings}):null;
}

export function DialogShelfProvider({children}:{children:ReactNode}){
 const [entries,setEntries]=useState<Entry[]>([]),[manuallyExpanded,setExpanded]=useState(false);
 const [drag,setDrag]=useState<Drag|null>(null),[error,setError]=useState(''),[restoring,setRestoring]=useState(false);
 const [transfer,setTransfer]=useState<ShelfTransfer|null>(null),[landedKey,setLandedKey]=useState('');
 const items=useRef(entries),dragging=useRef<Drag|null>(null),restoringKey=useRef('');
 const motion=useRef<ShelfTransfer|null>(null),landingTimer=useRef<number|undefined>(undefined);
 const navigators=useRef(new Map<string,Navigator>());
 const register=useCallback((id:string,navigate:Navigator)=>{
  navigators.current.set(id,navigate);
  return ()=>{if(navigators.current.get(id)===navigate)navigators.current.delete(id);};
 },[]);
 const hasPending=useCallback((splitOnly=false)=>items.current.some(item=>!splitOnly||!!item.target.pane),[]);
 function replace(next:Entry[]){
  items.current=next;
  setEntries(next);
 }
 function updateDrag(next:Drag|null){
  dragging.current=next;
  setDrag(next);
 }
 function updateTransfer(next:ShelfTransfer|null){
  motion.current=next;
  setTransfer(next);
 }
 const active=entries.some(item=>item.slot===undefined);
 const expanded=manuallyExpanded||active||!!transfer;
 const nextSlot=Array.from({length:capacity},(_,i)=>i).find(i=>!entries.some(item=>item.slot===i))??-1;
 useLayoutEffect(()=>()=>window.clearTimeout(landingTimer.current),[]);
 function close(key:string){
  replace(items.current.filter(item=>item.key!==key));
  if(dragging.current?.key===key)updateDrag(null);
  if(motion.current?.key===key)updateTransfer(null);
 }
 async function restore(key:string){
  if(motion.current||restoringKey.current||items.current.some(item=>item.slot===undefined))return;
  const item=items.current.find(entry=>entry.key===key);
  if(!item||item.slot===undefined)return;
  const navigate=navigators.current.get(item.target.pane||'main');
  if(!navigate){setError(t('无法恢复此弹窗的工作区'));return;}
  restoringKey.current=key;setRestoring(true);setError('');
  try{
   await navigate(item.target);
   if(!items.current.some(entry=>entry.key===key))return;
   updateTransfer({key,slot:item.slot,phase:'arrive'});
   replace(items.current.map(entry=>entry.key===key?{...entry,slot:undefined}:entry));
  }catch(reason){
   setError(String(reason instanceof Error?reason.message:reason).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,''));
  }finally{
   restoringKey.current='';setRestoring(false);
  }
 }
 function launch(target:DialogTarget,request:Request){
  if(motion.current||restoringKey.current||items.current.some(item=>item.slot===undefined))return;
  const key=JSON.stringify([target.workspace.toLowerCase(),target.system,target.pane,target.path,request.kind,request.id]);
  if(items.current.some(item=>item.key===key)){setExpanded(true);void restore(key);return;}
  setError('');
  replace([...items.current,{...request,target,key}]);
 }
 function park(key:string,slot?:number){
  if(motion.current||!items.current.some(item=>item.key===key&&item.slot===undefined))return;
  const target=slot??nextSlot;
  setExpanded(true);
  if(target<0){setError(t('晾衣区已满'));return;}
  if(items.current.some(item=>item.slot===target))return;
  updateDrag(null);
  setError('');
  updateTransfer({key,slot:target,phase:'fold'});
 }
 function finishTransfer(current:ShelfTransfer){
  if(motion.current!==current)return;
  const {key,slot,phase}=current;
  if(phase==='fold')updateTransfer({...current,phase:'depart'});
  else if(phase==='arrive')updateTransfer({...current,phase:'unfold'});
  else{
   if(phase==='depart'){
    replace(items.current.map(item=>item.key===key?{...item,slot}:item));
    window.clearTimeout(landingTimer.current);
    setLandedKey(key);
    landingTimer.current=window.setTimeout(()=>setLandedKey(''),180);
   }
   updateTransfer(null);
  }
 }
 function startDrag(key:string,event:PointerEvent<HTMLElement>){
  if(motion.current||event.button!==0||!event.isPrimary||(event.target as HTMLElement).closest('button,input,select,textarea,a'))return;
  event.preventDefault();
  event.currentTarget.setPointerCapture(event.pointerId);
  updateDrag({key,pointer:event.pointerId,x:event.clientX,y:event.clientY,over:false});
 }
 function dropTarget(event:PointerEvent<HTMLElement>){
  const dock=document.querySelector('.dialog-shelf[data-shelf-overlay=true]')??document.querySelector('.window-chrome > .dialog-shelf');
  if(!dock)return {over:false};
  const bounds=dock.getBoundingClientRect();
  const over=event.clientY>=bounds.top-20&&event.clientY<=bounds.bottom&&
   event.clientX>=bounds.left&&event.clientX<=bounds.right;
  const index=over?Array.from(dock.querySelectorAll('[data-shelf-slot]')).findIndex(slot=>{
   const box=slot.getBoundingClientRect();
   return event.clientX>=box.left&&event.clientX<=box.right;
  }):undefined;
  return {over,slot:index!==undefined&&index>=0&&!items.current.some(item=>item.slot===index)?index:undefined};
 }
 function moveDrag(event:PointerEvent<HTMLElement>){
  const active=dragging.current;
  if(!active||event.pointerId!==active.pointer)return;
  if(!active.over&&Math.hypot(event.clientX-active.x,event.clientY-active.y)<5)return;
  const {over,slot}=dropTarget(event);
  if(over!==active.over||slot!==active.slot)updateDrag({...active,over,slot});
 }
 function endDrag(event:PointerEvent<HTMLElement>,cancel=false){
  const active=dragging.current;
  if(!active||active.pointer!==event.pointerId)return;
  const {slot}=active.over&&!cancel?dropTarget(event):{slot:undefined};
  updateDrag(null);
  if(slot!==undefined)park(active.key,slot);
 }
 function discard(key:string){
  if(!motion.current&&!restoringKey.current&&window.confirm(t('丢弃此挂起弹窗的修改？')))close(key);
 }
 function discardSplitDrafts(){replace(items.current.filter(item=>!item.target.pane));}
 return <Shelf.Provider value={{entries,expanded,setExpanded,drag,error,restoring,transfer,landedKey,nextSlot,launch,park,restore,discard,startDrag,moveDrag,endDrag,finishTransfer,register,hasPending,discardSplitDrafts}}>
  {children}
  {createPortal(<Target.Provider value={null}>{entries.map(entry=><Current.Provider key={entry.key} value={{entry,active:entry.slot===undefined}}>
   <HostedContent entry={entry} close={close}/>
  </Current.Provider>)}</Target.Provider>,document.body)}
 </Shelf.Provider>;
}

// Keep a single mounted editor per entry while the shelf and workbench rerender.
function HostedContent({entry,close}:{entry:Entry;close:(key:string)=>void}){
 const [content]=useState(()=>entry.render(()=>close(entry.key)));
 const [settings,setSettings]=useState(entry.wheelSettings??{});
 useLayoutEffect(()=>window.cameraEditor.onEvent((event:any)=>{
  if(event.type==='wheel-settings')setSettings(event.payload);
 }),[]);
 const {workspace,system,path}=entry.target;
 return <WheelSettingsContext.Provider value={{settings,active:entry.slot===undefined,scope:[workspace.toLowerCase(),system,path,entry.kind,entry.id]}}>
  {content}
 </WheelSettingsContext.Provider>;
}

const kinds:Record<Kind,string>={effect:'接口绑定',sequence:'按键序列',text:'说明编辑'};

function PaperCaption({card,preview=false}:{card:Entry;preview?:boolean}){
 return <span className="shelf-paper-copy"><strong>{t(kinds[card.kind])}</strong><small>
  {preview?t('松手晾上'):filename(card.asset||card.target.path).replace(/\.[^.]+$/,'')}
 </small></span>;
}

export function DialogShelf({overlay=false}:{overlay?:boolean}){
 const shelf=useDialogShelf();
 useLanguage();
 if(!shelf)return null;
 const shown=overlay?shelf.drag?.over:shelf.expanded;
 if(overlay&&!shown)return null;
 const parked=shelf.entries.filter(entry=>entry.slot!==undefined);
 const moving=shelf.entries.find(entry=>entry.key===shelf.drag?.key);
 const active=shelf.entries.some(entry=>entry.slot===undefined);
 const notice=active&&shelf.nextSlot<0?t('晾衣区已满'):shelf.error;
 const restore=(key:string)=>void shelf.restore(key);
 return <div className="dialog-shelf" data-expanded={!!shown} data-shelf-overlay={overlay} aria-hidden={overlay||undefined}
  aria-label={t('晾衣区')}>
  {shown?<><div className="dialog-shelf-head">
   <strong>{t('晾衣区')}</strong>
   {notice&&<span className="dialog-shelf-notice" role="status">{notice}</span>}
   <span className="dialog-shelf-spacer"/>
   <span aria-label={t('已挂起的弹窗')}>{parked.length} / {capacity}</span>
   {!overlay&&<IconButton icon="up" label={t('收起晾衣区')} aria-expanded={true} onClick={()=>shelf.setExpanded(false)}/>}
  </div><div className="dialog-shelf-rail"/>
  <div className="dialog-shelf-rings">{Array.from({length:capacity},(_,slot)=>{
   const entry=parked.find(item=>item.slot===slot);
   const target=!!moving&&shelf.drag?.over&&shelf.drag.slot===slot&&!entry;
   const card=entry||(target?moving:undefined);
   const next=!shelf.drag&&active&&!entry&&(shelf.transfer?.slot??shelf.nextSlot)===slot;
   const landed=!!entry&&entry.key===shelf.landedKey;
   return <div className="dialog-shelf-slot" key={slot} data-shelf-slot={slot} data-target={target} data-next={next} data-landed={landed} data-occupied={!!entry}>
    <span className="dialog-shelf-ring" aria-hidden="true"/>
    <span className="dialog-shelf-anchor" aria-hidden="true"/>
    {target&&<span className="dialog-shelf-drop" aria-hidden="true"/>}
    {card&&<div className="shelf-paper" data-kind={card.kind}>
     <button type="button" className="shelf-paper-button" title={target?t('松手晾上'):card.title}
      aria-label={t('继续编辑')+' · '+card.title} disabled={target||overlay||shelf.restoring||!!shelf.transfer} onClick={()=>restore(card.key)}>
      <span className="shelf-paper-sheet" aria-hidden="true">
       <PaperCaption card={card} preview={target}/>
      </span>
     </button>
     {entry&&!overlay&&<>
      <IconButton className="shelf-discard" icon="close" label={t('丢弃挂起草稿')+' · '+entry.title} disabled={shelf.restoring||!!shelf.transfer} onClick={()=>shelf.discard(entry.key)}/>
      <span className="shelf-paper-tooltip"><strong>{entry.title}</strong><small>{filename(entry.asset||entry.target.path)}</small><span>{t('单击继续编辑')}</span></span>
     </>}
    </div>}
   </div>;
  })}</div></>:<button type="button" className="dialog-shelf-grip" aria-expanded={false}
   aria-label={t('展开晾衣区')} title={t('展开晾衣区')+(parked.length?' · '+parked.length:'')} onClick={()=>shelf.setExpanded(true)}>
   <span/>{parked.length>0&&<small>{parked.length}</small>}
  </button>}
 </div>;
}

export function ShelfHeading({children,className,disabled=false,actions}:{children:ReactNode;className?:string;disabled?:boolean;actions?:ReactNode}){
 const shelf=useDialogShelf(),current=useContext(Current);
 const key=current?.entry.key;
 return <header className={className} data-shelf-grab={!!key&&!disabled}
  onPointerDown={key&&!disabled?event=>shelf?.startDrag(key,event):undefined}
  onPointerMove={key?shelf?.moveDrag:undefined} onPointerUp={key?event=>shelf?.endDrag(event):undefined}
  onPointerCancel={key?event=>shelf?.endDrag(event,true):undefined}
  onLostPointerCapture={key?event=>shelf?.endDrag(event,true):undefined}>
  {children}
  {key&&<IconButton type="button" className="shelf-park" icon="pin" label={t('晾上弹窗')}
   disabled={disabled||shelf?.nextSlot===-1}
   title={t(shelf?.nextSlot===-1?'晾衣区已满':'晾上弹窗')} onClick={()=>shelf?.park(key)}/>}
  {actions}
 </header>;
}

export function ShelfDialogWindow({label,className,onCancel,children}:{label:string;className:string;onCancel:()=>void;children:ReactNode}){
 const current=useContext(Current),active=current?.active??true;
 const shelf=useDialogShelf(),transfer=shelf?.transfer?.key===current?.entry.key?shelf?.transfer:null;
 const phase=transfer?.phase, flying=phase==='depart'||phase==='arrive';
 const node=useRef<HTMLDialogElement>(null),flight=useRef<HTMLDivElement>(null);
 const lastFocus=useRef<HTMLElement|null>(null),opener=useRef(document.activeElement);
 useLayoutEffect(()=>{
  const dialog=node.current!;
  if(active){
   if(!dialog.open)dialog.showModal();
  }else if(dialog.open){
   dialog.close();
  }
 },[active]);
 useLayoutEffect(()=>{
  if(!transfer||!active)return;
  const animation=animateShelfTransfer(node.current!,flight.current,transfer);
  const finish=()=>shelf?.finishTransfer(transfer);
  if(animation)void animation.finished.then(finish,()=>{});
  else queueMicrotask(finish);
  return ()=>animation?.cancel();
 },[active,transfer]);
 useLayoutEffect(()=>{
  if(active&&!transfer)lastFocus.current?.focus({preventScroll:true});
 },[active,transfer]);
 useLayoutEffect(()=>{
  const dialog=node.current!;
  return ()=>{
   const wasOpen=dialog.open;
   if(wasOpen)dialog.close();
   if(wasOpen&&opener.current instanceof HTMLElement&&opener.current.isConnected)opener.current.focus({preventScroll:true});
  };
 },[]);
 const blockInput=transfer?(event:SyntheticEvent)=>{event.preventDefault();event.stopPropagation();}:undefined;
 return <dialog ref={node} className={className} aria-label={label} data-shelf-draft={current?true:undefined}
  data-shelf-motion={phase} aria-busy={transfer?true:undefined}
  onPointerDownCapture={blockInput} onClickCapture={blockInput} onKeyDownCapture={blockInput}
  onFocusCapture={event=>{
   const target=event.target;
   if(!transfer&&target instanceof HTMLElement&&!target.closest('.shelf-park'))lastFocus.current=target;
  }}
  onCancel={event=>{event.preventDefault();if(!transfer)onCancel();}} onKeyDown={event=>{if(event.key==='Escape')event.stopPropagation();}}>
  {children}
  {current?.active&&<DialogShelf overlay/>}
  {(phase==='fold'||phase==='unfold')&&<canvas className="shelf-fold-creases" width={640} height={400} aria-hidden="true"/>}
  {flying&&current&&<div ref={flight} className="shelf-flight" data-kind={current.entry.kind} data-direction={phase==='depart'?'out':'in'} aria-hidden="true">
   <span className="shelf-flight-trail"/><span className="shelf-flight-fiber"/><span className="shelf-flight-fiber"/>
   <canvas className="shelf-flight-ball" width={112} height={112}/>
   <span className="shelf-paper-sheet shelf-flight-paper"><PaperCaption card={current.entry}/></span>
  </div>}
 </dialog>;
}
