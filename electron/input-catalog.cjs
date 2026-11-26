const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto'),{spawn}=require('node:child_process');
const directory='InputSystem/Assets';
const literal=text=>{let delimiter='====';while(text.includes(']'+delimiter+']'))delimiter+='=';return '['+delimiter+'['+text+']'+delimiter+']';};
async function collect(workspace){
 const modules={},files={},stamps=new Map();
 const read=async file=>{const text=await fs.readFile(file,'utf8'),stat=await fs.stat(file,{bigint:true});stamps.set(file,[stat.size,stat.mtimeNs,stat.ctimeNs,stat.ino].join(':'));return text;};
 async function walkModules(folder,prefix){
   const stat=await fs.stat(folder,{bigint:true});
   stamps.set(folder,[stat.size,stat.mtimeNs,stat.ctimeNs,stat.ino].join(':'));
   const entries=await fs.readdir(folder,{withFileTypes:true});
   for(const entry of entries.sort((a,b)=>a.name.localeCompare(b.name))){
     const file=path.join(folder,entry.name);
     if(entry.isDirectory()&&entry.name!=='Test'&&entry.name!=='Assets')await walkModules(file,prefix+'.'+entry.name);
     else if(entry.isFile()&&entry.name.endsWith('.lua'))modules[prefix+'.'+entry.name.slice(0,-4)]=await read(file);
   }
 }
 for(const name of ['Foundation','InputSystem','DatabaseSystem'])await walkModules(path.join(workspace,name),name);
 const assets=path.join(workspace,directory);
 const indexName='Documents.index.json';
 files[indexName]=await read(path.join(assets,indexName));
 files['Documents.wal']=await read(path.join(assets,'Documents.wal'));
 const index=JSON.parse(files[indexName].replace(/^\uFEFF/,''));
 const root=await fs.realpath(assets);
 for(const {Path:name} of index.Documents){
   if(typeof name!=='string'||name.split('/').some(part=>!part||part==='..'||part==='.')||/[\\:]/.test(name))throw Error('非法输入文档路径：'+name);
   let file;
   try{file=await fs.realpath(path.join(root,name));}
   catch(error){if(error.code==='ENOENT')continue;throw error;} // Official WAL may contain a recoverable image.
   const relative=path.relative(root,file);
   if(relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))throw Error('输入文档越界：'+name);
   files[name]=await read(file);
 }
 const result={modules,files};Object.defineProperty(result,'stamps',{value:stamps});return result;
}
function run(runtime,script){return new Promise(resolve=>{
 const child=spawn(runtime||'lua54',['-'],{windowsHide:true,stdio:['pipe','pipe','pipe']});let output='',errors='',done=false;
 const finish=result=>{if(done)return;done=true;clearTimeout(timer);resolve(result);};
 const failure=message=>({contexts:[],issues:[{path:directory,severity:'error',message}],runtime:false});
 const timer=setTimeout(()=>{child.kill();finish(failure('输入系统定义读取超时（15 秒）'));},15000);
 child.stdout.on('data',s=>output+=s);child.stderr.on('data',s=>errors+=s);child.stdin.on('error',()=>{});
 child.on('error',e=>finish(failure(e.message)));child.on('close',()=>{try{const line=output.split(/\r?\n/).find(s=>s.startsWith('INPUT_CATALOG:'));if(!line)throw Error(errors||output||'输入系统未返回定义列表');finish({...JSON.parse(line.slice(14)),runtime:true});}catch(e){finish(failure(e.message));}});child.stdin.end(script);
});}
// Cache by source and definition contents, never by a hardcoded set of IMC names.
class InputCatalog {
 async read(workspace,runtime){
  let bundle;
  try{bundle=await collect(workspace);}catch(e){return {revision:'unavailable:'+e.message,contexts:[],runtime:false,issues:[{path:directory,severity:'error',message:e.message}]};}
  this.bundle=bundle;
  const payload=JSON.stringify(bundle),revision=crypto.createHash('sha256').update(payload).digest('hex');
  if(this.revision!==revision){
   this.revision=revision;
   this.pending=(async()=>{
    const script='local Json=assert(load('+literal(bundle.modules['Foundation.Serialization.JsonReader'])+'))()\nlocal bundle=Json.Decode('+literal(payload)+')\n'+await fs.readFile(path.join(__dirname,'input-catalog.lua'),'utf8');
    return {...await run(runtime,script),revision};
   })();
  }
  const result=await this.pending;
  if(!result.runtime&&this.revision===revision)this.revision=undefined;
  return result;
 }
}
function inputIssues(asset,catalog){
 const data=asset.data;if(asset.type!=='Input'||!asset.path.endsWith('.userInput')||data.SchemaVersion!==1)return [];
 const issue=(field,message)=>({path:asset.path,field,message,severity:'error'}),context=catalog.contexts.find(c=>c.name===data.IMCName);
 if(!context||context.error)return [issue('IMCName','IMCName 不存在或定义无效：'+String(data.IMCName??''))];
 return Object.entries(data.Channels||{}).filter(([,c])=>c?.bEnabled===true&&!context.mappings.includes(c.MappingName)).map(([name,c])=>issue('Channels.'+name+'.MappingName','MappingName 不存在于 '+data.IMCName+'：'+String(c.MappingName??'')));
}
module.exports={InputCatalog,inputIssues};
