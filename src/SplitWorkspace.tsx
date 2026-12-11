import {useEffect,useRef,useState,type ReactNode,type CSSProperties,type PointerEvent} from 'react';
import Icon,{IconButton} from './Icon';
import {systems,type HomeSystem} from './HomeScreen';
import {t} from './i18n';
import './splitWorkspace.css';

type PaneStartup={preparing:boolean;onInitialized:(id:HomeSystem,error?:string)=>void};
export type PaneControls=PaneStartup&{id:HomeSystem;active:boolean;expanded:boolean;focus:()=>void;toggle:()=>void;reset:()=>void;home:()=>void;root:string};
type ResizeAxis='width'|'height'|'both';
const clampPercent=(value:number)=>Math.max(20,Math.min(80,value));
export default function SplitWorkspace({modules,root,home,render,preparing,onInitialized}:PaneStartup&{modules:HomeSystem[];root:string;home:()=>void;render:(pane:PaneControls)=>ReactNode}){
 const [focus,setFocus]=useState(modules[0]),[expanded,setExpanded]=useState(false);
 const grid=useRef<HTMLElement>(null),initial=modules.length===2?60:50;
 const [width,setWidth]=useState(initial),[height,setHeight]=useState(50);
 const drag=useRef<{pointer:number;x:number;y:number;width:number;height:number}|null>(null);
 useEffect(()=>window.cameraEditor.onEvent((event:any)=>{if(event.type==='split-focus'&&modules.includes(event.payload))setFocus(event.payload);}),[modules]);
 function dragHandlers(axis:ResizeAxis){
  return {
   onPointerDown(e:PointerEvent<HTMLDivElement>){
    if(!e.isPrimary||e.button!==0)return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current={pointer:e.pointerId,x:e.clientX,y:e.clientY,width,height};
   },
   onPointerMove(e:PointerEvent<HTMLDivElement>){
    const start=drag.current,rect=grid.current?.getBoundingClientRect();
    if(!start||!rect||!e.currentTarget.hasPointerCapture(e.pointerId)||start.pointer!==e.pointerId)return;
    if(axis!=='height')setWidth(clampPercent(start.width+100*(e.clientX-start.x)/rect.width));
    if(axis!=='width')setHeight(clampPercent(start.height+100*(e.clientY-start.y)/rect.height));
   },
   onLostPointerCapture(e:PointerEvent<HTMLDivElement>){if(drag.current?.pointer===e.pointerId)drag.current=null;},
  };
 }
 function divider(vertical:boolean){
  const value=vertical?width:height,set=vertical?setWidth:setHeight;
  return <div className={'split-grip '+(vertical?'vertical':'horizontal')} role="separator" aria-label={t(vertical?'调整面板宽度':'调整面板高度')}
   aria-orientation={vertical?'vertical':'horizontal'} aria-valuenow={Math.round(value)} aria-valuemin={20} aria-valuemax={80} tabIndex={0}
   {...dragHandlers(vertical?'width':'height')}
   onKeyDown={e=>{const keys=vertical?['ArrowLeft','ArrowRight']:['ArrowUp','ArrowDown'];if(keys.includes(e.key)){e.preventDefault();set(clampPercent(value+(e.key===keys[0]?-2:2)));}}}/>;
 }
 return <main className="split-workspace" ref={grid} inert={preparing} aria-hidden={preparing||undefined} aria-label={t('分屏协作')} data-count={modules.length} data-expanded={expanded}
  style={{'--split-x':width+'%','--split-y':height+'%'} as CSSProperties}>
  {modules.map((id,index)=>{
   const module=systems.find(s=>s.id===id)!,active=id===focus;
   const toggle=()=>{setFocus(id);setExpanded(current=>!current);};
   return <section key={id} className="split-pane" data-pane={id} data-active={active} data-position={index} aria-label={t(module.title)}
    hidden={expanded&&!active} onPointerDownCapture={()=>setFocus(id)} onFocusCapture={()=>setFocus(id)}>
    <header className="split-pane-heading"><Icon name={module.icon}/><b>{t(module.title)}</b>
     <IconButton icon={expanded?'fullscreenExit':'fullscreenEnter'} label={t(expanded?'还原面板':'放大面板')} title={t(expanded?'还原面板':'放大面板')+' (F11)'} onClick={toggle}/></header>
    {render({id,active,expanded,focus:()=>setFocus(id),toggle,reset:()=>{setWidth(initial);setHeight(50);setExpanded(false);},home,root,preparing,onInitialized})}
   </section>;
  })}
  {!expanded&&<>
   {divider(true)}{modules.length>2&&divider(false)}
   <div className="split-handle" aria-hidden="true" title={t(modules.length===2?'调整面板宽度':'调整面板大小')} {...dragHandlers(modules.length===2?'width':'both')}/>
  </>}
  <div className="split-corners" aria-hidden="true"><i/><i/><i/><i/></div>
 </main>;
}
