const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto'),{spawn}=require('node:child_process');
const directory='ObjectHostingSystem/ObjectHostingConfig.lua';
const literal=text=>{let delimiter='====';while(text.includes(']'+delimiter+']'))delimiter+='=';return '['+delimiter+'['+text+']'+delimiter+']';};
async function collect(workspace){
 const modules={},files={},stamps=new Map();
 const read=async file=>{const text=await fs.readFile(file,'utf8'),stat=await fs.stat(file,{bigint:true});stamps.set(file,[stat.size,stat.mtimeNs,stat.ctimeNs,stat.ino].join(':'));return text;};
 async function walk(dir,prefix){if(prefix!=='CameraFramework.Assets'&&!prefix.startsWith('CameraFramework.Assets.')){const stat=await fs.stat(dir,{bigint:true});stamps.set(dir,[stat.size,stat.mtimeNs,stat.ctimeNs,stat.ino].join(':'));}for(const entry of (await fs.readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){if(entry.isSymbolicLink())continue;if(entry.isDirectory()){if(entry.name!=='Test')await walk(path.join(dir,entry.name),prefix+'.'+entry.name);}else if(entry.name.endsWith('.lua'))modules[prefix+'.'+entry.name.slice(0,-4)]=await read(path.join(dir,entry.name));}}
 await walk(path.join(workspace,'Foundation'),'Foundation');await walk(path.join(workspace,'CameraFramework'),'CameraFramework');await walk(path.join(workspace,'DatabaseSystem'),'DatabaseSystem');
 for(const name of ['ObjectHostingSystem','ObjectHostingConfig'])modules['ObjectHostingSystem.'+name]=await read(path.join(workspace,'ObjectHostingSystem',name+'.lua'));
 if(modules['CameraFramework.Shared.AssetEvents'])await walk(path.join(workspace,'EventBus'),'EventBus');
 const result={modules,files};Object.defineProperty(result,'stamps',{value:stamps});return result;
}
function run(runtime,script){return new Promise(resolve=>{
 const child=spawn(runtime||'lua54',['-'],{windowsHide:true,stdio:['pipe','pipe','pipe']});let output='',errors='',done=false;
 const finish=result=>{if(done)return;done=true;clearTimeout(timer);resolve(result);};
 const failure=message=>({branches:[],filters:[],issues:[{path:directory,severity:'error',message}],runtime:false});
 const timer=setTimeout(()=>{child.kill();finish(failure('输入系统定义读取超时（15 秒）'));},15000);
 child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');
 child.stdout.on('data',s=>output+=s);child.stderr.on('data',s=>errors+=s);child.stdin.on('error',()=>{});
 child.on('error',e=>finish(failure(e.message)));child.on('close',()=>{try{const line=output.split(/\r?\n/).find(s=>s.startsWith('EFFECT_CATALOG:'));if(!line)throw Error(errors||output||'输入系统未返回定义列表');finish({...JSON.parse(line.slice(15)),runtime:true});}catch(e){finish(failure(e.message));}});child.stdin.end(script);
});}
// Cache by source and definition contents, including the context field declarations and interface registry.
class EffectCatalog {
 async read(workspace,runtime,overrides={}){
  let bundle;
  try{bundle=await collect(workspace);}catch(e){return {revision:'unavailable:'+e.message,branches:[],filters:[],runtime:false,issues:[{path:directory,severity:'error',message:e.message}]};}
  this.bundle=bundle;
  bundle={...bundle,modules:{...bundle.modules}};
  for(const [relative,source] of Object.entries(overrides))if(relative.endsWith('.lua')&&source!==null)bundle.modules['CameraFramework.'+relative.slice(0,-4).split('/').join('.')]=source;
  if(!Object.hasOwn(bundle.modules,'CameraFramework.Editor.RigSections'))
   bundle.legacyRigSections=await fs.readFile(path.join(__dirname,'legacy-rig-sections.lua'),'utf8');
  const payload=JSON.stringify(bundle),revision=crypto.createHash('sha256').update(payload).digest('hex');
  if(this.revision!==revision){
   this.revision=revision;
   this.pending=(async()=>{
    const performanceReader=await fs.readFile(path.join(__dirname,'performance-catalog.lua'),'utf8');
    const script='local readPerformanceNames=(function()\n'+performanceReader+'\nend)()\nlocal Json=assert(load('+literal(bundle.modules['Foundation.Serialization.JsonReader'])+'))()\nlocal bundle=Json.Decode('+literal(payload)+')\n'+await fs.readFile(path.join(__dirname,'effect-catalog.lua'),'utf8');
    return {...await run(runtime,script),revision,channelBindings:!!bundle.modules['CameraFramework.Editor.Validation.EffectChannel'],
     ownedRigEffects:!!bundle.modules['CameraFramework.GameplayCameraSystem.Core.OwnedRigEffect'],
     multipleEffectBindings:!!bundle.modules['Foundation.Easing.LinearPolyline']};
   })();
  }
  const result=await this.pending;
  if(!result.runtime&&this.revision===revision)this.revision=undefined;
  return result;
 }
}
module.exports={EffectCatalog};
