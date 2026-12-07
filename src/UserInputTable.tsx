import FixedTable,{tableColumns} from './FixedTable';
import {assetFile} from './assetPaths.mjs';
import MountSlots from './MountSlots';
import {useState} from 'react';
import {t} from './i18n';
import Icon,{IconButton} from './Icon';
import HelpTip from './HelpTip';
import SelectInput from './SelectInput';
import NumericInput from './NumericInput';
import {rangeChannels,rangeError} from './rangeChannels.mjs';

export default function UserInputTable({value,onField,inputCatalog,assets,onNavigate}:any){
  const [refreshing,setRefreshing]=useState(false),[error,setError]=useState('');
  const contexts=inputCatalog?.contexts||[],context=contexts.find((c:any)=>c.name===value.IMCName),mappings=context?.error?[]:context?.mappings||[];
  const validContext=!!context&&!context.error,channels=value.Channels;
  const unknown=Object.keys(value).filter(k=>!['SchemaVersion','Name','Description','Type','IMCName','SensitivityAssets','Channels'].includes(k));
  const refresh=async()=>{setRefreshing(true);setError('');try{await window.cameraEditor.snapshot();}catch(e){setError((e as Error).message);}finally{setRefreshing(false);}};
  return <div className="user-input-editor"><div className="input-context"><label htmlFor="user-input-imc">IMCName</label><SelectInput id="user-input-imc" aria-label="IMCName" aria-invalid={!validContext} value={value.IMCName??''} title={value.IMCName} onValueChange={(next:string)=>onField(['IMCName'],next,value.IMCName)}>{!context&&<option value={value.IMCName??''}>{String(value.IMCName??'—')}</option>}{contexts.map((c:any)=><option key={c.name} value={c.name} disabled={!!c.error}>{c.name}</option>)}</SelectInput><IconButton icon="reset" label={t('刷新输入定义')} disabled={refreshing} onClick={refresh}/></div>
    {!validContext&&<p role="alert" className="range-error">{t('IMCName 不存在或定义无效：')}{String(value.IMCName??'')}</p>}
    {error&&<p role="alert" className="range-error">{error}</p>}{inputCatalog?.issues.map((i:any,index:number)=><p role="alert" className="range-error" key={index}>{i.path}: {i.message}</p>)}
    {value.SchemaVersion!==1&&<p role="alert" className="range-error">{t('用户输入资产版本必须为 1')}</p>}
    {unknown.length>0&&<p role="alert" className="range-error">{t('存在旧版或未知字段：')}{unknown.join(', ')}</p>}
    {!channels||typeof channels!=='object'||Array.isArray(channels)?<p role="alert" className="range-error">{t('通道配置无效，请修复资产后重新载入')}</p>:<>
      {Object.keys(channels).filter(k=>!rangeChannels.some(([name])=>name===k)).map(k=><p key={k} role="alert" className="range-error">{t('存在旧版或未知字段：')}{k}</p>)}
      <div className="range-table-scroll"><FixedTable columns={tableColumns.user} className="range-table channel-switch-table user-input-table"><thead><tr><th>{t('通道')}</th><th>MappingName</th><th><span className="field-label">{t('默认灵敏度')}<HelpTip label={t('默认灵敏度说明')}>{t('倍率允许正数、零和负数；负数反转方向，零不贡献增量，但不会让后面的输入源接替。')}</HelpTip></span></th></tr></thead><tbody>{rangeChannels.map(([name,label,icon])=>{
        const c=channels[name];
        if(!c||typeof c!=='object'||Array.isArray(c))return <tr key={name}><th>{t(label)}</th><td colSpan={2} role="alert" className="range-error">{t('通道配置无效，请修复资产后重新载入')}</td></tr>;
        const missing=c.Type==='Vector'?(!Array.isArray(c.MappingName)||c.MappingName.length!==3||c.MappingName.some((name:any)=>typeof name!=='string'||name!==''&&!mappings.includes(name))||c.bEnabled&&c.MappingName.every((name:string)=>!name)):typeof c.MappingName!=='string'||(c.MappingName!==''&&!mappings.includes(c.MappingName))||(c.bEnabled&&c.MappingName==='');
        const extra=Object.keys(c).filter(k=>!['Type','MappingName','DefaultSensitivity','bEnabled'].includes(k));
        return <tr key={name} data-user-channel={name} className={c.bEnabled?'':'range-disabled'}><th scope="row" title={name}><div className="range-channel"><input type="checkbox" aria-label={name+'.bEnabled'} checked={c.bEnabled===true} onChange={e=>onField(['Channels',name,'bEnabled'],e.target.checked,c.bEnabled)}/><Icon name={'channel-'+icon} size={18}/><span>{t(label)}</span></div>{extra.length>0&&<small role="alert" className="range-error">{t('存在旧版或未知字段：')}{extra.join(', ')}</small>}</th>
          <td>{c.Type==='Vector'?<span className="vector-mappings">{['X','Y','Z'].map((axis,i)=><label key={axis}><span>{axis}</span><SelectInput aria-label={name+'.MappingName.'+axis} value={c.MappingName?.[i]??''} onValueChange={(selected:string)=>{const next=[...c.MappingName];next[i]=selected;onField(['Channels',name,'MappingName'],next,c.MappingName);}}><option value="">—</option>{mappings.map((mapping:string)=><option key={mapping}>{mapping}</option>)}</SelectInput></label>)}</span>:<SelectInput aria-label={name+'.MappingName'} aria-invalid={missing} value={c.MappingName??''} title={c.MappingName} onValueChange={(next:string)=>onField(['Channels',name,'MappingName'],next,c.MappingName)}><option value="" disabled={c.bEnabled}>—</option>{c.MappingName&&!mappings.includes(c.MappingName)&&<option value={c.MappingName}>{String(c.MappingName)}</option>}{mappings.map((mapping:string)=><option key={mapping}>{mapping}</option>)}</SelectInput>}{missing&&<small role={c.bEnabled?'alert':undefined} className="range-error">{t('请选择当前 IMCName 中有效的 MappingName')}</small>}</td>
          <td><NumericInput previewParts={['Channels',name,'DefaultSensitivity']} single name={name+'.DefaultSensitivity'} value={{Value:c.DefaultSensitivity}} validate={(_n:string,n:number)=>rangeError('',n,n)} onChange={(next:any)=>onField(['Channels',name,'DefaultSensitivity'],next.Value,c.DefaultSensitivity)}/></td>
          </tr>;
      })}</tbody></FixedTable></div>
    </>}
    {Array.isArray(value.SensitivityAssets)?<MountSlots value={value.SensitivityAssets} onChange={(next:any)=>onField(['SensitivityAssets'],next,value.SensitivityAssets)} assets={assets} onNavigate={onNavigate} path="SensitivityAssets" type="Sensitivity" title={t('灵敏度资产')}/>:<p role="alert" className="range-error">{t('灵敏度挂载无效，请修复资产后重新载入')}</p>}
  </div>;
}
