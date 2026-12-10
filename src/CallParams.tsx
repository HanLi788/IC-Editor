import MetadataInput from './MetadataInput';
import NumericInput from './NumericInput';
import {t,tt} from './i18n';
import {IconButton} from './Icon';
export default function CallParams({value,onChange}:any){
  const update=(i:number,v:any)=>onChange(value.map((old:any,n:number)=>n===i?v:old));
  const move=(i:number,step:number)=>{const copy=[...value];[copy[i],copy[i+step]]=[copy[i+step],copy[i]];onChange(copy);};
  return <div className="call-params">{value.map((v:any,i:number)=><div className="call-param" key={i}><b>{i+1}</b><select aria-label={tt`参数 ${i+1} 类型`} value={typeof v} onChange={e=>update(i,e.target.value==='number'?0:e.target.value==='boolean'?false:'')}><option value="number">{t("数字")}</option><option value="string">{t("字符串")}</option><option value="boolean">{t("布尔值")}</option></select>{typeof v==='boolean'?<select aria-label={tt`参数 ${i+1} 值`} value={String(v)} onChange={e=>update(i,e.target.value==='true')}><option value="true">true</option><option value="false">false</option></select>:typeof v==='number'?<NumericInput single name={tt`参数 ${i+1} 值`} value={{Value:v}} previewParts={['Source','Params',i]}
 validate={(_:string,n:number)=>Number.isFinite(n)?'':'请输入完整的有限数值'} onChange={(next:any)=>update(i,next.Value)}/>:<MetadataInput name={tt`参数 ${i+1} 值`} value={v} onChange={(next:string)=>update(i,next)}/>}<IconButton type="button" icon="up" label={tt`上移参数 ${i+1}`} disabled={i===0} onClick={()=>move(i,-1)}/><IconButton type="button" icon="down" label={tt`下移参数 ${i+1}`} disabled={i===value.length-1} onClick={()=>move(i,1)}/><IconButton type="button" icon="close" label={tt`移除参数 ${i+1}`} onClick={()=>onChange(value.filter((_:any,n:number)=>n!==i))}/></div>)}<button type="button" onClick={()=>onChange([...value,0])}>{t("添加调用参数")}</button></div>;
}
