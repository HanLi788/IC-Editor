import NumericInput from './NumericInput';
import {postValueIssue,sliderBounds} from './postNumbers.mjs';
import {t} from './i18n';

export default function PostValueInput({channel,value,onValue}:any){
 const name='Outputs.'+channel.name;
 const suggested=sliderBounds(channel,channel.default);
 function validate(_:string,n:number){
  const issue=postValueIssue(channel,n);
  return issue?t(issue.message)+(issue.limit===undefined?'':' '+issue.limit):'';
 }
 return <NumericInput single name={name} value={{Value:value}} min={channel.positive?Number.MIN_VALUE:channel.minimum}
   max={channel.maximum} step={(suggested.max-suggested.min)/20||1} validate={validate} previewParts={['Outputs',channel.name]}
   onChange={(next:any)=>onValue(next.Value,value)}/>;
}
