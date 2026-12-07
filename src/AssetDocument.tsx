import {useMemo,useState} from 'react';
import {DraftPreview} from './DraftPreview';
import {WheelSettingsContext} from './WheelSettings';
import {ReferenceCatalog} from './ReferenceCatalog';
import {flushDocumentEdits,trackDocumentEdit,queueDocumentEdit} from './documentEdits.mjs';
import {flushRangeEdits} from './rangeDrafts';
import {t} from './i18n';
import {format,parse} from './types';
import InputSystemDocument from './InputSystemDocument';
import RigDocument from './RigOverview';
import InputBlendEditor from './InputBlendEditor';
import TransitionInputEditor from './TransitionInputEditor';
import TransitionValueEditor from './TransitionValueEditor';
import PostAssetEditor from './PostAssetEditor';
import PostProcessingDocument from './PostProcessingDocument';
import EffectTable from './EffectTable';
import PipelineTable from './PipelineTable';
import Fields from './Fields';
import CurveEditor from './CurveEditor';
import CurveParameters from './CurveParameters';
import Icon from './Icon';
import AssetRenderBoundary from './AssetRenderBoundary';
const api=window.cameraEditor;

export default function AssetDocument({onReferences,effectCatalog,inputCatalog,inputLive,tab,active,doc,assets,open,report,session,navigation,workspace,module,showPipelineAssets,wheelSettings}:any){
 const [reload,setReload]=useState(false),[curveNode,setCurveNode]=useState(0),[effectPresets,setEffectPresets]=useState<Record<string,any>>({});
 const [showCurveParameters,setShowCurveParameters]=useState(true);
 const asset=assets.find((a:any)=>a.path===tab.path),value=useMemo(()=>doc?parse(doc.text):null,[doc?.text]);
 const send=(job:Promise<any>)=>job.catch(report);
 const editField=(parts:any[],next:any,baseValue:any)=>send(trackDocumentEdit(tab.path,api.editField({path:tab.path,parts,value:next,baseValue})));
 const editLinkedField=(path:string,parts:string[],next:any,baseValue:any)=>send(trackDocumentEdit(tab.path,queueDocumentEdit(path,async()=>{
  await api.ensure(path);
  return api.editField({path,parts,value:next,baseValue,origin:tab.path});
 })));
 const duplicateMapping=(name:string,sourcePath:string)=>send((async()=>{
  await flushRangeEdits(tab.path);
  await flushRangeEdits(sourcePath);
  await flushDocumentEdits(tab.path);
  await flushDocumentEdits(sourcePath);
  return trackDocumentEdit(tab.path,api.duplicateMapping({path:tab.path,name,sourcePath}));
 })());
 const transform=(update:any)=>send(trackDocumentEdit(tab.path,(async()=>{await flushRangeEdits(tab.path);return queueDocumentEdit(tab.path,async()=>{const current=(await api.ensure(tab.path)).docs.find((item:any)=>item.path===tab.path);if(!current)throw Error(t('文档未打开'));const next=update(parse(current.text));return next?api.editText({path:tab.path,text:format(next),baseText:current.text}):false;});})()));
 const previewNumber=(name:string,value:number|null)=>api.previewNumber({path:tab.path,name,value,version:doc.version}).catch(()=>{});
 const props={value,assets,previewNumber,onNavigate:open,onField:editField,onTransform:transform,path:tab.path,inputCatalog};
 let body;
 if(!value||!asset)body=<p role="alert" className="notice">{t('资产数据无效，请修复文件后重新载入。')}</p>;
 else if(['IMC','Mapping','InputSystem'].includes(asset.type))body=<InputSystemDocument {...props} inputLive={inputLive} onLinkedField={editLinkedField} onDuplicateMapping={duplicateMapping} onLocate={(path:string)=>send(api.reveal(path))} assetType={asset.type}/>;
 else if(asset.type==='Rig')body=<RigDocument {...props} eventPaths={effectCatalog?.eventPaths} onReferences={onReferences} report={report} showPipelineAssets={showPipelineAssets} workspace={workspace} active={active} session={session} openEditor={(file:string)=>send(api.openFile({path:file}))}/>;
 else if(asset.type==='Curve')body=<div className="curve-window" data-inspector={showCurveParameters}>
  <CurveEditor previewDocument fill data={value} selected={curveNode} onSelect={setCurveNode} onChange={(next:any)=>transform(()=>next)}
   toolbarEnd={<button className="curve-inspector-toggle" aria-expanded={showCurveParameters} onClick={()=>setShowCurveParameters(!showCurveParameters)}><Icon name="sidebarRight"/>{t('曲线参数')}</button>}/>
  <aside className="curve-window-parameters" hidden={!showCurveParameters} aria-label={t('曲线参数')}><CurveParameters data={value} selected={curveNode} onSelect={setCurveNode} onChange={(next:any)=>send(trackDocumentEdit(tab.path,api.editText({path:tab.path,text:format(next),baseText:doc.text})))}/></aside>
 </div>;
 else if(asset.type==='InputBlend')body=<InputBlendEditor {...props}/>;
 else if(asset.type==='TransitionInput')body=<TransitionInputEditor {...props}/>;
 else if(asset.type==='Value')body=<TransitionValueEditor {...props} catalog={effectCatalog}/>;
 else if(asset.type==='Effect')body=<EffectTable {...props} presets={effectPresets} setPresets={setEffectPresets} catalog={effectCatalog}/>;
 else if(asset.type==='Pipeline')body=<PipelineTable {...props}/>;
 else if(asset.type==='PostProcessing')body=<PostProcessingDocument {...props} report={report}/>;
 else if(['VirtualInput','MapInput','AreaInput','NumEffect','BoolEffect','Filter'].includes(asset.type))body=<PostAssetEditor {...props} assetType={asset.type} catalog={effectCatalog}/>;
 else body=<Fields {...props} assetType={asset.type} path="" parts={[]}/>;
 const previewField=(parts:(string|number)[],value:unknown)=>api.previewNumber({path:tab.path,name:JSON.stringify(parts),parts,value,version:doc.version}).catch(()=>{});
 const wheelContext={scope:[workspace.toLowerCase(),module,asset?.documentId||tab.path],settings:wheelSettings,active};
 return <DraftPreview.Provider value={asset?.documentId&&!['Mapping','InputSystem','IMC'].includes(asset.type)?previewField:null}><WheelSettingsContext.Provider value={wheelContext}><ReferenceCatalog.Provider value={effectCatalog?.references}><section role="tabpanel" aria-label={tab.path} className="asset-document" style={{display:active?'flex':'none'}}>
  {doc?.conflict&&<div className="conflict-banner">{t('磁盘文件已变化，草稿已保留。')}<button onClick={()=>setReload(true)}>{t('重新载入磁盘版本')}</button></div>}
  <AssetRenderBoundary revision={doc?.version||0} onReload={()=>api.reload(tab.path)}>{['Curve','Rig','PostProcessing'].includes(asset?.type)?body:<div className="asset-form-scroll"><div className={'asset-form '+(asset?.type==='Effect'?'effect-form':'')}>{body}</div></div>}</AssetRenderBoundary>
  {reload&&<div className="modal-overlay"><div className="modal" role="dialog" aria-label={t('重新载入磁盘版本')}><h2>{t('重新载入磁盘版本')}</h2><div className="modal-actions"><button onClick={()=>setReload(false)}>{t('取消')}</button><button onClick={()=>send(api.reload(tab.path).then(()=>{setReload(false);setEffectPresets({});}))}>{t('载入磁盘版本')}</button></div></div></div>}
 </section></ReferenceCatalog.Provider></WheelSettingsContext.Provider></DraftPreview.Provider>;
}
