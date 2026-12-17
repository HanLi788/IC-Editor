const { _electron: electron } = require('playwright');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const dgram = require('node:dgram');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const path = require('node:path');
const { fixture } = require('./framework-fixture.cjs');
const { readProject } = require('../electron/debugger/project.cjs');

async function availablePort() {
  const socket = dgram.createSocket('udp4');
  socket.bind(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return port;
}

async function main() {
  const workspaces = await Promise.all([fixture(), fixture()]);
  const [project, second] = workspaces;
  const packaged = process.argv.includes('--packaged');
  const port = await availablePort();
  const manual = { Id: 'manual-rotation', Branch: 'CameraFrameworkRuntime', Interface: 'GetCameraRotation', Params: [] };
  const env = { ...process.env, CAMERA_EDITOR_TEST_DATA: project.storage };
  delete env.ELECTRON_RUN_AS_NODE;
  let app, game;
  try {
    await fs.mkdir(project.storage, { recursive: true });
    await fs.writeFile(path.join(project.storage, 'settings.json'), JSON.stringify({ recent: [project.workspaceRoot] }));
    await fs.writeFile(path.join(project.workspaceRoot, 'ObjectHostingSystem/Debugger/Assets/Activation.json'),
      JSON.stringify({ IP: '127.0.0.1', Port: port, Samples: [manual] }));
    app = await electron.launch(packaged
      ? { executablePath: path.resolve(process.env.IC_EDITOR_DEBUGGER_TEST_APP || 'release/win-unpacked/IC-Editor.exe'), env }
      : { args: [path.resolve('.')], env });
    const page = await app.firstWindow();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const waitFor = predicate => page.waitForFunction(predicate, undefined, { timeout: 15000 });
    const menu = page.getByRole('menubar');
    await page.getByRole('button', { name: '通用调试器', exact: true }).click();
    const entry = page.getByRole('button', { name: '进入调试', exact: true });
    await entry.waitFor();
    assert.equal(await entry.isDisabled(), true);
    assert.equal(app.windows().length, 1);
    assert.deepEqual(await menu.locator('.chrome-root > button').allTextContents(), ['文件', '编辑', '视图', '主题', '字体', '工具', '语言']);
    await menu.getByRole('menuitem', { name: '工具', exact: true }).click();
    await menu.getByRole('menuitem', { name: '调试器设置', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '调试器设置' });
    await dialog.waitFor();
    assert.equal(await dialog.getByLabel('本机监听端口').inputValue(), String(port));
    await dialog.getByRole('button', { name: '取消' }).click();

    game = spawn(process.env.CAMERA_SOCKET_TEST_LUA || project.runtime,
      [path.resolve('tests/debugger-game-host.lua'), project.workspaceRoot], { env, windowsHide: true });
    game.stderr.pipe(process.stderr);
    await Promise.race([
      once(game.stdout, 'data').then(([message]) => assert.match(String(message), /READY/)),
      once(game, 'exit').then(([code]) => { throw Error('Lua debugger host exited: ' + code); })
    ]);
    await entry.click();
    await page.getByRole('button', { name: 'CameraFrameworkRuntime', exact: true }).click();
    await page.getByRole('checkbox', { name: '采样接口 GetCameraFOV', exact: true }).check();
    await page.getByRole('checkbox', { name: /^采样对象 / }).check();
    await waitFor(() => {
      const plot = document.querySelector('.plot-pane')?.dataset;
      return Number(plot?.lastFrame) - Number(plot?.firstFrame) >= 60;
    });
    assert.match(await page.locator('.info-pane tbody').innerText(), /GetCameraFOV/);
    assert.equal((await readProject(project.workspaceRoot, project.runtime)).activation.Samples.length, 2);
    await page.locator('.event-filter summary').click();
    await page.getByRole('group', { name: '显示事件' }).getByRole('checkbox', { name: /EnterStarted/ }).check();
    await page.locator('.event-filter summary').click();
    await fs.mkdir('test-results', { recursive: true });
    await page.screenshot({ path: packaged ? 'test-results/packaged-debugger-workbench.png' : 'test-results/debugger-workbench.png' });

    await page.getByRole('button', { name: '暂停', exact: true }).click();
    await page.locator('.cursor-a').waitFor();
    await page.locator('.cursor-b').waitFor();
    const cursors=page.locator('.cursor-handle');
    const positions=()=>cursors.evaluateAll(nodes=>nodes.map(node=>node.style.left));
    const pausedPositions=await positions();
    await page.evaluate(()=>window.cameraEditor.preferences({theme:'glaze'}));
    await waitFor(()=>{
      const canvas=document.querySelector('.xyplot');
      return [...canvas.getContext('2d').getImageData(0,0,1,1).data].join() === '240,244,238,255';
    });
    const colors=await cursors.evaluateAll(nodes=>nodes.map(node=>getComputedStyle(node).backgroundColor));
    assert.notEqual(colors[0],colors[1]);
    assert.deepEqual(colors,await page.locator('.read-a,.read-b').evaluateAll(nodes=>nodes.map(node=>getComputedStyle(node).color)));
    assert.deepEqual(await positions(),pausedPositions);
    await page.evaluate(()=>window.cameraEditor.preferences({theme:'graphite'}));
    await page.getByRole('button', { name: '继续', exact: true }).click();
    await page.getByRole('button', { name: '添加数据窗口', exact: true }).click();
    await page.getByLabel('窗口名称', { exact: true }).fill('FOV');
    await page.getByRole('button', { name: '确定', exact: true }).click();
    await page.getByRole('tab', { name: 'FOV', exact: true }).waitFor();
    await page.getByRole('tab', { name: '数据变化窗口', exact: true }).click();
    await waitFor(() => Number(document.querySelector('.plot-pane')?.dataset.lastFrame) > 0);

    await app.evaluate(({ dialog }, root) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [root] }); }, second.workspaceRoot);
    await menu.getByRole('menuitem', { name: '文件', exact: true }).click();
    await menu.getByRole('menuitem', { name: '打开工作区…' }).click();
    await entry.waitFor();
    assert.equal(await page.locator('.debug-path').getAttribute('title'), second.workspaceRoot);
    assert.equal(await entry.isDisabled(), true);
    assert.deepEqual((await readProject(project.workspaceRoot, project.runtime)).activation.Samples, [manual]);
    await page.getByRole('button', { name: '返回首页', exact: true }).click();
    await page.getByRole('button', { name: '通用调试器', exact: true }).waitFor();
    assert.equal(await page.locator('.home-path').getAttribute('title'), second.workspaceRoot);
    await page.getByRole('button', { name: '玩法相机系统', exact: true }).click();
    await page.locator('.asset-workbench').waitFor();
    assert.equal(app.windows().length, 1);
    assert.deepEqual(errors, []);
    console.log('Same-window debugger, shared menus, live curves, A/B, tabs and workspace cleanup passed.');
  } finally {
    await app?.close();
    if (game && game.exitCode === null && game.signalCode === null) {
      game.kill();
      await once(game, 'exit');
    }
    for (const workspace of workspaces) workspace.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
