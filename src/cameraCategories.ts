import {assetFile,documentId} from './assetPaths.mjs';
import {hierarchyTrail,identity} from './assetHierarchy.mjs';
import {isSequenceInput} from './transitionTargets.mjs';
import type {Asset} from './types';

type Field=string|{Path:string;ReferencedField:string};
type Section={Name:string;Fields?:Field[]};
type Definition={Name:string;Label?:string;Type?:string;Path?:string[];Via?:string[];Array?:boolean;
 Single?:boolean;Required?:boolean;OwnedSince?:number;ExceptSpaces?:string[]};
type Protocol={declared:boolean;basicName?:string;definitions:Definition[]};
export type Owner={asset:Asset;parts:string[];value:any;array:boolean};
type Member={asset:Asset;trail:string[]};
export type Category={key:string;tabKey:string;label:string;type:string;owners:Owner[];members:Member[];routes:string[][];canMount:boolean;canRemove:boolean;single:boolean};
export type SectionGroup={key:string;label:string;localize:boolean;basic:boolean;fields:{path:string;mount?:Category}[]};

type Index={byPath:Map<string,Asset>;byId:Map<string,Asset>};
type Group={space:string;rigs:{name:string;path:string}[]};
const read=(data:any,parts:string[])=>parts.reduce((value,key)=>value&&Object.hasOwn(value,key)?value[key]:undefined,data);
const fieldId=(field:Field)=>typeof field==='string'?field:field.Path+' -> '+field.ReferencedField;
const definitionId=(def:Definition)=>def.Via?def.Via.join('.')+' -> '+def.Path!.join('.'):def.Path!.join('.');

function mountBinding(rig:Asset,rigTrail:string[],space:string,index:Index,def:Definition,groupKey:string,tabKey:string):Category{
 const resolve=(ref:unknown)=>index.byId.get(documentId(ref))||index.byPath.get(assetFile(ref));
 const parts=def.Path!,array=!!def.Array,type=def.Type!;
 const owners:Owner[]=[],members:Member[]=[],routes:string[][]=[];
 const refs=def.Via?read(rig.data,def.Via):undefined;
 const sources=def.Via?(Array.isArray(refs)?new Set(refs.map(resolve)):[]):[rig];
 for(const asset of sources){
  if(!asset||!read(asset.data,parts.slice(0,-1)))continue;
  const value=read(asset.data,parts);
  if(array&&!Array.isArray(value))continue;
  owners.push({asset,parts,value,array});
  for(const ref of array?value:[value]){
   const child=resolve(ref);
   if(child?.type!==type)continue;
   const prefix=asset===rig?rigTrail:[...rigTrail,identity(asset)];
   const trail=[...prefix,identity(child)];
   routes.push(trail);
   if(!members.some(member=>member.asset.path===child.path))members.push({asset:child,trail});
  }
 }
 const owned=def.OwnedSince!==undefined&&rig.data.SchemaVersion>=def.OwnedSince;
 const canMount=owners.length>0&&!owned&&!def.ExceptSpaces?.includes(space);
 return {key:groupKey,tabKey,label:def.Label||def.Name,type,owners,members,routes,canMount,
  canRemove:canMount&&!def.Required&&!(type==='TransitionInput'&&space==='Roam'),single:!array||!!def.Single};
}

