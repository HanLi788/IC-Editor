const {test,before}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {fixture,readReference}=require('./framework-fixture.cjs'),{encode}=require('../electron/project.cjs');let project;
before(async()=>{project=await fixture();});
const base='Assets/GameplayCameraSystem/CameraAssets/InteractiveCamera/Dialogue/',focus=base+'InputAssets/Dialogue_Enter.transitionInput',unfocus=base+'InputAssets/Dialogue_Exit.transitionInput';
const saveInvalid=async(doc,data)=>{await assert.rejects(()=>project.save({...doc,text:encode(data)}));assert.equal((await project.read(doc.path)).text,doc.text);};

test('Enter and Exit both expose exact typed transitionValue targets',async()=>{
 const snapshot=await project.snapshot(),f=snapshot.assets.find(a=>a.path===focus),u=snapshot.assets.find(a=>a.path===unfocus);
 assert.ok(f.data.ValueAssets.length);assert.ok(f.refs.every(r=>r.type==='Value'));assert.ok(u.data.ValueAssets.length);assert.ok(!Object.hasOwn(u.data,'DefaultValueAsset'));assert.ok(u.refs.every(r=>r.type==='Value'));assert.deepEqual((await project.validate()).issues,[]);
 const doc=await project.read(focus),bad=JSON.parse(doc.text);bad.ValueAssets[0]='Shared/CurveAssets/Bezier/Linear.curve';await saveInvalid(doc,bad);
});

test('Enter requires unique targets, forbids defaults and rejects the old keyed target protocol',async()=>{
 const doc=await project.read(focus),original=JSON.parse(doc.text),defaultKey=JSON.parse((await project.read(unfocus)).text).ValueAssets[0];
 for(const change of [d=>d.ValueAssets=[],d=>d.ValueAssets=[d.ValueAssets[0],d.ValueAssets[0]],d=>d.ValueAssets=[{Id:10001,Path:d.ValueAssets[0]}],d=>d.DefaultValueAsset=defaultKey]){const data=structuredClone(original);change(data);await saveInvalid(doc,data);}
});

test('Exit requires exact performance targets and rejects default fields and empty lists',async()=>{
 const doc=await project.read(unfocus),data=JSON.parse(doc.text);
 await saveInvalid(doc,{...data,DefaultValueAsset:data.ValueAssets[0]});
 await saveInvalid(doc,{...data,ValueAssets:[]});
 const target=await readReference(project,data.ValueAssets[0]),raw=JSON.parse(target.text),missing={...raw};delete missing.PerformanceType;
 await saveInvalid(target,missing);
 assert.deepEqual((await project.validate()).issues,[]);
});

test('transition enable is a mandatory boolean and false remains an explicit saved value',async()=>{
 const doc=await readReference(project,JSON.parse((await project.read(focus)).text).ValueAssets[0]),data=JSON.parse(doc.text);
 for(const value of [undefined,null,0,1,'false']){
  const candidate={...data,bEnabled:value};if(value===undefined)delete candidate.bEnabled;
  await saveInvalid(doc,candidate);
 }
 const saved=await project.save({...doc,text:encode({...data,bEnabled:false})});
 assert.equal(JSON.parse(saved.text).bEnabled,false);
 await project.save({...saved,text:doc.text});
});

test('creating a transition value explicitly enables it while copying preserves its disabled state',async()=>{
 const source=await readReference(project,JSON.parse((await project.read(focus)).text).ValueAssets[0]);
 const disabled=await project.save({...source,text:encode({...JSON.parse(source.text),bEnabled:false})});
 for(const [kind,name,expected] of [['create-asset','New_Enabled',true],['copy','Copy_Disabled',false]]){
  const file=base+'ValueAssets/Focus/'+name+'.transitionValue';
  await project.mutate({kind,type:'Value',...(kind==='copy'?{sourcePath:source.path}:{options:{performanceType:'PERFORMANCE_PLAYER'}}),path:file,snapshotRevision:(await project.snapshot()).snapshotRevision});
  assert.equal(JSON.parse((await project.read(file)).text).bEnabled,expected);
 }
 await project.save({...disabled,text:source.text});
});

test('structured performance identities reject invalid bases, numeric codes, null and old strings',async()=>{
 const input=JSON.parse((await project.read(focus)).text),doc=await readReference(project,input.ValueAssets[0]),value=JSON.parse(doc.text);
 for(const performance of ['PERFORMANCE_NPC_10001',[],{}, {BaseName:'NPC'}, {BaseName:'PERFORMANCE_NPC',CodeName:10001},{BaseName:'PERFORMANCE_NPC',CodeName:null},{BaseName:'PERFORMANCE_NPC',CodeName:''},{BaseName:'PERFORMANCE_NPC',CodeName:' '},{BaseName:'PERFORMANCE_NPC',Extra:true}])await saveInvalid(doc,{...value,PerformanceType:performance});
});

