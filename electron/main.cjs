const {app,BrowserWindow,ipcMain,dialog,Menu,shell,nativeTheme}=require('electron');
const fs=require('node:fs/promises'),watch=require('node:fs').watch,path=require('node:path');
const {Project}=require('./project.cjs');
const {Documents}=require('./documents.cjs');
const {cameraScope,openTab,selectTab,removeTab,moveTabs}=require('./workbench.cjs');
const Font=require('./fonts.cjs');
const {wheelSetting}=require('./view-settings.cjs');
const {DebuggerSession}=require('./debugger/session.cjs');
const {discover:findDebuggerWorkspace}=require('./debugger/project.cjs');
const {productName}=require('../package.json');
app.setName(productName);
nativeTheme.themeSource='dark';
// Preserve settings, recovery copies across the rename.
app.setPath('userData',process.env.CAMERA_EDITOR_TEST_DATA||path.join(app.getPath('appData'),'CameraFrameworkEditor'));
let main,opening=Promise.resolve(),project,documents,timer,forceClose=false,refreshing;
let watchers=[];
let split,startingSplit=false;
function owner(meta){
 return meta?.pane?meta.store:{project,docs:documents};
}
function eachPane(current,fn){
 for(const pane of split?.panes.values()||[])if(pane.store.project===current)fn(pane);
}
function paneEvent(pane,type,payload){send(main,'pane-event',{pane:pane.pane,type,payload});}
function projectEvent(current,type,payload){
 if(current===project)broadcast(type,payload);
 eachPane(current,pane=>paneEvent(pane,type,payload));
}
function endSplit(){
 if(!split)return;
 for(const pane of split.panes.values()){
  pane.store.docs.preview?.release(pane.pane);
  if(pane.store.project!==project)pane.store.docs.preview?.pause();
 }
 for(const watcher of split.watchers)watcher.close();
 clearTimeout(split.timer);
 split=null;
}
let menuItems=[],menuView=[],assetWorkbenchOpen=false;
const roleKeys={quit:'Ctrl+Q',cut:'Ctrl+X',copy:'Ctrl+C',paste:'Ctrl+V',selectAll:'Ctrl+A',togglefullscreen:'F11',toggleDevTools:'Ctrl+Shift+I'};
function describeMenu(items,prefix=''){
 return items.map((item,index)=>{
  const id=prefix+index;
  return {id,label:item.label,type:item.type,checked:item.checked,enabled:item.enabled,role:item.role,command:item.command,
   shortcut:item.accelerator?.replace('CmdOrCtrl','Ctrl')||roleKeys[item.role],
   children:item.submenu&&describeMenu(item.submenu,id+'.')};
 });
}
let workspaceLoading=false;
const windows=new Map();
let language='zh',rebuildMenu=()=>{};
const themes={
  graphite:{zh:'默认石墨',en:'Graphite (default)',title:'#20252a',canvas:'#242628'},
  atlas:{zh:'航测蓝图',en:'Survey Blueprint',title:'#0c2136',canvas:'#132840'},
  glaze:{zh:'青瓷朱印',en:'Celadon Seal',title:'#21433d',canvas:'#e7efeb'},
  amber:{zh:'琥珀暗房',en:'Amber Darkroom',title:'#211a23',canvas:'#251e28'}
};
let currentTheme='graphite';
const knownTheme=id=>typeof id==='string'&&Object.hasOwn(themes,id);
const titleOverlay=()=>({color:themes[currentTheme].title,symbolColor:'#e4e7ea',height:30});
let fontSettings=Font.defaults(),fontInstalled=[],preferencesQueue=Promise.resolve();
const ui=(zh,en)=>language==='en'?en:zh;
const runtimeRoot=path.join(app.isPackaged?process.resourcesPath:path.join(__dirname,'..'),'runtime');
const runtime=()=>path.join(runtimeRoot,'lua54.exe');
const debuggerSession=new DebuggerSession(runtime(),path.join(app.getPath('userData'),'debugger.json'),
  (name,payload)=>send(main,'debugger-'+name,payload));
