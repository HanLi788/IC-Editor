const {test,before}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {encode}=require('../electron/project.cjs');
const {fixture,source}=require('./framework-fixture.cjs');
const {Documents}=require('../electron/documents.cjs');

const {speedEffect}=require('./effect-fixture.cjs');
let project,sets,effectPath;
before(async()=>{
  sets=await import('../src/effectSets.mjs');
  project=await fixture();
  const effect=await speedEffect(project);
  effectPath=effect.path;
});
test('form set parsing agrees with Lua on boundaries, unions, constants and invalid expressions',async()=>{
  const inputs=['[0,300] or [600,999) or {500}','[0,300]or[600,999)or{500}','[0,300] or [600,999) ∪ {500}','{0} or {1}','[0,1] or [1,2]',
    'or {1}','{1} or','{1} or or {2}','{1} or ∪ {2}','{1} OR {2}','{1} xor {2}','{1} oror {2}','{1} _or {2}','{1} or2 {2}','false or {1}','{1 or 2}','{1} or os.exit()','[0,300]∪[600,999)∪{500}','{0}∪{1}','(0,1)∪{1}∪(1,2)','[0,1)∪(1,2]',
    '[-9000000000000000000,9000000000000000000]',' { -.5, +1e2 } ','[0,1]∪[1,2]','{5}','[5,5]',
    '', '{}','{1,}','{1,,2}','(1,1)','[2,1]','[0,inf)','{NaN}','{0x10}','{1e2e3}','{os.exit()}',
    '[0,1]|[2,3]','{1}∪','∪{1}','{1}∪ ∪{2}','[-1e308,1e308]',Array(257).fill('{0}').join('∪'),' '.repeat(8193)+'{1}'];
  const cases=inputs.flatMap(text=>[false,true].map(output=>({text,output})));
  const lua=`local S=require('CameraFramework.Shared.NumberSet');local J=require('Foundation.Serialization.JsonReader')
for _,c in ipairs(J.Decode(io.read('*a'))) do local ok,s=pcall(c.output and S.Output or S.Parse,c.text,'Set');if not ok then print('invalid') else io.write(string.format('%.17g,%.17g,%d',s.Min,s.Max,#s.Parts));for _,p in ipairs(s.Parts) do io.write(string.format(';%.17g,%.17g,%s,%s',p.Min,p.Max,tostring(p.Left),tostring(p.Right))) end;io.write('\\n') end end`;
  const result=spawnSync(path.resolve('runtime/lua54.exe'),['-e',lua],{cwd:path.dirname(source),input:JSON.stringify(cases),encoding:'utf8',windowsHide:true});
  assert.equal(result.status,0,result.stderr);
  const lines=result.stdout.trim().split(/\r?\n/);
  for(let i=0;i<cases.length;i++){
    const {text,output}=cases[i];let js;
    try{js=sets.parseEffectSet(text,output);}catch{assert.equal(lines[i],'invalid',text);continue;}
    assert.notEqual(lines[i],'invalid',text);
    const [head,...parts]=lines[i].split(';'),[min,max,count]=head.split(',').map(Number);
    assert.deepEqual([js.min,js.max,js.parts.length],[min,max,count],text);
    assert.deepEqual(js.parts,parts.map(p=>{const [a,b,l,r]=p.split(',');return {min:Number(a),max:Number(b),left:l==='true',right:r==='true'};}),text);
  }
});
test('new output templates handle singleton domains and projects without curves',()=>{
  const curves=[{type:'Curve',documentId:'Shared/CurveAssets/Bezier/Linear.curve',path:'Assets/Shared/CurveAssets/Bezier/Linear.curve'}];
  assert.deepEqual(sets.effectOutputTemplate('{1}',curves),{Type:'Scalar',Range:'{0}'});
  assert.deepEqual(sets.effectOutputTemplate('[0,1]',[]),{Type:'Scalar',Range:'{0}'});
  assert.deepEqual(sets.effectOutputTemplate('[0,1]',curves),{Type:'Scalar',Range:'[0,1]',Curve:{$ref:{DocumentId:curves[0].documentId,Pointer:''}}});
});
test('binding edits preserve the write switch until the last interface is cleared',async()=>{
  const {applyEffectBindings,effectBindings,effectChannelRow}=await import('../src/effectChannels.mjs');
  for(const kind of ['Effect','PostEffect']){
    const row={...effectChannelRow({type:'Scalar',component:'X'},kind),Description:'Test'};
    const [empty]=effectBindings(row);
    const first={...empty,Source:{Branch:'CameraViewpoint',Interface:'GetSpeedValue'}};
    const second={...first,Range:'[0,2]'};
    const bound=applyEffectBindings(row,[first]);
    assert.equal(bound.bWrite,false);
    assert.equal(applyEffectBindings(bound,[first,second]).bWrite,false);
    const writing=applyEffectBindings({...bound,bWrite:true},[first,second]);
    assert.equal(writing.bWrite,true);
    const remaining=applyEffectBindings(writing,[second]);
    assert.equal(remaining.bWrite,true);
    assert.deepEqual(applyEffectBindings({...bound,bWrite:true},[empty]),row);
    const cleared=applyEffectBindings(remaining,[empty]);
    assert.equal(cleared.bWrite,false);
    assert.equal(cleared.Bindings[0].Source,undefined);
    assert.equal(applyEffectBindings(cleared,[first]).bWrite,false);
  }
});
test('gameplay effect saves independent bindings through the incremental validator',async()=>{
  const original=await project.read(effectPath),assets=(await project.getSnapshot()).assets;
  const {applyEffectBindings,channelEffect,effectBindings,effectChannelRow}=await import('../src/effectChannels.mjs');
  const effect=channelEffect(JSON.parse(original.text),'Effect',assets);
  const originalRow=effect.Outputs.FOV;
  const [first]=effectBindings(originalRow);
  const second={...first,Domain:'[0,300] or (400,600]',Curve:{ParentType:'LinearPolyline',Points:[{X:0,Y:0},{X:.4,Y:.7},{X:1,Y:1}]}};
  effect.Outputs.FOV=applyEffectBindings(originalRow,[first,second]);
  effect.Outputs.Distance={...effectChannelRow({name:'Distance',type:'Scalar'},'Effect'),bWrite:true,
    Source:{Branch:'CameraViewpoint',Filter:'#2',Interface:'GetSpeedValue',Params:{Mode:{Value:'Horizontal',Order:1}}}};
  const saved=await project.save({...original,text:encode(effect)});
  assert.deepEqual(JSON.parse(saved.text),effect);
  const invalid=structuredClone(effect);invalid.Outputs.FOV.Bindings[1].Curve.Points[1].X=0;
  await assert.rejects(()=>project.save({...saved,text:encode(invalid)}));
  assert.deepEqual((await project.validate()).issues,[]);
  await project.save({...saved,text:original.text});
});

