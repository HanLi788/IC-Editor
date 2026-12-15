const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const {_electron:electron}=require('playwright');
const {fixture}=require('./framework-fixture.cjs');
const {documentReference}=require('../electron/asset-protocol.cjs');
const {postGroupLabel}=require('../src/postProcessingLabels.mjs');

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
 const selectedId=entry.data.Processors.Filter.CurrentAssetKey?.$ref.DocumentId;
 const noneId=project.current.effectCatalog.noneFilterId;
 const none=entry.refs.find(ref=>ref.documentId===noneId&&ref.field.startsWith('Processors.Filter.Assets.'));
 const emptyChoice=none?.documentId??'';
 const filter=entry.refs.findLast(ref=>ref.type==='Filter'&&ref.field.startsWith('Processors.Filter.Assets.')&&ref.documentId!==selectedId&&ref.documentId!==emptyChoice);
 const effect=entry.refs.find(ref=>ref.type==='PostEffect');
 const curve=assets.find(asset=>asset.path==='Assets/Shared/CurveAssets/Bezier/Linear.curve');
 assert.ok(filter&&effect&&curve);
 const effectData=assets.find(asset=>asset.path===effect.path).data;
 const channelAsset=assets.find(asset=>asset.type==='PostChannel');
 const sections=channelAsset.data.Sections;
 const depth=sections.splice(sections.findIndex(section=>section.Group==='DepthOfField'),1)[0];
 depth.Label.zh='景深设置';
 depth.Description='景深分组的资产说明';
 depth.Channels.reverse();
 const focus=depth.Channels.find(channel=>channel.Name==='FocusDistance');
 focus.Description='通道目录中的景深对焦说明';
 delete focus.Summary;
 sections.push(depth);
 await fs.writeFile(path.join(project.root,channelAsset.path),JSON.stringify(channelAsset.data,null,2));
 const rig='Assets/GameplayCameraSystem/CameraAssets/IdleCamera/Default/Default.rig';
 const gameRoot='Assets/GameplayCameraSystem',postRoot='Assets/PostProcessingSystem',sharedRoot='Assets/Shared';
 const gameDirectory=gameRoot+'/CameraAssets/ActionCamera',postDirectory=postRoot+'/Filter';
 await fs.mkdir(project.storage,{recursive:true});
 await fs.writeFile(path.join(project.storage,'settings.json'),JSON.stringify({recent:[project.workspaceRoot]}));
 project.close();
 const env={...process.env,CAMERA_EDITOR_TEST_DATA:project.storage};
 delete env.ELECTRON_RUN_AS_NODE;
 const app=await electron.launch(process.argv.includes('--packaged')?
  {executablePath:path.resolve(process.env.IC_EDITOR_TEST_EXE||'release/win-unpacked/IC-Editor.exe'),env}:{args:[path.resolve('.')],env});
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
   await page.getByRole('main',{name,exact:true}).waitFor();
  };
  const panel=page.getByRole('tabpanel',{name:entry.path,exact:true});
  const filterTable=panel.getByRole('table',{name:'滤镜资产',exact:true});
  const lane=(view,level)=>view.getByRole('region',{name:level+'级归属',exact:true});
  const category=(view,name)=>view.getByRole('group',{name:'一级归属'}).getByRole('button',{name,exact:true});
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
  await filterTable.waitFor();
  assert.deepEqual(await roots(),['后处理','共享资产']);
  assert.equal(await folder(sharedRoot).evaluate(node=>node.closest('[role=treeitem]').getAttribute('aria-expanded')),'false');
  await currentFolder(postRoot).waitFor();
  await folder(postDirectory).click();
  await currentFolder(postDirectory).waitFor();
  await searchInWorkbench(rig,filter.path);
  const manifestPath=path.join(project.root,entry.path);
  const filterSettings=entry.data.Processors.Filter;
  const choices=async()=>filterTable.locator('input[type=radio]').evaluateAll(options=>options.map(option=>option.value).sort());
  const filterDocument=async()=>(await state()).docs.find(doc=>doc.path===entry.path);
  const draftFilter=async()=>JSON.parse((await filterDocument()).text).Processors.Filter;
  const saveFilter=async()=>{
   await page.getByRole('button',{name:'保存',exact:true}).click();
   await until(async()=>!(await filterDocument()).dirty);
   return JSON.parse(await fs.readFile(manifestPath,'utf8')).Processors.Filter;
  };
  const initial=filterSettings.CurrentAssetKey?.$ref.DocumentId??emptyChoice;
  const next=filter.documentId;
  assert.deepEqual(await filterTable.locator('thead th').allTextContents(),['','资产','过渡时长（秒）','过渡曲线','默认混合权重','']);
  assert.deepEqual(await choices(),[...(none?[]:['']),...filterSettings.Assets.map(mount=>mount.Asset.$ref.DocumentId)].sort());
  const choice=id=>filterTable.locator(`input[type=radio][value=${JSON.stringify(id)}]`);
  assert.equal(await lane(panel,'二').count(),0);
  assert.equal(await lane(panel,'三').count(),0);
  assert.equal(await panel.getByRole('button',{name:/关系图|完整编辑/}).count(),0);
  assert.equal(await panel.getByText('后处理设置',{exact:true}).count(),0);
  assert.ok(await choice(initial).isChecked());
  await choice(next).click();
  await until(async()=>(await draftFilter()).CurrentAssetKey?.$ref.DocumentId===next);
  await until(()=>choice(next).isChecked());
  assert.equal(await choice(initial).isChecked(),false);
  assert.deepEqual(await saveFilter(),{...filterSettings,CurrentAssetKey:documentReference(next)});
  await choice(emptyChoice).click();
  await until(async()=>(await draftFilter()).CurrentAssetKey?.$ref.DocumentId===none?.documentId);
  await page.getByRole('button',{name:'撤销',exact:true}).click();
  await until(()=>choice(next).isChecked());
  await page.getByRole('button',{name:'重做',exact:true}).click();
  await until(()=>choice(emptyChoice).isChecked());
  assert.equal((await saveFilter()).CurrentAssetKey?.$ref.DocumentId,none?.documentId);
  await page.evaluate(file=>window.cameraEditor.reload(file),entry.path);
  await choice(initial||next).click();
  await until(async()=>(await draftFilter()).CurrentAssetKey?.$ref.DocumentId===(initial||next));
  await saveFilter();
  await fs.mkdir('test-results',{recursive:true});
  if(!legacy){
   const enabled=panel.getByRole('checkbox',{name:'启用后处理系统'});
   assert.equal(await enabled.isChecked(),true);
   await enabled.setChecked(false);
   await until(async()=>JSON.parse((await state()).docs.find(doc=>doc.path===entry.path).text).bEnabled===false);
  }
  await openSystem('玩法相机系统');
  await page.getByRole('tabpanel',{name:'Assets/GameplayCameraSystem/Framework.camera',exact:true}).waitFor();
  assert.deepEqual(await roots(),['玩法相机','共享资产']);
  await currentFolder(gameRoot).waitFor();
  await tree.getByRole('button',{name:'展开目录 '+gameRoot+'/CameraAssets',exact:true}).click();
  await folder(gameDirectory).click();
  await currentFolder(gameDirectory).waitFor();
  await searchInWorkbench(filter.path,rig);
  await page.evaluate(path=>window.cameraEditor.openFile({path}),rig);
  const rigPanel=page.getByRole('tabpanel',{name:rig,exact:true});
  await page.getByRole('tab',{name:rig,exact:true}).click();
  const fov=rigPanel.getByRole('textbox',{name:'Defaults.FOV',exact:true});
  await fov.fill('83');await fov.press('Enter');
  await until(async()=>(await state()).docs.find(doc=>doc.path===rig).dirty);

  await openSystem('后处理系统');
  await filterTable.waitFor();
  await currentFolder(postDirectory).waitFor();
  assert.equal(await page.getByRole('combobox',{name:'当前装置',exact:true}).count(),0);
  assert.equal(await page.getByRole('tab',{name:rig,exact:true}).count(),0);

  await category(panel,'效果').click();
  const effectButton=lane(panel,'二').getByTitle(effect.path,{exact:true});
  await effectButton.waitFor();
  assert.equal(await panel.locator('.detail-table-page').count(),0);
  await effectButton.click();
  const basic=lane(panel,'三').getByRole('button',{name:'基础配置',exact:true});
  await basic.waitFor();
  assert.equal(await panel.locator('.detail-table-page').count(),0);
  await basic.click();
  const effectPanel=page.getByRole('tabpanel',{name:effect.path,exact:true});
  await effectPanel.getByRole('button',{name:'基础配置',pressed:true}).waitFor();
  await effectPanel.getByRole('button',{name:'打开挂载资产 通道声明'}).waitFor();
  assert.equal(await effectPanel.locator('[data-post-group]').count(),0);
  assert.deepEqual(await lane(effectPanel,'三').getByRole('button').allTextContents(),
   sections.map(({Group,Label})=>postGroupLabel(Group,'zh',Label)));
  await lane(effectPanel,'三').getByRole('button',{name:depth.Label.zh,exact:true}).click();
  await effectPanel.locator('[data-post-group=DepthOfField]').waitFor();
  assert.equal(await effectPanel.locator('[data-post-group]').count(),1);
  await effectPanel.getByText(depth.Description,{exact:true}).waitFor();
  assert.deepEqual(await effectPanel.locator('[data-post-channel]').evaluateAll(rows=>rows.map(row=>row.dataset.postChannel)),
   depth.Channels.map(({Name})=>'DepthOfField.'+Name));
  const focusRow=effectPanel.locator('[data-post-channel="DepthOfField.FocusDistance"]');
  await focusRow.getByText(focus.Description,{exact:true}).waitFor();
  await focusRow.getByRole('button',{name:/说明/}).hover();
  await page.getByRole('tooltip').filter({hasText:focus.Description}).waitFor();
  assert.match(await effectPanel.locator('[data-post-channel="DepthOfField.FStop"] .post-channel-description').innerText(),/控制景深模糊与清晰范围/);
  await page.screenshot({path:'test-results/post-effect-hierarchy.png'});
  await lane(effectPanel,'三').getByRole('button',{name:'曝光',exact:true}).click();
  await effectPanel.getByText(effectData.Outputs['Exposure.ExposureCompensation'].Description,{exact:true}).waitFor();
  await category(effectPanel,'滤镜').click();
  const filterButton=lane(panel,'二').getByTitle(filter.path,{exact:true});
  assert.equal(await filterButton.innerText(),assets.find(a=>a.path===filter.path).data.Name);
  await filterButton.click();
  await basic.waitFor();
  assert.equal(await panel.locator('.detail-table-page').count(),0);
  assert.equal((await draftFilter()).CurrentAssetKey?.$ref.DocumentId,initial||next);
  await basic.click();
  const detail=page;
  const filterPanel=detail.getByRole('tabpanel',{name:filter.path,exact:true});
  await filterPanel.waitFor();
  assert.deepEqual(await lane(filterPanel,'三').getByRole('button').allTextContents(),
   sections.map(({Group,Label})=>postGroupLabel(Group,'zh',Label)));
  await lane(filterPanel,'三').getByRole('button',{name:'曝光',exact:true}).click();
  const exposure=filterPanel.locator('[data-post-group=Exposure]');
  await exposure.getByRole('button',{name:'添加通道'}).click();
  const addChannel=page.getByRole('dialog',{name:'曝光 · 添加通道'});
  const firstChannel=addChannel.locator('.post-choice').first();
  const channelName=await firstChannel.innerText();
  await firstChannel.click();
  const newRow=exposure.getByRole('rowheader',{name:channelName,exact:true});
  await newRow.waitFor();
  await page.screenshot({path:'test-results/post-filter-hierarchy.png'});
  await page.getByRole('button',{name:'撤销',exact:true}).click();
  await newRow.waitFor({state:'detached'});
  assert.equal(await filterPanel.locator('[data-post-group]').count(),1);
  await lane(filterPanel,'三').getByRole('button',{name:'基础配置',exact:true}).click();
  if(project.current.effectCatalog.filterTransitions){
   const duration=filterPanel.getByRole('textbox',{name:'过渡时长（秒）',exact:true});
   const weight=filterPanel.getByRole('textbox',{name:'默认混合权重',exact:true});
   const dimensions=await filterPanel.evaluate(node=>{
    const scroll=node.querySelector('.detail-scroll').getBoundingClientRect();
    return node.closest('.document-workspace').getBoundingClientRect().bottom-scroll.bottom;
   });
   assert.ok(dimensions>=0&&dimensions<=12,dimensions);
   await duration.fill('0.75');await duration.press('Enter');
   const filterDraft=async()=>JSON.parse((await state()).docs.find(doc=>doc.path===filter.path).text);
   await until(async()=>(await filterDraft()).Blend.Duration===0.75);
   await weight.fill('0.6');await weight.press('Enter');
   await until(async()=>(await filterDraft()).Weight===0.6);
   await filterPanel.getByRole('combobox',{name:'过渡曲线',exact:true}).selectOption(curve.path);
   await until(async()=>(await filterDraft()).Blend.Curve.$ref.DocumentId===curve.documentId);
   await detail.getByRole('button',{name:'保存',exact:true}).click();
   await until(async()=>!(await state()).docs.find(doc=>doc.path===filter.path).dirty);
   const file=JSON.parse((await project.read(filter.path)).text);
   assert.equal(file.Blend.Duration,0.75);assert.equal(file.Weight,0.6);
   assert.deepEqual(file.Blend.Curve,documentReference(curve.documentId));
   await detail.screenshot({path:'test-results/filter-transition-detail.png'});
  }
  await category(filterPanel,'全局配置').click();
  await page.bringToFront();
  if(project.current.effectCatalog.filterTransitions){
   const cells=filterTable.locator(`tr:has(input[value=${JSON.stringify(filter.documentId)}]) td`);
   assert.equal(await cells.nth(1).innerText(),'0.75');
   assert.equal(await cells.nth(3).innerText(),'0.6');
   const inline=cells.getByRole('combobox');
   assert.equal(await inline.inputValue(),curve.path);
   const other=assets.find(a=>a.type==='Curve'&&a.data.ParentType==='Bezier'&&a.path!==curve.path);
   await inline.selectOption(other.path);
   await until(async()=>await inline.inputValue()===other.path);
   await page.getByRole('button',{name:'撤销',exact:true}).click();
   await until(async()=>await inline.inputValue()===curve.path);
   await page.getByRole('button',{name:'重做',exact:true}).click();
   await until(async()=>await inline.inputValue()===other.path);
   await page.getByRole('button',{name:'保存',exact:true}).click();
   await until(async()=>{const s=await state();return !s.busy&&!s.docs.find(d=>d.path===filter.path).dirty;});
   assert.deepEqual(JSON.parse((await project.read(filter.path)).text).Blend.Curve,documentReference(other.documentId));

   await cells.getByRole('link',{name:path.posix.basename(other.path),exact:true}).press('Enter');
   const curveEditor=page;
   await curveEditor.getByRole('tabpanel',{name:other.path,exact:true}).locator('.curve-window svg').first().waitFor();
   await page.getByRole('tab',{name:entry.path,exact:true}).click();
   await page.bringToFront();
  }
  if(none){
   const firstRow=filterTable.locator('tbody tr').first();
   assert.equal(await firstRow.getByRole('radio').getAttribute('value'),noneId);
   assert.equal(await firstRow.getByRole('button',{name:/移除挂载/}).count(),0);

   await firstRow.getByTitle(none.path,{exact:true}).dblclick();
   const noneEditor=page;
   const nonePanel=noneEditor.getByRole('tabpanel',{name:none.path,exact:true});
   const noneDuration=nonePanel.getByRole('textbox',{name:'过渡时长（秒）',exact:true});
   const noneWeight=nonePanel.getByRole('textbox',{name:'默认混合权重',exact:true});
   await noneWeight.waitFor();
   assert.deepEqual(await lane(nonePanel,'三').getByRole('button').allTextContents(),['基础配置']);
   assert.equal(await noneWeight.inputValue(),'1');
   assert.equal(await noneWeight.isEditable(),false);
   assert.equal(await nonePanel.getByRole('button',{name:'添加通道'}).count(),0);
   await noneDuration.fill('0.45');await noneDuration.press('Enter');
   const noneDraft=async()=>JSON.parse((await state()).docs.find(doc=>doc.path===none.path).text);
   await until(async()=>(await noneDraft()).Blend.Duration===0.45);
   await nonePanel.getByRole('combobox',{name:'过渡曲线',exact:true}).selectOption(curve.path);
   await until(async()=>(await noneDraft()).Blend.Curve.$ref.DocumentId===curve.documentId);
   await noneEditor.getByRole('button',{name:'保存',exact:true}).click();
   await until(async()=>!(await state()).docs.find(doc=>doc.path===none.path).dirty);
   const savedNone=JSON.parse((await project.read(none.path)).text);
   assert.equal(savedNone.Blend.Duration,0.45);
   assert.deepEqual(savedNone.Blend.Curve,documentReference(curve.documentId));
   assert.equal(savedNone.Weight,1);
   assert.deepEqual(savedNone.Outputs,{});
   await noneEditor.screenshot({path:'test-results/none-filter-detail.png'});
   await page.getByRole('tab',{name:entry.path,exact:true}).click();
   await page.bringToFront();
   assert.equal(await firstRow.locator('td').nth(1).innerText(),'0.45');
   assert.equal(await firstRow.getByRole('combobox').inputValue(),curve.path);
   assert.equal(await firstRow.locator('td').nth(3).innerText(),'1');
  }
  await page.screenshot({path:'test-results/none-filter-workbench.png'});
  if(!legacy)assert.equal(await panel.getByRole('checkbox',{name:'启用后处理系统'}).isChecked(),false);

  await choice(filter.documentId).click();
  await until(async()=>(await draftFilter()).CurrentAssetKey?.$ref.DocumentId===filter.documentId);
  const remove=()=>filterTable.getByRole('button',{name:'移除挂载 · '+path.posix.basename(filter.path),exact:true}).click();
  await remove();
  await choice(filter.documentId).waitFor({state:'detached'});
  assert.ok(await choice(emptyChoice).isChecked());
  assert.equal((await draftFilter()).CurrentAssetKey?.$ref.DocumentId,none?.documentId);
  const add=panel.getByRole('button',{name:'挂载滤镜',exact:true});
  await add.click();
  await page.getByRole('dialog').getByTitle(filter.path,{exact:true}).click();
  await choice(filter.documentId).waitFor();
  await remove();
  await choice(filter.documentId).waitFor({state:'detached'});

  await openSystem('输入系统');
  await page.getByRole('tab',{name:'Assets/System.Input',exact:true}).waitFor();
  await openSystem('玩法相机系统');
  await currentFolder(gameDirectory).waitFor();
  assert.equal(await folder(gameDirectory).evaluate(node=>node.closest('[role=treeitem]').getAttribute('aria-selected')),'true');
  await page.getByRole('tab',{name:rig,exact:true}).click();
  await fov.waitFor();
  assert.equal(await fov.inputValue(),'83');
  assert.equal(await rigPanel.locator('.camera-rig-row').getByTitle(rig,{exact:true}).getAttribute('aria-current'),'true');
  assert.equal(await page.getByRole('tab',{name:entry.path,exact:true}).count(),0);
  await page.evaluate(path=>window.cameraEditor.openFile({path}),entry.path);
  await filterTable.waitFor();
  await page.getByRole('main',{name:'后处理系统',exact:true}).waitFor();
  assert.equal((await choices()).includes(filter.documentId),false);
  await currentFolder(postDirectory).waitFor();
  const docs=(await state()).docs;
  assert.ok(docs.find(doc=>doc.path===rig).dirty&&docs.find(doc=>doc.path===entry.path).dirty);
  const openSharedCurve=async()=>{
   await search.fill(curve.path);
   await tile(curve.path).dblclick();
   const curvePanel=page.getByRole('tabpanel',{name:curve.path,exact:true});
   await curvePanel.waitFor();
   return curvePanel.getByLabel('曲线.P2.Y',{exact:true});
  };
  const curveValue=await openSharedCurve();
  await curveValue.fill('0.37');await curveValue.press('Enter');
  await until(async()=>JSON.parse((await state()).docs.find(doc=>doc.path===curve.path).text).P2.Y===0.37);
  await openSystem('玩法相机系统');
  assert.equal(await (await openSharedCurve()).inputValue(),'0.37');
  await page.evaluate(path=>window.cameraEditor.reveal(path),filter.path);
  await page.getByRole('main',{name:'后处理系统',exact:true}).waitFor();
  await currentFolder(postDirectory).waitFor();
  await page.locator(`[data-browser-path=${JSON.stringify(filter.path)}].selected`).waitFor();
  assert.equal((await state()).docs.filter(doc=>doc.path===curve.path&&doc.dirty).length,1);
  assert.deepEqual(errors,[]);
  console.log('PASS post workbench tables, filter parameters, mount changes, selection, scoped browsing and shared drafts.');
 }finally{
  await app.evaluate(({app})=>app.exit(0)).catch(()=>{});
  await app.close().catch(()=>{});
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
