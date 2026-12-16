import NumericInput from './NumericInput';
import MetadataInput from './MetadataInput';
import {parseRangeNumber} from './rangeChannels.mjs';
import {postValueIssue,sliderBounds} from './postNumbers.mjs';
import {t} from './i18n';

function valueError(channel:any,n:number){
 const issue=postValueIssue(channel,n);
 return issue?t(issue.message)+(issue.limit===undefined?'':' '+issue.limit):'';
}

// 默认值仅接受键盘输入，滚轮始终交给表格滚动。拓展通道留空表示不声明 Default。
export function PostDefaultInput({channel,value,name,onValue}:any){
 const optional=channel.mpc||value===undefined;
 return <MetadataInput name={name} inputMode="decimal" value={String(value??'')}
  placeholder={channel.mpc?t('沿用原值'):String(channel.default)}
  validate={(text:string)=>optional&&!text.trim()?'':valueError(channel,parseRangeNumber(text))}
  onChange={(text:string)=>onValue(text.trim()?parseRangeNumber(text):undefined)}/>;
}

export default function PostValueInput({channel,value,onValue,parts=['Outputs',channel.key]}:any){
 const name=parts.join('.');
 const suggested=sliderBounds(channel,channel.default);
 const validate=(_:string,n:number)=>valueError(channel,n);
 return <NumericInput single name={name} value={{Value:value}} min={channel.positive?Number.MIN_VALUE:channel.minimum}
   max={channel.maximum} step={(suggested.max-suggested.min)/20||1} validate={validate} previewParts={parts}
   onChange={(next:any)=>onValue(next.Value,value)}/>;
}
