const {test,before}=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./framework-fixture.cjs'),{encode}=require('../electron/project.cjs');
let project,labels;
before(async()=>{project=await fixture();labels=await import('../src/postProcessingLabels.mjs');});
const root='Assets/PostProcessingSystem/Framework.postProcessing';
const postEffect='Assets/PostProcessingSystem/EffectAssets/PostProcessing.effect';
const postChannel='Assets/PostProcessingSystem/Framework.channel';
const exposureKey='Exposure.ExposureCompensation';
test('three framework manifests and all independent post asset types are recognized',async()=>{
 const s=await project.snapshot();for(const kind of ['Share','Camera','PostProcessing','PostChannel','Filter','PostEffect'])assert.ok(s.assets.some(a=>a.type===kind),kind);assert.deepEqual((await project.validate()).issues,[]);assert.ok(s.effectCatalog.branches.some(b=>b.name==='CameraViewpoint'));
 const ref=s.assets.find(a=>a.path===root).refs.find(r=>r.field==='Processors.Effects.Assets.0.Asset');
 const {referenceType}=await import('../src/assetPaths.mjs');
 assert.equal(ref.path,postEffect);assert.equal(ref.type,'PostEffect');
 assert.equal(referenceType({$ref:{DocumentId:ref.documentId,Pointer:''}}),'PostEffect');
 for(const asset of s.assets.filter(a=>['Filter','PostEffect'].includes(a.type))){
  const catalog=asset.refs.find(r=>r.field==='ChannelCatalog');
  assert.equal(catalog.path,postChannel);
  assert.equal(referenceType(asset.data.ChannelCatalog),'PostChannel');
 }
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
test('filter transition fields validate on their asset, including the referenced curve',async()=>{
 const {assets,effectCatalog}=await project.snapshot();
 if(!effectCatalog.filterTransitions)return;
 const filter=assets.find(asset=>asset.type==='Filter'),doc=await project.read(filter.path);
 const curve={$ref:{DocumentId:'Shared/CurveAssets/Bezier/Linear.curve',Pointer:''}};
 const data={...filter.data,Blend:{Duration:0.75,Curve:curve},Weight:0.6};
 const saved=await project.save({...doc,text:encode(data)});
 assert.deepEqual(JSON.parse(saved.text),data);
 for(const candidate of [{...data,Weight:1.1},{...data,Blend:{Duration:-1,Curve:curve}},
  {...data,Blend:{Duration:0.75,Curve:{$ref:{DocumentId:filter.documentId,Pointer:''}}}}]){
  await assert.rejects(()=>project.save({...saved,text:encode(candidate)}));
 }
 await project.save({...saved,text:doc.text});
});
test('None stays mounted and accepts transition edits while fixing weight and outputs',async()=>{
 const snapshot=await project.snapshot(),id=snapshot.effectCatalog.noneFilterId;
 const none=id&&snapshot.assets.find(asset=>asset.documentId===id);
 if(!none)return;
 const doc=await project.read(none.path),manifest=await project.read(root),data=JSON.parse(manifest.text);
 const draft={...none.data,Blend:{...none.data.Blend,Duration:0.45}};
 const saved=await project.save({...doc,text:encode(draft)});
 assert.deepEqual(JSON.parse(saved.text),draft);
 for(const invalid of [{...draft,Weight:.5},{...draft,Outputs:{[exposureKey]:1}}]){
  await assert.rejects(()=>project.save({...saved,text:encode(invalid)}),/None\.filter/);
 }
 const filter=data.Processors.Filter;
 filter.CurrentAssetKey={$ref:{DocumentId:id,Pointer:''}};
 filter.WeightOverride=.5;
 await assert.rejects(()=>project.save({...manifest,text:encode(data)}),/None\.filter/);
 delete filter.WeightOverride;
 delete filter.CurrentAssetKey;
 filter.Assets=filter.Assets.filter(({Asset})=>Asset.$ref.DocumentId!==id);
 await assert.rejects(()=>project.save({...manifest,text:encode(data)}),/必须挂载 None\.filter/);
 const revision=(await project.snapshot()).snapshotRevision;
 await assert.rejects(()=>project.mutate({kind:'delete',sourcePath:none.path,sourceRevision:saved.revision,snapshotRevision:revision}),/固定滤镜/);
 await assert.rejects(()=>project.mutate({kind:'move',sourcePath:none.path,path:none.path.replace('None.filter','Other.filter'),
  sourceRevision:saved.revision,snapshotRevision:revision}),/固定滤镜/);
 await project.save({...saved,text:doc.text});
});
test('the shared catalog declares every native channel exactly once',async()=>{
 const doc=await project.read(postChannel),catalog=JSON.parse(doc.text);
 const {postProcessing}=(await project.snapshot()).effectCatalog;
 assert.equal(catalog.SchemaVersion,2);
 assert.equal(catalog.Sections.Basic.Order,1);
 assert.equal(catalog.Sections.Basic.DisName,'基础配置');
 for(const section of Object.values(catalog.Sections)){
  assert.equal(typeof section.DisName,'string');
  assert.ok(!Object.hasOwn(section,'Label'));
  for(const channel of Object.values(section.Channels??{})){
   assert.deepEqual(Object.keys(channel).sort(),['Default','Description','DisName','Order']);
   assert.equal(typeof channel.Description,'string');
   assert.equal(typeof channel.DisName,'string');
  }
 }
 assert.ok(!Object.hasOwn(catalog.Sections.Basic,'Channels'));
 assert.deepEqual(Object.values(catalog.Sections).filter(s=>s.Type!=='MPC').flatMap(s=>Object.keys(s.Channels||{})).sort(),
  postProcessing.map(({name})=>name).sort());
 const reject=async(change,message)=>{
  const candidate=structuredClone(catalog);
  change(candidate);
  await assert.rejects(()=>project.save({...doc,text:encode(candidate)}),message);
 };
 await reject(value=>{value.SchemaVersion=1;},/SchemaVersion/);
 await reject(value=>{delete value.Sections;},/Sections/);
 await reject(value=>{value.Sections=[];},/Sections/);
 await reject(({Sections})=>{delete Sections.Basic;},/Basic/);
 await reject(({Sections})=>{Sections.Basic.Channels={};},/Channels/);
 await reject(({Sections})=>{Sections.Bloom.Group='Bloom';},/Group/);
 await reject(({Sections})=>{Sections.DepthOfField.Channels.FocusDistance.Name='FocusDistance';},/Name/);
 await reject(({Sections})=>{Sections.Bloom.Channels=[];},/Channels/);
 await reject(({Sections})=>{Sections.Bloom.Order='1';},/Order/);
 await reject(({Sections})=>{Sections.Bloom.Channels.BloomIntensity.Order=false;},/Order/);
 await reject(({Sections})=>{Sections.Bloom.Channels.FocusDistance={};},/重复.*通道/);
 await reject(({Sections})=>{delete Sections.DepthOfField.Channels.FocusDistance;},/缺少/);
 await reject(({Sections})=>{Sections.DepthOfField.Channels.FocusDistance.Description=2;},/Description/);
 await reject(({Sections})=>{Sections.DepthOfField.Channels.FocusDistance.DisName={zh:'错误'};},/DisName/);
 await reject(({Sections})=>{Sections.DepthOfField.Channels.FocusDistance.Summary='旧摘要';},/Summary/);
 await reject(({Sections})=>{Sections.DepthOfField.Label='旧分组名';},/Label/);
 await reject(({Sections})=>{Sections.DepthOfField.Channels.FocusDistance.Default='0';},/Default/);
 await reject(({Sections})=>{Sections.DepthOfField.Channels.FStop.Default=0;},/Default/);
 await reject(({Sections})=>{Sections.ExposureMoved=Sections.Exposure;delete Sections.Exposure;},/Exposure\.ExposureCompensation|Exposure\./);
});
test('group and channel order is numeric, optional, independent of serialization and stable on ties',async()=>{
 const {postChannels,postSections}=await import('../src/postChannelCatalog.mjs');
 const data={SchemaVersion:2,Sections:{
  Zed:{},Beta:{Order:2},Alpha:{Order:2},Basic:{},Blur:{Type:'MPC',Order:-1,Channels:{
   Z:{},TieB:{Order:10},Start:{Order:0},B:{},TieA:{Order:10},Middle:{Order:1.25}
  }}
 }};
 const check=()=>{
  const sections=postSections(data);
  assert.deepEqual(sections.map(s=>s.Group),['Blur','Alpha','Beta','Basic','Zed']);
  assert.deepEqual(postChannels(sections,[]).map(c=>c.name),['Start','Middle','TieA','TieB','B','Z']);
 };
 check();
 data.Sections=Object.fromEntries(Object.entries(data.Sections).reverse());
 data.Sections.Blur.Channels=Object.fromEntries(Object.entries(data.Sections.Blur.Channels).reverse());
 check();
 const legacy={SchemaVersion:1,Sections:[{Group:'X',Type:'MPC',Channels:[{Name:'Z'},{Name:'A'}]}]};
 assert.deepEqual(postChannels(postSections(legacy),[]).map(c=>c.key),['X.Z','X.A']);
});
test('catalog defaults and MPC names survive editor projection and Lua validation',async()=>{
 const {postChannels,postSections}=await import('../src/postChannelCatalog.mjs');
 const {assets,effectCatalog}=await project.getSnapshot();
 const catalog=structuredClone(assets.find(asset=>asset.path===postChannel).data);
 const channels=()=>postChannels(postSections(catalog),effectCatalog.postProcessing);
 const find=key=>channels().find(channel=>channel.key===key);
 assert.ok(Object.values(catalog.Sections).every(section=>Number.isFinite(section.Order)&&!Object.hasOwn(section,'Group')
  &&Object.values(section.Channels||{}).every(c=>Number.isFinite(c.Order)&&Number.isFinite(c.Default)&&!Object.hasOwn(c,'Name'))));
 assert.ok(!Object.hasOwn(catalog,'MPCPath'));
 assert.equal(catalog.Sections.FocusBlur.MPCPath,'/Game/Materials/Effect/PostprocessingExpansion/Shared/MPC_PP_Global.MPC_PP_Global');
 assert.equal(find('Bloom.BloomIntensity').default,0.675);
 assert.equal(find('DepthOfField.FocusDistance').default,0);
 assert.equal(find(exposureKey).default,1);
 assert.equal(find('Vignette.VignetteIntensity').default,0.4);
 const mpc=find('FocusBlur.Strength');
 assert.equal(mpc.native,'FocusBlur_Strength');
 assert.equal(mpc.default,0);
 assert.ok(labels.matchesPostChannel(mpc,'focusblur_strength'));
 const filter=assets.find(a=>a.path.endsWith('/Warm.filter'));
 const effect=assets.find(a=>a.path===postEffect);
 const row=effect.data.Outputs[exposureKey];
 const validate=async value=>(await project.validate({[postChannel]:encode(value),
  [filter.path]:encode({...filter.data,Outputs:{[mpc.key]:-2.5}}),
  [postEffect]:encode({...effect.data,Outputs:{[mpc.key]:{...row,bWrite:true}}})})).issues;
 assert.deepEqual(await validate(catalog),[]);
 const reject=async(change,pattern)=>{
  const data=structuredClone(catalog);
  change(data,data.Sections.FocusBlur);
  assert.match((await validate(data)).map(i=>i.message).join('\n'),pattern);
 };
 const path=catalog.Sections.FocusBlur.MPCPath;
 await reject(data=>data.MPCPath=path,/MPCPath/);
 await reject(data=>data.Sections.Basic.MPCPath=path,/MPCPath/);
 await reject(data=>data.Sections.Bloom.MPCPath=path,/MPCPath/);
 await reject((_,group)=>delete group.MPCPath,/FocusBlur\.MPCPath/);
 await reject((_,group)=>group.MPCPath='/Game/Shared/Folder',/FocusBlur\.MPCPath/);
 await reject(data=>data.Sections.focusblur={Type:'MPC',MPCPath:path.toUpperCase().replace('/GAME/','/Game/'),Channels:{strength:{}}},/重复声明 MPC/);
 const separate=structuredClone(catalog);
 separate.Sections.focusblur={Type:'MPC',MPCPath:'/Game/Other.Other',Channels:{strength:{}}};
 assert.deepEqual(await validate(separate),[]);
 await reject((_,group)=>group.Type='MPC2',/Type/);
 await reject((_,group)=>group.Channels.Strength.Default=false,/Default/);
 await reject((_,group)=>group.Channels.strength={},/重复声明 MPC/);
 await reject(({Sections})=>{Sections.Moved=Sections.FocusBlur;delete Sections.FocusBlur;},/FocusBlur.Strength/);
 await reject((_,group)=>group.Channels['Bad.Name']={},/标识符/);
 await reject(({Sections})=>Sections['Bad.Group']={Channels:{}},/标识符/);
 delete catalog.Sections.Basic.Order;
 catalog.Sections.FocusBlur.Order=0;
 catalog.Sections.Other={Type:'MPC',MPCPath:path,Order:0,Channels:{Strength:{Default:0.25}}};
 assert.equal(find('Other.Strength').native,'Other_Strength');
 assert.equal(find('Other.Strength').default,0.25);
 assert.deepEqual(await validate(catalog),[]);
});
test('effects and filters require their shared catalog and qualified keys, and accept sparse outputs',async()=>{
 const filter='Assets/PostProcessingSystem/Filter/Warm.filter';
 for(const file of [postEffect,filter]){
  const doc=await project.read(file),asset=JSON.parse(doc.text);
  const [key,row]=Object.entries(asset.Outputs)[0],short=key.split('.')[1];
  const data={...asset,Outputs:{}};
  const saved=await project.save({...doc,text:encode(data)});
  assert.deepEqual(JSON.parse(saved.text),data);
  const reject=(change,message)=>assert.rejects(()=>project.save({...saved,text:encode({...data,...change})}),message);
  await reject({SchemaVersion:asset.SchemaVersion-1},/版本|SchemaVersion/);
  await reject({ChannelCatalog:undefined},/ChannelCatalog/);
  await reject({ChannelCatalog:{$ref:{DocumentId:root.slice(7),Pointer:''}}},/ChannelCatalog/);
  await reject({Outputs:{[short]:row}},/Framework\.channel/);
  await reject({Outputs:{['WrongGroup.'+short]:row}},/Framework\.channel/);
  if(file===postEffect)for(const field of ['Sections','Events','Mode','Priority','BlendIn','BlendOut'])await reject({[field]:1},new RegExp(field));
  await project.save({...saved,text:doc.text});
 }
});
test('new numeric post effect retains private mappings on inactive channels',async()=>{
 const doc=await project.read(postEffect),asset=JSON.parse(doc.text);
 assert.equal(asset.SchemaVersion,4);
 const source={Branch:'CameraViewpoint',Filter:'CurrentViewpoint',Interface:'GetSpeedValue',Params:{Mode:{Value:'Horizontal',Order:1}}};
 const {privateEffectCurve}=await import('../src/effectChannels.mjs');
 asset.Outputs={[exposureKey]:{bWrite:true,Description:'说明留在效果资产',Bindings:[
  {Source:source,Domain:'[0,700]',Range:'[0,2]',Curve:privateEffectCurve()},
  {Source:{...source,Filter:'#2'},Domain:'(200,900]',Range:'[-1,1]',Curve:{ParentType:'LinearPolyline',Points:[{X:0,Y:0},{X:.5,Y:.8},{X:1,Y:1}]}}
 ]},
  'Bloom.BloomIntensity':{bWrite:false,Source:{...source,Filter:'#2'},Domain:'[0,900]',Range:'[0,4]',Curve:privateEffectCurve()}};
 const legacy=structuredClone(asset);
 legacy.Outputs[exposureKey].Bindings[0].Source.Params=['Horizontal'];
 const saved=await project.save({...doc,text:encode(legacy)});
 assert.deepEqual(JSON.parse(saved.text),asset);
 asset.Outputs[exposureKey].Bindings[1].Curve={$ref:{DocumentId:'Shared/CurveAssets/Bezier/Linear.curve',Pointer:''}};
 await assert.rejects(()=>project.save({...saved,text:encode(asset)}));
 await project.save({...saved,text:doc.text});
});
test('filter rename preserves root mounts and selected document identity in one transaction',async()=>{
 const before=await project.read('Assets/PostProcessingSystem/Framework.postProcessing');const source='Assets/PostProcessingSystem/Filter/Natural.filter',destination='Assets/PostProcessingSystem/Filter/NaturalRenamed.filter',s=await project.snapshot();
 await project.mutate({kind:'move',sourcePath:source,path:destination,sourceRevision:(await project.read(source)).revision,snapshotRevision:s.snapshotRevision});
 const root=JSON.parse((await project.read('Assets/PostProcessingSystem/Framework.postProcessing')).text);assert.deepEqual(root,JSON.parse(before.text));assert.ok(root.Processors.Filter.Assets.some(m=>m.Asset.$ref.DocumentId===root.Processors.Filter.CurrentAssetKey.$ref.DocumentId));assert.deepEqual((await project.validate()).issues,[]);
 await project.mutate({kind:'move',sourcePath:destination,path:source,sourceRevision:(await project.read(destination)).revision,snapshotRevision:(await project.snapshot()).snapshotRevision});
});
test('filter creation and deletion update the root mount without generated plans',async()=>{
 const blank='Assets/PostProcessingSystem/Filter/NewChannelFilter.filter';
 await project.mutate({kind:'create-asset',type:'Filter',path:blank,snapshotRevision:(await project.snapshot()).snapshotRevision});
 const newFilter=JSON.parse((await project.read(blank)).text);
 assert.deepEqual(newFilter.ChannelCatalog,{$ref:{DocumentId:postChannel.slice(7),Pointer:''}});
 assert.deepEqual(newFilter.Outputs,{});
 await project.mutate({kind:'delete',sourcePath:blank,sourceRevision:(await project.read(blank)).revision,snapshotRevision:(await project.snapshot()).snapshotRevision});
 const destination='Assets/PostProcessingSystem/Filter/Copied.filter';await project.mutate({kind:'copy',sourcePath:'Assets/PostProcessingSystem/Filter/Warm.filter',path:destination,snapshotRevision:(await project.snapshot()).snapshotRevision});assert.deepEqual((await project.validate()).issues,[]);
 await project.mutate({kind:'delete',sourcePath:destination,sourceRevision:(await project.read(destination)).revision,snapshotRevision:(await project.snapshot()).snapshotRevision});assert.equal((await project.snapshot()).files.some(f=>f.path.endsWith('.postProcessingPlan')),false);
});
test('the shared postprocessing catalog provides bilingual text and search by native or qualified name',async()=>{
 const {postChannels,postSections}=await import('../src/postChannelCatalog.mjs');
 const channels=postChannels(postSections(JSON.parse((await project.read(postChannel)).text)),(await project.snapshot()).effectCatalog.postProcessing);
 const {postChannelHelp,postChannelSummary}=await import('../src/postChannelHelp.mjs');
 for(const c of channels){
  assert.match(labels.postChannelLabel(c,'zh'),/[\u3400-\u9fff]/,c.name);
  assert.doesNotMatch(labels.postChannelLabel(c,'en'),/[\u3400-\u9fff]/,c.name);
  assert.equal(labels.matchesPostChannel(c,c.native),true);
  assert.equal(labels.matchesPostChannel(c,c.key),true);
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

test('the post effect stays uniquely mounted at its canonical path',async()=>{
 const snapshot=await project.snapshot(),doc=await project.read(root),effect=await project.read(postEffect);
 assert.deepEqual(snapshot.assets.filter(asset=>asset.type==='PostEffect').map(asset=>asset.path),[postEffect]);
 const manifest=JSON.parse(doc.text),[mount]=manifest.Processors.Effects.Assets;
 for(const Assets of [[],[mount,mount],[manifest.Processors.Filter.Assets[0]]]){
  const candidate=structuredClone(manifest);candidate.Processors.Effects.Assets=Assets;
  await assert.rejects(()=>project.save({...doc,text:encode(candidate)}));
 }
 const rig=snapshot.assets.find(asset=>asset.type==='Rig'&&asset.path.endsWith('/Dash/Dash.rig'));
 const rigData={...rig.data,SchemaVersion:1,Processors:{...rig.data.Processors,Effects:[mount.Asset]}};
 const invalidRig=await project.validate({[rig.path]:encode(rigData)});
 assert.ok(invalidRig.issues.some(issue=>issue.message.includes(rig.documentId)&&issue.message.includes('玩法相机效果资产')));
 const destination='Assets/PostProcessingSystem/Extra.effect';
 for(const kind of ['copy','move','delete'])await assert.rejects(()=>project.mutate({kind,path:destination,sourcePath:postEffect,sourceRevision:effect.revision,snapshotRevision:snapshot.snapshotRevision}),/固定的效果资产/);
 await assert.rejects(()=>project.mutate({kind:'create-asset',type:'Effect',path:destination,snapshotRevision:snapshot.snapshotRevision}));
 const index=structuredClone(snapshot.documentIndex);
 index.Documents.find(entry=>entry.Path==='PostProcessingSystem/EffectAssets/PostProcessing.effect').Path='PostProcessingSystem/Extra.effect';
 const renamed=await project.validate({'Assets/Documents.index.json':encode(index),[postEffect]:null,[destination]:effect.text});
 assert.ok(renamed.issues.some(issue=>issue.path===destination));
 assert.equal((await project.read(root)).text,doc.text);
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

 const options={curveId:'Shared/CurveAssets/Bezier/EaseInOut.curve'};
 await mutate({kind:'create-asset',type:'MapInput',path:map,options});
 await mutate({kind:'create-asset',type:'AreaInput',path:area,options});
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
