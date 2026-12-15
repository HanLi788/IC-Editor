import {documentId} from './assetPaths.mjs';

export function postCatalogAsset(value,byId){
 const ref=value?.ChannelCatalog;
 const asset=ref?.$ref?.Pointer===''?byId.get(documentId(ref)):undefined;
 return asset?.type==='PostChannel'?asset:undefined;
}

export function postSections(value){
 return Array.isArray(value?.Sections)?value.Sections.filter(section=>typeof section?.Group==='string'):[];
}

export function postChannels(sections,nativeChannels){
 const byName=new Map(nativeChannels.map(channel=>[channel.name,channel]));
 return sections.flatMap(section=>Array.isArray(section.Channels)?section.Channels.flatMap(entry=>{
  const channel=byName.get(entry?.Name);
  if(!channel)return [];
  return [{...channel,key:section.Group+'.'+entry.Name,group:section.Group,groupLabel:section.Label,
   label:entry.Label,help:entry.Description,summary:entry.Summary}];
 }):[]);
}

export function postText(value,language){
 const text=typeof value==='string'?value:value?.[language==='en'?'en':'zh'];
 return typeof text==='string'?text.trim():'';
}
