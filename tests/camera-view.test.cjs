const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {fixture} = require('./framework-fixture.cjs');
const {startGame} = require('./game-host.cjs');
const {Documents} = require('../electron/documents.cjs');
const {sourceStamp} = require('../electron/camera-view.cjs');

const idleRig = 'Camera/IdleCamera/Default/Default.rig';
const blend = 'Camera/IdleCamera/Default/InputBlendAssets/Default_Default.inputBlend';
async function edit(project, identity, update) {
  const asset = project.current.assets.find(a => a.documentId === identity);
  const file = await project.read(asset.path);
  const data = JSON.parse(file.text);
  update(data);
  return {...file,text:JSON.stringify(data,null,2)+'\n'};
}
const logs = project => Promise.all(['Editor','Documents'].map(async name=>(await project.read('Assets/'+name+'.wal')).text));
function batch(project,files) {
  const index = project.current.documentIndex.Documents;
  return {Index:sourceStamp(project.base.texts.get('Assets/Documents.index.json')),
    Documents:files.map(f=>({Position:index.findIndex(d=>'Assets/'+d.Path===f.path)+1,Stamp:sourceStamp(f.text)}))};
}

test('PIE publishes mixed fields, referenced assets, shared and post documents in a single save', {
  skip: !process.env.CAMERA_SOCKET_TEST_LUA && 'set CAMERA_SOCKET_TEST_LUA to Lua with socket.core',
}, async () => {
  const project = await fixture();
  const game = startGame({...project,runtime:process.env.CAMERA_SOCKET_TEST_LUA},'camera-view-host.lua');
  try {
    const initial = await game.ready;
    const fov = initial.FOV === 75 ? 65 : 75;
    const ids=['Shared/CurveAssets/Bezier/EaseIn.curve',project.current.assets.find(a=>a.type==='PostEffect').documentId,
      'Camera/ActionCamera/Dash/SmoothAssets/Dash_Default.smooth'];
    const changes = await Promise.all([
      edit(project,idleRig,d=>{d.Defaults.FOV=fov; d.Defaults.Distance=415; d.Defaults.AnchorLocOffset=[1,2,3];}),
      edit(project,blend,d=>{d.Rows[0].Weights.FOV=2.75;}),
      edit(project,ids[0],d=>{d.P3.Y=0.45;}),
      edit(project,ids[1],d=>{d.Description='同步后处理';}),
      edit(project,ids[2],d=>{d.Channels.Distance.ResponseCurve.$ref.DocumentId=ids[0];}),
    ]);
    const before = await logs(project);
    const [observed,files]=await Promise.all([game.request('tickUntil',{value:fov,documents:ids}),project.saveMany(changes)]);
    assert.deepEqual(files.map(f=>[f.viewStatus,f.viewError]),changes.map(()=>['published',undefined]));
    assert.equal(observed.FOV,fov);
    assert.ok(Math.abs(observed.Rendered-fov)<0.01);
    assert.equal(observed.Defaults,415);
    assert.equal(observed.Weight,2.75);
    assert.equal(observed.CurveY,0.45);
    assert.equal(observed.PostDescription,'同步后处理');
    assert.equal(observed.LinkedCurveY,0.45);
    assert.equal(observed.OffsetZ,3);
    const all=await Promise.all(project.current.assets.map(a=>project.read(a.path)));
    assert.ok(all.length>200);
    const allWrites=all.map(file=>({...file,text:file.text+'\n'}));
    const [,receipts]=await Promise.all([game.request('pollOnce'),project.saveMany(allWrites)]);
    assert.equal(receipts.length,all.length);
    assert.ok(receipts.every(file=>file.viewStatus==='published'));
    assert.deepEqual(await logs(project),before);
    await game.request('checkpoint');
    const disk=JSON.parse((await project.read(changes[0].path)).text);
    assert.equal(disk.Defaults.Distance,415);
    assert.equal(disk.Description,'checkpoint regression');
  } finally {game.close();project.close();}
});

test('offline disk save and clean retry do not create WAL, another backup or an outbox',async()=>{
  const project=await fixture(), documents=new Documents(project);
  try{
    const filename=path.join(project.root,'Assets/Editor.wal');
    await fs.rm(filename,{force:true});
    const file=await edit(project,blend,d=>{d.Rows[0].Weights.FOV=3;});
    const doc=await documents.ensure(file.path);
    documents.editText({path:doc.path,baseText:doc.text,text:file.text});
    const save=()=>documents.save({paths:[doc.path],versions:{[doc.path]:doc.version}});
    assert.equal((await save()).viewStatus,'unconfirmed');
    assert.equal(doc.sync.canRetry,true);
    assert.equal((await project.read(file.path)).text,file.text);
    project.atomic=project.backup=()=>{throw Error('unexpected disk write');};
    assert.equal((await save()).saved,0);
    for(const target of [filename,path.join(project.storage,'editor-queue')])
      await assert.rejects(()=>fs.stat(target),{code:'ENOENT'});
  }finally{documents.close();project.close();}
});

