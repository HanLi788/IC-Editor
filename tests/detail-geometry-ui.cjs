const {_electron:electron}=require('playwright'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {fixture}=require('./framework-fixture.cjs');
(async()=>{
 const project=await fixture();await fs.mkdir(project.storage,{recursive:true});await fs.writeFile(path.join(project.storage,'settings.json'),JSON.stringify({recent:[project.workspaceRoot]}));
 const env={...process.env,CAMERA_EDITOR_TEST_DATA:project.storage};delete env.ELECTRON_RUN_AS_NODE;
 const packaged=process.argv.includes('--packaged'),prefix=packaged?'packaged-':'';
 const app=await electron.launch(packaged?{executablePath:path.resolve(process.env.IC_EDITOR_TEST_EXE||'release/win-unpacked/IC-Editor.exe'),env}:{args:[path.resolve('.')],env}),main=await app.firstWindow(),errors=[];main.setDefaultTimeout(30000);main.on('pageerror',e=>errors.push(e.message));
 const file='Assets/PostProcessingSystem/Base/XinShouCun/Cave/Cave_1001.areaInput',base='Assets/GameplayCameraSystem/CameraAssets/ActionCamera/Dash/';
 const state=()=>main.evaluate(()=>window.cameraEditor.sessionState());
 let editor=main;
 const until=async callback=>{const end=Date.now()+20000;while(!await callback()){assert.ok(Date.now()<end,'UI did not settle');await new Promise(resolve=>setTimeout(resolve,40));}};
 const open=async file=>{await main.evaluate(file=>window.cameraEditor.openFile({path:file}),file);await until(()=>app.windows().length===2);editor=app.windows().find(w=>w!==main);const panel=editor.getByRole('tabpanel',{name:file,exact:true});await panel.waitFor();return panel;};
 const save=async()=>{await editor.getByRole('button',{name:'保存',exact:true}).click();await until(async()=>{const s=await state();return !s.busy&&s.docs.every(d=>!d.dirty);});};
 const shot=async name=>{await fs.mkdir('test-results',{recursive:true});await editor.screenshot({path:'test-results/'+prefix+name+'.png'});};
 const measure=panel=>panel.evaluate(node=>{const table=node.querySelector('.post-value-table');return {table:table.getBoundingClientRect().width,labelGaps:[...node.querySelectorAll('.fields.depth-0>.field')].map(field=>{const label=field.querySelector(':scope>label'),control=field.querySelector(':scope>.field-control');return {gap:control.getBoundingClientRect().left-label.getBoundingClientRect().right,label:label.getBoundingClientRect().width,text:label.textContent};}),name:node.querySelector('[aria-label=Name]').getBoundingClientRect().width,priority:node.querySelector('[aria-label=Priority]').getBoundingClientRect().width,slider:node.querySelector('.post-slider').getBoundingClientRect().width,number:node.querySelector('[data-post-channel] .number-box').getBoundingClientRect().width};});
 try{
  await main.getByRole('button',{name:'进入相机编辑',exact:true}).click();await main.locator('.asset-workbench-body').waitFor();const post=await open(file);
  assert.deepEqual(await post.locator('.post-value-table thead th').allTextContents(),['通道','调节','值','是否写入']);
  const initial=await measure(post);assert.equal(initial.name,200);assert.equal(initial.priority,100);assert.equal(initial.slider,240);assert.equal(initial.number,100);assert.ok(initial.labelGaps.every(x=>Math.abs(x.gap-8)<1));assert.ok(initial.labelGaps.find(x=>x.text==='名称').label<40);assert.ok(initial.table>=636);assert.equal(await post.locator('.post-value-table td').first().evaluate(node=>getComputedStyle(node).borderLeftWidth),'2px');
  await post.getByLabel('后处理分组',{exact:true}).selectOption('Vignette');await shot('detail-post-compact');
  const row=post.locator('[data-post-channel=VignetteSoftness]'),check=row.getByLabel('Outputs.VignetteSoftness.Write',{exact:true});if(!await check.isChecked())await check.click();await until(()=>check.isChecked());
  const number=row.getByLabel('Outputs.VignetteSoftness',{exact:true}),slider=row.getByLabel('Outputs.VignetteSoftness.Adjust',{exact:true});await until(async()=>!(await number.isDisabled()));
  const original=Number(await number.inputValue()),docBefore=(await state()).docs.find(d=>d.path===file),version=docBefore.version;
  const box=await slider.boundingBox();await editor.mouse.move(box.x+box.width*.3,box.y+box.height/2);await editor.mouse.down();await editor.mouse.move(box.x+box.width*.65,box.y+box.height/2,{steps:8});
  assert.equal((await state()).docs.find(d=>d.path===file).version,version);const preview=Number(await number.inputValue());assert.notEqual(preview,original);await editor.mouse.up();await until(async()=>(await state()).docs.find(d=>d.path===file).version===version+1);
  await editor.getByRole('button',{name:'撤销',exact:true}).click();await until(async()=>Number((await number.inputValue()))===original);await editor.getByRole('button',{name:'重做',exact:true}).click();await until(async()=>Number((await number.inputValue()))===preview);
  await number.fill('12.3456789012345');await save();assert.equal(JSON.parse((await project.read(file)).text).Outputs.VignetteSoftness,12.3456789012345);assert.ok(Number(await slider.getAttribute('max'))>=12.3456789012345);
  await number.fill('0');await number.press('Enter');await row.getByRole('alert').waitFor();assert.equal(JSON.parse((await project.read(file)).text).Outputs.VignetteSoftness,12.3456789012345);await number.press('Escape');
  await slider.press('ArrowLeft');await until(async()=>Number(await number.inputValue())!==12.3456789012345);await save();
  await check.click();await until(async()=>await number.isDisabled());assert.equal(await slider.isDisabled(),true);await save();assert.equal(Object.hasOwn(JSON.parse((await project.read(file)).text).Outputs,'VignetteSoftness'),false);
  // Widths remain CSS pixel constants across window resizing and detail scaling.
  for(const width of [1920,900]){await app.evaluate(({BrowserWindow},width)=>BrowserWindow.getFocusedWindow().setSize(width,980),width);await until(async()=>await editor.evaluate(()=>innerWidth)===width-16||await editor.evaluate(()=>innerWidth)===width);const current=await measure(post);assert.ok(current.table>=636);for(const key of ['name','priority','slider','number'])assert.ok(Math.abs(current[key]-initial[key])<1,key);}
  await post.evaluate(node=>node.style.zoom='1.25');assert.ok(Math.abs((await measure(post)).slider-300)<1);await post.evaluate(node=>node.style.zoom='');
  const value=await open(base+'ValueAssets/Focus/Character/Dash_Player.transitionValue');await value.getByLabel('AnchorLocOffset.Value.X',{exact:true}).waitFor();const tableWidth=await value.locator('.value-table').evaluate(el=>el.getBoundingClientRect().width);assert.ok(tableWidth>1000);assert.equal(await value.locator('.value-table').evaluate(el=>el.closest('.asset-form-scroll').scrollWidth>el.closest('.asset-form-scroll').clientWidth),true);await shot('detail-value-narrow');
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getFocusedWindow().setSize(1920,980));
  const numeric=await open('Assets/PostProcessingSystem/Add/Actor/Characters/LuaPlayer/Movement/ViewpointVelocity/MovementSpeed.numEffect');assert.equal(await numeric.locator('input[type=range]').count(),0);assert.equal(await numeric.locator('.post-numeric-table thead th').count(),4);
  const mapPath='Assets/PostProcessingSystem/Base/XinShouCun/XinShouCun_10002.mapInput';
  const map=await open(mapPath);
  await map.getByLabel('MapId',{exact:true}).fill('71002');await save();
  await map.getByRole('button',{name:'添加挂载 AreaInputs'}).click();
  await editor.getByRole('dialog').getByTitle(file,{exact:true}).click();await save();
  const savedMap=JSON.parse((await project.read(mapPath)).text);
  assert.equal(savedMap.MapId,71002);assert.equal(savedMap.AreaInputs[0].$ref.DocumentId,file.slice(7));
  const manifest=await open('Assets/PostProcessingSystem/Framework.postProcessing');
  await manifest.locator('[data-mount="Processors.VirtualInput.Assets"]').waitFor();
  await manifest.getByRole('button',{name:'World',exact:true}).dblclick();
  assert.equal(await manifest.getByLabel('Processors.VirtualInput.Assets.0.Context',{exact:true}).inputValue(),'World');
  await manifest.getByLabel('Processors.VirtualInput.Assets.0.Context',{exact:true}).press('Escape');
  const areaPanel=await open(file);
  await areaPanel.getByLabel('AreaId',{exact:true}).fill('72001');await save();
  assert.equal(JSON.parse((await project.read(file)).text).AreaId,72001);
  assert.equal(await (await open(mapPath)).getByLabel('MapId',{exact:true}).inputValue(),'71002');
  assert.deepEqual((await project.validate()).issues,[]);assert.deepEqual(errors,[]);console.log('PASS intrinsic labels, fixed CSS pixel controls/tables, resizing/zoom/scroll, shared slider-number draft, single-gesture undo, native hard bounds, precise Save and unchanged numeric effect expressions');
 }catch(error){await shot('detail-geometry-failure').catch(()=>{});throw error;}
 finally{project.close();await app.evaluate(({app})=>app.exit(0)).catch(()=>{});await app.close().catch(()=>{});}
})().catch(error=>{console.error(error);process.exitCode=1;});
