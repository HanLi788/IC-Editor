const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const {_electron:electron}=require('playwright');
const {fixture}=require('./framework-fixture.cjs');
const {documentReference}=require('../electron/asset-protocol.cjs');

async function until(check){
 const deadline=Date.now()+20000;
 while(!await check()){
  assert.ok(Date.now()<deadline,'Camera workbench did not settle');
  await delay(40);
 }
}

(async()=>{
 const project=await fixture();
 const assets=project.current.assets;
 const entry=assets.find(asset=>asset.type==='PostProcessing');
 const map=assets.find(asset=>asset.path===entry.refs.find(ref=>ref.type==='MapInput').path);
 const area=assets.find(asset=>asset.path===map.refs.find(ref=>ref.type==='AreaInput')?.path)||
  assets.find(asset=>asset.type==='AreaInput'&&asset.path.startsWith(path.posix.dirname(map.path)+'/'));
 assert.ok(area);
 if(!map.refs.some(ref=>ref.path===area.path)){
  await fs.writeFile(path.join(project.root,map.path),JSON.stringify({...map.data,AreaInputs:[...map.data.AreaInputs,documentReference(area.documentId)]},null,2));
 }
 const filter=entry.refs.filter(ref=>ref.type==='Filter'&&ref.field.startsWith('Processors.Filter.Assets.')).at(-1);
 const effect=entry.refs.find(ref=>ref.type==='NumEffect');
 const numeric=assets.find(asset=>asset.path===effect.path);
 const curve=assets.find(asset=>asset.path==='Assets/Shared/CurveAssets/Bezier/Linear.curve');
 assert.ok(filter&&effect&&curve);
 const outputs={...numeric.data.Outputs,FStop:{Range:'{0}',Curve:documentReference(curve.documentId)}};
 await fs.writeFile(path.join(project.root,numeric.path),JSON.stringify({...numeric.data,Outputs:outputs},null,2));
 const rig='Assets/GameplayCameraSystem/CameraAssets/IdleCamera/Default/Default.rig';
 await fs.mkdir(project.storage,{recursive:true});
 await fs.writeFile(path.join(project.storage,'settings.json'),JSON.stringify({recent:[project.workspaceRoot]}));
 project.close();
 const env={...process.env,CAMERA_EDITOR_TEST_DATA:project.storage};
 delete env.ELECTRON_RUN_AS_NODE;
 const app=await electron.launch({args:[path.resolve('.')],env});
 try{
  const page=await app.firstWindow();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const state=()=>page.evaluate(()=>window.cameraEditor.sessionState());
  await page.getByRole('button',{name:'进入相机编辑',exact:true}).click();
  const system=page.getByRole('combobox',{name:'相机子系统',exact:true});
  assert.equal(await system.inputValue(),'gameplay');
  assert.ok(await page.getByRole('combobox',{name:'当前装置',exact:true}).isVisible());
  const panel=page.getByRole('tabpanel',{name:entry.path,exact:true});
  const graph=panel.getByRole('region',{name:'后处理关系图',exact:true});
  const edit=panel.getByRole('button',{name:'完整编辑',exact:true});
  await system.selectOption('post');
  await edit.click();
  await panel.locator('[data-mount="Processors.VirtualInput.Assets"]').waitFor();
  await system.selectOption('gameplay');
  await page.locator('.workbench-start').waitFor();
  await system.selectOption('post');
  await panel.locator('[data-mount="Processors.VirtualInput.Assets"]').waitFor();
  await panel.getByRole('button',{name:'关系图',exact:true}).click();
  await graph.waitFor();
  await system.selectOption('gameplay');
  await page.locator('.workbench-start').waitFor();
  await page.evaluate(path=>window.cameraEditor.openFile({path}),rig);
  const rigPanel=page.getByRole('tabpanel',{name:rig,exact:true});
  await rigPanel.getByRole('button',{name:'完整编辑',exact:true}).click();
  const fov=rigPanel.getByRole('textbox',{name:'Defaults.FOV',exact:true});
  await fov.fill('83');await fov.press('Enter');
  await until(async()=>(await state()).docs.find(doc=>doc.path===rig).dirty);

  await system.selectOption('post');
  await graph.waitFor();
  assert.equal(await page.getByRole('combobox',{name:'当前装置',exact:true}).count(),0);
  assert.equal(await page.getByRole('tab',{name:rig,exact:true}).count(),0);
  assert.deepEqual(await graph.locator('[data-post-stage]').evaluateAll(stages=>stages.map(stage=>stage.dataset.postStage)),['VirtualInput','Filter','Effects']);
  const node=path=>graph.locator('[data-post-node='+JSON.stringify(path)+']');
  for(const file of [map.path,area.path,filter.path,effect.path,curve.path])assert.ok(await node(file).count(),file);
  await fs.mkdir('test-results',{recursive:true});
  await page.screenshot({path:'test-results/post-workbench-graph.png'});

  const opened=app.waitForEvent('window');
  await node(area.path).dblclick();
  const detail=await opened;
  await detail.getByRole('tabpanel',{name:area.path,exact:true}).waitFor();
  await page.bringToFront();
  await edit.click();
  assert.equal(await edit.getAttribute('aria-pressed'),'true');
  assert.ok(await panel.locator('[data-mount="Processors.VirtualInput.Assets"]').isVisible());

  const filters=entry.data.Processors.Filter.Assets;
  await page.evaluate(({path,baseValue,id})=>window.cameraEditor.editField({path,parts:['Processors','Filter','Assets'],baseValue,value:baseValue.filter(mount=>mount.Asset.$ref.DocumentId!==id)}),{path:entry.path,baseValue:filters,id:filter.documentId});
  await panel.getByRole('button',{name:'关系图',exact:true}).click();
  await graph.waitFor();
  assert.equal(await node(filter.path).count(),0);

  await system.selectOption('gameplay');
  await fov.waitFor();
  assert.equal(await fov.inputValue(),'83');
  assert.equal(await page.getByRole('combobox',{name:'当前装置',exact:true}).inputValue(),rig);
  assert.equal(await page.getByRole('tab',{name:entry.path,exact:true}).count(),0);
  await page.evaluate(path=>window.cameraEditor.openFile({path}),entry.path);
  await graph.waitFor();
  assert.equal(await system.inputValue(),'post');
  assert.equal(await node(filter.path).count(),0);
  const docs=(await state()).docs;
  assert.ok(docs.find(doc=>doc.path===rig).dirty&&docs.find(doc=>doc.path===entry.path).dirty);
  assert.deepEqual(errors,[]);
  console.log('PASS camera subsystem switch, post graph dependencies, detail navigation, and preserved views and drafts.');
 }finally{
  await app.evaluate(({app})=>app.exit(0)).catch(()=>{});
  await app.close().catch(()=>{});
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