test('saving a legacy positional source upgrades parameters and validates the named form before writing',async()=>{
  const original=await project.read(effectPath),data=JSON.parse(original.text);
  data.Source.Params=['Horizontal',false,1.5];
  const saved=await project.save({...original,text:encode(data)});
  const next=JSON.parse(saved.text);
  assert.deepEqual(next.Source.Params,{Mode:{Value:'Horizontal',Order:1},Param2:{Value:false,Order:2},Param3:{Value:1.5,Order:3}});
  for(const invalid of [{A:{Value:false,Order:1},B:{Value:0,Order:1}},{A:{Value:1,Order:2}},{A:{Order:1}},{A:{Order:1,Value:{}}}]){
    next.Source.Params=invalid;
    await assert.rejects(()=>project.save({...saved,text:encode(next)}));
    assert.equal((await project.read(effectPath)).text,saved.text);
  }
  await project.save({...saved,text:original.text});
});
test('version one effects save constant outputs and copy as valid typed assets',async()=>{
  const original=await project.read(effectPath),data=JSON.parse(original.text);
  assert.equal(data.SchemaVersion,1);assert.equal(data.Weight,undefined);
  data.Domain='{0} or {1}';data.Outputs={FOV:{Type:'Scalar',Range:'{5}'},'AnchorLocOffset.X':{Type:'Scalar',Range:'{-2}'}};
  const saved=await project.save({...original,text:encode(data)});
  assert.deepEqual(JSON.parse(saved.text),data);
  const dest='Assets/GameplayCameraSystem/Custom/Constant.effect',snap=await project.snapshot();
  await project.mutate({kind:'copy',sourcePath:effectPath,path:dest,snapshotRevision:snap.snapshotRevision});
  assert.deepEqual(JSON.parse((await project.read(dest)).text).Outputs,data.Outputs);
  assert.deepEqual((await project.validate()).issues,[]);
  await project.save({...saved,text:original.text});
});
test('real Lua validation rejects old fields, invalid sets and ambiguous mappings without overwriting disk',async()=>{
  const original=await project.read(effectPath);
  for(const change of [v=>v.SchemaVersion=6,v=>v.Weight=1,v=>delete v.Domain,v=>v.Domain='[0,1)∪',
    v=>v.Outputs.FOV.DeadZone={Min:0,Max:1},v=>v.Outputs.FOV.Weight=1,v=>v.Outputs.FOV.Range='{0,1}',
    v=>v.Outputs.FOV.Range='(0,20]',v=>delete v.Outputs.FOV.Curve,v=>v.Domain='{1}',
    v=>v.Outputs.FOV.Reference='World',v=>v.Outputs={'AnchorLocOffset.X':{Type:'Scalar',Range:'{1}',Reference:'Absolute'}},
    v=>v.Outputs={AnchorLocOffset:{Type:'Vector',Range:['{0}','{0}','{0}']}},v=>v.Outputs={'AnchorLocOffset.X':{Type:'Vector',Range:'{0}'}},v=>v.Outputs={'AnchorLocOffset.W':{Type:'Scalar',Range:'{0}'}}]){
    const data=JSON.parse(original.text);change(data);
    await assert.rejects(()=>project.save({...original,text:encode(data)}));
    assert.equal((await project.read(effectPath)).text,original.text);
  }
});
test('shared domain and dotted output edits preserve undo and save through Documents',async()=>{
  const original=await project.read(effectPath),store=new Documents(project),doc=await store.ensure(effectPath),data=JSON.parse(doc.text);
  store.editField({path:doc.path,parts:['Domain'],baseValue:data.Domain,value:'[0,300] or [600,999) or {500}'});
  store.editField({path:doc.path,parts:['Outputs'],baseValue:data.Outputs,value:{'AnchorLocOffset.X':{Type:'Scalar',Range:'{-5}'}}});
  store.editField({path:doc.path,parts:['Outputs','AnchorLocOffset.X','Range'],baseValue:'{-5}',value:'{5}'});
  store.history(doc.path);assert.equal(JSON.parse(doc.text).Outputs['AnchorLocOffset.X'].Range,'{-5}');
  await store.save({paths:[doc.path],versions:{[doc.path]:doc.version}});
  await project.save({...await project.read(effectPath),text:original.text});
});

