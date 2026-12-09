import type {Call, Frame, Limits, Row, Schema} from "./model";

export type Source = {call: Call; id: string; schema?: Schema};
export type Point = {frame: Frame; x: number; y: number; start: boolean};

export function sampleRow(frame: Frame | undefined, source?: Source): Row | undefined {
  if (!frame || !source || !source.id) return;
  const {call, id} = source;
  if (call.Session && call.Session !== frame.session) return;
  let row: Row | undefined;
  for (const item of frame.rows) {
    if (item.Id !== id || (call.ObjectId != null && item.ObjectId !== call.ObjectId)) continue;
    if (row) return; // A wildcard needs a unique supplier for a single coordinate.
    row = item;
  }
  if (!row || !call.field) return row;
  return {...row, Value: row.Value && typeof row.Value === "object" ? row.Value[call.field] : undefined};
}

function coordinate(row?: Row) {
  if (!row || row.Error) return;
  if (typeof row.Value === "boolean") return Number(row.Value);
  if (typeof row.Value === "number" && Number.isFinite(row.Value)) return row.Value;
}

export function pairSamples(frames: Frame[], source:Source): Point[] {
  const points: Point[] = [];
  let previous: number | undefined, previousObject:number|undefined;
  for (const frame of frames) {
    if(frame.events) continue;
    const row=sampleRow(frame,source), value=coordinate(row);
    const seq = frame.sequence ?? frame.frame;
    if(value===undefined) {previous=undefined;continue;}
    points.push({frame,x:frame.time,y:value,start:previous===undefined || seq!==previous+1 || previousObject!==row?.ObjectId});
    previousObject=row?.ObjectId;
    previous = seq;
  }
  return points;
}

type Coordinates = Pick<Point,"x"|"y">;

export function windowEdge(previous:Frame|undefined, first:Frame|undefined, cutoff:number, source:Source):Coordinates|undefined {
  if (!previous || !first || previous.session!==first.session || previous.time>=cutoff || first.time<=cutoff) return;
  const [a,b]=pairSamples([previous,first],source);
  if (!b || b.start) return;
  const fraction=(cutoff-previous.time)/(first.time-previous.time);
  return {
    x:cutoff,
    y:source.schema?.Result==="boolean" ? a.y : a.y+(b.y-a.y)*fraction,
  };
}

export type Series = Source & {key:string; label:string; color:string; points:number[]};
export function seriesLabel(series:Series,index?:number,other?:number) {
  if(index!==undefined && other!==undefined && index!==other) return `${series.label} #${index} → #${other}`;
  const shown=index ?? other;
  return shown===undefined ? series.label : `${series.label} #${shown}`;
}
const palette=["#ff8279","#80c8ff","#8cdbab","#ebbd72","#cc9bf5","#5edace"];
export function fieldSeries(binding?:Source):Series[] {
  if(!binding) return [];
  const fields=binding.schema?.Result==="table" ? binding.schema.Fields : undefined;
  return (fields?Object.keys(fields).sort():[""]).map((key,i)=>{
    const style=binding.call.series?.[key];
    return {...binding,call:{...binding.call,field:key || undefined},schema:fields?fields[key]:binding.schema,
      key,label:key || binding.call.Interface,
      points:(fields?fields[key]:binding.schema)?.Result==="number" ? binding.call.points?.[key] ?? binding.call.interests ?? [] : [],
      color:style?.color ?? palette[((binding.call.colorOffset ?? 0)+i)%palette.length]};
  });
}

export function paddedRange(lo:number, hi:number, schema:Schema|undefined, cmPadding:number):Limits|undefined {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo>hi) return;
  if (schema?.Result==="boolean") return [0,1];
  const pad=schema?.Unit==="cm" ? cmPadding : (hi-lo)*0.1;
  // A constant signal still needs two distinguishable endpoints, even with zero padding.
  const minPad=Math.max(Math.abs(lo),Math.abs(hi),1)*Number.EPSILON*4;
  const margin=Math.max(pad,lo===hi && pad===0 ? 0.5 : 0,minPad);
  return [lo-margin,hi+margin];
}

export type ScaleHistory = {range?:Limits; lowerSince?:number; upperSince?:number};
export function followRange(state:ScaleHistory, target:Limits|undefined, now:number, paused:boolean):Limits {
  if (!target || paused && state.range) {
    state.lowerSince=state.upperSince=undefined;
    return state.range ?? [-1,1];
  }
  const [lo,hi]=target;
  let [low,high]=state.range ?? target;
  if (lo<=low) { low=lo; state.lowerSince=undefined; }
  else {
    state.lowerSince ??= now;
    if (now-state.lowerSince>=3) { low=lo; state.lowerSince=undefined; }
  }
  if (hi>=high) { high=hi; state.upperSince=undefined; }
  else {
    state.upperSince ??= now;
    if (now-state.upperSince>=3) { high=hi; state.upperSince=undefined; }
  }
  return state.range=[low,high];
}

export function interestHits(previous:number|undefined, value:number, targets:number[]) {
  const hits:string[]=[];
  for(const target of targets) {
    if(value===target && previous!==target) hits.push("命中 "+target);
    else if(previous!==undefined && previous<target && value>target) hits.push("上穿 "+target);
    else if(previous!==undefined && previous>target && value<target) hits.push("下穿 "+target);
  }
  return hits;
}

type Vertex=Coordinates & {start:boolean;frame?:Frame;note?:string};
export function traceVertices(frames:Frame[],start:number,end:number,series:Series) {
  const points=pairSamples(frames,series);
  const vertices:Vertex[]=[];
  const targets=series.points;
  for(let i=0;i<points.length;i++) {
    const p=points[i], prev=p.start?undefined:points[i-1];
    if(prev && prev.frame.time<start && p.frame.time>start) {
      const edge=windowEdge(prev.frame,p.frame,start,series);
      if(edge) vertices.push({...edge,start:true});
    }
    if(p.frame.time>=start && p.frame.time<=end) {
      const hits=targets.length ? interestHits(prev?.y,p.y,targets) : [];
      vertices.push({...p,start:p.start || (p.frame.time===start && !!prev && prev.frame.time<start),
        note:hits.length ? series.label+" "+hits.join("，")+"，实测 "+p.y+(series.schema?.Unit ?? "") : undefined});
    }
    if(prev && prev.frame.time<end && p.frame.time>end) {
      const edge=windowEdge(prev.frame,p.frame,end,series);
      if(edge) vertices.push({...edge,start:false});
    }
  }
  return vertices;
}

