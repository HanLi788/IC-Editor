import {useMemo,useState} from 'react';
import {orderedParams} from '../electron/effect-params.mjs';
import EffectBindingDialog,{shownEffectSource} from './EffectBindingDialog';
import {useShelfLaunch} from './DialogShelf';
import {applyEffectBindings,channelEffect,effectBindings,effectChannelRow} from './effectChannels.mjs';
import Icon,{IconButton} from './Icon';
import ValueReferenceInput from './ValueReferenceInput';
import HelpTip from './HelpTip';
import {postChannelLabel,postGroupIcon,postGroupLabel} from './postProcessingLabels.mjs';
import {postChannelHelp,postChannelSummary} from './postChannelHelp.mjs';
import {postText} from './postChannelCatalog.mjs';
import {rangeChannels} from './rangeChannels.mjs';
import {t,useLanguage} from './i18n';
import './effectBinding.css';

type Channel={name:string;key?:string;type?:string;channel?:string;component?:string;group?:string;groupLabel?:unknown;native?:string};
const unavailable=new Set(['OffCenterOffsetX','OffCenterOffsetY','PerspectiveNearClipPlane']);

export default function ChannelEffectTable({value,assets,catalog,onTransform,kind,selectedGroup,postChannels}:any){
 const language=useLanguage(),post=kind==='PostEffect';
 const launch=useShelfLaunch();
 const [editing,setEditing]=useState<Channel>(),[folded,setFolded]=useState<Record<string,boolean>>({});
 const view=useMemo(()=>{
  try{return {asset:channelEffect(value,kind,assets),error:''};}
  catch(error){return {asset:null,error:(error as Error).message};}
 },[value,kind,assets]);
 const outputs=view.asset?.Outputs;
 if(!outputs)return <p role="alert" className="range-error">{t(view.error||'通道配置无效，请修复资产后重新载入')}</p>;
 const channels:Channel[]=post?postChannels:catalog.outputs||[];
 const keys=new Set(channels.map(channel=>channel.key??channel.name));
 const extra=Object.keys(outputs).filter(name=>!keys.has(name));
 const groups=new Map<string,Channel[]>();
 if(post){
  for(const channel of channels){
   const group=channel.group!;
   if(selectedGroup&&group!==selectedGroup)continue;
   if(!groups.has(group))groups.set(group,[]);
   groups.get(group)!.push(channel);
  }
 }else groups.set('',channels);
 const labelFor=(channel:Channel)=>{
  if(post)return postChannelLabel(channel,language);
  const entry=rangeChannels.find(([key])=>key===channel.channel);
  return (entry?t(entry[0]==='FOV'?'FOV':entry[1]):channel.name)+t('增量')+(channel.component?' '+channel.component:'');
 };
 const update=(name:string,transform:(row:any)=>any,reportError=true)=>onTransform((current:any)=>{
  const asset=channelEffect(current,kind,assets);
  return {...asset,Outputs:{...asset.Outputs,[name]:transform(asset.Outputs[name])}};
 },reportError);
 function bindingEditor(channel:Channel,close:()=>void){
  const name=channel.key??channel.name,label=labelFor(channel),fallback=effectChannelRow(channel,kind);
  const initial=effectBindings(outputs[name]??fallback);
  return <EffectBindingDialog label={label} initial={initial} catalog={catalog} post={post} onClose={close}
   onApply={async(bindings:any[])=>{
    await update(name,current=>{
     const row=current??fallback;
     if(JSON.stringify(effectBindings(row))!==JSON.stringify(initial))throw Error(t('绑定已变化，请重新打开弹窗'));
     return applyEffectBindings(row,bindings);
    },false);
    close();
   }}/>;
 }
 function editBindings(channel:Channel){
  if(launch)launch({id:channel.key??channel.name,kind:'effect',title:t('接口绑定')+' · '+labelFor(channel),render:close=>bindingEditor(channel,close)});
  else setEditing(channel);
 }
 function renderRow(channel:Channel){
  const {component}=channel,name=channel.key??channel.name,existing=outputs[name],row=existing??effectChannelRow(channel,kind);
  const description=postText(existing?.Description,language);
  const label=labelFor(channel),bindings=effectBindings(row).filter(binding=>binding.Source),writable=post||!unavailable.has(name);
  const bound=bindings.length>0;
  const writeHint=t(!writable?'当前 UE 适配尚未开放此通道':!bound?'请先绑定接口':'是否写入');
  const tooltip=bindings.map(binding=>{
   const source=shownEffectSource(binding.Source);
   return `${source.Branch}.${source.Interface}(${orderedParams(source.Params).map(({name,value})=>name+': '+JSON.stringify(value)).join(', ')})`;
  }).join('\n')||t('绑定接口');
  return <tr key={name} data-effect-channel={name} data-post-channel={post?name:undefined}
   data-written={row.bWrite} data-editing={(editing?.key??editing?.name)===name}>
   <td className="effect-write" title={writeHint}><input type="checkbox" aria-label={'Outputs.'+name+'.Write'} title={writeHint}
    disabled={!writable||!bound} checked={row.bWrite} onChange={event=>{
     const bWrite=event.target.checked;
     update(name,current=>{
      if(!current||!effectBindings(current).some(binding=>binding.Source))throw Error(t('请先绑定接口'));
      return {...current,bWrite};
     });
    }}/></td>
   <th scope="row"><span className="range-channel" title={name}>
    <Icon name={component?'channel-axis'+component:post?postGroupIcon(channel.group):'effect'}/>{label}</span></th>
   {post&&<td className="post-channel-description">{description||postChannelSummary(channel,language)}
    <HelpTip label={label+' '+t('说明')}>{description||postChannelHelp(channel,language)}</HelpTip></td>}
   {!post&&<td className="effect-reference">{component?<ValueReferenceInput name={'Outputs.'+name}
    value={row.Reference??'World'} kind="Vector" onChange={(Reference:string)=>update(name,current=>({...row,...current,Reference}))}/>:'——'}</td>}
   <td className="effect-channel-bind-cell"><IconButton icon="link" className="effect-channel-bind" data-bound={bound} data-binding-count={bindings.length}
    label={t('接口绑定')+' · '+label} title={tooltip} onClick={()=>editBindings(channel)}/></td>
  </tr>;
 }
 return <div className="effect-channel-workbench">
  {catalog.issues?.map((issue:any,index:number)=><p key={index} role="alert" className="range-error">{issue.message}</p>)}
  {extra.length>0&&<p role="alert" className="range-error">{t('未知效果通道')} {extra.join(', ')}</p>}
  <div className="effect-channel-scroll"><table className="effect-channel-list" data-post={post} aria-label={t('效果通道')}>
   <colgroup><col className="effect-write-col"/><col className={post?'effect-post-channel-col':undefined}/><col className={post?undefined:'effect-reference-col'}/><col className="effect-action-col"/></colgroup>
   <thead><tr><th scope="col" className="effect-write">{t('是否写入')}</th><th scope="col">{t('通道')}</th><th scope="col">{t(post?'描述':'参考系')}</th>
    <th scope="col" className="effect-channel-bind-cell">{t('接口绑定')}</th></tr></thead>
   {[...groups].map(([group,items],index)=>{
    const open=selectedGroup||!post||!(folded[group]??(index!==0&&!items.some(channel=>outputs[channel.key!])));
    const title=post?postGroupLabel(group,language,items[0]?.groupLabel):undefined;
    return <tbody key={group} data-detail-section={title} data-post-group={post?group:undefined}>{post&&!selectedGroup&&<tr className="effect-group-row"><th scope="rowgroup" colSpan={4}>
     <button type="button" aria-expanded={open} onClick={()=>setFolded(current=>({...current,[group]:open}))}>
      <Icon name={open?'down':'chevron'}/><Icon name={postGroupIcon(group)}/>{title}</button></th></tr>}
     {open&&items.map(renderRow)}</tbody>;
   })}
  </table></div>
  {editing&&bindingEditor(editing,()=>setEditing(undefined))}
 </div>;
}
