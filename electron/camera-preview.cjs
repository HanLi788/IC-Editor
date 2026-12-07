const net = require('node:net');
const {isDeepStrictEqual} = require('node:util');
const {readSession,sessionPort,sourceStamp} = require('./camera-view.cjs');

const parse = text=>JSON.parse(text.replace(/^\uFEFF/,''));

// Use scalar updates only if they account for the entire difference from the saved source.
function projectDraft(asset,doc,input) {
  let saved, draft;
  try { saved=parse(doc.saved); draft=parse(doc.text); } catch { return null; }
  if(!saved || !draft || typeof draft!=='object')return null;
  if(input?.parts){
    if(!input.parts.length)draft=input.value;
    else{
      let parent=draft;
      for(const key of input.parts.slice(0,-1)){
        if(!parent||!Object.hasOwn(parent,key))return null;
        parent=parent[key];
      }
      const key=input.parts.at(-1);
      if(!parent||!Object.hasOwn(parent,key))return null;
      parent[key]=input.value;
    }
  }
  const fields=[];
  function field(name,previous,next,key,descriptor,valid=Number.isFinite) {
    if(!previous||!next||typeof previous[key]!=='number')return;
    if(input?.name===name)next[key]=input.value;
    const value=next[key];
    if(value===previous[key]||!Number.isFinite(value)||!valid(value))return;
    previous[key]=value;
    fields.push({...descriptor,Key:key,Value:value});
  }
  if(asset.type==='Rig'){
    for(const key of ['FOV','Distance']){
      field('Defaults.'+key,saved.Defaults,draft.Defaults,key,{},n=>key==='FOV'?n>0&&n<180:n>=0);
    }
  }else if(asset.type==='InputBlend' && Array.isArray(draft.Rows)){
    for(const [i,row] of draft.Rows.entries()){
      const old=saved.Rows?.[i],id=old?.InputAsset?.$ref?.DocumentId;
      if(!id || row?.InputAsset?.$ref?.DocumentId!==id)continue;
      for(const key of Object.keys(old.Weights||{}))
        field('Rows.'+i+'.Weights.'+key,old.Weights,row.Weights,key,{Row:i+1,Input:id});
    }
  }
  const scalar=isDeepStrictEqual(saved,draft);
  if(scalar&&!fields.length)return null;
  return {scalar,fields,doc,asset,text:input?JSON.stringify(draft):doc.text};
}

