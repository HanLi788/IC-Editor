import {useEditorApi} from './EditorApi';
import {useId,useLayoutEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import Icon,{assetIcons,IconButton} from './Icon';
import CameraHierarchy from './CameraHierarchy';
import PostHierarchy from './PostHierarchy';
import InputHierarchy from './InputHierarchy';
import MetadataInput from './MetadataInput';
import {filename,type Asset} from './types';
import {identity} from './assetHierarchy.mjs';
import {t} from './i18n';

const names:Record<string,string>={
 InputSystem:'输入系统入口',IMC:'输入上下文',Mapping:'输入映射',Camera:'玩法相机入口',Rig:'相机装置',Pipeline:'处理管线',
 Input:'用户输入',TransitionInput:'过渡输入',InputBlend:'输入混合',Value:'过渡目标值',Range:'范围',Sensitivity:'灵敏度',
 Smooth:'平滑',Occlusion:'遮挡',Effect:'装置效果',Share:'共享入口',Curve:'曲线',PostProcessing:'后处理入口',
 Filter:'滤镜',PostEffect:'后处理效果',PostChannel:'通道声明',VirtualInput:'虚拟输入',MapInput:'地图输入',AreaInput:'区域输入'
};
const typeLabel=(type:string)=>t(names[type]||type);
function TypeIcon({type}:{type:string}){
 return <span className="detail-type-icon" data-asset-type={type}><Icon name={assetIcons[type]||'file'}/></span>;
}

function AssetDrawers({index,trail,open,hidden,active,toggle}:any){
 const [branch,setBranch]=useState<string[]>(trail);
 const [expanded,setExpanded]=useState('');
 const [choices,setChoices]=useState<Record<string,string>>({});
 const lanes=useRef<HTMLDivElement>(null),lastAligned=useRef<string[]|null>(null);
 const root=trail[0],current=trail.at(-1);
 const columns:ReactNode[]=[];
 let categories:ReactNode=null;
 for(let depth=0;depth<branch.length;depth++){
  const owner=branch[depth],parent=index.byId.get(owner);
  if(!parent||depth>0&&!index.children.get(branch[depth-1])?.includes(owner))break;
  if(depth>0&&depth===branch.length-1&&expanded!==owner)break;
  const prefix=branch.slice(0,depth+1),next=branch[depth+1];
  const children=(index.mounts.get(owner)||[]).filter((id:string)=>!prefix.includes(id));
  if(next&&!children.includes(next)&&index.children.get(owner)?.includes(next))children.push(next);
  if(!children.length&&depth)break;
  const groups=new Map<string,Asset[]>();
  for(const id of depth===0?[root,...children]:children){
   const asset=index.byId.get(id);
   if(!groups.has(asset.type))groups.set(asset.type,[]);
   groups.get(asset.type)!.push(asset);
  }
  const chosen=choices[owner],category=groups.has(chosen)?chosen:index.byId.get(next)?.type||groups.keys().next().value;
  const items=groups.get(category)||[];
  const choose=(type:string)=>{setExpanded(owner);setBranch(prefix);setChoices({...choices,[owner]:type});};
  if(depth===0)categories=<div className="detail-categories"><h3>{toggle}{t('资产分类')}</h3>{[...groups].map(([type,list])=><button key={type} aria-pressed={type===category} onClick={()=>choose(type)}>
   <Icon name={assetIcons[type]||'file'}/><span>{typeLabel(type)}</span><small>{list.length}</small></button>)}</div>;
  columns.push(<div className="detail-lane" key={owner}>
   <header>{depth&&groups.size>1?<select aria-label={filename(parent.path)+' · '+t('资产分类')} value={category} onChange={e=>choose(e.target.value)}>
    {[...groups.keys()].map(type=><option key={type} value={type}>{typeLabel(type)}</option>)}</select>:<b>{typeLabel(category)}</b>}<small>{items.length}</small></header>
   <div className="detail-lane-list">{items.map(asset=>{
    const id=identity(asset),file=filename(asset.path),at=file.lastIndexOf('.'),selected=id===current,route=id===owner?prefix:[...prefix,id];
    return <div key={id} className="detail-hierarchy-item" data-selected={selected||id===next}>
     <button type="button" title={t('打开资产')+' · '+asset.path} aria-label={file} aria-current={selected?'page':undefined} onClick={()=>open(asset.path,route)}>
      <TypeIcon type={asset.type}/><span><b>{at>0?file.slice(0,at):file}</b>{at>0&&<small>{file.slice(at)}</small>}</span></button>
     {id!==owner&&index.mounts.get(id)?.some((child:string)=>!route.includes(child))&&<IconButton icon="chevron" label={t('展开挂载')+' '+file} onClick={()=>{setExpanded(id);setBranch(route);}}/>}
    </div>;
   })}</div></div>);
 }
 useLayoutEffect(()=>{
  const lane=lanes.current;if(!lane||hidden||!active||lastAligned.current===branch)return;
  lastAligned.current=branch;
  lane.scrollLeft=lane.scrollWidth;
  for(const item of lane.querySelectorAll<HTMLElement>('[data-selected=true]')){
   const list=item.parentElement!;list.scrollTop+=Math.min(0,item.offsetTop-list.scrollTop)+Math.max(0,item.offsetTop+item.offsetHeight-list.scrollTop-list.clientHeight);
  }
 },[branch,hidden,active]);
 return <div className="detail-drawers">{categories}<div ref={lanes} className="detail-lanes">{columns}</div></div>;
}

function AssetHierarchy({id,cameraNav,cameraContext,postContext,inputContext,index,trail,mountManager,open,hidden,active,toggle}:any){
 return <aside id={id} className="detail-hierarchy" hidden={hidden} aria-label={t('资产层级')}>
  {inputContext?<InputHierarchy context={inputContext} toggle={toggle} open={open}/>:postContext?<PostHierarchy context={postContext} toggle={toggle} open={open}/>:cameraNav?<CameraHierarchy context={cameraContext} camera={cameraNav} index={index} trail={trail} mountManager={mountManager} active={active&&!hidden} open={open} toggle={toggle}/>:
   <AssetDrawers index={index} trail={trail} open={open} hidden={hidden} active={active} toggle={toggle}/>}
 </aside>;
}

export function DetailSection({title,children,literal=false}:{title:string;children:ReactNode;literal?:boolean}){
 const label=literal?title:t(title);
 return <section className="detail-section" data-detail-section={label}><h3>{label}</h3>{children}</section>;
}

export function DetailTables({children,type,section,action,heading='配置表',literal=false}:{children:ReactNode;type:string;section?:string;action?:ReactNode;heading?:string;literal?:boolean}){
 const scroll=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{scroll.current?.scrollTo(0,0);},[section]);
 return <div className="detail-table-page">
  <div className="detail-table-heading"><strong>{literal?heading:t(heading)}</strong>{action}<small>{typeLabel(type)}</small></div>
  <div ref={scroll} className="detail-scroll asset-form-scroll">
   <div className={'asset-form detail-content'+(type==='Effect'?' effect-form':'')}>{children}</div>
  </div>
 </div>;
}

