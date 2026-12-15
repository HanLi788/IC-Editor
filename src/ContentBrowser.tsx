import {directoryAssetType} from './NewAssetDialog';
import NumberBox from './NumberBox';
import {assetExtensions,directoryBreadcrumbs,directoryLabel,directoryParent,distinguishingDirectory} from './assetPaths.mjs';
import CurveThumbnail from './CurveThumbnail';
import {t} from './i18n';
import {useEffect,useRef,useState} from 'react';
import {filename,typeNames} from './types';
import Icon,{IconButton,assetIcons} from './Icon';
const api=window.cameraEditor, parent=directoryParent;
const generated=(p:string)=>p.toLowerCase().endsWith('.postprocessingplan');
const extension=(p:string)=>/\.[^./]+$/.exec(p)?.[0]||'';
export default function ContentBrowser({project,navigationKey,directories,browseAssets,dir,onSelect,locate,onOpen,docs,scope,onReferences,onCreate,creationTypes}:any){
 const [iconSize,setIconSize]=useState(96),[typeFilter,setTypeFilter]=useState(''),[mounted,setMounted]=useState(false),[selected,setSelected]=useState('Assets'),[search,setSearch]=useState(''),[menu,setMenu]=useState<any>(null),[modal,setModal]=useState<any>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[clipboard,setClipboard]=useState('');
 const [sizeText,setSizeText]=useState(String(iconSize)),[sizePreview,setSizePreview]=useState<number|null>(null);
 const tileSize=sizePreview??iconSize;
 const finishSize=(text:string)=>{
  const n=Number(text),next=text.trim()&&Number.isFinite(n)?Math.max(80,Math.min(160,Math.round(n))):iconSize;
  setIconSize(next);setSizeText(String(next));setSizePreview(null);
 };
 const input=project.module==='input';
 const readOnly=project.inputLive===true;
 const extensions:Record<string,string>=input?{IMC:'.imc',Mapping:'.mapping'}:assetExtensions;
 const postManifest=project.assets.find((asset:any)=>asset.type==='PostProcessing');
 const hasEnvironment=Boolean(postManifest?.data?.Processors?.VirtualInput);
 const supportsType=(type:string)=>!['VirtualInput','MapInput','AreaInput'].includes(type)||hasEnvironment;
 const managedRigs=project.assets.filter((asset:any)=>asset.type==='Rig'&&asset.data?.SchemaVersion===2);
 const ownedEffects=new Set(managedRigs.map((rig:any)=>rig.refs.find((ref:any)=>ref.field==='Processors.Effects.0')?.path));
 for(const asset of project.assets)if(['PostEffect','PostChannel'].includes(asset.type))ownedEffects.add(asset.path);
 const filterTypes=input?['IMC','Mapping','InputSystem']:Object.keys(typeNames).filter(type=>supportsType(type)&&!['IMC','Mapping','InputSystem'].includes(type));
 const treeRef=useRef<HTMLElement>(null),revealed=useRef<{path:string}|null>(null);
 useEffect(()=>{setSelected(dir);setTypeFilter('');setMounted(false);setSearch('');setMenu(null);setModal(null);setError('');},[navigationKey]);
 useEffect(()=>{setSelected(p=>parent(p)===dir?p:dir);setSearch('');setTypeFilter('');setMounted(false);},[dir]);
 useEffect(()=>{if(!scope)setMounted(false);},[scope]);
 useEffect(()=>{if(!locate)return;setSearch('');setSelected(locate.path);setMounted(false);setTypeFilter('');},[locate]);
 useEffect(()=>{
  if(!locate||revealed.current===locate||selected!==locate.path||dir!==parent(locate.path)||search||mounted||typeFilter)return;
  const tile=treeRef.current?.querySelector('.browser-tile.selected');
  if(!tile)return;
  tile.scrollIntoView({block:'nearest',inline:'nearest'});
  revealed.current=locate;
 },[locate,selected,dir,search,mounted,typeFilter,project.files]);
 const folder=(p:string)=>project.directories.includes(p)||p==='Assets';
 const manageable=(p:string)=>!readOnly&&!ownedEffects.has(p)&&(!input||project.assets.some((a:any)=>a.path===p&&Object.hasOwn(extensions,a.type)));
 const noneFilterId=project.effectCatalog?.noneFilterId;
 const noneFilterPath=noneFilterId&&project.assets.find((asset:any)=>asset.documentId===noneFilterId)?.path;
 const movable=(p:string)=>p!==noneFilterPath&&manageable(p);
 const targetDir=(p=selected)=>folder(p)?p:parent(p);
 const choose=(p:string)=>{setSelected(p);if(folder(p))navigate(p);else onOpen(p);};
 const begin=(kind:string,p=selected,type=directoryAssetType(targetDir(p),creationTypes))=>{if(readOnly||kind==='copy'&&!manageable(p)||['move','delete'].includes(kind)&&!movable(p))return;if(generated(p)&&['move','copy','delete'].includes(kind)){setMenu(null);setError(t('执行计划为只读生成文件'));return;}if(kind==='create-asset'){setMenu(null);onCreate({directory:targetDir(p),type});return;}const ext=folder(p)?'':extension(p);setError('');setMenu(null);setModal({kind,sourcePath:p,parent:targetDir(p),name:kind==='create-directory'?'NewFolder':filename(p).slice(0,ext? -ext.length:undefined),ext});};
 async function execute(data=modal){
  if(readOnly)return;
  setBusy(true);setError('');try{
    if(!['delete'].includes(data.kind)&&(!data.name.trim()||/[\\/]/.test(data.name)))throw Error(t('请输入单个文件名'));
    const sourceIsFolder=folder(data.sourcePath),revision=['move','copy','delete'].includes(data.kind)&&!sourceIsFolder?(await api.read(data.sourcePath)).revision:undefined;
    const request:any={kind:data.kind,sourcePath:data.sourcePath,path:data.parent+'/'+data.name+data.ext,snapshotRevision:project.snapshotRevision,sourceRevision:revision};
    if(data.kind==='create-directory')request.path=data.parent+'/'+data.name;
    const result=await api.mutate(request);setModal(null);setSearch('');setSelected(result.path||result.directory||data.parent);onSelect(result.directory||data.parent);if(result.path&&(['move','copy'].includes(data.kind)&&!sourceIsFolder))onOpen(result.path);
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 const paste=(destination=dir)=>{if(readOnly||!clipboard)return;const ext=folder(clipboard)?'':extension(clipboard);setModal({kind:'copy',sourcePath:clipboard,parent:destination,name:filename(clipboard).slice(0,ext?-ext.length:undefined)+'_Copy',ext});setMenu(null);setError('');};
 const context=(e:any,p:string)=>{e.preventDefault();e.stopPropagation();setSelected(p);setMenu({x:e.clientX,y:e.clientY,path:p});};
 const navigate=(path:string)=>{onSelect(path);setSelected(path);setSearch('');setTypeFilter('');setMounted(false);};
 useEffect(()=>{if(!menu)return;const close=()=>setMenu(null),key=(e:KeyboardEvent)=>{if(e.key==='Escape')close();};window.addEventListener('pointerdown',close);window.addEventListener('keydown',key);return()=>{window.removeEventListener('pointerdown',close);window.removeEventListener('keydown',key);};},[menu]);
 const query=search.trim().toLowerCase();
 const folders=!query&&!typeFilter&&!mounted?directories.filter((p:string)=>parent(p)===dir):[];
 const listedAssets=new Map((mounted?project.assets:browseAssets).map((asset:any)=>[asset.path,asset.type]));
 const files=project.files.filter((file:any)=>listedAssets.has(file.path)&&!file.name.startsWith('.')&&
  (query?file.path.toLowerCase().includes(query):mounted?scope?.includes(file.path):file.dir===dir)&&
  (!typeFilter||listedAssets.get(file.path)===typeFilter));
 const paths=[...folders.sort(),...files.sort((a:any,b:any)=>a.name.localeCompare(b.name)).map((f:any)=>f.path)];
 return <section className="content-browser" ref={treeRef} aria-label={t('内容浏览器')} tabIndex={0} onContextMenu={e=>context(e,dir)} onKeyDown={e=>{if(modal||['INPUT','SELECT','TEXTAREA'].includes((e.target as HTMLElement).tagName))return;if(e.key==='F2'&&selected!==dir){e.preventDefault();begin('move');}if((e.key==='Backspace'||e.key==='Delete')&&selected!==dir){e.preventDefault();begin('delete');}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='c'){e.preventDefault();if(manageable(selected))setClipboard(selected);}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='v'){e.preventDefault();paste();}}}>
  <div className="browser-controls"><strong><Icon name="folder"/>{t('内容浏览器')}</strong><IconButton icon="folder" label={t('新建文件夹')} disabled={readOnly} onClick={()=>begin('create-directory',dir)}/><div className="spacer"/><button disabled={!scope} aria-pressed={mounted} className={mounted?'active':''} onClick={()=>{setMounted(v=>!v);setSearch('');}}>{t('当前页面挂载')}</button><select aria-label={t('筛选资产类型')} value={typeFilter} onChange={e=>setTypeFilter(e.target.value)}><option value="">{t('全部类型')}</option>{filterTypes.map(type=><option key={type} value={type}>{t(typeNames[type])}</option>)}</select><input aria-label={t('搜索资产')} placeholder={t(input?'全局搜索资产…':'搜索当前工作台资产…')} value={search} onChange={e=>{setSearch(e.target.value);setMounted(false);}}/><label className="icon-size"><Icon name="image" size={14}/><NumberBox aria-label={t('图标大小')} min={80} max={160} integer value={sizeText} applied={iconSize}
 onValue={setSizeText} onPreview={(n:string|null)=>setSizePreview(n===null?null:Number(n))} onFinish={finishSize}
 onBlur={()=>finishSize(sizeText)} onKeyUp={(e:any)=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape')setSizeText(String(iconSize));}}/></label></div>
  <div className="browser-path"><IconButton icon="up" label={t('上级目录')} disabled={dir==='Assets'} onClick={()=>navigate(parent(dir))}/><nav className="breadcrumbs">{directoryBreadcrumbs(dir).map(({path,label},index)=><button key={path} title={path} aria-current={path===dir?'location':undefined} onClick={()=>navigate(path)}>{index>0&&<Icon name="chevron" size={10}/>} {t(label)}</button>)}</nav><small>{query?t(input?'全局搜索':'当前工作台搜索'):mounted?t('当前页面挂载'):t('双击打开 · 右键管理')}</small></div>
  <div className="browser-grid" style={{gridTemplateColumns:`repeat(auto-fill,${tileSize}px)`}}>{paths.map(p=>{const isFolder=folder(p),a=project.assets.find((a:any)=>a.path===p),dirty=docs.some((d:any)=>d.path===p&&d.dirty);return <button key={p} className={'browser-tile '+(selected===p?'selected ':'')+(a?'type-'+a.type:'')} data-browser-path={p} style={{height:tileSize*.38+44}} title={p} draggable={!generated(p)&&movable(p)} onDragStart={e=>{e.dataTransfer.setData('application/x-camera-path',p);e.dataTransfer.setData('text/plain',p);if(a)e.dataTransfer.setData('application/x-camera-asset',p);e.dataTransfer.effectAllowed='all';}} onDragOver={e=>{if(isFolder&&e.dataTransfer.types.includes('application/x-camera-path')){e.preventDefault();e.dataTransfer.dropEffect='move';}}} onDrop={e=>{const source=e.dataTransfer.getData('application/x-camera-path');if(!isFolder||!source||source===p||parent(source)===p)return;e.preventDefault();e.stopPropagation();const ext=folder(source)?'':extension(source);execute({kind:'move',sourcePath:source,parent:p,name:filename(source).slice(0,ext?-ext.length:undefined),ext});}} onClick={()=>setSelected(p)} onDoubleClick={()=>choose(p)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();choose(p);}}} onContextMenu={e=>context(e,p)}><div className="browser-thumbnail" style={{height:tileSize*.38}}>{a?.type==='Curve'?<CurveThumbnail data={a.data}/>:<Icon name={isFolder?'folder':assetIcons[a?.type]||'file'} size={tileSize*.32}/>}</div><b>{a?filename(p).slice(0,-extension(p).length):t(directoryLabel(p))}</b><small>{isFolder?t('文件夹'):distinguishingDirectory(p,project.assets)||t(typeNames[a?.type]||extension(p).slice(1))}</small>{dirty&&<span className="tile-dirty" title={t('未保存')}>●</span>}</button>;})}{!paths.length&&<div className="browser-empty">{t(mounted?(input?'当前页面没有挂载资产':'当前处理器没有挂载资产'):query?'没有匹配的资产':'此目录为空')}<small>{t('右键新建资产或文件夹')}</small></div>}</div>
  {error&&!modal&&<div className="notice" role="alert">{error}</div>}
  {menu&&<div className="context-menu tree-context" style={{left:Math.min(menu.x,innerWidth-250),top:Math.min(menu.y,innerHeight-390)}} role="menu" onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
   {!folder(menu.path)&&<><button onClick={()=>{onOpen(menu.path);setMenu(null);}}><Icon name="open"/>{t('打开资产')}</button><button onClick={()=>{onReferences(menu.path);setMenu(null);}}><Icon name="link"/>{t('查看引用')}</button></>}
   {!readOnly&&<><button onClick={()=>setMenu({...menu,types:!menu.types})}><Icon name="plus"/>{t('新建资产')}<Icon name="chevron"/></button>{menu.types&&<div className="asset-type-menu">{creationTypes.map(type=><button key={type} onClick={()=>begin('create-asset',menu.path,type)}>{type}</button>)}</div>}
   <button onClick={()=>begin('create-directory',menu.path)}><Icon name="folder"/>{t('新建文件夹')}</button>
   {menu.path!=='Assets'&&manageable(menu.path)&&<>{movable(menu.path)&&<button onClick={()=>begin('move',menu.path)}>{t('重命名或移动')} <small>F2</small></button>}<button onClick={()=>{setClipboard(menu.path);setMenu(null);}}>{t('复制')} <small>Ctrl+C</small></button>{movable(menu.path)&&<button onClick={()=>begin('delete',menu.path)}>{t('删除')} <small>Del</small></button>}</>}
   <button disabled={!clipboard} onClick={()=>paste(targetDir(menu.path))}>{t('粘贴')} <small>Ctrl+V</small></button></>}<button onClick={()=>setMenu(null)}>{t('关闭菜单')}</button>
  </div>}
  {modal&&<div className="modal-overlay" onClick={e=>e.stopPropagation()}><div className="modal"><h2>{t(({move:'重命名或移动',copy:'复制',delete:'删除','create-directory':'新建文件夹','create-asset':'新建资产'})[modal.kind])}</h2>
   {['move','copy'].includes(modal.kind)&&<label>{t('目标文件夹')}<select aria-label={t('目标文件夹')} value={modal.parent} onChange={e=>setModal({...modal,parent:e.target.value})}>{project.directories.filter((p:string)=>p.startsWith('Assets')&&p!==modal.sourcePath&&!p.startsWith(modal.sourcePath+'/')).map((p:string)=><option key={p} value={p} title={p}>{t(directoryLabel(p))}</option>)}</select></label>}{modal.kind==='delete'?<p>{filename(modal.sourcePath)}</p>:<label>{t('名称')}<div className="filename-input"><input autoFocus aria-label={t('名称')} value={modal.name} onChange={e=>setModal({...modal,name:e.target.value})} onKeyDown={e=>{if(e.key==='Enter'&&!busy)execute();if(e.key==='Escape')setModal(null);}}/><span data-fixed-extension>{modal.ext}</span></div></label>}
   {error&&<pre className="save-error" role="alert">{error}</pre>}<div className="modal-actions"><button disabled={busy} onClick={()=>setModal(null)}>{t('取消')}</button><button className="primary" disabled={busy} onClick={()=>execute()}>{busy?t('处理中…'):t('确认')}</button></div>
  </div></div>}
 </section>;
}
