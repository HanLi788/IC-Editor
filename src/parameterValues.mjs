import {parseNumber} from './numericText.mjs';

const numeric=/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const incomplete=/^[+-]?(?:\.?|\d+\.?\d*[eE][+-]?|\.\d+[eE][+-]?)$/;
export function parseParameter(text){
 const raw=text.trim();
 if(raw.startsWith('"')){
  try{const value=JSON.parse(raw);if(typeof value==='string')return value;}catch{}
  throw Error('请用成对的双引号包围文本');
 }
 if(raw==='true'||raw==='false')return raw==='true';
 if(numeric.test(raw))return parseNumber(raw);
 if(raw&&(incomplete.test(raw)||/^[+-]?(?:Infinity|NaN)$/.test(raw)))throw Error('请输入完整的有限数值');
 return text;
}
export function parameterText(value){
 if(typeof value!=='string')return String(value);
 if(value&&value.trim()===value&&!/[\n\r\t"]/.test(value)){
  try{if(parseParameter(value)===value)return value;}catch{}
 }
 return JSON.stringify(value);
}
export function reorderParameters(items,from,to){
 const result=items.slice();
 if(from>=0&&from<items.length&&to>=0&&to<items.length)result.splice(to,0,...result.splice(from,1));
 return result;
}
