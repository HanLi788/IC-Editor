const {test}=require('node:test');
const assert=require('node:assert/strict');
const {namedSource,migrateEffectParams,orderedParams,parameterIssue,packParams}=require('../electron/effect-params.mjs');
const {parseParameter,parameterText,reorderParameters}=require('../src/parameterValues.mjs');

test('legacy source arrays keep order, false, zero, empty strings and old speed flags',()=>{
 const old={Object:'Viewpoint',Interface:'GetSpeedValue',Params:[false,0,'']};
 const current=namedSource(old);
 assert.equal(current.Branch,'CameraViewpoint');
 assert.equal(current.Filter,'CurrentViewpoint');
 assert.deepEqual(current.Params,{Mode:{Order:1,Value:'Spatial'},Param2:{Order:2,Value:0},Param3:{Order:3,Value:''}});
 assert.deepEqual(old.Params,[false,0,'']);
 assert.deepEqual(namedSource({Interface:'IsMoving',Params:[false]}).Params,{bHorizontal:{Order:1,Value:false}});
 assert.deepEqual(namedSource({Interface:'GetVelocityComponentValue',Params:['Y']}).Params,{Axis:{Order:1,Value:'Y'}});
 assert.deepEqual(namedSource({Interface:'Custom',Params:[]}).Params,{});
 assert.equal(namedSource({Interface:'Custom'}).Params,undefined);
});
test('normalization covers root, channel sources and nested bindings and leaves literal values alone',()=>{
 const old=()=>({Interface:'Custom',Params:['Shared/example.curve',false]});
 const asset={Source:old(),Outputs:{A:{Source:old()},B:{Bindings:[{Source:old()},{Source:old()}]}},Unrelated:{Source:old()}};
 assert.equal(migrateEffectParams(asset),true);
 for(const row of [asset,asset.Outputs.A,...asset.Outputs.B.Bindings]){
  assert.deepEqual(row.Source.Params,{Param1:{Value:'Shared/example.curve',Order:1},Param2:{Value:false,Order:2}});
 }
 assert.equal(migrateEffectParams(asset),false);
 assert.deepEqual(asset.Unrelated.Source,old());
});
test('Order is independent of key enumeration and is rebuilt after a drag or deletion',()=>{
 const params={Scale:{Value:1,Order:3},Mode:{Value:'Horizontal',Order:1},'2':{Value:false,Order:2}};
 const entries=orderedParams(params);
 assert.deepEqual(entries.map(item=>item.value),['Horizontal',false,1]);
 const result=reorderParameters(entries,2,0);result.splice(1,1);
 assert.deepEqual(packParams(result),{Scale:{Value:1,Order:1},'2':{Value:false,Order:2}});
 assert.equal(parameterIssue(params),'');
 for(const invalid of [null,[],{A:{Value:1,Order:1.5}},{A:{Value:1,Order:2}},
   {A:{Value:1,Order:1},B:{Value:false,Order:1}},{A:{Value:Infinity,Order:1}},
   {A:{Order:1}},{A:{Value:true,Order:1,Unknown:2}},{A:{Value:[],Order:1}}])assert.ok(parameterIssue(invalid));
 for(const name of ['','  ','$ref'])assert.throws(()=>packParams([{name,value:0}]));
 assert.throws(()=>packParams([{name:'Mode',value:0},{name:'Mode',value:1}]));
 assert.equal(Object.hasOwn(packParams([{name:'__proto__',value:false}]),'__proto__'),true);
});
test('typed values round trip without mistaking numeric or boolean strings for other types',()=>{
 for(const value of [0,-1,0.05,true,false,'true','false','0','1e2','', 'a"b','  mode ', 'a\nb','Horizontal','中文','1e','+','Infinity']){
  assert.equal(parseParameter(parameterText(value)),value);
 }
 assert.equal(parseParameter('1.0'),1);
 assert.equal(parseParameter('false'),false);
 assert.equal(parseParameter('"false"'),'false');
 for(const text of ['1e','1e900','NaN','-Infinity','"oops'])assert.throws(()=>parseParameter(text));
});
