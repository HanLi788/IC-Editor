import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {EffectOutput,EffectSetField} from './EffectFields';
import HelpTip from './HelpTip';
import Icon from './Icon';
import PostValueInput from './PostValueInput';
import {matchesPostChannel,postChannelLabel,postGroupIcon,postGroupLabel} from './postProcessingLabels.mjs';
import {postChannelHelp,postChannelSummary} from './postChannelHelp.mjs';
import {t,useLanguage,type Language} from './i18n';
import './postChannelGroups.css';

type Channel={name:string;group:string;default:number;component?:string;native?:string};
function ChannelHelp({channel,language}:{channel:Channel;language:Language}){
 return <HelpTip label={postChannelLabel(channel,language)+' '+t('说明')}>{postChannelHelp(channel,language)}</HelpTip>;
}

function ChannelPicker({group,available,language,onAdd,onClose}:{
 group:string;available:Channel[];language:Language;onAdd:(channel:Channel)=>void;onClose:()=>void;
}){
 const [query,setQuery]=useState('');
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  const node=dialog.current!;
  node.showModal();
  return ()=>node.close();
 },[]);
 const matches=available.filter(channel=>matchesPostChannel(channel,query));
 const title=postGroupLabel(group,language)+' · '+t('添加通道');
 return createPortal(<dialog ref={dialog} className="post-picker" aria-label={title}
  onCancel={onClose} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();onClose();}}}
  onClick={e=>{if(e.target===dialog.current)onClose();}}>
  <div className="post-picker-body">
   <header><h2>{title}</h2><button type="button" aria-label={t('关闭')} onClick={onClose}><Icon name="close"/></button></header>
   <input autoFocus type="search" aria-label={t('搜索通道')} placeholder={t('搜索通道')} value={query} onChange={e=>setQuery(e.target.value)}/>
   <ul>{matches.map(channel=><li key={channel.name}>
    <button type="button" className="post-choice" onClick={()=>onAdd(channel)}>{postChannelLabel(channel,language)}</button>
    <ChannelHelp channel={channel} language={language}/>
   </li>)}</ul>
   {!matches.length&&<p role="status">{t('没有匹配的通道')}</p>}
  </div>
 </dialog>,document.body);
}

export default function PostChannelGroups({channels,outputs,numeric,domain,assets,onNavigate,onField,onTransform}:{
 channels:Channel[];outputs:Record<string,any>;numeric:boolean;domain:any;assets:any[];onNavigate:Function;onField:Function;onTransform:Function;
}){
 const language=useLanguage();
 const [active,setActive]=useState(''),[picker,setPicker]=useState('');
 const body=useRef<HTMLDivElement>(null);
 const nav=useRef<HTMLElement>(null);
 const grouped=new Map<string,Channel[]>();
 for(const channel of channels){
  if(!grouped.has(channel.group))grouped.set(channel.group,[]);
  grouped.get(channel.group)!.push(channel);
 }
 const selection=active||channels[0]?.group;
 useEffect(()=>{
  const rail=nav.current,button=rail?.querySelector<HTMLElement>('[aria-current]');
  if(!rail||!button)return;
  const item=button.getBoundingClientRect(),bounds=rail.getBoundingClientRect();
  if(item.top<bounds.top)rail.scrollTop+=item.top-bounds.top;
  else if(item.bottom>bounds.bottom)rail.scrollTop+=item.bottom-bounds.bottom;
 },[selection]);
 function locate(group:string){
  const section=Array.from(body.current!.children).find(el=>el.getAttribute('data-post-group')===group) as HTMLElement;
  body.current!.scrollTop=section.offsetTop;
  setActive(group);
 }
 function followScroll(){
  const container=body.current!;
  const sections=Array.from(container.children) as HTMLElement[];
  const current=sections.filter(section=>section.offsetTop<=container.scrollTop+2).at(-1);
  if(current)setActive(current.dataset.postGroup!);
 }
 function add(channel:Channel){
  onTransform((current:any)=>{
   if(Object.hasOwn(current.Outputs||{},channel.name))return;
   const initial=numeric?{Range:'{0}'}:channel.default;
   return {...current,Outputs:{...current.Outputs,[channel.name]:initial}};
  });
  setPicker('');
 }
 function remove(name:string){
  onTransform((current:any)=>{
   if(!Object.hasOwn(current.Outputs||{},name))return;
   const next={...current.Outputs};
   delete next[name];
   return {...current,Outputs:next};
  });
 }
 if(!grouped.size)return null;
 return <div className="post-groups">
  <nav ref={nav} className="post-group-nav" aria-label={t('后处理分组')}>
   {Array.from(grouped,([group,items])=><button key={group} type="button" aria-current={selection===group?'location':undefined}
    onClick={()=>locate(group)}><Icon name={postGroupIcon(group)}/><span>{postGroupLabel(group,language)}</span>
    <small>{items.filter(c=>Object.hasOwn(outputs,c.name)).length}</small></button>)}
  </nav>
  <div className="post-group-list" ref={body} onScroll={followScroll}>
   {Array.from(grouped,([group,items])=>{
    const enabled=items.filter(c=>Object.hasOwn(outputs,c.name));
    return <section key={group} className="post-group" data-post-group={group} aria-label={postGroupLabel(group,language)}>
     <h3>{postGroupLabel(group,language)}</h3>
     {!!enabled.length&&<div className="post-table-wrap"><table className={'range-table '+(numeric?'post-numeric-table':'post-value-table')}>
      <thead><tr><th>{t('通道')}</th><th>{t(numeric?'增量值域':'值')}</th>{numeric&&<th>{t('映射曲线')}</th>}<th>{t('描述')}</th><th aria-label={t('移除通道')}/></tr></thead>
      <tbody>{enabled.map(channel=>{
       const name=channel.name,label=postChannelLabel(channel,language),output=outputs[name];
       const removeLabel=t('移除通道')+' · '+label;
       return <tr key={name} data-post-channel={name}>
        <th scope="row"><span title={name}>{label}</span></th>
        {numeric?<><td><EffectSetField path={'Outputs.'+name+'.Range'} domain={domain} value={output?.Range}
         onChange={(range:string)=>onField(['Outputs',name,'Range'],range,output?.Range)}/></td>
         <td>{output&&<EffectOutput hideRange path={'Outputs.'+name} domain={domain} value={output} assets={assets} onNavigate={onNavigate}
          onChange={(next:any)=>onField(['Outputs',name],next,output)}/>}</td></>:
         <td><PostValueInput channel={channel} value={output} onValue={(next:number,base:any)=>onField(['Outputs',name],next,base)}/></td>}
        <td className="post-channel-description">{postChannelSummary(channel,language)}<ChannelHelp channel={channel} language={language}/></td>
        <td><button type="button" className="post-remove" aria-label={removeLabel} title={removeLabel} onClick={()=>remove(name)}><Icon name="trash"/></button></td>
       </tr>;
      })}</tbody></table></div>}
     <button className="post-group-add" type="button" disabled={enabled.length===items.length} onClick={()=>setPicker(group)}>
      <Icon name="plus"/>{t('添加通道')}</button>
    </section>;
   })}
  </div>
  {picker&&<ChannelPicker group={picker} available={(grouped.get(picker)||[]).filter(c=>!Object.hasOwn(outputs,c.name))}
   language={language} onAdd={add} onClose={()=>setPicker('')}/>}
 </div>;
}
