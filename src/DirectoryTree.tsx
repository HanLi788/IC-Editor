import {useEffect,useRef,useState} from 'react';
import {directoryBreadcrumbs,directoryLabel,directoryParent} from './assetPaths.mjs';
import {t} from './i18n';
import Icon from './Icon';

type DirectoryTreeProps={
 directories:string[];
 roots:string[];
 assetCount:number;
 dir:string;
 locate:{path:string}|null;
 expanded:string[];
 onExpand:(next:string[])=>void;
 onSelect:(path:string)=>void;
};

export default function DirectoryTree({directories,roots,assetCount,dir,locate,expanded,onExpand,onSelect}:DirectoryTreeProps){
 const [search,setSearch]=useState('');
 const treeRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(locate)setSearch('');},[locate]);
 useEffect(()=>{
  if(locate&&!search)treeRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({block:'nearest'});
 },[locate,search]);

 const toggle=(path:string)=>onExpand(expanded.includes(path)?expanded.filter(item=>item!==path):[...expanded,path]);
 const row=(path:string,depth:number)=>{
  const children=directories.filter(directory=>directoryParent(directory)===path).sort();
  const open=expanded.includes(path);
  return <div key={path} role="treeitem" aria-expanded={children.length?open:undefined} aria-selected={dir===path}>
   <div className={'folder-row '+(dir===path?'selected':'')} style={{paddingLeft:10+depth*15}}>
    <button className="folder-toggle" aria-label={t(open?'收起目录 ':'展开目录 ')+path} disabled={!children.length} onClick={()=>toggle(path)}>
     {children.length>0&&<Icon name={open?'down':'chevron'} size={12}/>}
    </button>
    <button className="folder-name" data-folder-path={path} title={path} onClick={()=>onSelect(path)} onDoubleClick={()=>toggle(path)}>
     <Icon name={open&&children.length?'folderOpen':'folder'} size={16}/><span>{t(directoryLabel(path))}</span>
    </button>
   </div>
   {open&&children.length>0&&<div role="group">{children.map(child=>row(child,depth+1))}</div>}
  </div>;
 };
 const query=search.trim().toLowerCase();
 const matches=query?directories.filter(path=>path.toLowerCase().includes(query)||t(directoryLabel(path)).toLowerCase().includes(query)):[];

 return <aside className="directory-panel folder-directory" onContextMenu={event=>event.preventDefault()}>
  <div className="panel-heading">{t('资产目录')}<button aria-label={t('全部收起')} onClick={()=>onExpand([])}><Icon name="up" size={14}/></button></div>
  <input className="tree-search" aria-label={t('搜索文件夹')} placeholder={t('搜索文件夹…')} value={search} onChange={event=>setSearch(event.target.value)}/>
  <div ref={treeRef} className="tree-scroll" role="tree" aria-label={t('文件夹')}>
   {query?matches.map(path=><button className="folder-search-result" key={path} onClick={()=>{onSelect(path);setSearch('');}} title={path}>
    <Icon name="folder"/>{directoryBreadcrumbs(path).map(({label})=>t(label)).slice(1).join('/')||t(directoryLabel(path))}
   </button>):roots.filter(root=>directories.includes(root)).map(root=>row(root,0))}
  </div>
  <div className="directory-footer">{t('文件夹导航')} · {assetCount} {t('个资产')}</div>
 </aside>;
}