function rigGroups(rig:Asset,trail:string[],space:string,index:Index,protocol?:Protocol):SectionGroup[]{
 const definitions=Array.isArray(protocol?.definitions)?protocol.definitions:[];
 const legacy=!protocol?.basicName,basicName=protocol?.basicName||'Basic';
 const sections:Section[]=protocol?.declared===false?definitions:rig.data?.Sections;
 if(!Array.isArray(sections))return [];
 const byName=new Map(definitions.map(d=>[d.Name,d]));
 const byField=new Map(definitions.filter(d=>d.Path).map(d=>[definitionId(d),d]));
 const groups:SectionGroup[]=[];
 for(const section of sections){
  const key=section?.Name;
  if(typeof key!=='string'||!key.trim()||groups.some(g=>g.key===key))continue;
  const basic=key===basicName,old=legacy?byName.get(key):undefined;
  // Old workspaces declare symbolic names, or predate Sections entirely.
  const legacyFields=basic?['Events','Defaults','DefaultReferences','Anchor','Screen']:old?.Path?[definitionId(old)]:[];
  const fields=legacy?legacyFields:Array.isArray(section.Fields)?section.Fields:[];
  const group:SectionGroup={key,label:old?.Label||key,localize:basic||byName.has(key),basic,fields:[]};
  for(const field of fields){
   if(typeof field!=='string'&&(!field||typeof field.Path!=='string'||typeof field.ReferencedField!=='string'))continue;
   const path=fieldId(field),def=byField.get(path);
   const tabKey=fields.length===1?key:JSON.stringify([key,path]);
   group.fields.push({path,mount:def?mountBinding(rig,trail,space,index,def,key,tabKey):undefined});
  }
  groups.push(group);
 }
 return groups;
}

export function cameraSelection(camera:{groups:Group[];protocol?:Protocol},index:Index,trail:string[],section=''){
 const {groups,protocol}=camera;
 const current=trail.at(-1),currentType=current?index.byId.get(current)?.type:undefined;
 const candidate=currentType==='Camera'&&section.startsWith('Rig:')?index.byId.get(section.slice(4)):undefined;
 const browsingRig=candidate?.type==='Rig'?candidate:undefined;
 const rig=browsingRig||trail.map(id=>index.byId.get(id)).find(item=>item?.type==='Rig');
 const rigTrail=browsingRig?hierarchyTrail(index,identity(browsingRig),trail,browsingRig.path):
  rig?trail.slice(0,trail.indexOf(identity(rig))+1):[];
 const group=rig?groups.find(g=>g.rigs.some(item=>item.path===rig.path)):groups.find(g=>section==='Space:'+g.space);
 const space=group?.space||'';
 const sections=rig?rigGroups(rig,rigTrail,space,index,protocol):[];
 const navigationOnly=currentType==='Camera'&&(section==='Rigs'||section.startsWith('Space:')||section.startsWith('Rig:'));
 const matches=sections.flatMap(g=>g.fields.flatMap(f=>f.mount?.routes.some(route=>route.every((id,i)=>id===trail[i]))?[f.mount]:[]));
 const direct=matches.filter(m=>m.members.some(child=>identity(child.asset)===current));
 const relevant=direct.length?direct:matches;
 let category=relevant.find(m=>m.tabKey===section)||relevant.find(m=>m.key===section)||relevant.at(-1);
 let selectedGroup=sections.find(g=>g.key===category?.key);
 if(!navigationOnly&&rig&&identity(rig)===current){
  selectedGroup=sections.find(g=>g.key===section)||sections.find(g=>g.basic);
  category=selectedGroup?.fields.length===1?selectedGroup.fields[0].mount:undefined;
  if(category?.members.length)category=undefined;
 }
 return {rig,rigTrail,group,space,sections,selectedGroup,category,navigationOnly};
}

export function mountChoices(category:Category,owner:Owner,space:string,assets:Asset[]){
 const mounted=(owner.array?owner.value:[owner.value]).map((ref:any)=>assetFile(ref,assets));
 return assets.filter(asset=>{
  if(asset.type!==category.type||mounted.includes(asset.path))return false;
  if(asset.type==='Pipeline')return space==='Unassigned'||asset.data?.SpaceType===space;
  if(asset.type==='TransitionInput'){
   const input=owner.asset.data.Processors.Input;
   return isSequenceInput(asset.data,assets)===(space==='Roam')&&!Object.hasOwn(asset.data||{},'DefaultValueAsset')&&
    !['Enter','Exit','Change'].some(role=>role!==owner.parts.at(-1)&&assetFile(input[role],assets)===asset.path);
  }
  return true;
 });
}
