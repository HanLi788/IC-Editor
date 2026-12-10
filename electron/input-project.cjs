const fs = require('node:fs/promises');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {execFile} = require('node:child_process');
const {Project, cleanRelative, encode, hash, json} = require('./project.cjs');
const indexFile = 'Assets/Documents.index.json';
const types = {'.imc':'IMC', '.mapping':'Mapping', '.Input':'InputSystem'};
const reference = id => ({$ref:{DocumentId:id, Pointer:''}});
const protectedTypes = new Set(['InputSystem']);
const {imcMappingDirectory,canMountMapping} = require('./input-paths.mjs');

function mappingRegistration(owner,ownerDraft,mount,dest,id) {
  const directory=imcMappingDirectory(owner.path);
  if(!canMountMapping(owner.path,dest))throw Error(owner.path+' 只能挂载 '+directory+'/ 下的映射，当前目标为 '+dest);
  const draft=ownerDraft?json(ownerDraft.text):owner.data;
  const base=path.posix.basename(dest,'.mapping').replaceAll('.','_');
  let alias=mount.alias??base;
  if(mount.alias!==undefined){
    if(draft.Mappings[alias]?.$ref?.DocumentId!==mount.expectedId||!mount.expectedId)throw Error('映射挂载已变化，请重试。');
  }else{
    for(let n=2;Object.hasOwn(owner.data.Mappings,alias)||Object.hasOwn(draft.Mappings,alias);n++)alias=base+'_'+n;
  }
  const attach=data=>encode({...data,Mappings:{...data.Mappings,[alias]:reference(id)}});
  const saved=attach(owner.data);
  return {path:owner.path,saved,revision:hash(saved),text:attach(draft)};
}

function runLua(project, args, input) {
  return new Promise((resolve,reject)=>{
    const child = execFile(project.runtime, args, {
      cwd:project.workspaceRoot, windowsHide:true, timeout:20000, maxBuffer:2**20,
      env:{...process.env,LUA_PATH:'./?.lua;./?/init.lua;;'}
    }, (error,stdout,stderr)=>{
      if(error)return reject(Error(stderr.trim() || error.message));
      try { resolve(JSON.parse(stdout)); } catch(parseError) { reject(parseError); }
    });
    child.stdin.on('error',()=>{});
    child.stdin.end(input === undefined ? undefined : JSON.stringify(input));
  });
}

async function validateSource(project, index, files) {
  const script = await fs.readFile(path.join(__dirname,'input-validate.lua'),'utf8');
  return runLua(project, ['-e'+script], {index,files});
}

class InputProject extends Project {
  static async open(folder,storage,runtime) {
    let selected = await fs.realpath(folder);
    if (['InputSystem','CameraFramework'].includes(path.basename(selected))) selected = path.dirname(selected);
    const root = await fs.realpath(path.join(selected,'InputSystem'));
    const project = new InputProject(root,storage,runtime);
    project.module = 'input';
    await project.snapshot();
    return project;
  }

  async editQueue(action, input) {
    await Promise.all(['Editor/Edit.lua','Assets/Documents.wal','Assets/Editor.wal'].map(file=>this.resolve(file)));
    return runLua(this, ['InputSystem/Editor/Edit.lua',action], input);
  }

  async setLive(enabled) {
    const live = enabled ? await this.editQueue('view') : null;
    const inv = await this.inventory(live);
    this.liveSession = live?.SessionId;
    return this.installInventory(inv);
  }

  async read(relative) {
    const inv = this.inventoryState;
    const asset = this.liveSession && inv?.byPath.get(relative);
    if (!asset) return super.read(relative);
    return {path:relative,text:inv.texts[relative.slice(7)],revision:asset.revision,readOnly:asset.type!=='Mapping'};
  }

