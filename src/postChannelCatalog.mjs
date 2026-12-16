import {documentId} from './assetPaths.mjs';

export function postCatalogAsset(value,byId){
 const ref=value?.ChannelCatalog;
 const asset=ref?.$ref?.Pointer===''?byId.get(documentId(ref)):undefined;
 return asset?.type==='PostChannel'?asset:undefined;
}

// 数值顺序相同时按声明键排序，避免显示顺序随 JSON 对象的写入顺序变化。
export function orderedEntries(entries){
 if(!entries||typeof entries!=='object'||Array.isArray(entries))return [];
 const rank=entry=>Number.isFinite(entry.Order)?entry.Order:Infinity;
 return Object.entries(entries)
  .filter(([,entry])=>entry&&typeof entry==='object'&&!Array.isArray(entry))
  .sort(([a,left],[b,right])=>rank(left)-rank(right)||(a<b?-1:a>b?1:0));
}

export function postSections(value){
 // 编辑器仍可打开只支持数组声明的旧 Lua 工作区。
 if(value?.SchemaVersion===1&&Array.isArray(value.Sections)){
  return value.Sections.filter(s=>typeof s?.Group==='string').map(s=>({...s,DisName:s.Label,
   Channels:Array.isArray(s.Channels)?Object.fromEntries(s.Channels.filter(c=>typeof c?.Name==='string')
    .map((c,i)=>[c.Name,{...c,Order:i+1}])):undefined}));
 }
 return orderedEntries(value?.Sections).map(([Group,section])=>({...section,Group}));
}

export function postChannels(sections,nativeChannels){
 const byName=new Map(nativeChannels.map(channel=>[channel.name,channel]));
 return sections.flatMap(section=>orderedEntries(section.Channels).flatMap(([name,entry])=>{
  const channel=section.Type==='MPC'
   ?{name,native:section.Group+'_'+name,mpc:true,default:0}
   :byName.get(name);
  if(!channel)return [];
  return [{...channel,default:Number.isFinite(entry.Default)?entry.Default:channel.default,
   key:section.Group+'.'+name,group:section.Group,groupLabel:section.DisName??section.Label,
   label:entry.DisName??entry.Label,help:entry.Description}];
 }));
}

export function postText(value,language){
 const text=typeof value==='string'?value:value?.[language==='en'?'en':'zh'];
 return typeof text==='string'?text.trim():'';
}
