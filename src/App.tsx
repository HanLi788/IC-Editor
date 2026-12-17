import packageInfo from '../package.json';
import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import SplitWorkspace,{type PaneControls} from './SplitWorkspace';
import {EditorApi,useEditorApi} from './EditorApi';
import AssetPicker from './AssetPicker';
import {flushDocumentEdits} from './documentEdits.mjs';
import {flushRangeEdits,flushWheelEdits} from './rangeDrafts';
import {t,useLanguage,setLanguage} from './i18n';
import {directoryParent,distinguishingDirectory,inDirectory,workbenchRoots} from './assetPaths.mjs';
import {Snapshot,filename} from './types';
import {draftAssetView} from './draftAssets.mjs';
import Icon,{IconButton,assetIcons} from './Icon';
import DirectoryTree from './DirectoryTree';
import NewAssetDialog,{Creation,FieldCreation,creationTypes,fieldDirectory} from './NewAssetDialog';
import ContentBrowser from './ContentBrowser';
import {assetHierarchy,identity} from './assetHierarchy.mjs';
import AssetDocument from './AssetDocument';
import WindowChrome,{type MenuEntry} from './WindowChrome';
import {DialogTargetProvider,useDialogShelf} from './DialogShelf';
import HomeScreen,{systems,type AssetSystem,type HomeSystem} from './HomeScreen';
import DebuggerWorkbench from './debugger/DebuggerWorkbench';
import type {DebuggerApi} from './debugger/model';
import WorkspaceLoading from './WorkspaceLoading';
import {applyFonts} from './fonts';
import {applyTheme} from './editorTheme';
import {cameraSelection} from './cameraCategories';
import {rigChoicesBySpace} from './pipelineViewModel.mjs';
import type {WheelSettings} from './WheelSettings';
const desktop=window.cameraEditor;
const debuggerApi:DebuggerApi=desktop.debugger;
type DirectoryNavigation={directory:string;expanded:string[]};
type LocatedAsset={path:string;key:string};
const directoryKey=(workspace:string,system:AssetSystem)=>JSON.stringify([workspace.toLowerCase(),system]);
function requireClosedField(){if(Array.from(document.querySelectorAll('.field-dialog')).some(node=>node.checkVisibility()))throw Error('\u8bf7\u5148\u786e\u8ba4\u6216\u53d6\u6d88\u5f53\u524d\u5b57\u6bb5\u7f16\u8f91');}
const errorText=(e:any)=>String(e?.message||e).replace(/^Error invoking remote method '[^']+': Error: /,'');
export default function App({pane}:{pane?:PaneControls}={}){
 const api=useMemo(()=>pane?{...desktop,...desktop.paneApi(pane.id)}:desktop,[pane?.id]);
 return <EditorApi.Provider value={api}><Workbench pane={pane}/></EditorApi.Provider>;
}
function Workbench({pane}:{pane?:PaneControls}){
 const api=useEditorApi();
 const shelf=useDialogShelf();
 const [split,setSplit]=useState<{modules:HomeSystem[];root:string}|null>(null);
 const [preparingSplit,setPreparingSplit]=useState(false);
 const pendingPanes=useRef<Set<HomeSystem>|null>(null);
 const [openingAsset,setOpeningAsset]=useState(false);
 useLanguage();
 const [project,setProject]=useState<Snapshot|null>(null),[session,setSession]=useState<any>({docs:[],busy:false}),[meta,setMeta]=useState<any>({file:'',tabs:[],rig:'',processor:''});
 const [creation,setCreation]=useState<Creation|null>(null);
 const [home,setHome]=useState(false);
 const [debugRoot,setDebugRoot]=useState(pane?.id==='debugger'?pane.root:''),[debuggerSettings,setDebuggerSettings]=useState(0);
 const inputMode=project?.module==='input';
 const cameraSystem=meta.cameraSystem==='post'?'post':'gameplay';
 const postMode=!inputMode&&meta.kind==='main'&&cameraSystem==='post';
 const system:AssetSystem=inputMode?'input':cameraSystem;
 const browseRoots=workbenchRoots[system],defaultDirectory=browseRoots[0];
 const navigationKey=project?directoryKey(project.workspaceRoot,system):'';
 useEffect(()=>setCreation(null),[navigationKey,home]);
 const [loaded,setLoaded]=useState(false),[recent,setRecent]=useState<string[]>([]);
 const [directoryNavigation,setDirectoryNavigation]=useState<Record<string,DirectoryNavigation>>({});
 const [locatedAsset,setLocatedAsset]=useState<LocatedAsset|null>(null);
 const [detailFullscreen,setDetailFullscreen]=useState(false);
 const [wheelSettings,setWheelSettings]=useState<WheelSettings>({});
 const [windowMenu,setWindowMenu]=useState<MenuEntry[]>([]);
 const [workspaceLoading,setWorkspaceLoading]=useState(false);
 const [left,setLeft]=useState(230),[bottom,setBottom]=useState(240);
 const [viewport,setViewport]=useState({width:innerWidth,height:innerHeight});
 const [issues,setIssues]=useState<any[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[showIssues,setShowIssues]=useState(false),[references,setReferences]=useState('');
 const [notice,setNotice]=useState<{text:string}|null>(null);
 useEffect(()=>{
  if(!notice)return;
  const timer=window.setTimeout(()=>setNotice(null),5000);
  return ()=>window.clearTimeout(timer);
 },[notice]);
 const [tabMenu,setTabMenu]=useState<any>(null);
 const commands=useRef<any>({}),latest=useRef<any>({});latest.current={meta,left,bottom,workspaceLoading:workspaceLoading||preparingSplit||pane?.preparing,handlesCommands:!split&&(!pane||pane.active)};
 const report=(e:any)=>setError(errorText(e));const send=(p:Promise<any>)=>p.catch(report);
 const perform=async(fn:()=>Promise<any>)=>{setBusy(true);try{return await fn();}catch(e){report(e);}finally{setBusy(false);}};
 async function startSplit(modules:HomeSystem[]){
  if(pendingPanes.current)return;
  pendingPanes.current=new Set(modules);
  setHome(true);
  setPreparingSplit(true);
  try{
   const next=await desktop.startSplit(modules,recent[0]);
   if(next){setSplit(next);return;}
  }catch(e){report(e);}
  pendingPanes.current=null;
  setPreparingSplit(false);
 }
 const paneInitialized=useCallback(async(id:HomeSystem,problem?:string)=>{
  const pending=pendingPanes.current;
  if(!pending?.delete(id))return;
  if(problem){
   pendingPanes.current=null;
   const name=t(systems.find(system=>system.id===id)!.title);
   let message=name+' · '+problem;
   try{const prefs=await desktop.home();setRecent(prefs.recent||[]);if(prefs.debuggerError)message+='\n'+prefs.debuggerError;}
   catch(e){message+='\n'+errorText(e);}
   setSplit(null);
   setError(message);
  }else if(pending.size)return;
  pendingPanes.current=null;
  setPreparingSplit(false);
 },[]);
 const debuggerInitialized=useCallback((problem?:string)=>pane?.onInitialized('debugger',problem),[pane?.onInitialized]);
 useEffect(()=>{
  if(loaded&&pane?.preparing&&pane.id!=='debugger')pane.onInitialized(pane.id);
 },[loaded,pane?.id,pane?.preparing,pane?.onInitialized]);
 function rememberDirectory(key:string,directory:string,root:string){
  setDirectoryNavigation(previous=>{
   const expanded=new Set(previous[key]?.expanded??[root]);
   for(let ancestor=directoryParent(directory);ancestor;ancestor=directoryParent(ancestor))expanded.add(ancestor);
   return {...previous,[key]:{directory,expanded:[...expanded]}};
  });
 }
 useEffect(()=>{const remove=api.onEvent((e:any)=>{
  if(e.type==='flush-fields'){Promise.resolve().then(()=>{requireClosedField();return flushRangeEdits();}).then(()=>flushDocumentEdits()).then(()=>api.flushed(e.payload),err=>api.flushed(e.payload,errorText(err)));}
  if(e.type==='language')setLanguage(e.payload);
  if(e.type==='wheel-settings')setWheelSettings(e.payload);
  if(e.type==='window-menu')setWindowMenu(e.payload);
  if(e.type==='fonts')applyFonts(e.payload);
  if(!pane&&e.type==='theme')applyTheme(e.payload);
  if(e.type==='workspace-loading')setWorkspaceLoading(e.payload);
  if(e.type==='project'){setProject(e.payload);setIssues(e.payload.issues);}
  if(e.type==='project-patch'){setProject(previous=>{if(!previous)return previous;const changes=new Map(e.payload.assets.map((a:any)=>[a.path,a]));return {...previous,...e.payload,assets:previous.assets.map(a=>(changes.get(a.path)||a) as any)};});setIssues(e.payload.issues);}
  if(e.type==='session')setSession(e.payload);if(e.type==='window-meta')setMeta(e.payload);
  if(e.type==='locate'){
   const {path,workspaceRoot,system:target}=e.payload as {path:string;workspaceRoot:string;system:AssetSystem};
   const key=directoryKey(workspaceRoot,target);
   rememberDirectory(key,directoryParent(path),workbenchRoots[target][0]);
   setLocatedAsset({path,key});setDetailFullscreen(false);setHome(false);
  }
  if(e.type==='error')report(e.payload);if(e.type==='command'&&latest.current.handlesCommands&&(!latest.current.workspaceLoading||e.payload==='quit'))commands.current[e.payload]?.();
 });let mounted=true;
 api.bootstrap().then((s:any)=>{if(!mounted)return;if(!pane)applyTheme(s.settings.theme);applyFonts(s.settings.fonts);setWindowMenu(s.menu);setWheelSettings(s.settings.wheelSettings||{});setProject(s.project);setWorkspaceLoading(s.workspaceLoading===true);setSession(s.session);setMeta(s.meta);setLanguage(s.settings.language==='en'?'en':'zh');setRecent(s.settings.recent||[]);setLeft(s.settings.layout?.left||230);setBottom(s.settings.layout?.bottom||240);setIssues(s.project?.issues||[]);setLoaded(true);})
  .catch((e:unknown)=>{if(mounted){if(pane)pane.onInitialized(pane.id,errorText(e));else report(e);}});
 return ()=>{mounted=false;remove();};},[]);
 useEffect(()=>{const resize=()=>setViewport({width:innerWidth,height:innerHeight});window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize);},[]);
 const requestedTabFocus=useRef('');
 useEffect(()=>{
 const host=pane?document.querySelector('[data-pane="'+pane.id+'"]'):document;
 const tab=host?.querySelector<HTMLButtonElement>('.file-tab.active [role=tab]');
  tab?.scrollIntoView({block:'nearest',inline:'nearest'});
  if(requestedTabFocus.current===meta.file&&document.activeElement===document.body)tab?.focus({preventScroll:true});
  requestedTabFocus.current='';
 },[meta.file]);
 const assetView=useRef(draftAssetView());
 const assets=useMemo(()=>assetView.current(project?.assets||[],session.docs),[project?.assets,session.docs]);
 const hierarchy=useMemo(()=>assetHierarchy(assets),[assets]);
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
 const cameraNav=useMemo(()=>{
  const root=assets.find(a=>a.documentId==='Camera/Framework.camera');
  return root?{root,groups:rigChoicesBySpace(assets),protocol:project?.effectCatalog?.rigSections}:null;
 },[assets,project?.effectCatalog?.rigSections]);
 const doc=session.docs.find((d:any)=>d.path===meta.file),asset=assets.find(a=>a.path===meta.file),dirtyCount=session.docs.filter((d:any)=>d.dirty).length,disabled=busy||session.busy;
 const activeSection=meta.tabs.find((tab:any)=>tab.path===meta.file)?.section;
 const selection=cameraNav&&asset&&(asset.type==='Rig'||asset.type==='Camera'&&activeSection)?cameraSelection(cameraNav,hierarchy,[identity(asset)],activeSection):undefined;
 const scope=selection?.selectedGroup?selection.selectedGroup.fields.flatMap(f=>f.mount?.members.map(m=>m.asset.path)||[]):
  inputMode||postMode||asset?.type==='Rig'?asset?.refs.map(ref=>ref.path):null;
 const open=(path:string,trail?:string[],section?:string)=>send((async()=>{requireClosedField();await flushRangeEdits(meta.file||undefined);await flushDocumentEdits(meta.file||undefined);await api.openFile({path,trail,section});})());
 const selectTab=(path:string)=>send((async()=>{requireClosedField();await flushRangeEdits(meta.file);await flushDocumentEdits(meta.file);requestedTabFocus.current=path;await api.selectTab(path);})());
 const closeTab=(path:string)=>send((async()=>{requireClosedField();await flushRangeEdits(path);await flushDocumentEdits(path);await api.closeTab(path);})());
 async function save(all=false){requireClosedField();if(all)await api.flushEditors();const path=latest.current.meta.file;await flushRangeEdits(all?undefined:path);await flushDocumentEdits(all?undefined:path);
  if(all&&pane){
   const receipts=await desktop.splitSaveAll();
   const pending=receipts.find((r:any)=>r.viewStatus&&r.viewStatus!=='published');
   setNotice({text:pending?(pending.viewError||t('相机视图未收到游戏确认')):t('全部保存完成')});
   return;
  }
  const current=await api.sessionState();const docs=current.docs.filter((d:any)=>(d.dirty||d.sync?.canRetry)&&(all||d.path===path||d.editOrigins?.includes(path)));if(!docs.length)return;const result=await api.saveSession({paths:docs.map((d:any)=>d.path),versions:Object.fromEntries(docs.map((d:any)=>[d.path,d.version]))});
  const saved=project?.inputLive?'已提交输入修改，在游戏中按左 Ctrl+I 导入':'保存完成';
  const note=result.viewStatus==='published'?'相机视图已同步':result.viewStatus==='rejected'?'游戏拒绝同步相机视图':result.viewStatus?'相机视图未收到游戏确认':'';
  setNotice({text:[t(saved),t(note),result.viewError].filter(Boolean).join(' · ')});
 }
 async function switchInputSaveMode(enabled:boolean){
  requireClosedField();
  await flushRangeEdits();
  await flushDocumentEdits();
  setProject(await api.setInputLive(enabled));
  setNotice({text:t(enabled?'游戏会话已连接，可编辑 Mapping 参数':'已切换到离线保存')});
 }
 async function validate(){
  setNotice(null);
  await api.flushEditors();await flushRangeEdits();await flushDocumentEdits();
  const result=await api.validate();
  setIssues(result.issues);setShowIssues(result.issues.length>0);
  if(!result.issues.length)setNotice({text:t('校验通过，没有发现问题。')});
 }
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
 }
 function enterWorkbench(system:HomeSystem){
  return perform(()=>system==='debugger'?openDebugger(recent[0]):chooseProject(system,recent[0]));
 }
 async function history(redo:boolean){
  if(disabled||!meta.file)return;
  await flushWheelEdits(meta.file);await flushDocumentEdits(meta.file);
  return api.history(meta.file,redo);
 }
 const workbenchActive=!!project&&!home&&!debugRoot;
 useLayoutEffect(()=>shelf?.register(pane?.id||'main',async target=>{
  if(split||preparingSplit)throw Error(t('请退出分屏协作后恢复此弹窗'));
  requireClosedField();
  await flushRangeEdits();await flushDocumentEdits();
  if(pane){
   if(project?.workspaceRoot.toLowerCase()!==target.workspace.toLowerCase())throw Error(t('无法恢复此弹窗的工作区'));
   pane.focus();
  }else if(!workbenchActive||project.workspaceRoot.toLowerCase()!==target.workspace.toLowerCase()||system!==target.system){
   const next=await api.openProject(target.workspace,target.system==='input'?'input':'camera',target.system==='input'?undefined:target.system);
   setProject(next);setHome(false);setDebugRoot('');setLocatedAsset(null);
  }
  await api.openFile({path:target.path,trail:target.trail,section:target.section});
 }));
 const dialogOpen=()=>Array.from(document.querySelectorAll('.modal-overlay,dialog[open]')).some(node=>node.checkVisibility());
 const creationAsset=selection?.rig||asset;
 commands.current={
  quit:()=>perform(async()=>{requireClosedField();await flushRangeEdits();await flushDocumentEdits();await api.finishClose(shelf?.hasPending()===true);}),
  open:()=>perform(()=>!workbenchActive?selectWorkspace():chooseProject())
 };
 if(workbenchActive&&!workspaceLoading){
  Object.assign(commands.current,{
   'new-asset':()=>{if(!disabled&&!project.inputLive&&!dialogOpen())setCreation(creationAsset?.type==='IMC'?{type:'Mapping',mappingMount:{ownerPath:creationAsset.path},directory:fieldDirectory(project,creationAsset.path,'Mapping')}:{type:creationAsset?.type,directory:creationAsset?directoryParent(creationAsset.path):dir});},
   save:()=>!disabled&&perform(()=>save()),'save-all':()=>!disabled&&perform(()=>save(true)),
   undo:()=>send(history(false)),redo:()=>send(history(true)),
   validate:()=>!disabled&&perform(validate),diagnostics:()=>setShowIssues(true),
   'detail-fullscreen':()=>{if(!dialogOpen())setDetailFullscreen(current=>!current);},
   'reset-layout':()=>{setLeft(230);setBottom(240);send(api.preferences({layout:{left:230,bottom:240}}));},
   'close-tab':()=>meta.file&&closeTab(meta.file)
  });
  if(inputMode)for(const [name,live] of [['input-game',true],['input-offline',false]] as const){
   commands.current[name]=()=>!disabled&&!!project.inputLive!==live&&perform(()=>switchInputSaveMode(live));
  }
 }
 if(debugRoot){
  const quit=commands.current.quit;
  commands.current={quit,open:()=>perform(()=>openDebugger(undefined,true)),'debugger-settings':()=>setDebuggerSettings(value=>value+1)};
 }
 if(pane){
  Object.assign(commands.current,{
   open:()=>{if(pane.id!=='debugger'&&!dialogOpen())setOpeningAsset(true);},
   'save-all':()=>!disabled&&perform(()=>save(true)),
   'detail-fullscreen':()=>{if(!dialogOpen())pane.toggle();},
   'reset-layout':pane.reset
  });
 }
 useEffect(()=>{setDetailFullscreen(false);setNotice(null);},[home,navigationKey]);
 useEffect(()=>{
  if(!detailFullscreen)return;
  const escape=(event:KeyboardEvent)=>{
   if(event.key!=='Escape'||event.defaultPrevented||event.isComposing||Array.from(document.querySelectorAll('[role=dialog], [role=alertdialog], [role=menu], [role=listbox], :popover-open')).some(node=>node.checkVisibility()))return;
   event.preventDefault();setDetailFullscreen(false);
  };
  window.addEventListener('keydown',escape);
  return()=>window.removeEventListener('keydown',escape);
 },[detailFullscreen]);
 const clampSize=(axis:'left'|'bottom',size:number)=>axis==='bottom'?Math.max(150,Math.min(viewport.height-300,size)):Math.max(170,Math.min(440,viewport.width-490,size));
 const setSize=(axis:'left'|'bottom',size:number)=>(axis==='left'?setLeft:setBottom)(size);
 const resize=(e:any,axis:'left'|'bottom')=>{e.preventDefault();const start=axis==='bottom'?e.clientY:e.clientX,size=clampSize(axis,latest.current[axis]);let current=size;const move=(ev:PointerEvent)=>{const delta=axis==='bottom'?start-ev.clientY:ev.clientX-start;current=clampSize(axis,size+delta);setSize(axis,current);};const end=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',end);window.removeEventListener('blur',end);send(api.preferences({layout:{[axis]:current}}));};window.addEventListener('pointermove',move);window.addEventListener('pointerup',end);window.addEventListener('blur',end);};
 const resizeKey=(e:any,axis:'left'|'bottom')=>{const direction=axis==='bottom'?(e.key==='ArrowUp'?1:e.key==='ArrowDown'?-1:0):e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0;if(direction){e.preventDefault();const size=clampSize(axis,latest.current[axis]+direction*10);setSize(axis,size);send(api.preferences({layout:{[axis]:size}}));}};
 const errors=error&&<div className="modal-overlay"><div className="modal" role="alertdialog" aria-label={t('操作未完成')}><h2>{t('操作未完成')}</h2><pre>{error}</pre><div className="modal-actions"><button onClick={()=>setError('')}>{t('关闭')}</button></div></div></div>;
 const windowTitle=(dirtyCount?'● ':'')+packageInfo.productName+(pane?' · '+t('分屏协作'):'');
 useEffect(()=>{if(!split&&(!pane||pane.active))document.title=windowTitle;},[windowTitle,pane?.active,split]);
 const goHome=()=>perform(async()=>{
  requireClosedField();
  const discardSplit=!!split&&shelf?.hasPending(true);
  if(discardSplit&&!window.confirm(t('返回首页将丢弃本次分屏协作中挂起的弹窗草稿，是否继续？')))return;
  await flushRangeEdits();await flushDocumentEdits();
  const prefs=await api.home();
  if(discardSplit)shelf?.discardSplitDrafts();
  setRecent(prefs.recent||[]);setDebugRoot('');setHome(true);setSplit(null);setShowIssues(false);setReferences('');setTabMenu(null);setLocatedAsset(null);
  if(prefs.debuggerError)report(prefs.debuggerError);
 });
 const quickAction=(command:string,icon:string,label:string,shortcut:string,enabled:boolean,caption=false)=>
  <IconButton icon={icon} label={t(label)} title={t(label)+' ('+shortcut+')'} disabled={disabled||workspaceLoading||!enabled}
   onClick={()=>commands.current[command]?.()}>{caption&&<><span className="action-caption">{t(label)}</span><kbd>{shortcut}</kbd></>}</IconButton>;
 const actions=(workbenchActive||pane)&&<div className="chrome-actions" role="group" aria-label={t('编辑操作')}>
  {quickAction('undo','undo','撤销','Ctrl+Z',!debugRoot&&doc?.canUndo)}{quickAction('redo','redo','重做','Ctrl+Shift+Z',!debugRoot&&doc?.canRedo)}
  <span aria-hidden="true"/>{quickAction('save','save','保存','Ctrl+S',!debugRoot&&!!doc)}{quickAction('save-all','saveAll','全部保存','Ctrl+Shift+S',!!pane||!!session.docs.length)}
  <span aria-hidden="true"/>{quickAction('validate','check','校验项目','F7',!debugRoot,true)}
 </div>;
 const menu=windowMenu.map(group=>({...group,children:group.children?.map(item=>{
  if(item.command==='detail-fullscreen')return {...item,checked:pane?pane.expanded:detailFullscreen};
  if(!pane)return item;
  if(item.children?.some(child=>child.command==='input-game'))return {...item,enabled:pane.id==='input',children:item.children.map(child=>({...child,checked:child.command===(project?.inputLive?'input-game':'input-offline')}))};
  if(item.shortcut==='Ctrl+O')return {...item,label:t('打开资产…'),enabled:!debugRoot};
  if(item.command==='debugger-settings')return {...item,enabled:!!debugRoot};
  if(item.command==='new-asset')return {...item,enabled:!!project&&!project.inputLive&&!debugRoot};
  if(item.command&&['save','undo','redo','close-tab','validate','diagnostics'].includes(item.command))return {...item,enabled:!debugRoot&&!!doc&&(item.command==='undo'?doc.canUndo:item.command==='redo'?doc.canRedo:true)};
  return item;
 })}));
 const bar=<WindowChrome onHome={pane?pane.home:(project||debugRoot)&&!home&&meta.kind==='main'?goHome:undefined} title={windowTitle} menu={menu} actions={actions} disabled={workspaceLoading||preparingSplit||!!debugRoot&&busy} onError={report}/>;
 const chrome=pane?(pane.active&&!pane.preparing?createPortal(bar,document.body):null):bar;
 if(split||preparingSplit)return <>
  {split&&<SplitWorkspace {...split} preparing={preparingSplit} onInitialized={paneInitialized} home={goHome} render={options=><App pane={options}/>}/>}
  {preparingSplit&&<>{chrome}<WorkspaceLoading label="正在准备分屏协作…"/></>}
  {errors}
 </>;
 if(!loaded)return <>{chrome}{!pane&&!error&&<WorkspaceLoading/>}{errors}</>;
 const visibleTabs=meta.kind==='main'&&!inputMode?meta.tabs.filter((tab:any)=>tab.cameraSystem==='shared'||(tab.cameraSystem||'gameplay')===cameraSystem):meta.tabs;
 const fileTabs=<div className="file-tabs" role="tablist" aria-label={t('文件标签页')}>{visibleTabs.map((tab:any)=>{const d=session.docs.find((d:any)=>d.path===tab.path),a=assets.find(a=>a.path===tab.path);return <div key={tab.path} className={'file-tab '+(tab.pinned?'pinned ':'')+(meta.file===tab.path?'active':'')}><button role="tab" aria-selected={meta.file===tab.path} aria-label={tab.path} title={tab.path} onClick={()=>selectTab(tab.path)} onContextMenu={e=>{e.preventDefault();setTabMenu({path:tab.path,left:Math.max(8,Math.min(innerWidth-180,e.clientX)),top:Math.max(8,Math.min(innerHeight-180,e.clientY))});}}><Icon name={assetIcons[a?.type]||'file'} className={'type-'+a?.type}/>{filename(tab.path)} {distinguishingDirectory(tab.path,visibleTabs)}{session.docs.some((item:any)=>item.dirty&&(item.path===tab.path||item.editOrigins?.includes(tab.path)))&&<span className="dirty-dot" title={t('未保存')}>●</span>}{d?.conflict&&<Icon name="warning" size={12}/>}{d?.sync?.canRetry&&<span title={d.sync.error||t('再次保存可重试视图同步')}><Icon name="warning" size={12}/></span>}</button>{tab.pinned?<span className="pinned-tab" title={t('固定标签')}><Icon name="pin" size={13}/></span>:<IconButton className="file-tab-close" icon="close" label={t('关闭标签 ')+tab.path} onClick={()=>closeTab(tab.path)}/>}</div>;})}</div>;
 const newTypes=project?creationTypes(project,postMode):[];
 const newDialog=creation&&project&&<NewAssetDialog key={navigationKey} project={project} types={newTypes} initial={creation} onClose={()=>setCreation(null)} onCreated={file=>{
   setCreation(null);
   if(creation.onCreated)creation.onCreated(file);
   else {if(meta.kind==='main')setDir(directoryParent(file));open(file);}
 }}/>;
 const referenceDialog=references&&<div className="modal-overlay"><div className="modal reference-dialog" role="dialog" aria-label={t('资产引用')}><h2>{t('资产引用')}</h2><h3>{t('直接引用方')}</h3><div className="reference-results">{assets.filter(a=>a.refs.some(r=>r.path===references)).map(a=><button key={a.path} onClick={()=>{open(a.path);setReferences('');}}><Icon name={assetIcons[a.type]||'file'}/>{filename(a.path)} {distinguishingDirectory(a.path,assets)}</button>)}{!assets.some(a=>a.refs.some(r=>r.path===references))&&<small>{t('没有引用方')}</small>}</div><h3>{t('引用的资产')}</h3><div className="reference-results">{assets.find(a=>a.path===references)?.refs.map((r,i)=><button key={i} disabled={!r.path||!hierarchy.byPath.has(r.path)} onClick={()=>{open(r.path);setReferences('');}}><Icon name="link"/>{r.field} → {r.path?filename(r.path):t('引用不存在')} {r.path&&distinguishingDirectory(r.path,assets)}</button>)}</div><div className="modal-actions"><button onClick={()=>setReferences('')}>{t('关闭')}</button></div></div></div>;
 const documentPanels=project&&<div className="document-panels" hidden={!meta.file}>{meta.tabs.map((tab:any)=><FieldCreation.Provider key={tab.path} value={project.inputLive?null:{types:newTypes,start:(type,done,referencePath,mount)=>setCreation({type,locked:true,mountSpace:mount?.space,mappingMount:type==='Mapping'?mount:undefined,directory:fieldDirectory(project,mount?.ownerPath||tab.path,type,referencePath),onCreated:done})}}>
  <DialogTargetProvider value={{workspace:project.workspaceRoot,system:tab.cameraSystem==='post'||tab.cameraSystem==='gameplay'?tab.cameraSystem:system,path:tab.path,trail:tab.trail,section:tab.section,pane:pane?.id}}>
   <AssetDocument fileTabs={meta.file===tab.path?fileTabs:null} cameraNav={tab.cameraSystem==='post'||tab.cameraSystem==='shared'&&postMode?null:cameraNav} hierarchy={hierarchy} wheelSettings={wheelSettings} tab={tab} navigation={meta} active={meta.file===tab.path} doc={session.docs.find((d:any)=>d.path===tab.path)} assets={assets} effectCatalog={project.effectCatalog} inputCatalog={project.inputCatalog} inputLive={project.inputLive} open={open} report={report} workspace={project.workspaceRoot} module={project.module||'camera'}/>
  </DialogTargetProvider>
 </FieldCreation.Provider>)}</div>;
 const documentMenus=<>
  {showIssues&&<div className="modal-overlay"><div className="modal diagnostics" role="dialog" aria-label={t('项目诊断')}><h2>{t('项目诊断')}</h2>{!issues.length&&<p>{t('校验通过，没有发现问题。')}</p>}{issues.map((i,n)=><button className={'problem '+i.severity} key={n} onClick={()=>{if(i.path){open(i.path);setShowIssues(false);}}}><div><b>{i.message}</b><small>{filename(i.path||'')} {i.field}</small></div></button>)}<div className="modal-actions"><button onClick={()=>setShowIssues(false)}>{t('关闭')}</button></div></div></div>}
  {tabMenu&&<div className="menu-dismiss" onPointerDown={()=>setTabMenu(null)}><div className="context-menu tab-menu" role="menu" style={{left:tabMenu.left,top:tabMenu.top}} onPointerDown={e=>e.stopPropagation()}>
   <button role="menuitem" onClick={()=>{setReferences(tabMenu.path);setTabMenu(null);}}>{t('\u67e5\u770b\u5f15\u7528')}</button>
   <button role="menuitem" onClick={()=>{send(api.reveal(tabMenu.path));setTabMenu(null);}}>{t('\u5728\u76ee\u5f55\u4e2d\u5b9a\u4f4d')}</button>
   <button role="menuitem" onClick={()=>{send(api.discard(tabMenu.path));setTabMenu(null);}}>{t('\u8fd8\u539f\u8349\u7a3f')}</button>
   <button role="menuitem" disabled={meta.tabs.some((tab:any)=>tab.path===tabMenu.path&&tab.pinned)} onClick={()=>{closeTab(tabMenu.path);setTabMenu(null);}}>{t('\u5173\u95ed\u6807\u7b7e')}</button>
  </div></div>}
 </>;
 if(debugRoot)return <>{chrome}<DebuggerWorkbench key={debugRoot} api={debuggerApi} settingsRequest={debuggerSettings} navigating={busy} onInitialized={pane?debuggerInitialized:undefined}/>{notice&&<div className="command-feedback" role="status">{notice.text}</div>}{errors}</>;
 if(!project||home)return <>{chrome}<main className="home-screen" inert={workspaceLoading} aria-hidden={workspaceLoading||undefined}>
  <HomeScreen recent={recent} disabled={disabled||workspaceLoading}
   onSplit={startSplit}
   onEnter={enterWorkbench}
   onSelect={root=>perform(()=>selectWorkspace(root))}/>
  {errors}
 </main>{workspaceLoading&&<WorkspaceLoading/>}</>;
 if(pane)return <>{chrome}{newDialog}<main className="document-workspace" aria-label={t('资产详情')}>{documentPanels}</main>
  {openingAsset&&<AssetPicker type="" choices={browseAssets} onClose={()=>setOpeningAsset(false)} onChoose={file=>{setOpeningAsset(false);open(file);}}/>}
  {notice&&<div className="command-feedback" role="status">{notice.text}</div>}{referenceDialog}{errors}
  {documentMenus}
 </>;
 return <>{chrome}{newDialog}<div className="app-shell asset-workbench" data-detail-fullscreen={detailFullscreen} inert={workspaceLoading} aria-hidden={workspaceLoading||undefined}>
  {notice&&<div className="command-feedback" role="status">{notice.text}</div>}
  <div className="asset-workbench-body" style={{gridTemplateColumns:`${clampSize('left',left)}px 5px minmax(0,1fr)`}}><div className="folder-host"><DirectoryTree key={navigationKey} directories={browseDirectories} roots={browseRoots} dir={dir} locate={locate} expanded={navigation?.expanded??[defaultDirectory]} onExpand={setExpanded} onSelect={setDir}/></div><div className="resize-handle vertical directory-resize" role="separator" aria-label={t('调整目录宽度')} aria-orientation="vertical" aria-valuenow={left} tabIndex={0} onKeyDown={e=>resizeKey(e,'left')} onPointerDown={e=>resize(e,'left')}/><main className="asset-workbench-main" aria-label={t(inputMode?'输入系统':postMode?'后处理系统':'玩法相机系统')} style={{gridTemplateRows:`minmax(200px,1fr) 5px ${clampSize('bottom',bottom)}px`}}>
   <section className="document-workspace" aria-label={t('资产详情')}>
    {documentPanels}
   </section>
   <div className="resize-handle horizontal browser-resize" role="separator" aria-label={t('调整内容浏览器高度')} aria-orientation="horizontal" aria-valuenow={bottom} tabIndex={0} onKeyDown={e=>resizeKey(e,'bottom')} onPointerDown={e=>resize(e,'bottom')}/><div className="browser-host"><ContentBrowser wheelSettings={wheelSettings} onCreate={setCreation} creationTypes={newTypes} project={{...project,assets}} navigationKey={navigationKey} directories={browseDirectories} browseAssets={browseAssets} dir={dir} onSelect={setDir} onOpen={open} locate={locate} docs={session.docs} scope={scope} onReferences={setReferences}/></div>
  </main></div>
  {documentMenus}
  {referenceDialog}{errors}
 </div>{workspaceLoading&&<WorkspaceLoading/>}</>;
}