  async inventory(live) {
    if (live === undefined && this.liveSession) {
      live = await this.editQueue('view');
      if (live.SessionId !== this.liveSession) throw Error('游戏会话已变化，请重新连接游戏会话。');
    }
    const directories = ['Assets'];
    for (const dir of directories) {
      for (const entry of await fs.readdir(await this.resolve(dir),{withFileTypes:true})) {
        if (entry.isDirectory() && !entry.isSymbolicLink()) directories.push(dir+'/'+entry.name);
      }
    }
    const index = await super.read(indexFile);
    if (live && live.IndexText !== index.text) throw Error('输入索引已变化，请重试。');
    const definitions = json(index.text).Documents;
    const texts = Object.create(null);
    const paths = new Set();
    await Promise.all(definitions.map(async def=>{
      const file = 'Assets/'+cleanRelative(def.Path);
      if(paths.has(file.toLowerCase()))throw Error('重复的输入资产路径：'+file);
      paths.add(file.toLowerCase());
      if (live) {
        if (!Object.hasOwn(live.Documents,def.DocumentId)) throw Error('游戏会话缺少输入文档：'+def.DocumentId);
        texts[def.Path] = encode(live.Documents[def.DocumentId]);
      } else texts[def.Path] = (await super.read(file)).text;
    }));
    return this.describeInventory(index,directories,texts);
  }

  describeInventory(index,directories,texts) {
    const assets = json(index.text).Documents.map(def=>{
      const file = 'Assets/'+def.Path;
      const text = texts[def.Path];
      const type = types[path.posix.extname(def.DocumentId)];
      let data;
      try { data=json(text); } catch { data=null; }
      return {path:file,documentId:def.DocumentId,type,data,revision:hash(text),refs:[]};
    });
    const byId = new Map(assets.map(a=>[a.documentId,a]));
    for (const a of assets) {
      function visit(value,parts) {
        if (!value || typeof value!=='object') return;
        for (const [k,v] of Object.entries(value)) {
          if (k==='$ref') {
            const id=v?.DocumentId;
            a.refs.push({path:byId.get(id)?.path,documentId:id,field:parts.join('.')});
          } else visit(v,[...parts,k]);
        }
      }
      visit(a.data,[]);
    }
    const revision=hash(index.text+assets.map(a=>a.revision).join('')+JSON.stringify(directories.sort()));
    return {index,texts,assets,directories,revision,byPath:new Map(assets.map(a=>[a.path,a]))};
  }

  async snapshot() { return this.installInventory(await this.inventory()); }

  installInventory(inv) {
    if (this.current?.snapshotRevision!==inv.revision) this.epoch++;
    this.inventoryState=inv;
    this.current={module:'input',inputLive:!!this.liveSession,root:this.root,workspaceRoot:this.workspaceRoot,snapshotRevision:inv.revision,
      directories:inv.directories,assets:inv.assets,files:inv.assets.map(a=>({path:a.path,name:path.posix.basename(a.path),dir:path.posix.dirname(a.path)})),
      issues:[],effectCatalog:{},inputCatalog:{contexts:[],issues:[],signals:[],...this.inputSignals}};
    return this.current;
  }
  async evaluate(inv,overrides={}) {
    const files={...inv.texts};
    for(const [file,text] of Object.entries(overrides)) {
      if(file!==indexFile){if(text===null)delete files[file.slice(7)];else files[file.slice(7)]=text;}
    }
    try {
      this.inputSignals=await validateSource(this,overrides[indexFile]??inv.index.text,files);
      return {issues:[],checked:Object.keys(files).length,epoch:this.epoch,runtime:true};
    } catch(error) {
      return {issues:[{severity:'error',path:Object.keys(overrides)[0]||'Assets',message:error.message}],checked:0,epoch:this.epoch,runtime:true};
    }
  }
  checkCandidate(overrides={}) {return this.evaluate(this.inventoryState,overrides);}
  async validate(overrides={}) {
    await this.snapshot();
    const result=await this.checkCandidate(overrides);
    Object.assign(this.current.inputCatalog,this.inputSignals);
    this.current.issues=result.issues;
    return result;
  }
  async warmup(){
    try { return await this.validate(); }
    catch(error) {
      if(!this.liveSession)throw error;
      const issues=[{severity:'error',path:'Assets',message:error.message}];
      this.current={...this.current,issues};
      return {issues,checked:0,epoch:this.epoch,runtime:true};
    }
  }
  noteChange(file,domain) {
    if (!file || domain!=='InputSystem' || !String(file).endsWith('.tmp')) this.fullRefresh=true;
  }
  async flushChanges(){
    if(!this.fullRefresh)return {snapshot:this.current,changed:[]};
    this.fullRefresh=false;
    await this.warmup();
    return {snapshot:this.current,full:true,changed:[]};
  }

