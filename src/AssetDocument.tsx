import {useEditorApi} from './EditorApi';
import {useMemo,useState} from 'react';
import AssetDetailLayout,{DetailTables,DetailSection} from './AssetDetailLayout';
import {CameraDetails,OcclusionDetails,RigMountManager,ShareDetails,UsageSection} from './RegistryDetails';
import CameraTableControls from './CameraTableControls';
import {cameraSelection} from './cameraCategories';
import {hierarchyTrail,identity} from './assetHierarchy.mjs';
import {DraftPreview} from './DraftPreview';
import {WheelSettingsContext} from './WheelSettings';
import {ReferenceCatalog} from './ReferenceCatalog';
import {flushDocumentEdits,trackDocumentEdit,queueDocumentEdit} from './documentEdits.mjs';
import {flushRangeEdits} from './rangeDrafts';
import {t,useLanguage} from './i18n';
import {format,parse} from './types';
import InputSystemDocument from './InputSystemDocument';
import {inputSelection} from './InputHierarchy';
import RigDocument from './RigOverview';
import InputBlendEditor from './InputBlendEditor';
import TransitionInputEditor from './TransitionInputEditor';
import TransitionValueEditor from './TransitionValueEditor';
import PostAssetEditor from './PostAssetEditor';
import PostChannelDocument from './PostChannelDocument';
import PostProcessingDocument from './PostProcessingDocument';
import {postSelection} from './PostHierarchy';
import {postGroupLabel} from './postProcessingLabels.mjs';
import {postCatalogAsset,postChannels,postSections,postText} from './postChannelCatalog.mjs';
import AssetSlot from './AssetSlot';
import EffectTable from './EffectTable';
import ChannelEffectTable from './ChannelEffectTable';
import PipelineTable from './PipelineTable';
import Fields from './Fields';
import CurveEditor from './CurveEditor';
import CurveParameters from './CurveParameters';
import Icon from './Icon';
import AssetRenderBoundary from './AssetRenderBoundary';

