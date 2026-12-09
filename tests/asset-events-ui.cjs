const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { _electron } = require('playwright');
const { fixture } = require('./framework-fixture.cjs');
const { setTimeout: delay } = require('node:timers/promises');

(async () => {
  const project = await fixture();
  const { assets, effectCatalog } = project.current;
  const rig = assets.find(asset => asset.type === 'Rig' && asset.data.Events?.Enter === 'Character.Player.JogStarted');
  assert.ok(rig && effectCatalog.eventPaths.includes(rig.data.Events.Enter), 'An event-enabled camera workspace is required');
  assert.deepEqual((await project.validate()).issues, []);
  const eventFile = path.join(project.workspaceRoot, 'EventBus/Events.lua');
  const original = await fs.readFile(eventFile, 'utf8');
  await fs.mkdir(project.storage, { recursive: true });
  await fs.writeFile(path.join(project.storage, 'settings.json'), JSON.stringify({recent:[project.workspaceRoot]}));
  project.close();
  const env = { ...process.env, CAMERA_EDITOR_TEST_DATA:project.storage };
  delete env.ELECTRON_RUN_AS_NODE;
  const packaged = process.argv.includes('--packaged');
  const app = await _electron.launch(packaged ? {executablePath:path.resolve('release/win-unpacked/IC-Editor.exe'),env} : {args:[path.resolve('.')],env});
  try {
    const main = await app.firstWindow();
    async function waitDocument(file, matches) {
      const deadline = Date.now()+30000;
      for (;;) {
        const state = await main.evaluate(()=>window.cameraEditor.sessionState());
        const doc = state.docs.find(doc=>doc.path===file);
        if(doc && matches(JSON.parse(doc.text),doc))return;
        for(const page of app.windows()){
          const error=page.getByRole('alertdialog',{name:'操作未完成'});
          if(await error.isVisible())assert.fail(await error.innerText());
        }
        assert.ok(Date.now()<deadline,'Document did not settle: '+file);
        await delay(60);
      }
    }
    await main.getByRole('button',{name:'玩法相机系统',exact:true}).click();
    await main.locator('.asset-workbench-body').waitFor();
    async function open(asset) {
      await main.evaluate(file=>window.cameraEditor.openFile({path:file}),asset.path);
      const page = asset.type==='Rig' ? main : app.windows().find(page=>page!==main) || await app.waitForEvent('window');
      const panel = page.getByRole('tabpanel',{name:asset.path,exact:true});
      await panel.waitFor();
      if(asset.type==='Rig')await panel.getByRole('button',{name:'完整编辑',exact:true}).click();
      return panel;
    }
    const panel = await open(rig);
    const enter = panel.getByRole('button',{name:'进入事件',exact:true});
    const dialog = panel.getByRole('dialog',{name:'进入事件',exact:true});
    const appearance = await enter.evaluate(button=>{
      const style = getComputedStyle(button);
      return {border:style.borderTopWidth,color:style.borderTopColor,background:style.backgroundImage};
    });
    assert.equal(appearance.border,'1px');
    assert.notEqual(appearance.color,'rgba(0, 0, 0, 0)');
    assert.match(appearance.background,/linear-gradient/);
    await fs.mkdir('test-results',{recursive:true});
    await panel.locator('.asset-events').screenshot({path:'test-results/event-binding.png'});
    await enter.click();
    assert.ok(await dialog.getByRole('button',{name:rig.data.Events.Exit,exact:true}).isDisabled());
    const custom = 'EditorCheck.Look';
    const augmented = original.replace('return {','return {\n    EditorCheck = { Look = newEvent("EditorCheck.Look") },');
    assert.notEqual(augmented,original);
    await fs.writeFile(eventFile,augmented);
    await dialog.getByRole('searchbox').fill('check.look');
    await dialog.getByRole('button',{name:custom,exact:true}).click();
    await main.keyboard.press('Control+s');
    await waitDocument(rig.path,(asset,doc)=>asset.Events.Enter===custom && !doc.dirty);
    const saved = JSON.parse(await fs.readFile(path.join(project.root,rig.path),'utf8'));
    assert.deepEqual(saved.Events,{...rig.data.Events,Enter:custom});

    await fs.writeFile(eventFile,original);
    await panel.getByText('事件已不存在',{exact:true}).waitFor();
    assert.ok((await enter.textContent()).includes(custom));
    const invalid = await main.evaluate(()=>window.cameraEditor.validate());
    assert.ok(invalid.issues.some(issue=>issue.message.includes(custom)));
    await enter.click();
    await dialog.getByRole('searchbox').fill('JogStarted');
    await dialog.getByRole('searchbox').press('Enter');
    await waitDocument(rig.path,asset=>asset.Events.Enter===rig.data.Events.Enter);
    assert.deepEqual((await main.evaluate(()=>window.cameraEditor.validate())).issues,[]);
    await main.keyboard.press('Control+s');
    await waitDocument(rig.path,(asset,doc)=>asset.Events.Enter===rig.data.Events.Enter&&!doc.dirty);
    for(const type of ['MapInput','AreaInput','Filter']) {
      const asset=assets.find(asset=>asset.type===type);
      if(!asset)continue;
      const post=await open(asset);
      if(type==='Filter'&&!effectCatalog.filterEvents){
        assert.equal(await post.getByRole('button',{name:'进入事件',exact:true}).count(),0);
        const location=path.join(project.root,asset.path);
        await fs.writeFile(location,JSON.stringify({...asset.data,Events:{Enter:'',Exit:''}},null,2));
        await post.getByRole('button',{name:'清除旧滤镜事件',exact:true}).click();
        await waitDocument(asset.path,(value,doc)=>!Object.hasOwn(value,'Events')&&doc.dirty);
        const detail=app.windows().find(page=>page!==main);
        await detail.getByRole('button',{name:'保存',exact:true}).click();
        await waitDocument(asset.path,(value,doc)=>!Object.hasOwn(value,'Events')&&!doc.dirty);
        assert.equal(Object.hasOwn(JSON.parse(await fs.readFile(location,'utf8')),'Events'),false);
        continue;
      }
      await post.getByRole('button',{name:'进入事件',exact:true}).waitFor();
      assert.equal(await post.getByRole('button',{name:'更新事件',exact:true}).count(),0);
      if(asset.data.Events?.Enter && asset.data.Events?.Exit) {
        await post.getByRole('button',{name:'清除 进入事件',exact:true}).click();
        await post.getByText('请同时选择进入和退出事件',{exact:true}).waitFor();
        await post.getByRole('button',{name:'清除 退出事件',exact:true}).click();
        await waitDocument(asset.path,value=>!Object.hasOwn(value,'Events'));
      }
    }
    const idle = await open(assets.find(asset=>asset.type==='Rig' && asset.path.includes('/IdleCamera/')));
    assert.equal(await idle.getByRole('button',{name:'切换视点事件',exact:true}).count(),0);
    console.log('Validated event search, live registry refresh, draft and saved paths, stale references, clearing and supported asset types.');
  } finally {
    await app.evaluate(({app})=>app.exit(0)).catch(()=>{});
    await app.close().catch(()=>{});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
