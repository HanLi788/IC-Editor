const {contextBridge,ipcRenderer}=require('electron');
const invoke=name=>(...args)=>ipcRenderer.invoke('editor:'+name,...args);
const onEvent=callback=>{const listener=(_event,value)=>callback(value);ipcRenderer.on('editor:event',listener);return()=>ipcRenderer.removeListener('editor:event',listener);};
const debuggerEvent=(type,callback)=>onEvent(event=>{if(event.type==='debugger-'+type)callback(event.payload);});
const paneCalls={bootstrap:'bootstrap',sessionState:'session-state',snapshot:'snapshot',ensure:'ensure',openFile:'open-file',selectTab:'select-tab',closeTab:'close-tab',previewNumber:'preview-number',editText:'edit-text',editField:'edit-field',history:'history',reload:'reload',discard:'discard',saveSession:'save-session',duplicateMapping:'duplicate-mapping',chooseAssetDirectory:'asset-directory',chooseMpc:'choose-mpc',mutate:'mutate',validate:'validate',reveal:'reveal',setInputLive:'set-input-live'};
function paneApi(id){
 const calls=Object.fromEntries(Object.entries(paneCalls).map(([key,name])=>[key,(...args)=>ipcRenderer.invoke('editor:pane-call',id,name,...args)]));
 return {...calls,onEvent:callback=>onEvent(event=>{
   if(event.type==='pane-event'){if(event.payload.pane===id)callback(event.payload);}
   else if(['language','wheel-settings','fonts','window-menu','command'].includes(event.type))callback(event);
 })};
}
contextBridge.exposeInMainWorld('cameraEditor',{
  paneApi,startSplit:invoke('start-split'),splitSaveAll:invoke('split-save-all'),
  selectWorkspace:invoke('select-workspace'),setCameraSystem:invoke('camera-system'),
  menuAction:invoke('menu-action'),finishClose:invoke('finish-close'),external:invoke('external'),bootstrap:invoke('bootstrap'),sessionState:invoke('session-state'),settings:invoke('settings'),home:invoke('home'),chooseProject:invoke('choose-project'),openProject:invoke('open-project'),snapshot:invoke('snapshot'),read:invoke('read'),ensure:invoke('ensure'),
  flushEditors:invoke('flush-editors'),flushed:invoke('flushed'),selectTab:invoke('select-tab'),closeTab:invoke('close-tab'),openFile:invoke('open-file'),editText:invoke('edit-text'),editField:invoke('edit-field'),previewNumber:invoke('preview-number'),history:invoke('history'),reload:invoke('reload'),discard:invoke('discard'),saveSession:invoke('save-session'),
  chooseAssetDirectory:invoke('asset-directory'),chooseMpc:invoke('choose-mpc'),setInputLive:invoke('set-input-live'),duplicateMapping:invoke('duplicate-mapping'),mutate:invoke('mutate'),validate:invoke('validate'),reveal:invoke('reveal'),recovery:invoke('recovery'),preferences:invoke('preferences'),
  onEvent,
  debugger:{
    open:invoke('debugger-open'),init:invoke('debugger-init'),enter:invoke('debugger-enter'),edit:invoke('debugger-edit'),
    port:invoke('debugger-port'),clearCache:invoke('debugger-clear-cache'),
    cacheCleared:callback=>debuggerEvent('cache-cleared',callback),frames:callback=>debuggerEvent('frames',callback),
    workspace:callback=>debuggerEvent('workspace',callback),notice:callback=>debuggerEvent('notice',callback)
  }
});
