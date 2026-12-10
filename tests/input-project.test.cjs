const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {fixture} = require('./framework-fixture.cjs');
const {InputProject} = require('../electron/input-project.cjs');

test('input asset copies, mounts, stable moves and validated offline saves', async t => {
  const camera = await fixture();
  camera.close();
  const project = await InputProject.open(camera.workspaceRoot,camera.storage,camera.runtime);
  t.after(()=>project.close());
  assert.deepEqual((await project.warmup()).issues,[]);
  const get = file => project.current.assets.find(a=>a.path===file);
  const mutate = (kind,file,source,extra={}) => project.mutate({kind,path:file,sourcePath:source,
    snapshotRevision:project.current.snapshotRevision,sourceRevision:get(source)?.revision,...extra});
  const save = (file,data) => project.saveMany([{path:file,revision:get(file).revision,text:JSON.stringify(data)}]);

  const folder=type=>path.join(project.root,'Assets',type);
  const create=(type,directory,options={})=>project.mutate({kind:'create-asset',type,directory,name:'FromScratch',options,snapshotRevision:project.current.snapshotRevision});
  await assert.rejects(create('Mapping',path.dirname(project.workspaceRoot),{signal:'SpaceBar'}),/当前目录脱离工作区，请重新选择/);
  await assert.rejects(create('Mapping',folder('IMC'),{signal:'SpaceBar'}),/Assets\/Mapping/);
  await assert.rejects(create('Mapping',folder('Mapping')),/请选择主按键/);
  const fresh=await create('Mapping',folder('Mapping'),{signal:'SpaceBar'});
  assert.equal(get(fresh.path).data.KeyName,'[]+[SpaceBar]');
  assert.equal(get(fresh.path).data.Description,'FromScratch');
  assert.equal(get(fresh.path).data.GestureMeta.Tap.bEnabled,false);
  const context=await create('IMC',folder('IMC'));
  assert.deepEqual(get(context.path).data.Mappings,{});
  const imc='Assets/IMC/TestContext.imc';
  const original=get('Assets/IMC/CameraFramework.imc');
  await mutate('copy',imc,original.path);
  const copy=get(imc);
  assert.deepEqual(Object.keys(copy.data.Mappings),Object.keys(original.data.Mappings));
  const id=copy.data.Mappings.LookTurn.$ref.DocumentId;
  assert.notEqual(id,original.data.Mappings.LookTurn.$ref.DocumentId);
  const mapped=get('Assets/'+id);
  assert.deepEqual(mapped.data,get('Assets/'+original.data.Mappings.LookTurn.$ref.DocumentId).data);
  const moved='Assets/Mapping/TestContext/Renamed.mapping';
  await mutate('move',moved,mapped.path);
  assert.equal(get(moved).documentId,id);
  await assert.rejects(mutate('delete',moved,moved),/仍被引用/);
  const data=get(moved).data, before=(await project.read(moved)).text;
  await assert.rejects(save(moved,{...data,OutputMode:'Invalid'}));
  await assert.rejects(save(moved,{...data,KeyName:'[]+[UnknownSignalForTest]'}),/UnknownSignalForTest/);
  await assert.rejects(project.saveMany([{path:moved,revision:'stale',text:before}]),/外部修改/);
  assert.equal((await project.read(moved)).text,before);

  await assert.rejects(mutate('create-curve','Assets/Shared/TestResponse.curve'));
  await assert.rejects(save(moved,{...data,ResponseMeta:{bEnabled:false}}));
  await save(imc,{...copy.data,Mappings:{}});
  await mutate('delete',moved,moved);
  await mutate('delete',imc,imc);
  assert.equal(get(imc),undefined);
  assert.ok(!Object.hasOwn(get('Assets/System.Input').data.IMCs,'TestContext'));
  const wal=path.join(project.root,'Assets/Editor.wal');
  await fs.appendFile(wal,'\n{}\n{}\n');
  await assert.rejects(save(original.path,original.data),/日志/);
});