test('database rejects stale files, invalid candidates, queued and game-dirty documents atomically', async()=>{
  const p=await fixture(),game=startGame(p);
  try{
    await game.ready;
    const files=await Promise.all([edit(p,idleRig,d=>{d.Defaults.FOV=78;}),edit(p,blend,d=>{d.Description='已保存';})]);
    const query=async(id,pointer)=>(await game.request('query',{documentId:id,pointer})).Value;
    const initial=await query(idleRig,'/Defaults/FOV');
    for(const file of files)await p.atomic(file.path,file.text);
    const publish=(items)=>game.request('publish',{batch:batch(p,items)});
    await assert.rejects(()=>publish([files[0],{...files[1],text:'stale'}]),/源文件版本/);
    assert.equal(await query(idleRig,'/Defaults/FOV'),initial);
    const bad={...files[1],text:JSON.stringify({...JSON.parse(files[1].text),Rows:[{}]})};
    await p.atomic(bad.path,bad.text);
    await assert.rejects(()=>publish([files[0],bad]));
    assert.equal(await query(idleRig,'/Defaults/FOV'),initial);
    await p.atomic(files[1].path,files[1].text);
    const committed=await game.request('submit',{documentId:blend,patch:[{op:'replace',path:'/Description',value:'game edit'}]});
    assert.equal(committed.Status,'Committed');
    const before=await logs(p);
    await assert.rejects(()=>publish(files),/未写回/);
    assert.equal(await query(idleRig,'/Defaults/FOV'),initial);
    assert.equal(await query(blend,'/Description'),'game edit');
    assert.equal((await publish([files[0]])).Status,'Published');
    assert.equal((await publish([files[0]])).Status,'NoChange');
    assert.deepEqual(await logs(p),before);
    await assert.rejects(()=>game.request('checkpoint'),/源文件包含/);
    assert.equal((await p.read(files[1].path)).text,files[1].text);
    assert.deepEqual(await logs(p),before);
    await game.request('queue',{documentId:idleRig,requestId:'external',patch:[{op:'replace',path:'/Description',value:'queued'}]});
    await assert.rejects(()=>publish([files[0]]),/待导入/);
  }finally{game.close();p.close();}
});

test('live numeric draft, official save, failed validation, connection loss and gameplay edits', {
  skip: !process.env.CAMERA_SOCKET_TEST_LUA && 'requires LuaSocket',
}, async()=>{
  const p=await fixture(), docs=new Documents(p);
  const game=startGame({...p,runtime:process.env.CAMERA_SOCKET_TEST_LUA},'camera-view-host.lua');
  try{
    const base=await game.ready;
    const rigDoc=await docs.ensure(p.current.assets.find(a=>a.documentId===idleRig).path);
    const blendDoc=await docs.ensure(p.current.assets.find(a=>a.documentId===blend).path);
    const disk=rigDoc.text, before=await logs(p);
    async function expect(fov,distance,weight,official){
      const result=await game.request('waitPreview',{fov,distance,weight});
      assert.deepEqual([result.FOV,result.Distance,result.Weight,result.Official],[fov,distance,weight,official]);
      assert.ok(Math.abs(result.Rendered-fov)<0.05);
      assert.ok(Math.abs(result.RenderedDistance-distance)<0.1);
    }
    function field(d,parts,value){
      const old=parts.reduce((v,k)=>v[k],JSON.parse(d.text));
      docs.editField({path:d.path,parts,baseValue:old,value});
    }
    function save(list){
      return docs.save({paths:list.map(d=>d.path),versions:Object.fromEntries(list.map(d=>[d.path,d.version]))});
    }
    const preview=value=>docs.preview.local(1,{path:rigDoc.path,name:'Defaults.FOV',value,version:rigDoc.version});
    preview(69);preview(72);
    await expect(72,base.Distance,base.Weight,base.FOV);
    assert.equal(rigDoc.text,disk);
    docs.preview.release(1);
    field(rigDoc,['Defaults','Distance'],432);
    field(blendDoc,['Rows',0,'Weights','FOV'],2.5);
    await expect(base.FOV,432,2.5,base.FOV);
    assert.deepEqual(await logs(p),before);
    assert.equal((await p.read(rigDoc.path)).text,disk);
    field(rigDoc,['Name'],false);
    await assert.rejects(()=>save([rigDoc,blendDoc]),/草稿已撤销/);
    assert.equal(rigDoc.text,disk);assert.equal(blendDoc.text,blendDoc.saved);
    await expect(base.FOV,base.Distance,base.Weight,base.FOV);
    field(rigDoc,['Defaults','FOV'],78);
    await expect(78,base.Distance,base.Weight,base.FOV);
    const [result]=await Promise.all([save([rigDoc]),game.request('waitSaved',{value:78})]);
    assert.equal(result.viewStatus,'published');
    await expect(78,base.Distance,base.Weight,78);
    assert.equal(JSON.parse((await p.read(rigDoc.path)).text).Defaults.FOV,78);
    assert.deepEqual(await logs(p),before);
    preview(66);
    await expect(66,base.Distance,base.Weight,78);
    clearInterval(docs.preview.heartbeat);docs.preview.heartbeat=null;
    await expect(78,base.Distance,base.Weight,78);
    preview(70);
    await expect(70,base.Distance,base.Weight,78);
    assert.equal((await game.request('gameFOV',{value:82})).Status,'Committed');
    await expect(82,base.Distance,base.Weight,82);
    docs.preview.release(1);
    await expect(82,base.Distance,base.Weight,82);
  }finally{docs.close();game.close();p.close();}
});

