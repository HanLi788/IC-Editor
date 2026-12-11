import {useId,useRef,useState} from 'react';
import {ShelfDialogWindow,ShelfHeading} from './DialogShelf';
import CallParams from './CallParams';
import {DraftPreview} from './DraftPreview';
import EffectMappingPlot from './EffectMappingPlot';
import CurveEditor from './CurveEditor';
import {parseEffectSet} from './effectSets.mjs';
import {changeEffectCurve,effectBinding,privateEffectCurve} from './effectChannels.mjs';
import {insertPoint,removePoint,splineOvershoots} from './curveMath.mjs';
import Icon,{IconButton} from './Icon';
import {t} from './i18n';

const filterLabels:Record<string,string>={None:'手动选择',CurrentViewpoint:'当前视点',CurrentTarget:'当前目标',Unique:'唯一对象'};
export const shownEffectSource=(source:any)=>{
 if(!source)return {};
 const legacy=source.Object||source.Branch==='CameraViewpointSpeed';
 if(!legacy)return source;
 const params=[...(source.Params||[])];
 if(source.Interface==='GetSpeedValue'&&typeof params[0]==='boolean')params[0]=params[0]?'Horizontal':'Spatial';
 return {Branch:'CameraViewpoint',Interface:source.Interface,Filter:source.Filter??(source.Object==='CurrentTarget'?'CurrentTarget':'CurrentViewpoint'),Params:params};
};

function Dialog({title,onClose,onApply,children,busy}:{title:string;onClose:()=>void;onApply:()=>void;children:React.ReactNode;busy:boolean}){
 return <ShelfDialogWindow className="effect-binding-dialog field-dialog" label={title} onCancel={()=>{if(!busy)onClose();}}>
  <form onSubmit={event=>{event.preventDefault();onApply();}}>
   <ShelfHeading className="effect-binding-header" disabled={busy}
    actions={<IconButton type="button" icon="close" label={t('关闭')} disabled={busy} onClick={onClose}/>}>
    <Icon name="link"/><strong>{title}</strong><span className="spacer"/>
   </ShelfHeading>
   {children}
   <footer className="effect-binding-footer"><button type="button" disabled={busy} onClick={onClose}>{t('取消')}</button>
    <button className="primary" type="submit" disabled={busy}>{t('应用绑定')}</button></footer>
  </form>
 </ShelfDialogWindow>;
}

function BoundaryExpression({label,value,output=false,onChange}:{label:string;value:string;output?:boolean;onChange:(value:string)=>void}){
 const id=useId(),errorId=id+'-error',example=output?'[0,12]':'[0,300] or (600,900]';
 let error='';
 if(value){
  try{parseEffectSet(value,output);}catch(reason){error=t((reason as Error).message);}
 }
 return <div className="effect-boundary-expression">
  <label htmlFor={id}>{label}</label>
  <input id={id} type="text" spellCheck={false} placeholder={example} value={value}
   aria-invalid={error?true:undefined} aria-describedby={error?errorId:undefined} onChange={event=>onChange(event.target.value)}/>
  {error&&<div id={errorId} className="effect-boundary-feedback"><span>{error}</span><code>{example}</code></div>}
 </div>;
}

const editableParts=(text:string)=>{
 try{return text.split(/∪|\bor\b/).flatMap(term=>parseEffectSet(term).parts);}catch{return [];}
};
const interval=(min:number,max:number,left=true,right=true)=>min===max&&left&&right?`{${min}}`:`${left?'[':'('}${min},${max}${right?']':')'}`;
const curveTypes={Bezier:'贝塞尔',CubicHermiteSpline:'三次 Hermite 样条',LinearPolyline:'线性折线'};