test('mapping ownership follows indexed paths and only explicit mounts load', async t => {
  const camera=await fixture();
  camera.close();
  const project=await InputProject.open(camera.workspaceRoot,camera.storage,camera.runtime);
  t.after(()=>project.close());
  const ownerPath='Assets/IMC/Ownership.imc', directory=path.join(project.root,'Assets/Mapping/Ownership');
  const mutate=request=>project.mutate({...request,snapshotRevision:project.current.snapshotRevision});
  await mutate({kind:'create-asset',type:'IMC',path:ownerPath});
  const create={kind:'create-asset',type:'Mapping',directory,name:'LookUp',options:{signal:'SpaceBar'},mappingMount:{ownerPath}};
  await assert.rejects(mutate({...create,directory:path.dirname(directory)}),/Ownership.imc.*Mapping\/Ownership/);
  await assert.rejects(fs.stat(directory),{code:'ENOENT'});
  const {path:created}=await mutate(create);
  const owner=await project.read(ownerPath), data=JSON.parse(owner.text), ref=data.Mappings.LookUp;
  const game=async()=>JSON.parse((await require('node:util').promisify(require('node:child_process').execFile)(
    camera.runtime,['-e',`local s=require('InputSystem.DocumentStore').New({SourceRoot='InputSystem/Assets',bReadOnly=true}); local d=require('DatabaseSystem.Core.Data'); print(d.Encode(d.Object(s.Layout.Ownership.Mappings)))`],
    {cwd:project.workspaceRoot,windowsHide:true})).stdout);
  assert.equal((await game()).LookUp,ref.$ref.DocumentId);
  const foreign='Assets/Mapping/Character/OwnedElsewhere.mapping';
  await assert.rejects(mutate({kind:'move',sourcePath:created,path:foreign,sourceRevision:(await project.read(created)).revision}),/Ownership.imc.*Mapping\/Character/);
  await project.saveMany([{...owner,text:JSON.stringify({...data,Mappings:{}})}]);
  assert.equal((await game()).LookUp,undefined);
  assert.ok((await fs.stat(path.join(project.root,created))).isFile());
  const manual=created.replace('LookUp.mapping','Manual.mapping');
  const originalText=(await project.read(created)).text;
  await fs.writeFile(path.join(project.root,manual),originalText);
  assert.equal((await game()).Manual,undefined);
  await mutate({kind:'import-mapping',type:'Mapping',path:manual,mappingMount:{ownerPath}});
  assert.equal((await game()).Manual,manual.slice(7));
  assert.equal((await project.read(manual)).text,originalText);
  await mutate({kind:'move',sourcePath:created,path:foreign,sourceRevision:(await project.read(created)).revision});
  const invalid=JSON.stringify({...data,Mappings:{LookUp:ref}});
  const result=await project.validate({[ownerPath]:invalid});
  assert.match(result.issues[0].message,/Ownership.imc.*Mapping\/Character\/OwnedElsewhere.mapping/);
  await fs.writeFile(path.join(project.root,ownerPath),invalid);
  await assert.rejects(game(),/Ownership.imc.*Mapping\/Character\/OwnedElsewhere.mapping/);
});

