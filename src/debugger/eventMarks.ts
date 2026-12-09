import type {GameEvent} from "./model";

export const eventColor = "#ff5f66";
type EventMark = {x:number;time:number;label:string};

export function eventMarks(events:GameEvent[],start:number,end:number,project:(time:number)=>number):EventMark[] {
  const counts = new Map<number,{time:number;names:Map<string,number>}>();
  for (const event of events) {
    if (event.Time < start || event.Time > end) continue;
    const x = Math.round(project(event.Time));
    let mark = counts.get(x);
    if (!mark) counts.set(x,mark={time:event.Time,names:new Map()});
    mark.names.set(event.Name,(mark.names.get(event.Name) ?? 0)+1);
  }
  return [...counts].map(([x,{time,names}])=>({x,time,label:[...names].map(([name,count])=>
    count===1 ? name : `${name} ×${count}`).join("\n")}));
}

export function eventAt(marks:EventMark[],position:number) {
  let nearest:EventMark|undefined, distance=5;
  for(const mark of marks) {
    const d=Math.abs(mark.x-position);
    if(d<distance) {distance=d;nearest=mark;}
  }
  return nearest;
}
