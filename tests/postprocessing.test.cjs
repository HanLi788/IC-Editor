const {test,before}=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./framework-fixture.cjs'),{encode}=require('../electron/project.cjs');
let project,labels;
before(async()=>{project=await fixture();labels=await import('../src/postProcessingLabels.mjs');});
const root='Assets/PostProcessingSystem/Framework.postProcessing';
test('three framework manifests and all independent post asset types are recognized',async()=>{
 const s=await project.snapshot();for(const kind of ['Share','Camera','PostProcessing','Filter','NumEffect'])assert.ok(s.assets.some(a=>a.type===kind),kind);assert.deepEqual((await project.validate()).issues,[]);assert.ok(s.effectCatalog.branches.some(b=>b.name==='CameraViewpoint'));
});
test('filter event capability matches the workspace Lua validator',async()=>{
 const {assets,effectCatalog}=await project.snapshot();
 const filter=assets.find(asset=>asset.type==='Filter');
 const candidate=encode({...filter.data,Events:{Enter:'',Exit:''}});
 const {issues}=await project.validate({[filter.path]:candidate});
 assert.equal(typeof effectCatalog.filterEvents,'boolean');
 if(effectCatalog.filterEvents)assert.deepEqual(issues,[]);
 else assert.ok(issues.some(issue=>issue.severity==='error'&&issue.message.includes(filter.documentId)&&issue.message.includes('不支持字段 Events')));
});
test('numeric effects save current source/domain/smoothing and reject obsolete event fields',async()=>{
 const post=project.current.assets.find(asset=>asset.type==='NumEffect').path;
 const doc=await project.read(post),data=JSON.parse(doc.text);data.Domain='[0,1000]';data.Outputs={ExposureCompensation:{Range:'{2}'}};data.SmoothTime=.2;
 const saved=await project.save({...doc,text:encode(data)});assert.deepEqual(JSON.parse(saved.text),data);for(const field of ['Events','Mode','Priority']){await assert.rejects(()=>project.save({...saved,text:encode({...data,[field]:field==='Events'?[]:1})}));}await project.save({...saved,text:doc.text});
});
test('filter rename preserves root mounts and selected document identity in one transaction',async()=>{
 const before=await project.read('Assets/PostProcessingSystem/Framework.postProcessing');const source='Assets/PostProcessingSystem/Filter/Natural.filter',destination='Assets/PostProcessingSystem/Filter/NaturalRenamed.filter',s=await project.snapshot();
 await project.mutate({kind:'move',sourcePath:source,path:destination,sourceRevision:(await project.read(source)).revision,snapshotRevision:s.snapshotRevision});
 const root=JSON.parse((await project.read('Assets/PostProcessingSystem/Framework.postProcessing')).text);assert.deepEqual(root,JSON.parse(before.text));assert.ok(root.Processors.Filter.Assets.some(m=>m.Asset.$ref.DocumentId===root.Processors.Filter.CurrentAssetKey.$ref.DocumentId));assert.deepEqual((await project.validate()).issues,[]);
 await project.mutate({kind:'move',sourcePath:destination,path:source,sourceRevision:(await project.read(destination)).revision,snapshotRevision:(await project.snapshot()).snapshotRevision});
});
test('filter creation and deletion update the root mount without generated plans',async()=>{
 const destination='Assets/PostProcessingSystem/Filter/Copied.filter';await project.mutate({kind:'copy',sourcePath:'Assets/PostProcessingSystem/Filter/Warm.filter',path:destination,snapshotRevision:(await project.snapshot()).snapshotRevision});assert.deepEqual((await project.validate()).issues,[]);
 await project.mutate({kind:'delete',sourcePath:destination,sourceRevision:(await project.read(destination)).revision,snapshotRevision:(await project.snapshot()).snapshotRevision});assert.equal((await project.snapshot()).files.some(f=>f.path.endsWith('.postProcessingPlan')),false);
});
test('all Lua postprocessing channels have bilingual labels and dedicated group icons; search accepts either language and native names',async()=>{
 const channels=(await project.snapshot()).effectCatalog.postProcessing;
 const {postChannelHelp,postChannelSummary}=await import('../src/postChannelHelp.mjs');
 for(const c of channels){
  const base=c.component?c.name.slice(0,-c.component.length):c.name;
  assert.ok(labels.postFields[base],base);assert.ok(labels.postGroups[c.group],c.group);
  assert.match(labels.postChannelLabel(c,'zh'),/[\u3400-\u9fff]/,c.name);
  assert.doesNotMatch(labels.postChannelLabel(c,'en'),/[\u3400-\u9fff]/,c.name);
  assert.equal(labels.matchesPostChannel(c,c.native),true);
  assert.match(postChannelHelp(c,'zh'),/[\u3400-\u9fff]/,c.name);
  assert.doesNotMatch(postChannelHelp(c,'zh'),/将工作区通道/,c.name);
  assert.doesNotMatch(postChannelHelp(c,'en'),/[\u3400-\u9fff]|Writes the workspace channel/,c.name);
  assert.match(postChannelSummary(c,'zh'),/[\u3400-\u9fff]/,c.name);
  assert.doesNotMatch(postChannelSummary(c,'en'),/[\u3400-\u9fff]|Writes the workspace channel/,c.name);
 }
 const groups=[...new Set(channels.map(c=>c.group))],icons=groups.map(labels.postGroupIcon);
 assert.equal(new Set(icons).size,groups.length);assert.ok(!icons.includes('folder'));
 const exposure=channels.find(c=>c.name==='ExposureCompensation');
 assert.equal(labels.postChannelLabel(exposure,'zh'),'曝光补偿');assert.equal(labels.postChannelLabel(exposure,'en'),'Exposure Compensation');
 assert.equal(labels.matchesPostChannel(exposure,'曝光补偿'),true);assert.equal(labels.matchesPostChannel(exposure,'exposure compensation'),true);
 const red=channels.find(c=>c.name==='SceneColorTintR');assert.equal(labels.postChannelLabel(red,'zh'),'场景颜色色调 · R');
 assert.equal(labels.postChannelLabel({name:'CustomField'},'en'),'Custom Field');
});

