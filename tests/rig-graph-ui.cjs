const {_electron:electron}=require('playwright'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {fixture}=require('./framework-fixture.cjs');
(async()=>{
 const project=await fixture();await fs.mkdir(project.storage,{recursive:true});await fs.writeFile(path.join(project.storage,'settings.json'),JSON.stringify({recent:[project.workspaceRoot]}));
 const env={...process.env,CAMERA_EDITOR_TEST_DATA:project.storage};delete env.ELECTRON_RUN_AS_NODE;
 const packaged=process.argv.includes('--packaged'),prefix=packaged?'packaged-':'';
 const app=await electron.launch(packaged?{executablePath:path.resolve('release/win-unpacked/相机框架编辑器.exe'),env}:{args:[path.resolve('.')],env}),main=await app.firstWindow(),errors=[];main.setDefaultTimeout(30000);main.on('pageerror',error=>errors.push(error.message));
 const state=()=>main.evaluate(()=>window.cameraEditor.sessionState());
 const until=async callback=>{const end=Date.now()+25000;while(!await callback()){assert.ok(Date.now()<end,'UI did not settle');await new Promise(resolve=>setTimeout(resolve,50));}};
 const open=async file=>{await main.evaluate(file=>window.cameraEditor.openFile({path:file}),file);if(!file.endsWith('.rig'))await until(()=>app.windows().length===2);const page=file.endsWith('.rig')?main:app.windows().find(w=>w!==main);const panel=page.getByRole('tabpanel',{name:file,exact:true});await panel.waitFor();return panel;};
 const shot=async name=>{await fs.mkdir('test-results',{recursive:true});await main.screenshot({path:'test-results/'+prefix+name+'.png'});};
 const base='Assets/GameplayCameraSystem/CameraAssets/ActionCamera/Dash/',file=base+'Dash.rig';
 try{
  await main.locator('.recent button').click();await main.locator('.asset-workbench-body').waitFor();await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1920,1080));
  const rig=await open(file),graph=rig.locator('[data-rig-graph]');await graph.locator('[data-graph-node=rig]').waitFor();assert.equal(await rig.locator('table').count(),0);await shot('graph-overview');
  assert.equal(await graph.locator('.graph-minimap').count(),0);
  assert.equal(await main.locator('.toolbar-rigs select').count(),2);
  const node=id=>graph.locator('[data-graph-node="'+id+'"]');
  const raw=await project.getSnapshot(),rigAsset=raw.assets.find(a=>a.path===file);
  const rangePath=rigAsset.refs.find(r=>r.field==='Ranges.0').path;
  const rangeAsset=raw.assets.find(a=>a.path===rangePath);
  const rangeHeader=node('asset:'+rangeAsset.documentId).locator('header');
  const input=node('section:Input'),owner=raw.assets.find(a=>a.path===rigAsset.refs.find(r=>r.field==='Processors.Input.Enter').path);
  const target=node('asset:'+owner.documentId);
  const dirty=async()=>(await state()).docs.filter(d=>d.dirty).map(d=>d.path);
  const midpoint=async loc=>{const box=await loc.boundingBox();assert.ok(box);return {x:box.x+box.width/2,y:box.y+box.height/2};};
  const drag=async(from,to,button='left')=>{await main.mouse.move(from.x,from.y);await main.mouse.down({button});await main.mouse.move(to.x,to.y,{steps:8});await main.mouse.up({button});};
  const stageAt=async(asset,x,y)=>{
   await main.getByLabel('搜索资产',{exact:true}).fill(asset.path);
   await main.locator('[data-browser-path="'+asset.path+'"]').dragTo(graph,{targetPosition:{x,y}});
  };
  const fit=()=>graph.getByRole('button',{name:'适应视图',exact:true}).click();
  const gb=await graph.boundingBox(),start={x:gb.x+40,y:gb.y+75};
  const transform=()=>graph.locator('.graph-world').evaluate(el=>el.style.transform);
  const initial=await transform();
  await drag(start,{x:start.x+36,y:start.y+20},'right');
  assert.notEqual(await transform(),initial);assert.equal(await graph.getByRole('menu').count(),0);
  const panned=await transform();await main.mouse.wheel(0,-90);await until(async()=>await transform()!==panned);
  await fit();
  const afterFit=await transform();
  await drag(start,{x:start.x+22,y:start.y+12});assert.equal(await transform(),afterFit);
  await main.mouse.click(start.x,start.y,{button:'right'});await graph.getByRole('menu').waitFor();
  await main.keyboard.press('Escape');await graph.getByRole('menu').waitFor({state:'detached'});
  const topNode=node('asset:'+rangeAsset.documentId),rangeGroup=node('section:Ranges');
  const pipelineSource=raw.assets.find(a=>a.path===rigAsset.refs.find(r=>r.field==='Pipelines.0').path);
  const pipelineNode=node('asset:'+pipelineSource.documentId),pipelineField=node('rig').getByRole('button',{name:'管线',exact:true});
  assert.equal(await pipelineNode.count(),0);assert.equal(await pipelineField.count(),0);
  async function togglePipeline(checked){
   const bar=main.getByRole('menubar');await bar.getByRole('menuitem',{name:'视图',exact:true}).click();
   const option=bar.getByRole('menuitemcheckbox',{name:'显示管线资产'});assert.equal(await option.getAttribute('aria-checked'),String(checked));await option.click();
  }
  await togglePipeline(false);await pipelineNode.waitFor();await pipelineField.waitFor();
  await main.reload();await pipelineNode.waitFor();await togglePipeline(true);
  await pipelineNode.waitFor({state:'detached'});assert.equal(await pipelineField.count(),0);
  await rangeGroup.getByRole('button',{name:'范围 1',exact:true}).waitFor();assert.deepEqual(await dirty(),[]);
  const nextAsset=node('asset:'+raw.assets.find(a=>a.path===rigAsset.refs.find(r=>r.field==='Processors.Input.Assets.0').path).documentId);
  const topBox=await topNode.boundingBox(),bottomBox=await nextAsset.boundingBox();
  await drag({x:topBox.x-12,y:topBox.y-8},{x:bottomBox.x+15,y:bottomBox.y+15});
  assert.equal(await graph.locator('.graph-node.selected').count(),2);
  const first=await midpoint(rangeHeader),second=await midpoint(nextAsset.locator('header'));
  await drag(first,{x:first.x+18,y:first.y+14});
  assert.ok(Math.abs((await midpoint(nextAsset.locator('header'))).x-second.x-18)<2);
  await graph.getByRole('button',{name:'自动排布',exact:true}).click();
  const h=await midpoint(input.locator('header'));
  await drag(h,{x:h.x+35,y:h.y+20});
  await until(async()=>Math.abs((await midpoint(input.locator('header'))).x-h.x)>25);
  await input.locator('header').dblclick();await graph.getByRole('dialog').waitFor();await graph.getByRole('button',{name:'关闭',exact:true}).click();
  await rangeHeader.click();assert.equal(app.windows().length,1);
  await rangeHeader.dblclick();await until(()=>app.windows().length===2);
  const child=app.windows().find(win=>win!==main);await child.getByRole('tabpanel',{name:rangePath,exact:true}).waitFor();
  await main.bringToFront();await target.locator('header').dblclick();
  await child.getByRole('tabpanel',{name:owner.path,exact:true}).waitFor();
  assert.equal(await child.getByRole('tab').count(),2);
  assert.equal(await child.getByRole('menubar').count(),0);
  assert.ok((await child.locator('.window-title').innerText()).includes(path.basename(owner.path)));
  const overlay=await child.evaluate(()=>({visible:navigator.windowControlsOverlay.visible,drag:getComputedStyle(document.querySelector('.window-title')).webkitAppRegion,top:document.querySelector('.standalone-editor').getBoundingClientRect().top,height:document.querySelector('.window-title').getBoundingClientRect().height}));
  assert.equal(overlay.visible,true);assert.equal(overlay.drag,'drag');assert.equal(overlay.top,overlay.height);
  assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getFocusedWindow().isMenuBarVisible()),false);
  await main.bringToFront();await rangeHeader.dblclick();assert.equal(app.windows().length,2);
  await child.getByRole('tabpanel',{name:rangePath,exact:true}).waitFor();
  assert.equal(await child.getByRole('tab').count(),2);
  await child.keyboard.press('Control+w');await until(async()=>await child.getByRole('tab').count()===1);
  await child.getByRole('tabpanel',{name:owner.path,exact:true}).waitFor();
  await Promise.all([child.waitForEvent('close'),child.keyboard.press('Control+w').catch(e=>{if(!child.isClosed())throw e;})]);await until(()=>app.windows().length===1);await main.bringToFront();
  assert.ok(await rangeHeader.evaluate(n=>getComputedStyle(n).backgroundImage.includes('linear-gradient')));
  const hits=graph.locator('.graph-wire-hit');
  const wirePoint=()=>hits.evaluateAll(paths=>{
   for(const p of paths){
    const pt=p.getPointAtLength(p.getTotalLength()*.5).matrixTransform(p.getScreenCTM());
    if(document.elementFromPoint(pt.x,pt.y)===p)return {x:pt.x,y:pt.y};
   }
  });
  const wire=await wirePoint();assert.ok(wire);
  await main.mouse.click(start.x,start.y);
  const selectedWires=graph.locator('[data-graph-edge].selected');
  await main.mouse.move(wire.x,wire.y);assert.equal(await selectedWires.count(),0);
  await main.mouse.click(wire.x,wire.y);assert.equal(await selectedWires.count(),1);
  const selectedId=await selectedWires.getAttribute('data-graph-edge');
  await main.mouse.move(start.x,start.y);assert.equal(await selectedWires.getAttribute('data-graph-edge'),selectedId);
  await main.mouse.click(start.x,start.y);assert.equal(await selectedWires.count(),0);
  await main.mouse.dblclick(wire.x,wire.y);
  const knot=graph.locator('.graph-knot');await knot.waitFor();const knotStart=await midpoint(knot);
  await drag(knotStart,{x:knotStart.x+8,y:knotStart.y+22});assert.ok((await midpoint(knot)).y>knotStart.y+16);
  await until(async()=>Object.values((await main.evaluate(()=>window.cameraEditor.settings())).graphViews||{}).some(v=>Object.values(v.routes||{}).some(points=>points.length)));
  const beforeGroup=await midpoint(knot);
  await knot.click();await main.keyboard.down('Shift');
  try{await rangeHeader.click();}finally{await main.keyboard.up('Shift');}
  assert.equal(await graph.locator('.graph-knot.selected').count(),1);
  assert.equal(await graph.locator('.graph-node.selected').count(),1);
  const rangeCenter=await midpoint(rangeHeader);
  await drag(rangeCenter,{x:rangeCenter.x+12,y:rangeCenter.y+8});
  const afterGroup=await midpoint(knot);
  assert.ok(Math.abs(afterGroup.x-beforeGroup.x-12)<2&&Math.abs(afterGroup.y-beforeGroup.y-8)<2);
  await drag(await midpoint(rangeHeader),rangeCenter);
  const nextSegment=await knot.evaluate(circle=>{
   const path=circle.ownerSVGElement.querySelector('[data-graph-edge="'+CSS.escape(circle.dataset.knotEdge)+'"]').querySelectorAll('.graph-wire-hit')[1];
   for(const fraction of [.5,.7,.3,.85,.15]){
    const pt=path.getPointAtLength(path.getTotalLength()*fraction).matrixTransform(path.getScreenCTM());
    if(document.elementFromPoint(pt.x,pt.y)===path)return {x:pt.x,y:pt.y};
   }
   throw Error('No exposed point on the second wire segment');
  });
  await main.mouse.dblclick(nextSegment.x,nextSegment.y);await until(async()=>await knot.count()===2);
  await until(async()=>Object.values((await main.evaluate(()=>window.cameraEditor.settings())).graphViews||{}).some(v=>Object.values(v.routes||{}).some(points=>points.length===2)));
  await main.reload();await until(async()=>await knot.count()===2);
  for(let remaining=2;remaining>0;remaining--){
   await knot.last().click();await main.keyboard.press('Backspace');await until(async()=>await knot.count()===remaining-1);
  }

  assert.deepEqual(await dirty(),[]);
  const cameraBefore=await transform(),targetBefore=await midpoint(target.locator('header')),rigBefore=await midpoint(node('rig').locator('header'));
  await target.locator('.graph-expand').click();
  assert.equal(await transform(),cameraBefore);assert.deepEqual(await midpoint(target.locator('header')),targetBefore);
  assert.deepEqual(await midpoint(node('rig').locator('header')),rigBefore);
  const next=raw.assets.find(a=>a.type==='Value'&&a.path.includes('/Run/')&&a.data.PerformanceType?.BaseName&&a.path.includes('/Focus/'));
  assert.ok(next);await stageAt(next,65,75);const loose=node('asset:'+next.documentId);await loose.waitFor();
  assert.deepEqual(await dirty(),[]);await fit();
  const inlet=target.locator('.graph-ports button[title="ValueAssets.0"]');
  const src=await midpoint(inlet.locator('i')),dst=await midpoint(loose.locator('header'));
  assert.equal(await graph.locator('.graph-outlet').count(),0);
  await main.mouse.move(src.x,src.y);await main.mouse.down();await main.mouse.move(dst.x,dst.y,{steps:5});
  assert.equal(await loose.getAttribute('data-compatible'),'true');
  assert.equal(await topNode.getAttribute('data-compatible'),'false');
  await main.keyboard.press('Escape');await main.mouse.up();assert.deepEqual(await dirty(),[]);
  await drag(src,dst);
  await until(async()=>(await dirty()).includes(owner.path));assert.deepEqual(await dirty(),[owner.path]);
  const savedRef=async()=>JSON.parse((await state()).docs.find(d=>d.path===owner.path).text).ValueAssets[0].$ref.DocumentId;
  assert.equal(await savedRef(),next.documentId);
  const feedback=graph.getByRole('status');await feedback.getByRole('button',{name:'撤销',exact:true}).click();await until(async()=>await savedRef()!==next.documentId);
  await feedback.getByRole('button',{name:'重做',exact:true}).click();await until(async()=>await savedRef()===next.documentId);
  await feedback.getByRole('button',{name:'保存',exact:true}).click();await until(async()=>!(await dirty()).length);assert.equal(JSON.parse((await project.read(owner.path)).text).ValueAssets[0].$ref.DocumentId,next.documentId);
  await stageAt(next,20,60);assert.equal(await loose.count(),1);
  await fit();await shot('graph-input');
  const extraRange=raw.assets.find(a=>a.type==='Range'&&a.path.includes('/Run/'));
  await stageAt(extraRange,70,85);await fit();
  const ranges=()=>state().then(s=>JSON.parse(s.docs.find(d=>d.path===file).text).Ranges);
  const originalRanges=await ranges();
  const plus=rangeGroup.getByRole('button',{name:'添加挂载 Ranges',exact:true});
  await drag(await midpoint(plus),await midpoint(node('asset:'+extraRange.documentId).locator('header')));
  await until(async()=>(await ranges()).length===originalRanges.length+1);
  assert.equal((await ranges()).at(-1).$ref.DocumentId,extraRange.documentId);
  const extraEdge=graph.locator('[data-edge-source="section:Ranges"][data-edge-target="asset:'+extraRange.documentId+'"] .graph-wire-hit');
  // Keyboard selection also lets overlapping paths be edited individually.
  await extraEdge.focus();await main.keyboard.press('Enter');await main.keyboard.press('Backspace');
  await until(async()=>(await ranges()).length===originalRanges.length);
  await feedback.getByRole('button',{name:'撤销',exact:true}).click();
  await until(async()=>(await ranges()).length===originalRanges.length+1);
  await feedback.getByRole('button',{name:'撤销',exact:true}).click();await until(async()=>!(await dirty()).length);

  const range=await open(rangePath),width=await range.locator('.range-table').evaluate(node=>({table:node.getBoundingClientRect().width,container:node.closest('.asset-form').clientWidth-16}));assert.ok(Math.abs(width.table-width.container)<2);
  const pipelinePath=(await project.getSnapshot()).assets.find(asset=>asset.path===file).refs.find(ref=>ref.field==='Pipelines.0').path,pipelinePanel=await open(pipelinePath),pipelineWidth=await pipelinePanel.locator('.pipeline-table').evaluate(node=>({table:node.getBoundingClientRect().width,container:node.parentElement.clientWidth,border:getComputedStyle(node).borderLeftWidth}));assert.ok(Math.abs(pipelineWidth.table-pipelineWidth.container)<2);assert.equal(pipelineWidth.border,'2px');
  const fonts=await main.evaluate(()=>window.cameraEditor.bootstrap());assert.equal(fonts.settings.fontFamilies.chinese.length,11);assert.equal(fonts.settings.fontFamilies.western.length,10);
  await main.evaluate(()=>window.cameraEditor.preferences({fonts:{chinese:{family:'SimSun',italic:true},western:{family:'Consolas',italic:false}}}));await until(()=>main.evaluate(()=>document.querySelector('#editor-font-faces')?.textContent.includes('SimSun')));
  assert.ok(await main.evaluate(()=>document.documentElement.classList.contains('editor-fonts')));await shot('graph-fonts');
  const savedFonts=await main.evaluate(()=>window.cameraEditor.settings());assert.equal(savedFonts.fonts.chinese.italic,true);assert.equal(savedFonts.fonts.western.italic,false);
  const metrics=()=>main.evaluate(async()=>{await document.fonts.load('italic 48px EditorWestern,EditorChinese','田田fff');const canvas=document.createElement('canvas'),context=canvas.getContext('2d');context.font='italic 48px EditorWestern,EditorChinese';return ['田田','fff'].map(text=>{const m=context.measureText(text);return [m.actualBoundingBoxLeft,m.actualBoundingBoxRight];});});
  const firstMetrics=await metrics();await main.evaluate(()=>window.cameraEditor.preferences({fonts:{chinese:{italic:false},western:{italic:true}}}));const secondMetrics=await metrics();assert.notDeepEqual(firstMetrics[0],secondMetrics[0]);assert.notDeepEqual(firstMetrics[1],secondMetrics[1]);
  await main.reload();await main.locator('.asset-workbench-body').waitFor();await until(()=>main.evaluate(()=>document.querySelector('#editor-font-faces')?.textContent.includes('Consolas')));const restoredFonts=await main.evaluate(()=>window.cameraEditor.settings());assert.equal(restoredFonts.fonts.chinese.italic,false);assert.equal(restoredFonts.fonts.western.italic,true);
  const bar=main.getByRole('menubar'),fontMenu=bar.getByRole('menuitem',{name:'字体',exact:true});
  await main.bringToFront();await fontMenu.click();
  await bar.getByRole('menuitem',{name:'中文字体',exact:true}).hover();
  const chineseOptions=bar.getByRole('menuitemradio'),labels=await chineseOptions.allTextContents();
  assert.equal(labels.length,11);assert.ok(['新宋体','华文中宋','楷体'].every(label=>labels.some(text=>text.includes(label))));
  await bar.getByRole('menuitem',{name:'西文字体',exact:true}).hover();
  assert.equal(await bar.getByRole('menuitemradio').count(),10);
  await bar.getByRole('menuitemradio',{name:'Cambria',exact:true}).click();
  await until(async()=>(await main.evaluate(()=>window.cameraEditor.settings())).fonts.western.family==='Cambria');
  await bar.getByRole('menuitem',{name:'语言',exact:true}).click();
  await bar.getByRole('menuitemradio',{name:'English',exact:true}).click();
  await bar.getByRole('menuitem',{name:'Language',exact:true}).waitFor();
  await main.keyboard.press('F10');
  await until(()=>bar.getByRole('menuitem',{name:'File',exact:true}).evaluate(el=>document.activeElement===el));
  await main.keyboard.press('ArrowDown');
  await bar.getByRole('menu',{name:'File',exact:true}).waitFor();
  await main.keyboard.press('Escape');await until(async()=>!(await bar.getByRole('menu').count()));
  const session=await main.context().newCDPSession(main);
  await session.send('DOM.enable');await session.send('CSS.enable');
  async function platformFonts(selector){
   await main.evaluate(()=>document.fonts.ready.then(()=>true));
   const {root}=await session.send('DOM.getDocument');
   const {nodeId}=await session.send('DOM.querySelector',{nodeId:root.nodeId,selector});
   return (await session.send('CSS.getPlatformFontsForNode',{nodeId})).fonts.map(face=>face.postScriptName);
  }
  for(const selector of ['.window-title span','.chrome-root>button'])assert.ok((await platformFonts(selector)).some(face=>/Cambria.*Italic/i.test(face)));
  await bar.getByRole('menuitem',{name:'Language',exact:true}).click();
  await bar.getByRole('menuitemradio',{name:'中文',exact:true}).click();
  await fontMenu.waitFor();
  for(const selector of ['.window-title span','.chrome-root>button'])assert.ok((await platformFonts(selector)).some(face=>/STZhongsong/i.test(face)));
  const search=main.getByLabel('搜索资产',{exact:true});
  await main.keyboard.press('Control+j');await search.waitFor({state:'hidden'});
  await main.keyboard.press('Control+j');await search.waitFor({state:'visible'});
  await session.detach();
  await assert.rejects(()=>main.evaluate(()=>window.cameraEditor.preferences({fonts:{western:{family:'not-a-real-font'}}})),/字体未安装/);
  assert.deepEqual((await project.validate()).issues,[]);assert.deepEqual(errors,[]);console.log('PASS Rig toolbar, pan and zoom, node dragging, reusable independent editor windows, reroutes, content browser drops, owner-specific wiring/save/undo/redo, adaptive tables, fonts and Lua validation');
 }catch(error){await shot('graph-failure').catch(()=>{});throw error;}
 finally{project.close();await app.evaluate(({app})=>app.exit(0)).catch(()=>{});await app.close().catch(()=>{});}
})().catch(error=>{console.error(error);process.exitCode=1;});