test('registered draft documents preview references, membership and large batches without changing official data', {
  skip: !process.env.CAMERA_SOCKET_TEST_LUA && 'requires LuaSocket',
}, async()=>{
  const p=await fixture(), docs=new Documents(p);
  const game=startGame({...p,runtime:process.env.CAMERA_SOCKET_TEST_LUA},'camera-view-host.lua');
  try{
    await game.ready;
    const curve='Shared/CurveAssets/Bezier/EaseIn.curve',smooth='Camera/ActionCamera/Dash/SmoothAssets/Dash_Default.smooth';
    const post=p.current.assets.find(a=>a.type==='PostProcessing').documentId;
    const assetDoc=id=>docs.ensure(p.current.assets.find(a=>a.documentId===id).path);
    const [c,s,g]=await Promise.all([curve,smooth,post].map(assetDoc));
    const oldCurve=JSON.parse(c.saved).P3.Y;
    const smoothSource=JSON.parse(s.saved).Channels.Distance.ResponseCurve.$ref.DocumentId;
    const oldY=p.current.assets.find(a=>a.documentId===smoothSource).data.P3.Y;
    const oldCount=JSON.parse(g.saved).Processors.Filter.Assets.length;
    const before=await logs(p);
    function change(d,fn,padding=''){
      const v=JSON.parse(d.text);fn(v);docs.editText({path:d.path,baseText:d.text,text:JSON.stringify(v)+padding});
    }
    const checks=(y,linked,count,officialY=oldCurve,officialId=smoothSource,officialCount=oldCount)=>[
      {id:curve,keys:['P3','Y'],pointer:'/P3/Y',value:y,official:officialY},
      {id:smooth,keys:['Channels','Distance','ResponseCurve','P3','Y'],pointer:'/Channels/Distance/ResponseCurve/$ref/DocumentId',value:linked,official:officialId},
      {id:post,keys:['Processors','Filter','Assets'],length:true,sourceLength:true,pointer:'/Processors/Filter/Assets',value:count,official:officialCount},
    ];
    async function expect(batch){
      const r=await game.request('waitDocuments',{checks:batch});
      assert.deepEqual(r.Values,batch.map(v=>v.value));assert.deepEqual(r.Official,batch.map(v=>v.official));
    }
    change(c,d=>{d.P3.Y=0.47;},' '.repeat(120000));
    change(s,d=>{d.Channels.Distance.ResponseCurve.$ref.DocumentId=curve;});
    change(g,d=>{
      const filter=d.Processors.Filter,none=p.current.effectCatalog.noneFilterId;
      const index=filter.Assets.findLastIndex(({Asset})=>Asset.$ref.DocumentId!==none&&Asset.$ref.DocumentId!==filter.CurrentAssetKey?.$ref.DocumentId);
      assert.ok(index>=0);
      filter.Assets.splice(index,1);
    });
    await expect(checks(0.47,0.47,oldCount-1));
    assert.deepEqual(await logs(p),before);
    for(const d of [c,s,g])assert.equal((await p.read(d.path)).text,d.saved);
    docs.history(g.path);await expect(checks(0.47,0.47,oldCount));
    docs.history(g.path,true);await expect(checks(0.47,0.47,oldCount-1));
    const saved=[c,s,g],final=checks(0.47,0.47,oldCount-1,0.47,curve,oldCount-1);
    const [receipt]=await Promise.all([docs.save({paths:saved.map(d=>d.path),versions:Object.fromEntries(saved.map(d=>[d.path,d.version]))}),expect(final)]);
    assert.equal(receipt.saved,3);assert.equal(receipt.viewStatus,'published');
    change(c,d=>{d.P3.Y=0.38;});await expect(checks(0.38,0.38,oldCount-1,0.47,curve,oldCount-1));
    change(c,d=>{d.P4.Y=0;});
    await assert.rejects(()=>docs.save({paths:[c.path],versions:{[c.path]:c.version}}),/草稿已撤销/);
    await expect(final);
    assert.deepEqual(await logs(p),before);
    change(c,d=>{d.P3.Y=0.40;});
    await expect(checks(0.40,0.40,oldCount-1,0.47,curve,oldCount-1));
    assert.equal((await game.request('gameEdit',{document:curve,pointer:'/P3/Y',value:0.44})).Status,'Committed');
    await expect(checks(0.44,0.44,oldCount-1,0.44,curve,oldCount-1));
    docs.discard(c.path);
    await expect(checks(0.44,0.44,oldCount-1,0.44,curve,oldCount-1));
  }finally{docs.close();game.close();p.close();}
});
