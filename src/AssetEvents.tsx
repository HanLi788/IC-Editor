import {useId,useRef,useState} from 'react';
import {t} from './i18n';
import './assetEvents.css';

const phaseLabels = {Enter:'进入事件', Exit:'退出事件', Update:'更新事件', Change:'切换视点事件'};
type Phase = keyof typeof phaseLabels;
type Events = Partial<Record<Phase,string>>;
type EventAsset = {Events?:Events};

function EventPicker({phase, value, paths, occupied, unsupported, onChange}:{
  phase:Phase; value:string; paths:string[]; occupied:Set<string>; unsupported:boolean;
  onChange:(value?:string)=>void;
}) {
  const id = useId();
  const popup = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [query,setQuery] = useState('');
  const label = t(phaseLabels[phase]);
  const matches = paths.filter(path=>path.toLowerCase().includes(query.trim().toLowerCase()));
  const issue = unsupported ? '此装置不支持切换视点' : value && !paths.includes(value) ? '事件已不存在' :
    value && occupied.has(value) ? '事件路径重复' : '';

  function choose(next:string) {
    popup.current?.hidePopover();
    if (next !== value) onChange(next);
  }
  return <div className="event-binding">
    <span>{label}</span>
    <button type="button" className="event-trigger" popoverTarget={id} aria-haspopup="dialog" aria-label={label} onClick={()=>setQuery('')}
      title={value} aria-invalid={!!issue} disabled={unsupported}>
      <span>{value || t('选择事件')}</span><span className="event-trigger-arrow" aria-hidden="true">▾</span>
    </button>
    {value && <button type="button" aria-label={t('清除')+' '+label} onClick={()=>onChange()}>×</button>}
    {issue && <small role="status">{t(issue)}</small>}
    <div id={id} ref={popup} popover="auto" role="dialog" aria-label={label} className="event-popover"
      onToggle={event=>{if(event.newState==='open')search.current?.focus();}}
      onKeyDown={event=>{
        if(event.key!=='ArrowDown' && event.key!=='ArrowUp')return;
        const buttons=Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'));
        const index=buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next=event.key==='ArrowDown'?Math.min(index+1,buttons.length-1):index-1;
        event.preventDefault();
        if(next<0)search.current?.focus();else buttons[next]?.focus();
      }}>
      <input type="search" ref={search} aria-label={t('搜索事件')} placeholder={t('搜索事件')} value={query}
        onChange={event=>setQuery(event.target.value)} onKeyDown={event=>{
          if(event.key==='Enter' && !event.nativeEvent.isComposing){
            const first=matches.find(path=>!occupied.has(path));
            if(first){event.preventDefault();choose(first);}
          }
        }}/>
      <div className="event-options">{matches.map(path=><button type="button" key={path}
        disabled={occupied.has(path)} aria-pressed={value===path} onClick={()=>choose(path)}>{path}</button>)}
        {!matches.length && <small role="status">{t('没有匹配的事件')}</small>}
      </div>
    </div>
  </div>;
}

export default function AssetEvents({events={},paths,rigSpace,onTransform,phaseFilter}:{
  events?:Events; paths:string[]; rigSpace?:string; phaseFilter?:string; onTransform:(update:(asset:EventAsset)=>EventAsset)=>void;
}) {
  const phases:Phase[]=['Enter','Exit'];
  const canChange=rigSpace!=='Idle' && rigSpace!=='Roam';
  if(rigSpace)phases.push('Update');
  if(rigSpace && (canChange || events?.Change))phases.push('Change');
  const needsPair=!!(events?.Enter || events?.Exit || events?.Update) && !(events?.Enter && events?.Exit);
  function update(phase:Phase,value?:string) {
    onTransform(asset=>{
      const result={...asset}, next={...asset.Events};
      if(value)next[phase]=value;else delete next[phase];
      if(Object.keys(next).length)result.Events=next;else delete result.Events;
      return result;
    });
  }
  return <fieldset className="asset-events" data-detail-section={t('事件绑定')}><legend>{t('事件绑定')}</legend>
    {phases.filter(phase=>!phaseFilter||phaseFilter===phase).map(phase=><EventPicker key={phase} phase={phase} value={events?.[phase]??''} paths={paths}
      occupied={new Set(Object.entries(events??{}).filter(([key])=>key!==phase).map(([,path])=>path))}
      unsupported={phase==='Change' && !canChange} onChange={value=>update(phase,value)}/>)}
    {needsPair && <small role="status">{t('请同时选择进入和退出事件')}</small>}
  </fieldset>;
}
