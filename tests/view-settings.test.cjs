const {test}=require('node:test'),assert=require('node:assert/strict');
const Fonts=require('../electron/fonts.cjs'),{graphView}=require('../electron/view-settings.cjs');
test('font preferences independently preserve installed family and italic selection',()=>{
 const installed=[...Fonts.families.chinese,...Fonts.families.western];let current=Fonts.defaults();
 current=Fonts.patchFonts(current,{chinese:{family:'SimSun',italic:true}},installed);current=Fonts.patchFonts(current,{western:{family:'Consolas',italic:false}},installed);
 assert.deepEqual(current,{size:12,chinese:{family:'SimSun',italic:true},western:{family:'Consolas',italic:false}});
 assert.equal(Fonts.patchFonts(current,{size:18},installed).size,18);
 assert.throws(()=>Fonts.patchFonts(current,{size:900},installed));
 assert.equal(Fonts.normalizeFonts({size:'invalid'},installed).size,12);
 assert.throws(()=>Fonts.patchFonts(current,{western:{family:'unknown'}},installed));assert.throws(()=>Fonts.patchFonts(current,{chinese:{italic:'true'}},installed));
 assert.equal(Fonts.normalizeFonts(current,['Microsoft YaHei UI','Segoe UI']).chinese.family,'Microsoft YaHei UI');
 assert.deepEqual(Fonts.defaults().western,{family:'Cambria',italic:true});
 assert.deepEqual(Fonts.normalizeFonts(undefined,['Segoe UI']).western,{family:'Segoe UI',italic:true});
 assert.deepEqual(Fonts.normalizeFonts({western:{family:'Segoe UI',italic:false}},installed).western,{family:'Segoe UI',italic:false});
});
test('graph layout persistence stores only bounded visual state and never a rig configuration',()=>{
 assert.deepEqual(graphView({positions:{rig:{x:120,y:-10}},expanded:{'section:Input':true},viewport:{x:2,y:3,zoom:.5},Processors:{Input:{}}}),{positions:{rig:{x:120,y:-10}},expanded:{'section:Input':true},viewport:{x:2,y:3,zoom:.5}});
 for(const bad of [{positions:{rig:{x:Infinity,y:0}}},{viewport:{x:0,y:0,zoom:0}},{expanded:{rig:'true'}}])assert.throws(()=>graphView(bad));
 const polluted=graphView(JSON.parse('{"positions":{"__proto__":{"x":1,"y":2}}}'));assert.ok(Object.hasOwn(polluted.positions,'__proto__'));assert.equal(Object.getPrototypeOf(polluted.positions),Object.prototype);
});
