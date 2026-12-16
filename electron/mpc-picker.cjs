const fs=require('node:fs/promises');
const path=require('node:path');
const {mpcName}=require('./mpc-path.mjs');

function contentDirectory(workspace){
 const parent=path.dirname(workspace);
 return path.basename(parent).toLowerCase()==='content'?parent:null;
}

async function chooseMpc(dialog,win,workspace,current){
 const content=contentDirectory(workspace);
 const defaultPath=content&&mpcName(current)
  ?path.join(content,current.slice('/Game/'.length,current.lastIndexOf('.'))+'.uasset')
  :content||workspace;
 const result=await dialog.showOpenDialog(win,{title:'选择材质参数集合',defaultPath,
  properties:['openFile'],filters:[{name:'Unreal Engine · MPC',extensions:['uasset']}]});
 if(result.canceled)return null;
 const file=await fs.realpath(result.filePaths[0]);
 // 独立的 Lua 工作区没有相邻的 Content，使用所选 UE 项目的 Content。
 let root=content&&await fs.realpath(content);
 if(!root){
  root=path.dirname(file);
  while(path.basename(root).toLowerCase()!=='content'){
   if(root===path.dirname(root))throw Error('请选择 UE 项目 Content 目录下的材质参数集合');
   root=path.dirname(root);
  }
 }
 const relative=path.relative(root,file);
 if(path.isAbsolute(relative)||relative.startsWith('..'+path.sep)||!relative.toLowerCase().endsWith('.uasset'))
  throw Error('请选择当前项目 Content 目录下的材质参数集合');
 const asset=relative.slice(0,-'.uasset'.length).split(path.sep).join('/');
 const objectPath='/Game/'+asset+'.'+path.posix.basename(asset);
 if(!mpcName(objectPath))throw Error('无效的 MPC 对象路径');
 // 仅检查未烘焙 UE 资产的类标记。具体标量仍由运行时在绑定时核对。
 const handle=await fs.open(file,'r');
 try{
  const head=Buffer.alloc(1024*1024);
  const {bytesRead}=await handle.read(head);
  if(!head.subarray(0,bytesRead).includes('/Script/Engine.MaterialParameterCollection\0'))
   throw Error('所选资产未识别为材质参数集合');
 }finally{await handle.close();}
 return objectPath;
}
module.exports={chooseMpc};
