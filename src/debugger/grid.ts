import type {Limits} from "./model";

// Grid lines and labels share a zero origin but have different spacing requirements.
export function axisGrid([min,max]:Limits, pixels:number, booleanAxis=false,labelSpacing=24, baseStep=5) {
  if (booleanAxis) {
    const values=[0,1].filter(v=>v>=min && v<=max);
    return {lines:values,labels:values};
  }
  const span=max-min;
  if (!Number.isFinite(span) || span<=0 || pixels<=0) return {lines:[],labels:[]};
  const minSpacing=span/pixels;
  function stepFor(pixels:number) {
    const units=Math.max(1,minSpacing*pixels/baseStep);
    const magnitude=10**Math.floor(Math.log10(units));
    const multiple=[1,2,5,10].find(n=>n*magnitude>=units) ?? 10;
    return baseStep*magnitude*multiple;
  }
  function multiples(step:number) {
    const first=Math.ceil(min/step), last=Math.floor(max/step);
    return Array.from({length:Math.max(0,last-first+1)},(_,i)=>(first+i)*step);
  }
  const step=stepFor(6);
  const lines=multiples(step);
  const labelStep=step*Math.ceil(stepFor(labelSpacing)/step);
  const labels=multiples(labelStep);
  return {lines,labels:labels.length ? labels : [min,max]};
}