test('registry is read from workspace Lua, validates declarations and refreshes source changes',async()=>{
 const file=path.join(project.workspaceRoot,'ObjectHostingSystem/ObjectHostingConfig.lua');
 const original=await fs.readFile(file,'utf8');
 const catalog=async()=>(await project.snapshot()).effectCatalog;
 const before=await catalog();
 assert.ok(before.branches.find(o=>o.name==='CameraViewpoint').interfaces.includes('IsMoving'));
 assert.ok(!before.branches.some(o=>['CameraFrameworkDatabase','Viewpoint','Actor','CurrentTarget'].includes(o.name)));
 assert.ok(before.filters.includes('CurrentTarget'));
 assert.equal(before.channels.length,15);
 assert.deepEqual(before.outputs.slice(0,3),['X','Y','Z'].map(component=>({name:'AnchorLocOffset.'+component,type:'Scalar',channel:'AnchorLocOffset',component})));
 try{
  await fs.writeFile(file,original.replace('IsMoving = true,','CustomScalar = true,'));
  const after=await catalog();
  assert.notEqual(before.revision,after.revision);
  assert.ok(after.branches.find(b=>b.name==='CameraViewpoint').interfaces.includes('CustomScalar'));
  assert.ok(!after.branches.find(o=>o.name==='CameraViewpoint').interfaces.includes('IsMoving'));
 }finally{await fs.writeFile(file,original);}
});
test('save validates branch methods, instance filters and scalar parameters with workspace Lua',async()=>{
 const original=await project.read(effectPath);
 const invalid=[v=>v.Source.bMemberFunction=true,v=>v.Source.Interface='Typo',v=>v.Source.Branch='MissingBranch'];
 invalid.push(v=>v.Source.Params=[{}],v=>v.Source.Filter='Unknown',v=>v.Source={Branch:'CameraFrameworkDatabase',Filter:'Unique',Interface:'PublishSavedDocuments',Params:[{}]});
 for(const change of invalid){
  const data=JSON.parse(original.text);change(data);await assert.rejects(()=>project.save({...original,text:encode(data)}));assert.equal((await project.read(effectPath)).text,original.text);
 }
 const data=JSON.parse(original.text);data.Source={Branch:'CameraViewpoint',Filter:'#1',Interface:'IsMoving',Params:{}};data.Domain='{0} or {1}';await project.save({...original,text:encode(data)});await project.save({...await project.read(effectPath),text:original.text});
});
