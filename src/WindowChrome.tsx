import {useEffect,useRef,useState} from 'react';
import type {KeyboardEvent as ReactKeyEvent,ReactNode} from 'react';
import Icon from './Icon';
import {t,useLanguage} from './i18n';
import {useEditorTheme} from './editorTheme';
import themes from '../electron/editor-themes.json';
import {DialogShelf} from './DialogShelf';

export type MenuEntry={
 id:string;label?:string;type?:string;checked?:boolean;enabled?:boolean;role?:string;
 shortcut?:string;command?:string;children?:MenuEntry[];
};

function available(items:MenuEntry[]){return items.filter(item=>item.type!=='separator'&&item.enabled!==false);}
function adjacent(items:MenuEntry[],item:MenuEntry,step:number){
 return items[(items.indexOf(item)+step+items.length)%items.length];
}

export default function WindowChrome({title,menu,disabled,onError,onHome,actions}:{
 actions?:ReactNode;onHome?:()=>void;title:string;menu:MenuEntry[];disabled:boolean;onError:(error:unknown)=>void;
}){
 const language=useLanguage(),theme=themes[useEditorTheme() as keyof typeof themes];
 const [opened,setOpened]=useState('');
 const bar=useRef<HTMLDivElement>(null),previousFocus=useRef<HTMLElement|null>(null);
 function rememberFocus(){
  if(!bar.current?.contains(document.activeElement))previousFocus.current=document.activeElement as HTMLElement;
 }
 function focusItem(id:string){requestAnimationFrame(()=>bar.current?.querySelector<HTMLElement>(`[data-menu-id="${id}"]`)?.focus());}
 function close(restore=false){
  setOpened('');
  if(restore){
   if(previousFocus.current?.isConnected)previousFocus.current.focus({preventScroll:true});
   if(bar.current?.contains(document.activeElement))(document.activeElement as HTMLElement).blur();
  }
 }
 function run(item:MenuEntry){
  close(true);
  window.cameraEditor.menuAction(item.id).catch(onError);
 }
 function expand(item:MenuEntry,last=false){
  setOpened(item.id);
  const list=available(item.children||[]);
  if(list.length)focusItem(list[last?list.length-1:0].id);
 }
 function navigate(e:ReactKeyEvent,item:MenuEntry,siblings:MenuEntry[]){
  const top=!item.id.includes('.'),parent=item.id.slice(0,item.id.lastIndexOf('.'));
  const root=menu[Number(item.id.split('.')[0])],items=available(siblings);
  switch(e.key){
   case 'ArrowLeft':case 'ArrowRight':{
    const step=e.key==='ArrowRight'?1:-1;
    if(!top&&step===1&&item.children)expand(item);
    else if(!top&&step===-1&&parent.includes('.')){setOpened(root.id);focusItem(parent);}
    else{const next=adjacent(menu,root,step);if(opened)expand(next);else focusItem(next.id);}
    break;
   }
   case 'ArrowDown':case 'ArrowUp':
    if(top)expand(item,e.key==='ArrowUp');
    else focusItem(adjacent(items,item,e.key==='ArrowDown'?1:-1).id);
    break;
   case 'Home':case 'End':focusItem(items[e.key==='End'?items.length-1:0].id);break;
   case 'Escape':
    if(parent.includes('.')){setOpened(root.id);focusItem(parent);}
    else close(true);
    break;
   case 'Tab':close();return;
   default:return;
  }
  e.preventDefault();e.stopPropagation();
 }
 useEffect(()=>{
  if(!menu.length||disabled){setOpened('');return;}
  const outside=(e:PointerEvent)=>{if(!bar.current?.contains(e.target as Node))close();};
  const blur=()=>close();
  const entries=menu.flatMap(item=>item.children||[]);
  let altOnly=false;
  function toggleFocus(){
   if(bar.current?.contains(document.activeElement))close(true);
   else{rememberFocus();focusItem(menu[0].id);}
  }
  const down=(e:KeyboardEvent)=>{
   altOnly=e.key==='Alt'&&!e.repeat;
   if(e.defaultPrevented||e.isComposing)return;
   if(e.key==='F10'&&!e.shiftKey){e.preventDefault();if(!e.repeat)toggleFocus();return;}
   const shortcut=[e.ctrlKey||e.metaKey?'Ctrl':'',e.altKey?'Alt':'',e.shiftKey?'Shift':'',e.key.toUpperCase()].filter(Boolean).join('+');
   const item=entries.find(entry=>entry.shortcut===shortcut);
   if(!item||item.enabled===false||['cut','copy','paste','selectAll'].includes(item.role||''))return;
   e.preventDefault();
   if(!e.repeat){if(bar.current?.contains(document.activeElement))close(true);window.cameraEditor.menuAction(item.id).catch(onError);}
  };
  const up=(e:KeyboardEvent)=>{if(e.key==='Alt'&&altOnly){e.preventDefault();toggleFocus();}altOnly=false;};
  document.addEventListener('pointerdown',outside);window.addEventListener('blur',blur);
  window.addEventListener('keydown',down);window.addEventListener('keyup',up);
  return ()=>{document.removeEventListener('pointerdown',outside);window.removeEventListener('blur',blur);
   window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);};
 },[menu,disabled,onError]);
 function popup(parent:MenuEntry){
  const items=parent.children!;
  return <div role="menu" aria-label={parent.label} className="chrome-popup">{items.map(item=>{
   if(item.type==='separator')return <div key={item.id} role="separator" className="chrome-divider"/>;
   const choice=item.type==='radio'||item.type==='checkbox',expanded=opened===item.id;
   return <div key={item.id} className="chrome-row" onPointerEnter={()=>setOpened(item.children?item.id:parent.id)}>
    <button data-menu-id={item.id} role={choice?'menuitem'+item.type:'menuitem'} tabIndex={-1}
     disabled={item.enabled===false} aria-checked={choice?!!item.checked:undefined}
     aria-haspopup={item.children?'menu':undefined} aria-expanded={item.children?expanded:undefined}
     onKeyDown={e=>navigate(e,item,items)} onFocus={()=>setOpened(parent.id)} onClick={()=>item.children?expand(item):run(item)}>
     <span aria-hidden="true">{item.checked?(item.type==='radio'?'●':'✓'):''}</span>
     {item.label}<kbd aria-hidden="true">{item.children?'›':item.shortcut}</kbd>
    </button>{expanded&&item.children&&popup(item)}
   </div>;
  })}</div>;
 }
 return <div className="window-chrome">
  <div className="window-title"><Icon name="camera" size={15}/><span>{title}</span>
   {theme&&'illustrated' in theme&&theme.illustrated&&<small className="window-theme">{theme[language]}</small>}
  </div>
  <DialogShelf/>
  {!!menu.length&&<div className="chrome-menu-strip"><div ref={bar} className="chrome-menubar" role="menubar" onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget))close();}}>
   {onHome&&<button className="chrome-home" aria-label={t('返回首页')} title={t('返回首页')} disabled={disabled} onClick={()=>{close();onHome();}}><Icon name="home"/></button>}
   {menu.map((item,index)=>{
    const expanded=opened.split('.')[0]===item.id;
    return <div className="chrome-root" key={item.id} onPointerEnter={()=>{if(opened&&!expanded)setOpened(item.id);}}>
     <button data-menu-id={item.id} role="menuitem" tabIndex={index===0?0:-1} disabled={disabled}
      aria-haspopup="menu" aria-expanded={expanded} onPointerDown={rememberFocus}
      onKeyDown={e=>navigate(e,item,menu)} onClick={()=>expanded?close(true):expand(item)}>{item.label}</button>
     {expanded&&popup(item)}
    </div>;
   })}
  </div>{actions}</div>}
 </div>;
}
