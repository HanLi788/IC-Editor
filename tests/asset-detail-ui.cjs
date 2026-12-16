const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path');
const {_electron:electron}=require('playwright');
const {fixture}=require('./framework-fixture.cjs');
const {documentReference}=require('../electron/asset-protocol.cjs');

// Exercise the compatibility views even when the installed workspace uses UE volumes.
async function addMissingLegacyExamples(project){
 const indexPath=path.join(project.root,'Assets/Documents.index.json');
 const index=JSON.parse((await fs.readFile(indexPath,'utf8')).replace(/^\uFEFF/,''));
 const existing=project.current.assets;
 const blend={Duration:.25,Curve:documentReference(existing.find(a=>a.type==='Curve').documentId)};
 for(const [type,suffix,extra] of [
  ['VirtualInput','virtualInput',{}],['AreaInput','areaInput',{AreaId:101,Priority:0}],
  ['MapInput','mapInput',{MapId:10,Priority:0,AreaInputs:[]}]
 ]){
  if(existing.some(a=>a.type===type))continue;
  const relative='PostProcessingSystem/Preview/Example.'+suffix,file=path.join(project.root,'Assets',relative);
  await fs.mkdir(path.dirname(file),{recursive:true});
  await fs.writeFile(file,JSON.stringify({SchemaVersion:1,Name:'Example',Description:'',Reachability:'Always',BlendIn:blend,BlendOut:blend,Outputs:{},...extra}));
  index.Documents.push({DocumentId:relative,Path:relative});
 }
 await fs.writeFile(indexPath,JSON.stringify(index));
}

