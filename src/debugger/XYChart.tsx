import {t} from '../i18n';
import {useEditorTheme} from '../editorTheme';
import {useLayoutEffect, useMemo, useRef, useState} from "react";
import {valueText,type Frame,type GameEvent,type Limits} from "./model";
import {paddedRange,traceVertices,followRange,seriesLabel,type ScaleHistory,type Series} from "./xy";
import {eventAt,eventMarks} from "./eventMarks";

import {axisGrid} from "./grid";
import {wheelZoomFactor} from "./timeZoom";
import {usePlotWheel} from "./usePlotWheel";
import {usePlotPan} from "./usePlotPan";
import {frameAtTime} from "./frameWindow";
import CursorHandle,{type Cursor} from "./CursorHandle";

const tickText=(value:number)=>String(Number(value.toPrecision(5)));
type Hit={px:number;py:number;frame:Frame;series:Series;value:number|boolean;note?:string};
const sameFrame=(frame:Frame,selected?:Frame)=>frame.frame===selected?.frame && frame.session===selected.session;
const plotLeft=64,plotRight=38;
function plotPosition(canvas:HTMLCanvasElement,clientX:number,clientY:number) {
  const rect=canvas.getBoundingClientRect();
  const px=clientX-rect.left, py=clientY-rect.top;
  const right=rect.width-plotRight,bottom=rect.height-32;
  return {px,py,width:right-plotLeft,height:bottom-30,
    inside:right>plotLeft && bottom>30 && px>=plotLeft && px<=right && py>=30 && py<=bottom};
}
type Props = {
  frames: Frame[]; previous?:Frame; cutoff:number; end:number; now:number; cmPadding:number; series:Series[]; paused:boolean;
  focus?: Frame; a?: Frame; b?: Frame;
  events:GameEvent[];
  samples:Frame[];
  index:(series:Series,frame?:Frame)=>number|undefined;
  onPick: (frame: Frame) => void;
  onCursor:(mark:Cursor,frame:Frame)=>void;
  onMark?:(value:number)=>void;
  frameCount:number; firstFrameIndex:number;
  onZoom: (fraction:number, factor:number, time?:number)=>void;
  onPan?: (first:number)=>void;
  onResetZoom?: ()=>void;
};
export default function XYChart({frames, previous, cutoff, end, now, cmPadding, series, paused, focus, a, b, events, samples, index, onPick, onCursor, onMark, frameCount, firstFrameIndex, onZoom, onPan, onResetZoom}: Props) {
  const theme=useEditorTheme();
  const canvas = useRef<HTMLCanvasElement>(null);
  const pan=usePlotPan<HTMLCanvasElement>(first=>onPan?.(first),!!onPan);
  const [size, setSize] = useState({w:0, h:0, ratio:1});
  const traces=useMemo(()=>{
    const buffered=previous ? [previous,...frames] : frames;
    return series.map(s=>({series:s,vertices:traceVertices(buffered,cutoff,end,s)}));
  },[series,frames,previous,cutoff,end]);
  const yTarget=useMemo(()=>{
    let low=Infinity, high=-Infinity;
    for (const {series:s,vertices} of traces) {
      let lo=Infinity,hi=-Infinity;
      for (const p of vertices) {lo=Math.min(lo,p.y);hi=Math.max(hi,p.y);}
      const bounds=paddedRange(lo,hi,s.schema,cmPadding);
      if(bounds) {low=Math.min(low,bounds[0]);high=Math.max(high,bounds[1]);}
    }
    return low<=high ? [low,high] as Limits : undefined;
  },[traces,cmPadding]);
  const hit=useRef<Hit[]>([]);
  const blankPress=useRef<{px:number;py:number}|null>(null);
  const eventHit=useRef<{marks:ReturnType<typeof eventMarks>;top:number;bottom:number}|undefined>(undefined);
  const yScale=useRef<ScaleHistory>({});
  const drawnY=useRef<Limits>([-1,1]);
  const pointHit=useRef<{y:number;label:string}[]>([]);
  useLayoutEffect(() => {
    const el = canvas.current!;
    const resize = () => {
      const rect = el.getBoundingClientRect();
      setSize({w:rect.width, h:rect.height, ratio:el.ownerDocument.defaultView?.devicePixelRatio ?? 1});
    };
    const obs = new ResizeObserver(resize);
    obs.observe(el);
    let active=true;
    const refreshFonts=()=>el.ownerDocument.fonts.ready.then(()=>{if(active) resize();});
    void refreshFonts();
    const surface=el.ownerDocument.defaultView;
    surface?.addEventListener("resize", resize);
    surface?.addEventListener("editor-fonts-changed", refreshFonts);
    resize();
    return () => {
      active=false;
      obs.disconnect();
      surface?.removeEventListener("resize", resize);
      surface?.removeEventListener("editor-fonts-changed", refreshFonts);
    };
  }, []);
  useLayoutEffect(() => {
    const el = canvas.current!, ctx = el.getContext("2d")!;
    const {w, h, ratio} = size;
    if (el.width !== Math.round(w*ratio) || el.height !== Math.round(h*ratio)) {
      el.width = Math.round(w*ratio); el.height = Math.round(h*ratio);
    }
    ctx.setTransform(ratio,0,0,ratio,0,0);
    const styles=getComputedStyle(el);
    const palette=(token:string)=>styles.getPropertyValue(token).trim();
    const gridLine=palette('--line'), axisLine=palette('--text-dim');
    const plotBackground=palette('--surface-inset'),pointColor=palette('--warning');
    ctx.fillStyle=plotBackground; ctx.fillRect(0,0,w,h);
    if (w < 120 || h < 80) { hit.current=[]; eventHit.current=undefined; pointHit.current=[]; return; }
    const left=plotLeft, right=w-plotRight, top=30, bottom=h-32;
    const boolY=series.length>0 && series.every(s=>s.schema?.Result==="boolean");
    const scale=(state:ScaleHistory,target:Limits|undefined)=>{
      if(paused && target && state.range) state.range=[Math.min(state.range[0],target[0]),Math.max(state.range[1],target[1])];
      return followRange(state,target,now,paused);
    };
    const yr:Limits=boolY?[0,1]:scale(yScale.current,yTarget);
    const xr:[number,number]=[cutoff,end];
    drawnY.current=yr;
    el.dataset.xRange=xr.join(",");
    el.dataset.yRange=yr.join(",");
    const X = (v:number) => left + (v-xr[0])/(xr[1]-xr[0])*(right-left);
    const Y = (v:number) => bottom - (v-yr[0])/(yr[1]-yr[0])*(bottom-top);
    const grid=axisGrid(yr,bottom-top,boolY);
    const vertical=axisGrid(xr,right-left,false,64,.001);
    ctx.font=`${styles.fontStyle} ${styles.fontSize} ${styles.fontFamily}`;
    ctx.textAlign="right"; ctx.textBaseline="middle";
    for (const v of grid.lines) {
      const py=Y(v);
      ctx.strokeStyle=v===0?axisLine:gridLine; ctx.lineWidth=1;
      ctx.beginPath(); ctx.moveTo(left,py); ctx.lineTo(right,py); ctx.stroke();
    }
    for(const v of vertical.lines) {
      ctx.strokeStyle=v===0?axisLine:gridLine; ctx.lineWidth=1;
      ctx.beginPath();ctx.moveTo(X(v),top);ctx.lineTo(X(v),bottom);ctx.stroke();
    }
    ctx.fillStyle=palette('--text');
    for (const v of grid.labels) ctx.fillText(tickText(v),left-9,Y(v));
    ctx.fillStyle=palette('--text'); ctx.textAlign="center";
    for(const v of vertical.labels) ctx.fillText(tickText(v),X(v),bottom+16);
    ctx.textAlign="left"; ctx.fillText("Y",9,top-14);
    ctx.textAlign="right"; ctx.fillText("t (s)",right+32,bottom+27);
    pointHit.current=[];
    const pointLabels:number[]=[];
    for(const s of series) for(const value of s.points) {
      if(value<yr[0] || value>yr[1]) continue;
      const py=Y(value);
      const text=valueText({Id:s.id,ObjectId:s.call.ObjectId ?? 0,Value:value},s.schema?.Unit ?? "");
      ctx.strokeStyle=pointColor;ctx.lineWidth=1.5;
      ctx.beginPath();ctx.moveTo(left,py);ctx.lineTo(right,py);ctx.stroke();
      pointHit.current.push({y:py,label:`${seriesLabel(s,index(s))} · ${text}`});
      if(pointLabels.some(label=>Math.abs(label-py)<17)) continue;
      pointLabels.push(py);
      ctx.fillStyle=pointColor;ctx.fillRect(3,py-8,left-4,16);
      ctx.textAlign="center";ctx.fillStyle=plotBackground;ctx.fillText(text,left/2,py,left-10);
    }
    ctx.save(); ctx.beginPath(); ctx.rect(left,top,right-left,bottom-top); ctx.clip();
    const marks=eventMarks(events,cutoff,end,X);
    eventHit.current={marks,top,bottom};
    ctx.strokeStyle=palette('--debug-event');ctx.lineWidth=1.5;ctx.beginPath();
    for(const mark of marks) {ctx.moveTo(mark.x,top);ctx.lineTo(mark.x,bottom);}
    ctx.stroke();
    const hits:Hit[]=[];
    for(const {series:s,vertices} of traces) {
      const screen=vertices.map(p=>({...p,px:X(p.x),py:Y(p.y)}));
      ctx.strokeStyle=s.color;ctx.lineWidth=1.75;ctx.lineJoin="round";ctx.beginPath();
      for(let i=0;i<screen.length;i++) {
        const p=screen[i];
        if(i===0 || p.start) ctx.moveTo(p.px,p.py);
        else {
          if(s.schema?.Result==="boolean") ctx.lineTo(p.px,screen[i-1].py);
          ctx.lineTo(p.px,p.py);
        }
      }
      ctx.stroke();
      ctx.fillStyle=s.color;
      ctx.beginPath();
      let lastDot: {px:number;py:number}|undefined;
      for(const p of screen) {
        if(!p.frame || p.px<left || p.px>right || p.py<top || p.py>bottom) continue;
        const value=s.schema?.Result==="boolean" ? Boolean(p.y) : p.y;
        hits.push({px:p.px,py:p.py,frame:p.frame,note:p.note,series:s,value});
        if(!p.start && !p.note && lastDot && Math.hypot(p.px-lastDot.px,p.py-lastDot.py)<8 && p!==screen.at(-1)) continue;
        ctx.moveTo(p.px+2.5,p.py);ctx.arc(p.px,p.py,2.5,0,2*Math.PI);lastDot=p;
      }
      ctx.fill();
    }
    hit.current=hits;
    ctx.strokeStyle=pointColor; ctx.lineWidth=2; ctx.beginPath();
    for(const p of hits) if(p.note) {
      ctx.moveTo(p.px+5,p.py);ctx.arc(p.px,p.py,5,0,2*Math.PI);
    }
    ctx.stroke();
    for(const [selected,ink] of [[focus,'--text'],[a,'--debug-cursor-a'],[b,'--debug-cursor-b']] as const) {
      if(!selected) continue;
      const marked=hits.filter(p=>sameFrame(p.frame,selected));
      const px=X(selected.time);
      if(px<left || px>right) continue;
      const color=palette(ink);
      ctx.strokeStyle=color;ctx.lineWidth=1.5;ctx.setLineDash([3,3]);ctx.beginPath();
      ctx.moveTo(px,top);ctx.lineTo(px,bottom);ctx.stroke();ctx.setLineDash([]);
      ctx.fillStyle=color;
      for(const p of marked) {ctx.beginPath();ctx.arc(p.px,p.py,4,0,2*Math.PI);ctx.fill();}
    }
    ctx.restore();
  }, [theme,traces,yTarget,now,series,paused,focus,a,b,size,events,cutoff,end,index]);
  usePlotWheel(canvas,event=>{
    if(!canvas.current) return false;
    const position=plotPosition(canvas.current,event.clientX,event.clientY);
    if(!position.inside) return false;
    const mark=eventAt(eventHit.current?.marks ?? [],position.px);
    const fraction=mark ? (mark.time-cutoff)/(end-cutoff) : (position.px-plotLeft)/position.width;
    onZoom(fraction,wheelZoomFactor(event.deltaY,event.deltaMode,position.height),cutoff+fraction*(end-cutoff));
    return true;
  });
  const isBlank = (px:number,py:number) => !eventAt(eventHit.current?.marks ?? [],px) && !pointHit.current.some(point=>Math.abs(point.y-py)<5) &&
    !hit.current.some(point=>(point.px-px)**2+(point.py-py)**2<=100 ||
      ((sameFrame(point.frame,a) || sameFrame(point.frame,b) || sameFrame(point.frame,focus)) && Math.abs(point.px-px)<5));
  const pick = (e: React.PointerEvent<HTMLCanvasElement>,select:boolean) => {
    const {px,py,inside}=plotPosition(e.currentTarget,e.clientX,e.clientY);
    let distance=select?Infinity:100, nearest: typeof hit.current[number] | undefined;
    const notes=new Set<string>();
    const markers=eventHit.current;
    if(markers && py>=markers.top && py<=markers.bottom) {
      const mark=eventAt(markers.marks,px);
      if(mark) notes.add(mark.label);
      if(inside) for(const point of pointHit.current) if(Math.abs(point.y-py)<5) notes.add(point.label);
    }
    for (const p of hit.current) {
      const d=(p.px-px)**2+(p.py-py)**2;
      if(p.note && d<=36) notes.add(seriesLabel(p.series,index(p.series,p.frame))+p.note.slice(p.series.label.length));
      if (d<=distance) { distance=d; nearest=p; }
    }
    if(nearest && !notes.size) notes.add(`${seriesLabel(nearest.series,index(nearest.series,nearest.frame))} · ${valueText(
      {Id:nearest.series.id,ObjectId:nearest.series.call.ObjectId ?? 0,Value:nearest.value},nearest.series.schema?.Unit ?? "")}`);
    e.currentTarget.title=[...notes].join("\n");
    if (select && nearest) onPick(nearest.frame);
  };
  const width=size.w-plotLeft-plotRight;
  const handles=paused && width>0 ? ([["A",a],["B",b]] as const).map(([mark,selected])=>{
    const index=samples.findIndex(frame=>sameFrame(frame,selected));
    if(!selected || index<0) return null;
    const ratio=(selected.time-cutoff)/(end-cutoff);
    const move=(next:number)=>onCursor(mark,samples[Math.max(0,Math.min(samples.length-1,Math.round(next)))]);
    const first=a && b && a.frame>b.frame ? "B" : "A";
    return <CursorHandle key={mark} mark={mark} before={mark===first} position={plotLeft+ratio*width} step={delta=>move(index+delta)}
      move={clientX=>{
        if(!canvas.current) return;
        const ratio=(clientX-canvas.current.getBoundingClientRect().left-plotLeft)/width;
        const time=cutoff+ratio*(end-cutoff);
        move(frameAtTime(samples,0,samples.length,time) ??
          (time<=samples[0].time ? 0 : samples.length-1));
      }}/>;
  }) : null;
  return <div className="xyplot-host"><canvas className="xyplot" aria-label={t("时间曲线图")} ref={canvas}
    onPointerDown={e=>{
      const position=plotPosition(e.currentTarget,e.clientX,e.clientY);
      if(position.inside) pan.begin(e,firstFrameIndex,frameCount,position.width);
      if(e.button!==0) return;
      if(onMark) {
        if(position.inside) {
          const [min,max]=drawnY.current;
          const value=max-(position.py-30)/position.height*(max-min);
          onMark(Number(value.toFixed(3)));
        }
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      blankPress.current=onResetZoom && position.inside && isBlank(position.px,position.py) ? position : null;
      if(!blankPress.current) pick(e,true);
    }}
    onLostPointerCapture={e=>{pan.end(e);blankPress.current=null;}}
    onPointerUp={pan.end} onPointerCancel={pan.end}
    onContextMenu={e=>{
      if(onPan && plotPosition(e.currentTarget,e.clientX,e.clientY).inside) e.preventDefault();
    }}
    onPointerLeave={e=>{e.currentTarget.title="";}}
    onPointerMove={e=>{
      if(pan.move(e)) return;
      const start=blankPress.current;
      if(start) {
        const {px,py}=plotPosition(e.currentTarget,e.clientX,e.clientY);
        if(Math.hypot(px-start.px,py-start.py)>=4) blankPress.current=null;
      }
      pick(e,!blankPress.current && (e.buttons&1)!==0 && e.currentTarget.hasPointerCapture(e.pointerId));
    }}
    onDoubleClick={e=>{
      const {inside,px,py}=plotPosition(e.currentTarget,e.clientX,e.clientY);
      if(inside && isBlank(px,py)) onResetZoom?.();
    }} />
    {handles}
  </div>;
}
