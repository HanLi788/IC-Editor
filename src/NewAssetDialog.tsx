import {useEditorApi} from './EditorApi';
import {createContext,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {assetExtensions,directoryParent,inDirectory} from './assetPaths.mjs';
import {isSequenceValue} from './transitionTargets.mjs';
import {typeNames,filename,Snapshot} from './types';
import {t} from './i18n';
import Icon from './Icon';
import {imcMappingDirectory} from '../electron/input-paths.mjs';
import {flushRangeEdits} from './rangeDrafts';
import {flushDocumentEdits} from './documentEdits.mjs';

export type Creation={directory?:string,type?:string,locked?:boolean,mappingMount?:MountContext,mountSpace?:string,onCreated?:(path:string)=>void};
export type MountContext={ownerPath:string;space?:string;alias?:string;expectedId?:string};
export const FieldCreation=createContext<{types:string[];start:(type:string,done:(path:string)=>void,referencePath?:string,mount?:MountContext)=>void}|null>(null);
export function creationTypes(project:Snapshot,post:boolean){
 if(project.module==='input')return ['IMC','Mapping'];
 const environment=project.assets.find(a=>a.type==='PostProcessing')?.data.Processors?.VirtualInput;
 if(post)return ['Filter','Curve',...(environment?['VirtualInput','MapInput','AreaInput']:[])];
 return Object.keys(assetExtensions).filter(type=>!['Filter','VirtualInput','MapInput','AreaInput'].includes(type)
   &&(type!=='Effect'||!project.effectCatalog.ownedRigEffects));
}
const fieldFolders:Record<string,string>={Range:'RangeAssets',Smooth:'SmoothAssets',Input:'InputAssets',TransitionInput:'InputAssets',Pipeline:'PipelineAssets',Occlusion:'OcclusionAssets',Sensitivity:'SensitivityAssets',InputBlend:'InputBlendAssets',Value:'ValueAssets'};
export function directoryAssetType(directory:string,types:string[]){
 const folder=directory.split('/').at(-1);
 return types.find(type=>inDirectory(directory,'Assets/'+type)||fieldFolders[type]===folder||type==='Filter'&&folder==='Filter'||type==='Curve'&&directory.includes('/CurveAssets'))||types[0];
}
export function fieldDirectory(project:Snapshot,file:string,type:string,referencePath?:string){
 const owner=project.assets.find(a=>a.path===file),parent=directoryParent(file);
 if(project.module==='input'){
   if(owner?.type==='IMC'&&type==='Mapping')return imcMappingDirectory(file);
   const branch='Assets/'+type;
   const byContext=branch+'/'+filename(file).replace(/\.[^.]+$/,'');
   if(inDirectory(parent,branch))return parent;
   return project.directories.includes(byContext)?byContext:branch;
 }
 if(owner?.type==='Rig'&&fieldFolders[type]){
   const folder=parent+'/'+fieldFolders[type];
   if(project.directories.includes(folder))return folder;
 }
 if(referencePath&&project.assets.some(asset=>asset.path===referencePath&&asset.type===type))return directoryParent(referencePath);
 const referencedFolders=new Set((owner?.refs||[]).filter(ref=>ref.type===type&&ref.path).map(ref=>directoryParent(ref.path)));
 if(referencedFolders.size===1)return [...referencedFolders][0];
 const rig=project.assets.find(asset=>asset.type==='Rig'&&inDirectory(parent,directoryParent(asset.path)));
 if(rig&&fieldFolders[type]){
   const folder=directoryParent(rig.path)+'/'+fieldFolders[type];
   if(project.directories.includes(folder))return folder;
 }
 const common=type==='Filter'?'Assets/PostProcessingSystem/Filter':type==='Curve'?'Assets/Shared/CurveAssets':undefined;
 return common&&project.directories.includes(common)?common:parent;
}
const extensions:Record<string,string>={...assetExtensions,IMC:'.imc',Mapping:'.mapping'};
const absolute=(root:string,relative:string)=>root+(root.includes('\\')?'\\':'/')+(root.includes('\\')?relative.replaceAll('/','\\'):relative);
const spaces=['Action','Battle','Idle','Interactive','Preview','Roam'];
function DirectoryNotice({message,onClose}:{message:string;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const node=dialog.current;node.showModal();return()=>node.close();},[]);
 return <dialog className="modal" ref={dialog} role="alertdialog" aria-label={t('保存目录')} onCancel={e=>{e.preventDefault();onClose();}} onKeyDown={e=>e.stopPropagation()}>
  <p>{t(message)}</p><div className="modal-actions"><button type="button" autoFocus onClick={onClose}>{t('确定')}</button></div>
 </dialog>;
}
export default function NewAssetDialog({project,initial,types,onClose,onCreated}:{project:Snapshot;initial:Creation;types:string[];onClose:()=>void;onCreated:(path:string)=>void}){
 const api=useEditorApi();
 const [type,setType]=useState(types.includes(initial.type)?initial.type:types[0]);
 const [name,setName]=useState('New'+type);
 const [directory,setDirectory]=useState(initial.directory?absolute(project.root,initial.directory):project.workspaceRoot);
 const locationSpace=/[/\\](Action|Battle|Idle|Interactive|Preview|Roam)Camera(?:[/\\]|$)/.exec(directory)?.[1];
 const [options,setOptions]=useState<Record<string,any>>({});
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [directoryNotice,setDirectoryNotice]=useState('');
 const space=initial.mountSpace||options.space||locationSpace||'Action';
 const set=(key:string,value:any)=>setOptions(previous=>({...previous,[key]:value}));
 const rows=(kind:string)=>project.assets.filter(a=>a.type===kind);
 const select=(label:string,key:string,items:{id:string;text:string}[],value=options[key]||'')=><label>{t(label)}
   <select aria-label={t(label)} required value={value} onChange={e=>set(key,e.target.value)}>
    <option value="" disabled>{t('请选择')}</option>{items.map(item=><option key={item.id} value={item.id}>{item.text}</option>)}
   </select></label>;
 const choices=(values:string[])=>values.map(id=>({id,text:id}));
 const assetChoices=(assets:typeof project.assets)=>assets.map(a=>({id:a.documentId,text:a.path}));
 const curveField:Record<string,string>={Sensitivity:'ReturnCurve',Smooth:'ResponseCurve',Value:'Curve'};
 const defaultCurve=Object.values<any>(project.effectCatalog.templates?.[type]?.Channels||{})[0]?.[curveField[type]];
 const curves=rows('Curve').filter(a=>type!=='Sensitivity'||a.data.ParentType==='CubicHermiteSpline');
 const curveId=options.curveId??(curves.some(a=>a.documentId===defaultCurve)?defaultCurve:'');
 const sequence=type==='Value'&&(options.target|| (locationSpace==='Roam'?'sequence':'actor'))==='sequence';
 const sequenceInputs=rows('TransitionInput').filter(a=>a.data.ValueAssets?.length&&a.data.ValueAssets.every((r:any)=>project.assets.find(v=>v.documentId===r.$ref?.DocumentId)?.data.SequenceId));
 async function browse(){
   try{const selected=await api.chooseAssetDirectory(directory);if(selected){setDirectory(selected);setError('');}}
   catch(e){setError(e.message);}
 }
 async function save(e:React.FormEvent){
   e.preventDefault();if(busy)return;
   setBusy(true);setError('');
   try{
     if(type==='Mapping'&&initial.mappingMount){
       await flushRangeEdits(initial.mappingMount.ownerPath);
       await flushDocumentEdits(initial.mappingMount.ownerPath);
     }
     const result=await api.mutate({kind:'create-asset',directory,type,name:name.trim(),mappingMount:type==='Mapping'?initial.mappingMount:undefined,snapshotRevision:project.snapshotRevision,
       options:{...options,space,parentType:options.parentType||'Bezier',curveId,sequenceId:sequence?Number(options.sequenceId||1):undefined,performanceType:sequence?undefined:options.performanceType}});
     onCreated(result.path);
   }catch(e){
     const message=String(e.message).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');
     if(message==='当前目录脱离工作区，请重新选择。')setDirectoryNotice(message);
     else setError(message);
   }
   finally{setBusy(false);}
 }
 return createPortal(<div className="modal-overlay" onPointerDown={e=>e.stopPropagation()} onKeyDown={e=>{if(e.key==='Escape'&&!busy){e.stopPropagation();onClose();}}}>
  <form noValidate className="modal new-asset-dialog" role="dialog" aria-modal="true" aria-label={t('新建资产')} onSubmit={save}>
   <h2>{t('新建资产')}</h2>
   <label>{t('资产类型')}<select aria-label={t('资产类型')} disabled={initial.locked||busy} value={type} onChange={e=>{
     const next=e.target.value;if(initial.mappingMount)setDirectory(absolute(project.root,fieldDirectory(project,initial.mappingMount.ownerPath,next)));if(name==='New'+type)setName('New'+next);setType(next);setOptions({});setError('');
   }}>{types.map(key=><option key={key} value={key}>{t(typeNames[key])}</option>)}</select></label>
   <label>{t('名称')}<div className="filename-input"><input autoFocus required aria-label={t('名称')} value={name} onChange={e=>setName(e.target.value)}/><span data-fixed-extension>{extensions[type]}</span></div></label>
   <label>{t('保存目录')}<div className="new-asset-directory"><input readOnly aria-label={t('保存目录')} value={directory} title={directory}/><button type="button" disabled={busy} onClick={browse}><Icon name="folder"/>{t('浏览…')}</button></div></label>
   {type==='Mapping'&&select('主按键','signal',choices(project.inputCatalog.signals||[]))}
   {type==='Curve'&&select('曲线父类型','parentType',choices(['Bezier','CubicHermiteSpline']),options.parentType||'Bezier')}
   {type==='Input'&&select('输入上下文','imcName',choices(project.inputCatalog.contexts.map(item=>item.name)))}
   {['Rig','Pipeline'].includes(type)&&<label>{t('相机空间')}<select aria-label={t('相机空间')} disabled={!!initial.mountSpace} value={space} onChange={e=>setOptions({...options,space:e.target.value,pipelineId:''})}>{spaces.map(key=><option key={key}>{key}</option>)}</select></label>}
   {type==='Rig'&&select('管线','pipelineId',assetChoices(rows('Pipeline').filter(a=>a.data.SpaceType===space)))}
   {type==='Rig'&&space==='Roam'&&<>{select('进入过渡输入','enterId',assetChoices(sequenceInputs))}{select('退出过渡输入','exitId',assetChoices(sequenceInputs))}</>}
   {type==='Effect'&&!project.effectCatalog.channelBindings&&<>
    {select('托管分支','branch',choices(project.effectCatalog.branches.map(branch=>branch.name)))}
    {select('接口名称','method',choices(project.effectCatalog.branches.find(branch=>branch.name===options.branch)?.interfaces||[]))}
    {select('实例筛选','filter',choices(project.effectCatalog.filters))}
    {select('输出通道','output',choices(project.effectCatalog.outputs.map(output=>output.name)))}
   </>}
   {type==='TransitionInput'&&select('过渡目标值','valueId',assetChoices(rows('Value').filter(a=>(a.data.SequenceId||a.data.PerformanceType)&&(!initial.mountSpace||isSequenceValue(a.data)===(initial.mountSpace==='Roam')))))}
   {type==='Value'&&<><label>{t('目标类型')}<select value={sequence?'sequence':'actor'} onChange={e=>set('target',e.target.value)}><option value="actor">{t('表现类型')}</option><option value="sequence">{t('序列编号')}</option></select></label>
    {sequence?<label>{t('序列编号')}<input type="text" inputMode="numeric" pattern="[0-9]*[1-9][0-9]*" required value={options.sequenceId??1} onChange={e=>set('sequenceId',e.target.value)}/></label>:select('基础表现类型','performanceType',choices(project.effectCatalog.performanceTypes||[]))}</>}
   {(curveField[type]||['VirtualInput','MapInput','AreaInput'].includes(type))&&select('曲线','curveId',assetChoices(curves),curveId)}
   {error&&<p className="save-error" role="alert">{t(error)}</p>}
   <div className="modal-actions"><button type="button" disabled={busy} onClick={onClose}>{t('取消')}</button><button className="primary" disabled={busy} type="submit">{t(busy?'处理中…':'保存')}</button></div>
  </form>{directoryNotice&&<DirectoryNotice message={directoryNotice} onClose={()=>setDirectoryNotice('')}/>}</div>,document.querySelector('dialog.asset-detail-dialog[open]')||document.body);
}
