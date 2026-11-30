import {assetFile,collectAssetReferences,documentId} from './assetPaths.mjs';
import {rigSpace,rigTransitionRoles} from './pipelineViewModel.mjs';
import {stageLabels} from './pipelineModel.mjs';

export const sectionNames={Ranges:'范围',Pipelines:'管线',...stageLabels};
export const roleNames={Assets:'用户输入',Enter:'进入',Change:'变化',Exit:'退出',Blend:'混合'};
export const readAt=(value,parts)=>parts.reduce((item,key)=>item?.[key],value);
// Collapsing a branch hides wires, but must not change which mount a shortcut edits.
export function graphAssetBindings(rig,assets,node){
 const byPath=new Map(assets.map(asset=>[asset.path,asset]));
 const pending=[rig],seen=new Set();
 const bindings=new Map(node.incoming.map(binding=>[binding.id,binding]));
 while(pending.length){
  const owner=pending.pop();
  if(seen.has(owner.path))continue;
  seen.add(owner.path);
  for(const ref of owner.refs||[]){
   if(ref.path===node.asset.path){
    const id=JSON.stringify([owner.documentId||owner.path,ref.parts]);
    bindings.set(id,{...ref,id,owner:owner.path});
   }
   const child=byPath.get(ref.path);
   if(child&&!seen.has(child.path))pending.push(child);
  }
 }
 return [...bindings.values()];
}
export function withoutReferences(value){
 if(documentId(value))return undefined;
 if(Array.isArray(value))return value.some(documentId)?undefined:value;
 if(!value||typeof value!=='object')return value;
 return Object.fromEntries(Object.entries(value).filter(([key])=>!['Name','Description','SchemaVersion'].includes(key)).map(([key,item])=>[key,withoutReferences(item)]).filter(([,item])=>item!==undefined));
}
export function buildRigGraph(rig,assets,expanded={},placed=[],showPipelineAssets=false){
 const data=rig.data||{},pipeline=assets.find(a=>a.path===assetFile(data.Pipelines?.[0],assets));
 const flow=Array.isArray(pipeline?.data?.Flow)?pipeline.data.Flow:[];
 const disabled=new Set(Array.isArray(pipeline?.data?.Disabled)?pipeline.data.Disabled:[]);
 const stages=[...new Set([...flow,...disabled,...Object.keys(data.Processors||{})])].filter(name=>typeof name==='string');
 const sections=['Ranges',...(showPipelineAssets?['Pipelines']:[]),...stages],nodes=new Map(),edges=[],walked=new Set();
 const ports=sections.flatMap(key=>{
  const count=key==='Pipelines'?Math.max(1,data[key]?.length||0):1;
  return Array.from({length:count},(_,index)=>({key,label:sectionNames[key]||key,index,count}));
 });
 const root={id:'rig',kind:'rig',asset:rig,level:0,width:220,height:40+ports.length*28,ports};
 nodes.set(root.id,root);
 const refs=(owner,value,parts,section,role)=>collectAssetReferences(value,parts,[],assets).map(ref=>({...ref,owner:owner.path,ownerId:owner.documentId||owner.path,section,role,id:JSON.stringify([owner.documentId||owner.path,ref.parts])}));
 function assetNode(binding,ownerNode,level,port){
  const asset=assets.find(a=>a.path===binding.path),id=binding.path?'asset:'+(asset?.documentId||binding.documentId||binding.path):'empty:'+binding.id;
  if(id==='asset:'+(rig.documentId||rig.path))return;
  let node=nodes.get(id);
  if(!node){node={id,kind:'asset',asset,reference:readAt(assets.find(a=>a.path===binding.owner)?.data,binding.parts),path:binding.path,type:asset?.type||binding.type,level,width:320,height:36,incoming:[],roles:[],references:asset?refs(asset,asset.data,[],binding.section,binding.role):[]};nodes.set(id,node);}
  node.level=Math.min(node.level,level);if(ownerNode)node.incoming.push(binding);
  if(binding.role&&!node.roles.includes(binding.role))node.roles.push(binding.role);
  if(ownerNode)edges.push({id:binding.id,source:ownerNode,target:id,port,binding});
  const open=expanded[id]??false;node.expanded=open;
  if(!open||walked.has(id))return;walked.add(id);
  node.references.forEach((ref,index)=>assetNode(ref,id,level+1,index));
 }
 for(const section of sections){

  const common=section==='Ranges'||section==='Pipelines',parts=common?[section]:['Processors',section],config=readAt(data,parts);
  const bindings=refs(rig,config,parts,section).map(binding=>({...binding,role:section==='Input'?binding.parts[2]:undefined}));
  if(section==='Input'&&config)for(const role of [...rigTransitionRoles(rigSpace(rig,pipeline)),'Blend'])if(!bindings.some(binding=>binding.role===role)){const target=[...parts,role];bindings.push({parts:target,field:target.join('.'),path:'',type:role==='Blend'?'InputBlend':'TransitionInput',owner:rig.path,ownerId:rig.documentId||rig.path,section,role,id:JSON.stringify([rig.documentId||rig.path,target])});}
  if(section==='Input'){
   const roles=['Assets','Enter','Change','Exit','Blend'];
   bindings.sort((a,b)=>roles.indexOf(a.role)-roles.indexOf(b.role));
  }
  const port=ports.findIndex(item=>item.key===section);
  if(section==='Pipelines'){bindings.forEach((binding,index)=>assetNode(binding,'rig',1,port+index));continue;}
  const id='section:'+section,open=expanded[id]??!disabled.has(section);
  const node={id,kind:'section',section,disabled:disabled.has(section),configured:config!==undefined,level:1,width:220,height:0,bindings,expanded:open,parameters:withoutReferences(config),ports:bindings.map(binding=>({key:binding.field,label:roleNames[binding.role]||String(binding.parts.at(-1))}))};
  node.height=40+(open?bindings.length*28:0)+26;nodes.set(id,node);
  edges.push({id,source:'rig',target:id,port});
  if(!bindings.length)node.height=40;
  if(open)bindings.forEach((binding,index)=>assetNode(binding,id,2,index));
 }
 for(const identity of placed){
  const asset=assets.find(item=>item.documentId===identity);
  if(!asset||(!showPipelineAssets&&asset.type==='Pipeline')||asset.path===rig.path||nodes.has('asset:'+identity))continue;
  assetNode({path:asset.path,documentId:identity,type:asset.type,parts:[]},null,0,0);
 }
 // An expanded asset has one input row for every reference it consumes.
 for(const node of nodes.values()){
  if(node.kind!=='asset')continue;
  node.fieldTop=35;
  node.height=36+(node.expanded?node.references.length*28:0)+(node.asset?.type==='Pipeline'?28:0)+(node.roles.some(role=>['Enter','Change','Exit'].includes(role))&&node.asset?.type==='Value'?24:0)+(node.references.length?26:0);
 }
 // Put shared assets to the right of the deepest field that references them.
 const incoming=new Map(),outgoing=new Map();
 for(const edge of edges){
  if(!incoming.has(edge.target))incoming.set(edge.target,[]);
  if(!outgoing.has(edge.source))outgoing.set(edge.source,[]);
  incoming.get(edge.target).push(edge);outgoing.get(edge.source).push(edge);
 }
 const visiting=new Set();
 function assignLevel(id,level){
  const node=nodes.get(id);
  if(visiting.has(id)||node.layoutLevel>=level)return;
  node.layoutLevel=level;
  visiting.add(id);
  for(const edge of outgoing.get(id)||[])assignLevel(edge.target,level+1);
  visiting.delete(id);
 }
 assignLevel('rig',0);
 for(const node of nodes.values())if(node.layoutLevel===undefined)assignLevel(node.id,0);
 const columns=[];
 for(const node of nodes.values())(columns[node.layoutLevel??node.level]??=[]).push(node);
 // Keep the Rig and its two nearest columns anchored when deeper references open.
 let columnX=0;
 function align(column,fromChildren){
  const rows=column.map(node=>{
   const connections=(fromChildren?outgoing:incoming).get(node.id)||[];
   const aims=connections.map(edge=>{
    const other=nodes.get(fromChildren?edge.target:edge.source);
    if(!Number.isFinite(other.y))return null;
    return fromChildren?other.y+18-fieldY(node,edge.port):other.y+fieldY(other,edge.port)-18;
   }).filter(y=>y!==null);
   return {node,aim:aims.length?aims.reduce((total,y)=>total+y,0)/aims.length:node.y??0};
  });
  // Preserve consumer pin order. Merge overlapping rows into a centered stack.
  if(!fromChildren)rows.sort((a,b)=>a.aim-b.aim);
  else rows.sort((a,b)=>a.node.y-b.node.y);
  const blocks=[];
  let offset=0;
  for(const row of rows){
   const block={rows:[{node:row.node,offset}],base:row.aim-offset};
   offset+=row.node.height+24;
   while(blocks.length&&blocks.at(-1).base>block.base){
    const prev=blocks.pop(),count=prev.rows.length+block.rows.length;
    block.base=(prev.base*prev.rows.length+block.base*block.rows.length)/count;
    block.rows.unshift(...prev.rows);
   }
   blocks.push(block);
  }
  for(const block of blocks)for(const row of block.rows)row.node.y=Math.round(block.base+row.offset);
 }
 for(const column of columns){
  for(const node of column)node.x=columnX;
  columnX+=Math.max(...column.map(node=>node.width))+120;
  align(column,false);
 }
 // Bring each processor closer to the center of its expanded asset stack.
 for(let i=columns.length-2;i>=0;i--)align(columns[i],true);
 for(let i=1;i<columns.length;i++)align(columns[i],false);
 const result=[...nodes.values()],bounds=graphBounds(result);
 return {nodes:result,edges,sections,width:bounds.width,height:bounds.height,pipeline};
}
// Keep manual placements. On a visibility change, only reflow cards that were
// still at their automatic positions, making space for the pipeline card.
export function reconcilePositions(model,positions,previousModel){
 const result={...positions},pending=new Map(),fixed=[];
 const previous=new Map(previousModel?.nodes.map(n=>[n.id,n]));
 const group=model.nodes.find(n=>n.id==='section:Ranges');
 const upgrading=group&&!positions[group.id]&&positions.rig;
 const rangeIds=upgrading?new Set(model.edges.filter(e=>e.source===group.id).map(e=>e.target)):null;
 const rootOffset=upgrading?positions.rig.x-model.nodes.find(n=>n.id==='rig').x:0;
 for(const n of model.nodes){
  const p=positions[n.id],old=previous.get(n.id);
  if(!p||(old&&old.x===p.x&&old.y===p.y)){
   pending.set(n.id,{x:n.x+(upgrading?rootOffset:0),y:n.y});continue;
  }
  if(rangeIds?.has(n.id)&&p.x<rootOffset+group.x+group.width){
   pending.set(n.id,{x:rootOffset+n.x,y:p.y});continue;
  }
  if(previousModel&&!old){pending.set(n.id,p);continue;}
  fixed.push({...n,...p});
 }
 if(!pending.size)return positions;
 for(const n of model.nodes){
  const desired=pending.get(n.id);if(!desired)continue;
  // Choose the nearest free vertical slot in this column.
  const column=fixed.filter(box=>desired.x<box.x+box.width+12&&desired.x+n.width+12>box.x);
  const slots=[desired.y,...column.flatMap(box=>[box.y-n.height-12,box.y+box.height+12])];
  const y=slots.sort((a,b)=>Math.abs(a-desired.y)-Math.abs(b-desired.y))
   .find(y=>column.every(box=>y+n.height+12<=box.y||y>=box.y+box.height+12));
  result[n.id]={x:desired.x,y};fixed.push({...n,...result[n.id]});
 }
 return result;
}
export function graphBounds(nodes,positions={},points=[]){
 const boxes=[...nodes.map(node=>({...node,...positions[node.id]})),...points.map(p=>({...p,width:0,height:0}))];
 const left=Math.min(0,...boxes.map(n=>n.x))-24,top=Math.min(0,...boxes.map(n=>n.y))-24;
 return {x:left,y:top,width:Math.max(...boxes.map(n=>n.x+n.width))+24-left,height:Math.max(...boxes.map(n=>n.y+n.height))+24-top};
}
function fieldY(node,port){return (node.fieldTop??40)+port*28+14;}
export function wireEnds(edge,nodes){
 const owner=nodes.get(edge.source),asset=nodes.get(edge.target);
 return [{x:owner.x+owner.width,y:owner.y+fieldY(owner,edge.port)},{x:asset.x,y:asset.y+18}];
}
export function graphWire(edge,nodeMap){
 const [{x,y},{x:endX,y:endY}]=wireEnds(edge,nodeMap);
 const bend=Math.max(32,Math.abs(endX-x)*.48);
 // Route non-adjacent columns through the gap above intervening cards.
 const between=[...nodeMap.values()].filter(node=>node.x>x+8&&node.x+node.width<endX-8);
 const blockers=between.filter(node=>node.y<Math.max(y,endY)+8&&node.y+node.height>Math.min(y,endY)-8);
 if(blockers.length){
  const lane=Math.min(...between.map(node=>node.y))-12;
  const left=x+24,right=endX-24;
  return `M ${x} ${y} C ${left} ${y},${left} ${lane},${left+12} ${lane} H ${right-12} C ${right} ${lane},${right} ${endY},${endX} ${endY}`;
 }
 return `M ${x} ${y} C ${x+bend} ${y},${endX-bend} ${endY},${endX} ${endY}`;
}

// Reflect the previous right-rooted board about its default root's right edge.
// Reroutes used to be stored in asset-to-field order under the same binding/asset key.
export function leftToRightView(saved,canvasWidth){
 if(saved.direction==='ltr')return saved;
 const mirror=1132;
 const positions=Object.fromEntries(Object.entries(saved.positions||{}).map(([id,p])=>{
  const width=id==='rig'||id.startsWith('section:')?220:320;
  return [id,{x:mirror-p.x-width,y:p.y}];
 }));
 const routes=Object.fromEntries(Object.entries(saved.routes||{}).map(([key,points])=>
  [key,points.map(p=>({x:mirror-p.x,y:p.y})).reverse()]));
 const viewport=saved.viewport&&{...saved.viewport,x:canvasWidth-saved.viewport.x-mirror*saved.viewport.zoom};
 return {...saved,direction:'ltr',positions,routes,viewport};
}
