import {useEffect,useId,useMemo,useRef,useState} from 'react';
import type {PointerEvent,ReactNode} from 'react';
import {clamp,curveY,movePoint,splineOvershoots} from './curveMath.mjs';
import {parseEffectSet} from './effectSets.mjs';
import HelpTip from './HelpTip';
import {t} from './i18n';

type Edge='xMin'|'xMax'|'yMin'|'yMax';
type Point={X:number;Y:number};
type Curve={ParentType:'Bezier';P1:Point;P2:Point;P3:Point;P4:Point}
 | {ParentType:'CubicHermiteSpline'|'LinearPolyline';Points:(Point&{Tangent?:number})[]};
type Extent={min:number;max:number};
type Part=Extent&{left:boolean;right:boolean};
type Limits=Extent&{parts:Part[]};
type View={x:Extent;y:Extent};
type Position={x:number;y:number};
type Gesture={id:number;view:View;origin:Position}&(
 {kind:'pan'}|{kind:'edit';handle:Edge|number;index:number;offset:Position}
);
const width=672,height=width*9/16;
const area={left:80,right:80+width,top:34,bottom:34+height};
const display=(value:number)=>String(Number(value.toPrecision(14)));
const parse=(value:string,output=false):Limits|null=>{try{return parseEffectSet(value,output);}catch{return null;}};
const span=({min,max}:Extent)=>max-min;
const contains=({min,max}:Extent,value:number)=>value>=min&&value<=max;
const validExtent=(axis:Extent)=>span(axis)>0&&Number.isFinite(span(axis));
const inPlot=({x,y}:Position)=>x>=area.left&&x<=area.right&&y>=area.top&&y<=area.bottom;

function fitExtent({min,max}:Extent):Extent{
 if(min<max)return {min,max};
 const padding=Math.max(.5,Math.abs(min)*.05);
 const lower=min-padding,upper=max+padding;
 return {min:Number.isFinite(lower)?lower:min,max:Number.isFinite(upper)?upper:max};
}

function ticks(extent:Extent,step:number){
 if(!Number.isFinite(step)||step<=0)return [];
 const first=Math.ceil(extent.min/step),last=Math.floor(extent.max/step);
 if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last))return [];
 return Array.from({length:Math.min(120,Math.max(0,last-first+1))},(_,index)=>(first+index)*step);
}

function grid(extent:Extent,pixels:number,labelSpacing:number){
 const resolution=Math.max(Math.abs(extent.min),Math.abs(extent.max))*Number.EPSILON;
 const target=Math.max(span(extent)*(labelSpacing/pixels),resolution);
 const power=10**Math.floor(Math.log10(target));
 const step=([1,2,5].find(n=>n*power>=target)??10)*power;
 const labels=ticks(extent,step);
 const major=ticks(extent,Math.max(1,step));
 const minor=span(extent)<=pixels/9&&step>1?ticks(extent,1).filter(n=>!major.includes(n)):[];
 return {labels,major,minor};
}

function rulerLabels(ticks:number[],extent:Extent,bounds:Extent,position:(value:number)=>number,spacing:number){
 const edges=[...new Set([bounds.min,bounds.max])].filter(value=>contains(extent,value));
 return [
  ...ticks.filter(value=>edges.every(edge=>Math.abs(position(edge)-position(value))>=spacing))
   .map(value=>({value,boundary:false})),
  ...edges.map(value=>({value,boundary:true})),
 ];
}

function local(svg:SVGSVGElement,event:{clientX:number;clientY:number}){
 const transform=svg.getScreenCTM();
 return transform&&new DOMPoint(event.clientX,event.clientY).matrixTransform(transform.inverse());
}

function worldAt(point:Position,view:View){
 return {x:view.x.min+(point.x-area.left)/width*span(view.x),y:view.y.min+(area.bottom-point.y)/height*span(view.y)};
}

function zoomExtent(axis:Extent,anchor:number,factor:number){
 return {min:anchor+(axis.min-anchor)*factor,max:anchor+(axis.max-anchor)*factor};
}

function roundBoundary(value:number,unitsPerPixel:number){
 const decimals=Math.max(0,1-Math.floor(Math.log10(unitsPerPixel)));
 return decimals<=100?Number(value.toFixed(decimals)):value;
}

