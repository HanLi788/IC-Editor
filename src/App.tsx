import packageInfo from '../package.json';
import {useEffect,useMemo,useRef,useState} from 'react';
import {flushDocumentEdits} from './documentEdits.mjs';
import {flushRangeEdits,flushWheelEdits} from './rangeDrafts';
import {t,tt,useLanguage,setLanguage} from './i18n';
import {directoryParent,distinguishingDirectory,inDirectory,workbenchRoots} from './assetPaths.mjs';
import {Snapshot,filename} from './types';
import {draftAssetView} from './draftAssets.mjs';
import Icon,{IconButton,assetIcons} from './Icon';
import DirectoryTree from './DirectoryTree';
import ContentBrowser from './ContentBrowser';
import RigSelector from './RigSelector';
import AssetDocument from './AssetDocument';
import WindowChrome,{type MenuEntry} from './WindowChrome';
import HomeScreen,{type AssetSystem,type HomeSystem} from './HomeScreen';
import DebuggerWorkbench from './debugger/DebuggerWorkbench';
import type {DebuggerApi} from './debugger/model';
import WorkspaceLoading from './WorkspaceLoading';
import {applyFonts} from './fonts';
import {processorPipeline} from './pipelineViewModel.mjs';
import type {WheelSettings} from './WheelSettings';
const api=window.cameraEditor;
const debuggerApi:DebuggerApi=api.debugger;
type DirectoryNavigation={directory:string;expanded:string[]};
type LocatedAsset={path:string;key:string};
const directoryKey=(workspace:string,system:AssetSystem)=>JSON.stringify([workspace.toLowerCase(),system]);
function requireClosedField(){if(document.querySelector('.field-dialog'))throw Error('\u8bf7\u5148\u786e\u8ba4\u6216\u53d6\u6d88\u5f53\u524d\u5b57\u6bb5\u7f16\u8f91');}
const errorText=(e:any)=>String(e?.message||e).replace(/^Error invoking remote method '[^']+': Error: /,'');
export default function App(){
 useLanguage();
 const [project,setProject]=useState<Snapshot|null>(null),[session,setSession]=useState<any>({docs:[],busy:false}),[meta,setMeta]=useState<any>({file:'',tabs:[],rig:'',processor:''});
 const [home,setHome]=useState(false);
 const [debugRoot,setDebugRoot]=useState(''),[debuggerSettings,setDebuggerSettings]=useState(0);
 const inputMode=project?.module==='input';
 const cameraSystem=meta.cameraSystem==='post'?'post':'gameplay';
 const postMode=!inputMode&&meta.kind==='main'&&cameraSystem==='post';
 const system:AssetSystem=inputMode?'input':cameraSystem;
 const browseRoots=workbenchRoots[system],defaultDirectory=browseRoots[0];
 const navigationKey=project?directoryKey(project.workspaceRoot,system):'';
 const systemName=inputMode?'输入系统':postMode?'后处理系统':'玩法相机系统';
 const [loaded,setLoaded]=useState(false),[recent,setRecent]=useState<string[]>([]);
 const [directoryNavigation,setDirectoryNavigation]=useState<Record<string,DirectoryNavigation>>({});
 const [locatedAsset,setLocatedAsset]=useState<LocatedAsset|null>(null);
 const [showPipelineAssets,setShowPipelineAssets]=useState(false);
 const [wheelSettings,setWheelSettings]=useState<WheelSettings>({});
 const [windowMenu,setWindowMenu]=useState<MenuEntry[]>([]);
 const [workspaceLoading,setWorkspaceLoading]=useState(false);
 const [left,setLeft]=useState(230),[bottom,setBottom]=useState(240),[sidebarHidden,setSidebarHidden]=useState(false),[browserHidden,setBrowserHidden]=useState(false);
 const [viewport,setViewport]=useState({width:innerWidth,height:innerHeight}),[compactDirectoryOpen,setCompactDirectoryOpen]=useState(false);
 const directoryVisible=!sidebarHidden&&(viewport.width>=1200||compactDirectoryOpen);
 const [issues,setIssues]=useState<any[]>([]),[message,setMessage]=useState('就绪'),[error,setError]=useState(''),[busy,setBusy]=useState(false),[showIssues,setShowIssues]=useState(false),[references,setReferences]=useState('');
 const [tabMenu,setTabMenu]=useState<any>(null);
 const commands=useRef<any>({}),latest=useRef<any>({});latest.current={meta,left,bottom,sidebarHidden,browserHidden,directoryVisible,workspaceLoading};
 const report=(e:any)=>setError(errorText(e));const send=(p:Promise<any>)=>p.catch(report);
 const perform=async(fn:()=>Promise<any>)=>{setBusy(true);try{return await fn();}catch(e){report(e);}finally{setBusy(false);}};
 function rememberDirectory(key:string,directory:string,root:string){
  setDirectoryNavigation(previous=>{
   const expanded=new Set(previous[key]?.expanded??[root]);
   for(let ancestor=directoryParent(directory);ancestor;ancestor=directoryParent(ancestor))expanded.add(ancestor);
   return {...previous,[key]:{directory,expanded:[...expanded]}};
  });
 }
 useEffect(()=>{const remove=api.onEvent((e:any)=>{
  if(e.type==='flush-fields'){window.dispatchEvent(new Event('flush-graph-views'));Promise.resolve().then(()=>{requireClosedField();return flushRangeEdits();}).then(()=>flushDocumentEdits()).then(()=>api.flushed(e.payload),err=>api.flushed(e.payload,errorText(err)));}
  if(e.type==='language')setLanguage(e.payload);
  if(e.type==='show-pipeline-assets')setShowPipelineAssets(e.payload===true);
  if(e.type==='wheel-settings')setWheelSettings(e.payload);
  if(e.type==='window-menu')setWindowMenu(e.payload);
  if(e.type==='fonts')applyFonts(e.payload);
  if(e.type==='workspace-loading')setWorkspaceLoading(e.payload);
  if(e.type==='project'){setProject(e.payload);setIssues(e.payload.issues);}
  if(e.type==='project-patch'){setProject(previous=>{if(!previous)return previous;const changes=new Map(e.payload.assets.map((a:any)=>[a.path,a]));return {...previous,...e.payload,assets:previous.assets.map(a=>(changes.get(a.path)||a) as any)};});setIssues(e.payload.issues);}
  if(e.type==='session')setSession(e.payload);if(e.type==='window-meta')setMeta(e.payload);
  if(e.type==='locate'){
   const {path,workspaceRoot,system:target}=e.payload as {path:string;workspaceRoot:string;system:AssetSystem};
   const key=directoryKey(workspaceRoot,target);
   rememberDirectory(key,directoryParent(path),workbenchRoots[target][0]);
   setLocatedAsset({path,key});setHome(false);setBrowserHidden(false);setMessage('已在内容浏览器中定位');
  }
  if(e.type==='error')report(e.payload);if(e.type==='command'&&(!latest.current.workspaceLoading||e.payload==='quit'))commands.current[e.payload]?.();
 });api.bootstrap().then((s:any)=>{applyFonts(s.settings.fonts);setWindowMenu(s.menu);setShowPipelineAssets(s.settings.showPipelineAssets===true);setWheelSettings(s.settings.wheelSettings||{});setProject(s.project);setWorkspaceLoading(s.workspaceLoading===true);setSession(s.session);setMeta(s.meta);setLanguage(s.settings.language==='en'?'en':'zh');setRecent(s.settings.recent||[]);setLeft(s.settings.layout?.left||230);setBottom(s.settings.layout?.bottom||240);setSidebarHidden(s.settings.layout?.sidebarHidden===true);setBrowserHidden(s.settings.layout?.browserHidden===true);setIssues(s.project?.issues||[]);setLoaded(true);}).catch(report);return remove;},[]);
 useEffect(()=>{const resize=()=>{setViewport({width:innerWidth,height:innerHeight});if(innerWidth>=1200)setCompactDirectoryOpen(false);};window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize);},[]);
 useEffect(()=>{document.querySelector('.file-tab.active')?.scrollIntoView({block:'nearest',inline:'nearest'});},[meta.file]);
 const assetView=useRef(draftAssetView());
 const assets=useMemo(()=>assetView.current(project?.assets||[],session.docs),[project?.assets,session.docs]);
 const browseDirectories=useMemo(()=>project?.directories.filter(directory=>directory==='Assets'||browseRoots.some(root=>inDirectory(directory,root)))??[],[project?.directories,browseRoots]);
 const browseAssets=useMemo(()=>assets.filter(asset=>browseRoots.some(root=>inDirectory(asset.path,root))),[assets,browseRoots]);
 const navigation=directoryNavigation[navigationKey];
 const dir=navigation&&browseDirectories.includes(navigation.directory)?navigation.directory:defaultDirectory;
 const locate=locatedAsset?.key===navigationKey?locatedAsset:null;
 function setDir(directory:string){
  if(!project)return;
  setLocatedAsset(null);
  if(directory==='Assets'||browseRoots.some(root=>inDirectory(directory,root))){
   rememberDirectory(navigationKey,directory,defaultDirectory);
   return;
  }
  // An explicit move or copy may choose a destination in the other workbench.
  const other=postMode?'gameplay':'post';
  const otherRoot=workbenchRoots[other][0];
  if(!inputMode&&inDirectory(directory,otherRoot))send(api.setCameraSystem(other).then(()=>rememberDirectory(directoryKey(project.workspaceRoot,other),directory,otherRoot)));
 }
 function setExpanded(expanded:string[]){
  setDirectoryNavigation(previous=>({...previous,[navigationKey]:{directory:previous[navigationKey]?.directory??dir,expanded}}));
 }
 const pipeline=useMemo(()=>processorPipeline(assets,meta.rig),[assets,meta.rig]);
 const scope=inputMode||postMode?assets.find(a=>a.path===meta.file)?.refs.map(r=>r.path):meta.file===meta.rig?pipeline.rig?.refs?.map((ref:any)=>ref.path):null;
 const doc=session.docs.find((d:any)=>d.path===meta.file),asset=assets.find(a=>a.path===meta.file),dirtyCount=session.docs.filter((d:any)=>d.dirty).length,disabled=busy||session.busy;
 const open=(path:string)=>send((async()=>{requireClosedField();await flushRangeEdits(meta.file||undefined);await flushDocumentEdits(meta.file||undefined);await api.openFile({path});})());
 const selectTab=(path:string)=>send((async()=>{requireClosedField();await flushRangeEdits(meta.file);await flushDocumentEdits(meta.file);await api.selectTab(path);})());
 const closeTab=(path:string)=>send((async()=>{requireClosedField();await flushRangeEdits(path);await flushDocumentEdits(path);await api.closeTab(path);})());
 async function save(all=false){requireClosedField();if(all)await api.flushEditors();const path=latest.current.meta.file;await flushRangeEdits(all?undefined:path);await flushDocumentEdits(all?undefined:path);const current=await api.sessionState();const docs=current.docs.filter((d:any)=>(d.dirty||d.sync?.canRetry)&&(all||d.path===path||d.editOrigins?.includes(path)));if(!docs.length)return;const result=await api.saveSession({paths:docs.map((d:any)=>d.path),versions:Object.fromEntries(docs.map((d:any)=>[d.path,d.version]))});
  const saved=project?.inputLive?'已提交输入修改，在游戏中按左 Ctrl+I 导入':'保存完成';
  const note=result.viewStatus==='published'?'相机视图已同步':result.viewStatus==='rejected'?'游戏拒绝同步相机视图':result.viewStatus?'相机视图未收到游戏确认':'';
  setMessage(note?[t(saved),t(note),result.viewError].filter(Boolean).join(' · '):saved);
 }
 async function switchInputSaveMode(enabled:boolean){
  requireClosedField();
  await flushRangeEdits();
  await flushDocumentEdits();
  setProject(await api.setInputLive(enabled));
  setMessage(enabled?'游戏会话已连接，可编辑 Mapping 参数':'已切换到离线保存');
 }
 async function validate(){await api.flushEditors();await flushRangeEdits();await flushDocumentEdits();const r=await api.validate();setIssues(r.issues);setShowIssues(true);setMessage(tt`Lua 校验完成 · ${r.checked} 个资产通过 · ${r.issues.filter((i:any)=>i.severity==='error').length} 个错误`);}
 async function selectWorkspace(root?:string){
  const entries=await api.selectWorkspace(root);
  if(entries)setRecent(entries);
 }
 async function openDebugger(root?:string,choose=false){
  const state=await debuggerApi.open(root,choose);
  if(!state)return;
  setRecent(previous=>[state.root,...previous.filter(item=>item!==state.root)].slice(0,8));
  setDebugRoot(state.root);
  setHome(false);
 }
 async function chooseProject(system:AssetSystem=inputMode?'input':cameraSystem, preferredWorkspace?:string){
  requireClosedField();
  await flushRangeEdits();
  await flushDocumentEdits();
  const p=await api.chooseProject(system==='input'?'input':'camera',preferredWorkspace,system==='input'?undefined:system);
  if(!p)return;
  setHome(false);
  setRecent(previous=>[p.workspaceRoot,...previous.filter(item=>item!==p.workspaceRoot)].slice(0,8));
  setProject(p);
  setLocatedAsset(null);
  setMessage('工作区已打开');
 }
 function enterWorkbench(system:HomeSystem){
  return perform(()=>system==='debugger'?openDebugger(recent[0]):chooseProject(system,recent[0]));
 }
 const toggle=(field:'sidebarHidden'|'browserHidden')=>{const hidden=field==='sidebarHidden'?latest.current.directoryVisible:!latest.current[field];if(field==='sidebarHidden'){setSidebarHidden(hidden);setCompactDirectoryOpen(!hidden&&innerWidth<1200);}else setBrowserHidden(hidden);send(api.preferences({layout:{[field]:hidden}}));};
 async function history(redo:boolean){
  if(disabled||!meta.file)return;
  await flushWheelEdits(meta.file);await flushDocumentEdits(meta.file);
  return api.history(meta.file,redo);
 }
 commands.current={quit:()=>perform(async()=>{requireClosedField();window.dispatchEvent(new Event('flush-graph-views'));await flushRangeEdits();await flushDocumentEdits();await api.finishClose();}),open:()=>perform(()=>!project||home?selectWorkspace():chooseProject()),save:()=>perform(()=>save()),'save-all':()=>perform(()=>save(true)),undo:()=>send(history(false)),redo:()=>send(history(true)),validate:()=>perform(validate),'toggle-sidebar':()=>toggle('sidebarHidden'),'toggle-browser':()=>toggle('browserHidden'),'reset-layout':()=>{setLeft(230);setBottom(240);setSidebarHidden(false);setBrowserHidden(false);setCompactDirectoryOpen(false);send(api.preferences({layout:{left:230,bottom:240,sidebarHidden:false,browserHidden:false}}));},'close-tab':()=>meta.file&&closeTab(meta.file)};
 if(debugRoot){
  const quit=commands.current.quit;
  commands.current={quit,open:()=>perform(()=>openDebugger(undefined,true)),'debugger-settings':()=>setDebuggerSettings(value=>value+1)};
 }
 useEffect(()=>{
  if(meta.kind!=='asset')return;
  const shortcut=(event:KeyboardEvent)=>{
   if(event.defaultPrevented||event.isComposing||event.altKey||!(event.ctrlKey||event.metaKey))return;
   const key=event.key.toLowerCase();
   const command=key==='s'?(event.shiftKey?'save-all':'save'):key==='z'?(event.shiftKey?'redo':'undo'):key==='w'?'close-tab':'';
   if(command){event.preventDefault();if(!event.repeat)commands.current[command]?.();}
  };
  window.addEventListener('keydown',shortcut);
  return()=>window.removeEventListener('keydown',shortcut);
 },[meta.kind]);
 if(home)for(const key of ['save','save-all','undo','redo','validate','close-tab'])delete commands.current[key];
 const clampSize=(axis:'left'|'bottom',size:number)=>axis==='bottom'?Math.max(150,Math.min(innerHeight-300,size)):Math.max(170,Math.min(440,innerWidth-490,size));
 const setSize=(axis:'left'|'bottom',size:number)=>(axis==='left'?setLeft:setBottom)(size);
 const resize=(e:any,axis:'left'|'bottom')=>{e.preventDefault();const start=axis==='bottom'?e.clientY:e.clientX,size=latest.current[axis];let current=size;const move=(ev:PointerEvent)=>{const delta=axis==='bottom'?start-ev.clientY:ev.clientX-start;current=clampSize(axis,size+delta);setSize(axis,current);};const end=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',end);window.removeEventListener('blur',end);send(api.preferences({layout:{[axis]:current}}));};window.addEventListener('pointermove',move);window.addEventListener('pointerup',end);window.addEventListener('blur',end);};
 const resizeKey=(e:any,axis:'left'|'bottom')=>{const direction=axis==='bottom'?(e.key==='ArrowUp'?1:e.key==='ArrowDown'?-1:0):e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0;if(direction){e.preventDefault();const size=clampSize(axis,latest.current[axis]+direction*10);setSize(axis,size);send(api.preferences({layout:{[axis]:size}}));}};
 const errors=error&&<div className="modal-overlay"><div className="modal" role="alertdialog" aria-label={t('操作未完成')}><h2>{t('操作未完成')}</h2><pre>{error}</pre><div className="modal-actions"><button onClick={()=>setError('')}>{t('关闭')}</button></div></div></div>;
 const dirtyMarker=(meta.kind==='asset'?doc?.dirty:dirtyCount>0)?'● ':'';
 const windowTitle=dirtyMarker+(meta.kind==='asset'?filename(meta.file)+' · ':'')+packageInfo.productName;
 useEffect(()=>{document.title=windowTitle;},[windowTitle]);
 const goHome=()=>perform(async()=>{const prefs=await api.home();setRecent(prefs.recent||[]);setDebugRoot('');setHome(true);setShowIssues(false);setReferences('');setTabMenu(null);setLocatedAsset(null);if(prefs.debuggerError)report(prefs.debuggerError);});
 const chrome=<WindowChrome onHome={(project||debugRoot)&&!home&&meta.kind==='main'?goHome:undefined} title={windowTitle} menu={windowMenu} disabled={workspaceLoading||!!debugRoot&&busy} onError={report}/>;
 if(!loaded)return <>{chrome}{!error&&<WorkspaceLoading/>}{errors}</>;
 const visibleTabs=meta.kind==='main'&&!inputMode?meta.tabs.filter((tab:any)=>(tab.cameraSystem||'gameplay')===cameraSystem):meta.tabs;
 const fileTabs=<div className="file-tabs" role="tablist" aria-label={t('文件标签页')}>{visibleTabs.map((tab:any)=>{const d=session.docs.find((d:any)=>d.path===tab.path),a=assets.find(a=>a.path===tab.path);return <div key={tab.path} className={'file-tab '+(tab.pinned?'pinned ':'')+(meta.file===tab.path?'active':'')}><button role="tab" aria-selected={meta.file===tab.path} aria-label={tab.path} title={tab.path} onClick={()=>selectTab(tab.path)} onContextMenu={e=>{if(meta.kind==='asset')return;e.preventDefault();setTabMenu({path:tab.path,left:Math.max(8,Math.min(innerWidth-180,e.clientX)),top:Math.max(8,Math.min(innerHeight-180,e.clientY))});}}><Icon name={assetIcons[a?.type]||'file'} className={'type-'+a?.type}/>{filename(tab.path)} {distinguishingDirectory(tab.path,visibleTabs)}{d?.dirty&&<span className="dirty-dot" title={t('未保存')}>●</span>}{d?.conflict&&<Icon name="warning" size={12}/>}{d?.sync?.canRetry&&<span title={d.sync.error||t('再次保存可重试视图同步')}><Icon name="warning" size={12}/></span>}</button>{tab.pinned?<span className="pinned-tab" title={t('固定标签')}><Icon name="pin" size={13}/></span>:<IconButton className="file-tab-close" icon="close" label={t('关闭标签 ')+tab.path} onClick={()=>closeTab(tab.path)}/>}</div>;})}</div>;
 const documentPanels=project&&<div className="document-panels" hidden={!meta.file}>{meta.tabs.map((tab:any)=><AssetDocument onReferences={setReferences} showPipelineAssets={showPipelineAssets} wheelSettings={wheelSettings} key={tab.path} tab={tab} navigation={meta} active={meta.file===tab.path} doc={session.docs.find((d:any)=>d.path===tab.path)} assets={assets} effectCatalog={project.effectCatalog} inputCatalog={project.inputCatalog} inputLive={project.inputLive} open={open} report={report} session={session} workspace={project.workspaceRoot} module={project.module||'camera'}/>)}</div>;
 if(project&&meta.kind==='asset')return <>{chrome}<div className="app-shell asset-workbench standalone-editor">
  <header className="toolbar"><Icon name={assetIcons[asset?.type]||'file'}/><strong title={meta.file}>{filename(meta.file)}</strong>
  <button disabled={disabled||!doc} onClick={()=>perform(()=>save())}>{t('保存')}</button>
  <IconButton icon="undo" label={t('撤销')} disabled={disabled||!doc?.canUndo} onClick={commands.current.undo}/>
  <IconButton icon="redo" label={t('重做')} disabled={disabled||!doc?.canRedo} onClick={commands.current.redo}/>
  <div className="spacer"/>{doc?.dirty?t('未保存'):t('全部已保存')}</header>
  {fileTabs}{documentPanels}<footer className="statusbar" role="status">{t(message)}</footer>{errors}</div></>;
 if(debugRoot)return <>{chrome}<DebuggerWorkbench key={debugRoot} api={debuggerApi} settingsRequest={debuggerSettings} navigating={busy}/>{errors}</>;
 if(!project||home)return <>{chrome}<main className="home-screen" inert={workspaceLoading} aria-hidden={workspaceLoading||undefined}>
  <HomeScreen recent={recent} disabled={disabled}
   onEnter={enterWorkbench}
   onSelect={root=>perform(()=>selectWorkspace(root))}/>
  {errors}
 </main>{workspaceLoading&&<WorkspaceLoading/>}</>;
 return <>{chrome}<div className="app-shell asset-workbench" inert={workspaceLoading} aria-hidden={workspaceLoading||undefined}>
  <header className="toolbar"><IconButton icon="sidebar" label={t(directoryVisible?'隐藏目录':'显示目录')} onClick={()=>toggle('sidebarHidden')}/><div className="app-brand"><Icon name={inputMode?'input':postMode?'outputs':'camera'} size={23}/><b>{t(systemName)}</b></div><button onClick={()=>perform(()=>chooseProject())}><Icon name="folder"/>{t('打开工作区')}</button><div className="toolbar-divider"/><button disabled={disabled||!doc} onClick={()=>perform(()=>save())}><Icon name="save"/>{t('保存')}</button><button disabled={disabled||!session.docs.length} onClick={()=>perform(()=>save(true))}><Icon name="saveAll"/>{t('全部保存')}</button><IconButton icon="undo" label={t('撤销')} disabled={disabled||!doc?.canUndo} onClick={()=>send(api.history(meta.file,false))}/><IconButton icon="redo" label={t('重做')} disabled={disabled||!doc?.canRedo} onClick={()=>send(api.history(meta.file,true))}/><div className="spacer"/>
   {inputMode?<select aria-label={t('输入保存模式')} disabled={disabled} value={project.inputLive?'game':'offline'} onChange={e=>{const enabled=e.target.value==='game';void perform(()=>switchInputSaveMode(enabled));}}>
    <option value="offline">{t('离线保存')}</option><option value="game">{t('游戏会话')}</option>
   </select>:!postMode&&<RigSelector assets={assets} rig={pipeline.rig} onRig={open}/>}
   <button className="validate-button" onClick={()=>perform(validate)} disabled={disabled}><Icon name="check"/>{t('校验项目')} <kbd>F7</kbd></button></header>
  <div className="asset-workbench-body" style={{gridTemplateColumns:`${directoryVisible?left:0}px ${directoryVisible?5:0}px minmax(0,1fr)`}}><div className="folder-host" hidden={!directoryVisible}><DirectoryTree key={navigationKey} directories={browseDirectories} roots={browseRoots} assetCount={browseAssets.length} dir={dir} locate={locate} expanded={navigation?.expanded??[defaultDirectory]} onExpand={setExpanded} onSelect={setDir}/></div><div hidden={!directoryVisible} className="resize-handle vertical directory-resize" role="separator" aria-label={t('调整目录宽度')} aria-orientation="vertical" aria-valuenow={left} tabIndex={0} onKeyDown={e=>resizeKey(e,'left')} onPointerDown={e=>resize(e,'left')}/><main className="asset-workbench-main" style={{gridTemplateRows:`minmax(200px,1fr) ${browserHidden?'0px 0px':`5px ${Math.max(150,Math.min(bottom,viewport.height-300))}px`}`}}>
   <section className="document-workspace" aria-label={t('资产详情')}>{fileTabs}
    {documentPanels}{!meta.file&&<div className="workbench-start"><Icon name={inputMode?"input":"camera"} size={48}/></div>}
   </section>
   <div hidden={browserHidden} className="resize-handle horizontal browser-resize" role="separator" aria-label={t('调整内容浏览器高度')} aria-orientation="horizontal" aria-valuenow={bottom} tabIndex={0} onKeyDown={e=>resizeKey(e,'bottom')} onPointerDown={e=>resize(e,'bottom')}/><div className="browser-host" hidden={browserHidden}><ContentBrowser project={{...project,assets}} navigationKey={navigationKey} directories={browseDirectories} browseAssets={browseAssets} dir={dir} onSelect={setDir} onOpen={open} locate={locate} docs={session.docs} scope={scope} onReferences={setReferences}/></div>
  </main></div>
  <footer className="statusbar"><span className={'status-dot '+(disabled?'busy':'')}/><span className="status-message">{t(message)}</span><div className="spacer"/><button onClick={()=>toggle('browserHidden')} aria-pressed={!browserHidden}><Icon name="folder" size={13}/>{t('内容浏览器')}</button><button onClick={()=>setShowIssues(v=>!v)}>{t('诊断')} {issues.length||''}</button><span>{dirtyCount?dirtyCount+t(' 份共享草稿'):t('全部已保存')}</span><span>v{packageInfo.version}</span></footer>
  {showIssues&&<div className="modal-overlay"><div className="modal diagnostics" role="dialog" aria-label={t('项目诊断')}><h2>{t('项目诊断')}</h2>{!issues.length&&<p>{t('校验通过，没有发现问题。')}</p>}{issues.map((i,n)=><button className={'problem '+i.severity} key={n} onClick={()=>{if(i.path){open(i.path);setShowIssues(false);}}}><div><b>{i.message}</b><small>{filename(i.path||'')} {i.field}</small></div></button>)}<div className="modal-actions"><button onClick={()=>setShowIssues(false)}>{t('关闭')}</button></div></div></div>}
  {tabMenu&&<div className="menu-dismiss" onPointerDown={()=>setTabMenu(null)}><div className="context-menu tab-menu" role="menu" style={{left:tabMenu.left,top:tabMenu.top}} onPointerDown={e=>e.stopPropagation()}>
   <button role="menuitem" onClick={()=>{setReferences(tabMenu.path);setTabMenu(null);}}>{t('\u67e5\u770b\u5f15\u7528')}</button>
   <button role="menuitem" onClick={()=>{send(api.reveal(tabMenu.path));setTabMenu(null);}}>{t('\u5728\u76ee\u5f55\u4e2d\u5b9a\u4f4d')}</button>
   <button role="menuitem" onClick={()=>{send(api.discard(tabMenu.path));setTabMenu(null);}}>{t('\u8fd8\u539f\u8349\u7a3f')}</button>
   <button role="menuitem" disabled={meta.tabs.some((tab:any)=>tab.path===tabMenu.path&&tab.pinned)} onClick={()=>{closeTab(tabMenu.path);setTabMenu(null);}}>{t('\u5173\u95ed\u6807\u7b7e')}</button>
  </div></div>}
  {references&&<div className="modal-overlay"><div className="modal reference-dialog" role="dialog" aria-label={t('资产引用')}><h2>{t('资产引用')}</h2><h3>{t('直接引用方')}</h3><div className="reference-results">{assets.filter(a=>a.refs.some(r=>r.path===references)).map(a=><button key={a.path} onClick={()=>{open(a.path);setReferences('');}}><Icon name={assetIcons[a.type]||'file'}/>{filename(a.path)} {distinguishingDirectory(a.path,assets)}</button>)}{!assets.some(a=>a.refs.some(r=>r.path===references))&&<small>{t('没有引用方')}</small>}</div><h3>{t('引用的资产')}</h3><div className="reference-results">{assets.find(a=>a.path===references)?.refs.map((r,i)=><button key={i} onClick={()=>{open(r.path);setReferences('');}}><Icon name="link"/>{r.field} → {filename(r.path)} {distinguishingDirectory(r.path,assets)}</button>)}</div><div className="modal-actions"><button onClick={()=>setReferences('')}>{t('关闭')}</button></div></div></div>}{errors}
 </div>{workspaceLoading&&<WorkspaceLoading/>}</>;
}