(async()=>{
 const project=await fixture(),shots=path.resolve('test-results/asset-details');
 project.close();
 await fs.mkdir(shots,{recursive:true});await fs.mkdir(project.storage,{recursive:true});
 await fs.writeFile(path.join(project.storage,'settings.json'),JSON.stringify({recent:[project.workspaceRoot],layout:{sidebarHidden:true,browserHidden:true}}));
 const env={...process.env,CAMERA_EDITOR_TEST_DATA:project.storage};delete env.ELECTRON_RUN_AS_NODE;
 const app=await electron.launch(process.argv.includes('--packaged')?
  {executablePath:path.resolve('release/win-unpacked/IC-Editor.exe'),env}:{args:[path.resolve('.')],env});
 try{
  const main=await app.firstWindow(),errors=[];
  main.on('pageerror',e=>errors.push(e.message));app.on('window',p=>p.on('pageerror',e=>errors.push(e.message)));
  async function waitDocument(file,check){
   const deadline=Date.now()+45000;
   for(;;){
    const state=await main.evaluate(()=>window.cameraEditor.sessionState());
    const doc=state.docs.find(item=>item.path===file);
    if(!state.busy&&doc&&check(doc))return;
    assert.ok(Date.now()<deadline,'Timed out waiting for '+file);
    await new Promise(resolve=>setTimeout(resolve,60));
   }
  }
  async function open(asset){
   await main.evaluate(path=>window.cameraEditor.openFile({path}),asset.path);
   const page=main,panel=main.getByRole('tabpanel',{name:asset.path,exact:true});
   await panel.locator('.document-header').getByRole('tab',{name:asset.path,exact:true,selected:true}).waitFor();
   const pathField=panel.getByRole('textbox',{name:'路径',exact:true});
   assert.ok((await pathField.inputValue()).endsWith('/'+asset.path));assert.ok(!await pathField.isEditable());
   return {panel,page};
  }
  for(const [system,types] of [
   ['输入系统',['InputSystem','IMC','Mapping']],
   ['玩法相机系统',['Camera','Rig','Pipeline','Input','TransitionInput','InputBlend','Value','Range','Sensitivity','Smooth','Occlusion','Effect','Share','Curve']],
   ['后处理系统',['PostProcessing','Filter','PostEffect','VirtualInput','MapInput','AreaInput']]
  ]){
   await main.getByRole('button',{name:system,exact:true}).click();
   await main.locator('.asset-workbench-body').waitFor();
   let assets=await main.evaluate(async()=>(await window.cameraEditor.bootstrap()).project.assets);
   const root=assets.find(asset=>asset.type===types[0]);
   const selected=main.getByRole('tab',{name:root.path,exact:true,selected:true});
   await selected.waitFor();
   const workspace=main.locator('.document-workspace'),before=await workspace.boundingBox();
   const shell=main.locator('.asset-workbench'),tree=main.locator('.folder-host'),browser=main.locator('.browser-host');
   const actions=main.getByRole('group',{name:'编辑操作'});
   const toggle=async full=>{
    await main.keyboard.press('F11');
    await main.locator('.asset-workbench[data-detail-fullscreen="'+full+'"]').waitFor();
   };
   await actions.waitFor();await tree.waitFor();await browser.waitFor();
   assert.deepEqual(await actions.getByRole('button').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label'))),['撤销','重做','保存','全部保存','校验项目']);
   assert.equal(await main.locator('.asset-workbench .toolbar,.statusbar,.directory-footer,.folder-directory .panel-heading,.browser-footer,.detail-footer').count(),0);
   if(types[0]==='Camera'){
    await main.screenshot({path:path.join(shots,'Camera-workbench.png')});
    const original=await app.evaluate(({BrowserWindow})=>{
     const win=BrowserWindow.getAllWindows()[0],bounds=win.getBounds();
     win.setSize(980,760);return bounds;
    });
    await main.waitForFunction(()=>innerWidth<1200);
    assert.ok(await tree.isVisible()&&await browser.isVisible()&&await actions.isVisible());
    await app.evaluate(({BrowserWindow},bounds)=>BrowserWindow.getAllWindows()[0].setBounds(bounds),original);
    await main.waitForFunction(()=>innerWidth>=1200);
   }
   const search=browser.getByRole('textbox',{name:'搜索资产'}),grid=browser.locator('.browser-grid');
   await search.fill('/');await grid.locator('.browser-tile').first().click();
   const scroll=await grid.evaluate(node=>{node.scrollTop=120;return node.scrollTop;});
   const currentTile=await grid.locator('.selected').getAttribute('data-browser-path');
   const originalTree=await tree.boundingBox(),originalBrowser=await browser.boundingBox();
   await toggle(true);
   assert.ok(await selected.isVisible()&&await actions.isVisible());
   assert.ok(!await tree.isVisible()&&!await browser.isVisible());
   assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].isFullScreen()),false);
   assert.deepEqual(await workspace.boundingBox(),await shell.boundingBox());
   await main.getByRole('menuitem',{name:'视图',exact:true}).click();
   await main.getByRole('menuitemcheckbox',{name:'详情全屏',checked:true}).click();
   await browser.waitFor();
   assert.deepEqual(await tree.boundingBox(),originalTree);
   assert.deepEqual(await browser.boundingBox(),originalBrowser);
   assert.deepEqual(await workspace.boundingBox(),before);
   assert.equal(await grid.evaluate(node=>node.scrollTop),scroll);
   assert.equal(await grid.locator('.selected').getAttribute('data-browser-path'),currentTile);
   await search.fill('');
   async function screenshot(type){
    await toggle(true);
    await main.locator('.command-feedback').waitFor({state:'hidden'});
    await main.screenshot({path:path.join(shots,type+'.png')});
    await toggle(false);
   }
   for(const type of types){
    if(type==='VirtualInput'&&!assets.some(a=>a.type===type)){
     await addMissingLegacyExamples(project);
     assets=await main.evaluate(async()=>(await window.cameraEditor.snapshot()).assets);
    }
    const candidates=assets.filter(a=>a.type===type);
    const asset=candidates.find(a=>a.path.endsWith('/Dash.rig')||a.path.endsWith('/Cool.filter')||a.path.endsWith('/CameraFramework.imc')||a.path.endsWith('/LookTurn.mapping'))||
     candidates.find(a=>a.path.includes('/Dash/'))||candidates[0];
    assert.ok(asset,type);
    const {panel,page}=await open(asset);
    assert.equal(await panel.getByText('挂载路径',{exact:true}).count(),0);
    if(['Range','Smooth','Input','Sensitivity','Value'].includes(type)){
     const table=panel.locator('.channel-switch-table');
     const layout=await table.evaluate(table=>{
      const heads=table.tHead.rows[0].cells;
      const enabled=heads[0].getBoundingClientRect();
      const expectedWidth=4*parseFloat(getComputedStyle(document.documentElement).fontSize);
      return {headings:[heads[0].textContent,heads[1].textContent],width:enabled.width,expectedWidth,
       centered:getComputedStyle(heads[0]).textAlign==='center',rows:[...table.tBodies[0].rows].every(row=>{
        const [cell,channel]=row.cells,box=cell.querySelector('input[type=checkbox]')?.getBoundingClientRect();
        return row.cells.length===heads.length&&channel.scope==='row'&&!!channel.querySelector('.range-channel .ui-icon')&&
         box&&Math.abs((box.left+box.right-enabled.left-enabled.right)/2)<1;
       })};
     });
     assert.deepEqual(layout.headings,['启用','通道']);
     assert.ok(layout.rows&&layout.centered&&Math.abs(layout.width-layout.expectedWidth)<1,type+' '+JSON.stringify(layout));
     const toggle=table.getByRole('checkbox').first(),name=(await toggle.getAttribute('aria-label')).split('.')[0];
     const before=await page.evaluate(file=>window.cameraEditor.sessionState().then(s=>JSON.parse(s.docs.find(d=>d.path===file).text).Channels),asset.path);
     await toggle.click();
     const next={...before,[name]:{...before[name],bEnabled:!before[name].bEnabled}};
     await waitDocument(asset.path,doc=>JSON.stringify(JSON.parse(doc.text).Channels)===JSON.stringify(next));
     await page.getByRole('button',{name:'撤销',exact:true}).click();
     await waitDocument(asset.path,doc=>JSON.stringify(JSON.parse(doc.text).Channels)===JSON.stringify(before));
    }
    if(type==='Rig'){
     assert.equal(await panel.locator('.rig-graph').count(),0);
     assert.ok(await panel.locator('.detail-hierarchy').isVisible());
     await panel.locator('.rig-sheet').waitFor();
    }
    if(type==='Curve')assert.ok(await panel.locator('.curve-window svg').first().isVisible());
    else {
     if(type==='PostEffect')await panel.getByRole('region',{name:'三级归属'}).getByRole('button',{name:'曝光',exact:true}).click();
     await panel.locator('[data-detail-section]').first().waitFor({state:'attached'});
    }
    const sections=await panel.locator('[data-detail-section]').count();
    if(type!=='Curve'){
     const tablePage=await panel.locator('.detail-table-page').boundingBox(),mainArea=await panel.locator('.detail-main').boundingBox();
     const nav=panel.getByRole('navigation',{name:'表格导航'}),tableNav=await nav.count()?await nav.boundingBox():null;
     assert.ok(tablePage&&mainArea&&Math.abs(tablePage.width+(tableNav?.width||0)-mainArea.width)<1,type+' table area should fill the detail pane');
    }
    if(type==='Value'){
     const bounds=await panel.locator('.compound-number-row').evaluateAll(rows=>rows.map(row=>{
      const cell=row.closest('td').getBoundingClientRect();
      return [...row.querySelectorAll('.number-box')].every(box=>box.getBoundingClientRect().right<=cell.right);
     }));
     assert.ok(bounds.length&&bounds.every(Boolean),'Vector and ratio controls must fit their columns');
    }
    if(type==='Share'){
     const registry=asset.data.Assets;
     const parent=ref=>assets.find(a=>a.documentId===ref.$ref.DocumentId)?.data?.ParentType;
     const bezier=registry.filter(ref=>parent(ref)==='Bezier'),other=registry.find(ref=>parent(ref)!=='Bezier');
     if(bezier.length>=2&&other){
      const sample=[bezier[0],other,bezier[1]];
      await page.evaluate(([file,sample,original])=>window.cameraEditor.editField({path:file,parts:['Assets'],value:sample,baseValue:original}),[asset.path,sample,registry]);
      const rowCount=count=>page.waitForFunction(([file,count])=>document.querySelector('[role=tabpanel][aria-label="'+file+'"] [data-detail-section="Bezier 曲线"] tbody')?.rows.length===count,[asset.path,count]);
      await rowCount(2);
      const table=panel.getByRole('table',{name:'Bezier 曲线',exact:true});
      await table.locator('[data-field="Assets.0"]').getByRole('link').click({button:'right'});
      await page.getByRole('menuitem',{name:'移除 Assets.0',exact:true}).click();
      await rowCount(1);
      const contents=await page.evaluate(async p=>JSON.parse((await window.cameraEditor.sessionState()).docs.find(d=>d.path===p).text),asset.path);
      assert.deepEqual(contents.Assets,[other,bezier[1]]);
      await panel.locator('[data-detail-section="Bezier 曲线"]').getByRole('button',{name:'添加挂载 Assets',exact:true}).click();
      const addCurve=table.getByRole('combobox',{name:'选择曲线',exact:true});
      assert.equal(await addCurve.inputValue(),'');
      assert.equal(await addCurve.locator('option:checked').innerText(),'选择曲线');
      await addCurve.selectOption(assets.find(a=>a.documentId===bezier[0].$ref.DocumentId).path);
      await addCurve.waitFor({state:'detached'});
      await rowCount(2);
      await page.evaluate(p=>window.cameraEditor.discard(p),asset.path);
      await rowCount(bezier.length);
     }
    }
    if(type==='Smooth'){
     const dimensions=await panel.evaluate(async node=>{
      const rail=node.querySelector('.detail-hierarchy'),main=node.querySelector('.detail-main'),scroll=node.querySelector('.detail-scroll');
      const stem=rail.querySelector('.camera-rig-row b');
      const category=rail.querySelector('.detail-categories button span'),link=node.querySelector('.curve-asset-link'),path=node.querySelector('.detail-path input');
      const original=[category.textContent,stem.textContent,link.textContent,path.value,node.style.width],left=main.offsetLeft;
      const rect=el=>el.getBoundingClientRect(),measureText=el=>{const r=document.createRange();r.selectNodeContents(el);return r.getBoundingClientRect().width;};
      try{
       category.textContent+=' · 分类名称较长';
       stem.textContent+='CameraTransitionPreview';
       const grows=main.offsetLeft>left+30;
       node.style.width='560px';
       await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
       link.textContent='CameraTransitionResponseFromCinematicViewToGameplayView'.repeat(3);
       const before=scroll.scrollWidth,start=rect(rail).left;
       path.value='CameraFramework/Assets/'+'LongAssetDirectory/'.repeat(120)+'Sample.smooth';
       path.scrollLeft=path.scrollWidth;
       scroll.scrollLeft=scroll.scrollWidth;
       const nameRange=document.createRange();
       nameRange.selectNodeContents(stem);
       return {grows,oneLine:nameRange.getClientRects().length===1,linkFits:link.clientWidth>=measureText(link)-1,
        scrolls:scroll.scrollLeft>0,leftStays:rect(rail).width>0&&rect(rail).left===start,sideBySide:rect(rail).right<=rect(main).left+1,
        pathScrolls:path.scrollLeft>0,pathIsLocal:scroll.scrollWidth===before,categoryFits:category.clientWidth>=measureText(category)-1};
      }finally{
       [category.textContent,stem.textContent,link.textContent,path.value,node.style.width]=original;
       scroll.scrollLeft=0;path.scrollLeft=0;
      }
     });
     for(const [key,passes] of Object.entries(dimensions))assert.ok(passes,key+' '+JSON.stringify(dimensions));
     const field=panel.getByRole('combobox',{name:/^Channels\..*\.ResponseCurve$/}).first();
     const fieldName=await field.getAttribute('aria-label'),channel=fieldName.split('.')[1];
     const original=await field.inputValue(),other=assets.find(a=>a.type==='Curve'&&a.data.ParentType==='Bezier'&&a.path!==original);
     const selected=path=>page.waitForFunction(([file,name,path])=>document.querySelector('[role=tabpanel][aria-label="'+file+'"] select[aria-label="'+name+'"]')?.value===path,[asset.path,fieldName,path]);
     const cell=panel.locator('[data-field="'+fieldName+'"]'),link=cell.getByRole('link');
     assert.equal(await link.getAttribute('title'),original);
     assert.ok((await link.innerText()).includes(path.posix.basename(original)));
     assert.equal(await link.evaluate(node=>getComputedStyle(node).textDecorationLine),'underline');
     const control=cell.locator('.curve-asset-control');
     const split=await control.evaluate(node=>{
      const link=node.querySelector('[role=link]'),select=node.querySelector('select');
      return {
       gap:Math.abs(link.getBoundingClientRect().right-select.getBoundingClientRect().left),
       border:getComputedStyle(node).borderTopWidth,
       divider:getComputedStyle(select,'::picker-icon').borderInlineStartWidth
      };
     });
     assert.ok(split.gap<=1&&split.border==='1px'&&split.divider==='1px',JSON.stringify(split));
     await control.screenshot({path:path.join(shots,'CurveReference.png')});
     await link.press('Shift+F10');
     const menu=page.getByRole('menu',{name:''}).filter({has:page.getByRole('menuitem',{name:'查看引用',exact:true})});
     await menu.waitFor();await page.keyboard.press('Escape');await menu.waitFor({state:'detached'});
     await panel.locator('.document-header').hover();
     await link.hover();await page.getByRole('tooltip',{name:'曲线只读预览'}).waitFor();
     await link.click();
     await page.getByRole('tabpanel',{name:original,exact:true}).locator('.curve-window svg').first().waitFor();
     await open(asset);
     assert.equal(await field.inputValue(),original);
     await toggle(true);
     await field.click();
     await field.getByRole('option').filter({hasText:'新建曲线资产'}).waitFor();
     assert.equal(await page.getByRole('tooltip',{name:'曲线只读预览'}).isVisible(),false);
     await main.screenshot({path:path.join(shots,'Smooth.png')});
     await field.locator('option[value='+JSON.stringify(other.path)+']').click();
     await selected(other.path);
     await toggle(false);
     assert.equal(await link.getAttribute('title'),other.path);
     await page.getByRole('button',{name:'撤销',exact:true}).click();await selected(original);
     await page.getByRole('button',{name:'重做',exact:true}).click();await selected(other.path);
     await page.getByRole('button',{name:'保存',exact:true}).click();
     const deadline=Date.now()+20000;
     for(;;){
      const state=await page.evaluate(()=>window.cameraEditor.sessionState());
      if(!state.busy&&!state.docs.find(doc=>doc.path===asset.path).dirty)break;
      assert.ok(Date.now()<deadline,'Timed out saving selected curve');await new Promise(resolve=>setTimeout(resolve,40));
     }
     assert.deepEqual(JSON.parse((await project.read(asset.path)).text).Channels[channel].ResponseCurve,documentReference(other.documentId));
     const missing='Shared/Removed.curve';
     await page.evaluate(([file,channel,missing,current])=>window.cameraEditor.editField({path:file,parts:['Channels',channel,'ResponseCurve'],value:missing,baseValue:current}),
      [asset.path,channel,documentReference(missing),documentReference(other.documentId)]);
     await selected(missing);
     assert.equal(await link.count(),0);
     assert.equal(await field.locator('option:checked').isDisabled(),true);
     await field.selectOption(other.path);await selected(other.path);
    }
    if(type==='Range'){
     await panel.getByRole('button',{name:'收起资产层级'}).click();assert.ok(!await panel.locator('.detail-hierarchy').isVisible());
     await panel.getByRole('button',{name:'展开资产层级'}).click();
     const selectedRows=panel.locator('.detail-hierarchy [aria-pressed=true]');
     const before=await selectedRows.allTextContents(),description=panel.getByRole('textbox',{name:'Description',exact:true});
     const original=await description.inputValue(),changed=original+'Layout test';
     await description.dblclick();await description.fill(changed);await description.press('Enter');
     async function savedDraft(text,dirty){
      const end=Date.now()+25000;
      for(;;){const d=await page.evaluate(async p=>(await window.cameraEditor.sessionState()).docs.find(d=>d.path===p),asset.path);
       if(d?.dirty===dirty&&JSON.parse(d.text).Description===text)return;
       assert.ok(Date.now()<end,'Timed out waiting for range draft');await new Promise(resolve=>setTimeout(resolve,35));}
     }
     await savedDraft(changed,true);
     await toggle(true);
     const scroll=panel.locator('.detail-scroll');
     const offset=await scroll.evaluate(el=>{el.scrollTop=70;return el.scrollTop;});
     await main.getByRole('tab',{name:root.path,exact:true}).click();
     await main.getByRole('tab',{name:asset.path,exact:true}).click();
     assert.equal(await shell.getAttribute('data-detail-fullscreen'),'true');
     assert.equal(await description.inputValue(),changed);
     assert.equal(await scroll.evaluate(el=>el.scrollTop),offset);
     assert.equal(await main.getByRole('tab',{name:asset.path,exact:true}).count(),1);
     await toggle(false);
     await page.getByRole('button',{name:'撤销',exact:true}).click();
     await page.waitForFunction(([file,text])=>[...document.querySelectorAll('[role=tabpanel]')].find(n=>n.getAttribute('aria-label')===file)?.querySelector('input[aria-label=Description]')?.value===text,[asset.path,original]);
     await page.getByRole('button',{name:'重做',exact:true}).click();
     await savedDraft(changed,true);
     await page.getByRole('button',{name:'保存',exact:true}).click();
     await savedDraft(changed,false);
     assert.equal(JSON.parse((await project.read(asset.path)).text).Description,changed);
     assert.deepEqual(await selectedRows.allTextContents(),before);
     await description.dblclick();await description.fill(original);await description.press('Enter');await savedDraft(original,true);
     await page.getByRole('button',{name:'保存',exact:true}).click();await savedDraft(original,false);
    }
    if(type==='Rig'){
     const idle=assets.find(a=>a.path.endsWith('/IdleCamera/Default/Default.rig'));
     const {panel:basic}=await open(idle);
     await basic.getByRole('table',{name:'默认相机参数',exact:true}).waitFor();
     await screenshot('Rig');
     await open(asset);
    }else if(type!=='Smooth')await screenshot(type);
    if(type==='Camera'){
     const rail=panel.locator('.detail-hierarchy');
     assert.deepEqual(await rail.getByRole('group',{name:'一级归属'}).locator('button[aria-pressed]').allTextContents(),['全局配置','相机装置']);
     assert.equal(await panel.locator('[data-detail-section="装置挂载"]').count(),0);
     assert.deepEqual(await rail.locator('h3, .detail-lane header b').allTextContents(),['一级归属']);
     const globalWidth=(await rail.boundingBox()).width;
     const header=panel.locator('.document-header'),metadata=panel.locator('.detail-metadata');
     const box=await header.boundingBox(),railBox=await rail.boundingBox(),metaBox=await metadata.boundingBox();
     assert.ok(Math.abs(box.x-railBox.x-railBox.width)<1&&box.y===railBox.y&&Math.abs(box.y+box.height-metaBox.y)<1);
     assert.equal(await rail.locator(':scope > header').count(),0);
     assert.equal(await main.getByRole('tablist').count(),1);
     const info=header.getByRole('button',{name:'资产信息'});
     await info.click();await metadata.waitFor({state:'hidden'});
     await info.click();await metadata.waitFor();
     assert.ok(await rail.evaluate(node=>Math.abs(node.getBoundingClientRect().bottom-node.querySelector('.detail-drawers').getBoundingClientRect().bottom)<1));
     assert.equal(await panel.locator('[data-detail-section="资产登记"],[data-detail-section="闲置装置"]').count(),0);
     const globalTable=panel.getByRole('table',{name:'相机组件'});
     assert.deepEqual(await globalTable.locator('thead th').allTextContents(),['参数','值']);
     const flag=globalTable.getByRole('checkbox',{name:'Settings.CameraComponent.bConstrainAspectRatio'}),initial=await flag.isChecked();
     await flag.click();
     await waitDocument(asset.path,doc=>JSON.parse(doc.text).Settings.CameraComponent.bConstrainAspectRatio===!initial);
     await page.getByRole('button',{name:'撤销',exact:true}).click();
     await actions.getByRole('button',{name:'校验项目',exact:true}).click();
     await page.getByRole('status').filter({hasText:'校验通过，没有发现问题。'}).waitFor();
     await page.evaluate(([file,base,value])=>window.cameraEditor.editField({path:file,parts:['Idle'],baseValue:base,value}),
      [asset.path,asset.data.Idle,documentReference('Camera/Missing.rig')]);
     await page.keyboard.press('F7');
     const diagnostics=page.getByRole('dialog',{name:'项目诊断'});
     await diagnostics.locator('.problem').first().waitFor();
     await diagnostics.getByRole('button',{name:'关闭',exact:true}).click();
     await page.evaluate(file=>window.cameraEditor.discard(file),asset.path);
     const collapse=panel.getByRole('button',{name:'收起资产层级',exact:true});
     const position=await collapse.boundingBox();
     await collapse.click();
     const expandRail=panel.getByRole('button',{name:'展开资产层级',exact:true});
     assert.deepEqual(await expandRail.boundingBox(),position);
     await expandRail.click();
     assert.equal(await page.locator('.toolbar-rigs').count(),0);
     await rail.getByRole('button',{name:'相机装置',exact:true}).click();
     const blank=async view=>{
      await view.locator('.detail-main > .document-header:only-child').waitFor();
      assert.equal(await main.locator('.detail-footer').count(),0);
      assert.equal(await view.getByRole('region',{name:'四级归属'}).getByRole('button',{pressed:true}).count(),0);
     };
     await blank(panel);
     assert.deepEqual(await rail.locator('h3, .detail-lane header b').allTextContents(),['一级归属','二级归属','三级归属','四级归属']);
     assert.deepEqual(await rail.locator('.detail-lane header').evaluateAll(headers=>headers.map(h=>h.title)),['相机空间','相机装置','装置配置项']);
     assert.ok((await rail.boundingBox()).width>globalWidth+100);
     const dividers=await rail.locator('.detail-categories,.detail-lane').evaluateAll(columns=>columns.slice(0,-1).map((column,i)=>{
      const style=getComputedStyle(column),box=column.getBoundingClientRect(),next=columns[i+1].getBoundingClientRect();
      return style.borderRightWidth==='1px'&&style.borderRightStyle==='solid'&&Math.abs(box.right-next.left)<1&&box.top===next.top&&box.bottom===next.bottom;
     }));
     assert.deepEqual(dividers,[true,true,true]);
     const spaces=rail.getByRole('region',{name:'二级归属',exact:true});
     await spaces.getByRole('button',{name:'动作',exact:true}).click();
     await spaces.getByRole('button',{name:'动作',exact:true,pressed:true}).waitFor();
     await blank(panel);
     await rail.getByRole('button',{name:'管理装置挂载'}).click();
     const manager=page.getByRole('dialog',{name:'管理装置挂载'});
     await manager.getByRole('button',{name:'添加项目'}).click();
     await waitDocument(asset.path,doc=>JSON.parse(doc.text).Rigs.length===asset.data.Rigs.length+1);
     await manager.getByRole('button',{name:'关闭',exact:true}).click();
     await page.getByRole('button',{name:'撤销',exact:true}).click();
     await waitDocument(asset.path,doc=>JSON.parse(doc.text).Rigs.length===asset.data.Rigs.length);
     const dash=assets.find(a=>a.path.endsWith('/Dash/Dash.rig')),rigView=page.getByRole('tabpanel',{name:dash.path,exact:true});
     const chooseRig=async view=>{
      const button=view.getByRole('region',{name:'三级归属'}).getByTitle(dash.path,{exact:true});
      assert.equal(await button.innerText(),'Dash');
      await button.click();
      await rail.getByRole('region',{name:'三级归属'}).getByRole('button',{pressed:true}).and(rail.getByTitle(dash.path,{exact:true})).waitFor();
      await blank(panel);
     };
     await chooseRig(panel);
     assert.equal(await page.getByRole('tab',{name:dash.path,exact:true}).count(),0);
     await main.getByRole('menuitem',{name:'文件',exact:true}).click();
     await main.getByRole('menuitem',{name:'新建资产',exact:true}).click();
     const create=main.getByRole('dialog',{name:'新建资产',exact:true});
     assert.ok((await create.getByLabel('保存目录').inputValue()).replaceAll('\\','/').endsWith('/'+path.posix.dirname(dash.path)));
     await create.getByRole('button',{name:'取消',exact:true}).click();
     await toggle(true);
     await main.screenshot({path:path.join(shots,'CameraRigSelection.png')});await toggle(false);
     const basic=rigView.getByRole('region',{name:'四级归属'}).getByRole('button',{name:'基础配置',exact:true});
     await rail.getByRole('region',{name:'四级归属'}).getByRole('button',{name:'基础配置',exact:true}).click();await rigView.locator('.rig-sheet').waitFor();
     assert.equal(await basic.getAttribute('aria-pressed'),'true');
     await rigView.getByRole('region',{name:'二级归属'}).getByRole('button',{name:'战斗',exact:true}).click();
     await blank(panel);
     assert.equal(await rail.getByRole('region',{name:'三级归属'}).getByRole('button',{pressed:true}).count(),0);
     assert.equal(await rail.getByRole('region',{name:'四级归属'}).getByRole('button').count(),0);
     await spaces.getByRole('button',{name:'动作',exact:true}).click();await chooseRig(panel);
     await page.getByRole('tab',{name:dash.path,exact:true}).click();await rigView.locator('.rig-sheet').waitFor();
     assert.equal(await basic.getAttribute('aria-pressed'),'true');
     await chooseRig(rigView);
     const search=page.getByRole('textbox',{name:'搜索资产'});
     await search.fill('Dash.rig');
     await page.locator('[data-browser-path='+JSON.stringify(dash.path)+']').dblclick();
     await rigView.locator('.rig-sheet').waitFor();assert.equal(await basic.getAttribute('aria-pressed'),'true');
     await search.fill('');
    }
    if(type==='Rig'){
     assert.equal(await panel.getByText('挂载管理',{exact:true}).count(),0);
     assert.equal(await panel.locator('.rig-sheet [data-mount],.rig-processor-table').count(),0);
     const count=asset.data.Ranges.length;
     const candidates=assets.filter(a=>a.type==='Range'&&!asset.data.Ranges.some(ref=>ref.$ref.DocumentId===a.documentId));
     assert.ok(count>0&&candidates.length>=2);
     const pick=file=>page.getByRole('dialog').getByTitle(file,{exact:true}).click();
     const rail=panel.locator('.detail-hierarchy');
     const categories=rail.getByRole('region',{name:'四级归属'});
     const labels=['管线','范围','用户输入','用户输入灵敏度','进入过渡虚拟输入','退出过渡虚拟输入','变化过渡虚拟输入','输入混合','遮挡','平滑','效果'];
     assert.deepEqual(await categories.getByRole('button').allTextContents(),['基础配置',...labels]);
     const declared=asset.data.Sections,customName='进入与事件';
     const rearranged=[{Name:'基础配置'},{Name:'镜头说明'},{Name:customName,Fields:['Events','Processors.Input.Enter']},
      ...declared.slice(1).filter(s=>!s.Fields.includes('Processors.Input.Enter')).reverse()];
     await page.evaluate(([file,original,value])=>window.cameraEditor.editField({path:file,parts:['Sections'],
      baseValue:original,value}),[asset.path,declared,rearranged]);
     const custom=categories.getByRole('button',{name:customName,exact:true});
     await custom.waitFor();
     assert.deepEqual(await categories.getByRole('button').allTextContents(),rearranged.map(s=>s.Name));
     assert.equal(await panel.locator('.asset-events').count(),0);
     await categories.getByRole('button',{name:'镜头说明',exact:true}).click();
     await panel.locator('[data-detail-section="镜头说明"]').waitFor();
     assert.equal(await panel.getByRole('button',{name:'添加资产',exact:true}).count(),0);
     await custom.click();
     await panel.locator('.asset-events').waitFor();
     await panel.getByRole('button',{name:'清除 进入事件',exact:true}).click();
     await waitDocument(asset.path,doc=>!Object.hasOwn(JSON.parse(doc.text).Events,'Enter'));
     await page.getByRole('button',{name:'撤销',exact:true}).click();
     await waitDocument(asset.path,doc=>JSON.parse(doc.text).Events.Enter===asset.data.Events.Enter);
     const enterId=asset.data.Processors.Input.Enter.$ref.DocumentId;
     const enterFile=assets.find(a=>a.documentId===enterId).path;
     await panel.locator('.rig-sheet').getByTitle(enterFile,{exact:true}).click();
     const groupedEnter=page.getByRole('tabpanel',{name:enterFile,exact:true});
     await groupedEnter.getByRole('button',{name:customName,pressed:true}).waitFor();
     await groupedEnter.locator('.detail-table-heading').getByRole('button',{name:'移除挂载'}).click();
     await waitDocument(asset.path,doc=>!Object.hasOwn(JSON.parse(doc.text).Processors.Input,'Enter'));
     await panel.locator('.asset-events').waitFor();
     await panel.getByRole('button',{name:'添加资产',exact:true}).waitFor();
     await page.evaluate(file=>window.cameraEditor.discard(file),asset.path);
     await custom.waitFor({state:'detached'});
     await open(asset);
     async function category(label,target,source=main.getByRole('tabpanel')){
      await source.getByRole('region',{name:'四级归属'}).getByRole('button',{name:label,exact:true}).click();
      const view=main.getByRole('tabpanel',{name:target.path,exact:true});
      await view.getByRole('region',{name:'四级归属'}).getByRole('button',{name:label,pressed:true}).waitFor();
      return view;
     }
     const resolve=ref=>assets.find(a=>a.documentId===ref?.$ref.DocumentId);
     const input=asset.data.Processors.Input;
     const source=resolve(input.Assets[0]);
     for(const [label,target] of [[labels[0],resolve(asset.data.Pipelines[0])],[labels[2],source],
      [labels[3],resolve(source.data.SensitivityAssets[0])],[labels[4],resolve(input.Enter)],[labels[5],resolve(input.Exit)],
      [labels[6],resolve(input.Change)],[labels[7],resolve(input.Blend)],[labels[8],resolve(asset.data.Processors.Occlusion?.[0])],
      [labels[9],resolve(asset.data.Processors.Smooth?.[0])],[labels[10],resolve(asset.data.Processors.Effects?.[0])]]){
      const view=await category(label,target||asset);
      if(target)assert.equal(await view.locator('.asset-detail-layout').getAttribute('data-asset-type'),target.type);
      else await view.locator('.detail-section').waitFor();
      if(label==='管线'||label==='进入过渡虚拟输入'){
       await view.locator('.detail-table-heading').getByRole('button',{name:'替换',exact:true}).click();
       const picker=page.getByRole('dialog').filter({has:page.getByRole('textbox',{name:'筛选引用资产'})});
       await picker.getByRole('button',{name:'新建资产',exact:true}).click();
       const form=page.getByRole('dialog',{name:'新建资产',exact:true});
       if(label==='管线'){
        const space=form.getByRole('combobox',{name:'相机空间',exact:true});
        assert.equal(await space.inputValue(),'Action');assert.ok(await space.isDisabled());
       }else{
        const choices=await form.getByRole('combobox',{name:'过渡目标值'}).locator('option').evaluateAll(nodes=>nodes.map(o=>o.value).filter(Boolean));
        assert.ok(choices.length&&choices.every(id=>assets.find(a=>a.documentId===id)?.data.PerformanceType));
       }
       await form.getByRole('button',{name:'取消',exact:true}).click();await picker.getByRole('button',{name:'取消',exact:true}).click();
       if(label==='进入过渡虚拟输入'){
        await view.locator('.detail-table-heading').getByRole('button',{name:'移除挂载'}).click();
        await panel.getByRole('button',{name:'添加资产',exact:true}).waitFor();
        await waitDocument(asset.path,doc=>!Object.hasOwn(JSON.parse(doc.text).Processors.Input,'Enter'));
        await page.getByRole('button',{name:'撤销',exact:true}).click();
        await waitDocument(asset.path,doc=>JSON.parse(doc.text).Processors.Input.Enter?.$ref.DocumentId===target.documentId);
       }else assert.equal(await view.locator('.detail-table-heading').getByRole('button',{name:'移除挂载'}).count(),0);
      }
     }
     // Shared sensitivity files appear once in the list, even when mounted on two inputs.
     const secondInput=assets.find(a=>a.type==='Input'&&a.path!==source.path&&a.data.SensitivityAssets?.length
      &&a.data.SensitivityAssets.every(ref=>ref.$ref.DocumentId!==source.data.SensitivityAssets[0].$ref.DocumentId));
     const sourcePage=await category('用户输入',source);
     await sourcePage.locator('.detail-table-heading').getByRole('button',{name:'添加',exact:true}).click();
     await pick(secondInput.path);
     await main.getByRole('tabpanel',{name:secondInput.path,exact:true}).waitFor();
     const shared=resolve(source.data.SensitivityAssets[0]),sensitivityPage=await category('用户输入灵敏度',shared);
     const sensitivityNav=sensitivityPage.getByRole('navigation',{name:'表格导航'});
     const uniqueFiles=await sensitivityNav.locator('.camera-table-file').count();
     await sensitivityNav.getByRole('button',{name:'添加',exact:true}).click();
     const ownerPicker=page.getByRole('dialog').getByRole('combobox',{name:'挂载到用户输入'});
     await ownerPicker.selectOption(secondInput.path);await pick(shared.path);
     await waitDocument(secondInput.path,doc=>JSON.parse(doc.text).SensitivityAssets.some(ref=>ref.$ref.DocumentId===shared.documentId));
     const ownerControl=sensitivityPage.locator('.detail-table-page').getByRole('combobox',{name:'挂载到用户输入'});
     await ownerControl.locator('option[value='+JSON.stringify(secondInput.path)+']:checked').waitFor({state:'attached'});
     assert.equal(await sensitivityNav.locator('.camera-table-file').count(),uniqueFiles);
     await sensitivityPage.locator('.detail-table-page .detail-table-heading').getByRole('button',{name:'移除挂载'}).click();
     await waitDocument(secondInput.path,doc=>!JSON.parse(doc.text).SensitivityAssets.some(ref=>ref.$ref.DocumentId===shared.documentId));
     await ownerControl.waitFor({state:'detached'});
     assert.equal(await sensitivityNav.locator('.camera-table-file').count(),uniqueFiles);
     await page.evaluate(async files=>{for(const file of files)await window.cameraEditor.discard(file);},[secondInput.path,asset.path]);
     await open(asset);
     // Exercise empty, create and linked save through the category.
     const originalSensitivity=source.data.SensitivityAssets;
     await page.evaluate(async({file,original})=>{
      await window.cameraEditor.ensure(file);
      await window.cameraEditor.editField({path:file,parts:['SensitivityAssets'],value:[],baseValue:original});
     },{file:source.path,original:originalSensitivity});
     const empty=await category('用户输入灵敏度',asset);
     assert.equal(await empty.getByRole('navigation',{name:'表格导航'}).count(),0);
     await empty.locator('.detail-content').getByRole('button',{name:'添加资产',exact:true}).click();
     await page.getByRole('dialog').getByRole('button',{name:'新建资产',exact:true}).click();
     const creation=page.getByRole('dialog',{name:'新建资产',exact:true});
     assert.ok((await creation.getByRole('textbox',{name:'保存目录'}).inputValue()).replaceAll('\\','/').endsWith('/Dash/SensitivityAssets'));
     await creation.getByRole('textbox',{name:'名称',exact:true}).fill('FourColumnSensitivity');
     const initialCurve=creation.getByRole('combobox',{name:'曲线',exact:true});
     if(!await initialCurve.inputValue())await initialCurve.selectOption({index:1});
     await creation.getByRole('button',{name:'保存',exact:true}).click();
     const created=main.getByRole('tabpanel',{name:/FourColumnSensitivity\.sensitivity$/});
     await created.locator('[data-detail-section="边界响应"]').waitFor();
     assert.equal(await created.getByRole('navigation',{name:'表格导航'}).count(),0);
     await created.locator('.detail-table-heading').getByRole('button',{name:'添加',exact:true}).waitFor();
     await created.getByRole('region',{name:'四级归属'}).getByRole('button',{name:'用户输入灵敏度',pressed:true}).waitFor();
     await page.getByRole('button',{name:'保存',exact:true}).click();
     await waitDocument(source.path,doc=>!doc.dirty);
     const savedInput=JSON.parse((await project.read(source.path)).text);
     const createdId=await page.evaluate(async file=>(await window.cameraEditor.bootstrap()).project.assets.find(a=>a.path===file).documentId,await created.getAttribute('aria-label'));
     assert.equal(savedInput.SensitivityAssets[0].$ref.DocumentId,createdId);
     await page.evaluate(async({file,original,base})=>{
      await window.cameraEditor.editField({path:file,parts:['SensitivityAssets'],value:original,baseValue:base});
     },{file:source.path,original:originalSensitivity,base:savedInput.SensitivityAssets});
     await open(source);
     await page.getByRole('button',{name:'保存',exact:true}).click();
     await waitDocument(source.path,doc=>!doc.dirty);
     await open(asset);
     const range=resolve(asset.data.Ranges[0]);
     const child=await category('范围',range);
     await child.getByRole('region',{name:'三级归属'}).getByRole('button',{pressed:true}).and(child.getByTitle(asset.path,{exact:true})).waitFor();
     await child.locator('.detail-table-heading').getByRole('button',{name:'添加',exact:true}).click();
     await pick(candidates[0].path);
     const added=main.getByRole('tabpanel',{name:candidates[0].path,exact:true}),tables=added.getByRole('navigation',{name:'表格导航'});
     await tables.waitFor();
     assert.equal(await tables.getByTitle(candidates[0].path,{exact:true}).getAttribute('aria-current'),'page');
     assert.equal(await tables.locator('.camera-table-file').count(),count+1);
     const navBox=await tables.boundingBox(),tableBox=await added.locator('.detail-table-page').boundingBox(),metadata=await added.locator('.detail-metadata').boundingBox();
     assert.ok(Math.abs(navBox.x+navBox.width-tableBox.x)<1&&Math.abs(navBox.y-tableBox.y)<1&&navBox.y>=metadata.y+metadata.height-1);
     const rows=await tables.locator('.camera-table-file').evaluateAll(nodes=>nodes.map(button=>button.getBoundingClientRect().toJSON()));
     assert.ok(rows.slice(1).every((row,i)=>row.x===rows[i].x&&row.y>=rows[i].bottom-1));
     await tables.getByRole('button',{name:'添加',exact:true}).click();
     await page.getByRole('dialog').getByRole('button',{name:'取消',exact:true}).click();
     await page.getByRole('button',{name:'撤销',exact:true}).click();
     const mounted=n=>waitDocument(asset.path,doc=>JSON.parse(doc.text).Ranges.length===n);
     await mounted(count);
     await page.getByRole('button',{name:'重做',exact:true}).click();await mounted(count+1);
     await tables.getByTitle(range.path,{exact:true}).press('Enter');await child.waitFor();
     assert.equal(await child.getByRole('navigation',{name:'表格导航'}).getByTitle(range.path,{exact:true}).getAttribute('aria-current'),'page');
     await toggle(true);await main.screenshot({path:path.join(shots,'CameraHierarchy.png')});await toggle(false);
     await child.getByRole('navigation',{name:'表格导航'}).getByTitle(candidates[0].path,{exact:true}).click();
     const grip=tables.getByRole('button',{name:'排序 '+path.posix.basename(candidates[0].path),exact:true});
     await grip.dragTo(tables.locator('.camera-table-row').nth(count-1));
     await waitDocument(asset.path,doc=>JSON.parse(doc.text).Ranges[count-1].$ref.DocumentId===candidates[0].documentId);
     await tables.locator('.camera-table-row').nth(count-1).getByTitle(candidates[0].path,{exact:true}).waitFor();
     await grip.press('ArrowDown');
     await waitDocument(asset.path,doc=>JSON.parse(doc.text).Ranges[count].$ref.DocumentId===candidates[0].documentId);
     await tables.locator('.camera-table-row').nth(count).getByTitle(candidates[0].path,{exact:true}).waitFor();
     await grip.press('ArrowUp');
     await waitDocument(asset.path,doc=>JSON.parse(doc.text).Ranges[count-1].$ref.DocumentId===candidates[0].documentId);
     await added.locator('.detail-table-page .detail-table-heading').getByRole('button',{name:'替换'}).click();
     await pick(candidates[1].path);
     const replaced=main.getByRole('tabpanel',{name:candidates[1].path,exact:true});
     await replaced.waitFor();
     const order=asset.data.Ranges.map(ref=>ref.$ref.DocumentId);order.splice(count-1,0,candidates[1].documentId);
     await waitDocument(asset.path,doc=>JSON.stringify(JSON.parse(doc.text).Ranges.map(ref=>ref.$ref.DocumentId))===JSON.stringify(order));
     await replaced.locator('.detail-table-page .detail-table-heading').getByRole('button',{name:'移除挂载'}).click();
     await mounted(count);
     await child.waitFor();
     await page.evaluate(p=>window.cameraEditor.discard(p),asset.path);await mounted(count);
     assert.equal(await child.getByRole('navigation',{name:'表格导航'}).count(),count>1?1:0);
     await child.getByRole('button',{name:'全局配置',exact:true}).click();
     await main.getByRole('tabpanel',{name:root.path,exact:true}).getByRole('button',{name:'全局配置',pressed:true}).waitFor();
     assert.equal(await main.getByRole('tabpanel',{name:root.path,exact:true}).locator('.camera-drawers .detail-lane').count(),0);
     assert.equal(await main.getByRole('tab',{name:asset.path,exact:true}).count(),1);
    }
    console.log(type,sections);
   }
   assert.equal(app.windows().length,1);
   if(system!=='后处理系统')await main.getByRole('button',{name:'返回首页',exact:true}).click();
  }
  assert.deepEqual(errors,[]);
 }finally{await app.evaluate(({app})=>app.exit(0)).catch(()=>{});}
})().catch(e=>{console.error(e);process.exitCode=1;});
