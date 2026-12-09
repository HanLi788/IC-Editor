import {t,useLanguage} from '../i18n';
import {memo,useEffect,useId,useRef} from "react";

type Props = {names:string[]; selected:Set<string>; toggle:(name:string, checked:boolean)=>void};

function EventFilter({names,selected,toggle}:Props) {
  useLanguage();
  const id=useId();
  const menu=useRef<HTMLDetailsElement>(null);
  const count=names.filter(name=>selected.has(name)).length;
  useEffect(()=>{
    const dismiss=(event:PointerEvent)=>{
      if(menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open=false;
    };
    document.addEventListener("pointerdown",dismiss);
    return ()=>document.removeEventListener("pointerdown",dismiss);
  },[]);
  return <details className="event-filter" ref={menu} onKeyDown={e=>{
    if(e.key!=="Escape" || !e.currentTarget.open) return;
    e.currentTarget.open=false;
    e.currentTarget.querySelector("summary")?.focus();
  }}>
    <summary className="endpoint" aria-controls={id}>{t("事件")}{count ? ` · ${count}` : ""}</summary>
    <div className="event-options" id={id} role="group" aria-label={t("显示事件")}>
      {names.length ? names.map(name=><label key={name}>
        <input type="checkbox" checked={selected.has(name)} onChange={e=>toggle(name,e.target.checked)} />
        {name}
      </label>) : <p>{t("等待游戏事件目录")}</p>}
    </div>
  </details>;
}

export default memo(EventFilter);
