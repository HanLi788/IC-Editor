import {useLayoutEffect,useRef} from 'react';
import {t} from './i18n';
import {stepNumber} from './numericText.mjs';
import type {WheelTuning} from './WheelSettings';

const dwellMs=500, burstMs=400;
function adjusted(text:string,steps:number,{step,min,max,integer}:any){
 const result=Number(stepNumber(text,steps*step));
 if(!Number.isFinite(result))return text;
 const n=Math.min(max,Math.max(min,integer?Math.round(result):result));
 return Number.isInteger(n)&&!Number.isSafeInteger(n)?text:String(n);
}

function wheelAdjusted(text:string,steps:number,config:{min:number;max:number;step:number;integer:boolean;wheel?:WheelTuning}){
 const {min,max,step,integer,wheel}=config;
 if(!wheel)return adjusted(text,steps,config);
 const low=Math.max(min,wheel.min??min),high=Math.min(max,wheel.max??max);
 if(low>high)return text;
 const current=Number(text);
 // A value typed outside the tuning range can roll back toward it one step at a time.
 const bounds={min:Math.max(min,Math.min(low,current)),max:Math.min(max,Math.max(high,current))};
 return adjusted(text,steps,{...bounds,integer,step:wheel.step??step});
}

// Desktop wheels report ticks in pixels, lines or pages. Accumulate fractional
// trackpad travel and drop the old remainder when the user reverses direction.
function wheelTicks(event:WheelEvent){
 const delta=-event.deltaY;
 if(event.deltaMode===1)return delta/3;
 if(event.deltaMode===2)return delta;
 if(delta%120===0)return delta/120;
 return delta/100;
}
export default function NumberBox({value,applied=value,onValue,onPreview,onFinish,step=1,min=-Infinity,max=Infinity,integer=false,unit,wheel,...props}:any){
 const host=useRef<HTMLSpanElement>(null),input=useRef<HTMLInputElement>(null);
 const label=props['aria-label']||'',disabled=!!(props.disabled||props.readOnly);
 const config={applied,value,onValue,onPreview,onFinish,step,min,max,integer,wheel,disabled};
 const latest=useRef(config);latest.current=config;

 useLayoutEffect(()=>{
  const node=host.current!;
  let hovered=false,ready=false,remainder=0;
  let dwell:number|undefined,idle:number|undefined;
  let burst:{base:string,text:string}|null=null;
  function disarm(){
   window.clearTimeout(dwell);ready=false;remainder=0;delete node.dataset.wheel;
  }
  function eligible(){
   return hovered&&!latest.current.disabled&&!node.contains(document.activeElement)&&document.hasFocus();
  }
  function arm(){
   disarm();if(!eligible())return;
   node.dataset.wheel='waiting';
   for(const animation of node.getAnimations())if(animation instanceof CSSAnimation&&animation.animationName==='wheel-dwell')animation.currentTime=0;
   dwell=window.setTimeout(()=>{if(eligible()){ready=true;node.dataset.wheel='ready';}},dwellMs);
  }
  function finish(cancel=false){
   window.clearTimeout(idle);const edit=burst;burst=null;remainder=0;delete node.dataset.wheelEdit;
   if(!edit)return;
   const c=latest.current;
   if(String(c.applied)!==edit.base){c.onPreview?.(null);return;}
   if(cancel||edit.text===edit.base){c.onValue(edit.base);c.onPreview?.(null);}
   else return c.onFinish(edit.text);
  }
  function wheel(event:WheelEvent){
   if(!eligible()||!ready||event.ctrlKey||event.metaKey||Math.abs(event.deltaX)>Math.abs(event.deltaY)||!event.cancelable){
    if(hovered&&!ready)arm();
    return;
   }
   if(!event.deltaY)return;
   event.preventDefault();event.stopPropagation();
   const c=latest.current,base=String(c.applied);
   if(burst&&burst.base!==base)finish(true);
   const delta=wheelTicks(event);
   if(Math.sign(delta)!==Math.sign(remainder))remainder=0;
   remainder+=delta;const ticks=Math.trunc(remainder);remainder-=ticks;
   const previous=burst?.text??base;
   const next=wheelAdjusted(previous,ticks*(event.shiftKey?10:event.altKey&&!c.integer?0.1:1),c);
   if(ticks&&next!==previous){
    burst={base,text:next};node.dataset.wheelEdit='';c.onValue(next);c.onPreview?.(next);
   }
   window.clearTimeout(idle);idle=window.setTimeout(()=>finish(),burstMs);
  }
  function scroll(event:Event){
   if(event.target===document||(event.target instanceof Element&&event.target.contains(node))){finish();arm();}
  }
  function escape(event:KeyboardEvent){
   if(event.key==='Escape'&&burst){event.preventDefault();event.stopPropagation();finish(true);}
  }
  function enter(){
   if(hovered)return;
   hovered=true;arm();window.addEventListener('scroll',scroll,true);
   window.addEventListener('keydown',escape,true);window.addEventListener('blur',leave);
  }
  function leave(){
   hovered=false;disarm();finish();
   window.removeEventListener('scroll',scroll,true);window.removeEventListener('keydown',escape,true);window.removeEventListener('blur',leave);
  }
  function focus(){disarm();finish();}
  function flush(event:Event){(event as CustomEvent).detail.push(finish());}
  node.addEventListener('commit-wheel',flush);
  node.addEventListener('pointerenter',enter);node.addEventListener('pointerleave',leave);
  node.addEventListener('focusin',focus);node.addEventListener('focusout',arm);
  node.addEventListener('wheel',wheel,{passive:false});
  if(node.matches(':hover'))enter();
  return ()=>{
   window.clearTimeout(idle);if(burst)latest.current.onPreview?.(null);burst=null;leave();
   node.removeEventListener('commit-wheel',flush);node.removeEventListener('pointerenter',enter);node.removeEventListener('pointerleave',leave);
   node.removeEventListener('focusin',focus);node.removeEventListener('focusout',arm);node.removeEventListener('wheel',wheel);
  };
 },[label,disabled]);
 const move=(steps:number)=>onValue(adjusted(String(value),steps,config));
 const bounds=[min===Number.MIN_VALUE?'> 0':Number.isFinite(min)?'≥ '+min:'',Number.isFinite(max)?'≤ '+max:''].filter(Boolean).join(' · ');
 const hint=disabled?String(value):[t('悬停半秒后滚轮调值，点击输入'),bounds].filter(Boolean).join(' · ');
 return <span ref={host} className="number-box" title={hint}>
  <input {...props} ref={input} type="text" inputMode="decimal" value={value} onChange={e=>onValue(e.target.value)}
   onKeyDown={e=>{if(!disabled&&(e.key==='ArrowUp'||e.key==='ArrowDown')){e.preventDefault();move((e.key==='ArrowUp'?1:-1)*(e.shiftKey?10:e.altKey&&!integer?0.1:1));}}}/>
  {unit&&<span className="number-unit" aria-hidden="true">{unit}</span>}
  <span className="number-stepper">{[1,-1].map(d=><button key={d} type="button" disabled={disabled} aria-label={label+' '+t(d>0?'增加':'减少')} tabIndex={-1}
   onPointerDown={e=>{e.preventDefault();input.current?.focus();}} onClick={()=>move(d)}><span className={d>0?'step-up':'step-down'}/></button>)}</span>
 </span>;
}
