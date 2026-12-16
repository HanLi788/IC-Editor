const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const os=require('node:os');
const {chooseMpc}=require('../electron/mpc-picker.cjs');
const {mpcName}=require('../electron/mpc-path.mjs');

test('MPC object paths use the package name and cannot traverse Content',()=>{
 assert.equal(mpcName('/Game/MPC_01.MPC_01'),'MPC_01');
 assert.equal(mpcName('/Game/Materials/共享/MPC_Test.MPC_Test'),'MPC_Test');
 for(const value of [null,{},'/Engine/MPC.MPC','/Game/MPC','/Game/MPC.Other','/Game//M.M','/Game/../M.M','/Game/Bad Name/B.B','/Game/C:/A.A','/Game/A\\B.B']){
  assert.equal(mpcName(value),'');
 }
});

test('MPC browsing resolves existing UE assets, rejects wrong projects and assets, and respects cancel',async t=>{
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'ic-mpc-'));
 t.after(()=>fs.rm(tmp,{recursive:true,force:true}));
 const content=path.join(tmp,'Demo','Content'),workspace=path.join(content,'Lua');
 const file=path.join(content,'Shared','MPC_Demo.uasset');
 const objectPath='/Game/Shared/MPC_Demo.MPC_Demo';
 await fs.mkdir(path.dirname(file),{recursive:true});
 await fs.mkdir(workspace,{recursive:true});
 await fs.writeFile(file,'/Script/Engine.MaterialParameterCollection\0');
 const dialog={showOpenDialog:async(_,options)=>{
  assert.equal(options.defaultPath,file);
  assert.deepEqual(options.properties,['openFile']);
  return {filePaths:[file]};
 }};
 assert.equal(await chooseMpc(dialog,null,workspace,objectPath),objectPath);
 assert.equal(await chooseMpc({showOpenDialog:async()=>({canceled:true})},null,workspace,objectPath),null);
 const unrelated=path.join(tmp,'Other','Content','Lua');
 await fs.mkdir(unrelated,{recursive:true});
 const select={showOpenDialog:async()=>({filePaths:[file]})};
 await assert.rejects(chooseMpc(select,null,unrelated,objectPath),/当前项目/);
 assert.equal(await chooseMpc(select,null,tmp,''),objectPath);
 await fs.writeFile(file,'/Script/Engine.MaterialInstanceConstant\0');
 await assert.rejects(chooseMpc(select,null,workspace,objectPath),/未识别为材质参数集合/);
});
