const {_electron:electron}=require('playwright'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {fixture}=require('./framework-fixture.cjs');
(async()=>{
 const first=await fixture(),second=await fixture(),packaged=process.argv.includes('--packaged'),prefix=packaged?'packaged-':'';
 const settings=path.join(first.storage,'settings.json');
 await fs.mkdir(first.storage,{recursive:true});await fs.writeFile(settings,JSON.stringify({recent:[],theme:'graphite'}));
 const env={...process.env,CAMERA_EDITOR_TEST_DATA:first.storage};delete env.ELECTRON_RUN_AS_NODE;
 const app=await electron.launch(packaged?{executablePath:path.resolve('release/win-unpacked/IC-Editor.exe'),env}:{args:[path.resolve('.')],env}),main=await app.firstWindow(),errors=[];
 main.setDefaultTimeout(30000);main.on('pageerror',error=>errors.push(error.message));
 const loading=main.getByRole('status',{name:'正在加载工作区…',exact:true});
 const state=()=>main.evaluate(()=>window.cameraEditor.bootstrap());
 const begin=root=>main.evaluate(root=>{window.switchAttempt=window.cameraEditor.openProject(root).then(()=>({ok:true}),error=>({error:error.message}));},root);
 const finish=()=>main.evaluate(()=>window.switchAttempt);
 const shot=async name=>{await fs.mkdir('test-results',{recursive:true});await main.screenshot({path:'test-results/'+prefix+name+'.png'});};
 const rig='Assets/GameplayCameraSystem/CameraAssets/ActionCamera/Dash/Dash.rig';
 try{
  const enter=main.getByRole('button',{name:'玩法相机系统',exact:true});
  await app.evaluate(({dialog},root)=>{
   globalThis.welcomePickerCalls=0;
   dialog.showOpenDialog=async()=>++globalThis.welcomePickerCalls===1
    ?{canceled:true,filePaths:[]}
    :{canceled:false,filePaths:[root]};
  },first.workspaceRoot);
  await enter.waitFor();
  assert.equal(await main.getByRole('combobox',{name:'最近工作区'}).isDisabled(),true);
  await enter.click();
  await main.waitForFunction(()=>!document.querySelector('.home-module')?.disabled);
  assert.equal(await app.evaluate(()=>globalThis.welcomePickerCalls),1);
  assert.equal(await loading.count(),0);
  assert.equal((await state()).project,null);

  const missing=path.join(first.workspaceRoot,'MissingWorkspace');
  await fs.writeFile(settings,JSON.stringify({recent:[missing],theme:'graphite'}));
  await main.reload();
  await main.locator('.home-path').waitFor();
  assert.equal(await main.locator('.home-path').getAttribute('title'),missing);
  await enter.click();await loading.waitFor();
  assert.equal(await app.evaluate(()=>globalThis.welcomePickerCalls),2);
  assert.equal((await state()).workspaceLoading,true);await loading.getByRole('progressbar',{name:'加载进度'}).waitFor();
  assert.equal(await main.locator('.home-screen').evaluate(node=>node.inert),true);
  assert.equal(await loading.locator('h1').innerText(),'正在加载工作区…');assert.equal((await loading.innerText()).includes(first.workspaceRoot),false);
  await shot('workspace-loading-first');await loading.waitFor({state:'detached'});await main.locator('.asset-workbench-body').waitFor();
  assert.equal((await state()).project.workspaceRoot,first.workspaceRoot);
  await main.getByRole('button',{name:'返回首页',exact:true}).click();
  await main.locator('.home-path').waitFor();
  assert.equal(await main.locator('.home-path').getAttribute('title'),first.workspaceRoot);
  await shot('workspace-welcome-entry');
  await app.evaluate(({dialog})=>{dialog.showOpenDialog=async()=>{
    globalThis.welcomePickerCalls++;
    return {canceled:true,filePaths:[]};
  };});
  await main.getByRole('button',{name:'浏览…',exact:true}).click();
  await main.waitForFunction(()=>!document.querySelector('.home-module')?.disabled);
  assert.equal(await app.evaluate(()=>globalThis.welcomePickerCalls),3);
  const history=main.getByRole('combobox',{name:'最近工作区'});
  await app.evaluate(({dialog},folder)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[folder]});},path.join(second.workspaceRoot,'InputSystem'));
  await main.getByRole('button',{name:'浏览…',exact:true}).click();
  await main.waitForFunction(root=>document.querySelector('.home-path')?.title===root,second.workspaceRoot);
  assert.equal((await state()).project.workspaceRoot,first.workspaceRoot);
  await history.selectOption(first.workspaceRoot);
  await main.waitForFunction(root=>document.querySelector('.home-path')?.title===root,first.workspaceRoot);
  assert.equal((await state()).settings.recent[0],first.workspaceRoot);
  assert.equal(await main.locator('.home-path').textContent(),first.workspaceRoot);
  const pathFonts=await main.locator('.home-workspace').evaluate(panel=>{
   const typography=selector=>{
    const {fontFamily,fontStyle,fontSize}=getComputedStyle(panel.querySelector(selector));
    return {fontFamily,fontStyle,fontSize};
   };
   return ['.home-path','.home-history select'].map(typography);
  });
  assert.match(pathFonts[0].fontFamily,/EditorWestern, EditorChinese/);
  assert.deepEqual(pathFonts[0],pathFonts[1]);
  const cards=main.locator('.home-module');
  assert.deepEqual(await cards.allTextContents(),['输入系统','玩法相机系统','后处理系统','通用调试器']);
  const assertCompactHome=async()=>{
   const {insets,panels,spacing,pathWidth,boxes,room,overflow}=await main.locator('.home-screen').evaluate(screen=>{
    const rect=selector=>screen.querySelector(selector).getBoundingClientRect();
    const viewport=screen.getBoundingClientRect(),layout=rect('.home-layout');
    const workspace=rect('.home-workspace'),systems=rect('.home-modules'),launch=rect('.split-launch');
    return {
     insets:[layout.left-viewport.left,layout.top-viewport.top,viewport.right-layout.right,viewport.bottom-layout.bottom],
     panels:[workspace.width,systems.width,launch.width],
     spacing:[systems.top-workspace.bottom,launch.top-systems.bottom,layout.bottom-launch.bottom],
     pathWidth:rect('.home-path').width,
     boxes:[...screen.querySelectorAll('.home-module')].map(card=>card.getBoundingClientRect().height),
     room:systems.bottom-[...screen.querySelectorAll('.home-module')].at(-1).getBoundingClientRect().bottom,
     overflow:screen.scrollWidth-screen.clientWidth,
    };
   });
   assert.ok(insets.every(inset=>Math.abs(inset-16)<1));
   assert.ok(panels.every(width=>Math.abs(width-panels[0])<1));
   assert.deepEqual(spacing,[12,12,0]);
   assert.ok(pathWidth>260,'The current path should have room to expand');
   assert.ok(boxes.every(height=>Math.abs(height-88)<1));
   assert.ok(room>=12,'The module list should preserve its bottom padding at normal zoom');
   assert.equal(overflow,0);
  };
  await assertCompactHome();
  const launch=main.getByRole('button',{name:'分屏协作',exact:true});
  const animation=()=>launch.evaluate(el=>getComputedStyle(el).animationName);
  await main.mouse.move(0,0);await main.emulateMedia({reducedMotion:'no-preference'});
  assert.equal(await animation(),'split-launch-breathe');
  await launch.hover();assert.equal(await animation(),'none');
  await main.mouse.move(0,0);await main.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await animation(),'none');await main.emulateMedia({reducedMotion:null});
  const normalSize=await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].getSize());
  const normalViewport=await main.evaluate(()=>innerWidth);
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(900,680));
  await main.waitForFunction(()=>innerWidth<=910&&innerHeight<=690);
  await assertCompactHome();
  await shot('workspace-welcome-compact-minimum');
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1.35));
  await main.waitForFunction(()=>innerWidth<=740);
  const narrow=await main.locator('.home-screen').evaluate(screen=>{
   const path=screen.querySelector('.home-path').getBoundingClientRect();
   const actions=screen.querySelector('.home-workspace-actions').getBoundingClientRect();
   return {pathOnOwnRow:path.bottom<=actions.top&&Math.abs(path.width-actions.width)<1,overflow:screen.scrollWidth-screen.clientWidth};
  });
  assert.deepEqual(narrow,{pathOnOwnRow:true,overflow:0});
  assert.ok(await launch.evaluate(el=>Math.abs(innerHeight-el.getBoundingClientRect().bottom-16)<1));
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1));
  await app.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setSize(...size),normalSize);
  await main.waitForFunction(width=>innerWidth===width,normalViewport);
  await enter.click();await main.locator('.asset-workbench-body').waitFor();
  assert.equal(await app.evaluate(()=>globalThis.welcomePickerCalls),3);
  await main.evaluate(file=>window.cameraEditor.openFile({path:file}),rig);await main.getByRole('tabpanel',{name:rig,exact:true}).waitFor();
  console.log('PASS welcome entry, missing workspace fallback, folder cancellation and loading screen');

  // A failed switch must preserve the existing workspace, tabs and usable validator.
  await app.evaluate(({app})=>{
   const load=process.mainModule.require.bind(process.mainModule),{Project}=load(load('node:path').join(app.getAppPath(),'electron/project.cjs'));
   const warmup=Project.prototype.warmup;let fail=true;
   Project.prototype.warmup=async function(...args){if(fail){fail=false;await new Promise(resolve=>setTimeout(resolve,350));throw Error('injected initialization failure');}return warmup.apply(this,args);};
  });
  await begin(second.workspaceRoot);await loading.waitFor();await shot('workspace-loading-switch');
  assert.equal(await main.locator('.app-shell').evaluate(node=>node.inert),true);
  await assert.rejects(()=>main.evaluate(file=>window.cameraEditor.openFile({path:file}),rig),/正在加载工作区/);
  await assert.rejects(()=>main.evaluate(root=>window.cameraEditor.openProject(root),first.workspaceRoot),/正在加载工作区/);
  const failed=await finish();assert.match(failed.error,/injected initialization failure/);await loading.waitFor({state:'detached'});
  const retained=await state();assert.equal(retained.workspaceLoading,false);assert.equal(retained.project.workspaceRoot,first.workspaceRoot);assert.equal(retained.meta.file,rig);
  assert.equal(await main.locator('.app-shell').evaluate(node=>node.inert),false);assert.deepEqual((await main.evaluate(()=>window.cameraEditor.validate())).issues,[]);
  console.log('PASS initialization failure returns to the original workspace and blocks overlapping actions');

  await begin(second.workspaceRoot);await loading.waitFor();assert.equal((await finish()).ok,true);await loading.waitFor({state:'detached'});
  const switched=await state();assert.equal(switched.project.workspaceRoot,second.workspaceRoot);
  const entry=switched.project.assets.find(asset=>asset.type==='Camera').path;
  assert.deepEqual(switched.meta.tabs.map(tab=>[tab.path,tab.pinned]),[[entry,true]]);assert.equal(switched.meta.file,entry);assert.equal(switched.workspaceLoading,false);
  const openWorkspace=async()=>{
   await main.getByRole('menuitem',{name:'文件',exact:true}).click();
   await main.getByRole('menuitem',{name:'打开工作区…',exact:true}).click();
  };
  await app.evaluate(({dialog},root)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[root]});},path.join(second.workspaceRoot,'MissingWorkspace'));
  await openWorkspace();const failure=main.getByRole('alertdialog',{name:'操作未完成'});await failure.waitFor();
  assert.equal(await loading.count(),0);assert.equal((await state()).project.workspaceRoot,second.workspaceRoot);await failure.getByRole('button',{name:'关闭',exact:true}).click();
  // Directory selection cancellation must leave the editor visible without starting a load.
  await app.evaluate(({dialog})=>{dialog.showOpenDialog=async()=>({canceled:true,filePaths:[]});});
  assert.equal(await main.evaluate(()=>window.cameraEditor.chooseProject()),null);assert.equal(await loading.count(),0);
  await openWorkspace();assert.equal(await loading.count(),0);
  assert.deepEqual(errors,[]);await shot('workspace-loading-complete');console.log('PASS successful switch and cancelled folder selection');
 }catch(error){await shot('workspace-loading-failure').catch(()=>{});throw error;}
 finally{first.close();second.close();await app.evaluate(({app})=>app.exit(0)).catch(()=>{});await app.close().catch(()=>{});}
})().catch(error=>{console.error(error);process.exitCode=1;});