test('duplicating an IMC row uses its source draft and skips occupied names', async t => {
  const camera = await fixture();
  camera.close();
  const project = await InputProject.open(camera.workspaceRoot,camera.storage,camera.runtime);
  t.after(()=>project.close());
  const owner=await project.read('Assets/IMC/CameraFramework.imc');
  const source=await project.read('Assets/Mapping/CameraFramework/LookTurn.mapping');
  const occupied=path.join(project.root,'Assets/Mapping/CameraFramework/LookTurn_Copy.mapping');
  await fs.writeFile(occupied,'unregistered file');
  const ownerDraft={...owner,text:JSON.stringify({...JSON.parse(owner.text),IMCPriority:42})};
  const sourceDraft={...source,text:JSON.stringify({...JSON.parse(source.text),Description:'Copied from the draft'})};
  const request={owner:ownerDraft,name:'LookTurn',sourcePath:source.path,source:sourceDraft};
  const result=await project.duplicateMapping(request);
  assert.equal(result.name,'LookTurn_Copy_2');
  assert.equal(await fs.readFile(occupied,'utf8'),'unregistered file');
  assert.equal((await project.read(result.path)).text,sourceDraft.text);
  assert.equal((await project.read(source.path)).text,source.text);
  assert.equal((await project.read(owner.path)).text,owner.text);

  const again=await project.duplicateMapping({...request,owner:{...ownerDraft,text:result.text}});
  assert.equal(again.name,'LookTurn_Copy_3');
  const mounts=Object.keys(JSON.parse(again.text).Mappings);
  const at=mounts.indexOf('LookTurn');
  assert.deepEqual(mounts.slice(at,at+3),['LookTurn','LookTurn_Copy_3','LookTurn_Copy_2']);
  await project.saveMany([{...owner,text:again.text}]);
  assert.equal(JSON.parse((await project.read(owner.path)).text).IMCPriority,42);
  assert.deepEqual((await project.validate()).issues,[]);
});

test('live input saves preflight the whole batch and merge only changed Mapping fields', async t => {
  const camera = await fixture();
  camera.close();
  const project = await InputProject.open(camera.workspaceRoot,camera.storage,camera.runtime);
  t.after(()=>project.close());
  await project.setLive(true);
  const jump = await project.read('Assets/Mapping/Character/Jump.mapping');
  const look = await project.read('Assets/Mapping/CameraFramework/LookTurn.mapping');
  const jumpData = JSON.parse(jump.text);
  const lookData = JSON.parse(look.text);
  const write = (doc,data) => ({...doc,saved:doc.text,text:JSON.stringify(data)});
  const queue = path.join(project.root,'Assets/Editor.wal');
  const before = await fs.readFile(queue,'utf8');

  await assert.rejects(project.saveMany([
    write(jump,{...jumpData,KeyName:'[]+[F6]'}),
    write(look,{...lookData,KeyName:'[]+[UnknownSignal]'})
  ]),/UnknownSignal/);
  assert.equal(await fs.readFile(queue,'utf8'),before);
  await assert.rejects(project.saveMany([write(await project.read('Assets/IMC/System.imc'),{})]),/仅接收 Mapping/);

  const request = write(jump,{...jumpData,KeyName:'[]+[F6]'});
  await project.saveMany([request,write(look,{...lookData,Description:'Look turn test'})]);
  const queued = await fs.readFile(queue,'utf8');
  assert.equal(queued.trim().split('\n').length,before.trim().split('\n').length+2);
  await project.saveMany([request]);
  assert.equal(await fs.readFile(queue,'utf8'),queued);
  await assert.rejects(project.saveMany([write(jump,{...jumpData,KeyName:'[]+[F7]'})]),/并发修改/);

  const [merged] = await project.saveMany([write(jump,{...jumpData,Description:'Jump test'})]);
  assert.deepEqual(JSON.parse(merged.text),{...jumpData,KeyName:'[]+[F6]',Description:'Jump test'});
  assert.equal(JSON.parse(await fs.readFile(path.join(project.root,jump.path),'utf8')).KeyName,jumpData.KeyName);
  const newHeader = {...JSON.parse(before),SessionId:randomUUID()};
  await fs.writeFile(queue,JSON.stringify(newHeader)+'\n');
  await assert.rejects(project.saveMany([write(jump,{...jumpData,Description:'Different session'})]),/会话已过期/);
  assert.equal((await project.warmup()).issues.length,1);
  await project.setLive(true);
  assert.equal(JSON.parse((await project.read(jump.path)).text).KeyName,jumpData.KeyName);
});
