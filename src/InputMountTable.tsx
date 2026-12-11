import {useLayoutEffect,useRef,useState} from 'react';
import {canMountMapping,imcMappingDirectory} from '../electron/input-paths.mjs';
import {useEditorApi} from './EditorApi';
import {flushDocumentEdits} from './documentEdits.mjs';
import {flushRangeEdits} from './rangeDrafts';
import AssetPicker from './AssetPicker';
import AssetSlot from './AssetSlot';
import CheckboxInput from './CheckboxInput';
import FieldDialog from './FieldDialog';
import FixedTable from './FixedTable';
import {IconButton} from './Icon';
import KeySequencePicker,{formatKeySequence,splitBinding,type SequenceSide} from './KeySequencePicker';
import {useShelfLaunch} from './DialogShelf';
import MetadataInput from './MetadataInput';
import NumericInput from './NumericInput';
import {assetReference,documentId} from './assetPaths.mjs';
import {t} from './i18n';

export default function InputMountTable({path,assetType,value,assets,onNavigate,onField,onLinkedField,onDuplicateMapping,onLocate,inputCatalog,inputLive}:any){
 const root=assetType==='InputSystem', field=root?'IMCs':'Mappings', type=root?'IMC':'Mapping';
 const api=useEditorApi();
 const launch=useShelfLaunch();
 const [importError,setImportError]=useState('');
 async function importMapping(){
  try{
   setImportError('');
   await flushRangeEdits(path);
   await flushDocumentEdits(path);
   const result=await api.mutate({kind:'import-mapping',type:'Mapping',mappingMount:{ownerPath:path}});
   if(result.path)setPicker(false);
  }catch(error){setImportError(error.message);}
 }
 const map=value[field], entries=Object.entries(map), byId=new Map<string,any>(assets.map(a=>[a.documentId,a]));
 const [picker,setPicker]=useState(false),[copying,setCopying]=useState(false);
 const [rename,setRename]=useState<{name:string,text:string}|null>(null);
 const [binding,setBinding]=useState<{side:SequenceSide,asset:any,value:string}|null>(null);
 const lastOrder=useRef<string[]>([]),pendingPriority=useRef(''),table=useRef<HTMLDivElement>(null);
 const order=new Map(lastOrder.current.map((name,i)=>[name,i]));
 const rows=entries.map(([name,ref])=>({name,ref,asset:byId.get(documentId(ref))}));
 if(root)rows.sort((a,b)=>(b.asset?.data?.IMCPriority??-Infinity)-(a.asset?.data?.IMCPriority??-Infinity)||
  (order.get(a.name)??Infinity)-(order.get(b.name)??Infinity));
 useLayoutEffect(()=>{
  const next=rows.map(r=>r.name),name=pendingPriority.current;
  if(name&&lastOrder.current.indexOf(name)!==next.indexOf(name)){
   const row=Array.from(table.current?.querySelectorAll<HTMLTableRowElement>('tr[data-mount-name]')||[]).find(el=>el.getAttribute('data-mount-name')===name);
   for(const cell of Array.from(row?.cells||[]))cell.animate([{backgroundColor:'var(--warning-surface)'},{}],{duration:1100});
   pendingPriority.current='';
  }
  lastOrder.current=next;
 });
 const used=new Set(assets.filter(a=>a.type===assetType).flatMap(a=>Object.values(a.data?.[field]||{}).map(documentId)));
 const available=assets.filter(a=>a.type===type&&!used.has(a.documentId)&&(root||canMountMapping(path,a.path)));
 const update=(items:any[])=>onField([field],Object.fromEntries(items),map);
 const remove=(name:string)=>update(entries.filter(([key])=>key!==name));
 const duplicate=async(name:string,sourcePath:string)=>{
  setCopying(true);
  try{await onDuplicateMapping(name,sourcePath);}finally{setCopying(false);}
 };
 const renameError=rename&&(!rename.text.trim()||(!root&&rename.text.includes('.'))?'名称无效':rename.text!==rename.name&&Object.hasOwn(map,rename.text)?'名称已存在':'');
 const write=(asset:any,key:string,next:any,base=key.split('.').reduce((v,k)=>v[k],asset.data))=>onLinkedField(asset.path,key.split('.'),next,base);
 const number=(asset:any,name:string,key:string,integer=false)=><NumericInput integer={integer} single name={name+'.'+key} value={{Value:key.split('.').reduce((v,k)=>v[k],asset.data)}}
  validate={(_:string,v:number)=>!Number.isFinite(v)?'请输入有限数值':integer&&!Number.isSafeInteger(v)?'请输入整数':''}
  onChange={(next:any)=>{if(root)pendingPriority.current=name;return write(asset,key,next.Value);}}/>;
 const check=(asset:any,name:string,key:string)=><CheckboxInput aria-label={name+'.'+key} value={key.split('.').reduce((v,k)=>v[k],asset.data)} onValueChange={(v:boolean)=>write(asset,key,v)}/>;
 const sequence=(asset:any,name:string)=>{
  const parsed=splitBinding(asset.data.KeyName);
  if(!parsed)return <span title={asset.data.KeyName}>{asset.data.KeyName||'—'}</span>;
  const secondary=formatKeySequence(parsed.secondary),primary=formatKeySequence(parsed.primary,parsed.axes);
  const edit=(side:SequenceSide,title:string)=><IconButton label={name+' '+t(title)} title={t(title)} icon="edit"
   onClick={()=>{
    const value=asset.data.KeyName;
    if(launch)launch({id:asset.path+':'+side,kind:'sequence',title:name+' '+t(title),asset:asset.path,
     render:close=><KeySequencePicker side={side} value={value} catalog={inputCatalog} onClose={close}
      onChange={next=>write(asset,'KeyName',next,value)}/>});
    else setBinding({side,asset,value});
   }}/>;
  return <div className="sequence-cell">
   {edit('secondary','编辑副序列')}
   <span className="sequence-text" title={secondary}>{secondary}</span>
   <span className="sequence-plus">+</span>
   <span className="sequence-text" title={primary}>{primary}</span>
   {edit('primary','编辑主序列')}
  </div>;
 };
 return <section className="input-grid" data-detail-section={t(root?'已挂载的输入上下文':'映射通道')} ref={table}><div className="input-grid-heading"><h3>{t(root?'输入上下文':'映射通道')}</h3>{!inputLive&&<button disabled={copying} onClick={()=>setPicker(true)}>{t(root?'＋ 挂载上下文':'＋ 挂载映射')}</button>}</div>
  <div className="range-table-scroll"><FixedTable columns={root?[228,128,145]:[200,335,228,128,inputLive?60:96]} className={'range-table input-mount-table '+(root?'context-table':'channel-table')}>
   <thead><tr>{root?<><th>{t('IMC 资产')}</th><th aria-sort="descending">{t('优先级')} ↓</th><th>{t('清除时保持激活')}</th></>:
    ['映射资产','按键绑定','描述','优先级','操作'].map(label=><th key={label}>{t(label)}</th>)}</tr></thead>
   <tbody>{rows.map(({name,ref,asset})=>{
    const base=asset?.path.split('/').pop().replace(/\.[^.]+$/,'');
    const mount=<AssetSlot compact hideExtension type={type} label={'Rows.'+name} value={ref} assets={assets} choices={asset?[asset,...available]:available}
     mappingMount={root?undefined:{ownerPath:path,alias:name,expectedId:documentId(ref)}}
     referenceWarning={root?undefined:!asset?t('找不到映射资产')+' · '+documentId(ref):!canMountMapping(path,asset.path)?t('映射目录不匹配')+' · '+imcMappingDirectory(path):undefined}
     subtitle={name!==base?t('挂载名')+' · '+name:undefined} onNavigate={onNavigate}
     {...!inputLive&&{onRename:()=>setRename({name,text:name}),onRemove:()=>remove(name),
       onChange:(next:any)=>update(entries.map(([k,v])=>[k,k===name?next:v]))}}/>;
    return <tr key={name} data-mount-name={name}><td>{mount}</td>
     {!asset?.data?<td colSpan={root?2:3}>{t('资产数据无效，请修复文件后重新载入。')}</td>:root?<><td>{inputLive?asset.data.IMCPriority:number(asset,name,'IMCPriority',true)}</td><td>{inputLive?<input type="checkbox" checked={asset.data.bKeepActiveOnClear} disabled/>:check(asset,name,'bKeepActiveOnClear')}</td></>:<>
      <td>{sequence(asset,name)}</td>
      <td><MetadataInput inline name={name+' '+t('描述')} value={asset.data.Description}
       validate={(text:string)=>text.trim()?'':'描述不能为空'}
       onChange={(text:string)=>write(asset,'Description',text)}/></td>
      <td>{number(asset,name,'MappingPriority',true)}</td></>}
     {!root&&<td><div className="row-mount-actions">
      {!inputLive&&<IconButton label={t('复制到下一行')+' '+name} title={t('复制到下一行')} icon="copy" disabled={copying||!asset?.data} onClick={()=>duplicate(name,asset.path)}/>}
      <IconButton label={t('在内容浏览器中定位')+' '+name} title={t('在内容浏览器中定位')} icon="locate" disabled={!asset} onClick={()=>onLocate(asset.path)}/>
      {!inputLive&&<IconButton label={t('移除')+' '+name} title={t('移除挂载')} icon="unlink" disabled={copying} onClick={()=>remove(name)}/>}
     </div></td>}</tr>;
   })}</tbody>
  </FixedTable></div>
  {picker&&<AssetPicker type={type} mountedPaths={rows.map(row=>row.asset?.path)} mount={root?undefined:{ownerPath:path}} choices={available} onClose={()=>setPicker(false)} onChoose={async(file:string)=>{
   const base=file.split('/').pop()!.replace(/\.[^.]+$/,'').replaceAll('.','_');let name=base;
   for(let n=2;Object.hasOwn(map,name);n++)name=base+'_'+n;
   if(await update([...entries,[name,assetReference(file,assets)]])!==undefined)setPicker(false);
  }}>{!root&&<><button onClick={importMapping}>{t('挂载未登记的映射文件…')}</button>{importError&&<p role="alert">{importError}</p>}</>}</AssetPicker>}
  {rename&&<FieldDialog label={t('重命名挂载')} error={renameError&&t(renameError)} onCancel={()=>setRename(null)} onConfirm={async()=>{
   if(!renameError&&await update(entries.map(([k,v])=>[k===rename.name?rename.text:k,v]))!==undefined)setRename(null);
  }}><input aria-label={t('挂载名')} value={rename.text} onChange={e=>setRename({...rename,text:e.target.value})}/></FieldDialog>}
  {binding&&<KeySequencePicker side={binding.side} value={binding.value} catalog={inputCatalog} onClose={()=>setBinding(null)} onChange={(v:string)=>write(binding.asset,'KeyName',v,binding.value)}/>}
 </section>;
}
