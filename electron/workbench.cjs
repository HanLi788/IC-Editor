// File tabs and rig context have independent lifetimes.
function cameraScope(file){
  if(file.startsWith('Assets/PostProcessingSystem/'))return 'post';
  if(file.startsWith('Assets/Shared/'))return 'shared';
  return 'gameplay';
}
function openTab(meta,request){
  meta.tabs??=[];meta.processors??={};
  if(request.rig)meta.rig=request.path;
  const processor=request.rig?request.processor??'':request.processor;
  if(processor!==undefined){meta.processor=processor;meta.processors[meta.rig]=processor;}
  let tab=meta.tabs.find(t=>t.path===request.path);
  if(!tab){tab={path:request.path};meta.tabs.push(tab);}
  if(request.cameraSystem)tab.cameraSystem=request.cameraSystem;
  if(request.pinned){
    tab.pinned=true;
    meta.tabs=[tab,...meta.tabs.filter(item=>item!==tab)];
  }
  if(request.trail)tab.trail=request.trail;
  if(request.rig)tab.section=meta.processor;
  else if(request.section!==undefined)tab.section=request.section;
  selectTab(meta,request.path);
}
function selectTab(meta,relative,rigSection){
  const tab=meta.tabs.find(t=>t.path===relative);
  if(!tab)throw Error('标签不存在');
  meta.file=relative;
  if(meta.kind==='main'&&meta.cameraSystem&&tab.cameraSystem!=='shared')meta.cameraSystem=tab.cameraSystem||'gameplay';
  if(relative.endsWith('.rig')){
    meta.rig=relative;meta.processor=rigSection??tab.section??meta.processors?.[relative]??'';
    tab.section=meta.processor;
    (meta.processors??={})[relative]=meta.processor;
  }
}
function visibleTabs(meta){
  return meta.kind==='main'&&meta.cameraSystem?meta.tabs.filter(tab=>tab.cameraSystem==='shared'||(tab.cameraSystem||'gameplay')===meta.cameraSystem):meta.tabs;
}
function removeTab(meta,relative){
  const index=visibleTabs(meta).findIndex(t=>t.path===relative);
  meta.tabs=meta.tabs.filter(t=>t.path!==relative);
  if(meta.file===relative){const tabs=visibleTabs(meta);meta.file=tabs[Math.min(index,tabs.length-1)]?.path||'';if(meta.file)selectTab(meta,meta.file);}
}
function moveTabs(meta,moves){
  const remap=p=>Object.hasOwn(moves,p)?moves[p]||'':p;
  meta.tabs=meta.tabs.flatMap(tab=>{
    const path=remap(tab.path);
    if(!path)return [];
    if(path===tab.path)return [tab];
    return [{...tab,path,...(tab.cameraSystem?{cameraSystem:cameraScope(path)}:{})}];
  });
  meta.file=remap(meta.file)||visibleTabs(meta).at(-1)?.path||'';
  meta.rig=remap(meta.rig);
  meta.processors=Object.fromEntries(Object.entries(meta.processors||{}).map(([p,s])=>[remap(p),s]).filter(([p])=>p));
  if(!meta.rig)meta.processor='';
  if(meta.file)selectTab(meta,meta.file);
}
module.exports={cameraScope,openTab,selectTab,removeTab,moveTabs};