const settingsPath=()=>path.join(app.getPath('userData'),'settings.json');
async function settings(){try{return JSON.parse(await fs.readFile(settingsPath(),'utf8'));}catch{return {recent:[]};}}
async function writeSettings(value){await fs.mkdir(app.getPath('userData'),{recursive:true});await fs.writeFile(settingsPath(),JSON.stringify(value,null,2));}
function preferences(patch,recent){
 const job=preferencesQueue.catch(()=>{}).then(async()=>{
  const s=await settings();
  if(recent)s.recent=[recent.root,...(s.recent||[]).filter(p=>p!==recent.root&&p!==recent.legacy)].slice(0,8);
  if(patch.layout)s.layout={...s.layout,...patch.layout};
  if(patch.theme!==undefined){
    if(!knownTheme(patch.theme))throw Error('未知主题');
    s.theme=patch.theme;
  }
  if(patch.language==='zh'||patch.language==='en')s.language=patch.language;
  if(patch.fonts)s.fonts=Font.patchFonts(fontSettings,patch.fonts,fontInstalled);
  if(patch.wheelSetting){
   const {key,value,legacyKeys}=wheelSetting(patch.wheelSetting);
   s.wheelSettings={...s.wheelSettings};
   for(const old of legacyKeys)delete s.wheelSettings[old];
   if(value===null)delete s.wheelSettings[key];
   else s.wheelSettings={...s.wheelSettings,[key]:value};
  }
  await writeSettings(s);
  if(patch.theme&&currentTheme!==patch.theme){
    currentTheme=patch.theme;
    nativeTheme.themeSource=currentTheme==='glaze'?'light':'dark';
    for(const {win} of windows.values())if(!win.isDestroyed()){
      win.setTitleBarOverlay(titleOverlay());
      win.setBackgroundColor(themes[currentTheme].canvas);
    }
    rebuildMenu();broadcast('theme',currentTheme);
  }
  if(patch.wheelSetting)broadcast('wheel-settings',s.wheelSettings);
  if(patch.fonts){fontSettings=s.fonts;rebuildMenu();broadcast('fonts',fontSettings);}
  if(s.language&&s.language!==language){language=s.language;rebuildMenu();broadcast('language',language);if(documents)publish(documents.state());}
  return s;
 });preferencesQueue=job;return job;
}
function send(win,type,payload){if(win&&!win.isDestroyed())win.webContents.send('editor:event',{type,payload});}
function broadcast(type,payload){for(const {win}of windows.values())send(win,type,payload);}
let flushSequence=0;
async function flushEditors(except){
  await Promise.all([...windows.values()].filter(meta=>meta!==except&&meta.ready).map(meta=>new Promise((resolve,reject)=>{
    const id=++flushSequence;
    meta.flushRequests??=new Map();
    const finish=error=>{
      clearTimeout(timer);
      meta.flushRequests.delete(id);
      meta.win.removeListener('closed',closed);
      if(error)reject(Error(error));else resolve();
    };
    const closed=()=>finish();
    const timer=setTimeout(()=>finish('编辑窗口尚未提交字段，请重试'),10000);
    meta.flushRequests.set(id,finish);meta.win.once('closed',closed);
    send(meta.win,'flush-fields',id);
  })));
}
function windowMeta(meta){return {kind:meta.kind,file:meta.file||'',rig:meta.rig||'',processor:meta.processor||'',tabs:meta.tabs||[],cameraSystem:meta.cameraSystem||'gameplay'};}
function emitTabs(meta){if(meta.pane){paneEvent(meta,'window-meta',windowMeta(meta));return;}send(meta.win,'window-meta',windowMeta(meta));publish(documents.state());}
function publish(state){
 const dirty=state.docs.some(doc=>doc.dirty);
 if(main&&!main.isDestroyed()){
  main.setDocumentEdited(dirty);
  main.setTitle((dirty?'● ':'')+productName);
 }
 broadcast('session',state);
}
function publishPatch(snapshot,paths,current=project){const selected=new Set(paths);projectEvent(current,'project-patch',{assets:snapshot.assets.filter(a=>selected.has(a.path)),issues:snapshot.issues,snapshotRevision:snapshot.snapshotRevision});}
function requestRefresh(){clearTimeout(timer);timer=setTimeout(()=>refresh().catch(e=>broadcast('error',e.message)),180);}
async function refresh(force=false){
  if(!project)return;if(documents.busy){requestRefresh();return;}
  if(refreshing){await refreshing;if(force)return refresh(true);return;}
  const current=project;
  refreshing=current.serial(async()=>{if(force)current.fullRefresh=true;const result=await current.flushChanges();if(current!==project)return;
    result.full||=current.externalFull;result.changed=[...new Set([...result.changed,...current.externalChanges||[]])];current.externalFull=false;current.externalChanges?.clear();
    if(result.full){await documents.refresh();projectEvent(current,'project',result.snapshot);}
    else if(result.changed.length){await documents.refresh(result.changed);publishPatch(result.snapshot,result.changed);}
    return result.snapshot;
  }).finally(()=>refreshing=null);return refreshing;
}
function stopWatching(){clearTimeout(timer);for(const watcher of watchers)watcher.close();watchers=[];}
function startWatching(current,changed=()=>{if(current===project)requestRefresh();}){
  let covered=true;const created=[];
  const domains=['InputSystem','Foundation','DatabaseSystem'];
  if(moduleOf(current)==='camera')domains.push('CameraFramework');
  if(current.effectCatalogProvider?.bundle?.modules['CameraFramework.Shared.AssetEvents'])domains.push('EventBus');
  for(const domain of domains)try{
    const watcher=watch(path.join(current.workspaceRoot,domain),{recursive:true},(_event,file)=>{current.noteChange(file,domain);changed();});
    watcher.on('error',e=>{current.watchCoverage=false;current.fullRefresh=true;broadcast('error',e.message);});created.push(watcher);
  }catch(e){covered=false;broadcast('error',e.message);}
  current.watchCoverage=covered;return created;
}
function dirty(){return documents?.state().docs.some(d=>d.dirty);}
const parked = new Map();
function moduleOf(p){return p?.module || 'camera';}
function pinInputRoot(meta,file){
  meta.tabs=[{path:file,pinned:true},...meta.tabs.filter(tab=>tab.path!==file&&!tab.pinned)];
  selectTab(meta,file);
}
function hasDrafts(docs){return docs?.state().docs.some(doc=>doc.dirty);}
async function findRecentWorkspace(root,module){
  if(typeof root!=='string'||!root)return null;
  try{
    const selected=await fs.realpath(root);
    const base=['cameraframework','inputsystem'].includes(path.basename(selected).toLowerCase())?path.dirname(selected):selected;
    const marker=module==='input'?'InputSystem/Assets/Documents.index.json':'CameraFramework/Editor/Workspace.lua';
    return (await fs.stat(path.join(base,marker))).isFile()?base:null;
  }catch(error){
    if(['ENOENT','ENOTDIR','EACCES','EPERM'].includes(error.code))return null;
    throw error;
  }
}
async function openProject(root, module='camera', cameraSystem){
  if(!['input','camera'].includes(module))throw Error('未知编辑模块');
  if(cameraSystem!==undefined&&(module!=='camera'||!['gameplay','post'].includes(cameraSystem)))throw Error('未知相机子系统');
  if(workspaceLoading)throw Error('正在加载工作区，请稍后再试');
  await flushEditors();
  if(workspaceLoading)throw Error('正在加载工作区，请稍后再试');
  if(documents?.busy)throw Error('请等待保存完成');
  workspaceLoading=true;broadcast('workspace-loading',true);
  let next,nextWatchers=[],adopted=false;
  try{
    await opening;
    if(refreshing)await refreshing;
    const selected=await fs.realpath(root);
    const sameWorkspace=project && [project.workspaceRoot,project.root,path.join(project.workspaceRoot,'CameraFramework'),path.join(project.workspaceRoot,'InputSystem')].some(p=>p.toLowerCase()===selected.toLowerCase());
    if(!sameWorkspace && (dirty()||[...parked.values()].some(s=>hasDrafts(s.docs))))throw Error('请先保存当前工作区各模块的草稿');
    if(sameWorkspace && moduleOf(project)===module){
      const meta=windows.get(main.webContents.id);
      if(module==='input'){
        const file=project.current.assets.find(asset=>asset.documentId==='System.Input')?.path;
        if(!file)throw Error('缺少 System.Input');
        await documents.ensure(file);pinInputRoot(meta,file);emitTabs(meta);
      }else await selectCameraSystem(meta,cameraSystem||meta.cameraSystem||'gameplay');
      return project.getSnapshot();
    }
    const saved=sameWorkspace && parked.get(module);
    const ProjectClass=module==='input'?require('./input-project.cjs').InputProject:Project;
    next=saved?saved.project:await ProjectClass.open(sameWorkspace?project.workspaceRoot:path.basename(selected)==='InputSystem'?path.dirname(selected):selected,app.getPath('userData'),runtime());
    nextWatchers=startWatching(next);
    await next.warmup();const snapshot=await next.getSnapshot();
    const nextDocs=saved?saved.docs:new Documents(next,state=>{if(project===next)publish(state);eachPane(next,pane=>paneEvent(pane,'session',state));});
    const nextMeta={kind:'main',tabs:[],file:'',rig:'',processor:'',processors:{},cameraSystem:'gameplay',...structuredClone(saved?.meta||{})};
    if(module==='input'){
      const rootFile=snapshot.assets.find(asset=>asset.documentId==='System.Input')?.path;
      if(!rootFile)throw Error('缺少 System.Input');
      await nextDocs.ensure(rootFile);
      pinInputRoot(nextMeta,rootFile);
    }else{
      await prepareCameraSystem(next,nextDocs,nextMeta,cameraSystem||nextMeta.cameraSystem);
    }
    await preferences({},{root:next.workspaceRoot,legacy:next.root});
    const mainMeta=windows.get(main.webContents.id);
    stopWatching();
    if(sameWorkspace){
      documents.preview?.pause();
      parked.delete(module);
      parked.set(moduleOf(project),{project,docs:documents,meta:{...windowMeta(mainMeta),processors:mainMeta.processors}});
    }else{
      documents?.close();project?.close();
      for(const session of parked.values()){session.docs.close();session.project.close();}
      parked.clear();
    }
    project=next;watchers=nextWatchers;documents=nextDocs;
    Object.assign(mainMeta,nextMeta);
    adopted=true;
    if(saved){documents.preview?.resume();await documents.refresh();}
    send(main,'window-meta',windowMeta(mainMeta));
    publish(documents.state());broadcast('project',snapshot);return snapshot;
  }finally{
    if(!adopted){for(const watcher of nextWatchers)watcher.close();if(![...parked.values()].some(s=>s.project===next))next?.close();}
    workspaceLoading=false;broadcast('workspace-loading',false);
  }
}
function createWindow(){
  const win=new BrowserWindow({width:1540,height:980,minWidth:900,minHeight:680,titleBarStyle:'hidden',titleBarOverlay:titleOverlay(),backgroundColor:themes[currentTheme].canvas,show:false,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
  win.setMenu(null);
  const entry={win,kind:'main',tabs:[],file:''};windows.set(win.webContents.id,entry);
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());win.webContents.session.setPermissionRequestHandler((_contents,_permission,allow)=>allow(false));
  win.once('ready-to-show',()=>win.show());
  let confirming=false;
  entry.finishClose=async(hasShelfDrafts=false)=>{
    if(confirming)return;if(documents?.busy||split?.saving||[...parked.values()].some(s=>s.docs.busy))throw Error('正在保存，请稍后关闭窗口');
    confirming=true;try{
      await flushEditors();
      if(hasShelfDrafts||dirty()||[...parked.values()].some(s=>hasDrafts(s.docs))){const r=await dialog.showMessageBox(win,{type:'question',title:ui('还有未保存的修改','Unsaved changes'),message:hasShelfDrafts?ui('退出将丢弃晾衣区和资产中的未保存草稿。','Quitting will discard unsaved drafts on the dialog shelf and in assets.'):ui('退出将丢弃尚未保存的草稿。','Quitting will discard unsaved drafts.'),buttons:[ui('返回编辑','Return to editor'),ui('退出并丢弃草稿','Quit and discard drafts')],defaultId:0,cancelId:0});if(!r.response)return;}
      const cleanupError=await debuggerSession.close();
      if(cleanupError)console.warn(cleanupError);
      forceClose=true;win.destroy();app.quit();
    }finally{confirming=false;}
  };
  win.on('close',event=>{if(forceClose)return;event.preventDefault();send(win,'command','quit');});
  win.on('closed',()=>{for(const [id,m]of windows)if(m.win===win){documents?.preview?.release(id);windows.delete(id);}});
  win.loadFile(path.join(__dirname,'..','dist','index.html'));return win;
}
function queueOpen(run){
 const task=opening.then(run);
 opening=task.catch(()=>{});
 return task;
}
async function prepareCameraSystem(workspace,docs,meta,system){
 const id=system==='post'?'PostProcessingSystem/Framework.postProcessing':'Camera/Framework.camera';
 const entry=workspace.current.assets.find(asset=>asset.documentId===id);
 if(!entry)throw Error(system==='post'?'缺少后处理系统入口':'缺少玩法相机系统入口');
 await docs.ensure(entry.path);
 openTab(meta,{path:entry.path,pinned:true,cameraSystem:system,section:''});
}
async function selectCameraSystem(meta,system){
 if(meta.kind!=='main'||!project||moduleOf(project)!=='camera'||!['gameplay','post'].includes(system))throw Error('无法切换相机子系统');
 if(documents.busy)throw Error('请等待保存完成');
 await prepareCameraSystem(project,documents,meta,system);
 emitTabs(meta);
}
function openFile(request,pane){
 return queueOpen(async()=>{
  const {project,docs:documents}=owner(pane);
  if(!project)throw Error('请先打开框架');
  const relative=request.path;if(!(project.module==='input'?project.current.assets.some(a=>a.path===relative):require('./asset-protocol.cjs').typeOf(relative)))throw Error('\u4ec5\u652f\u6301\u6253\u5f00\u8d44\u4ea7\u6587\u4ef6');await project.resolve(relative);await documents.ensure(relative);
  const trail=Array.isArray(request.trail)&&request.trail.every(id=>typeof id==='string')?request.trail:undefined;
  const target={path:relative,...(trail?{trail}:{})};
  let mainMeta=pane||windows.get(main.webContents.id);
  if(moduleOf(project)==='camera'){
    const system=cameraScope(relative);
    if(system!=='shared'&&system!==mainMeta.cameraSystem){
      if(pane){
        mainMeta=split?.panes.get(system);
        if(!mainMeta)throw Error(ui('该资产所属模块未参与本次协作','This asset belongs to a module outside this split workspace'));
        send(main,'split-focus',system);
      }else await prepareCameraSystem(project,documents,mainMeta,system);
    }
    target.cameraSystem=system;
    if(typeof request.section==='string'){
      if(relative.endsWith('.rig'))target.processor=request.section;
      else if(system==='gameplay'||system==='post')target.section=request.section;
    }
  }
  if(project.module==='input'&&relative===mainMeta.tabs.find(tab=>tab.pinned)?.path){
    target.section=request.section==='Contexts'?'Contexts':'';
  }
  openTab(mainMeta,{...target,rig:relative.endsWith('.rig')});
  mainMeta.opened?.add(relative);
  emitTabs(mainMeta);if(main.isMinimized())main.restore();main.show();main.focus();
 });
}
async function closeTab(meta,relative){
  const {docs:documents}=owner(meta);
  if(documents.busy)return;const index=meta.tabs.findIndex(t=>t.path===relative);if(index<0||meta.tabs[index].pinned)return;
  const sharedTab=meta.pane&&[...split.panes.values()].some(p=>p!==meta&&p.store.docs===documents&&p.tabs.some(tab=>tab.path===relative));
  if(!sharedTab&&documents.state().docs.some(d=>d.path===relative&&d.dirty)){
    const result=await dialog.showMessageBox(meta.win,{type:'question',title:ui('未保存的资产','Unsaved asset'),message:ui('当前资产有未保存的修改。','This asset has unsaved changes.'),buttons:[ui('返回编辑','Return to editor'),ui('保留草稿并关闭','Keep draft and close'),ui('丢弃草稿并关闭','Discard draft and close')],defaultId:0,cancelId:0});
    if(!result.response||documents.busy)return;if(result.response===2)documents.discard(relative);
  }
  removeTab(meta,relative);
  emitTabs(meta);
}
const handlers=new Map();
const paneMethods=new Set(['bootstrap','session-state','snapshot','ensure','open-file','select-tab','close-tab','preview-number','edit-text','edit-field','history','reload','discard','save-session','duplicate-mapping','asset-directory','choose-mpc','mutate','validate','reveal','set-input-live']);
function handle(name,fn){handlers.set(name,fn);ipcMain.handle('editor:'+name,(event,...args)=>{const meta=windows.get(event.sender.id);if(!meta||event.senderFrame!==event.sender.mainFrame)throw Error('非法 IPC 来源');if(workspaceLoading&&!['bootstrap','session-state','settings','finish-close','external','flushed'].includes(name))throw Error('正在加载工作区，请稍后再试');return fn(meta,...args);});}
app.whenReady().then(async()=>{
  const [prefs,installed]=await Promise.all([settings(),Font.installedFonts()]);
  currentTheme=knownTheme(prefs.theme)?prefs.theme:'graphite';
  nativeTheme.themeSource=currentTheme==='glaze'?'light':'dark';
  fontInstalled=installed;fontSettings=Font.normalizeFonts(prefs.fonts,installed);language=prefs.language==='en'?'en':'zh';
  Menu.setApplicationMenu(null);
  main=createWindow();
  handle('bootstrap',async meta=>{const {project,docs}=owner(meta);meta.ready=true;return ({project:project?await project.getSnapshot():null,workspaceLoading,session:docs?.state()||{docs:[],busy:false},meta:windowMeta(meta),menu:meta.kind==='main'?menuView:[],settings:{...await settings(),theme:currentTheme,fonts:fontSettings,fontFamilies:Font.families,fontInstalled}});});
  handle('session-state',meta=>owner(meta).docs?.state()||{docs:[],busy:false});
  handle('pane-call',(_meta,id,name,...args)=>{
    const pane=split?.panes.get(id);
    if(!pane||!paneMethods.has(name))throw Error('协作面板不可用');
    return handlers.get(name)(pane,...args);
  });
  handle('start-split',async(meta,modules,root)=>{
    if(startingSplit||split||!Array.isArray(modules)||modules.length<2||modules.length>4||new Set(modules).size!==modules.length||
      modules.some(id=>!['input','gameplay','post','debugger'].includes(id)))throw Error('请选择 2 至 4 个不同模块');
    startingSplit=true;
    const moduleNames={input:ui('输入系统','Input system'),gameplay:ui('玩法相机系统','Gameplay camera'),post:ui('后处理系统','Post-processing'),debugger:ui('通用调试器','Debugger')};
    const assetKind=id=>id==='input'?'input':'camera';
    let preparing=[],openedDebugger=false;
    try{
      if(!root){const picked=await pickWorkspace(meta);if(picked.canceled)return null;root=picked.filePaths[0];}
      const assetModules=modules.filter(id=>id!=='debugger');
      const kinds=[...new Set(assetModules.map(assetKind))];
      for(const kind of kinds){
        preparing=assetModules.filter(id=>assetKind(id)===kind);
        const resolved=await findRecentWorkspace(root,kind);
        if(!resolved)throw Error('工作区缺少模块：'+kind);
        root=resolved;
      }
      preparing=['debugger'];
      const debugRoot=modules.includes('debugger')?await findDebuggerWorkspace(root):null;
      for(const kind of kinds){
        preparing=assetModules.filter(id=>assetKind(id)===kind);
        await openProject(root,kind,kind==='camera'?preparing[0]:undefined);
      }
      const panes=new Map(),currentStore=owner();
      for(const id of modules){
        preparing=[id];
        const kind=id==='input'?'input':'camera';
        const store=id==='debugger'||kind===moduleOf(project)?currentStore:parked.get(kind);
        const pane={kind:'main',pane:id,win:main,store,opened:new Set(),tabs:[],file:'',rig:'',processor:'',processors:{},cameraSystem:id==='post'?'post':'gameplay'};
        if(id==='input'){const file=store.project.current.assets.find(a=>a.documentId==='System.Input').path;await store.docs.ensure(file);pinInputRoot(pane,file);}
        else if(id!=='debugger')await prepareCameraSystem(store.project,store.docs,pane,id);
        if(pane.file)pane.opened.add(pane.file);
        panes.set(id,pane);
      }
      if(debugRoot){preparing=['debugger'];await debuggerSession.open(debugRoot);openedDebugger=true;}
      const mode={panes,watchers:[]};split=mode;
      for(const store of new Set([...panes.values()].map(p=>p.store))){
        if(store.project===project)continue;
        preparing=assetModules.filter(id=>panes.get(id).store===store);
        const refreshParked=()=>{
          clearTimeout(mode.timer);
          mode.timer=setTimeout(async()=>{
            if(split!==mode)return;
            if(store.docs.busy){refreshParked();return;}
            try{await store.project.serial(async()=>{
              const result=await store.project.flushChanges();
              if(split!==mode)return;
              if(result.full||result.changed.length){await store.docs.refresh(result.full?undefined:result.changed);projectEvent(store.project,'project',result.snapshot);}
            });}catch(e){broadcast('error',e.message);}
          },180);
        };
        mode.watchers.push(...startWatching(store.project,refreshParked));
        store.docs.preview?.resume();
      }
      assetWorkbenchOpen=true;rebuildMenu();return {modules,root:project.workspaceRoot};
    }catch(error){
      endSplit();
      const cleanup=openedDebugger?await debuggerSession.close():'';
      assetWorkbenchOpen=false;rebuildMenu();
      const context=preparing.map(id=>moduleNames[id]).join(' / ');
      throw Error([context,error.message,cleanup].filter(Boolean).join(' · '));
    }finally{startingSplit=false;}
  });
  handle('split-save-all',async()=>{
    if(!split||split.saving)throw Error('协作面板不可用或正在保存');
    const mode=split;mode.saving=true;
    try{
      const saved=[];
      for(const store of new Set([...mode.panes.values()].filter(p=>p.pane!=='debugger').map(p=>p.store))){
        const paths=new Set();
        eachPane(store.project,p=>{for(const file of p.opened)paths.add(file);});
        const changes=store.docs.state().docs.filter(d=>(d.dirty||d.sync?.canRetry)&&(paths.has(d.path)||d.editOrigins?.some(origin=>paths.has(origin))));
        if(!changes.length)continue;
        const result=await store.docs.save({paths:changes.map(d=>d.path),versions:Object.fromEntries(changes.map(d=>[d.path,d.version]))});
        if(result.saved)publishPatch(await store.project.getSnapshot(),changes.map(d=>d.path),store.project);
        saved.push({saved:result.saved,viewStatus:result.viewStatus,viewError:result.viewError});
      }
      return saved;
    }finally{mode.saving=false;}
  });
  handle('external',(_m,href)=>{const url=new URL(href);if(!['https:','http:'].includes(url.protocol))throw Error('不支持的链接');return shell.openExternal(url.href);});
  handle('finish-close',(meta,hasShelfDrafts)=>meta.finishClose(hasShelfDrafts===true));
  async function enterAssetWorkbench(root,module,system){
    const snapshot=await openProject(root,module,system);
    assetWorkbenchOpen=true;
    rebuildMenu();
    return snapshot;
  }
  handle('settings',()=>settings());handle('open-project',(_m,root,module,system)=>enterAssetWorkbench(root,module,system));
  handle('home',async meta=>{
    if(meta.kind!=='main')return;
    await flushEditors();
    if(split&&(split.saving||[...split.panes.values()].some(p=>p.store.docs.busy)))throw Error('请等待保存完成');
    endSplit();
    const debuggerError=await debuggerSession.close();
    assetWorkbenchOpen=false;rebuildMenu();
    return {...await settings(),debuggerError};
  });
  function pickWorkspace(meta){
    return dialog.showOpenDialog(meta.win,{title:ui('选择 Lua 工作区目录','Choose Lua workspace folder'),properties:['openDirectory']});
  }
  handle('select-workspace',async (meta,root)=>{
    if(meta.kind!=='main')throw Error('请在主窗口选择工作区');
    if(!root){
      const result=await pickWorkspace(meta);
      if(result.canceled)return null;
      root=result.filePaths[0];
    }
    const selected=await findRecentWorkspace(root,'camera')||await findRecentWorkspace(root,'input')||await findDebuggerWorkspace(root).catch(()=>null);
    if(!selected)throw Error(ui('目录中找不到相机、输入或调试工作区','No camera, input, or debugger workspace found in this folder'));
    const prefs=await preferences({},{root:selected,legacy:root});
    return prefs.recent;
  });
  handle('choose-project',async (meta,module='camera',recentRoot,cameraSystem)=>{
    const available=await findRecentWorkspace(recentRoot,module);
    if(available)return enterAssetWorkbench(available,module,cameraSystem);
    const result=await pickWorkspace(meta);
    return result.canceled?null:enterAssetWorkbench(result.filePaths[0],module,cameraSystem);
  });
  function debuggerOnly(name,fn){
    handle('debugger-'+name,(meta,...args)=>{
      if(meta.kind!=='main'||!debuggerSession.root)throw Error(ui('请先打开调试工作区','Open a debugger workspace first'));
      return fn(...args);
    });
  }
  handle('debugger-open',async (meta,root,choose=false)=>{
    if(meta.kind!=='main')throw Error(ui('请在主窗口选择工作区','Choose a workspace in the main window'));
    let selected=!choose&&root&&await findDebuggerWorkspace(root).catch(()=>null);
    if(!selected){
      const result=await pickWorkspace(meta);
      if(result.canceled)return null;
      root=result.filePaths[0];
      selected=await findDebuggerWorkspace(root);
    }
    const state=await debuggerSession.open(selected);
    assetWorkbenchOpen=false;
    await preferences({},{root:selected,legacy:root});
    rebuildMenu();
    return state;
  });
  debuggerOnly('init',()=>debuggerSession.snapshot());
  debuggerOnly('enter',identity=>debuggerSession.change(identity,true));
  debuggerOnly('edit',payload=>debuggerSession.change(payload));
  debuggerOnly('port',port=>debuggerSession.setPort(port));
  debuggerOnly('clear-cache',()=>debuggerSession.clearCache());
  handle('snapshot',async meta=>{
    const store=owner(meta);
    if(store.project===project)return refresh(true);
    const snapshot=await store.project.serial(()=>store.project.snapshot());
    await store.docs.refresh();projectEvent(store.project,'project',snapshot);return snapshot;
  });handle('read',(_m,relative)=>project.read(relative));
  handle('ensure',async(meta,relative)=>{const {docs}=owner(meta);await docs.ensure(relative);return docs.state();});handle('open-file',(meta,request)=>openFile(request,meta.pane?meta:undefined));
  handle('flush-editors',meta=>flushEditors(meta));
  handle('flushed',(meta,id,error)=>{const ack=meta.flushRequests?.get(id);if(ack)ack(error);});
  handle('select-tab',(meta,p)=>{selectTab(meta,p,'');emitTabs(meta);});handle('close-tab',(meta,p)=>closeTab(meta,p));
  handle('camera-system',(meta,system)=>queueOpen(()=>selectCameraSystem(meta,system)));
  handle('preview-number',(meta,r)=>{const {docs}=owner(meta);if(!docs.busy)docs.preview?.local(meta.pane||meta.win.webContents.id,r);});
  handle('edit-text',(m,r)=>owner(m).docs.editText(r));handle('edit-field',(m,r)=>owner(m).docs.editField(r));handle('history',(m,p,redo)=>owner(m).docs.history(p,redo));handle('reload',(m,p)=>owner(m).docs.reload(p));handle('discard',(m,p)=>owner(m).docs.discard(p));
  handle('save-session',async(m,r)=>{const store=owner(m);const result=await store.docs.save(r);if(result.saved)publishPatch(await store.project.getSnapshot(),r.paths,store.project);if(store.project===project)requestRefresh();return result;});
  handle('duplicate-mapping',async(_m,{path,name,sourcePath})=>{
    const {project,docs:documents}=owner(_m);
    if(moduleOf(project)!=='input')throw Error('请选择 IMC 中已挂载的映射。');
    const current=project,docs=documents;
    docs.guard();
    const contextDoc=docs.docs.get(path),source=docs.docs.get(sourcePath);
    if(!contextDoc)throw Error('文档未打开');
    const baseText=contextDoc.text;
    docs.busy=true;docs.emit();
    let result;
    try{
      result=await current.duplicateMapping({owner:contextDoc,name,sourcePath,source});
      projectEvent(current,'project',await current.getSnapshot());
    }finally{docs.busy=false;docs.emit();}
    docs.editText({path,text:result.text,baseText});
    return {path:result.path,name:result.name};
  });
  handle('set-input-live',async(_m,enabled)=>{
    const {project,docs:documents}=owner(_m);
    if(moduleOf(project)!=='input'||typeof enabled!=='boolean')throw Error('无法切换输入保存模式');
    const current=project,docs=documents;
    docs.guard();
    if(hasDrafts(docs))throw Error('请先保存或丢弃草稿，再切换输入保存模式。');
    docs.busy=true;docs.emit();
    let snapshot;
    try{snapshot=await current.serial(()=>current.setLive(enabled));}
    finally{docs.busy=false;docs.emit();}
    await docs.refresh();
    rebuildMenu();projectEvent(current,'project',snapshot);
    return snapshot;
  });
  handle('choose-mpc',async(meta,current)=>{
    const {project}=owner(meta);
    const selected=await require('./mpc-picker.cjs').chooseMpc(dialog,meta.win,project.workspaceRoot,current);
    if(owner(meta).project!==project)throw Error('工作区已切换，请重新选择。');
    return selected;
  });
  handle('asset-directory',async(meta,current)=>{
    const result=await dialog.showOpenDialog(meta.win,{title:'选择资产保存目录',defaultPath:current||owner(meta).project.workspaceRoot,properties:['openDirectory']});
    return result.canceled?null:result.filePaths[0];
  });
  handle('mutate',async(_m,request)=>{
    const {project,docs:documents}=owner(_m);
    if(_m.pane&&!['create-asset','import-mapping'].includes(request.kind))throw Error('协作面板只支持新建资产和挂载映射');
    if(request.kind==='import-mapping'){
      const imc=project.current.assets.find(a=>a.path===request.mappingMount?.ownerPath&&a.type==='IMC');
      if(moduleOf(project)!=='input'||project.liveSession||!imc)throw Error('请选择离线输入上下文。');
      const defaultPath=path.join(project.root,require('./input-paths.mjs').imcMappingDirectory(imc.path));
      const picked=await dialog.showOpenDialog(_m.win,{title:'挂载未登记的映射文件',defaultPath,properties:['openFile'],filters:[{name:'Mapping',extensions:['mapping']}]});
      if(picked.canceled)return {path:null};
      if(owner(_m).project!==project)throw Error('工作区已切换，请重新选择。');
      const selected=await fs.realpath(picked.filePaths[0]);
      request={...request,path:path.relative(project.root,selected).split(path.sep).join('/'),snapshotRevision:project.current.snapshotRevision};
    }
    if(documents.busy||(hasDrafts(documents)&&!['copy','create-curve','create-directory','create-asset','import-mapping'].includes(request.kind)))throw Error('请先保存或丢弃全部草稿，再移动或删除资产');
    await project.snapshot();
    documents.guard();
    documents.busy=true;documents.emit();let result;
    try {
      const ownerDoc=request.mappingMount&&documents.docs.get(request.mappingMount.ownerPath);
      result=await project.mutate(request,ownerDoc);
      if(['move','delete'].includes(request.kind)) {
        const moves=result.moves||{[request.sourcePath]:result.path||null};
        for(const p of Object.keys(moves))documents.docs.delete(p);
        const meta=windows.get(main.webContents.id),previousSystem=meta.cameraSystem;
        moveTabs(meta,moves);
        if(moduleOf(project)==='camera'&&meta.file&&meta.cameraSystem!==previousSystem){
          const file=meta.file;
          await prepareCameraSystem(project,documents,meta,meta.cameraSystem);
          selectTab(meta,file);
        }
        for(const tab of meta.tabs)await documents.ensure(tab.path);
        emitTabs(meta);

      }
    }finally{documents.busy=false;documents.emit();}
    if(result.mountEdit){
      const {path,saved,revision,text}=result.mountEdit;
      const doc=documents.docs.get(path);
      if(doc){
        Object.assign(doc,{saved,revision,conflict:false});
        documents.editText({path,text,baseText:doc.text});
      }
    }
    if(_m.pane){await documents.refresh();projectEvent(project,'project',await project.getSnapshot());}
    else await refresh(true);return result;
  });
  handle('validate',async m=>{const {project,docs:documents}=owner(m);const drafts=Object.fromEntries(documents.state().docs.filter(d=>d.text!==d.saved).map(d=>[d.path,d.text]));return project.serial(async()=>{const result=await project.validate(drafts);projectEvent(project,'project',await project.getSnapshot());documents.scheduleValidation();return result;});});
  handle('reveal',(_m,relative)=>queueOpen(async()=>{
    if(_m.pane){const file=await _m.store.project.resolve(relative);shell.showItemInFolder(file);return;}
    if(!project)throw Error('请先打开框架');
    const full=await project.resolve(relative);
    if(!(await fs.stat(full)).isFile())throw Error('请选择文件');
    const file=project.current.assets.find(asset=>asset.path.toLowerCase()===relative.toLowerCase())?.path||relative;
    const meta=windows.get(main.webContents.id);
    let system='input';
    if(moduleOf(project)==='camera'){
      const target=cameraScope(file);
      if(target!=='shared'&&target!==meta.cameraSystem){await flushEditors();await selectCameraSystem(meta,target);}
      system=meta.cameraSystem||'gameplay';
    }
    if(main.isMinimized())main.restore();
    main.show();send(main,'locate',{path:file,workspaceRoot:project.workspaceRoot,system});main.focus();
  }));
  handle('recovery',()=>shell.openPath(path.join(app.getPath('userData'),'recovery')));handle('preferences',(_m,patch)=>preferences(patch));
  const command=cmd=>()=>{const win=BrowserWindow.getFocusedWindow()||main;if(['open','validate','reset-layout'].includes(cmd)){main.focus();send(main,'command',cmd);}else send(win,'command',cmd);};
  handle('menu-action',(meta,id)=>{
    if(meta.kind!=='main'||typeof id!=='string'||!/^\d+(?:\.\d+){1,2}$/.test(id))return;
    let items=menuItems,item;
    for(const index of id.split('.')){item=items?.[Number(index)];items=item?.submenu;}
    if(!item||item.enabled===false||item.submenu)return;
    if(item.click)return item.click({checked:!item.checked});
    const {win}=meta;
    if(['cut','copy','paste','selectAll'].includes(item.role))win.webContents[item.role]();
    if(item.role==='quit')win.close();
    if(item.role==='togglefullscreen')win.setFullScreen(!win.isFullScreen());
    if(item.role==='toggleDevTools')win.webContents.toggleDevTools();
  });
  rebuildMenu=()=>{
    const themeMenu={label:ui('主题','Theme'),submenu:Object.entries(themes).map(([id,theme])=>({
      label:ui(theme.zh,theme.en),type:'radio',checked:id===currentTheme,click:()=>preferences({theme:id})
    }))};
    const debugging=!!debuggerSession.root;
    const assetCommand=name=>({command:name,enabled:assetWorkbenchOpen,click:command(name)});
    menuItems=[
    {label:ui('文件','File'),submenu:[{label:ui('打开工作区…','Open workspace…'),accelerator:'CmdOrCtrl+O',click:command('open')},{label:ui('新建资产','New asset'),...assetCommand('new-asset'),enabled:assetWorkbenchOpen&&(!!split||!project?.current?.inputLive)},{label:ui('保存','Save'),accelerator:'CmdOrCtrl+S',...assetCommand('save')},{label:ui('全部保存','Save all'),accelerator:'CmdOrCtrl+Shift+S',...assetCommand('save-all')},{type:'separator'},{label:ui('查看恢复副本','Recovery copies'),click:()=>shell.openPath(path.join(app.getPath('userData'),'recovery'))},{label:ui('关闭当前标签','Close current tab'),accelerator:'CmdOrCtrl+W',...assetCommand('close-tab')},{role:'quit',label:ui('退出','Exit')}]},
    {label:ui('编辑','Edit'),submenu:[{label:ui('撤销','Undo'),accelerator:'CmdOrCtrl+Z',...assetCommand('undo')},{label:ui('重做','Redo'),accelerator:'CmdOrCtrl+Shift+Z',...assetCommand('redo')},{type:'separator'},{role:'cut',label:ui('剪切','Cut')},{role:'copy',label:ui('复制','Copy')},{role:'paste',label:ui('粘贴','Paste')},{role:'selectAll',label:ui('全选','Select all')}]},
    {label:ui('视图','View'),submenu:[{label:ui('主工作区','Main workspace'),click:()=>main.focus()},{label:ui('重置布局','Reset layout'),...assetCommand('reset-layout')},assetWorkbenchOpen?{label:ui('详情全屏','Expand asset details'),type:'checkbox',accelerator:'F11',...assetCommand('detail-fullscreen')}:{role:'togglefullscreen',label:ui('全屏','Full screen')},{role:'toggleDevTools',label:ui('开发者工具','Developer tools')}]},
    {label:ui('外观','Appearance'),submenu:[themeMenu,{type:'separator'},{label:ui('基础字号','Base font size'),submenu:Font.sizes.map(size=>({label:size+' px',type:'radio',checked:fontSettings.size===size,click:()=>preferences({fonts:{size}}).catch(error=>broadcast('error',error.message))}))},{type:'separator'},...Object.entries(Font.families).map(([key,choices])=>({label:key==='chinese'?ui('中文字体','Chinese font'):ui('西文字体','Western font'),submenu:[...choices.map(family=>({label:key==='chinese'?ui(Font.chineseNames[family],family):family,type:'radio',checked:fontSettings[key].family===family,enabled:fontInstalled.includes(family),click:()=>preferences({fonts:{[key]:{family}}}).catch(error=>broadcast('error',error.message))})),{type:'separator'},{label:ui('斜体','Italic'),type:'checkbox',checked:fontSettings[key].italic,click:item=>preferences({fonts:{[key]:{italic:item.checked}}}).catch(error=>broadcast('error',error.message))}]})),{type:'separator'},{label:ui('恢复默认字体','Restore default fonts'),click:()=>preferences({fonts:Font.normalizeFonts(undefined,fontInstalled)}).catch(error=>broadcast('error',error.message))}]},
    {label:ui('工具','Tools'),submenu:debugging&&!split?
      [{label:ui('调试器设置','Debugger settings'),click:()=>send(main,'command','debugger-settings')}]:
      [{label:ui('校验项目与草稿','Validate project and drafts'),accelerator:'F7',...assetCommand('validate')},
       {label:ui('项目诊断','Project diagnostics'),...assetCommand('diagnostics')},
       ...(split?.panes.has('debugger')?[{label:ui('调试器设置','Debugger settings'),command:'debugger-settings',click:command('debugger-settings')}]:[]),
       ...(assetWorkbenchOpen&&(moduleOf(project)==='input'||split?.panes.has('input'))?[{label:ui('输入保存模式','Input save mode'),submenu:[
         {label:ui('离线保存','Offline save'),type:'radio',checked:!project.current.inputLive,...assetCommand('input-offline')},
         {label:ui('游戏会话','Game session'),type:'radio',checked:!!project.current.inputLive,...assetCommand('input-game')}
       ]}]:[])]},
    {label:ui('语言','Language'),submenu:[{label:'中文',type:'radio',checked:language==='zh',click:()=>changeLanguage('zh')},{label:'English',type:'radio',checked:language==='en',click:()=>changeLanguage('en')}]}
  ];menuView=describeMenu(menuItems);send(main,'window-menu',menuView);};
  async function changeLanguage(next){return preferences({language:next});}
  rebuildMenu();
});
app.on('window-all-closed',()=>{stopWatching();documents?.close();project?.close();for(const s of parked.values()){s.docs.close();s.project.close();}app.quit();});
app.on('before-quit',event=>{if(!forceClose&&main&&!main.isDestroyed()){event.preventDefault();main.close();}});
