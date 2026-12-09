const {app,BrowserWindow,ipcMain,dialog,Menu,shell,nativeTheme}=require('electron');
const fs=require('node:fs/promises'),watch=require('node:fs').watch,path=require('node:path');
const {Project}=require('./project.cjs');
const {Documents}=require('./documents.cjs');
const {openTab,selectTab,removeTab,moveTabs}=require('./workbench.cjs');
const Font=require('./fonts.cjs');
const {graphView,wheelSetting}=require('./view-settings.cjs');
const {DebuggerSession}=require('./debugger/session.cjs');
const {discover:findDebuggerWorkspace}=require('./debugger/project.cjs');
const {productName}=require('../package.json');
app.setName(productName);
nativeTheme.themeSource='dark';
// Preserve settings, recovery copies across the rename.
app.setPath('userData',process.env.CAMERA_EDITOR_TEST_DATA||path.join(app.getPath('appData'),'CameraFrameworkEditor'));
let main,opening=Promise.resolve(),project,documents,timer,forceClose=false,refreshing;
let watchers=[];
let menuItems=[],menuView=[];
const roleKeys={quit:'Ctrl+Q',cut:'Ctrl+X',copy:'Ctrl+C',paste:'Ctrl+V',selectAll:'Ctrl+A',togglefullscreen:'F11',toggleDevTools:'Ctrl+Shift+I'};
function describeMenu(items,prefix=''){
 return items.map((item,index)=>{
  const id=prefix+index;
  return {id,label:item.label,type:item.type,checked:item.checked,enabled:item.enabled,role:item.role,
   shortcut:item.accelerator?.replace('CmdOrCtrl','Ctrl')||roleKeys[item.role],
   children:item.submenu&&describeMenu(item.submenu,id+'.')};
 });
}
let workspaceLoading=false;
const windows=new Map();
let showPipelineAssets=false,language='zh',rebuildMenu=()=>{};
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
  if(patch.language==='zh'||patch.language==='en')s.language=patch.language;
  if(patch.fonts)s.fonts=Font.patchFonts(fontSettings,patch.fonts,fontInstalled);
  if(typeof patch.showPipelineAssets==='boolean')s.showPipelineAssets=patch.showPipelineAssets;
  if(patch.graphView){const {key,view}=patch.graphView;if(typeof key!=='string'||key.length>2048)throw Error('关系图设置无效');s.graphViews={...s.graphViews,[key]:graphView(view)};const keys=Object.keys(s.graphViews);for(const old of keys.slice(0,Math.max(0,keys.length-64)))delete s.graphViews[old];}
  if(patch.wheelSetting){
   const {key,value,legacyKeys}=wheelSetting(patch.wheelSetting);
   s.wheelSettings={...s.wheelSettings};
   for(const old of legacyKeys)delete s.wheelSettings[old];
   if(value===null)delete s.wheelSettings[key];
   else s.wheelSettings={...s.wheelSettings,[key]:value};
  }
  await writeSettings(s);
  if(patch.wheelSetting)broadcast('wheel-settings',s.wheelSettings);
  if(typeof patch.showPipelineAssets==='boolean'&&showPipelineAssets!==s.showPipelineAssets){
   showPipelineAssets=s.showPipelineAssets;rebuildMenu();broadcast('show-pipeline-assets',showPipelineAssets);
  }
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
function emitTabs(meta){send(meta.win,'window-meta',windowMeta(meta));publish(documents.state());}
function publish(state){const dirty=state.docs.some(d=>d.dirty);for(const {win,kind,file}of windows.values()){const changed=kind==='asset'?state.docs.some(d=>d.path===file&&d.dirty):dirty;win.setDocumentEdited(changed);win.setTitle((changed?'● ':'')+(kind==='asset'?path.basename(file)+' · ':'')+productName);}broadcast('session',state);}
function publishPatch(snapshot,paths){const selected=new Set(paths);broadcast('project-patch',{assets:snapshot.assets.filter(a=>selected.has(a.path)),issues:snapshot.issues,snapshotRevision:snapshot.snapshotRevision});}
function requestRefresh(){clearTimeout(timer);timer=setTimeout(()=>refresh().catch(e=>broadcast('error',e.message)),180);}
async function refresh(force=false){
  if(!project)return;if(documents.busy){requestRefresh();return;}
  if(refreshing){await refreshing;if(force)return refresh(true);return;}
  const current=project;
  refreshing=current.serial(async()=>{if(force)current.fullRefresh=true;const result=await current.flushChanges();if(current!==project)return;
    result.full||=current.externalFull;result.changed=[...new Set([...result.changed,...current.externalChanges||[]])];current.externalFull=false;current.externalChanges?.clear();
    if(result.full){await documents.refresh();broadcast('project',result.snapshot);}
    else if(result.changed.length){await documents.refresh(result.changed);publishPatch(result.snapshot,result.changed);}
    return result.snapshot;
  }).finally(()=>refreshing=null);return refreshing;
}
function stopWatching(){clearTimeout(timer);for(const watcher of watchers)watcher.close();watchers=[];}
function startWatching(current){
  let covered=true;const created=[];
  const domains=['InputSystem','Foundation','DatabaseSystem'];
  if(moduleOf(current)==='camera')domains.push('CameraFramework');
  if(current.effectCatalogProvider?.bundle?.modules['CameraFramework.Shared.AssetEvents'])domains.push('EventBus');
  for(const domain of domains)try{
    const watcher=watch(path.join(current.workspaceRoot,domain),{recursive:true},(_event,file)=>{current.noteChange(file,domain);if(current===project)requestRefresh();});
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
      const showDetail=!cameraSystem||cameraSystem===meta.cameraSystem;
      if(module==='input'){
        const file=project.current.assets.find(asset=>asset.documentId==='System.Input')?.path;
        if(!file)throw Error('缺少 System.Input');
        await documents.ensure(file);pinInputRoot(meta,file);emitTabs(meta);
      }else if(cameraSystem)await selectCameraSystem(meta,cameraSystem);
      if(showDetail)for(const entry of windows.values())if(entry.kind==='asset')entry.win.showInactive();
      return project.getSnapshot();
    }
    const saved=sameWorkspace && parked.get(module);
    const ProjectClass=module==='input'?require('./input-project.cjs').InputProject:Project;
    next=saved?saved.project:await ProjectClass.open(sameWorkspace?project.workspaceRoot:path.basename(selected)==='InputSystem'?path.dirname(selected):selected,app.getPath('userData'),runtime());
    nextWatchers=startWatching(next);
    await next.warmup();const snapshot=await next.getSnapshot();
    const nextDocs=saved?saved.docs:new Documents(next,state=>{if(project===next)publish(state);});
    const nextMeta={kind:'main',tabs:[],file:'',rig:'',processor:'',processors:{},cameraSystem:'gameplay',...structuredClone(saved?.meta||{})};
    if(module==='input'){
      const rootFile=snapshot.assets.find(asset=>asset.documentId==='System.Input')?.path;
      if(!rootFile)throw Error('缺少 System.Input');
      await nextDocs.ensure(rootFile);
      pinInputRoot(nextMeta,rootFile);
    }else if(cameraSystem){
      await prepareCameraSystem(next,nextDocs,nextMeta,cameraSystem);
    }
    await preferences({},{root:next.workspaceRoot,legacy:next.root});
    const mainMeta=windows.get(main.webContents.id);
    const secondary=[...windows.values()].find(entry=>entry.kind==='asset');
    stopWatching();
    if(sameWorkspace){
      documents.preview?.pause();
      parked.delete(module);
      parked.set(moduleOf(project),{project,docs:documents,meta:{...windowMeta(mainMeta),processors:mainMeta.processors},detail:secondary&&windowMeta(secondary)});
    }else{
      documents?.close();project?.close();
      for(const session of parked.values()){session.docs.close();session.project.close();}
      parked.clear();
    }
    if(secondary)secondary.win.destroy();
    project=next;watchers=nextWatchers;documents=nextDocs;
    Object.assign(mainMeta,nextMeta);
    adopted=true;
    if(saved){documents.preview?.resume();await documents.refresh();}
    send(main,'window-meta',windowMeta(mainMeta));
    if(saved?.detail)createWindow(saved.detail,!cameraSystem||cameraSystem===saved.meta.cameraSystem);
    publish(documents.state());broadcast('project',snapshot);return snapshot;
  }finally{
    if(!adopted){for(const watcher of nextWatchers)watcher.close();if(![...parked.values()].some(s=>s.project===next))next?.close();}
    workspaceLoading=false;broadcast('workspace-loading',false);
  }
}
function createWindow(meta={kind:'main',tabs:[],file:''},reveal=true){
  const win=new BrowserWindow({width:1540,height:980,minWidth:900,minHeight:680,titleBarStyle:'hidden',titleBarOverlay:{color:'#20252a',symbolColor:'#e4e7ea',height:30},backgroundColor:'#242628',show:false,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
  win.setMenu(null);
  const entry={win,...meta};windows.set(win.webContents.id,entry);
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());win.webContents.session.setPermissionRequestHandler((_contents,_permission,allow)=>allow(false));
  if(reveal)win.once('ready-to-show',()=>win.show());
  let confirming=false;
  entry.finishClose=async()=>{
    if(confirming)return;if(documents?.busy)throw Error('正在保存，请稍后关闭窗口');
    if(entry.kind==='asset'){win.destroy();return;}
    confirming=true;try{
      await flushEditors();
      if(dirty()||[...parked.values()].some(s=>hasDrafts(s.docs))){const r=await dialog.showMessageBox(win,{type:'question',title:ui('还有未保存的修改','Unsaved changes'),message:ui('退出将丢弃尚未保存的草稿。','Quitting will discard unsaved drafts.'),buttons:[ui('返回编辑','Return to editor'),ui('退出并丢弃草稿','Quit and discard drafts')],defaultId:0,cancelId:0});if(!r.response)return;}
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
const postRoot=workspace=>workspace.current.assets.find(asset=>asset.documentId==='PostProcessingSystem/Framework.postProcessing');
async function prepareCameraSystem(workspace,docs,meta,system){
 if(system==='post'){
  const entry=postRoot(workspace);
  if(!entry)throw Error('缺少后处理系统入口');
  await docs.ensure(entry.path);
  openTab(meta,{path:entry.path});
  Object.assign(meta.tabs.find(tab=>tab.path===entry.path),{pinned:true,cameraSystem:'post'});
 }else{
  const rig=meta.tabs.find(tab=>tab.path===meta.rig)||meta.tabs.findLast(tab=>tab.path.endsWith('.rig'));
  if(rig)selectTab(meta,rig.path);
  else meta.file='';
 }
 meta.cameraSystem=system;
}
async function selectCameraSystem(meta,system){
 if(meta.kind!=='main'||!project||moduleOf(project)!=='camera'||!['gameplay','post'].includes(system))throw Error('无法切换相机子系统');
 if(documents.busy)throw Error('请等待保存完成');
 await prepareCameraSystem(project,documents,meta,system);
 emitTabs(meta);
}
function openFile(request){
 return queueOpen(async()=>{
  if(!project)throw Error('请先打开框架');
  const relative=request.path;if(!(project.module==='input'?project.current.assets.some(a=>a.path===relative):require('./asset-protocol.cjs').typeOf(relative)))throw Error('\u4ec5\u652f\u6301\u6253\u5f00\u8d44\u4ea7\u6587\u4ef6');await project.resolve(relative);await documents.ensure(relative);
  const mainMeta=windows.get(main.webContents.id);
  if(moduleOf(project)==='camera'&&relative===postRoot(project)?.path){
   await selectCameraSystem(mainMeta,'post');if(main.isMinimized())main.restore();main.show();main.focus();return;
  }
  if(project.module!=='input'&&!relative.endsWith('.rig')){
    const existing=[...windows.values()].find(item=>item.kind==='asset');
    let editor=existing?.win;
    if(existing){
      if(existing.file!==relative){
        await flushEditors(windows.get(main.webContents.id));
        if(!existing.win.isDestroyed()){openTab(existing,{path:relative});emitTabs(existing);}
      }
    }
    if(!editor||editor.isDestroyed())editor=createWindow({kind:'asset',file:relative,tabs:[{path:relative}]});
    if(editor.isMinimized())editor.restore();
    editor.show();editor.focus();publish(documents.state());return;
  }
  const rig=relative.endsWith('.rig');
  if(rig)mainMeta.cameraSystem='gameplay';
  openTab(mainMeta,{path:relative,rig});
  emitTabs(mainMeta);if(main.isMinimized())main.restore();main.show();main.focus();
 });
}
async function closeTab(meta,relative){
  if(documents.busy)return;const index=meta.tabs.findIndex(t=>t.path===relative);if(index<0||meta.tabs[index].pinned)return;
  if(documents.state().docs.some(d=>d.path===relative&&d.dirty)){
    const result=await dialog.showMessageBox(meta.win,{type:'question',title:ui('未保存的资产','Unsaved asset'),message:ui('当前资产有未保存的修改。','This asset has unsaved changes.'),buttons:[ui('返回编辑','Return to editor'),ui('保留草稿并关闭','Keep draft and close'),ui('丢弃草稿并关闭','Discard draft and close')],defaultId:0,cancelId:0});
    if(!result.response||documents.busy)return;if(result.response===2)documents.discard(relative);
  }
  removeTab(meta,relative);
  if(meta.kind==='asset'&&!meta.tabs.length){meta.win.close();return;}
  emitTabs(meta);
}
function handle(name,fn){ipcMain.handle('editor:'+name,(event,...args)=>{const meta=windows.get(event.sender.id);if(!meta||event.senderFrame!==event.sender.mainFrame)throw Error('非法 IPC 来源');if(workspaceLoading&&!['bootstrap','session-state','settings','finish-close','external','flushed'].includes(name))throw Error('正在加载工作区，请稍后再试');return fn(meta,...args);});}
app.whenReady().then(async()=>{
  const [prefs,installed]=await Promise.all([settings(),Font.installedFonts()]);
  showPipelineAssets=prefs.showPipelineAssets===true;
  fontInstalled=installed;fontSettings=Font.normalizeFonts(prefs.fonts,installed);language=prefs.language==='en'?'en':'zh';
  Menu.setApplicationMenu(null);
  main=createWindow();
  handle('bootstrap',async meta=>{meta.ready=true;return ({project:project?await project.getSnapshot():null,workspaceLoading,session:documents?.state()||{docs:[],busy:false},meta:windowMeta(meta),menu:meta.kind==='main'?menuView:[],settings:{...await settings(),showPipelineAssets,fonts:fontSettings,fontFamilies:Font.families,fontInstalled}});});
  handle('session-state',()=>documents?.state()||{docs:[],busy:false});
  handle('external',(_m,href)=>{const url=new URL(href);if(!['https:','http:'].includes(url.protocol))throw Error('不支持的链接');return shell.openExternal(url.href);});
  handle('finish-close',meta=>meta.finishClose());
  handle('settings',()=>settings());handle('open-project',(_m,root,module)=>openProject(root,module));
  handle('home',async meta=>{
    if(meta.kind!=='main')return;
    await flushEditors();
    const debuggerError=await debuggerSession.close();
    for(const entry of windows.values())if(entry.kind==='asset')entry.win.hide();
    rebuildMenu();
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
    if(available)return openProject(available,module,cameraSystem);
    const result=await pickWorkspace(meta);
    return result.canceled?null:openProject(result.filePaths[0],module,cameraSystem);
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
    await preferences({},{root:selected,legacy:root});
    rebuildMenu();
    return state;
  });
  debuggerOnly('init',()=>debuggerSession.snapshot());
  debuggerOnly('enter',identity=>debuggerSession.change(identity,true));
  debuggerOnly('edit',payload=>debuggerSession.change(payload));
  debuggerOnly('port',port=>debuggerSession.setPort(port));
  debuggerOnly('clear-cache',()=>debuggerSession.clearCache());
  handle('snapshot',()=>refresh(true));handle('read',(_m,relative)=>project.read(relative));
  handle('ensure',async(_m,relative)=>{await documents.ensure(relative);return documents.state();});handle('open-file',(_meta,request)=>openFile(request));
  handle('flush-editors',meta=>flushEditors(meta));
  handle('flushed',(meta,id,error)=>{const ack=meta.flushRequests?.get(id);if(ack)ack(error);});
  handle('select-tab',(meta,p)=>{selectTab(meta,p);emitTabs(meta);});handle('close-tab',(meta,p)=>closeTab(meta,p));
  handle('camera-system',(meta,system)=>queueOpen(()=>selectCameraSystem(meta,system)));
  handle('preview-number',(meta,r)=>{if(!documents.busy)documents.preview?.local(meta.win.webContents.id,r);});
  handle('edit-text',(_m,r)=>documents.editText(r));handle('edit-field',(_m,r)=>documents.editField(r));handle('history',(_m,p,redo)=>documents.history(p,redo));handle('reload',(_m,p)=>documents.reload(p));handle('discard',(_m,p)=>documents.discard(p));
  handle('save-session',async(_m,r)=>{const result=await documents.save(r);if(result.saved)publishPatch(await project.getSnapshot(),r.paths);requestRefresh();return result;});
  handle('duplicate-mapping',async(_m,{path,name,sourcePath})=>{
    if(moduleOf(project)!=='input')throw Error('请选择 IMC 中已挂载的映射。');
    const current=project,docs=documents;
    docs.guard();
    const owner=docs.docs.get(path),source=docs.docs.get(sourcePath);
    if(!owner)throw Error('文档未打开');
    const baseText=owner.text;
    docs.busy=true;docs.emit();
    let result;
    try{
      result=await current.duplicateMapping({owner,name,sourcePath,source});
      broadcast('project',await current.getSnapshot());
    }finally{docs.busy=false;docs.emit();}
    docs.editText({path,text:result.text,baseText});
    return {path:result.path,name:result.name};
  });
  handle('set-input-live',async(_m,enabled)=>{
    if(moduleOf(project)!=='input'||typeof enabled!=='boolean')throw Error('无法切换输入保存模式');
    const current=project,docs=documents;
    docs.guard();
    if(hasDrafts(docs))throw Error('请先保存或丢弃草稿，再切换输入保存模式。');
    docs.busy=true;docs.emit();
    let snapshot;
    try{snapshot=await current.serial(()=>current.setLive(enabled));}
    finally{docs.busy=false;docs.emit();}
    await docs.refresh();
    broadcast('project',snapshot);
    return snapshot;
  });
  handle('mutate',async(_m,request)=>{
    if(documents.busy||(dirty()&&!['copy','create-curve','create-directory','create-asset'].includes(request.kind)))throw Error('请先保存或丢弃全部草稿，再移动或删除资产');
    await project.snapshot();
    documents.busy=true;publish(documents.state());let result;
    try {
      result=await project.mutate(request);
      if(['move','delete'].includes(request.kind)) {
        const moves=result.moves||{[request.sourcePath]:result.path||null};
        for(const p of Object.keys(moves))documents.docs.delete(p);
        for(const item of windows.values()){moveTabs(item,moves);if(item.kind==='asset'&&!item.file){item.win.destroy();continue;}for(const tab of item.tabs)await documents.ensure(tab.path);emitTabs(item);}

      }
    }finally{documents.busy=false;publish(documents.state());}
    await refresh(true);return result;
  });
  handle('validate',async()=>{const drafts=Object.fromEntries(documents.state().docs.filter(d=>d.text!==d.saved).map(d=>[d.path,d.text]));return project.serial(async()=>{const result=await project.validate(drafts);broadcast('project',await project.getSnapshot());documents.scheduleValidation();return result;});});
  handle('reveal',(_m,relative)=>queueOpen(async()=>{
    if(!project)throw Error('请先打开框架');
    const full=await project.resolve(relative);
    if(!(await fs.stat(full)).isFile())throw Error('请选择文件');
    const file=project.current.assets.find(asset=>asset.path.toLowerCase()===relative.toLowerCase())?.path||relative;
    const meta=windows.get(main.webContents.id);
    let system='input';
    if(moduleOf(project)==='camera'){
      const target=file.startsWith('Assets/GameplayCameraSystem/')?'gameplay':file.startsWith('Assets/PostProcessingSystem/')?'post':meta.cameraSystem;
      if(target!==meta.cameraSystem){await flushEditors();await selectCameraSystem(meta,target);}
      system=meta.cameraSystem||'gameplay';
    }
    if(main.isMinimized())main.restore();
    main.show();send(main,'locate',{path:file,workspaceRoot:project.workspaceRoot,system});main.focus();
  }));
  handle('recovery',()=>shell.openPath(path.join(app.getPath('userData'),'recovery')));handle('preferences',(_m,patch)=>preferences(patch));
  const command=cmd=>()=>{const win=BrowserWindow.getFocusedWindow()||main;if(['open','validate','toggle-sidebar','toggle-browser','reset-layout'].includes(cmd)){main.focus();send(main,'command',cmd);}else send(win,'command',cmd);};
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
    const debugging=!!debuggerSession.root;
    const assetCommand=name=>({enabled:!debugging,click:command(name)});
    menuItems=[
    {label:ui('文件','File'),submenu:[{label:ui('打开工作区…','Open workspace…'),accelerator:'CmdOrCtrl+O',click:command('open')},{label:ui('保存','Save'),accelerator:'CmdOrCtrl+S',...assetCommand('save')},{label:ui('保存全部','Save all'),accelerator:'CmdOrCtrl+Shift+S',...assetCommand('save-all')},{type:'separator'},{label:ui('查看恢复副本','Recovery copies'),click:()=>shell.openPath(path.join(app.getPath('userData'),'recovery'))},{label:ui('关闭当前标签','Close current tab'),accelerator:'CmdOrCtrl+W',...assetCommand('close-tab')},{role:'quit',label:ui('退出','Exit')}]},
    {label:ui('编辑','Edit'),submenu:[{label:ui('撤销','Undo'),accelerator:'CmdOrCtrl+Z',...assetCommand('undo')},{label:ui('重做','Redo'),accelerator:'CmdOrCtrl+Shift+Z',...assetCommand('redo')},{type:'separator'},{role:'cut',label:ui('剪切','Cut')},{role:'copy',label:ui('复制','Copy')},{role:'paste',label:ui('粘贴','Paste')},{role:'selectAll',label:ui('全选','Select all')}]},
    {label:ui('视图','View'),submenu:[{label:ui('主工作区','Main workspace'),click:()=>main.focus()},{label:ui('显示／隐藏目录','Toggle directory'),accelerator:'CmdOrCtrl+B',...assetCommand('toggle-sidebar')},{label:ui('显示／隐藏内容浏览器','Toggle content browser'),accelerator:'CmdOrCtrl+J',...assetCommand('toggle-browser')},{label:ui('显示管线资产','Show pipeline assets'),type:'checkbox',checked:showPipelineAssets,enabled:!debugging,click:item=>preferences({showPipelineAssets:item.checked})},{label:ui('重置布局','Reset layout'),...assetCommand('reset-layout')},{role:'togglefullscreen',label:ui('全屏','Full screen')},{role:'toggleDevTools',label:ui('开发者工具','Developer tools')}]},
    {label:ui('外观','Appearance'),submenu:[{label:ui('基础字号','Base font size'),submenu:Font.sizes.map(size=>({label:size+' px',type:'radio',checked:fontSettings.size===size,click:()=>preferences({fonts:{size}}).catch(error=>broadcast('error',error.message))}))},{type:'separator'},...Object.entries(Font.families).map(([key,choices])=>({label:key==='chinese'?ui('中文字体','Chinese font'):ui('西文字体','Western font'),submenu:[...choices.map(family=>({label:key==='chinese'?ui(Font.chineseNames[family],family):family,type:'radio',checked:fontSettings[key].family===family,enabled:fontInstalled.includes(family),click:()=>preferences({fonts:{[key]:{family}}}).catch(error=>broadcast('error',error.message))})),{type:'separator'},{label:ui('斜体','Italic'),type:'checkbox',checked:fontSettings[key].italic,click:item=>preferences({fonts:{[key]:{italic:item.checked}}}).catch(error=>broadcast('error',error.message))}]})),{type:'separator'},{label:ui('恢复默认字体','Restore default fonts'),click:()=>preferences({fonts:Font.normalizeFonts(undefined,fontInstalled)}).catch(error=>broadcast('error',error.message))}]},
    {label:ui('工具','Tools'),submenu:debugging?
      [{label:ui('调试器设置','Debugger settings'),click:()=>send(main,'command','debugger-settings')}]:
      [{label:ui('校验项目与草稿','Validate project and drafts'),accelerator:'F7',click:command('validate')}]},
    {label:ui('语言','Language'),submenu:[{label:'中文',type:'radio',checked:language==='zh',click:()=>changeLanguage('zh')},{label:'English',type:'radio',checked:language==='en',click:()=>changeLanguage('en')}]}
  ];menuView=describeMenu(menuItems);send(main,'window-menu',menuView);};
  async function changeLanguage(next){return preferences({language:next});}
  rebuildMenu();
});
app.on('window-all-closed',()=>{stopWatching();documents?.close();project?.close();for(const s of parked.values()){s.docs.close();s.project.close();}app.quit();});
app.on('before-quit',event=>{if(!forceClose&&main&&!main.isDestroyed()){event.preventDefault();main.close();}});
