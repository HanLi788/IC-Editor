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
 const legacy=Boolean(entry.data.Processors.VirtualInput);
 if(!legacy){
  const manifest={...entry.data};
  delete manifest.bEnabled;
  await fs.writeFile(path.join(project.root,entry.path),JSON.stringify(manifest,null,2));
 }
 const map=assets.find(asset=>asset.path===entry.refs.find(ref=>ref.type==='MapInput')?.path);
 const area=map&&(assets.find(asset=>asset.path===map.refs.find(ref=>ref.type==='AreaInput')?.path)||
  assets.find(asset=>asset.type==='AreaInput'&&asset.path.startsWith(path.posix.dirname(map.path)+'/')));
 if(map&&area&&!map.refs.some(ref=>ref.path===area.path)){
  await fs.writeFile(path.join(project.root,map.path),JSON.stringify({...map.data,AreaInputs:[...map.data.AreaInputs,documentReference(area.documentId)]},null,2));
 }
 const selectedId=entry.data.Processors.Filter.CurrentAssetKey?.$ref.DocumentId;
 const filter=entry.refs.findLast(ref=>ref.type==='Filter'&&ref.field.startsWith('Processors.Filter.Assets.')&&ref.documentId!==selectedId);
 const effect=entry.refs.find(ref=>ref.type==='NumEffect');
 const numeric=assets.find(asset=>asset.path===effect.path);
 const curve=assets.find(asset=>asset.path==='Assets/Shared/CurveAssets/Bezier/Linear.curve');
 assert.ok(filter&&effect&&curve);
 const outputs={...numeric.data.Outputs,FStop:{Range:'{0}',Curve:documentReference(curve.documentId)}};
 await fs.writeFile(path.join(project.root,numeric.path),JSON.stringify({...numeric.data,Outputs:outputs},null,2));
 const rig='Assets/GameplayCameraSystem/CameraAssets/IdleCamera/Default/Default.rig';
 const gameRoot='Assets/GameplayCameraSystem',postRoot='Assets/PostProcessingSystem',sharedRoot='Assets/Shared';
 const gameDirectory=gameRoot+'/CameraAssets/ActionCamera',postDirectory=postRoot+'/Filter';
 await fs.mkdir(project.storage,{recursive:true});
 await fs.writeFile(path.join(project.storage,'settings.json'),JSON.stringify({recent:[project.workspaceRoot]}));
 project.close();
 const env={...process.env,CAMERA_EDITOR_TEST_DATA:project.storage};
 delete env.ELECTRON_RUN_AS_NODE;
 const app=await electron.launch(process.argv.includes('--packaged')?
  {executablePath:path.resolve('release/win-unpacked/IC-Editor.exe'),env}:{args:[path.resolve('.')],env});
 try{
  const page=await app.firstWindow();
  page.setDefaultTimeout(30000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const state=()=>page.evaluate(()=>window.cameraEditor.sessionState());
  const openSystem=async name=>{
   await page.bringToFront();
   const home=page.getByRole('button',{name:'返回首页',exact:true});
   if(await home.isVisible())await home.click();
   await page.getByRole('button',{name,exact:true}).click();
   await page.locator('.app-brand').getByText(name,{exact:true}).waitFor();
  };
  const panel=page.getByRole('tabpanel',{name:entry.path,exact:true});
  const graph=panel.getByRole('region',{name:'后处理关系图',exact:true});
  const edit=panel.getByRole('button',{name:'完整编辑',exact:true});
  const tree=page.getByRole('tree',{name:'文件夹',exact:true});
  const roots=()=>tree.locator(':scope>[role=treeitem]>.folder-row>.folder-name').allTextContents();
  const folder=file=>tree.locator(`[data-folder-path=${JSON.stringify(file)}]`);
  const tile=file=>page.locator(`[data-browser-path=${JSON.stringify(file)}]`);
  const search=page.getByLabel('搜索资产',{exact:true});
  const currentFolder=file=>page.locator(`.breadcrumbs [aria-current=location][title=${JSON.stringify(file)}]`);
  const searchInWorkbench=async(hiddenFile,localFile)=>{
   await search.fill(hiddenFile);
   await page.locator('.browser-empty').filter({hasText:'没有匹配的资产'}).waitFor();
   assert.equal(await tile(hiddenFile).count(),0);
   await search.fill(localFile);
   await tile(localFile).waitFor();
   await search.fill(curve.path);
   await tile(curve.path).waitFor();
   await search.fill('');
  };
  await openSystem('后处理系统');
  await graph.waitFor();
  assert.deepEqual(await roots(),['后处理','共享资产']);
  assert.equal(await folder(sharedRoot).evaluate(node=>node.closest('[role=treeitem]').getAttribute('aria-expanded')),'false');
  await currentFolder(postRoot).waitFor();
  await folder(postDirectory).click();
  await currentFolder(postDirectory).waitFor();
  await searchInWorkbench(rig,filter.path);
  const selection=panel.getByRole('combobox',{name:'当前滤镜',exact:true});
  const manifestPath=path.join(project.root,entry.path);
  const filterSettings=entry.data.Processors.Filter;
  const choices=async()=>selection.locator('option').evaluateAll(options=>options.map(option=>option.value).sort());
  const filterDocument=async()=>(await state()).docs.find(doc=>doc.path===entry.path);
  const draftFilter=async()=>JSON.parse((await filterDocument()).text).Processors.Filter;
  const saveFilter=async()=>{
   await page.getByRole('button',{name:'保存',exact:true}).click();
   await until(async()=>!(await filterDocument()).dirty);
   return JSON.parse(await fs.readFile(manifestPath,'utf8')).Processors.Filter;
  };
  const initial=filterSettings.CurrentAssetKey?.$ref.DocumentId??'';
  const next=filterSettings.Assets.find(mount=>mount.Asset.$ref.DocumentId!==initial).Asset.$ref.DocumentId;
  assert.equal(await selection.inputValue(),initial);
  assert.deepEqual(await choices(),['',...filterSettings.Assets.map(mount=>mount.Asset.$ref.DocumentId)].sort());
  await selection.selectOption(next);
  await until(async()=>(await draftFilter()).CurrentAssetKey?.$ref.DocumentId===next);
  assert.deepEqual(await saveFilter(),{...filterSettings,CurrentAssetKey:documentReference(next)});
  await selection.selectOption('');
  await until(async()=>!Object.hasOwn(await draftFilter(),'CurrentAssetKey'));
  await page.getByRole('button',{name:'撤销',exact:true}).click();
  await until(async()=>await selection.inputValue()===next);
  await page.getByRole('button',{name:'重做',exact:true}).click();
  await until(async()=>await selection.inputValue()==='');
  assert.equal(Object.hasOwn(await saveFilter(),'CurrentAssetKey'),false);
  await page.evaluate(file=>window.cameraEditor.reload(file),entry.path);
  await selection.selectOption(initial||next);
  await until(async()=>(await draftFilter()).CurrentAssetKey?.$ref.DocumentId===(initial||next));
  await saveFilter();
  await edit.click();
  if(legacy)await panel.locator('[data-mount="Processors.VirtualInput.Assets"]').waitFor();
  else{
   const enabled=panel.getByRole('checkbox',{name:'启用后处理系统'});
   assert.equal(await enabled.isChecked(),true);
   await enabled.setChecked(false);
   await until(async()=>JSON.parse((await state()).docs.find(doc=>doc.path===entry.path).text).bEnabled===false);
  }
  await openSystem('玩法相机系统');
  await page.locator('.workbench-start').waitFor();
  assert.deepEqual(await roots(),['玩法相机','共享资产']);
  await currentFolder(gameRoot).waitFor();
  await tree.getByRole('button',{name:'展开目录 '+gameRoot+'/CameraAssets',exact:true}).click();
  await folder(gameDirectory).click();
  await currentFolder(gameDirectory).waitFor();
  await searchInWorkbench(filter.path,rig);
  await page.evaluate(path=>window.cameraEditor.openFile({path}),rig);
  const rigPanel=page.getByRole('tabpanel',{name:rig,exact:true});
  await rigPanel.getByRole('button',{name:'完整编辑',exact:true}).click();
  const fov=rigPanel.getByRole('textbox',{name:'Defaults.FOV',exact:true});
  await fov.fill('83');await fov.press('Enter');
  await until(async()=>(await state()).docs.find(doc=>doc.path===rig).dirty);

  await openSystem('后处理系统');
  await graph.waitFor();
  await currentFolder(postDirectory).waitFor();
  assert.equal(await page.getByRole('combobox',{name:'当前装置',exact:true}).count(),0);
  assert.equal(await page.getByRole('tab',{name:rig,exact:true}).count(),0);
  assert.deepEqual(await graph.locator('[data-post-stage]').evaluateAll(stages=>stages.map(stage=>stage.dataset.postStage)),legacy?['VirtualInput','Filter','Effects']:['Filter','Effects']);
  const node=path=>graph.locator('[data-post-node='+JSON.stringify(path)+']');
  for(const file of [map?.path,area?.path,filter.path,effect.path,curve.path].filter(Boolean))assert.ok(await node(file).count(),file);
  await fs.mkdir('test-results',{recursive:true});
  await page.screenshot({path:'test-results/post-workbench-graph.png'});

  const opened=app.waitForEvent('window');
  await node(filter.path).dblclick();
  const detail=await opened;
  await detail.getByRole('tabpanel',{name:filter.path,exact:true}).waitFor();
  await page.bringToFront();
  await edit.click();
  assert.equal(await edit.getAttribute('aria-pressed'),'true');
  if(!legacy)assert.equal(await panel.getByRole('checkbox',{name:'启用后处理系统'}).isChecked(),false);

  const filters=entry.data.Processors.Filter.Assets;
  await page.evaluate(({path,baseValue,id})=>window.cameraEditor.editField({path,parts:['Processors','Filter','Assets'],baseValue,value:baseValue.filter(mount=>mount.Asset.$ref.DocumentId!==id)}),{path:entry.path,baseValue:filters,id:filter.documentId});
  await panel.getByRole('button',{name:'关系图',exact:true}).click();
  await graph.waitFor();
  assert.equal(await node(filter.path).count(),0);
  assert.equal((await choices()).includes(filter.documentId),false);

  await openSystem('输入系统');
  await page.getByRole('tab',{name:'Assets/System.Input',exact:true}).waitFor();
  await openSystem('玩法相机系统');
  await currentFolder(gameDirectory).waitFor();
  assert.equal(await folder(gameDirectory).evaluate(node=>node.closest('[role=treeitem]').getAttribute('aria-selected')),'true');
  await rigPanel.getByRole('button',{name:'完整编辑',exact:true}).click();
  await fov.waitFor();
  assert.equal(await fov.inputValue(),'83');
  assert.equal(await page.getByRole('combobox',{name:'当前装置',exact:true}).inputValue(),rig);
  assert.equal(await page.getByRole('tab',{name:entry.path,exact:true}).count(),0);
  await page.evaluate(path=>window.cameraEditor.openFile({path}),entry.path);
  await graph.waitFor();
  await page.locator('.app-brand').getByText('后处理系统',{exact:true}).waitFor();
  assert.equal(await node(filter.path).count(),0);
  await currentFolder(postDirectory).waitFor();
  const docs=(await state()).docs;
  assert.ok(docs.find(doc=>doc.path===rig).dirty&&docs.find(doc=>doc.path===entry.path).dirty);
  const openSharedCurve=async()=>{
   await search.fill(curve.path);
   await tile(curve.path).dblclick();
   await until(()=>app.windows().some(window=>window!==page));
   const editor=app.windows().find(window=>window!==page);
   const curvePanel=editor.getByRole('tabpanel',{name:curve.path,exact:true});
   await curvePanel.waitFor();
   return curvePanel.getByLabel('曲线.P2.Y',{exact:true});
  };
  const curveValue=await openSharedCurve();
  await curveValue.fill('0.37');await curveValue.press('Enter');
  await until(async()=>JSON.parse((await state()).docs.find(doc=>doc.path===curve.path).text).P2.Y===0.37);
  await openSystem('玩法相机系统');
  assert.equal(await (await openSharedCurve()).inputValue(),'0.37');
  await page.evaluate(path=>window.cameraEditor.reveal(path),filter.path);
  await page.locator('.app-brand').getByText('后处理系统',{exact:true}).waitFor();
  await currentFolder(postDirectory).waitFor();
  await page.locator(`[data-browser-path=${JSON.stringify(filter.path)}].selected`).waitFor();
  assert.equal((await state()).docs.filter(doc=>doc.path===curve.path&&doc.dirty).length,1);
  assert.deepEqual(errors,[]);
  console.log('PASS workbench directories, scoped search, retained browsing state, cross-workbench locating, shared drafts and filter editing.');
 }finally{
  await app.evaluate(({app})=>app.exit(0)).catch(()=>{});
  await app.close().catch(()=>{});
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
