import {t,tt} from '../i18n';
import {useLayoutEffect,useRef,useState} from "react";
import {returnFields,type Call,type Catalog,type Scalar} from "./model";

type Props={name:string;schema:Catalog[string][string];selected:string[];objects:{call:Call;label:string}[];
  busy:boolean;close:()=>void;save:(fields:string[],params:Record<string,string>)=>void};

const describe=(params:Scalar[])=>params.length ? params.map(value=>JSON.stringify(value)).join(", ") : t("无参数");

export default function FieldDialog({name,schema,selected,objects,busy,close,save}:Props) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [fields,setFields]=useState(selected);
  const [params,setParams]=useState<Record<string,string>>({});
  useLayoutEffect(()=>{
    const element=dialog.current!;
    const opener=document.activeElement;
    element.showModal();
    return ()=>{
      element.close();
      if(opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  },[]);
  return <dialog className="debug-field-dialog" ref={dialog} aria-labelledby="return-fields-title"
    onCancel={e=>{e.preventDefault();if(!busy) close();}}>
    <form onSubmit={e=>{e.preventDefault();save(fields,params);}}>
      <header><h2 id="return-fields-title">{t("返回字段")}</h2>
        <button type="button" aria-label={t("关闭返回字段")} disabled={busy} onClick={close}>×</button></header>
      <div className="field-options"><strong>{name}</strong>
        {returnFields(schema).map(field=>{
          const unit=(field ? schema.Fields?.[field] : schema)?.Unit;
          return <label key={field}><input type="checkbox" checked={fields.includes(field)} disabled={busy}
            onChange={e=>{
              const checked=e.currentTarget.checked;
              setFields(current=>checked ? [...current,field] : current.filter(value=>value!==field));
            }}/>
            {field || "返回值"}{unit && <small>{unit}</small>}</label>;
        })}
        {!!objects.length && schema.Params.length>1 && <fieldset><legend>{t("输入参数")}</legend>
          {objects.map(({call,label})=>{
            const id=call.cardId!;
            const value=params[id] ?? JSON.stringify(call.Params);
            return <label key={id}>{label}<select aria-label={tt`输入参数 ${label}`} value={value} disabled={busy}
              onChange={e=>setParams(current=>({...current,[id]:e.target.value}))}>
              {!schema.Params.some(option=>JSON.stringify(option)===value) && <option value={value}>{describe(call.Params)}</option>}
              {schema.Params.map(option=><option key={JSON.stringify(option)} value={JSON.stringify(option)}>{describe(option)}</option>)}
            </select></label>;
          })}
        </fieldset>}
      </div>
      <footer><button type="button" onClick={close} disabled={busy}>{t("取消")}</button><button className="primary" disabled={busy}>{t("确定")}</button></footer>
    </form>
  </dialog>;
}
