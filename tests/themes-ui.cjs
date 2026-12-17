const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {_electron:electron}=require('playwright');
const themes=require('../electron/editor-themes.json');
const {fixture}=require('./framework-fixture.cjs');

const packaged=process.argv.includes('--packaged');
const shots=path.resolve('test-results',packaged?'themes-packaged':'themes');
const illustrated=Object.keys(themes).filter(id=>themes[id].illustrated);
const errors=[];

(async()=>{
 const project=await fixture();
 const {workspaceRoot,storage}=project;
 const smooth=project.current.assets.find(a=>a.documentId==='Camera/ActionCamera/Dash/SmoothAssets/Dash_Default.smooth');
 const curve=project.current.assets.find(a=>a.path.endsWith('/Bezier/EaseInOut.curve'));
 const effect=project.current.assets.find(a=>a.path.endsWith('/PostProcessing.effect'));
 project.close();
 await fs.mkdir(shots,{recursive:true});
 await fs.mkdir(storage,{recursive:true});
 const prefs=path.join(storage,'settings.json');
 const env={...process.env,CAMERA_EDITOR_TEST_DATA:storage};
 delete env.ELECTRON_RUN_AS_NODE;
 let app,page,win;
 async function launch(){
  app=await electron.launch(packaged?{executablePath:path.resolve('release/win-unpacked/IC-Editor.exe'),env}:{args:[path.resolve('.')],env});
  page=await app.firstWindow();
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(16000);
  win=await app.browserWindow(page);
  await win.evaluate(w=>{w.unmaximize();w.setContentSize(1560,960)});
  await page.locator('.home-modules').waitFor();
 }
 async function quit(){
  if(app)await app.evaluate(({app})=>app.exit(0)).catch(()=>{});
  app=null;
 }
 async function checkTheme(id,{persisted=true}={}){
  const expected=themes[id];
  await page.waitForFunction(id=>(document.documentElement.dataset.editorTheme||'graphite')===id,id);
  const actual=await page.evaluate(()=>{
   const root=getComputedStyle(document.documentElement);
   return [root.colorScheme,root.getPropertyValue('--canvas').trim().toLowerCase()];
  });
  assert.deepEqual(actual,[expected.scheme,expected.canvas]);
  assert.equal(await app.evaluate(({nativeTheme})=>nativeTheme.themeSource),expected.scheme);
  assert.equal((await win.evaluate(w=>w.getBackgroundColor())).toLowerCase(),expected.canvas);
  assert.equal(await page.evaluate(async()=>(await window.cameraEditor.settings()).theme),id);
  if(persisted)assert.equal(JSON.parse(await fs.readFile(prefs,'utf8')).theme,id);
 }
 async function menuTheme(id){
  const bar=page.getByRole('menubar');
  await bar.getByRole('menuitem',{name:'主题',exact:true}).click();
  const themesMenu=bar.getByRole('menu',{name:'主题',exact:true});
  await themesMenu.waitFor();
  assert.equal(await themesMenu.getByRole('menuitemradio').count(),4);
  assert.equal(await themesMenu.getByRole('menuitemradio',{checked:true}).count(),1);
  const label=id==='tech'?'科技（默认）':themes[id].zh;
  await themesMenu.getByRole('menuitemradio',{name:label,exact:true}).click();
  await checkTheme(id);
 }
 async function apply(id){
  await page.evaluate(theme=>window.cameraEditor.preferences({theme}),id);
  await checkTheme(id);
 }
 async function shot(id,view){
  await page.evaluate(async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))});
  await page.screenshot({path:path.join(shots,id+'-'+view+'.png'),animations:'disabled',caret:'hide'});
 }
 const home=()=>page.locator('.home-modules');
 async function checkHome(id){
  const dims=await home().evaluate(async node=>{
   const url=getComputedStyle(node).backgroundImage.match(/url\("([^"]+)"\)/)?.[1];
   if(!url)return null;
   const image=new Image();image.src=url;await image.decode();
   return [image.naturalWidth,image.naturalHeight];
  });
  if(themes[id].illustrated){
   assert.ok(dims&&dims[0]>1500&&dims[1]>600);
   assert.equal(await page.locator('.window-theme').innerText(),themes[id].zh);
  }else{
   assert.equal(dims,null);
   assert.equal(await page.locator('.window-theme').count(),0);
  }
 }
 async function open(asset){
  await page.evaluate(path=>window.cameraEditor.openFile({path}),asset.path);
  const panel=page.getByRole('tabpanel',{name:asset.path,exact:true});await panel.waitFor();return panel;
 }
 try{
  await launch();
  await checkTheme('tech',{persisted:false});await checkHome('tech');
  await menuTheme('graphite');
  await quit();await launch();
  await checkTheme('graphite');await checkHome('graphite');
  await quit();
  await fs.writeFile(prefs,JSON.stringify({recent:[workspaceRoot],theme:'retired-theme'}));
  await launch();
  await checkTheme('tech',{persisted:false});await checkHome('tech');
  const menuLabels=()=>page.getByRole('menubar').locator('.chrome-root > button').allTextContents();
  assert.deepEqual(await menuLabels(),['文件','编辑','视图','主题','字体','工具','语言']);
  assert.deepEqual(Object.keys(themes),['graphite','glaze','amber','tech']);
  await assert.rejects(page.evaluate(()=>window.cameraEditor.preferences({theme:'retired-theme'})),/未知主题/);
  const originalFont=await page.evaluate(()=>getComputedStyle(document.documentElement).fontSize);
  for(const id of Object.keys(themes)){
   await menuTheme(id);await checkHome(id);
   assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).fontSize),originalFont);
   if(themes[id].illustrated){
    await page.locator('.home-gameplay').hover();
    await shot(id,'home');
   }
  }
  await quit();await launch();
  await checkTheme('tech');await checkHome('tech');
  await page.evaluate(()=>window.cameraEditor.preferences({language:'en'}));
  await page.getByText(themes.tech.en,{exact:true}).waitFor();
  assert.deepEqual(await menuLabels(),['File','Edit','View','Theme','Font','Tools','Language']);
  await win.evaluate(w=>w.setContentSize(900,680));
  await page.waitForFunction(()=>innerWidth<=900);
  const bar=page.getByRole('menubar');
  const menuItem=name=>bar.getByRole('menuitem',{name,exact:true});
  await menuItem('Theme').click();
  await bar.getByRole('menuitemradio',{name:'Tech (default)',exact:true,checked:true}).waitFor();
  await bar.getByRole('menuitemradio').first().press('ArrowRight');
  await bar.getByRole('menu',{name:'Font',exact:true}).waitFor();
  await menuItem('Base font size').hover();
  await bar.getByRole('menuitemradio',{name:'24 px',exact:true}).click();
  await page.waitForFunction(()=>document.documentElement.style.fontSize==='24px');
  await menuItem('Font').click();
  for(const name of ['Chinese font','Western font']){
   await menuItem(name).hover();
   const list=bar.getByRole('menu',{name,exact:true});
   await list.waitFor();
   assert.ok(await list.evaluate(el=>{
    const bounds=el.getBoundingClientRect();
    return bounds.left>=0&&bounds.right<=innerWidth&&bounds.bottom<=innerHeight;
   }));
  }
  await menuItem('Restore default fonts').click();
  await page.waitForFunction(()=>document.documentElement.style.fontSize==='12px');
  await checkTheme('tech');
  const buttons=home().getByRole('button');
  assert.equal(await buttons.count(),4);
  assert.ok(await buttons.evaluateAll(all=>all.every(b=>b.scrollWidth<=b.clientWidth+1&&b.getBoundingClientRect().height>0)));
  assert.ok(await home().locator('.home-module-title').evaluateAll(labels=>labels.every(label=>{
   const text=document.createRange();text.selectNodeContents(label);
   return text.getBoundingClientRect().right+5<label.nextElementSibling.getBoundingClientRect().left;
  })));
  await page.locator('.home-post').focus();
  await page.keyboard.press('Tab');
  assert.ok(await page.locator('.home-debugger').evaluate(b=>b.matches(':focus-visible')));
  await shot('tech','compact');
  await win.evaluate(w=>w.setContentSize(1560,960));
  await page.evaluate(()=>window.cameraEditor.preferences({language:'zh'}));
  await page.getByRole('button',{name:'玩法相机系统',exact:true}).click();
  await page.locator('.asset-workbench-body').waitFor();
  await page.evaluate(path=>window.cameraEditor.reveal(path),smooth.path);
  const sm=await open(smooth);
  await sm.getByLabel('Distance.MaxLag',{exact:true}).focus();
  for(const id of illustrated){
   await apply(id);await shot(id,'smooth');
  }
  await page.evaluate(path=>window.cameraEditor.reveal(path),curve.path);
  const cv=await open(curve);
  const handle=cv.locator('circle[data-control-point="1"]').first();
  await handle.waitFor();
  for(const id of illustrated){
   await apply(id);
   assert.ok(await handle.evaluate(el=>{
    const point=getComputedStyle(el).stroke;
    return point!==getComputedStyle(el.closest('svg').querySelector('path[stroke="var(--accent)"]')).stroke;
   }));
   await shot(id,'curve');
  }
  await page.evaluate(path=>window.cameraEditor.reveal(path),effect.path);
  const ep=await open(effect);
  await ep.getByRole('region',{name:'三级归属'}).getByRole('button',{name:'曝光',exact:true}).click();
  const row=ep.locator('[data-post-channel="Exposure.ExposureCompensation"]');
  await row.waitFor();
  for(const id of illustrated){await apply(id);await shot(id,'effect')}
  await row.locator('.effect-channel-bind').click();
  const graph=page.locator('dialog[open] .effect-mapping-plot');
  await graph.waitFor();
  const colors=new Set();
  for(const id of Object.keys(themes)){
   await apply(id);
   colors.add(await graph.locator('.mapping-path').first().evaluate(el=>getComputedStyle(el).stroke));
   if(themes[id].illustrated)await shot(id,'mapping');
  }
  assert.equal(colors.size,Object.keys(themes).length);
  await page.keyboard.press('Escape');await graph.waitFor({state:'hidden'});
  await menuTheme('graphite');
  assert.deepEqual(errors,[]);
  console.log('PASS all theme menus, home art, native scheme, restart, compact English layout, fonts, keyboard, tables, curves and live dialog switching');
 }catch(e){
  await page?.screenshot({path:path.join(shots,'failure.png')}).catch(()=>{});throw e;
 }finally{await quit()}
})().catch(e=>{console.error(e);process.exitCode=1});
