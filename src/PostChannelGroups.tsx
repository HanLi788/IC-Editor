import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import HelpTip from './HelpTip';
import Icon from './Icon';
import PostValueInput from './PostValueInput';
import {matchesPostChannel,postChannelLabel,postGroupLabel} from './postProcessingLabels.mjs';
import {postChannelHelp,postChannelSummary} from './postChannelHelp.mjs';
import {t,useLanguage,type Language} from './i18n';
import './postChannelGroups.css';

type Channel={key:string;name:string;group:string;default:number;component?:string;native?:string;groupLabel?:unknown};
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
 const title=postGroupLabel(group,language,available[0]?.groupLabel)+' · '+t('选用通道');
 return createPortal(<dialog ref={dialog} className="post-picker" aria-label={title}
  onCancel={onClose} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();onClose();}}}
  onClick={e=>{if(e.target===dialog.current)onClose();}}>
  <div className="post-picker-body">
   <header><h2>{title}</h2><button type="button" aria-label={t('关闭')} onClick={onClose}><Icon name="close"/></button></header>
   <input autoFocus type="search" aria-label={t('搜索通道')} placeholder={t('搜索通道')} value={query} onChange={e=>setQuery(e.target.value)}/>
   <ul>{matches.map(channel=><li key={channel.key}>
    <button type="button" className="post-choice" onClick={()=>onAdd(channel)}>{postChannelLabel(channel,language)}</button>
    <ChannelHelp channel={channel} language={language}/>
   </li>)}</ul>
   {!matches.length&&<p role="status">{t('没有匹配的通道')}</p>}
  </div>
 </dialog>,document.body);
}

export default function PostChannelGroups({channels,outputs,onField,onTransform,showHeading=true}:{
 channels:Channel[];outputs:Record<string,any>;onField:Function;onTransform:Function;showHeading?:boolean;
}){
 const language=useLanguage();
 const [picker,setPicker]=useState('');
 const grouped=new Map<string,Channel[]>();
 for(const channel of channels){
  if(!grouped.has(channel.group))grouped.set(channel.group,[]);
  grouped.get(channel.group)!.push(channel);
 }
 function add(channel:Channel){
  onTransform((current:any)=>{
   if(Object.hasOwn(current.Outputs||{},channel.key))return;
   return {...current,Outputs:{...current.Outputs,[channel.key]:channel.default}};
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
  <div className="post-group-list">
   {Array.from(grouped,([group,items])=>{
    const enabled=items.filter(c=>Object.hasOwn(outputs,c.key)),title=postGroupLabel(group,language,items[0].groupLabel);
    return <section key={group} className="post-group" data-post-group={group} data-detail-section={title} aria-label={title}>
     {showHeading&&<h3>{title}</h3>}
     {!!enabled.length&&<div className="post-table-wrap"><table className="range-table post-value-table">
      <thead><tr><th>{t('通道')}</th><th>{t('值')}</th><th>{t('描述')}</th><th aria-label={t('取消选用通道')}/></tr></thead>
      <tbody>{enabled.map(channel=>{
       const name=channel.key,label=postChannelLabel(channel,language),output=outputs[name];
       const removeLabel=t('取消选用通道')+' · '+label;
       return <tr key={name} data-post-channel={name}>
        <th scope="row"><span title={name}>{label}</span></th>
        <td><PostValueInput channel={channel} value={output} onValue={(next:number,base:any)=>onField(['Outputs',name],next,base)}/></td>
        <td className="post-channel-description">{postChannelSummary(channel,language)}<ChannelHelp channel={channel} language={language}/></td>
        <td><button type="button" className="post-remove" aria-label={removeLabel} title={removeLabel} onClick={()=>remove(name)}><Icon name="trash"/></button></td>
       </tr>;
      })}</tbody></table></div>}
     <button className="post-group-add" type="button" disabled={enabled.length===items.length} onClick={()=>setPicker(group)}>
      <Icon name="link"/>{t('选用通道')}</button>
    </section>;
   })}
  </div>
  {picker&&<ChannelPicker group={picker} available={(grouped.get(picker)||[]).filter(c=>!Object.hasOwn(outputs,c.key))}
   language={language} onAdd={add} onClose={()=>setPicker('')}/>}
 </div>;
}