  async verifyJournals() {
    for(const name of ['Documents.wal','Editor.wal']){
      const file=await this.resolve('Assets/'+name,true);
      const content=await fs.readFile(file,'utf8').catch(e=>{if(e.code!=='ENOENT')throw e;return '';});
      if(content.trim().split(/\r?\n/).length>1)throw Error('输入数据库有未结算的日志，请先在游戏中导入并完成检查点，再保存源资产。');
    }
  }

  async commit(inv,changes,label,sources={}) {
    const check=await this.evaluate(inv,{...sources,...changes});
    if(check.issues.length)throw Error(check.issues[0].message);
    if((await this.inventory()).revision!==inv.revision)throw Error('校验期间输入资产发生变化，请刷新后重试');
    await this.verifyJournals();
    for(const [file,text] of Object.entries(sources)){
      if((await this.read(file)).text!==text)throw Error('输入资产已被外部修改：'+file);
    }
    const before=[];
    for(const file of Object.keys(changes)){
      const prior=file===indexFile?inv.index.text:inv.texts[file.slice(7)]??null;
      const actual=await this.read(file).then(d=>d.text).catch(e=>{if(e.code!=='ENOENT')throw e;return null;});
      if(actual!==prior)throw Error('输入资产已被外部修改：'+file);
      before.push([file,prior]);
    }
    await this.backup(before,label);
    const applied=[];
    try{
      for(const [file,prior] of before){
        if(changes[file]===null)await fs.unlink(await this.resolve(file));
        else await this.atomic(file,changes[file]);
        applied.push([file,prior]);
      }
    } catch(error){
      for(const [file,prior] of applied.reverse()){
        if(prior===null)await fs.unlink(await this.resolve(file));else await this.atomic(file,prior);
      }
      throw error;
    }
    await this.snapshot();
  }

  async queueMappings(writes) {
    const inv = this.inventoryState;
    const edits = writes.map(doc=>{
      const asset = inv.byPath.get(doc.path);
      if (asset?.type !== 'Mapping') throw Error('游戏会话仅接收 Mapping 参数修改。请离线调整挂载或 IMC 配置。');
      const before = doc.saved ?? inv.texts[doc.path.slice(7)];
      if (hash(before) !== doc.revision) throw Error('输入资产基线已变化，请刷新后重试。');
      return {DocumentId:asset.documentId,RequestId:randomUUID(),Before:json(before),After:json(doc.text)};
    });
    const result = await this.editQueue('queue-batch',{SessionId:this.liveSession,IndexText:inv.index.text,Edits:edits});
    const texts = {...inv.texts};
    for (const doc of writes) texts[doc.path.slice(7)] = encode(result.Documents[inv.byPath.get(doc.path).documentId]);
    this.installInventory(this.describeInventory(inv.index,inv.directories,texts));
    this.fullRefresh = true;
    return Promise.all(writes.map(doc=>this.read(doc.path)));
  }

  saveMany(writes){return this.serial(async()=>{
    if(this.liveSession)return this.queueMappings(writes);
    const inv=await this.inventory(), changes={};
    for(const doc of writes){
      const asset=inv.assets.find(a=>a.path===doc.path);
      if(!asset||asset.revision!==doc.revision)throw Error('输入资产已被外部修改，请刷新后重试');
      changes[doc.path]=doc.text;
    }
    await this.commit(inv,changes,'input-save');
    return Promise.all(writes.map(doc=>this.read(doc.path)));
  });}