test('identity uniqueness compares the exact pair and preserves leading zeros',async()=>{
 const targets=JSON.parse((await project.read(focus)).text).ValueAssets,first=await readReference(project,targets[0]),second=await readReference(project,targets[1]),a=JSON.parse(first.text),b=JSON.parse(second.text);
 await saveInvalid(second,{...b,PerformanceType:a.PerformanceType});
 const changed={...a,PerformanceType:{...a.PerformanceType,CodeName:'010001'}};const saved=await project.save({...first,text:encode(changed)});assert.equal(JSON.parse(saved.text).PerformanceType.CodeName,'010001');assert.deepEqual((await project.validate()).issues,[]);await project.save({...saved,text:first.text});
});

test('performance code strings are literals during validation and transactional asset moves',async()=>{
 const targetKey=JSON.parse((await project.read(focus)).text).ValueAssets[0],doc=await readReference(project,targetKey),value=JSON.parse(doc.text),literal='Shared/CurveAssets/Bezier/Linear.curve';
 const saved=await project.save({...doc,text:encode({...value,PerformanceType:{...value.PerformanceType,CodeName:literal}})});
 const source='Assets/'+literal,destination='Assets/Shared/CurveAssets/Bezier/LiteralTest.curve';
 const move=async(from,to)=>project.mutate({kind:'move',sourcePath:from,path:to,sourceRevision:(await project.read(from)).revision,snapshotRevision:(await project.snapshot()).snapshotRevision});
 await move(source,destination);assert.equal(JSON.parse((await project.read(doc.path)).text).PerformanceType.CodeName,literal);assert.deepEqual((await project.validate()).issues,[]);await move(destination,source);await project.save({...await project.read(doc.path),text:doc.text});
});

test('transition values have thirteen channels; value edits leave their mounting input unchanged',async()=>{
 const input=await project.read('Assets/GameplayCameraSystem/CameraAssets/ActionCamera/Dash/InputAssets/Dash_Enter.transitionInput'),target=await readReference(project,JSON.parse(input.text).ValueAssets[0]),data=JSON.parse(target.text);assert.equal(Object.keys(data.Channels).length,13);
 const bad=structuredClone(data);bad.Channels.FOV.bEnabled=false;bad.Channels.FOV.Value=180;await saveInvalid(target,bad);
 data.Channels.Distance.Value+=10;const saved=await project.save({...target,text:encode(data)});assert.equal((await project.read(input.path)).text,input.text);await project.save({...saved,text:target.text});
});

test('inverse value assets round-trip with world pose channels and enforce their authoring contract',async()=>{
 const {changePoseMode}=await import('../src/valueChannels.mjs');
 const doc=await readReference(project,JSON.parse((await project.read(focus)).text).ValueAssets[0]);
 const original=JSON.parse(doc.text),inverse=changePoseMode(original,'Inverse');
 const saved=await project.save({...doc,text:encode(inverse)});
 assert.deepEqual(JSON.parse(saved.text),inverse);
 assert.deepEqual((await project.validate()).issues,[]);
 for(const edit of [
  d=>d.PoseMode='Other',d=>delete d.Channels.CameraLoc,
  d=>d.Channels.AnchorLocOffset=original.Channels.AnchorLocOffset,
  d=>d.Channels.Distance=original.Channels.Distance,
  d=>d.Channels.CameraLoc.Value=[1,2],d=>d.Channels.CameraLoc.Reference='CurrentViewpoint|default|Viewpoint',
  d=>d.Channels.RotationRoll.Reference='IdleCurrent'
 ]){
  const candidate=structuredClone(inverse);edit(candidate);await saveInvalid(saved,candidate);
 }
 const forward=changePoseMode(inverse,'Forward');
 assert.equal(forward.Channels.CameraLoc,undefined);
 const back=await project.save({...saved,text:encode(forward)});
 await project.save({...back,text:doc.text});
});
test('old switch asset suffixes are diagnosed rather than silently ignored',async()=>{
 for(const suffix of ['.switchViewpointInput','.switchViewpointValue']){
  const relative='Assets/GameplayCameraSystem/Old'+suffix,file=path.join(project.root,relative);await fs.writeFile(file,encode({SchemaVersion:1,Name:'Old'}));
  try{assert.ok((await project.snapshot()).issues.some(i=>i.path===relative&&i.message.includes('已移除')));assert.ok((await project.validate()).issues.some(i=>i.path===relative));}finally{await fs.unlink(file);}
 }
});
