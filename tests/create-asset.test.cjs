const test=require('node:test');
const assert=require('node:assert/strict');
const {fixture}=require('./framework-fixture.cjs');
const {standardAsset,rigDocuments}=require('../electron/create-asset.cjs');
const {registerChanges}=require('../electron/manifest.cjs');
const {extensions}=require('../electron/asset-protocol.cjs');
const {encode}=require('../electron/project.cjs');

test('standard documents and rig companions pass workspace Lua validation without copying existing assets',async t=>{
  const project=await fixture();
  t.after(()=>project.close());
  const snapshot=await project.getSnapshot(),entries=[];
  const dependencies=snapshot.assets.filter(a=>['Curve','Pipeline','TransitionInput','PostChannel'].includes(a.type));
  const creationSnapshot={...snapshot,assets:dependencies};
  const base='Assets/GameplayCameraSystem/Created/';
  for(const type of ['Input','InputBlend','Range','Smooth','Sensitivity','Occlusion','Value','Filter','Pipeline']){
    const options={imcName:'CameraFramework',performanceType:'PERFORMANCE_PLAYER',space:'Action'};
    const asset=standardAsset(type,'Clean',creationSnapshot,options);
    const directory=type==='Filter'?'Assets/PostProcessingSystem/Filter/':base;
    entries.push([directory+'Clean'+extensions[type],encode(asset)]);
    if(type==='InputBlend')assert.deepEqual(asset.Rows,[]);
    if(type==='Filter'){
      assert.deepEqual(asset.Outputs,{});
      assert.equal(asset.ChannelCatalog.$ref.DocumentId,dependencies.find(a=>a.type==='PostChannel').documentId);
    }
    if(['Input','Range','Smooth','Sensitivity','Value'].includes(type))
      assert.ok(Object.values(asset.Channels).every(channel=>channel.bEnabled===false));
  }
  const transitions=dependencies.filter(a=>a.type==='TransitionInput'&&a.path.includes('/RoamCamera/'));
  for(const space of ['Action','Battle','Idle','Interactive','Preview','Roam']){
    const pipeline=dependencies.find(a=>a.type==='Pipeline'&&a.data.SpaceType===space);
    const file='Assets/GameplayCameraSystem/CameraAssets/'+space+'Camera/Clean/Clean.rig';
    const documents=rigDocuments(file,'Clean',creationSnapshot,{pipelineId:pipeline.documentId,space,
      enterId:transitions.find(a=>a.path.includes('_Enter.')).documentId,exitId:transitions.find(a=>a.path.includes('_Exit.')).documentId});
    const rig=documents.get(file);
    assert.equal(rig.Sections[0].Name,'基础配置');
    assert.ok(rig.Sections[0].Fields.includes('Events'));
    assert.deepEqual(rig.Sections.find(s=>s.Name==='管线').Fields,['Pipelines']);
    assert.ok(rig.Sections.every(s=>!Object.hasOwn(s,'Processor')));
    const sections=rig.Sections.map(s=>s.Name);
    assert.equal(new Set(sections).size,sections.length);
    assert.equal(sections.includes('用户输入'),space!=='Roam');
    assert.equal(sections.includes('进入过渡虚拟输入'),space!=='Idle');
    assert.equal(sections.includes('变化过渡虚拟输入'),!['Idle','Roam'].includes(space));
    assert.equal(sections.includes('遮挡'),Object.hasOwn(rig.Processors,'Occlusion'));
    assert.equal(rig.Events,undefined);
    assert.deepEqual(rig.Processors.Input.Assets,[]);
    assert.equal(rig.Pipelines[0].$ref.DocumentId,pipeline.documentId);
    for(const [path,asset] of documents)entries.push([path,encode(asset)]);
  }
  await registerChanges(project,entries,snapshot);
  assert.deepEqual((await project.validate(Object.fromEntries(entries))).issues,[]);
});

test('rig section declarations and nested mounts are checked by the workspace Lua validator',async t=>{
  const project=await fixture();
  t.after(()=>project.close());
  const snapshot=await project.getSnapshot();
  const dash=snapshot.assets.find(a=>a.path.endsWith('/Dash/Dash.rig'));
  const groups=dash.data.Sections;
  const custom=[{Name:'基础配置'},{Name:'镜头说明'},
    {Name:'进入与事件',Fields:['Processors.Input.Enter','Events']},
    ...groups.slice(1).filter(s=>!s.Fields.includes('Processors.Input.Enter')).reverse()];
  const doc=await project.read(dash.path);
  await project.save({...doc,text:encode({...dash.data,Sections:custom})});
  assert.deepEqual(JSON.parse((await project.read(dash.path)).text).Sections,custom);
  for(const [sections,expected] of [
    [undefined,/Sections.*基础配置/], [[],/Sections.*基础配置/], [[...groups.slice(1),groups[0]],/Sections.*基础配置/],
    [[...groups,groups[0]],/重复归属名 基础配置/], [[...groups,{Name:' '}],/Name.*非空/],
    [[...groups,{Name:'额外',Processor:'Input'}],/Processor/],
    [[...groups,{Name:'额外',Fields:['Processors.Input.Missing']}],/未知装置字段/],
    [[...groups,{Name:'额外',Fields:['Events.Enter']}],/重复归属/],
    [[...groups,{Name:'额外',Fields:[{Path:'Processors.Input.Assets',ReferencedField:'Unknown'}]}],/引用目标字段无效/],
    [groups.filter(s=>s.Name!=='管线'),/缺少已挂载字段 Pipelines/],
    [groups.filter(s=>s.Name!=='用户输入灵敏度'),/缺少已挂载字段 Processors.Input.Assets -> SensitivityAssets/],
    [[{Name:'基础配置'},...groups.slice(1)],/缺少配置字段 Events/]
  ]){
    const candidate=await project.read(dash.path);
    await assert.rejects(project.save({...candidate,text:encode({...dash.data,Sections:sections})}),expected);
    assert.equal((await project.read(dash.path)).text,candidate.text);
  }
  const sequence=snapshot.assets.find(a=>a.path.endsWith('/Sequence/Sequence.rig'));
  assert.deepEqual(sequence.data.Ranges,[]);
  const filtered=sequence.data.Sections.filter(s=>s.Name!=='范围');
  await project.save({...await project.read(sequence.path),text:encode({...sequence.data,Sections:filtered})});
});
