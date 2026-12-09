const {contextBridge,ipcRenderer}=require('electron');
const invoke=name=>(...args)=>ipcRenderer.invoke('editor:'+name,...args);
const onEvent=callback=>{const listener=(_event,value)=>callback(value);ipcRenderer.on('editor:event',listener);return()=>ipcRenderer.removeListener('editor:event',listener);};
const debuggerEvent=(type,callback)=>onEvent(event=>{if(event.type==='debugger-'+type)callback(event.payload);});
contextBridge.exposeInMainWorld('cameraEditor',{
  selectWorkspace:invoke('select-workspace'),setCameraSystem:invoke('camera-system'),
  menuAction:invoke('menu-action'),finishClose:invoke('finish-close'),external:invoke('external'),bootstrap:invoke('bootstrap'),sessionState:invoke('session-state'),settings:invoke('settings'),home:invoke('home'),chooseProject:invoke('choose-project'),openProject:invoke('open-project'),snapshot:invoke('snapshot'),read:invoke('read'),ensure:invoke('ensure'),
  flushEditors:invoke('flush-editors'),flushed:invoke('flushed'),selectTab:invoke('select-tab'),closeTab:invoke('close-tab'),openFile:invoke('open-file'),editText:invoke('edit-text'),editField:invoke('edit-field'),previewNumber:invoke('preview-number'),history:invoke('history'),reload:invoke('reload'),discard:invoke('discard'),saveSession:invoke('save-session'),
  setInputLive:invoke('set-input-live'),duplicateMapping:invoke('duplicate-mapping'),mutate:invoke('mutate'),validate:invoke('validate'),reveal:invoke('reveal'),recovery:invoke('recovery'),preferences:invoke('preferences'),
  onEvent,
  debugger:{
    open:invoke('debugger-open'),init:invoke('debugger-init'),enter:invoke('debugger-enter'),edit:invoke('debugger-edit'),
    port:invoke('debugger-port'),clearCache:invoke('debugger-clear-cache'),
    cacheCleared:callback=>debuggerEvent('cache-cleared',callback),frames:callback=>debuggerEvent('frames',callback),
    workspace:callback=>debuggerEvent('workspace',callback),notice:callback=>debuggerEvent('notice',callback)
  }
});
