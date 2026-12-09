import {tt} from '../i18n';
import {useRef} from "react";

export type Cursor="A"|"B";

export default function CursorHandle({mark,position,before,move,step}:{mark:Cursor;position:number;before:boolean;
  move:(clientX:number)=>void;step:(delta:number)=>void}) {
  const drag=useRef<{pointer:number;offset:number}|undefined>(undefined);
  return <button className={`cursor-handle cursor-${mark.toLowerCase()}`} data-before={before} type="button" aria-label={tt`拖动游标 ${mark}`}
    style={{left:position}} onPointerDown={e=>{
      if(e.button!==0) return;
      const parent=e.currentTarget.parentElement!.getBoundingClientRect();
      drag.current={pointer:e.pointerId,offset:e.clientX-parent.left-position};
      e.currentTarget.setPointerCapture(e.pointerId);
    }} onPointerMove={e=>{
      const current=drag.current;
      if(current?.pointer===e.pointerId && (e.buttons&1)!==0) move(e.clientX-current.offset);
    }} onLostPointerCapture={()=>{drag.current=undefined;}} onKeyDown={e=>{
      if(e.key!=="ArrowLeft" && e.key!=="ArrowRight") return;
      e.preventDefault();
      step(e.key==="ArrowLeft"?-1:1);
    }}>{mark}</button>;
}
