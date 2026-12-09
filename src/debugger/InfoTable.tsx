import {t,tt} from '../i18n';
import {useEffect,useRef} from "react";
import {valueText,type Frame} from "./model";
import {sampleRow,seriesLabel,type Series} from "./xy";

type Props={series:Series[];paused:boolean;a?:Frame;b?:Frame;latest:(series:Series)=>Frame|undefined;
  index:(series:Series,frame?:Frame)=>number|undefined;
  selected?:string;busy:boolean;onSelect:(series:Series)=>void;onColor:(series:Series,color:string)=>void;
  onRemovePoint:(series:Series,value:number)=>void};

function ColorControl({name,color,disabled,save}:{name:string;color:string;disabled:boolean;save:(color:string)=>void}) {
  const input=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    const element=input.current!;
    const change=()=>save(element.value);
    element.addEventListener("change",change);
    return ()=>element.removeEventListener("change",change);
  },[save]);
  return <input ref={input} type="color" aria-label={tt`${name} 颜色`} defaultValue={color} disabled={disabled}/>;
}

function difference(a:ReturnType<typeof sampleRow>,b:ReturnType<typeof sampleRow>,unit:string) {
  if(typeof a?.Value==="number" && typeof b?.Value==="number") {
    const change=b.Value-a.Value;
    return (change>0?"+":"")+valueText({...b,Value:change},unit);
  }
  if(typeof a?.Value==="boolean" && typeof b?.Value==="boolean") return a.Value===b.Value ? t("相同") : t("已变化");
  return "—";
}

export default function InfoTable({series,paused,a,b,latest,index,selected,busy,onSelect,onColor,onRemovePoint}:Props) {
  return <section className="info-pane" aria-labelledby="info-title">
    <h2 id="info-title">{t("信息表")}</h2>
    <div className="info-scroll"><table>
      <thead><tr><th scope="col">{t("采样项 / 对象")}</th>{paused ? <>
        <th scope="col" className="read-a">A{a && tt` · ${a.frame} 帧`}</th>
        <th scope="col" className="read-b">B{b && tt` · ${b.frame} 帧`}</th><th scope="col">{t("变化")}</th>
      </> : <th scope="col">{t("当前值")}</th>}</tr></thead>
      <tbody>{series.map(item=>{
        const unit=item.schema?.Unit ?? "";
        const left=sampleRow(a,item),right=sampleRow(b,item);
        const label=paused ? seriesLabel(item,left && a ? index(item,a) : undefined,right && b ? index(item,b) : undefined)
          : seriesLabel(item,index(item));
        return <tr key={item.key} data-selected={selected===item.key}>
          <th scope="row"><div className="info-curve"><ColorControl key={item.color} name={label} color={item.color} disabled={busy}
            save={color=>onColor(item,color)}/><button type="button" aria-pressed={selected===item.key}
            onClick={()=>onSelect(item)} title={label}>{label}</button></div>
            {!!item.points.length && <div className="info-points">{item.points.map(value=><button type="button" key={value}
              disabled={busy} aria-label={tt`移除打点 ${value}${unit?` ${unit}`:""}`} onClick={()=>onRemovePoint(item,value)}>
              {value}{unit && ` ${unit}`} ×</button>)}</div>}
          </th>
          {paused ? <><td>{valueText(left,unit)}</td><td>{valueText(right,unit)}</td><td>{difference(left,right,unit)}</td></> :
            <td>{valueText(sampleRow(latest(item),item),unit)}</td>}
        </tr>;
      })}{!series.length && <tr><td colSpan={paused?4:2} className="info-empty">{t("勾选接口和对象以显示曲线")}</td></tr>}</tbody>
    </table></div>
  </section>;
}
