import {useRef,type PointerEvent} from "react";

export function usePlotPan<T extends Element>(onPan:(first:number)=>void, enabled:boolean) {
  const drag=useRef<{id:number;x:number;framesPerPixel:number;first:number;last:number}|undefined>(undefined);
  return {
    begin(event:PointerEvent<T>,first:number,frames:number,width:number) {
      if(!enabled || event.button!==2 || width<=0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current={id:event.pointerId,x:event.clientX,framesPerPixel:frames/width,first,last:first};
    },
    move(event:PointerEvent<T>) {
      const current=drag.current;
      if(!current || current.id!==event.pointerId || (event.buttons&2)===0) return false;
      const next=current.first+Math.round((current.x-event.clientX)*current.framesPerPixel);
      if(next!==current.last) onPan(next);
      current.last=next;
      return true;
    },
    end(event:PointerEvent<T>) {
      if(drag.current?.id===event.pointerId) drag.current=undefined;
    },
  };
}