  duplicateMapping({owner,name,sourcePath,source}){return this.serial(async()=>{
    if(this.liveSession)throw Error('请切换到离线保存后再调整输入资产结构。');
    const inv=await this.inventory();
    const imc=inv.byPath.get(owner.path), mapping=inv.byPath.get(sourcePath);
    if(imc?.type!=='IMC'||mapping?.type!=='Mapping')throw Error('请选择 IMC 中已挂载的映射。');
    if(imc.revision!==owner.revision||source&&mapping.revision!==source.revision)throw Error('输入资产已被外部修改，请刷新后重试');
    const draft=json(owner.text), mounts=Object.entries(draft.Mappings);
    const selected=mounts.findIndex(([alias])=>alias===name);
    if(selected<0||mounts[selected][1]?.$ref?.DocumentId!==mapping.documentId)throw Error('映射挂载已变化，请重试。');

    const index=json(inv.index.text);
    const usedIds=new Set(index.Documents.flatMap(doc=>[doc.DocumentId.toLowerCase(),doc.Path.toLowerCase()]));
    const usedNames=new Set([...Object.keys(imc.data.Mappings),...Object.keys(draft.Mappings)].map(alias=>alias.toLowerCase()));
    const directory=path.posix.dirname(sourcePath);
    const files=new Set((await fs.readdir(await this.resolve(directory))).map(file=>file.toLowerCase()));
    const basename=path.posix.basename(sourcePath,'.mapping');
    let alias,id,dest;
    for(let count=1;;count++){
      const suffix=count===1?'_Copy':'_Copy_'+count;
      alias=name+suffix;
      const filename=basename+suffix+'.mapping';
      dest=directory+'/'+filename;
      id=dest.slice(7);
      if(!usedNames.has(alias.toLowerCase())&&!usedIds.has(id.toLowerCase())&&!files.has(filename.toLowerCase()))break;
    }

    index.Documents.push({DocumentId:id,Path:id,SchemaVersion:1});
    mounts.splice(selected+1,0,[alias,reference(id)]);
    const text=encode({...draft,Mappings:Object.fromEntries(mounts)});
    await this.commit(inv,{[dest]:source?.text??inv.texts[sourcePath.slice(7)],[indexFile]:encode(index)},'input-duplicate-mapping');
    return {path:dest,name:alias,text};
  });}

