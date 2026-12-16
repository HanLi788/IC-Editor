import {useState} from 'react';
import MetadataInput from './MetadataInput';
import {PostDefaultInput} from './PostValueInput';
import {IconButton} from './Icon';
import {useEditorApi} from './EditorApi';
import {mpcName} from '../electron/mpc-path.mjs';
import {orderedEntries,postChannels,postSections} from './postChannelCatalog.mjs';
import {postChannelLabel} from './postProcessingLabels.mjs';
import {postChannelHelp} from './postChannelHelp.mjs';
import {t,useLanguage} from './i18n';
import './postChannelGroups.css';

function MpcBinding({section,onField,report}:any){
 const api=useEditorApi();
 const [busy,setBusy]=useState(false);
 const current=section.MPCPath;
 const parts=['Sections',section.Group,'MPCPath'];
 if(current===undefined)return <p className="range-error" role="alert">{parts.join('.')} · {t('无效的 MPC 对象路径')}</p>;
 const update=(next:string)=>onField(parts,next,current);
 async function browse(){
  setBusy(true);
  try{
   const selected=await api.chooseMpc(current);
   if(selected&&selected!==current)await update(selected);
  }catch(error){report(error);}
  finally{setBusy(false);}
 }
 return <div className="filter-parameter post-catalog-path">
  <span>{t('MPC 路径')}</span>
  <MetadataInput name={parts.join('.')} value={current} onChange={update}
   validate={(text:string)=>mpcName(text)?'':'无效的 MPC 对象路径'}/>
  <IconButton icon="folder" label={t('浏览材质参数集合')} disabled={busy} onClick={browse}/>
 </div>;
}

// 可选字段的增删以该通道为单位提交，保留原有键、排序和其他声明。
function ChannelRow({entry,channel,id,group,onField,editable,language}:any){
 const parts=['Sections',group,'Channels',id];
 const label=channel?postChannelLabel(channel,language):id;
 const parameter=channel?.mpc?channel.native:id;
 const description=channel?postChannelHelp(channel,language):'';
 function edit(field:'DisName'|'Description'|'Default',next?:string|number){
  if(next!==undefined&&Object.hasOwn(entry,field))return onField([...parts,field],next,entry[field]);
  const updated={...entry};
  if(next===undefined)delete updated[field];
  else updated[field]=next;
  return onField(parts,updated,entry);
 }
 function textCell(field:'DisName'|'Description',text:string,title?:string){
  return editable?<MetadataInput inline name={[...parts,field].join('.')} value={entry[field]}
   previewText={text} previewTitle={title??text} onChange={(next:string)=>edit(field,next)}/>:text;
 }
 return <tr data-catalog-channel={group+'.'+id}>
  <th scope="row" title={parameter}>{textCell('DisName',label,parameter)}</th>
  <td className="post-channel-description">{channel?textCell('Description',description):
   <span role="alert" className="range-error">{t('请检查分组和通道声明')}</span>}</td>
  <td className="post-catalog-default" title={channel?.mpc?t('留空沿用原值'):undefined}>
   {editable?<PostDefaultInput name={[...parts,'Default'].join('.')} channel={channel} value={entry.Default}
    onValue={(next?:number)=>edit('Default',next)}/>:entry.Default??channel?.default??'—'}
  </td>
 </tr>;
}

export default function PostChannelDocument({nativeChannels,group,...props}:any){
 const {value,onField,report}=props;
 const language=useLanguage();
 if(!group)return null;
 const section=postSections(value).find(s=>s.Group===group);
 const members=section?.Channels;
 if(!members||typeof members!=='object'||Array.isArray(members))return <p role="alert" className="range-error">{t('请检查分组和通道声明')}</p>;
 const channels=new Map<string,{mpc?:boolean;native:string}>(postChannels([section],nativeChannels).map(c=>[c.name,c] as const));
 return <div className="post-catalog">
  {section.Type==='MPC'&&<MpcBinding section={section} onField={onField} report={report}/>}
  <table className="range-table post-catalog-table" data-catalog-view={group}>
   <thead><tr><th>{t('通道')}</th><th>{t('描述')}</th><th>{t('默认值')}</th></tr></thead>
   <tbody>{orderedEntries(members).map(([id,entry])=>{
    const channel=channels.get(id);
    return <ChannelRow key={id} id={id} group={group} entry={entry} channel={channel} language={language}
     editable={channel&&value.SchemaVersion!==1&&!Object.hasOwn(entry,'Label')} onField={onField}/>;
   })}</tbody>
  </table>
 </div>;
}
