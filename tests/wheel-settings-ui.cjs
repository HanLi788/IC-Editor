const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {setTimeout:delay} = require('node:timers/promises');
const {_electron:electron} = require('playwright');
const {fixture} = require('./framework-fixture.cjs');

const file = 'Assets/GameplayCameraSystem/CameraAssets/ActionCamera/Dash/ValueAssets/Focus/Character/Dash_Player.transitionValue';
const name = 'Duration 滚轮设置';

async function until(check) {
  const deadline = Date.now()+20000;
  while (!await check()) {
    assert.ok(Date.now()<deadline,'Wheel settings UI did not settle');
    await delay(40);
  }
}

(async () => {
  const project = await fixture();
  const original = (await project.read(file)).text;
  const current = JSON.parse(original).Duration;
  assert.equal(current,0.2);
  await fs.mkdir(project.storage,{recursive:true});
  await fs.writeFile(path.join(project.storage,'settings.json'),JSON.stringify({recent:[project.workspaceRoot]}));
  project.close();
  const env = {...process.env,CAMERA_EDITOR_TEST_DATA:project.storage};
  delete env.ELECTRON_RUN_AS_NODE;
  const launch = () => electron.launch({args:[path.resolve('.')],env});
  const close = async app => {
    await app.evaluate(({app})=>app.exit(0)).catch(()=>{});
    await app.close().catch(()=>{});
  };
  async function open(app) {
    const main = await app.firstWindow();
    await main.getByRole('button',{name:'玩法相机系统',exact:true}).click();
    await main.locator('.asset-workbench-body').waitFor();
    await main.evaluate(file=>window.cameraEditor.openFile({path:file}),file);
    const editor = main;
    await editor.bringToFront();
    const field = editor.getByRole('textbox',{name:'Duration',exact:true});
    await field.waitFor();
    return {editor,field,trigger:editor.getByRole('button',{name,exact:true}),popup:editor.getByRole('dialog',{name,exact:true})};
  }
  const settings = async () => JSON.parse(await fs.readFile(path.join(project.storage,'settings.json'),'utf8')).wheelSettings;
  let app = await launch();
  try {
    let {editor,field,trigger,popup} = await open(app);
    await field.hover();
    await trigger.click();
    const low = popup.getByLabel('滚轮下限');
    const high = popup.getByLabel('滚轮上限');
    const step = popup.getByLabel('每格步长');
    await low.fill('-1');
    await popup.getByRole('button',{name:'确认',exact:true}).click();
    assert.equal(await popup.getByRole('alert').innerText(),'滚轮上下限必须在参数的合法范围内');
    await low.fill('0.26');
    await high.fill('0.25');
    await popup.getByRole('button',{name:'确认',exact:true}).click();
    assert.equal(await popup.getByRole('alert').innerText(),'最小值不能大于最大值');
    await low.fill('0.18');
    await step.fill('0');
    await popup.getByRole('button',{name:'确认',exact:true}).click();
    assert.equal(await popup.getByRole('alert').innerText(),'每格步长必须大于零');
    await step.fill('0.02');
    await fs.mkdir('test-results',{recursive:true});
    await editor.screenshot({path:'test-results/wheel-settings.png'});
    await step.press('Enter');
    await popup.waitFor({state:'detached'});
    const durationSettings=await settings();
    assert.deepEqual(Object.values(durationSettings),[{min:0.18,max:0.25,step:0.02}]);
    const scope=JSON.parse(Object.keys(durationSettings)[0]).slice(0,-1);
    assert.equal((await editor.evaluate(()=>window.cameraEditor.sessionState())).docs.some(doc=>doc.dirty),false);
    await close(app);

    app = await launch();
    ({editor,field,trigger,popup}=await open(app));
    await trigger.focus();
    await trigger.press('Enter');
    assert.equal(await popup.getByLabel('滚轮下限').inputValue(),'0.18');
    assert.equal(await popup.getByLabel('滚轮上限').inputValue(),'0.25');
    assert.equal(await popup.getByLabel('每格步长').inputValue(),'0.02');
    await popup.getByLabel('每格步长').fill('0.1');
    await popup.getByLabel('每格步长').press('Escape');
    await popup.waitFor({state:'detached'});
    assert.equal(Object.values(await settings())[0].step,0.02);

    async function wheel(delta,expected,modifier,target=field) {
      await editor.getByRole('tabpanel').locator('.detail-table-heading strong').first().click();
      await target.hover();
      await until(async()=>{
        const hover=await target.evaluate(el=>{
          const box=el.closest('.number-box');
          return {inside:box.matches(':hover'),ready:box.dataset.wheel==='ready'};
        });
        if(!hover.inside)await target.hover();
        return hover.inside&&hover.ready;
      });
      if(modifier)await editor.keyboard.down(modifier);
      try{await editor.mouse.wheel(0,delta);}
      finally{if(modifier)await editor.keyboard.up(modifier);}
      await until(async()=>await target.inputValue()===expected);
      await until(()=>target.evaluate(el=>!el.closest('.number-box').hasAttribute('data-wheel-edit')));
    }
    await wheel(-100,'0.22');
    await wheel(-100,'0.222','Alt');
    await wheel(-100,'0.25','Shift');
    await wheel(100,'0.18','Shift');
    await field.fill('0.4');
    await field.press('Enter');
    await until(async()=>JSON.parse((await editor.evaluate(()=>window.cameraEditor.sessionState())).docs.find(doc=>doc.path===file).text).Duration===0.4);
    await wheel(100,'0.38');
    await field.hover();
    await trigger.click();
    await popup.getByRole('button',{name:'恢复默认',exact:true}).click();
    await popup.waitFor({state:'detached'});
    assert.deepEqual(await settings(),{});
    await wheel(-100,'0.39');

    const cells=editor.locator('.value-table tbody tr[data-value-channel] > td:has(.number-box)');
    const buttons=await cells.evaluateAll(cells=>cells.map(cell=>{
      const buttons=cell.querySelectorAll('.wheel-settings-trigger');
      const style=getComputedStyle(buttons[0]);
      return {count:buttons.length,insideBox:!!buttons[0].closest('.number-box'),opacity:style.opacity,
        right:cell.getBoundingClientRect().right-buttons[0].getBoundingClientRect().right};
    }));
    assert.ok(buttons.length>0&&buttons.every(b=>b.count===1&&!b.insideBox&&b.opacity==='1'&&b.right>=0&&b.right<10));
    assert.ok(buttons.every(b=>Math.abs(b.right-buttons[0].right)<1));
    await editor.screenshot({path:'test-results/wheel-settings-rows.png'});
    const group=['Channels','AnchorLocOffset','Value'];
    const groupKey=JSON.stringify([...scope,group]);
    const legacyKeys=['X','Y'].map(axis=>JSON.stringify([...scope,[...group,axis]]));
    for(let index=0;index<legacyKeys.length;index++){
      await editor.evaluate(wheelSetting=>window.cameraEditor.preferences({wheelSetting}),{key:legacyKeys[index],value:{step:index+0.5}});
    }
    const vector=editor.locator('[data-value-channel=AnchorLocOffset]');
    const groupTrigger=vector.getByRole('button',{name:'AnchorLocOffset.Value 滚轮设置',exact:true});
    const groupPopup=editor.getByRole('dialog',{name:'AnchorLocOffset.Value 滚轮设置',exact:true});
    await groupTrigger.click();
    assert.equal(await groupPopup.getByLabel('每格步长').inputValue(),'0.5');
    await groupPopup.getByLabel('滚轮上限').fill('1');
    await groupPopup.getByRole('button',{name:'确认',exact:true}).click();
    await groupPopup.waitFor({state:'detached'});
    assert.deepEqual(await settings(),{[groupKey]:{max:1,step:0.5}});
    await wheel(-100,'0.5',undefined,vector.getByRole('textbox',{name:'AnchorLocOffset.Value.X',exact:true}));
    await wheel(-100,'0.5',undefined,vector.getByRole('textbox',{name:'AnchorLocOffset.Value.Y',exact:true}));
    await wheel(-100,'1','Shift',vector.getByRole('textbox',{name:'AnchorLocOffset.Value.Z',exact:true}));
    await groupTrigger.click();
    await groupPopup.getByRole('button',{name:'恢复默认',exact:true}).click();
    await groupPopup.waitFor({state:'detached'});
    assert.deepEqual(await settings(),{});

    assert.equal((await project.read(file)).text,original);
    console.log('PASS wheel settings validation, aligned row controls, shared vector settings, restart persistence, limits, modifiers and reset.');
  } finally {
    await close(app);
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
