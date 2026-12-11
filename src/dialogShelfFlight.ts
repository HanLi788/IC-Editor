import {paintCrumpledPaper,paintPaperCreases} from './dialogShelfPaper';

export type ShelfTransfer={key:string;slot:number;phase:'fold'|'depart'|'arrive'|'unfold'};

const dialogDuration=155;
const pathDuration=210;
const cardDuration=95;
const sheet='polygon(0 0,21% 0,30% 0,46% 0,66% 0,100% 0,100% 24%,100% 38%,100% 48%,100% 61%,100% 100%,65% 100%,47% 100%,34% 100%,0 100%,0 73%,0 60%,0 48%,0 34%)';
const crumpled='polygon(4% 20%,21% 9%,30% 12%,46% 0,66% 13%,91% 8%,92% 24%,100% 38%,90% 48%,97% 61%,82% 85%,65% 86%,47% 100%,34% 89%,14% 91%,16% 73%,0% 60%,9% 48%,1% 34%)';

function center(element:Element){
 const {x,y,width,height}=element.getBoundingClientRect();
 return {x:x+width/2,y:y+height/2};
}

export function animateShelfTransfer(dialog:HTMLDialogElement,flight:HTMLElement|null,transfer:ShelfTransfer){
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 const {phase,slot}=transfer;
 if(phase==='fold'||phase==='unfold'){
  const direction=phase==='fold'?'normal':'reverse';
  if(reduced)return dialog.animate([{opacity:1},{opacity:0}],{duration:75,direction,fill:'both'});
  const texture=dialog.querySelector<HTMLCanvasElement>('.shelf-fold-creases');
  if(texture){
   paintPaperCreases(texture);
   texture.style.setProperty('--dialog-fold-time',`${dialogDuration}ms`);
  }
  const width=dialog.offsetWidth||1,height=dialog.offsetHeight||1;
  return dialog.animate([
   {offset:0,opacity:1,transform:'scale(1)',clipPath:sheet},
   {offset:.48,opacity:1,transform:'rotate(-5deg) scale(.49,.56)',clipPath:crumpled},
   {offset:.79,opacity:.93,transform:`rotate(-10deg) scale(${96/width},${82/height})`,clipPath:crumpled},
   {offset:1,opacity:0,transform:`rotate(-14deg) scale(${42/width},${42/height})`,clipPath:crumpled},
  ],{duration:dialogDuration,direction,easing:'cubic-bezier(.35,.04,.53,1)',fill:'both'});
 }
 if(reduced||!flight)return;
 const dockSlot=document.querySelector<HTMLElement>(`.window-chrome > .dialog-shelf [data-shelf-slot="${slot}"]`);
 const anchor=dockSlot?.querySelector('.dialog-shelf-anchor');
 if(!dockSlot||!anchor)return;
 const ball=flight.querySelector<HTMLCanvasElement>('.shelf-flight-ball');
 if(ball)paintCrumpledPaper(ball);
 const frame=center(dialog),hanger=center(anchor),outgoing=phase==='depart';
 const [from,to]=outgoing?[frame,hanger]:[hanger,frame];
 const bend=Math.min(88,Math.abs(to.y-from.y)*.3+36);
 const control={x:(from.x+to.x)/2,y:Math.max(12,(from.y+to.y)/2-bend)};
 const [tangentStart,tangentEnd]=outgoing?[control,to]:[from,control];
 flight.style.offsetPath=`path("M ${from.x} ${from.y} Q ${control.x} ${control.y} ${to.x} ${to.y}")`;
 flight.style.setProperty('--paper-tilt',`${-Math.atan2(tangentEnd.y-tangentStart.y,tangentEnd.x-tangentStart.x)}rad`);
 flight.style.setProperty('--flight-slot-width',`${dockSlot.clientWidth}px`);
 flight.style.setProperty('--flight-path-time',`${pathDuration}ms`);
 flight.style.setProperty('--flight-fold-time',`${cardDuration}ms`);
 flight.style.setProperty('--flight-start-delay',`${outgoing?0:cardDuration}ms`);
 const duration=pathDuration+cardDuration, start={offsetDistance:'0%',opacity:1}, end={offsetDistance:'100%',opacity:1}, easing='cubic-bezier(.32,.08,.32,1)';
 const frames=outgoing?[{...start,offset:0,easing},{...end,offset:pathDuration/duration},{...end,offset:1}]:[
  {...start,offset:0},{...start,offset:cardDuration/duration,easing},{...end,offset:1},
 ];
 return flight.animate(frames,{duration,fill:'both'});
}