class CameraPreview {
  constructor(project,docs){
    this.project=project;this.docs=docs;this.sequence=0;
    this.inputs=new Map();this.nextInputs=new Map();this.participants=new Set();this.items=[];
  }
  validateDraft(key,overrides){
    if(this.validationKey===key)return;
    this.validationKey=key;this.approved=null;this.rejected=null;
    clearTimeout(this.validationTimer);
    this.validationTimer=setTimeout(async()=>{
      let valid=false;
      try{
        const result=await this.project.checkCandidate(overrides);
        valid=result.epoch===this.project.epoch&&!result.issues.some(i=>i.severity==='error');
      }catch{/* The editor reports validation errors. */}
      if(this.validationKey!==key)return;
      if(valid)this.approved=key;else this.rejected=key;
      this.refresh();
      // Display the verified sample before scheduling the newest pointer position.
      if(this.nextInputs.size){
        for(const [owner,input] of this.nextInputs)this.inputs.set(owner,input);
        this.nextInputs.clear();this.schedule();
      }
    },this.inputs.size?32:180);
    this.validationTimer.unref();
  }
  baseline(){
    if(this.baseEpoch!==this.project.epoch){
      const texts=this.project.base.texts, index=this.project.current.documentIndex;
      const stamps=[sourceStamp(texts.get('Assets/Documents.index.json'))];
      for(const def of index.Documents)stamps.push(sourceStamp(texts.get('Assets/'+def.Path)));
      this.base=sourceStamp(stamps.join('\n'));this.baseEpoch=this.project.epoch;
    }
    return this.base;
  }
  local(owner,{path,name,value,version,parts}){
    const old=this.inputs.get(owner),doc=this.docs.get(path);
    if(value===null){
      if(old?.path!==path || old.name!==name)return;
      this.nextInputs.delete(owner);this.inputs.delete(owner);
    }else{
      if(!doc||doc.version!==version||typeof name!=='string')return;
      if(parts===undefined && !Number.isFinite(value))return;
      if(parts!==undefined && (!Array.isArray(parts)||parts.some(k=>!['string','number'].includes(typeof k)||['__proto__','constructor','prototype'].includes(k))))return;
      const input={path,name,value,version,parts};
      if(parts && old?.path===path && old.name===name && old.version===version &&
          this.validationKey && this.approved!==this.validationKey && this.rejected!==this.validationKey){
        this.nextInputs.set(owner,input);return;
      }
      this.nextInputs.delete(owner);this.inputs.delete(owner);this.inputs.set(owner,input);
    }
    this.schedule();
  }
  release(owner){this.nextInputs.delete(owner);if(this.inputs.delete(owner))this.schedule();}
  schedule(){
    if(this.paused||this.timer)return;
    this.timer=setTimeout(()=>{this.timer=null;this.refresh();},16);
    this.timer.unref();
  }
  refresh(){
    if(this.paused)return;
    const drafts=[],dirty=new Map();
    const inputs=new Map([...this.inputs.values()].map(input=>[input.path,input]));
    let invalid=false;
    for(const doc of this.docs.values()){
      const input=inputs.get(doc.path);
      if(doc.text!==doc.saved)dirty.set(doc.path,doc.version);
      if(doc.text===doc.saved&&!input){this.participants.delete(doc.path);continue;}
      const asset=this.project.current?.assets.find(a=>a.path===doc.path);
      if(!asset?.documentId)continue;
      if(doc.conflict){invalid=true;break;}
      const draft=projectDraft(asset,doc,input?.version===doc.version?input:null);
      if(draft)drafts.push(draft);
      else if(doc.text!==doc.saved){
        try {parse(doc.text);} catch {invalid=true;}
      }
    }
    const complex=drafts.some(d=>!d.scalar);
    const mode=complex?'Documents':'Numbers';
    const key=JSON.stringify([mode,this.project.epoch,[...dirty],Array.from(inputs.values())]);
    if(complex&&!invalid){
      const overrides=Object.fromEntries([...dirty.keys()].map(path=>[path,this.docs.get(path).text]));
      for(const draft of drafts)overrides[draft.doc.path]=draft.text;
      this.validateDraft(key,overrides);
      invalid=this.approved!==key;
      // Keep the last valid view while the same open drafts are being revalidated.
      // Removing a document or rejecting the candidate withdraws its previous preview.
      if(invalid && this.rejected!==key && this.items.length &&
          this.items.every(item=>drafts.some(d=>d.asset.documentId===item.Id)))return;
      this.trusted=[...dirty.keys()].every(path=>this.project.current.assets.some(a=>a.path===path&&a.documentId));
    }else{
      clearTimeout(this.validationTimer);this.validationKey=null;this.approved=null;
    }
    if(invalid){
      this.key=null;this.sequence++;this.items=[];this.stopStream();return;
    }
    const active=drafts;
    if(key!==this.key){
      this.key=key;this.sequence++;this.mode=mode;
      this.items=active.map(({doc,asset,fields,text})=>{
        this.participants.add(doc.path);
        const item={Id:asset.documentId,Base:sourceStamp(doc.saved)};
        return mode==='Numbers'?{...item,Fields:fields}:{...item,Text:text};
      });
    }
    if(!this.items.length){this.stopStream();return;}
    this.transmit();
    if(!this.heartbeat){
      this.heartbeat=setInterval(()=>this.transmit(),700);this.heartbeat.unref();
    }
  }
  stopStream(){
    clearInterval(this.heartbeat);this.heartbeat=null;
    this.socket?.destroy();this.socket=null;this.sent=null;
  }
  async transmit(){
    if(this.sending||this.paused||!this.items.length)return;
    this.sending=true;
    let version;
    try{
      const session=await readSession(this.project);
      if(!session||this.paused||!this.items.length)return;
      if(this.socket && session!==this.session)this.socket.destroy();
      if(!this.socket||this.socket.destroyed){
        const socket=net.createConnection({host:'127.0.0.1',port:sessionPort(session)});
        this.socket=socket;this.session=session;this.sent=null;
        socket.unref();socket.setNoDelay(true);
        socket.on('error',()=>socket.destroy());
        socket.on('data',()=>{if(this.socket===socket){this.sent=null;this.transmit();}});
        socket.on('close',()=>{if(this.socket===socket){this.socket=null;this.sent=null;}});
      }
      const socket=this.socket,items=this.items;
      const write=message=>new Promise((resolve,reject)=>socket.write(JSON.stringify(message)+'\n',e=>e?reject(e):resolve()));
      version=this.sequence;
      if(version===this.sent){await write({Session:session,Ping:true});return;}
      await write({Session:session,Begin:this.mode,Count:items.length,Baseline:this.mode==='Documents'&&this.trusted?this.baseline():undefined});
      for(const item of items){
        if(socket.destroyed||this.sequence!==version)return;
        await write(item);
      }
      await write({Commit:true});
      if(socket===this.socket)this.sent=version;
    }catch{/* The next heartbeat reconnects to the current PIE session. */}
    finally{
      this.sending=false;
      if(version!==undefined && this.sequence!==version && this.items.length)this.transmit();
    }
  }
  pause(){
    this.paused=true;clearTimeout(this.validationTimer);this.validationKey=null;this.approved=null;clearTimeout(this.timer);this.timer=null;
    this.nextInputs.clear();this.inputs.clear();this.key=null;this.sequence++;this.items=[];this.stopStream();
  }
  resume(){this.paused=false;this.schedule();}
}
module.exports={CameraPreview};
