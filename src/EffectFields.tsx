import Icon from './Icon';
import FormattedInputBox from './FormattedInputBox';
import {domainFormat,rangeFormat} from './effectSetFormats.mjs';
import {referenceType} from './assetPaths.mjs';
import HelpTip from './HelpTip';
import {useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {t} from './i18n';
import AssetSlot from './AssetSlot';
import {constantEffectSet} from './effectSets.mjs';

export function EffectSetField({value,onChange,path,domain,readOnly=false,displayValue}:any) {
  const output=path!=='Domain',id=useId();
  const [draft,setDraft]=useState(value??''),[error,setError]=useState('');
  const host=useRef<HTMLDivElement>(null),pending=useRef<Promise<void>|null>(null);
  useEffect(()=>{setDraft(value??'');setError('');},[value]);
  const format=output?rangeFormat:domainFormat;
  const problem=format.validate(draft)||(output&&constantEffectSet(domain)&&!constantEffectSet(draft,true)?'单点定义域必须对应单点值域':'');
  function commit(){
    if(pending.current)return pending.current;
    if(readOnly||draft===value)return Promise.resolve();
    if(problem)return Promise.reject(Error(path+' · '+t(problem)));
    const job=Promise.resolve().then(()=>onChange(draft)).then(result=>{
      if(result===undefined)throw Error(t('修改未提交，请重试'));
    }).catch(reason=>{setError(reason.message);throw reason;}).finally(()=>{pending.current=null;});
    pending.current=job;return job;
  }
  useLayoutEffect(()=>{
    const node=host.current!;
    const flush=(event:Event)=>(event as CustomEvent).detail.push(commit());
    node.addEventListener('commit-range',flush);
    return ()=>node.removeEventListener('commit-range',flush);
  });
  const hint=output?'值域是增量贡献范围，例如 [-20,0] 或 {5}；单点值域可省略曲线。':'支持区间、单点和并集，例如 [0,300] or [600,999) or {500}。域外当帧不贡献，所有片段共享上下界归一化；false / true 按 0 / 1 处理。';
  return <div ref={host} className="effect-set-field" data-range-interval>
    <div className="field">
      <div className="field-label"><label htmlFor={id}>{t(output?'增量值域':'定义域')}</label><HelpTip label={t(output?'增量值域':'定义域')+' '+t('说明')}>{t(hint)}</HelpTip></div>
      <div className="field-control">{readOnly?<span>{displayValue??value}</span>:
        <FormattedInputBox id={id} label={path} format={format} value={draft} error={problem||error}
          onChange={text=>{setDraft(text);setError('');}} onCommit={()=>void commit().catch(()=>{})}/>}</div>
    </div>
    {readOnly&&problem&&<p className="field-hint effect-set-error" role="alert">{t(problem)}</p>}
  </div>;
}

export function EffectOutput({value,onChange,onRange,domain,path,assets,onNavigate,hideRange=false,hasReference=false,compactRemove=false}:any) {
  const constant=constantEffectSet(value.Range,true);
  const unexpected=Object.keys(value).filter(key=>key!=='Type'&&key!=='Range'&&key!=='Curve'&&!(hasReference&&key==='Reference'));
  const hasCurve=referenceType(value.Curve)==='Curve';
  return <div className="effect-output">
    {unexpected.length>0&&<p className="effect-set-error" role="alert">{t('存在旧版或未知字段：')}{unexpected.join(', ')}</p>}
    {!hideRange&&<EffectSetField value={value.Range} domain={domain} path={path+'.Range'} onChange={onRange}/>}
    <AssetSlot compact={hideRange} value={value.Curve} type="Curve" assets={assets} label={path+'.Curve'} onNavigate={onNavigate} onChange={(Curve:any)=>onChange({...value,Curve})}/>
    {!hasCurve&&(!constant||value.Curve!==undefined)&&<small className="range-error" role="alert">{t(value.Curve!==undefined?'曲线必须引用已登记文档，请选择曲线或重新载入。':'非单点值域必须指定曲线。')}</small>}
    {constant&&value.Curve!==undefined&&<button className="effect-remove-curve" title={t('移除常量映射曲线')} aria-label={t('移除常量映射曲线')} onClick={()=>{const next={...value};delete next.Curve;onChange(next);}}>{compactRemove?<Icon name="trash" size={14}/>:t('移除常量映射曲线')}</button>}
  </div>;
}
