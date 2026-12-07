import NumericInput from './NumericInput';
export default function CurvePointPanel({label,path,point,axes,locked,selected,onSelect,onChange,onPreview}:any){
 return <section className={'curve-point-panel '+(selected?'selected':'')} aria-label={label} data-curve-point={label}>
  <header><button type="button" aria-pressed={selected} onClick={onSelect}>{label}</button></header>
  <div className="curve-point-values">{axes.map((axis:string)=><label key={axis} className={axis==='Tangent'?'curve-point-tangent':''}><span>{axis}</span><NumericInput single name={path+'.'+axis} value={{Value:point[axis]??0}} readOnly={locked(axis)} onFocus={onSelect}
   min={axis==='Tangent'?undefined:0} max={axis==='Tangent'?undefined:1} step={0.01}
   validate={(_:string,n:number)=>Number.isFinite(n)?'':'请输入完整的有限数值'}
   onPreview={(_:string,n:number|null)=>onPreview(axis,n)} onChange={(next:any)=>onChange(axis,next.Value)}/></label>)}</div>
 </section>;
}
