import {createPortal} from 'react-dom';
import {Fragment,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {buildRigGraph,graphAssetBindings,graphBounds,graphWire,reconcilePositions,leftToRightView,readAt,sectionNames,roleNames} from './rigGraphModel.mjs';
import {assetFile,assetReference,distinguishingDirectory} from './assetPaths.mjs';
import {filename,format} from './types';
import {t} from './i18n';
import AssetSlot from './AssetSlot';
import AssetPicker from './AssetPicker';
import Fields from './Fields';
import Icon,{assetIcons} from './Icon';
import {appendSlot,acceptsAsset,routedSegments} from './rigConnections.mjs';
import {trackDocumentEdit,queueDocumentEdit} from './documentEdits.mjs';

const api=window.cameraEditor,clamp=(value:number)=>Math.max(.2,Math.min(2,value));
export default function RigGraphView({value,path,assets,openEditor,onReferences,onField,onTransform,active,workspace,session,showPipelineAssets,toolbarHost,space}:any){
 const rig=useMemo(()=>({...assets.find((a:any)=>a.path===path),path,data:value}),[path,value,assets]);
 const legacyKey=JSON.stringify([workspace,rig.documentId||path,'']);
 const storageKey=JSON.stringify([workspace,rig.documentId||path,'','blueprint']);
 const [views,setViews]=useState<any>({}),[ready,setReady]=useState(false),[size,setSize]=useState({width:0,height:0}),[error,setError]=useState(''),[adding,setAdding]=useState<any>(null),[parameters,setParameters]=useState<any>(null),[edgeEdit,setEdgeEdit]=useState('');
 const [selected,setSelected]=useState<string[]>([]),[marquee,setMarquee]=useState<any>(null);
 const setSelection=(id:string)=>{setSelected(id?[id]:[]);setEdgeEdit('');};
 const knotId=(key:string,index:number)=>JSON.stringify([key,index]);
 const host=useRef<HTMLDivElement>(null),latest=useRef<any>({}),gesture=useRef<any>(null),saveTimer=useRef<any>(null),pendingSave=useRef<any>(null);
 const savedView=views[storageKey],legacyExpanded=views[legacyKey]?.expanded;
 const view=useMemo(()=>savedView?leftToRightView(savedView,size.width):{direction:'ltr',positions:{},expanded:legacyExpanded||{}},[savedView,legacyExpanded,size.width]);
 const model=useMemo(()=>buildRigGraph(rig,assets,view.expanded,view.placed,showPipelineAssets),[rig,assets,view.expanded,view.placed,showPipelineAssets]);
 const nodes=model.nodes.map((node:any)=>({...node,...view.positions?.[node.id]})),nodeMap=new Map(nodes.map((node:any)=>[node.id,node])),viewport=view.viewport||{x:20,y:20,zoom:1};
 const selectedEdge:any=model.edges.find((edge:any)=>edge.id===edgeEdit),selectedBinding=selectedEdge?.binding;
 latest.current={storageKey,view,viewport,model,nodes,nodeMap,size};
 useEffect(()=>{let cancelled=false;api.settings().then((settings:any)=>{if(!cancelled){setViews(settings.graphViews||{});setReady(true);}}).catch((reason:any)=>{setError(reason.message);setReady(true);});return()=>{cancelled=true;};},[]);
 useEffect(()=>{const element=host.current;if(!element)return;const observer=new ResizeObserver(entries=>{const box=entries[0].contentRect;setSize({width:box.width,height:box.height});});observer.observe(element);return()=>observer.disconnect();},[]);
 const flushSave=()=>{
  clearTimeout(saveTimer.current);
  const pending=pendingSave.current;pendingSave.current=null;
  if(pending)void trackDocumentEdit(path,api.preferences({graphView:pending})).catch((reason:any)=>setError(reason.message));
 };
 useEffect(()=>{
  window.addEventListener('flush-graph-views',flushSave);
  return()=>{window.removeEventListener('flush-graph-views',flushSave);flushSave();};
 },[path]);
 const changeView=(patch:any,persist=true)=>{
  const current=latest.current,next={...current.view,...patch};latest.current.view=next;latest.current.viewport=next.viewport||current.viewport;setViews((previous:any)=>({...previous,[current.storageKey]:next}));
  if(persist){if(pendingSave.current&&pendingSave.current.key!==current.storageKey)flushSave();pendingSave.current={key:current.storageKey,view:next};clearTimeout(saveTimer.current);saveTimer.current=setTimeout(flushSave,220);}
 };
 const fit=(arrange=false)=>{
  const state=latest.current;
  const positions=arrange?{...state.view.positions,...Object.fromEntries(state.model.nodes.map((n:any)=>[n.id,{x:n.x,y:n.y}]))}:state.view.positions;
  const points=state.model.edges.flatMap((edge:any)=>state.view.routes?.[JSON.stringify([edge.id,edge.target])]||[]);
  const box=graphBounds(state.model.nodes,positions,points);
  const zoom=clamp(Math.min((state.size.width-70)/box.width,(state.size.height-100)/box.height,1));
  changeView({positions,viewport:{zoom,x:(state.size.width-box.width*zoom)/2-box.x*zoom,y:55+(state.size.height-55-box.height*zoom)/2-box.y*zoom}});
 };
 useLayoutEffect(()=>{if(ready&&active&&size.width>0&&size.height>0&&!view.viewport)fit();},[ready,active,size.width,size.height,storageKey,!!view.viewport]);
 useEffect(()=>{setEdgeEdit('');setSelection('');setParameters(null);},[storageKey]);
 const previousLayout=useRef<any>(null);
 useLayoutEffect(()=>{
  if(!ready||!active||!size.width)return;
  const prior=previousLayout.current;
  const modeChanged=prior?.storageKey===storageKey&&prior.showPipelineAssets!==showPipelineAssets;
  const current=latest.current.view.positions;
  const positions=reconcilePositions(model,current,modeChanged?prior.model:null);
  previousLayout.current={model,storageKey,showPipelineAssets};
  if(positions!==current||savedView?.direction!=='ltr')changeView({positions});
 },[model,ready,active,size.width,storageKey,showPipelineAssets]);
 const toggle=(node:any)=>{
  const state=latest.current,expanded={...state.view.expanded,[node.id]:!node.expanded};
  const next=buildRigGraph(rig,assets,expanded,state.view.placed,showPipelineAssets);
  const anchor=next.nodes.find(n=>n.id===node.id);
  const positions={...state.view.positions};
  const dx=node.x-anchor.x,dy=node.y-anchor.y;
  const occupied=state.nodes.filter((n:any)=>next.nodes.some(item=>item.id===n.id)).map((n:any)=>({...n,height:n.id===node.id?anchor.height:n.height}));
  // Make room directly below an expanding card while leaving the other columns in place.
  let bottom=node.y+anchor.height;
  if(anchor.height>node.height){
   const below=occupied.filter((n:any)=>n.id!==node.id&&n.y>=node.y+node.height&&n.x<node.x+node.width&&n.x+n.width>node.x).sort((a:any,b:any)=>a.y-b.y);
   for(const n of below){
    if(n.y>=bottom+12)break;
    n.y=bottom+12;positions[n.id]={x:n.x,y:n.y};bottom=n.y+n.height;
   }
  }
  for(const n of next.nodes){
   if(state.nodeMap.has(n.id))continue;
   const pos=positions[n.id]||{x:n.x+dx,y:n.y+dy};
   let y=pos.y;
   for(const other of [...occupied].sort((a,b)=>a.y-b.y)){
    if(pos.x<other.x+other.width&&pos.x+n.width>other.x&&y<other.y+other.height+12&&y+n.height+12>other.y)y=other.y+other.height+12;
   }
   positions[n.id]={x:pos.x,y};occupied.push({...n,...positions[n.id]});
  }
  changeView({expanded,positions});
 };
 const zoom=(next:number,point?:{x:number;y:number})=>{const current=latest.current.viewport,p=point||{x:size.width/2,y:size.height/2},scale=clamp(next);changeView({viewport:{zoom:scale,x:p.x-(p.x-current.x)*scale/current.zoom,y:p.y-(p.y-current.y)*scale/current.zoom}});};
 const [wire,setWire]=useState<any>(null),[menu,setMenu]=useState<any>(null),[lastOwner,setLastOwner]=useState('');
 const menuRef=useRef<HTMLDivElement>(null);
 const menuNode=nodeMap.get(menu?.nodeId);
 const menuAsset=menuNode?.kind==='asset'?menuNode.asset:null;
 const menuBindings=useMemo(()=>menuAsset?graphAssetBindings(rig,assets,menuNode):[],[rig,assets,model,menuAsset]);
 useLayoutEffect(()=>{
  const el=menuRef.current;
  if(!menu||!el)return;
  el.style.left=Math.max(0,Math.min(menu.x,size.width-el.offsetWidth))+'px';
  el.style.top=Math.max(0,Math.min(menu.y,size.height-el.offsetHeight))+'px';
  el.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({preventScroll:true});
 },[menu,size,menuBindings]);
 useEffect(()=>{
  if(!menu)return;
  const dismiss=(event:PointerEvent)=>{if(!menuRef.current?.contains(event.target as Node))setMenu(null);};
  window.addEventListener('pointerdown',dismiss);
  return()=>window.removeEventListener('pointerdown',dismiss);
 },[menu]);
 const suppressWireClick=useRef(false);
 const ownerDoc=session.docs.find((doc:any)=>doc.path===lastOwner);
 const world=(event:any)=>{
  const box=host.current!.getBoundingClientRect(),v=latest.current.viewport;
  return {x:(event.clientX-box.left-v.x)/v.zoom,y:(event.clientY-box.top-v.y)/v.zoom};
 };
 const center=(node:any)=>{
  if(!node)return;
  const v=latest.current.viewport;
  setSelection(node.id);
  changeView({viewport:{...v,x:size.width/2-(node.x+node.width/2)*v.zoom,y:size.height/2-(node.y+node.height/2)*v.zoom}});
 };
 const connect=(binding:any,asset:any)=>{
  if(!acceptsAsset(asset,binding,assets))return;
  const owner=assets.find((item:any)=>item.path===binding.owner);
  const check=binding.append?binding.parts:binding.parts.slice(0,-1);
  const expected=readAt(owner.data,check);
  const job=queueDocumentEdit(owner.path,async()=>{
   const current=(await api.ensure(owner.path)).docs.find((item:any)=>item.path===owner.path);
   if(!current||current.conflict)throw Error(t('请先处理文档冲突'));
   const data=JSON.parse(current.text.replace(/^\uFEFF/,''));
   if(JSON.stringify(expected)!==JSON.stringify(readAt(data,check)))throw Error(t('挂载已变化，请重新连接'));
   const ref=assetReference(asset.path,assets);
   if(binding.append)readAt(data,binding.parts).push(ref);
   else {
    const parent=readAt(data,check),key=binding.parts.at(-1);
    if(assetFile(parent[key],assets)===asset.path)return;
    parent[key]=ref;
   }
   await api.editText({path:owner.path,text:format(data),baseText:current.text});
   setLastOwner(owner.path);setEdgeEdit('');
  });
  void trackDocumentEdit(owner.path,job).catch((reason:any)=>setError(reason.message));
 };
 const wireHandle=(binding:any,wholeButton=false)=>{
  if(!binding)return {};
  return {'data-wire-handle':true,onPointerDown:(event:any)=>{
   if(event.button!==0||(!wholeButton&&event.target.tagName!=='I'))return;
   event.stopPropagation();
   const pin=(wholeButton?event.currentTarget:event.target).getBoundingClientRect();
   begin(event,'wire',{binding,start:world({clientX:pin.x+pin.width/2,clientY:pin.y+pin.height/2})});
  }};
 };
 const route=(key:string,update:(points:any[])=>any[],persist=true)=>{
  const routes={...latest.current.view.routes},next=update([...(routes[key]||[])]);
  if(next.length)routes[key]=next;else delete routes[key];
  changeView({routes},persist);
 };
 const begin=(event:any,kind:string,details:any={})=>{
  const box=host.current!;
  box.focus({preventScroll:true});
  event.currentTarget.setPointerCapture(event.pointerId);
  gesture.current={kind,...details,id:event.pointerId,startX:event.clientX,startY:event.clientY,view:latest.current.viewport};
  setMenu(null);
 };
 const visibleKnots=model.edges.flatMap(edge=>{
  const key=JSON.stringify([edge.id,edge.target]);
  return (view.routes?.[key]||[]).map((p:any,index:number)=>({...p,key,index,edgeId:edge.id,id:knotId(key,index)}));
 });
 const groupStart=(ids:string[])=>({
  nodes:nodes.filter(node=>ids.includes(node.id)),knots:visibleKnots.filter(p=>ids.includes(p.id)),
  positions:latest.current.view.positions||{},routes:latest.current.view.routes||{}
 });
 const shiftGroup=(group:any,dx:number,dy:number,persist:boolean)=>{
  const positions={...group.positions},routes={...group.routes};
  for(const n of group.nodes)positions[n.id]={x:n.x+dx,y:n.y+dy};
  for(const p of group.knots){
   if(routes[p.key]===group.routes[p.key])routes[p.key]=[...routes[p.key]];
   routes[p.key][p.index]={x:p.x+dx,y:p.y+dy};
  }
  changeView({positions,routes},persist);
 };
 const selectForDrag=(event:any,id:string)=>{
  const ids=selected.includes(id)?selected:event.shiftKey?[...selected,id]:[id];
  setSelected(ids);setEdgeEdit('');
  begin(event,'group',groupStart(ids));
 };
 const move=(event:any)=>{
  const g=gesture.current;if(!g||g.id!==event.pointerId)return;
  const dx=event.clientX-g.startX,dy=event.clientY-g.startY;
  if(Math.hypot(dx,dy)<3&&!g.moved)return;
  g.moved=true;
  if(g.kind==='pan')changeView({viewport:{...g.view,x:g.view.x+dx,y:g.view.y+dy}},false);
  if(g.kind==='group')shiftGroup(g,dx/g.view.zoom,dy/g.view.zoom,false);
  if(g.kind==='wire')setWire({...g,end:world(event)});
  if(g.kind==='box'){
   const end=world(event),x=Math.min(g.start.x,end.x),y=Math.min(g.start.y,end.y);
   const right=Math.max(g.start.x,end.x),bottom=Math.max(g.start.y,end.y);
   const hits=nodes.filter(n=>n.x<=right&&n.x+n.width>=x&&n.y<=bottom&&n.y+n.height>=y).map(n=>n.id);
   for(const p of visibleKnots)if(p.x+7>=x&&p.x-7<=right&&p.y+7>=y&&p.y-7<=bottom)hits.push(p.id);
   setSelected([...new Set<string>([...g.base,...hits])]);
   setMarquee({left:x,top:y,width:right-x,height:bottom-y});
  }
 };
 const finish=(event:any,cancel=false)=>{
  const g=gesture.current;if(!g||g.id!==event.pointerId)return;
  gesture.current=null;
  if(g.kind==='box'){setMarquee(null);return;}
  if(g.kind==='wire'){
   setWire(null);
   if(!cancel&&g.moved){
    const hit=document.elementFromPoint(event.clientX,event.clientY);
    suppressWireClick.current=true;
    const id=hit?.closest('[data-graph-node]')?.getAttribute('data-graph-node');
    connect(g.binding,nodeMap.get(id||'')?.asset);
   }
  }else if(g.moved)changeView({});
  else if(!cancel&&g.kind==='pan'){
   const box=host.current!.getBoundingClientRect();
   if(g.node){setSelection(g.node.id);setEdgeEdit('');}
   setMenu({x:event.clientX-box.left,y:event.clientY-box.top,nodeId:g.node?.id});
  }
 };
 useEffect(()=>{
  const element=host.current;if(!element)return;
  const wheel=(event:WheelEvent)=>{
   if((event.target as Element).closest('.graph-toolbar,.modal-overlay,.graph-edge-editor,.context-menu'))return;
   event.preventDefault();
   const box=element.getBoundingClientRect();
   zoom(latest.current.viewport.zoom*Math.exp(-event.deltaY*(event.deltaMode===1?.035:.002)),{x:event.clientX-box.left,y:event.clientY-box.top});
  };
  element.addEventListener('wheel',wheel,{passive:false});
  return()=>element.removeEventListener('wheel',wheel);
 },[]);
 const stage=(event:any)=>{
  if(event.defaultPrevented||!host.current?.contains(event.target)||event.target.closest('.modal-overlay,.graph-toolbar,.graph-edge-editor,.context-menu'))return;
  const file=event.dataTransfer.getData('application/x-camera-asset');
  const asset=assets.find((item:any)=>item.path===file);
  if(!asset)return;
  event.preventDefault();event.stopPropagation();
  if(asset.type==='Pipeline'&&!showPipelineAssets){setError(t('请在「视图」中打开「显示管线资产」'));return;}
  const id=file===path?'rig':'asset:'+asset.documentId,existing=nodeMap.get(id);
  if(existing){center(existing);return;}
  const position=world(event);
  changeView({placed:[...new Set([...(view.placed||[]),asset.documentId])],positions:{...view.positions,[id]:position}});
  setSelection(id);
 };
 const unstage=(node:any)=>{
  if(!node?.asset||node.incoming?.length||!view.placed?.includes(node.asset.documentId))return;
  const positions={...view.positions};delete positions[node.id];
  changeView({placed:view.placed.filter((id:string)=>id!==node.asset.documentId),positions});
  setSelection('');
 };
 const removalBlock=(binding:any)=>{
  if(!binding)return t('此引用不可解除');
  const owner=assets.find((a:any)=>a.path===binding.owner),parts=binding.parts;
  const parent=readAt(owner?.data,parts.slice(0,-1));
  if(!readAt(owner?.data,parts))return t('此引用不可解除');
  if(owner?.type==='Rig'){
   if(Array.isArray(parent))return parts[0]==='Pipelines'&&parent.length<=1?t('至少保留一条管线'):'';
   if(['Enter','Change','Exit'].includes(parts.at(-1)))return '';
  }
  if(owner?.type==='TransitionInput'&&parts[0]==='ValueAssets'&&Array.isArray(parent))return parent.length>1?'':t('至少保留一个目标值');
  if(owner?.type==='Input'&&parts[0]==='SensitivityAssets'&&Array.isArray(parent))return '';
  return t('此引用不可解除');
 };
 const removable=(binding:any)=>!removalBlock(binding);
 const remove=(binding:any)=>{
  if(!removable(binding))return;
  const owner=assets.find((a:any)=>a.path===binding.owner),parts=binding.parts,parentParts=parts.slice(0,-1);
  const expected=JSON.stringify(readAt(owner.data,parentParts));
  const job=queueDocumentEdit(owner.path,async()=>{
   const doc=(await api.ensure(owner.path)).docs.find((item:any)=>item.path===owner.path);
   if(!doc||doc.conflict)throw Error(t('请先处理文档冲突'));
   const data=JSON.parse(doc.text.replace(/^\uFEFF/,'')),parent=readAt(data,parentParts);
   if(JSON.stringify(parent)!==expected)throw Error(t('挂载已变化，请重新连接'));
   if(Array.isArray(parent))parent.splice(Number(parts.at(-1)),1);else delete parent[parts.at(-1)];
   await api.editText({path:owner.path,text:format(data),baseText:doc.text});
   setLastOwner(owner.path);setEdgeEdit('');
  });
  void trackDocumentEdit(owner.path,job).catch((reason:any)=>setError(reason.message));
 };
 const detachNode=(node:any,bindings:any[])=>{
  if(bindings.length===1){
   const reason=removalBlock(bindings[0]);
   if(reason)setError(reason);else remove(bindings[0]);
   setMenu(null);
  }else{
   const v=latest.current.viewport;
   setMenu({nodeId:node.id,choose:true,x:menu?.x??v.x+(node.x+node.width)*v.zoom,y:menu?.y??v.y+node.y*v.zoom});
  }
 };
 const deleteSelection=()=>{
  if(selectedBinding){remove(selectedBinding);return;}
  if(selected.length===1){
   const node=nodeMap.get(selected[0]);
   if(node?.kind==='asset'&&node.asset){
    const bindings=graphAssetBindings(rig,assets,node);
    if(bindings.length){detachNode(node,bindings);return;}
   }
  }
  const loose=nodes.filter(n=>selected.includes(n.id)&&!n.incoming?.length&&view.placed?.includes(n.asset?.documentId));
  const knots=visibleKnots.filter(p=>selected.includes(p.id));
  if(!loose.length&&!knots.length)return;
  const positions={...view.positions},routes={...view.routes};
  for(const n of loose)delete positions[n.id];
  for(const key of new Set<string>(knots.map(p=>p.key))){
   routes[key]=routes[key].filter((_:any,i:number)=>!selected.includes(knotId(key,i)));
   if(!routes[key].length)delete routes[key];
  }
  changeView({positions,routes,placed:(view.placed||[]).filter((id:string)=>!loose.some(n=>n.asset.documentId===id))});
  setSelected([]);
 };
 const reorder=(binding:any,direction:number)=>{
  const index=Number(binding.parts.at(-1)),other=index+direction;
  return Promise.resolve(onTransform((current:any)=>{const next=structuredClone(current),list=readAt(next,binding.parts.slice(0,-1));if(Array.isArray(list)&&other>=0&&other<list.length)[list[index],list[other]]=[list[other],list[index]];return next;})).then(result=>{if(result!==undefined)setEdgeEdit(JSON.stringify([binding.ownerId,[...binding.parts.slice(0,-1),typeof binding.parts.at(-1)==='number'?other:String(other)]]));});
 };
 const slot=(binding:any)=>{
  const reference=readAt(assets.find((a:any)=>a.path===binding.owner)?.data,binding.parts),own=binding.owner===path;
  const choices=assets.filter((asset:any)=>acceptsAsset(asset,binding,assets));
  return <AssetSlot compact value={reference} type={binding.type} label={binding.field} assets={assets} choices={choices} onNavigate={openEditor} onChange={(ref:any)=>connect(binding,assets.find((a:any)=>a.path===assetFile(ref,assets)))} onRemove={removable(binding)?()=>remove(binding):undefined} canRemove={removable(binding)}/>;
 };
 const addButton=(node:any,section:string,label:string)=>{
  const binding=appendSlot(node,section,rig);
  if(!binding)return null;
  return <button key={section} {...wireHandle(binding,true)} aria-label={t('添加挂载 ')+section} title={t('添加挂载 ')+section} onClick={()=>setAdding(binding)}>{label}</button>;
 };
 const selectEdge=(id:string)=>{setEdgeEdit(id);setSelected([]);host.current?.focus();};
 const hotEdges=selectedEdge?[selectedEdge]:[];
 const hotIds=new Set(hotEdges.map(edge=>edge.id));
 const neighbors=new Set(hotEdges.flatMap(edge=>[edge.source,edge.target]));
 const fieldPin=(id:string,port:number)=><i aria-hidden="true" className={selectedEdge?.source===id&&selectedEdge.port===port?'hot':''}/>;
 const focusPort=(node:any,index:number)=>{
  const edge=model.edges.find(edge=>edge.source===node.id&&edge.port===index);
  if(edge)center(nodeMap.get(edge.target));
 };
 return <div ref={host} className="rig-graph" data-rig-graph tabIndex={0}
  onClickCapture={event=>{if(suppressWireClick.current&&event.detail){event.stopPropagation();event.preventDefault();suppressWireClick.current=false;}}}
  onPointerDownCapture={event=>{
   suppressWireClick.current=false;
   if(!(event.target instanceof Element)||!host.current?.contains(event.target)||event.target.closest('.modal-overlay,.graph-toolbar,.graph-edge-editor,.context-menu,.graph-error'))return;
   setMenu(null);
   if(event.button===2){
    event.stopPropagation();event.preventDefault();
    begin(event,'pan',{node:nodeMap.get(event.target.closest('[data-graph-node]')?.getAttribute('data-graph-node')||'')});
   }
  }}
  onContextMenu={event=>event.preventDefault()} onPointerMove={move} onPointerUp={event=>finish(event)} onPointerCancel={event=>finish(event,true)} onLostPointerCapture={event=>finish(event,true)}
  onDragOver={event=>{if(event.dataTransfer.types.includes('application/x-camera-asset')){event.preventDefault();event.dataTransfer.dropEffect='link';}}} onDrop={stage}
  onKeyDown={event=>{
   if(menu){if(event.key==='Escape'){event.preventDefault();setMenu(null);host.current?.focus();}return;}
   if((event.target as Element).closest('.modal-overlay,.graph-edge-editor,input,select,textarea,[contenteditable=true]'))return;
   if(event.key==='Escape'){const g=gesture.current;gesture.current=null;if(g?.kind==='wire'&&g.moved)suppressWireClick.current=true;if(g?.kind==='group'&&g.moved)changeView({positions:g.positions,routes:g.routes});setMarquee(null);setWire(null);setMenu(null);setEdgeEdit('');setSelected(g?.kind==='box'?g.base:[]);}
   if(event.key==='Home'){event.preventDefault();fit();}
   const delta=({ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,-10],ArrowDown:[0,10]} as any)[event.key];
   if(delta&&selected.length&&event.target===host.current){
    event.preventDefault();shiftGroup(groupStart(selected),delta[0],delta[1],true);
   }
   if((event.key==='Backspace'||event.key==='Delete')&&!event.repeat){
    event.preventDefault();deleteSelection();
   }
  }}>
  <div className="graph-background" style={{backgroundPosition:viewport.x+'px '+viewport.y+'px',backgroundSize:(24*viewport.zoom)+'px '+(24*viewport.zoom)+'px'}} onPointerDown={event=>{if(event.button!==0)return;setEdgeEdit('');const base=event.shiftKey?selected:[];setSelected(base);begin(event,'box',{base,start:world(event)});}}/>
  {toolbarHost&&createPortal(<div className="graph-toolbar"><button onClick={()=>fit(true)}>{t('自动排布')}</button><button onClick={()=>fit()}>{t('适应视图')}</button><button aria-label={t('缩小关系图')} onClick={()=>zoom(viewport.zoom/1.2)}>−</button><select aria-label={t('关系图缩放')} value={Math.round(viewport.zoom*100)} onChange={event=>zoom(Number(event.target.value)/100)}>{[...new Set([20,25,50,75,100,125,150,200,Math.round(viewport.zoom*100)])].sort((a,b)=>a-b).map(n=><option key={n} value={n}>{n}%</option>)}</select><button aria-label={t('放大关系图')} onClick={()=>zoom(viewport.zoom*1.2)}>+</button></div>,toolbarHost)}
  {ready&&<div className="graph-world" style={{transform:`translate(${viewport.x}px,${viewport.y}px) scale(${viewport.zoom})`}}>
   {marquee&&<div className="graph-marquee" style={marquee}/>}
   <svg className="graph-wires" aria-label={t('资产引用连线')} style={{overflow:'visible'}}>
    {model.edges.map((edge:any)=>{
     const key=JSON.stringify([edge.id,edge.target]),points=view.routes?.[key]||[],segments=routedSegments(edge,nodeMap,points,graphWire(edge,nodeMap));
     return <g key={edge.id} data-graph-edge={edge.id} data-edge-source={edge.source} data-edge-target={edge.target} className={hotIds.has(edge.id)?'selected':hotEdges.length?'muted':''} data-asset-type={nodeMap.get(edge.target)?.type}>
      {segments.map((d:string,index:number)=><Fragment key={index}><path className="graph-wire" d={d}/><path className="graph-wire-hit" d={d} role="button" aria-label={t('引用')+' '+(edge.binding?.field||edge.id)} tabIndex={active?0:-1}
       onClick={()=>selectEdge(edge.id)}
       onDoubleClick={event=>{const position=world(event);route(key,points=>{points.splice(index,0,position);return points;});setSelection(knotId(key,index));setEdgeEdit('');host.current?.focus();}}
       onKeyDown={event=>{if(event.key==='Enter')selectEdge(edge.id);}}/></Fragment>)}
     </g>;
    })}
    {visibleKnots.map(p=><circle key={p.id} data-knot-edge={p.edgeId} className={'graph-knot'+(selected.includes(p.id)?' selected':'')} cx={p.x} cy={p.y} r={7} onPointerDown={event=>{if(event.button===0)selectForDrag(event,p.id);}}/>)}
    {wire&&<path className="graph-preview" d={`M ${wire.start.x} ${wire.start.y} C ${wire.start.x+65} ${wire.start.y}, ${wire.end.x-65} ${wire.end.y}, ${wire.end.x} ${wire.end.y}`}/>}
   </svg>
   {nodes.map((node:any)=><div key={node.id} className={'graph-node graph-node-'+node.kind+(selected.includes(node.id)?' selected':'')+(hotEdges.length&&!neighbors.has(node.id)&&!wire?' muted':'')} data-graph-node={node.id} data-compatible={wire&&node.kind==='asset'?acceptsAsset(node.asset,wire.binding,assets):undefined} data-asset-type={node.type||node.asset?.type} data-rig-group={node.section} data-mount={node.section==='Input'?'Processors.Input':node.section} style={{left:node.x,top:node.y,width:node.width,minHeight:node.height}}
    onPointerDown={event=>{if(event.button!==0)return;if(!(event.target as Element).closest('button,input,select'))selectForDrag(event,node.id);else setSelection(node.id);}}
    onDoubleClick={event=>{if((event.target as Element).closest('button,input,select'))return;if(node.section==='Ranges'){if(node.bindings.length)toggle(node);}else if(node.kind==='section'&&node.configured)setParameters(node);else if(node.asset&&node.kind!=='rig')openEditor(node.asset.path);}}>
    {node.kind==='rig'?<><header><Icon name="rig"/>{filename(path)}</header><div className="graph-ports">{node.ports.map((port:any,index:number)=>{
     const edge:any=model.edges.find(edge=>edge.source===node.id&&edge.port===index);
     const binding=edge?edge.binding:port.key==='Pipelines'?appendSlot(node,port.key,rig):null;
     return <button key={port.key+':'+port.index} {...wireHandle(binding)} onClick={()=>binding?.append?setAdding(binding):focusPort(node,index)}>{t(port.label)}{port.count>1&&' '+(port.index+1)}{binding&&fieldPin(node.id,index)}</button>;
    })}</div></>:
     node.kind==='section'?<><header><span className="graph-section-title">{t(sectionNames[node.section]||node.section)}</span>{node.disabled&&<small>{t('已禁用')}</small>}{addButton(node,node.section,'+')}</header>
      {node.expanded&&<div className="graph-ports">{node.bindings.map((binding:any,index:number)=><button key={binding.id} {...wireHandle(binding)} onClick={()=>setEdgeEdit(binding.id)}>{node.section==='Ranges'?t('范围')+' '+(index+1):t(roleNames[binding.role]||binding.type||'资产')}{fieldPin(node.id,index)}</button>)}</div>}
      {node.bindings.length>0&&<button className="graph-expand" onClick={()=>toggle(node)}>{t(node.expanded?'折叠挂载':'展开挂载')} <span>{node.bindings.length}</span></button>}</>:
     <><header title={node.asset?.path}><Icon name={assetIcons[node.type]||'file'} size={15}/><span>{node.asset?filename(node.asset.path):t('未挂载资产')}</span><small>{node.asset&&distinguishingDirectory(node.asset.path,assets)}</small>{node.asset&&addButton(node,node.asset.type==='Input'?'SensitivityAssets':'ValueAssets','+')}</header>
      {node.expanded&&<div className="graph-ports">{node.references.map((ref:any,index:number)=><button key={ref.id} {...wireHandle(ref)} title={ref.field} onClick={()=>setEdgeEdit(ref.id)}>{ref.parts[0]==='ValueAssets'?t('目标值'):ref.field}{fieldPin(node.id,index)}</button>)}</div>}
      {node.asset?.type==='Value'&&node.roles.some((role:string)=>['Enter','Change','Exit'].includes(role))&&<div className="graph-target-roles">{node.roles.map((role:string)=>t(roleNames[role]||role)).join(' / ')} · {t('目标值')}</div>}
      {node.asset?.type==='Pipeline'&&<div className="graph-flow">{(node.asset.data.Flow||[]).map((stage:string,index:number)=><span key={stage}>{index>0&&<b>›</b>}{t(sectionNames[stage]||stage)}</span>)}</div>}
      {node.references.length>0&&<button className="graph-expand" onClick={()=>toggle(node)}>{t(node.expanded?'折叠引用':'展开引用')} <span>{node.references.length}</span></button>}</>}
   </div>)}
  </div>}
  {menu&&<div ref={menuRef} className="context-menu graph-context" role="menu" style={{left:menu.x,top:menu.y}}>
   {menuAsset?menu.choose?<>{menuBindings.map((binding:any)=>{
    const reason=removalBlock(binding);
    return <button key={JSON.stringify([binding.owner,binding.parts])} disabled={!!reason} title={binding.owner+(reason?' · '+reason:'')}
      onClick={()=>{setMenu(null);remove(binding);}}>{filename(binding.owner)} · {binding.field}{reason?' · '+reason:''}</button>;
   })}<button onClick={()=>setMenu(null)}>{t('取消')}</button></>:<>
    <button onClick={()=>{setMenu(null);openEditor(menuAsset.path);}}>{t('打开资产')}</button>
    <button onClick={()=>{setMenu(null);api.reveal(menuAsset.path).catch((e:any)=>setError(e.message));}}>{t('在目录中定位')}</button>
    <button onClick={()=>{setMenu(null);onReferences(menuAsset.path);}}>{t('查看引用')}</button>
    {menuBindings.length>0&&<button disabled={menuBindings.length===1&&!removable(menuBindings[0])}
     onClick={()=>detachNode(menuNode,menuBindings)}>{t('取消挂载')}{menuBindings.length>1?'…':removalBlock(menuBindings[0])?' · '+removalBlock(menuBindings[0]):''}</button>}
    {!menuBindings.length&&view.placed?.includes(menuAsset.documentId)&&<button onClick={()=>{unstage(menuNode);setMenu(null);}}>{t('从画板移除')}</button>}
   </>:<><button onClick={()=>{fit();setMenu(null);}}>{t('适应视图')}</button><button onClick={()=>{fit(true);setMenu(null);}}>{t('自动排布')}</button></>}
  </div>}
  {ownerDoc&&!selectedBinding&&<div className="graph-edge-editor" role="status"><button title={lastOwner} onClick={()=>openEditor(lastOwner)}>{filename(lastOwner)} · {t(ownerDoc.dirty?'未保存':'已保存')}</button>{['撤销','重做'].map((label,i)=><button key={label} disabled={i?!ownerDoc.canRedo:!ownerDoc.canUndo} onClick={()=>api.history(lastOwner,!!i).catch((e:any)=>setError(e.message))}>{t(label)}</button>)}<button disabled={!ownerDoc.dirty&&!ownerDoc.sync?.canRetry} onClick={()=>api.saveSession({paths:[lastOwner],versions:{[lastOwner]:ownerDoc.version}}).catch((e:any)=>setError(e.message))}>{t('保存')}</button>{!ownerDoc.dirty&&ownerDoc.sync&&<span title={ownerDoc.sync.error}>{t(ownerDoc.sync.status==='published'?'相机视图已同步':ownerDoc.sync.status==='rejected'?'游戏拒绝同步相机视图':'相机视图未收到游戏确认')}</span>}<button onClick={()=>setLastOwner('')}>×</button></div>}
  {selectedBinding&&<div className="graph-edge-editor"><span>{t(selectedBinding.role?roleNames[selectedBinding.role]||selectedBinding.role:sectionNames[selectedBinding.section]||'引用')}</span>{slot(selectedBinding)}{selectedBinding.owner!==path?<button onClick={()=>openEditor(selectedBinding.owner)}>{t('编辑引用方')}</button>:Array.isArray(readAt(value,selectedBinding.parts.slice(0,-1)))&&[-1,1].map(direction=><button key={direction} aria-label={t(direction<0?'上移 ':'下移 ')+selectedBinding.field} disabled={Number(selectedBinding.parts.at(-1))+direction<0||Number(selectedBinding.parts.at(-1))+direction>=readAt(value,selectedBinding.parts.slice(0,-1)).length} onClick={()=>reorder(selectedBinding,direction)}>{direction<0?'↑':'↓'}</button>)}<button aria-label={t('关闭引用操作')} onClick={()=>setEdgeEdit('')}>×</button></div>}
  {error&&<div className="graph-error" role="alert">{error}<button onClick={()=>setError('')}>×</button></div>}
  {adding&&<AssetPicker type={adding.type} choices={assets.filter((a:any)=>acceptsAsset(a,adding,assets))} onChoose={(file:string)=>{connect(adding,assets.find((a:any)=>a.path===file));setAdding(null);}} onClose={()=>setAdding(null)}/>}
  {parameters&&<div className="modal-overlay"><div className="modal graph-parameters" role="dialog" aria-label={t('配置 ')+parameters.section}><h2>{t(sectionNames[parameters.section]||parameters.section)}</h2><Fields rigSpace={space} value={value.Processors?.[parameters.section]} path={'Processors.'+parameters.section} parts={['Processors',parameters.section]} assetType="Rig" assets={assets} onNavigate={openEditor} onField={onField} onTransform={onTransform}/><div className="modal-actions"><button onClick={()=>setParameters(null)}>{t('关闭')}</button></div></div></div>}
 </div>;
}
