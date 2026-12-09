const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { _electron: electron } = require('playwright');
const { fixture } = require('./framework-fixture.cjs');
async function until(check) {
  const end = Date.now()+45000;
  while (!await check()) {
    if (Date.now() >= end) throw Error('Timed out waiting for '+check);
    await new Promise(resolve=>setTimeout(resolve,100));
  }
}

(async () => {
  const project = await fixture();
  const { assets } = await project.getSnapshot();
  const effect = assets.find(a => a.documentId === 'Camera/EffectAssets/ViewpointVelocity/MovementSpeed.effect');
  const rig = assets.find(a => a.documentId === 'Camera/PreviewCamera/SelectRole/SelectRole.rig');
  await fs.mkdir(project.storage, { recursive: true });
  await fs.writeFile(path.join(project.storage, 'settings.json'), JSON.stringify({ recent: [project.workspaceRoot], showPipelineAssets: true }));
  const env = { ...process.env, CAMERA_EDITOR_TEST_DATA: project.storage };
  delete env.ELECTRON_RUN_AS_NODE;
  const launch = process.argv.includes('--packaged')
    ? { executablePath: path.resolve(process.env.CAMERA_EDITOR_TEST_EXE || 'release/win-unpacked/IC-Editor.exe') }
    : { args: [path.resolve('.')] };
  const app = await electron.launch({ ...launch, env });
  try {
    const main = await app.firstWindow();
    await main.getByRole('button',{name:'玩法相机系统',exact:true}).click();
    await main.locator('.asset-workbench-body').waitFor();
    const open = file => main.evaluate(path => window.cameraEditor.openFile({ path }), file);
    const child = app.waitForEvent('window');
    await open(effect.path);
    const editor = await child;
    const panel = editor.getByRole('tabpanel', { name: effect.path, exact: true });
    await panel.waitFor();
    const branch = panel.getByLabel('Source.Branch',{exact:true});
    assert.equal(await branch.inputValue(),effect.data.Source.Branch);
    assert.ok(!(await branch.locator('option').allTextContents()).includes('Viewpoint'));
    await branch.selectOption('CameraFrameworkRuntime');
    await panel.getByLabel('Source.Interface',{exact:true}).selectOption('GetCameraFOV');
    const filter = panel.getByLabel('Source.Filter',{exact:true});
    await filter.fill('#2');
    await filter.press('Enter');
    await editor.getByRole('button',{name:'保存',exact:true}).click();
    const savedSource = async () => JSON.parse((await project.read(effect.path)).text).Source;
    await until(async ()=>(await savedSource()).Filter==='#2');
    await until(async ()=>!(await main.evaluate(()=>window.cameraEditor.sessionState())).busy);
    assert.deepEqual(await savedSource(),{Branch:'CameraFrameworkRuntime',Filter:'#2',Interface:'GetCameraFOV',Params:[]});
    const axis = panel.locator('[data-effect-channel="AnchorLocOffset.X"]');
    const field = 'Outputs.AnchorLocOffset.X.Reference';
    const reference = axis.getByLabel(field, { exact: true });
    const height = () => axis.evaluate(row => row.getBoundingClientRect().height);
    const waitForChoice = value => editor.waitForFunction(value =>
      document.querySelector('[data-effect-channel="AnchorLocOffset.X"] .value-reference-input')?.dataset.reference === value, value);
    assert.equal(await panel.locator('[data-effect-channel="FOV"] .effect-reference').innerText(), '——');
    assert.ok(await reference.isDisabled());
    const initialHeight = await height();
    await axis.getByRole('checkbox').click();
    await editor.waitForFunction(() => document.querySelector('[data-effect-channel="AnchorLocOffset.X"]').dataset.written === 'true');
    assert.equal(await reference.inputValue(), 'World');
    assert.equal(await height(), initialHeight);
    await reference.selectOption('CurrentViewpoint');
    await axis.getByLabel(field+'.Slot').selectOption('socket_chest');
    await waitForChoice('CurrentViewpoint|socket_chest|Viewpoint');
    const socket = 'CurrentViewpoint|socket_chest|Socket';
    await axis.getByLabel(field+'.RotationSpace').selectOption('Socket');
    await waitForChoice(socket);
    assert.equal(await height(), initialHeight);
    await editor.keyboard.press('Control+z');
    await waitForChoice('CurrentViewpoint|socket_chest|Viewpoint');
    await editor.keyboard.press('Control+Shift+z');
    await waitForChoice(socket);
    await reference.selectOption('Camera');
    await waitForChoice('Camera');
    assert.equal(await axis.getByLabel(field+'.Slot').count(), 0);
    const axisRange = axis.getByLabel('Outputs.AnchorLocOffset.X.Range', {exact:true});
    await axisRange.fill('{12}');
    await axisRange.press('Enter');
    const removeCurve = axis.getByRole('button', {name:'移除常量映射曲线',exact:true});
    await removeCurve.waitFor();
    assert.equal(await height(), initialHeight);
    await removeCurve.click();
    await axis.getByRole('button', {name:'添加映射曲线',exact:true}).waitFor();
    assert.equal(await height(), initialHeight);
    await editor.getByRole('button', { name:'保存', exact:true }).click();
    const savedOutput = async () => JSON.parse((await project.read(effect.path)).text).Outputs['AnchorLocOffset.X'];
    const state = () => main.evaluate(() => window.cameraEditor.sessionState());
    const draft = async file => JSON.parse((await state()).docs.find(doc => doc.path === file).text);
    await until(async ()=>(await savedOutput())?.Reference === 'Camera' && !(await state()).busy);
    assert.ok(await panel.getByLabel('Outputs.RotationYaw.Range', { exact: true }).isDisabled());
    const waitDomain = value => until(async () => (await draft(effect.path)).Domain === value);
    const domain = panel.getByLabel('Domain', { exact: true });
    await domain.fill('[401,1400]');
    await domain.press('Enter');
    await waitDomain('[401,1400]');
    await editor.keyboard.press('Control+z');
    await waitDomain(effect.data.Domain);
    await editor.keyboard.press('Control+Shift+z');
    await waitDomain('[401,1400]');
    const range = panel.getByLabel('Outputs.FOV.Range', { exact: true });
    await range.fill('[0,50]');
    const win = await app.browserWindow(editor);
    await Promise.all([editor.waitForEvent('close'), win.evaluate(window=>window.close())]);
    assert.equal((await draft(effect.path)).Outputs.FOV.Range, '[0,50]');
    const nextWindow = app.waitForEvent('window');
    await open(effect.path);
    const reopened = await nextWindow;
    const restored = reopened.getByLabel(field, {exact:true});
    await restored.waitFor();
    assert.equal(await restored.inputValue(), 'Camera');
    assert.ok(await reopened.getByLabel('Outputs.AnchorLocOffset.Y.Reference', {exact:true}).isDisabled());
    await reopened.close();

    const transition=assets.find(a=>a.documentId==='Camera/ActionCamera/Dash/Values/Focus/Character/Dash_Player.transitionValue');
    const valueWindow=app.waitForEvent('window');
    await open(transition.path);
    const valueEditor=await valueWindow;
    const anchor=valueEditor.getByLabel('AnchorLocOffset.Reference',{exact:true});
    await anchor.selectOption('Camera');
    await until(async ()=>(await draft(transition.path)).Channels.AnchorLocOffset.Reference==='Camera');
    assert.equal(await valueEditor.getByLabel('RotationYaw.Reference',{exact:true}).locator('option[value="Camera"]').count(),0);
    await valueEditor.getByRole('button',{name:'保存',exact:true}).click();
    await until(async ()=>JSON.parse((await project.read(transition.path)).text).Channels.AnchorLocOffset.Reference==='Camera' && !(await state()).busy);
    await valueEditor.close();

    await open(rig.path);
    const graph = main.locator('[data-rig-graph]:visible');
    const node = id => graph.locator('[data-graph-node="asset:' + id + '"]');
    const rangeId = rig.data.Ranges[0].$ref.DocumentId;
    const pipeline = node(rig.data.Pipelines[0].$ref.DocumentId);
    await pipeline.locator('header').click({ button: 'right' });
    assert.ok(await graph.getByRole('menu').getByText(/至少保留一条管线/).isDisabled());
    await main.keyboard.press('Escape');
    await node(rangeId).locator('header').click({ button: 'right' });
    const menu = graph.getByRole('menu');
    for (const label of ['打开资产', '在目录中定位', '查看引用', '取消挂载']) {
      assert.ok(await menu.getByText(label, { exact: true }).isVisible());
    }
    await menu.getByText('查看引用', { exact: true }).click();
    await main.getByRole('dialog', { name: '资产引用' }).getByText('关闭', { exact: true }).click();
    await node(rangeId).locator('header').click();
    await main.keyboard.press('Backspace');
    await node(rangeId).waitFor({ state: 'detached' });
    assert.equal((await draft(rig.path)).Ranges.length, rig.data.Ranges.length - 1);
    await graph.getByRole('status').getByText('撤销', { exact: true }).click();
    await node(rangeId).waitFor();

    const enter = assets.find(a => a.documentId === rig.data.Processors.Input.Enter.$ref.DocumentId);
    const change = assets.find(a => a.documentId === rig.data.Processors.Input.Change.$ref.DocumentId);
    const valueId = enter.data.ValueAssets[0].$ref.DocumentId;
    await node(enter.documentId).locator('.graph-expand').click();
    await main.getByRole('button', { name: '适应视图', exact: true }).click();
    await node(valueId).locator('header').click();
    await main.keyboard.press('Backspace');
    // Only the Enter branch is expanded. Change still owns a separate mount.
    const enterOption = menu.getByText(path.basename(enter.path) + ' · ValueAssets.0', { exact: true });
    assert.ok(await menu.getByText(path.basename(change.path) + ' · ValueAssets.0', { exact: true }).isVisible());
    await enterOption.click();
    await node(valueId).waitFor({ state: 'detached' });
    assert.equal((await draft(enter.path)).ValueAssets.length, enter.data.ValueAssets.length - 1);
    assert.ok(!(await state()).docs.some(doc => doc.path === change.path && doc.dirty));
    await graph.getByRole('status').getByText('撤销', { exact: true }).click();
    await node(valueId).waitFor();
    console.log('PASS independent axis reference, row height, save/reopen, history and close, graph mount removal');
  } finally {
    project.close();
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
