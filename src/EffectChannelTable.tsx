import FixedTable,{tableColumns} from './FixedTable';
import {t} from './i18n';
import Icon from './Icon';
import HelpTip from './HelpTip';
import ValueReferenceInput from './ValueReferenceInput';
import {assetFile} from './assetPaths.mjs';
import CurveAssetField from './CurveAssetField';
import {EffectSetField,EffectOutput} from './EffectFields';

// Each checked row owns one output mapping in the effect asset.
export default function EffectChannelTable({rows,title,domain,assets,onNavigate,onOutput,onRange,onReference,onWrite}:any){
 return <div className="range-table-scroll"><FixedTable columns={tableColumns.effect} className="range-table effect-channels" aria-label={title}><thead><tr>
  <th className="effect-write" scope="col">{t('是否写入')}</th><th scope="col">{t('通道')}</th><th scope="col">{t('参考系')}</th><th scope="col"><span className="field-label">{t('值域')}<HelpTip label={t('值域')+' '+t('说明')}>{t('效果增量只作用于本帧目标。单点值域可省略曲线。')}</HelpTip></span></th><th scope="col">{t('映射曲线')}</th>
 </tr></thead><tbody>{rows.map(({name,label,icon,written,value:v,unknown,component}:any)=><tr key={name} data-effect-channel={name} data-written={written}>
  <td className="effect-write"><input type="checkbox" aria-label={'Outputs.'+name+'.Write'} title={t('是否写入')} checked={written} onChange={e=>onWrite(name,e.target.checked)}/></td>
  <th scope="row"><div className="range-channel" title={name}><Icon name={icon} size={18}/><span>{label}</span></div>{unknown&&<small role="alert" className="range-error">{t('未知效果通道')}</small>}</th>
  <td className="effect-reference">{component?<ValueReferenceInput name={'Outputs.'+name} value={v?.Reference??'World'} kind="Vector" disabled={!written} onChange={(reference:string)=>onReference(name,reference)}/>: '——'}</td>
  {!written?<>
   <td><input aria-label={'Outputs.'+name+'.Range'} value={v?.Range??''} disabled/></td>
   <td className="inactive-effect-curve"><CurveAssetField value={assetFile(v?.Curve,assets)} assets={assets} label={'Outputs.'+name+'.Curve'} onNavigate={onNavigate}/></td>
  </>:v&&typeof v==='object'&&!Array.isArray(v)?<><td><EffectSetField path={'Outputs.'+name+'.Range'} value={v.Range} domain={domain} onChange={(range:string)=>onRange(name,range)}/></td><td><EffectOutput hideRange compactRemove hasReference={!!component} path={'Outputs.'+name} value={v} domain={domain} assets={assets} onNavigate={onNavigate} onChange={(next:any)=>onOutput(name,()=>next)}/></td></>:<td colSpan={2} role="alert">{t('通道配置无效，请修复资产后重新载入')}</td>}
 </tr>)}</tbody></FixedTable></div>;
}