export default function AssetDocument({fileTabs,cameraNav,hierarchy,effectCatalog,inputCatalog,inputLive,tab,active,doc,assets,open,report,navigation,workspace,module,wheelSettings}:any){
 const api=useEditorApi();
 const [reload,setReload]=useState(false),[curveNode,setCurveNode]=useState(0),[effectPresets,setEffectPresets]=useState<Record<string,any>>({});
 const [showCurveParameters,setShowCurveParameters]=useState(true);
 const asset=assets.find((a:any)=>a.path===tab.path),value=useMemo(()=>doc?parse(doc.text):null,[doc?.text]);
 const trail=useMemo(()=>asset?hierarchyTrail(hierarchy,identity(asset),tab.trail,navigation.rig):[],[hierarchy,asset,tab.trail,navigation.rig]);
 const cameraContext=useMemo(()=>cameraNav?cameraSelection(cameraNav,hierarchy,trail,tab.section):undefined,
  [cameraNav,hierarchy,trail,tab.section]);
 const rig=cameraContext?.rig,category=cameraContext?.category;
 const categoryPage=!!category&&(rig?.path===tab.path||category.members.some(member=>member.asset.path===tab.path));
 const language=useLanguage();
 const inputContext=useMemo(()=>{
  const root=module==='input'&&hierarchy.byId.get('System.Input');
  if(asset&&root)return inputSelection(asset,root,hierarchy.byId,trail,tab.section);
 },[asset,module,hierarchy,trail,tab.section]);
 const postContext=useMemo(()=>{
  if(!asset||!['PostProcessing','PostChannel','Filter','PostEffect'].includes(asset.type))return;
  const root=asset.type==='PostProcessing'?asset:assets.find((item:any)=>item.type==='PostProcessing');
  if(root)return postSelection(asset,root,hierarchy,tab.section,effectCatalog,value);
 },[asset,assets,hierarchy,tab.section,effectCatalog,value]);
 const navigate=(path:string)=>{const target=hierarchy.byPath.get(path);return open(path,target?hierarchyTrail(hierarchy,identity(target),trail,navigation.rig):undefined);};
 const send=(job:Promise<any>)=>job.catch(report);
 const editField=(parts:any[],next:any,baseValue:any)=>send(trackDocumentEdit(tab.path,api.editField({path:tab.path,parts,value:next,baseValue})));
 const editLinkedField=(path:string,parts:string[],next:any,baseValue:any)=>send(trackDocumentEdit(tab.path,queueDocumentEdit(path,async()=>{
  await api.ensure(path);
  return api.editField({path,parts,value:next,baseValue,origin:tab.path});
 })));
 const editMount=async(path:string,parts:string[],next:any,baseValue:any,origin:string)=>{
  await flushRangeEdits(tab.path);
  await flushDocumentEdits(tab.path);
  return trackDocumentEdit(tab.path,queueDocumentEdit(path,async()=>{
   await api.ensure(path);
   return api.editField({path,parts,value:next,baseValue,origin});
  }));
 };
 const duplicateMapping=(name:string,sourcePath:string)=>send((async()=>{
  await flushRangeEdits(tab.path);
  await flushRangeEdits(sourcePath);
  await flushDocumentEdits(tab.path);
  await flushDocumentEdits(sourcePath);
  return trackDocumentEdit(tab.path,api.duplicateMapping({path:tab.path,name,sourcePath}));
 })());
 const transform=(update:any,reportError=true)=>{
  const job=trackDocumentEdit(tab.path,(async()=>{await flushRangeEdits(tab.path);return queueDocumentEdit(tab.path,async()=>{const current=(await api.ensure(tab.path)).docs.find((item:any)=>item.path===tab.path);if(!current)throw Error(t('文档未打开'));const next=update(parse(current.text));return next?api.editText({path:tab.path,text:format(next),baseText:current.text}):false;});})());
  return reportError?send(job):job;
 };
 const previewNumber=(name:string,value:number|null)=>api.previewNumber({path:tab.path,name,value,version:doc.version}).catch(()=>{});
 const props={value,assets,previewNumber,onNavigate:navigate,onField:editField,onTransform:transform,path:tab.path,inputCatalog};
 const postAsset=asset?.type==='PostEffect'||asset?.type==='Filter';
 const channelCatalog=postAsset?postCatalogAsset(value,hierarchy.byId):undefined;
 const channelSections=useMemo(()=>postSections(channelCatalog?.data),[channelCatalog?.data]);
 const postChannelList=useMemo(()=>channelSections.length?postChannels(channelSections,effectCatalog?.postProcessing||[]):[],
  [channelSections,effectCatalog]);
 const catalogLink=channelCatalog&&<AssetSlot value={value.ChannelCatalog} type="PostChannel" assets={assets}
  label={t('通道声明')} onNavigate={()=>open(channelCatalog.path,[identity(channelCatalog)],'')} allowCreate={false}/>;
 let body;
 const fallbackTabs=fileTabs&&<header className="document-header">{fileTabs}</header>;
 if(!value||!asset)body=<>{fallbackTabs}<p role="alert" className="notice">{t('资产数据无效，请修复文件后重新载入。')}</p></>;
 else if(['IMC','Mapping','InputSystem'].includes(asset.type))body=<InputSystemDocument {...props} inputLive={inputLive} onLinkedField={editLinkedField} onDuplicateMapping={duplicateMapping} onLocate={(path:string)=>send(api.reveal(path))} assetType={asset.type}/>;
 else if(asset.type==='Camera')body=<CameraDetails {...props}/>;
 else if(asset.type==='Share')body=<ShareDetails {...props}/>;
 else if(asset.type==='Occlusion')body=<OcclusionDetails {...props}/>;
 else if(asset.type==='Rig')body=categoryPage?null:cameraContext&&!cameraContext.selectedGroup?
  <p role="alert" className="notice">{t('装置缺少基础配置归属，请检查 Sections 声明。')}</p>:
  <RigDocument {...props} group={cameraContext?.selectedGroup} eventPaths={effectCatalog?.eventPaths}
   renderMount={(binding:NonNullable<typeof category>)=>binding.members.length?
    <DetailSection title={binding.label}>{binding.members.map(member=><button key={member.asset.path} title={member.asset.path}
      onClick={()=>open(member.asset.path,member.trail,binding.tabKey)}>{member.asset.path.split('/').at(-1)}</button>)}</DetailSection>:
    <CameraTableControls category={binding} rig={rig!} rigTrail={cameraContext!.rigTrail} trail={trail} space={cameraContext!.space}
     assets={assets} path={tab.path} active={active} open={open} edit={editMount} report={report}>{null}</CameraTableControls>}/>;
 else if(asset.type==='Curve')body=<div className="curve-window" data-inspector={showCurveParameters}>
  <CurveEditor previewDocument fill data={value} selected={curveNode} onSelect={setCurveNode} onChange={(next:any)=>transform(()=>next)}
   toolbarEnd={<button className="curve-inspector-toggle" aria-expanded={showCurveParameters} onClick={()=>setShowCurveParameters(!showCurveParameters)}><Icon name="sidebarRight"/>{t('曲线参数')}</button>}/>
  <aside className="curve-window-parameters" hidden={!showCurveParameters} aria-label={t('曲线参数')}><CurveParameters data={value} selected={curveNode} onSelect={setCurveNode} onChange={(next:any)=>send(trackDocumentEdit(tab.path,api.editText({path:tab.path,text:format(next),baseText:doc.text})))}/></aside>
 </div>;
 else if(asset.type==='InputBlend')body=<InputBlendEditor {...props}/>;
 else if(asset.type==='TransitionInput')body=<TransitionInputEditor {...props}/>;
 else if(asset.type==='Value')body=<TransitionValueEditor {...props} catalog={effectCatalog}/>;
 else if(asset.type==='Effect')body=effectCatalog?.channelBindings?<ChannelEffectTable {...props} kind="Effect" catalog={effectCatalog}/>:
  <EffectTable {...props} presets={effectPresets} setPresets={setEffectPresets} catalog={effectCatalog}/>;
 else if(asset.type==='Pipeline')body=<PipelineTable {...props}/>;
 else if(asset.type==='PostChannel')body=<PostChannelDocument {...props} report={report} key={postContext?.group} group={postContext?.group} nativeChannels={effectCatalog?.postProcessing||[]}/>;
 else if(asset.type==='PostProcessing')body=<PostProcessingDocument {...props} onLinkedField={effectCatalog?.filterTransitions?editLinkedField:undefined} noneFilterId={effectCatalog?.noneFilterId}/>;
 else if(postAsset&&(value.SchemaVersion!==(asset.type==='Filter'?effectCatalog?.filterVersion:effectCatalog?.postEffectVersion)||!channelSections.some(section=>section.Group==='Basic'))){
  body=<p role="alert" className="notice">{t('后处理资产版本或通道声明引用无效，请修复后重新载入。')}</p>;
 }
 else if(asset.type==='PostEffect'&&postContext&&!postContext.group){
  const {ChannelCatalog,Outputs,...basic}=value;
  body=<>{catalogLink}<Fields {...props} value={basic} assetType={asset.type}/></>;
 }
 else if(asset.type==='PostEffect')body=<>{!postContext&&catalogLink}<ChannelEffectTable key={postContext?.group} {...props} kind="PostEffect"
  catalog={effectCatalog} postChannels={postChannelList} selectedGroup={postContext?.group}/></>;
 else if(['VirtualInput','MapInput','AreaInput','Filter'].includes(asset.type))body=<PostAssetEditor {...props} assetType={asset.type} catalog={effectCatalog}
  catalogLink={catalogLink} channels={postChannelList} grouped={!!postContext} selectedGroup={postContext?.group} isNoneFilter={!!effectCatalog?.noneFilterId&&asset.documentId===effectCatalog.noneFilterId}/>;
 else body=<Fields {...props} assetType={asset.type} path="" parts={[]}/>;
 if(asset&&value){
  const titles:Record<string,string>={Range:'通道范围',Smooth:'平滑通道',Sensitivity:'边界响应',InputBlend:'输入混合权重',Pipeline:'管线阶段',TransitionInput:'目标值挂载',Effect:'装置效果通道'};
  const title=titles[asset.type];
  if(title&&(asset.type!=='Effect'||effectCatalog?.channelBindings))body=<DetailSection title={title}>{body}</DetailSection>;
  const withUsage=['Pipeline','TransitionInput','InputBlend','Sensitivity','Smooth','Occlusion'].includes(asset.type);
  if(categoryPage&&category&&rig&&cameraContext)body=<CameraTableControls key={rig.path+'|'+category.tabKey} category={category}
   rig={rig} rigTrail={cameraContext.rigTrail} trail={trail} space={cameraContext.space} assets={assets} path={tab.path} active={active} open={open} edit={editMount} report={report}>{body}</CameraTableControls>;
  else if(!['Curve','Rig'].includes(asset.type)&&(asset.type!=='PostChannel'||postContext?.group)){
   const section=postContext?.currentSection;
   const heading=postContext?(section?postGroupLabel(section.Group,language,section.DisName??section.Label):t('全局配置')):
    inputContext&&asset.type==='InputSystem'?'全局配置':inputContext&&asset.type==='IMC'?'基础配置':undefined;
   const description=postText(section?.Description,language);
   body=<DetailTables type={asset.type} section={tab.section} heading={heading} literal={!!postContext}>
    {asset.type!=='PostChannel'&&description&&<p className="post-section-description">{description}</p>}{body}
    {withUsage&&<UsageSection asset={asset} index={hierarchy} open={navigate}/>}</DetailTables>;
  }
  const mountManager=active&&asset.type==='Camera'&&cameraContext?.navigationOnly&&<RigMountManager {...props} report={report}
   space={cameraContext.space} rigPaths={cameraContext.group?.rigs.map(item=>item.path)||[]}/>;
  const displayTrail=cameraContext?.navigationOnly&&rig?cameraContext.rigTrail:trail;
  body=<AssetDetailLayout fileTabs={fileTabs} inputContext={inputContext} postContext={postContext} cameraContext={cameraContext} cameraNav={cameraNav} mountManager={mountManager} active={active} asset={asset} value={value} index={hierarchy} trail={displayTrail} open={open} onField={editField} module={module} report={report}>{body}</AssetDetailLayout>;
 }
 const previewField=(parts:(string|number)[],value:unknown)=>api.previewNumber({path:tab.path,name:JSON.stringify(parts),parts,value,version:doc.version}).catch(()=>{});
 const wheelContext={scope:[workspace.toLowerCase(),module,asset?.documentId||tab.path],settings:wheelSettings,active};
 return <DraftPreview.Provider value={asset?.documentId&&!['Mapping','InputSystem','IMC'].includes(asset.type)?previewField:null}><WheelSettingsContext.Provider value={wheelContext}><ReferenceCatalog.Provider value={effectCatalog?.references}><section role="tabpanel" aria-label={tab.path} className="asset-document" style={{display:active?'flex':'none'}}>
  {doc?.conflict&&<div className="conflict-banner">{t('磁盘文件已变化，草稿已保留。')}<button onClick={()=>setReload(true)}>{t('重新载入磁盘版本')}</button></div>}
  <AssetRenderBoundary header={fallbackTabs} revision={doc?.version||0} onReload={()=>api.reload(tab.path)}>{body}</AssetRenderBoundary>
  {reload&&<div className="modal-overlay"><div className="modal" role="dialog" aria-label={t('重新载入磁盘版本')}><h2>{t('重新载入磁盘版本')}</h2><div className="modal-actions"><button onClick={()=>setReload(false)}>{t('取消')}</button><button onClick={()=>send(api.reload(tab.path).then(()=>{setReload(false);setEffectPresets({});}))}>{t('载入磁盘版本')}</button></div></div></div>}
 </section></ReferenceCatalog.Provider></WheelSettingsContext.Provider></DraftPreview.Provider>;
}
