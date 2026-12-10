const {test,before,after}=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./framework-fixture.cjs');let project,graph,assets,rig;
before(async()=>{project=await fixture();assets=(await project.getSnapshot()).assets;rig=assets.find(asset=>asset.path.endsWith('/Dash/Dash.rig'));graph=await import('../src/rigGraphModel.mjs');});after(()=>project?.close());
const expandedInputs=()=>Object.fromEntries(assets.filter(a=>a.type==='TransitionInput').map(a=>['asset:'+a.documentId,true]));
test('first open uses three columns with processor inputs in pin order and dependencies to the right',()=>{
 const overview=graph.buildRigGraph(rig,assets);
 assert.equal(new Set(overview.nodes.map(n=>n.x)).size,3);
 assert.equal(overview.nodes.some(n=>n.type==='Value'),false);
 const node=id=>overview.nodes.find(n=>n.id===id);
 const sources=overview.edges.filter(e=>e.source==='section:Input').sort((a,b)=>a.port-b.port).map(e=>node(e.target));
 for(let i=1;i<sources.length;i++)assert.ok(sources[i].y>=sources[i-1].y+sources[i-1].height);
 const expanded=graph.buildRigGraph(rig,assets,expandedInputs());
 assert.equal(new Set(expanded.nodes.map(n=>n.x)).size,4);
 for(const edge of expanded.edges){
  const owner=expanded.nodes.find(n=>n.id===edge.source),asset=expanded.nodes.find(n=>n.id===edge.target);
  assert.ok(asset.x>owner.x+owner.width);
 }
 assert.equal(expanded.nodes.find(n=>n.id==='rig').x,node('rig').x);
 assert.ok(expanded.nodes.filter(n=>n.type==='Value').every(n=>n.x>sources[0].x));
});
test('one range group owns the ordered list; the pipeline toggle is presentation only',()=>{
 const copy=structuredClone(rig);
 copy.data.Ranges.push(structuredClone(copy.data.Ranges[0]));
 const pipeline=assets.find(a=>a.path===rig.refs.find(r=>r.field==='Pipelines.0').path);
 const modified={...pipeline,data:{...pipeline.data,Flow:['Render','Input'],Disabled:['Smooth']}};
 const catalog=assets.map(a=>a===pipeline?modified:a),before=JSON.stringify(copy.data);
 const build=(expanded,show)=>graph.buildRigGraph(copy,catalog,expanded,[pipeline.documentId],show);
 const hidden=build({},false),shown=build({},true);
 assert.equal(hidden.nodes.find(n=>n.id==='rig').ports.filter(p=>p.key==='Ranges').length,1);
 assert.equal(hidden.nodes.find(n=>n.id==='section:Ranges').expanded,true);
 assert.deepEqual(hidden.edges.filter(e=>e.source==='section:Ranges').map(e=>e.binding.field),['Ranges.0','Ranges.1']);
 assert.equal(hidden.edges.filter(e=>e.source==='rig'&&e.target==='section:Ranges').length,1);
 assert.equal(hidden.sections.includes('Pipelines'),false);assert.equal(hidden.nodes.some(n=>n.type==='Pipeline'),false);
 assert.equal(shown.nodes.filter(n=>n.type==='Pipeline').length,1);assert.ok(shown.edges.some(e=>e.source==='rig'&&e.binding?.field==='Pipelines.0'));
 assert.deepEqual(hidden.sections.slice(1,4),['Render','Input','Smooth']);
 assert.ok(hidden.nodes.find(n=>n.section==='Render').y<hidden.nodes.find(n=>n.section==='Input').y);
 assert.equal(hidden.nodes.find(n=>n.section==='Smooth').expanded,false);
 assert.equal(build({'section:Smooth':true},false).nodes.find(n=>n.section==='Smooth').expanded,true);
 assert.equal(JSON.stringify(copy.data),before);
});
test('graph merges exact document identities and keeps references separate from pipeline execution',()=>{
 const model=graph.buildRigGraph(rig,assets,expandedInputs());
 const values=model.nodes.filter(n=>n.asset?.type==='Value');assert.equal(values.length,2);
 const targets=model.edges.filter(edge=>edge.binding?.parts[0]==='ValueAssets');assert.equal(targets.length,3);assert.equal(new Set(targets.map(edge=>edge.target)).size,2);
 const shared=targets.find(edge=>edge.source.includes('Enter.transitionInput')).target;assert.equal(targets.find(edge=>edge.source.includes('Change.transitionInput')).target,shared);assert.notEqual(targets.find(edge=>edge.source.includes('Exit.transitionInput')).target,shared);
 for(const edge of model.edges.filter(edge=>edge.binding))assert.equal(edge.id,JSON.stringify([edge.binding.ownerId,edge.binding.parts]));
 assert.ok(!model.edges.some(edge=>edge.source.includes('Enter.transitionInput')&&edge.target.includes('Change.transitionInput')));
 assert.equal(new Set(model.nodes.map(node=>node.id)).size,model.nodes.length);
});
test('overview preserves empty stages and missing inputs remain replaceable without schema fields',()=>{
 const original=JSON.stringify(rig.data),overview=graph.buildRigGraph(rig,assets);
 assert.equal(overview.nodes.find(node=>node.section==='Effects').bindings.length,1);
 assert.ok(overview.nodes.some(node=>node.section==='Render'&&node.bindings.length===0));
 assert.equal(JSON.stringify(rig.data),original);
 const copy=structuredClone(rig);delete copy.data.Processors.Input.Enter;
 const model=graph.buildRigGraph(copy,assets),placeholder=model.nodes.find(node=>node.kind==='asset'&&!node.asset);
 assert.ok(placeholder);assert.deepEqual(placeholder.incoming[0].parts,['Processors','Input','Enter']);
 const world=graph.graphBounds(model.nodes,{'section:Input':{x:-500,y:-200}});assert.ok(world.x<-500&&world.y<-200);assert.ok(Number.isFinite(world.width));
});