export default function AssetDetailLayout({fileTabs,cameraNav,cameraContext,postContext,inputContext,mountManager,asset,value,index,trail,open,onField,module,report,active,children}:any){
 const api=useEditorApi();
 const [collapsed,setCollapsed]=useState(false),hierarchyId=useId();
 const [metadata,setMetadata]=useState(true);
 const [copied,setCopied]=useState('');
 useLayoutEffect(()=>{if(!copied)return;const timer=window.setTimeout(()=>setCopied(''),1600);return ()=>clearTimeout(timer);},[copied]);
 const file=filename(asset.path),path=(module==='input'?'InputSystem/':'CameraFramework/')+asset.path;
 const trailKey=JSON.stringify(trail),stableTrail=useMemo(()=>JSON.parse(trailKey),[trailKey]);
 const toggle=<IconButton className="detail-hierarchy-toggle" icon="sidebar" label={t(collapsed?'展开资产层级':'收起资产层级')} aria-expanded={!collapsed} aria-controls={hierarchyId} onClick={()=>setCollapsed(!collapsed)}/>;
 const field=(key:string)=><MetadataInput name={key} value={value[key]} validate={(s:string)=>(key==='Name'&&asset.type==='Rig'||key==='Description'&&asset.type==='Mapping')&&!s.trim()?(key==='Name'?'名称不能为空':'描述不能为空'):''} onChange={(next:string)=>onField([key],next,value[key])}/>;
 const parent=index.byId.get(trail.at(-2));
 const mount=parent?.refs.find(ref=>ref.path===asset.path)?.field;
 const identityLabels:Record<string,string>={Curve:'曲线类型',Pipeline:'相机空间类型',IMC:'上下文名',Mapping:'映射名',InputSystem:'入口标识'};
 const displayName=asset.type==='Curve'?value.ParentType:asset.type==='Pipeline'?value.SpaceType:['Mapping','IMC'].includes(asset.type)?(mount?.split('.').slice(1).join('.')||file.replace(/\.[^.]+$/,'')):file;
 const navigationOnly=cameraContext?.navigationOnly||postContext?.navigationOnly||inputContext?.navigationOnly;
 const showMetadata=!navigationOnly&&!postContext?.group;
 return <div className="asset-detail-layout" data-collapsed={!!collapsed} data-asset-type={asset.type}>
  <AssetHierarchy key={trailKey} id={hierarchyId} postContext={postContext} inputContext={inputContext} cameraContext={cameraContext} cameraNav={cameraNav} mountManager={mountManager} index={index} trail={stableTrail} open={open} active={active} hidden={!!collapsed} toggle={collapsed?null:toggle}/>
  <div className="detail-main">
   <header className="document-header">{collapsed&&toggle}{fileTabs}
    {showMetadata&&<IconButton className="metadata-toggle" icon={metadata?'down':'chevron'} label={t('资产信息')} aria-expanded={metadata} onClick={()=>setMetadata(!metadata)}/>}
   </header>
   {showMetadata&&<div className="detail-metadata" hidden={!metadata}>
    <div className="detail-name"><span>{t(typeof value.Name==='string'?'名称':identityLabels[asset.type]||'资产标识')}</span>
     {typeof value.Name==='string'?field('Name'):<output>{displayName}</output>}</div>
    <div className="detail-path"><span>{t('路径')}</span><input aria-label={t('路径')} title={path} readOnly value={path}/>
     <IconButton icon={copied===path?'check':'copy'} label={t('复制路径')} onClick={()=>navigator.clipboard.writeText(path).then(()=>setCopied(path)).catch(report)}/>
     <IconButton icon="locate" label={t('在目录中定位')} onClick={()=>api.reveal(asset.path).catch(report)}/></div>
    {typeof value.Description==='string'&&<div className="detail-description"><span>{t('说明')}</span>{field('Description')}</div>}
   </div>}
   {!navigationOnly&&children}
  </div>
 </div>;
}
