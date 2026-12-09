import {t,tt,useLanguage} from '../i18n';
import {Fragment,memo,useState} from "react";
import {branchMembers,interfaceKey,memberLabel,objectKey,type Call,type Catalog,type InterfaceChoice,type Member,type Panel} from "./model";

type Target=Pick<Call,"Session"|"ObjectId">;
type Props={catalog:Catalog;session:string;members:Member[];panel?:Panel;busy:boolean;
  onInterface:(choice:InterfaceChoice,checked:boolean)=>void;
  onObject:(choice:InterfaceChoice,object:Target,checked:boolean)=>void;
  onFields:(choice:InterfaceChoice)=>void};

const wrapName=(name:string)=>name.split(/(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/).map((part,index)=>
  <Fragment key={index}>{index>0 && <wbr/>}{part}</Fragment>);

export default memo(function SamplingTree({catalog,session,members,panel,busy,onInterface,onObject,onFields}:Props) {
  useLanguage();
  const [selection,select]=useState<{branch:string;name?:string}>();
  const calls=panel?.calls ?? [];
  const branches=[...new Set([...Object.keys(catalog),...calls.map(call=>call.Branch)])].sort();
  const branch=selection?.branch ?? calls[0]?.Branch;
  const names=branch ? [...new Set([...Object.keys(catalog[branch] ?? {}),
    ...calls.filter(call=>call.Branch===branch).map(call=>call.Interface)])].sort() : [];
  const name=selection?.name ?? (selection ? undefined : calls[0]?.Interface);
  const choice=branch && name && names.includes(name) ? {Branch:branch,Interface:name} : undefined;
  const configured=choice ? calls.filter(call=>interfaceKey(call)===interfaceKey(choice) && call.ObjectId!==undefined) : [];
  const live=choice ? branchMembers(choice.Branch,members) : [];

  return <section className="sampling-tree" aria-label={t("采样选择")}>
    <div role="group" aria-label={t("分支名")}><h2>{t("分支名")}</h2><div className="sampling-options">
      {branches.map(item=><button type="button" key={item} title={item} aria-label={item} aria-pressed={item===branch}
        onClick={()=>select({branch:item})}>{wrapName(item)}</button>)}
    </div></div>
    <div role="group" aria-label={t("接口名")}><h2>{t("接口名")}</h2><div className="sampling-options">
      {branch && names.map(method=>{
        const item={Branch:branch,Interface:method};
        const checked=panel?.enabledInterfaces?.includes(interfaceKey(item)) ?? false;
        return <div className="sampling-method" key={method} data-current={method===name}>
          <input type="checkbox" aria-label={tt`采样接口 ${method}`} disabled={busy} checked={checked}
            onChange={e=>{select({branch,name:method});onInterface(item,e.target.checked);}}/>
          <button type="button" aria-pressed={method===name} title={method} aria-label={method}
            onClick={()=>select({branch,name:method})} onDoubleClick={()=>onFields(item)}
            onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();select({branch,name:method});onFields(item);}}}>{wrapName(method)}</button>
        </div>;
      })}
      {!branch && <p>{t("选择分支")}</p>}
    </div></div>
    <div role="group" aria-label={t("对象下标")}><h2>{t("对象下标")}</h2><div className="sampling-options">
      {choice && live.map(member=>{
        const object={Session:session,ObjectId:member.ObjectId};
        const key=objectKey(object),label=memberLabel(member,[member]);
        const checked=configured.some(call=>objectKey(call)===key && call.recording!==false);
        return <label key={key} title={label}><input type="checkbox" aria-label={tt`采样对象 ${label}`} checked={checked}
          disabled={busy} onChange={e=>onObject(choice,object,e.target.checked)}/><span>{label}</span></label>;
      })}
      {!choice ? <p>{t("选择接口")}</p> : !live.length && <p>{t("暂无在线对象")}</p>}
    </div></div>
  </section>;
});
