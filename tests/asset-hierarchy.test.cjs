const test=require('node:test'),assert=require('node:assert/strict');
const model=import('../src/assetHierarchy.mjs');
const asset=(type,id,edges=[])=>({type,documentId:id,path:'Assets/'+id,refs:edges.map(([field,documentId])=>({field,documentId,path:'Assets/'+documentId}))});

test('mount routes honor the source rig, aliases, shared references and registry shortcuts',async()=>{
 const {assetHierarchy,hierarchyTrail}=await model;
 const camera=asset('Camera','camera',[['Assets.0','range'],['Rigs.0','rig1'],['Rigs.1','rig2']]);
 const rig1=asset('Rig','rig1',[['Ranges.0','range'],['Ranges.1','range']]),rig2=asset('Rig','rig2',[['Ranges.0','range']]);
 const range=asset('Range','range');range.path='Assets/Moved/NewName.range';
 const index=assetHierarchy([camera,rig1,rig2,range]);
 assert.deepEqual(hierarchyTrail(index,'range'),['camera','rig1','range']);
 assert.deepEqual(hierarchyTrail(index,'range',[],rig2.path),['camera','rig2','range']);
 assert.deepEqual(hierarchyTrail(index,'range',['camera','rig1'],rig2.path),['camera','rig1','range']);
 assert.deepEqual(hierarchyTrail(index,'rig1',['camera','rig1','range']),['camera','rig1']);
 assert.deepEqual(index.owners.get('range'),['camera','rig1','rig2']);
 assert.deepEqual(hierarchyTrail(index,'range',['missing','range']),['camera','rig1','range']);
 assert.deepEqual(hierarchyTrail(index,'range',['range']),['camera','rig1','range']);
});

test('unmounted documents and cycles open even when a reference is unresolved',async()=>{
 const {assetHierarchy,hierarchyTrail}=await model;
 const a=asset('Input','a',[['child','b'],['missing','orphan']]),b=asset('Sensitivity','b',[['back','a']]);
 const solo=asset('Curve','solo'),root=asset('Rig','rig',[['direct','a']]);
 assert.deepEqual(hierarchyTrail(assetHierarchy([a,b,solo,root]),'b'),['rig','a','b']);
 assert.deepEqual(hierarchyTrail(assetHierarchy([a,b,solo]),'b'),['b']);
 assert.deepEqual(hierarchyTrail(assetHierarchy([solo]),'solo'),['solo']);
});