test('first boolean effect can be created without a pre-existing template and is registered',async()=>{
 const destination='Assets/PostProcessingSystem/Add/Editor/First.boolEffect';
 await project.mutate({kind:'create-asset',type:'BoolEffect',path:destination,snapshotRevision:(await project.snapshot()).snapshotRevision});
 const data=JSON.parse((await project.read(destination)).text);assert.equal(data.SchemaVersion,1);assert.equal(data.Events,undefined);assert.deepEqual((await project.validate()).issues,[]);
 await project.mutate({kind:'delete',sourcePath:destination,sourceRevision:(await project.read(destination)).revision,snapshotRevision:(await project.snapshot()).snapshotRevision});
});

test('environment assets follow the workspace post-processing protocol',async()=>{
 const base='Assets/PostProcessingSystem/Base/';
 const original=base+'XinShouCun/XinShouCun_10002.mapInput';
 const map=base+'EditorTest.mapInput',area=base+'EditorTest.areaInput';
 const read=async file=>JSON.parse((await project.read(file)).text);
 const save=async(file,data)=>project.save({...await project.read(file),text:encode(data)});
 const mutate=async request=>project.mutate({...request,snapshotRevision:(await project.snapshot()).snapshotRevision});
 const ref=async file=>({$ref:{DocumentId:(await project.snapshot()).assets.find(a=>a.path===file).documentId,Pointer:''}});
 const rootMounts=async()=>(await read(root)).Processors.VirtualInput.Assets;

 const manifest=await read(root);
 if(!manifest.Processors.VirtualInput){
  for(const [type,path] of [['MapInput',map],['AreaInput',area]]){
   await assert.rejects(()=>mutate({kind:'create-asset',type,path}),/UE 关卡体积/);
   await assert.rejects(()=>project.read(path),{code:'ENOENT'});
  }
  const saved=await save(root,{...manifest,bEnabled:false});
  assert.equal(JSON.parse(saved.text).bEnabled,false);
  await save(root,manifest);
  await assert.rejects(()=>save(root,{...manifest,Processors:{...manifest.Processors,VirtualInput:{Assets:[]}}}),/VirtualInput/);
  return;
 }

 await mutate({kind:'create-asset',type:'MapInput',path:map,sourcePath:original});
 await mutate({kind:'create-asset',type:'AreaInput',path:area});
 const mapRef=await ref(map),areaRef=await ref(area);
 assert.ok((await rootMounts()).some(m=>m.Asset.$ref.DocumentId===mapRef.$ref.DocumentId&&m.Context==='World'));
 assert.ok(!(await rootMounts()).some(m=>m.Asset.$ref.DocumentId===areaRef.$ref.DocumentId));
 const definition=await read(map);
 const source=await read(original);
 assert.notEqual(definition.MapId,source.MapId);
 await save(map,{...definition,MapId:73002,AreaInputs:[areaRef]});
 await save(area,{...await read(area),AreaId:1001});
 await assert.rejects(()=>save(map,{...definition,MapId:source.MapId}),/MapId/);
 await assert.rejects(()=>save(original,{...source,AreaInputs:[areaRef]}),/重复挂载/);
 assert.deepEqual((await read(map)).AreaInputs,[areaRef]);
 const copy=base+'EditorCopy.mapInput';
 await mutate({kind:'copy',path:copy,sourcePath:map});
 assert.notEqual((await read(copy)).MapId,73002);
 assert.deepEqual((await read(copy)).AreaInputs,[]);
 const village=base+'XinShouCun';
 const villageArea=village+'/Cave/Cave_1001.areaInput';
 await save(original,{...source,AreaInputs:[await ref(villageArea)]});
 await mutate({kind:'copy',path:base+'VillageCopy',sourcePath:village});
 const copiedMap=await read(base+'VillageCopy/XinShouCun_10002.mapInput');
 assert.deepEqual(copiedMap.AreaInputs,[await ref(base+'VillageCopy/Cave/Cave_1001.areaInput')]);
 assert.deepEqual((await read(original)).AreaInputs,[await ref(villageArea)]);
 assert.deepEqual((await project.validate()).issues,[]);
});
