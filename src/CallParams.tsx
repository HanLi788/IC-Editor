import {namedSource} from '../electron/effect-params.mjs';
import ParameterInputBox from './ParameterInputBox';

export default function CallParams({value,method,onChange}:any){
 const params=namedSource({Interface:method,Params:value}).Params;
 return <ParameterInputBox key={method} value={params} method={method} onChange={onChange}/>;
}
