const roots=new Set(['Camera','Share','PostProcessing','InputSystem']);
export const identity=asset=>asset.documentId||asset.path;

// Keep the registry edges available for inspection, but prefer the actual mounting route.
export function assetHierarchy(assets){
 const byId=new Map(assets.map(a=>[identity(a),a])),byPath=new Map(assets.map(a=>[a.path,a]));
 const children=new Map(),owners=new Map(),mounts=new Map();
 for(const source of assets){
  const id=identity(source),all=new Set(),mounted=new Set();
  for(const ref of source.refs||[]){
   const target=byId.get(ref.documentId)||byPath.get(ref.path);
   if(!target||target===source)continue;
   const child=identity(target);
   all.add(child);
   if(source.type!=='Camera'||!ref.field?.startsWith('Assets.'))mounted.add(child);
  }
  children.set(id,[...all]);mounts.set(id,[...mounted]);
  for(const child of all){
   if(!owners.has(child))owners.set(child,[]);
   owners.get(child).push(id);
  }
 }
 return {byId,byPath,children,owners,mounts,roots:assets.filter(a=>roots.has(a.type)).map(identity)};
}

function route(edges,starts,target){
 const previous=new Map(starts.map(id=>[id,null])),queue=[...starts];
 for(let i=0;i<queue.length;i++){
  const id=queue[i];
  if(id===target){
   const result=[];
   for(let node=id;node!=null;node=previous.get(node))result.unshift(node);
   return result;
  }
  for(const child of edges.get(id)||[]){
   if(previous.has(child))continue;
   previous.set(child,id);queue.push(child);
  }
 }
 return [];
}

export function hierarchyTrail(index,target,hint=[],rigPath=''){
 if(!index.byId.has(target))return [];
 const valid=hint.length&&new Set(hint).size===hint.length&&hint.every((id,i)=>index.byId.has(id)&&(!i||index.children.get(hint[i-1]).includes(id)));
 if(valid){
  // A previously standalone tab may have gained a parent since it was opened.
  const prefix=index.roots.includes(hint[0])?[]:route(index.mounts,index.roots,hint[0]).slice(0,-1);
  const context=prefix.some(id=>hint.includes(id))?hint:[...prefix,...hint];
  if(context.includes(target))return context.slice(0,context.indexOf(target)+1);
  const tail=route(index.mounts,[context.at(-1)],target);
  if(tail.length&&!tail.slice(1).some(id=>context.includes(id)))return [...context,...tail.slice(1)];
 }
 const rig=index.byPath.get(rigPath);
 if(rig){
  const id=identity(rig),tail=route(index.mounts,[id],target);
  if(tail.length)return [...route(index.mounts,index.roots,id).slice(0,-1),...tail];
 }
 const mounted=route(index.mounts,index.roots,target);
 if(mounted.length)return mounted;
 const registered=route(index.children,index.roots,target);
 if(registered.length)return registered;
 // An unregistered branch can still have a real local owner.
 const orphanRoots=[...index.byId.keys()].filter(id=>!index.owners.has(id));
 const orphan=route(index.mounts,orphanRoots,target);
 return orphan.length?orphan:[target];
}