export default function EffectMappingPlot({domain,range,inputParts,curve,reversed,selected,onSelect,onBounds,onCurve,controls}:{
 domain:string;range:string;inputParts:Part[];curve?:Curve;reversed:boolean;selected:number;onSelect:(point:number)=>void;
 onBounds:(axis:'x'|'y',min:number,max:number,index?:number)=>void;onCurve:(curve:Curve)=>void;controls:ReactNode;
}){
 const clip=useId(),arrow=clip+'-arrow',svgRef=useRef<SVGSVGElement>(null),gesture=useRef<Gesture|undefined>(undefined);
 const input=useMemo(()=>parse(domain),[domain]),output=useMemo(()=>parse(range,true),[range]);
 const fitted=useMemo(()=>input&&output?{x:fitExtent(input),y:fitExtent(output)}:undefined,[input,output]);
 const [viewport,setViewport]=useState<View>(),[panning,setPanning]=useState(false);
 const [active,setActive]=useState<string>();
 useEffect(()=>{
  const svg=svgRef.current;
  if(!svg||!fitted)return;
  const zoom=(event:WheelEvent)=>{
   const point=local(svg,event);
   if(!point||!inPlot(point))return;
   event.preventDefault();
   if(gesture.current||!event.deltaY)return;
   const factor=Math.exp(clamp(event.deltaY*(event.deltaMode===1?.035:.002),-.7,.7));
   setViewport(previous=>{
    const current=previous??fitted,anchor=worldAt(point,current);
    const next={x:zoomExtent(current.x,anchor.x,factor),y:zoomExtent(current.y,anchor.y,factor)};
    return validExtent(next.x)&&validExtent(next.y)?next:previous;
   });
  };
  svg.addEventListener('wheel',zoom,{passive:false});
  return ()=>svg.removeEventListener('wheel',zoom);
 },[fitted]);

 const toolbar=<div className="effect-plot-controls">
  {controls}<span className="spacer"/>
  <HelpTip label={t('映射图操作说明')}>{t('滚轮缩放，右键拖动平移，左键拖动边界和曲线节点。')}</HelpTip>
  <button type="button" disabled={!fitted} onClick={()=>setViewport(undefined)}>{t('适配映射')}</button>
 </div>;
 if(!input||!output||!fitted)return <>{toolbar}<div className="effect-mapping-error" role="status">{t('请输入有效的定义域和值域')}</div></>;

 const view=gesture.current?.kind==='edit'?gesture.current.view:viewport??fitted;
 const X=(value:number)=>area.left+(value-view.x.min)/span(view.x)*width;
 const Y=(value:number)=>area.bottom-(value-view.y.min)/span(view.y)*height;
 const dx=span(input),dy=span(output);
 const reflect=(weight:number)=>reversed?1-weight:weight;
 const worldPoint=(point:Point)=>({x:input.min+point.X*dx,y:output.min+reflect(point.Y)*dy});
 const px=(point:Point)=>X(worldPoint(point).x),py=(point:Point)=>Y(worldPoint(point).y);
 const controlPoints=curve?.ParentType==='Bezier'?[curve.P2,curve.P3]:curve?.Points||[];
 const guide=(value:number,axis:'x'|'y')=>axis==='x'?`M${X(value)} ${area.top}V${area.bottom}`:`M${area.left} ${Y(value)}H${area.right}`;
 const start=(event:PointerEvent<SVGElement>,handle:Edge|number,index:number,target:Position)=>{
  if(event.button!==0||gesture.current)return;
  const svg=svgRef.current,point=svg&&local(svg,event);
  if(!svg||!point)return;
  const origin=worldAt(point,view);
  svg.setPointerCapture(event.pointerId);
  gesture.current={kind:'edit',id:event.pointerId,handle,index,view,origin,offset:{x:target.x-origin.x,y:target.y-origin.y}};
  setActive(`${handle}-${index}`);
  if(typeof handle==='number')onSelect(handle);
 };
 const startPan=(event:PointerEvent<SVGSVGElement>)=>{
  if(event.button!==2||gesture.current)return;
  const point=local(event.currentTarget,event);
  if(!point||!inPlot(point))return;
  event.preventDefault();
  event.currentTarget.setPointerCapture(event.pointerId);
  gesture.current={kind:'pan',id:event.pointerId,view,origin:worldAt(point,view)};
  setPanning(true);
 };
 const move=(event:PointerEvent<SVGSVGElement>)=>{
  const state=gesture.current;
  if(!state||state.id!==event.pointerId)return;
  const point=local(event.currentTarget,event);
  if(!point)return;
  const at=worldAt(point,state.view);
  if(state.kind==='pan'){
   const dx=state.origin.x-at.x,dy=state.origin.y-at.y;
   const next={x:{min:state.view.x.min+dx,max:state.view.x.max+dx},y:{min:state.view.y.min+dy,max:state.view.y.max+dy}};
   if(validExtent(next.x)&&validExtent(next.y))setViewport(next);
   return;
  }
  const x=at.x+state.offset.x,y=at.y+state.offset.y;
  if(!Number.isFinite(x)||!Number.isFinite(y))return;
  const boundaryX=roundBoundary(x,span(state.view.x)/width),boundaryY=roundBoundary(y,span(state.view.y)/height);
  const part=inputParts[state.index];
  switch(state.handle){
   case 'xMin':onBounds('x',Math.min(boundaryX,part.max),part.max,state.index);break;
   case 'xMax':onBounds('x',part.min,Math.max(boundaryX,part.min),state.index);break;
   case 'yMin':onBounds('y',Math.min(boundaryY,output.max),output.max);break;
   case 'yMax':onBounds('y',output.min,Math.max(boundaryY,output.min));break;
   default:if(curve&&dx>0&&dy>0){
    const next=movePoint(movePoint(curve,state.handle,'X',(x-input.min)/dx),state.handle,'Y',reflect((y-output.min)/dy));
    if(!splineOvershoots(next))onCurve(next);
   }
  }
 };
 const end=(event:PointerEvent<SVGSVGElement>)=>{
  if(gesture.current?.id!==event.pointerId)return;
  gesture.current=undefined;
  setActive(undefined);
  setPanning(false);
 };

 const mappedY=(x:number)=>Y(output.min+(dx&&dy&&curve?dy*reflect(curveY(curve,(x-input.min)/dx)):0));
 const segments=input.parts.flatMap(part=>{
  const min=Math.max(part.min,view.x.min),max=Math.min(part.max,view.x.max);
  if(min>=max)return [];
  const count=Math.max(2,Math.ceil((X(max)-X(min))/4));
  const xs=curve?.ParentType==='LinearPolyline'?[min,...curve.Points.map(point=>input.min+point.X*dx).filter(x=>x>min&&x<max),max]:
   Array.from({length:count+1},(_,i)=>min+(max-min)*(i/count));
  return [xs.map(x=>`${X(x)},${mappedY(x)}`).join(' ')];
 });
 const centerX=input.min+dx/2,centerY=output.min+dy/2;
 const xGrid=grid(view.x,width,78),yGrid=grid(view.y,height,44);
 const xLabels=rulerLabels(xGrid.labels,view.x,input,X,48),yLabels=rulerLabels(yGrid.labels,view.y,output,Y,21);
 return <>{toolbar}<svg ref={svgRef} className="effect-mapping-plot" data-panning={panning} viewBox="0 0 824 470" role="img" aria-label={t('通道映射图')}
  onPointerDown={startPan} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
  onContextMenu={event=>event.preventDefault()}>
  <defs>
   <clipPath id={clip}><rect x={area.left} y={area.top} width={width} height={height}/></clipPath>
   <marker id={arrow} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
    <path d="M0 0L8 4L0 8Z" className="mapping-axis-arrow"/>
   </marker>
  </defs>
  <text x={area.left+13} y="22" className="axis-title">{t('输出增量')}</text>
  <text x={area.right} y={area.bottom+43} textAnchor="end" className="axis-title">{t('接口返回值')}</text>
  <rect className="mapping-frame" x={area.left} y={area.top} width={width} height={height}/>
  <g clipPath={`url(#${clip})`}>
   <g className="mapping-grid">
    {(['x','y'] as const).map(axis=>{
     const {minor,major}=axis==='x'?xGrid:yGrid;
     return <g key={axis} data-grid-axis={axis}>
      {[...minor,...major].map(n=><path className={minor.includes(n)?'mapping-grid-unit':undefined}
       key={n} data-grid-value={n} d={guide(n,axis)}/>)}
     </g>;
    })}
   </g>
   {dy>0&&input.parts.map(({min,max},i)=>min<max&&<rect className="mapping-rectangle" key={i}
    x={X(min)} y={Y(output.max)} width={X(max)-X(min)} height={Y(output.min)-Y(output.max)}/>)}
   {curve?.ParentType==='Bezier'&&dx>0&&dy>0&&<g className="mapping-tangent">
    <path d={`M${px(curve.P1)} ${py(curve.P1)}L${px(curve.P2)} ${py(curve.P2)} M${px(curve.P4)} ${py(curve.P4)}L${px(curve.P3)} ${py(curve.P3)}`}/>
   </g>}
  </g>
  <path className="mapping-axes" d={`M${area.left} ${area.bottom}H${area.right+12}`} markerEnd={`url(#${arrow})`}/>
  <path className="mapping-axes" d={`M${area.left} ${area.bottom}V${area.top-12}`} markerEnd={`url(#${arrow})`}/>
  <g clipPath={`url(#${clip})`}>
   {segments.map((points,index)=><polyline key={index} className="mapping-path" points={points}/>)}
  </g>
  {input.parts.flatMap(({min,max,left,right},index)=>{
   const endpoints=min===max?[[min,left] as const]:[[min,left] as const,[max,right] as const];
   return endpoints.map(([value,closed],end)=>{
    const point={x:X(value),y:mappedY(value)};
    return inPlot(point)&&<circle key={`${index}-${end}`} className="mapping-endpoint" data-open={!closed} cx={point.x} cy={point.y} r="3.4"/>;
   });
  })}
  <g>
   {[
    ...inputParts.flatMap((part,index)=>[['xMin','x',part.min,index] as const,['xMax','x',part.max,index] as const]),
    ['yMin','y',output.min,0] as const,['yMax','y',output.max,0] as const,
   ].map(([handle,axis,value,index])=>{
    if(!contains(view[axis],value))return null;
    const target=axis==='x'?{x:value,y:centerY}:{x:centerX,y:value};
    const x=axis==='y'?clamp(X(target.x),area.left+10,area.right-10)+(dy===0?(handle==='yMin'?-6:6):0):X(target.x);
    const single=axis==='x'&&inputParts[index].min===inputParts[index].max;
    const y=axis==='x'?clamp(Y(target.y),area.top+10,area.bottom-10)+(single?(handle==='xMin'?6:-6):0):Y(target.y);
    const key=`${handle}-${index}`;
    return <g key={key}>
     <path className="mapping-edge" data-edge={handle} data-active={active===key} d={guide(value,axis)} onPointerDown={event=>start(event,handle,index,target)}/>
     <rect className="mapping-grip" data-boundary-handle={handle} data-interval={index} x={x-4} y={y-4} width="8" height="8"
      onPointerDown={event=>start(event,handle,index,target)}/>
    </g>;
   })}
   {dx>0&&dy>0&&controlPoints.map((point,index)=>{
    const handle=curve?.ParentType==='Bezier'?index+1:index;
    if(!inPlot({x:px(point),y:py(point)}))return null;
    return <rect key={index} className="mapping-handle" data-control-point={handle} data-selected={selected===handle}
     x={px(point)-4} y={py(point)-4} width="8" height="8" onPointerDown={event=>start(event,handle,0,worldPoint(point))}/>;
   })}
  </g>
  <g className="mapping-rulers">
   {xLabels.map(({value,boundary})=><text key={value} data-tick-x={value} data-boundary={boundary}
    x={X(value)} y={area.bottom+22} textAnchor="middle">{boundary?String(value):display(value)}</text>)}
   {yLabels.map(({value,boundary})=><text key={value} data-tick-y={value} data-boundary={boundary}
    x={area.left-11} y={Y(value)+4} textAnchor="end">{boundary?String(value):display(value)}</text>)}
  </g>
 </svg></>;
}
