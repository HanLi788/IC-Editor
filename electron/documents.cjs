const {CameraPreview}=require('./camera-preview.cjs');
const {writable}=require('./postprocessing.cjs');
const {json,encode}=require('./project.cjs');
function nodeAt(root,parts){let node=root;for(const part of parts){if(!node||!Object.hasOwn(node,part))throw Error('字段路径已变化，请刷新后重试');node=node[part];}return node;}
function setAt(root,parts,value){if(!Array.isArray(parts)||!parts.length||parts.some(p=>['__proto__','constructor','prototype'].includes(String(p))))throw Error('字段路径无效');const parent=nodeAt(root,parts.slice(0,-1));if(!Object.hasOwn(parent,parts.at(-1)))throw Error('字段不存在');parent[parts.at(-1)]=value;}
class Documents {
  constructor(project,notify=()=>{}){this.project=project;this.notify=notify;this.docs=new Map();this.pending=new Map();this.busy=false;this.ticket=0;this.historySequence=0;if(project.module!=='input'&&project.resolve)this.preview=new CameraPreview(project,this.docs);}
  scheduleValidation(){
    this.preview?.schedule();
    clearTimeout(this.validationTimer);const ticket=++this.ticket;
    for(const d of this.docs.values())if(this.isDirty(d))d.validation={status:'pending',version:d.version};
    this.validationTimer=setTimeout(()=>this.validateDrafts(ticket).catch(()=>{}),180);this.validationTimer.unref?.();
  }
  async validateDrafts(ticket=this.ticket){
    if(this.closed||this.busy||ticket!==this.ticket)return;
    const chosen=[...this.docs.values()].filter(d=>this.isDirty(d)),versions=new Map(chosen.map(d=>[d.path,d.version]));
    if(!chosen.length)return;
    try{
      const result=await this.project.checkCandidate(Object.fromEntries(chosen.map(d=>[d.path,d.text])));
      if(this.closed||ticket!==this.ticket||this.busy||result.epoch!==this.project.epoch)return;
      for(const d of chosen)if(d.version===versions.get(d.path))d.validation={status:result.issues.some(i=>i.severity==='error')?'invalid':'valid',version:d.version,issues:result.issues};
    }catch(error){
      if(this.closed||ticket!==this.ticket||this.busy)return;
      for(const d of chosen)if(d.version===versions.get(d.path))d.validation={status:'invalid',version:d.version,issues:[{severity:'error',message:error.message}]};
    }
    this.emit();
  }
  close(){this.preview?.pause();this.closed=true;this.ticket++;clearTimeout(this.validationTimer);}
  state(){
    const undoOrigins=new Set(),redoOrigins=new Set();
    for(const d of this.docs.values()){
      if(d.past.length)undoOrigins.add(d.past.at(-1).origin);
      if(d.future.length)redoOrigins.add(d.future.at(-1).origin);
    }
    return {busy:this.busy,docs:[...this.docs.values()].map(({past,future,...d})=>({...d,dirty:this.isDirty(d),canUndo:!!past.length||undoOrigins.has(d.path),canRedo:!!future.length||redoOrigins.has(d.path)}))};
  }
  emit(){this.notify(this.state());}
  isDirty(d){return d.text!==d.saved;}
  guard(){if(this.busy)throw Error('正在保存，请稍后再修改');}
  async ensure(relative){if(this.docs.has(relative))return this.docs.get(relative);if(this.pending.has(relative))return this.pending.get(relative);const p=this.project.read(relative).then(file=>{const d={...file,saved:file.text,past:[],future:[],version:0,conflict:false};this.docs.set(relative,d);this.emit();return d;}).finally(()=>this.pending.delete(relative));this.pending.set(relative,p);return p;}
  change(d,fn,origin=d.path){this.guard();writable(d.path);const before=d.text;fn();if(d.text===before)return;d.past.push({text:before,origin,sequence:++this.historySequence});if(d.past.length>100)d.past.shift();d.future=[];d.version++;this.scheduleValidation();this.emit();}
  editText({path,text,baseText}){const d=this.docs.get(path);if(!d)throw Error('文档未打开');if(d.text!==baseText)throw Error('其他窗口已修改该文档，已同步最新内容，请重试');this.change(d,()=>{d.text=text;});return this.state();}
  editField({path,parts,value,baseValue,origin}){const d=this.docs.get(path);if(!d)throw Error('文档未打开');const data=json(d.text);const current=JSON.stringify(nodeAt(data,parts));if(current===JSON.stringify(value))return this.state();if(current!==JSON.stringify(baseValue))throw Error('该字段已被其他窗口修改，请重试');this.change(d,()=>{setAt(data,parts,value);if(!this.isDirty(d))d.editOrigins=[];if(origin&&origin!==path&&!d.editOrigins?.includes(origin))d.editOrigins=[...(d.editOrigins||[]),origin];d.text=encode(data);},origin);return this.state();}
  history(path,redo=false){
    this.guard();
    const stack=redo?'future':'past',opposite=redo?'past':'future';
    let target,entry;
    for(const d of this.docs.values()){
      const head=d[stack].at(-1);
      if(head&&(d.path===path||head.origin===path)&&(!entry||head.sequence>entry.sequence)){target=d;entry=head;}
    }
    if(!target)return;
    target[stack].pop();
    target[opposite].push({text:target.text,origin:entry.origin,sequence:++this.historySequence});
    if(!this.isDirty(target))target.editOrigins=[];
    if(entry.origin!==target.path&&!target.editOrigins?.includes(entry.origin))target.editOrigins=[...(target.editOrigins||[]),entry.origin];
    target.text=entry.text;target.version++;this.scheduleValidation();this.emit();return this.state();
  }
  async reload(path){this.guard();const d=await this.ensure(path);const disk=await this.project.read(path);if(d.readOnly){Object.assign(d,disk,{past:[],future:[]});d.version++;}else this.change(d,()=>{d.text=disk.text;});d.saved=disk.text;d.revision=disk.revision;d.conflict=false;d.sync=undefined;this.preview?.schedule();this.emit();return this.state();}
  async refresh(paths){if(this.busy)return;const selected=paths&&new Set(paths);for(const d of this.docs.values()){if(selected&&!selected.has(d.path))continue;const version=d.version;try{const disk=await this.project.read(d.path);if(d.version!==version)continue;if(disk.revision===d.revision&&disk.readOnly===d.readOnly)continue;if(this.isDirty(d))d.conflict=true;else{Object.assign(d,disk,{saved:disk.text,past:[],future:[],conflict:false,sync:undefined});d.version++;}}catch{d.conflict=true;}}this.scheduleValidation();this.emit();}
  discard(path){this.guard();const d=this.docs.get(path);if(d)this.change(d,()=>{d.text=d.saved;});return this.state();}
  async save({paths,versions}){
    this.guard();const selected=paths.map(p=>this.docs.get(p)).filter(d=>d&&(this.isDirty(d)||d.sync?.canRetry)),chosen=selected.filter(d=>this.isDirty(d)),retry=selected.filter(d=>!this.isDirty(d));
    for(const d of selected)if(d.version!==versions[d.path])throw Error('保存期间文档已修改，请重试');
    if(!selected.length)return {saved:0,state:this.state()};
    const writes=chosen.map(d=>({path:d.path,text:d.text,revision:d.revision,saved:d.saved}));
    this.preview?.refresh();
    const previewBatch=chosen.some(d=>this.preview?.participants.has(d.path));
    clearTimeout(this.validationTimer);this.ticket++;this.busy=true;this.emit();
    try{
      const files=await this.project.saveMany(writes,retry);
      for(const file of files){
        const d=this.docs.get(file.path);
        if(!file.viewOnly){
          Object.assign(d,file,{saved:file.text,conflict:false});
          d.version++;d.validation={status:'valid',version:d.version,issues:[]};
        }
        d.sync=file.viewStatus?{status:file.viewStatus,canRetry:file.viewStatus!=='published',error:file.viewError}:undefined;
        if(!d.sync?.canRetry)d.editOrigins=[];
      }
      const receipt=files.find(file=>file.viewStatus);
      return {saved:writes.length,viewStatus:receipt?.viewStatus,viewError:receipt?.viewError,state:this.state()};
    }
    catch(error){
      if(error.code==='CAMERA_VALIDATION'&&previewBatch){
        for(const d of chosen){
          Object.assign(d,{text:d.saved,past:[],future:[],editOrigins:[],validation:undefined});
          d.version++;
          this.preview.participants.delete(d.path);
        }
        this.preview.refresh();
        throw Error(error.message+'\n本次保存的草稿已撤销，相机预览已结束。');
      }
      throw error;
    }
    finally{this.busy=false;this.scheduleValidation();this.emit();}
  }
}
module.exports={Documents,nodeAt,setAt};