export default function EffectBindingDialog({label,initial,catalog,post,onApply,onClose}:any){
 const [cards,setCards]=useState(()=> (initial.length?initial:[effectBinding()]).map((binding:any,id:number)=>({id,binding})));
 const [selected,setSelected]=useState(0),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const nextId=useRef(cards.length),draftCurves=useRef(new Map<number,Map<string,any>>());
 const card=cards.find((item:any)=>item.id===selected)!;
 const patch=(fields:any)=>{
  setCards((current:any[])=>current.map(item=>item.id===selected?{...item,binding:{...item.binding,...fields}}:item));
  setError('');
 };
 const add=()=>{
  const id=nextId.current++;
  setCards((current:any[])=>[...current,{id,binding:effectBinding()}]);setSelected(id);setError('');
 };
 const remove=()=>{
  const index=cards.findIndex((item:any)=>item.id===selected),remaining=cards.filter((item:any)=>item.id!==selected);
  draftCurves.current.delete(selected);
  setCards(remaining);setSelected(remaining[Math.min(index,remaining.length-1)].id);
  setError('');
 };
 const changeType=(type:string)=>{
  const curve=card.binding.Curve||privateEffectCurve(),saved=draftCurves.current.get(selected)||new Map();
  const {Direction}=card.binding;
  saved.set(curve.ParentType,{Curve:curve,Direction});draftCurves.current.set(selected,saved);
  patch(saved.get(type)||{Curve:changeEffectCurve(curve,type,Direction),Direction:undefined});
 };
 async function apply(){
  if(busy)return;
  for(const [index,item] of cards.entries()){
   try{
    const row=item.binding,domain=parseEffectSet(row.Domain),range=parseEffectSet(row.Range,true);
    if(domain.min===domain.max&&range.min!==range.max)throw Error(t('单点定义域必须对应单点值域'));
    if(row.Curve&&splineOvershoots(row.Curve))throw Error(t('样条切线导致增量超出映射边界'));
    if(row.Source){
     const source=shownEffectSource(row.Source);
     const methods=catalog.branches?.find((branch:any)=>branch.name===source.Branch)?.interfaces||[];
     if(!methods.includes(source.Interface))throw Error(t('请选择托管分支和接口'));
    }
   }catch(reason){setSelected(item.id);setError(`${t('绑定')} ${index+1} · ${t((reason as Error).message)}`);return;}
  }
  setBusy(true);
  try{
   await onApply(cards.map((item:any)=>({...item.binding,Curve:item.binding.Curve||privateEffectCurve()})));
  }catch(reason){setError(String(reason instanceof Error?reason.message:reason).replace(/^Error invoking remote method '[^']+': Error: /,''));}
  finally{setBusy(false);}
 }
 return <Dialog title={t('接口绑定')+' · '+label} onClose={onClose} onApply={apply} busy={busy}>
  <div className="effect-binding-layout">
   <aside className="effect-binding-rail" aria-label={t('绑定列表')}>
    <div className="effect-binding-rail-header"><strong>{t('绑定')}</strong>
     {catalog.multipleEffectBindings&&<IconButton type="button" icon="plus" label={t('添加绑定')} onClick={add}/>}</div>
    <div className="effect-binding-cards">
     {cards.map((item:any,index:number)=>{
      const source=shownEffectSource(item.binding.Source);
      return <button type="button" className="effect-binding-card" key={item.id} aria-pressed={selected===item.id}
       aria-label={`${t('绑定')} ${index+1}`} onClick={()=>{setSelected(item.id);setError('');}}>
       <Icon name="link"/><span><strong>{source.Interface||t('未绑定接口')}</strong>
        {source.Branch&&<small>{source.Branch}</small>}</span></button>;
     })}
    </div>
    {catalog.multipleEffectBindings&&cards.length>1&&<button type="button" className="effect-remove-binding" onClick={remove}>
     <Icon name="trash"/>{t('移除当前绑定')}</button>}
   </aside>
   <div className="effect-binding-detail">
    <BindingEditor key={card.id} row={card.binding} catalog={catalog} post={post} patch={patch} changeType={changeType}/>
    {error&&<p className="effect-binding-error" role="alert">{error}</p>}
   </div>
  </div>
 </Dialog>;
}

function BindingEditor({row,catalog,post,patch,changeType}:any){
 const [showFilters,setShowFilters]=useState(false),[point,setPoint]=useState(0);
 const objectId=useId();
 const source=shownEffectSource(row.Source);
 const branches=catalog.branches||[],methods=branches.find((branch:any)=>branch.name===source.Branch)?.interfaces||[];
 const rawFilter=source.Filter||'CurrentViewpoint';
 const [manualIndex,setManualIndex]=useState(/^#\d+$/.test(rawFilter)?rawFilter:'#1');
 const filter=rawFilter.startsWith('#')?'None':rawFilter;
 const indexes=Array.from(new Set([...Array.from({length:10},(_,index)=>`#${index+1}`),manualIndex]));
 const setSource=(values:any)=>patch({Source:{Branch:source.Branch||'',Interface:source.Interface||'',Filter:rawFilter,Params:source.Params||[],...values}});
 const domain=row.Domain??'',range=row.Range??'',inputs=editableParts(domain);
 const curve=row.Curve||privateEffectCurve();
 const reversed=curve.ParentType==='Bezier'&&row.Direction==='Reverse';
 const setParts=(parts:typeof inputs)=>patch({Domain:parts.map(part=>interval(part.min,part.max,part.left,part.right)).join(' or ')});
 const editPart=(index:number,fields:Partial<(typeof inputs)[number]>)=>setParts(inputs.map((part,i)=>i===index?{...part,...fields}:part));
 const setBounds=(axis:'x'|'y',min:number,max:number,index=0)=>{
  if(axis==='x'){
   const part=inputs[index];
   if(part&&(min!==max||part.left&&part.right))editPart(index,{min,max});
  }else patch({Range:interval(min,max)});
 };
 const addPoint=()=>{const result=insertPoint(curve);if(result){patch({Curve:result.data});setPoint(result.index);}};
 const deletePoint=()=>{patch({Curve:removePoint(curve,point)});setPoint(point-1);};
 return <>
  <div className="effect-binding-source">
   <label>{t('分支名')}<select aria-label={t('分支名')} value={source.Branch||''} onChange={event=>{
    const name=event.target.value,available=branches.find((branch:any)=>branch.name===name)?.interfaces||[];
    setSource({Branch:name,Interface:available.includes(source.Interface)?source.Interface:available[0]||'',Params:[]});
   }}><option value="" disabled>{t('请选择分支')}</option>{source.Branch&&!branches.some((branch:any)=>branch.name===source.Branch)&&<option>{source.Branch}</option>}
    {branches.map((branch:any)=><option key={branch.name}>{branch.name}</option>)}</select></label>
   <label>{t('接口名')}<select aria-label={t('接口名')} value={source.Interface||''} disabled={!source.Branch}
    onChange={event=>setSource({Interface:event.target.value,Params:[]})}>
    <option value="" disabled>{t('请选择接口')}</option>{source.Interface&&!methods.includes(source.Interface)&&<option>{source.Interface}</option>}
    {methods.map((method:string)=><option key={method}>{method}</option>)}</select></label>
   <div className="effect-binding-object"><label htmlFor={objectId}>{t('对象下标')}</label>
    <div><select id={objectId} disabled={filter!=='None'} value={filter==='None'?manualIndex:''} onChange={event=>{
     setManualIndex(event.target.value);setSource({Filter:event.target.value});
    }}>{filter!=='None'&&<option value="">{t('由过滤规则选择')}</option>}{indexes.map(index=><option key={index}>{index}</option>)}</select>
    <IconButton type="button" icon="filter" label={t('过滤规则')} aria-expanded={showFilters} onClick={()=>setShowFilters(value=>!value)}/></div></div>
  </div>
  <div className="effect-binding-content">
   <div className="effect-plot-panel">
    <EffectMappingPlot domain={domain} range={range} inputParts={inputs} curve={curve} reversed={reversed} selected={point} onSelect={setPoint}
     onBounds={setBounds} onCurve={curve=>patch({Curve:curve})} controls={<>
     <label>{t('曲线类型')}<select aria-label={t('曲线类型')} value={curve.ParentType} onChange={event=>{changeType(event.target.value);setPoint(0);}}>
     {Object.entries(curveTypes).filter(([type])=>type!=='LinearPolyline'||catalog.multipleEffectBindings||curve.ParentType===type).map(([type,label])=><option key={type} value={type}>{t(label)}</option>)}</select></label>
     {curve.ParentType==='Bezier'&&catalog.bezierMappingDirection&&<label className="effect-mapping-direction">
      {t('映射方向')}<select aria-label={t('映射方向')} value={reversed?'Reverse':'Forward'}
       onChange={event=>patch({Direction:event.target.value==='Reverse'?'Reverse':undefined})}>
       <option value="Forward">{t('正向映射')}</option>
       <option value="Reverse">{t('反向映射')}</option>
      </select>
     </label>}
     {curve.Points&&<><IconButton type="button" icon="plus" label={t('添加曲线节点')} onClick={addPoint}/>
      <IconButton type="button" icon="trash" label={t('移除曲线节点')} disabled={point<=0||point>=curve.Points.length-1} onClick={deletePoint}/></>}
    </>}/>
   </div>
   <aside className="effect-binding-inspector">
    {showFilters?<fieldset><legend>{t('过滤规则')}</legend>{['None',...(catalog.filters||[])].map(name=>
     <label className="effect-filter-choice" key={name}><input type="radio" name="effect-filter" checked={filter===name} onChange={()=>{
      setSource({Filter:name==='None'?manualIndex:name});setShowFilters(false);
     }}/>{t(filterLabels[name]||name)}</label>)}</fieldset>:
     <fieldset><legend>{t(filterLabels[filter]||filter)}</legend><div className="effect-index-list">{indexes.map(index=>
      <label key={index}><input type="radio" name="effect-index" checked={filter==='None'&&manualIndex===index} disabled={filter!=='None'}
       onChange={()=>{setManualIndex(index);setSource({Filter:index});}}/>{index}</label>)}</div></fieldset>}
    <fieldset className="effect-boundaries"><legend>{t('映射边界')}</legend>
     <BoundaryExpression label={t('定义域')} value={domain} onChange={Domain=>patch({Domain})}/>
     <BoundaryExpression label={t('值域')} value={range} output onChange={Range=>patch({Range})}/>
    </fieldset>
   </aside>
  </div>
  <details className="effect-binding-options"><summary>{t('调用参数')} ({source.Params?.length||0})</summary>
   <DraftPreview.Provider value={null}><CallParams value={source.Params||[]} onChange={(Params:any[])=>setSource({Params})}/></DraftPreview.Provider></details>
  {row.Curve?.ParentType==='CubicHermiteSpline'&&<details className="effect-binding-options"><summary>{t('曲线参数')}</summary>
   <CurveEditor compact data={row.Curve} onChange={curve=>patch({Curve:privateEffectCurve(curve)})}/></details>}
  {post&&<details className="effect-binding-options"><summary>{t('通道设置')}</summary><div className="effect-advanced-fields">
   <label>{t('平滑时间')}<input type="number" min="0" step="any" value={row.SmoothTime??0}
    onChange={event=>patch({SmoothTime:event.target.valueAsNumber||0})}/></label>
    <label>{t('生效条件')}<select value={row.Reachability||'Always'} onChange={event=>patch({Reachability:event.target.value})}>
     <option value="Always">{t('始终')}</option><option value="WhenViewpoint">{t('当前视点')}</option></select></label>
  </div></details>}
  {row.Source&&<div className="effect-binding-options effect-binding-clear"><button type="button"
   onClick={()=>patch({Source:undefined})}><Icon name="unlink"/>{t('清除接口绑定')}</button></div>}
 </>;
}

