const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {_electron:electron}=require('playwright');
const {fixture}=require('./framework-fixture.cjs');

(async()=>{
  const project=await fixture();
  const env={...process.env,CAMERA_EDITOR_TEST_DATA:project.storage};
  delete env.ELECTRON_RUN_AS_NODE;
  const app=await electron.launch({args:[path.resolve('.')],env});
  try {
    const main=await app.firstWindow();
    const source='Assets/GameplayCameraSystem/CameraAssets/ActionCamera/Dash/Dash.rig';
    const directory=path.dirname(path.join(project.root,source));
    await main.evaluate(root=>window.cameraEditor.openProject(root,'camera','gameplay'),project.workspaceRoot);
    await main.evaluate(file=>window.cameraEditor.openFile({path:file}),source);
    await main.keyboard.press('F11');
    await main.locator('[data-detail-fullscreen=true]').waitFor();
    await main.getByRole('menuitem',{name:'文件',exact:true}).click();
    await main.getByRole('menuitem',{name:'新建资产',exact:true}).click();
    const dialog=main.getByRole('dialog',{name:'新建资产',exact:true});
    assert.equal(await dialog.getByLabel('保存目录').inputValue(),directory);
    assert.equal(await dialog.getByLabel('模板',{exact:true}).count(),0);
    await dialog.getByLabel('资产类型').selectOption('Range');
    await dialog.getByLabel('名称',{exact:true}).fill('CleanRange');
    const outside=path.dirname(project.workspaceRoot);
    const target=path.join(directory,'RangeAssets');
    await app.evaluate(({dialog},paths)=>{
      globalThis.assetFolderStarts=[];
      dialog.showOpenDialog=async(_window,options)=>{
        globalThis.assetFolderStarts.push(options.defaultPath);
        const next=paths.shift();
        return {canceled:next===null,filePaths:next?[next]:[]};
      };
    },[null,outside,target]);
    const browse=dialog.getByRole('button',{name:'浏览…'}),save=dialog.getByRole('button',{name:'保存'});
    await browse.click();
    assert.equal(await dialog.getByLabel('保存目录').inputValue(),directory);
    await browse.click();
    await save.click();
    const notice=main.getByRole('alertdialog');
    await notice.getByText('当前目录脱离工作区，请重新选择。',{exact:true}).waitFor();
    await notice.getByRole('button',{name:'确定'}).click();
    assert.equal(await dialog.getByLabel('名称',{exact:true}).inputValue(),'CleanRange');
    assert.equal(await fs.stat(path.join(outside,'CleanRange.range')).catch(()=>null),null);
    await browse.click();
    await save.click();
    await dialog.waitFor({state:'detached'});
    const range=JSON.parse(await fs.readFile(path.join(target,'CleanRange.range'),'utf8'));
    assert.ok(Object.values(range.Channels).every(channel=>channel.bEnabled===false));
    assert.deepEqual(await app.evaluate(()=>globalThis.assetFolderStarts),[directory,directory,outside]);

    await main.evaluate(file=>window.cameraEditor.openFile({path:file}),source);
    const rig=main.getByRole('tabpanel',{name:source,exact:true});
    await rig.getByRole('region',{name:'四级归属'}).getByRole('button',{name:'范围',exact:true}).click();
    await main.getByRole('tabpanel').locator('.detail-table-heading').getByRole('button',{name:'添加',exact:true}).click();
    const picker=main.locator('.asset-picker');
    await picker.getByRole('button',{name:'新建资产',exact:true}).click();
    assert.equal(await dialog.getByLabel('保存目录').inputValue(),target);
    assert.equal(await dialog.getByLabel('资产类型').inputValue(),'Range');
    await dialog.getByLabel('名称',{exact:true}).fill('FieldRange');
    await save.click();
    await picker.waitFor({state:'detached'});
    await main.getByRole('tabpanel',{name:/FieldRange\.range$/}).getByRole('navigation',{name:'表格导航'}).waitFor();
    await main.keyboard.press('F11');await main.locator('[data-detail-fullscreen=false]').waitFor();
    await main.evaluate(file=>window.cameraEditor.discard(file),source);
    await main.evaluate(file=>window.cameraEditor.reveal(file),source);
    const browser=main.locator('.content-browser');
    await browser.locator('.browser-tile.selected').filter({hasText:'Dash'}).first().waitFor();
    const grid=browser.locator('.browser-grid');
    const blank=await grid.evaluate(node=>({x:node.clientWidth-3,y:node.clientHeight-3}));
    for(const [targetElement,clickOptions,expected] of [
      [grid,{position:blank},directory],
      [browser.locator('[data-browser-path="'+path.posix.dirname(source)+'/RangeAssets"]'),{},target]
    ]){
      await targetElement.click({button:'right',...clickOptions});
      const context=browser.getByRole('menu');
      await context.getByRole('button',{name:'新建资产',exact:true}).click();
      await context.getByRole('button',{name:'Range',exact:true}).click();
      assert.equal(await dialog.getByLabel('保存目录').inputValue(),expected);
      await dialog.getByRole('button',{name:'取消'}).click();
    }
    const smooth=project.current.assets.find(asset=>asset.type==='Smooth'&&asset.path.includes('/Dash/'));
    await main.evaluate(file=>window.cameraEditor.openFile({path:file}),smooth.path);
    const detail=main,panel=detail.getByRole('tabpanel',{name:smooth.path,exact:true});
    const field=panel.getByRole('combobox',{name:/^Channels\..*\.ResponseCurve$/}).first();
    const initial=await field.inputValue(),folder=path.posix.dirname(initial);
    const peer=project.current.assets.find(a=>a.type==='Curve'&&!project.current.assets.some(b=>b.path===folder+'/'+path.posix.basename(a.path)));
    const name=path.posix.basename(peer.path,'.curve'),created=folder+'/'+name+'.curve';
    const newCurve=detail.getByRole('dialog',{name:'新建资产',exact:true});
    await field.selectOption('@create');
    assert.equal(await newCurve.getByLabel('保存目录').inputValue(),path.join(project.root,folder));
    await newCurve.getByRole('button',{name:'取消',exact:true}).click();
    assert.equal(await field.inputValue(),initial);
    await field.selectOption('@create');
    await newCurve.getByLabel('名称',{exact:true}).fill(name);
    await newCurve.getByRole('button',{name:'保存',exact:true}).click();
    await newCurve.waitFor({state:'detached'});
    await detail.waitForFunction(([file,path])=>document.querySelector('[role=tabpanel][aria-label="'+file+'"] .curve-asset-select')?.value===path,[smooth.path,created]);
    const label=path=>field.locator('option[value='+JSON.stringify(path)+']').textContent();
    assert.notEqual(await label(peer.path),await label(created));
    const createdLink=field.locator('..').getByRole('link');
    assert.equal(await createdLink.getAttribute('title'),created);
    assert.equal(await createdLink.textContent(),await label(created));
    console.log('Verified browser, detail and field creation, native picker defaults, cancel and retry.');
  } finally {await app.evaluate(({app})=>app.exit(0)).catch(()=>{});await app.close();project.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