  mutate(request,ownerDraft){return this.serial(async()=>{
    if(this.liveSession)throw Error('请切换到离线保存后再调整输入资产结构。');
    const inv=await this.inventory();
    if(inv.revision!==request.snapshotRevision)throw Error('输入资产已变化，请刷新后重试');
    const {kind}=request;
    const source=kind==='create-asset'?undefined:inv.assets.find(a=>a.path===request.sourcePath);
    const mount=request.mappingMount;
    const owner=mount&&inv.byPath.get(mount.ownerPath);
    if(mount&&(!['create-asset','import-mapping'].includes(kind)||request.type!=='Mapping'||owner?.type!=='IMC'))throw Error('请选择输入上下文。');
    if(ownerDraft&&owner?.revision!==ownerDraft.revision)throw Error('输入上下文已被外部修改，请刷新后重试。');
    if(kind==='create-asset' && request.directory!==undefined)request={...request,path:await require('./create-asset.cjs').creationPath(this,request.directory,request.type,request.name,owner&&imcMappingDirectory(owner.path))};
    const dest=kind==='delete'?undefined:cleanRelative(request.path);
    if(dest && !dest.startsWith('Assets/'))throw Error('目标必须位于 Assets 内');
    if(kind==='import-mapping'){
      if(!owner)throw Error('请选择输入上下文。');
      const id=dest.slice(7);
      const edit=mappingRegistration(owner,ownerDraft,mount,dest,id);
      const index=json(inv.index.text);
      if(index.Documents.some(d=>d.Path.toLowerCase()===id.toLowerCase()))throw Error('此文件已登记，请从资产列表选择。');
      if(index.Documents.some(d=>d.DocumentId.toLowerCase()===id.toLowerCase()))throw Error('文档身份已存在：'+id);
      const file=await this.read(dest);
      index.Documents.push({DocumentId:id,Path:id,SchemaVersion:1});
      await this.commit(inv,{[indexFile]:encode(index),[owner.path]:edit.saved},'input-import-mapping',{[dest]:file.text});
      return {path:dest,mountEdit:edit};
    }
    if(kind==='create-directory'){await fs.mkdir(await this.resolve(dest,true));await this.snapshot();return {directory:dest};}
    if(!['copy','move','delete','create-asset'].includes(kind))throw Error('未知输入资产操作');
    if(['copy','move','delete'].includes(kind)&&(!source||protectedTypes.has(source.type)))throw Error('请选择一个 IMC 或映射资产');
    if(['move','delete'].includes(kind)&&source.revision!==request.sourceRevision)throw Error('源资产已变化');
    const index=json(inv.index.text), changes={};
    let mountEdit;
    const descriptor=source&&index.Documents.find(d=>d.DocumentId===source.documentId);
    const type=kind==='create-asset'?request.type:source.type;
    if(!['IMC','Mapping'].includes(type))throw Error('不支持该输入资产类型');
    if(kind==='create-asset' && !dest.startsWith('Assets/'+type+'/'))throw Error('请选择 InputSystem/Assets/'+type+' 下的目录。');
    if(dest && (types[path.extname(dest)]!==type || await fs.stat(await this.resolve(dest,true)).catch(e=>{if(e.code!=='ENOENT')throw e;})))throw Error('目标文件已存在或后缀错误');
    if(kind==='move'){descriptor.Path=dest.slice(7);changes[dest]=inv.texts[source.path.slice(7)];changes[source.path]=null;}
    else {
      const root=inv.assets.find(a=>a.documentId==='System.Input');
      if(kind==='delete'){
        const users=inv.assets.filter(a=>a!==root&&a.refs.some(r=>r.documentId===source.documentId));
        if(users.length)throw Error('仍被引用：'+users.map(a=>a.path).join('、'));
        if(type==='IMC')for(const [key,r] of Object.entries(root.data.IMCs)){if(r.$ref.DocumentId===source.documentId)delete root.data.IMCs[key];}
        index.Documents=index.Documents.filter(d=>d!==descriptor);changes[source.path]=null;
      }else{
        const id=dest.slice(7),name=path.basename(dest,path.extname(dest));
        if(index.Documents.some(d=>d.DocumentId===id))throw Error('文档身份已存在');
        let value;
        if(type==='IMC'){
          if(Object.hasOwn(root.data.IMCs,name))throw Error('上下文名称已存在');
          root.data.IMCs={...root.data.IMCs,[name]:reference(id)};
          value={...source?.data,IMCPriority:source?.data?.IMCPriority??0,bKeepActiveOnClear:source?.data?.bKeepActiveOnClear??false,Mappings:Object.create(null)};
          for(const [alias,ref] of Object.entries(source?.data.Mappings||{})){
            const mapping=inv.assets.find(a=>a.documentId===ref.$ref.DocumentId);
            if(!mapping)throw Error('找不到映射：'+alias);
            const base=path.posix.basename(mapping.path,'.mapping');
            let copyId='Mapping/'+name+'/'+base+'.mapping';
            for(let suffix=2;index.Documents.some(d=>d.DocumentId.toLowerCase()===copyId.toLowerCase()||d.Path.toLowerCase()===copyId.toLowerCase());suffix++){
              copyId='Mapping/'+name+'/'+base+'_'+suffix+'.mapping';
            }
            index.Documents.push({DocumentId:copyId,Path:copyId,SchemaVersion:1});
            changes['Assets/'+copyId]=inv.texts[mapping.path.slice(7)];
            value.Mappings[alias]=reference(copyId);
          }
        }else{
          if(kind==='copy')value=source.data;
          else {
            const signal=request.options?.signal;
            if(typeof signal!=='string'||!signal)throw Error('请选择主按键');
            value={MappingPriority:0,KeyName:'[]+['+signal+']',ActiveKeyPolicy:'RequireNewLifecycle',Description:name,
              GestureMeta:{Tap:{bEnabled:false,MaxPressDuration:0.25,MaxInterval:0.3},Hold:{bEnabled:false}}};
          }
        }
        if(owner){
          mountEdit=mappingRegistration(owner,ownerDraft,mount,dest,id);
          changes[owner.path]=mountEdit.saved;
        }
        index.Documents.push({DocumentId:id,Path:id,SchemaVersion:1});changes[dest]=encode(value);
      }
      if(type==='IMC')changes[root.path]=encode(root.data);
    }
    changes[indexFile]=encode(index);
    await this.commit(inv,changes,'input-'+kind);
    return {path:dest||null,mountEdit};
  });}
}
module.exports={InputProject};

