import type {Limits,SampleList} from "./model";

export const defaultWindowFrames=300;
export const minWindowFrames=2;

export function windowStart(start:number, count:number, available:number) {
  return Math.max(0,Math.min(Math.round(start),available-count));
}

export function zoomFrameCount(count:number, factor:number, available:number) {
  const scaled=count*factor;
  return Math.max(minWindowFrames,Math.min(Math.max(count,available),factor<1 ? Math.floor(scaled) : Math.ceil(scaled)));
}

export function frameAtTime(frames:SampleList<{time:number}>,start:number,end:number,time:number) {
  let first=start,last=end;
  while(first<last) {
    const middle=Math.floor((first+last)/2);
    if(frames.at(middle)!.time>=time) last=middle; else first=middle+1;
  }
  if(first<end && frames.at(first)!.time===time) return first;
  if(first===start || first===end) return undefined;
  const left=frames.at(first-1)!.time,right=frames.at(first)!.time;
  return first-1+(time-left)/(right-left);
}

export function timeBounds(first:number|undefined,last:number|undefined,visible:number,count:number):Limits {
  const start=first ?? 0;
  const elapsed=(last ?? start)-start;
  // Unused frame slots extend the right edge until the window fills.
  const step=elapsed>0 && visible>1 ? elapsed/(visible-1) : 1/60;
  return [start,start+Math.max(elapsed+step*Math.max(0,count-visible),.001)];
}
