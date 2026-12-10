import {useId,useRef,useState} from 'react';
import type {PointerEvent} from 'react';
import {curveY,movePoint,splineOvershoots} from './curveMath.mjs';
import {parseEffectSet} from './effectSets.mjs';
import {t} from './i18n';

type Edge='xMin'|'xMax'|'yMin'|'yMax';
type Point={X:number;Y:number};
type Curve={ParentType:'Bezier';P1:Point;P2:Point;P3:Point;P4:Point}
 | {ParentType:'CubicHermiteSpline'|'LinearPolyline';Points:(Point&{Tangent?:number})[]};
type Part={min:number;max:number;left:boolean;right:boolean};
type Limits={min:number;max:number;parts:Part[]};
const area={left:69,right:744,top:38,bottom:348};
const rounded=(value:number)=>Number(value.toPrecision(7));
const display=(value:number)=>String(Number(value.toPrecision(5)));
const span=(set:Limits,zero=false)=>{
 const min=zero?Math.min(0,set.min):set.min,max=zero?Math.max(0,set.max):set.max;
 const length=max-min||Math.max(1,Math.abs(min)*0.2);
 return {min:min-length*.16,max:max+length*.16};
};
const parse=(value:string,output=false):Limits|null=>{try{return parseEffectSet(value,output);}catch{return null;}};