test('staging and reroutes are visual, while each drop binding identifies its actual owner',async()=>{
 const {acceptsAsset,appendSlot,routedSegments}=await import('../src/rigConnections.mjs');
 const loose=assets.find(a=>a.type==='Range'&&a.path.includes('/Run/'));
 const view=graph.buildRigGraph(rig,assets,expandedInputs(),[loose.documentId,loose.documentId]);
 const node=view.nodes.find(n=>n.asset?.path===loose.path);
 assert.ok(node);assert.deepEqual(node.incoming,[]);
 const effectStage=view.nodes.find(n=>n.section==='Effects');
 const effectBinding=effectStage.bindings[0];
 assert.equal(appendSlot(effectStage,'Effects',rig),null);
 assert.equal(acceptsAsset(assets.find(a=>a.type==='Effect'),effectBinding,assets),false);
 const target=view.edges.find(edge=>edge.binding?.parts[0]==='ValueAssets');
 const map=new Map(view.nodes.map(n=>[n.id,n]));
 const binding=target.binding,consumer=map.get(target.source),provider=map.get(target.target);
 assert.equal(binding.owner,consumer.asset.path);
 assert.ok(acceptsAsset(provider.asset,binding,assets));assert.equal(acceptsAsset(loose,binding,assets),false);
 assert.equal(acceptsAsset(provider.asset,appendSlot(consumer,'ValueAssets',rig),assets),false);
 const segments=routedSegments(target,map,[{x:10,y:20},{x:30,y:40}],'');
 assert.equal(segments.length,3);assert.match(segments[1],/^M 10 20 .*30 40$/);
});

test('previous boards mirror cards, viewport and knot order exactly once',()=>{
 const old={positions:{rig:{x:912,y:12},'section:Input':{x:420,y:10},'asset:loose':{x:23,y:30}},expanded:{'section:Input':true},placed:['loose'],
  routes:{edge:[{x:220,y:33},{x:450,y:10}]},viewport:{x:52,y:93,zoom:.75}};
 const view=graph.leftToRightView(old,1200);
 assert.deepEqual(view.positions,{rig:{x:0,y:12},'section:Input':{x:492,y:10},'asset:loose':{x:789,y:30}});
 assert.deepEqual(view.routes.edge,[{x:682,y:10},{x:912,y:33}]);
 assert.deepEqual(view.placed,old.placed);assert.deepEqual(view.expanded,old.expanded);
 assert.equal(view.viewport.x+view.positions.rig.x*.75,1200-(52+(912+220)*.75));
 assert.equal(graph.leftToRightView(view,1500),view);assert.equal(old.routes.edge[0].x,220);
});
