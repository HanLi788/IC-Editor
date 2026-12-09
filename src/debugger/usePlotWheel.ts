import {useLayoutEffect,useRef,type RefObject} from "react";

export function usePlotWheel(target:RefObject<Element|null>, zoom:(event:WheelEvent)=>boolean) {
  const latest=useRef(zoom);
  useLayoutEffect(()=>{latest.current=zoom;},[zoom]);
  useLayoutEffect(()=>{
    const element=target.current;
    if(!element) return;
    // React delegates wheel events as passive. Consume only gestures inside the plot.
    const wheel=(event:Event)=>{
      const gesture=event as WheelEvent;
      if(Number.isFinite(gesture.deltaY) && gesture.deltaY!==0 && latest.current(gesture)) gesture.preventDefault();
    };
    element.addEventListener("wheel",wheel,{passive:false});
    return ()=>element.removeEventListener("wheel",wheel);
  },[target]);
}