export default function EffectMappingPlot({domain,range,inputParts,curve,selected,onSelect,onBounds,onCurve}:{
 domain:string;range:string;inputParts:Part[];curve?:Curve;selected:number;onSelect:(point:number)=>void;
 onBounds:(axis:'x'|'y',min:number,max:number,index?:number)=>void;onCurve:(curve:Curve)=>void;
}){
 const clip=useId(),input=parse(domain),output=parse(range,true);
 const drag=useRef<{id:number;handle:Edge|number;index:number;x:{min:number;max:number};y:{min:number;max:number}}|undefined>(undefined);
 const [active,setActive]=useState<string>();
 if(!input||!output)return <div className="effect-mapping-error" role="status">{t('请输入有效的定义域和值域')}</div>;
 const xScale=drag.current?.x??span(input),yScale=drag.current?.y??span(output,true);
 const X=(value:number)=>area.left+(value-xScale.min)/(xScale.max-xScale.min)*(area.right-area.left);
 const Y=(value:number)=>area.bottom-(value-yScale.min)/(yScale.max-yScale.min)*(area.bottom-area.top);
 const dx=input.max-input.min,dy=output.max-output.min;
 const px=(point:Point)=>X(input.min+point.X*dx),py=(point:Point)=>Y(output.min+point.Y*dy);
 const canBezier=curve?.ParentType==='Bezier'&&dx>0&&dy>0;
 const controlPoints=curve?.ParentType==='Bezier'?[curve.P2,curve.P3]:curve?.Points||[];
 const hull=[input.min,input.max].map(X);
 const ticks=(a:number,b:number)=>Array.from({length:5},(_,i)=>a+(b-a)*i/4);
 const guides=(value:number,axis:'x'|'y')=>axis==='x'?`M${X(value)} ${area.top}V${area.bottom}`:`M${area.left} ${Y(value)}H${area.right}`;
 const start=(event:PointerEvent<SVGElement>,handle:Edge|number,index=0)=>{
  if(event.button!==0)return;
  const svg=event.currentTarget.ownerSVGElement;
  if(!svg)return;
  svg.setPointerCapture(event.pointerId);
  drag.current={id:event.pointerId,handle,index,x:xScale,y:yScale};
  setActive(`${handle}-${index}`);
  if(typeof handle==='number')onSelect(handle);
 };
 const move=(event:PointerEvent<SVGSVGElement>)=>{
  const state=drag.current,transform=event.currentTarget.getScreenCTM();
  if(!state||state.id!==event.pointerId||!transform)return;
  const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(transform.inverse());
  const x=state.x.min+(point.x-area.left)/(area.right-area.left)*(state.x.max-state.x.min);
  const y=state.y.min+(area.bottom-point.y)/(area.bottom-area.top)*(state.y.max-state.y.min);
  switch(state.handle){
   case 'xMin':{const part=inputParts[state.index];onBounds('x',Math.min(rounded(x),part.max),part.max,state.index);break;}
   case 'xMax':{const part=inputParts[state.index];onBounds('x',part.min,Math.max(rounded(x),part.min),state.index);break;}
   case 'yMin':onBounds('y',Math.min(rounded(y),output.max),output.max);break;
   case 'yMax':onBounds('y',output.min,Math.max(rounded(y),output.min));break;
   default:if(curve&&dx>0&&dy>0){
    const next=movePoint(movePoint(curve,state.handle,'X',(x-input.min)/dx),state.handle,'Y',(y-output.min)/dy);
    if(!splineOvershoots(next))onCurve(next);
   }
  }
 };
 const end=(event:PointerEvent<SVGSVGElement>)=>{
  if(drag.current?.id!==event.pointerId)return;
  drag.current=undefined;
  setActive(undefined);
 };
 const mappedY=(x:number)=>Y(output.min+(dx&&dy&&curve?dy*curveY(curve,(x-input.min)/dx):0));
 const points=input.parts.map(part=>{
  const xs=curve?.ParentType==='LinearPolyline'?[part.min,...curve.Points.map(point=>input.min+point.X*dx).filter(x=>x>part.min&&x<part.max),part.max]:
   Array.from({length:65},(_,i)=>part.min+(part.max-part.min)*i/64);
  return xs.map(x=>`${X(x)},${mappedY(x)}`).join(' ');
 });
 const domains=input.parts.map(({min,max})=>[X(min),X(max)]);
 const gaps=domains.map(([start],index)=>[index?domains[index-1][1]:area.left,start]);
 gaps.push([hull[1],area.right]);
 return <svg className="effect-mapping-plot" viewBox="0 0 780 396" role="img" aria-label={t('通道映射图')}
  onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
  <defs><clipPath id={clip}><rect x={area.left} y={area.top} width={area.right-area.left} height={area.bottom-area.top}/></clipPath></defs>
  <text x="15" y="22" className="axis-title">{t('输出增量')}</text><text x={area.right} y="389" textAnchor="end" className="axis-title">{t('接口返回值')}</text>
  <g className="mapping-grid">
   {ticks(xScale.min,xScale.max).map(n=><path key={n} d={guides(n,'x')}/>)}
   {ticks(yScale.min,yScale.max).map(n=><path key={n} d={guides(n,'y')}/>)}
  </g>
  <path className="mapping-axes" d={`M${area.left} ${area.top}V${area.bottom}H${area.right}`}/>
  <g clipPath={`url(#${clip})`}>
   {domains.map(([left,right],i)=><rect className="mapping-rectangle" key={i} x={left} y={Y(output.max)} width={Math.max(1,right-left)} height={Math.max(1,Y(output.min)-Y(output.max))}/>)}
   <g className="mapping-outside">
    {gaps.map(([left,right],i)=><path key={i} d={`M${left} ${Y(0)}H${right}`}/>)}
    {input.parts.map(({min,max},i)=><path key={i} d={`M${X(min)} ${Y(0)}V${mappedY(min)} M${X(max)} ${Y(0)}V${mappedY(max)}`}/>)}
   </g>
   {points.map((point,i)=><polyline key={i} className="mapping-path" points={point}/>)}
   {canBezier&&<g className="mapping-tangent">
    <path d={`M${px(curve.P1)} ${py(curve.P1)}L${px(curve.P2)} ${py(curve.P2)} M${px(curve.P4)} ${py(curve.P4)}L${px(curve.P3)} ${py(curve.P3)}`}/>
    {[curve.P1,curve.P4].map((point,i)=><circle key={i} className="mapping-endpoint" cx={px(point)} cy={py(point)} r="4"/>)}
   </g>}
  </g>
  {Array.from(new Set([input.min,input.max])).map(n=><text key={n} x={X(n)} y={area.bottom+21} textAnchor="middle">{display(n)}</text>)}
  {Array.from(new Set([output.min,output.max,0])).map(n=><text key={n} x={area.left-9} y={Y(n)+4} textAnchor="end">{display(n)}</text>)}
  <text className="mapping-outside-label" x={area.right-4} y={Y(0)-9} textAnchor="end">{t('域外增量为 0')}</text>
  {[
   ...inputParts.flatMap((part,index)=>[['xMin','x',part.min,index] as const,['xMax','x',part.max,index] as const]),
   ['yMin','y',output.min,0] as const,['yMax','y',output.max,0] as const,
  ].map(([handle,axis,value,index])=>{
   const x=axis==='x'?X(value):(hull[0]+hull[1])/2;
   const y=axis==='y'?Y(value):(Y(output.min)+Y(output.max))/2;
   const key=`${handle}-${index}`;
   return <g key={key}>
    <path className="mapping-edge" data-edge={handle} data-active={active===key} d={guides(value,axis)} onPointerDown={event=>start(event,handle,index)}/>
    <rect className="mapping-grip" data-boundary-handle={handle} data-interval={index} x={x-3} y={y-3} width="6" height="6" onPointerDown={event=>start(event,handle,index)}/>
   </g>;
  })}
  {dx>0&&dy>0&&controlPoints.map((point,index)=>{
   const handle=curve?.ParentType==='Bezier'?index+1:index;
   return <rect key={index} className="mapping-handle" data-control-point={handle} data-selected={selected===handle}
    x={px(point)-4} y={py(point)-4} width="8" height="8" onPointerDown={event=>start(event,handle)}/>;
  })}
 </svg>;
}
