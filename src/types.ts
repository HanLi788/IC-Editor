import {collectAssetReferences} from './assetPaths.mjs';
export type Issue={path:string;field?:string;message:string;severity:string};
export type Asset={type:string;path:string;documentId?:string;data:any;refs:{path:string;field:string;type?:string}[]};
export type InputCatalog={signalInfo?:Record<string,{mouse:boolean;button:boolean;unit:string;outputUnit:string}>;signals?:string[];revision?:string;contexts:{name:string;mappings:string[];error?:string}[];issues:Issue[];runtime?:boolean};
export type Snapshot={module?:"input"|"camera";inputLive?:boolean;effectCatalog:any;inputCatalog:InputCatalog;root:string;workspaceRoot:string;snapshotRevision:string;directories:string[];files:{path:string;name:string;dir:string;extension:string}[];assets:Asset[];issues:Issue[]};
export type Document={path:string;text:string;saved:string;revision:string;version:number;conflict:boolean;dirty:boolean;canUndo:boolean;canRedo:boolean};
declare global {interface Window{cameraEditor:any}}
export const typeNames:Record<string,string>=Object.fromEntries(['Value','Rig','Input','TransitionInput','InputBlend','Range','Sensitivity','Smooth','Effect','PostProcessing','Camera','Share','VirtualInput','MapInput','AreaInput','Filter','Occlusion','Curve','Pipeline'].map(k=>[k,k==='InputBlend'?'\u8f93\u5165\u6df7\u5408\u8d44\u4ea7':k]));
Object.assign(typeNames,{IMC:'输入上下文',Mapping:'输入映射',InputSystem:'输入系统入口',PostEffect:'后处理效果',PostChannel:'通道声明'});
export const parse=(text:string)=>{try{return JSON.parse(text.replace(/^\uFEFF/,''));}catch{return null;}};
export const format=(data:any)=>JSON.stringify(data,null,2)+'\n';
export const filename=(p:string)=>p.split('/').at(-1)||p;
export function mountType(path:string):string|undefined {
  return ({Assets:'Asset',ValueAssets:'Value',Ranges:'Range',Pipelines:'Pipeline','Processors.Effects':'Effect','Processors.Smooth':'Smooth','Processors.Occlusion':'Occlusion',SensitivityAssets:'Sensitivity','Processors.Input.Assets':'Input'})[path];
}
export function collectReferences(value:any,path='',refs:any[]=[],assets:any[]=[]){return collectAssetReferences(value,path?path.split('.'):[],refs,assets);}
