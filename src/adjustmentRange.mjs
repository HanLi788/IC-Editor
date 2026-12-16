import {parseNumber,stepNumber} from './numericText.mjs';

export function parseTuning(draft,defaults,integer){
 const tuning={};
 for(const key of ['min','max','step']){
  if(!draft[key].trim())continue;
  const number=parseNumber(draft[key]);
  if(integer&&!Number.isSafeInteger(number))throw Error('请输入整数');
  if(key==='step'&&number<=0)throw Error('每格步长必须大于零');
  if(key!=='step'&&(number<defaults.min||number>defaults.max))throw Error('滚轮上下限必须在参数的合法范围内');
  tuning[key]=number;
 }
 if((tuning.min??defaults.min)>(tuning.max??defaults.max))throw Error('最小值不能大于最大值');
 return tuning;
}

// Native range inputs round a non-aligned maximum down. Include the last, shorter
// interval when snapping a drag so both declared endpoints remain reachable.
export function snapSlider(value,{min,max,step}){
 if(value<=min||min===max)return min;
 if(value>=max)return max;
 const tick=Math.floor((value-min)/step);
 if(!Number.isSafeInteger(tick))return value;
 const point=i=>{
  const delta=i*step;
  if(!Number.isFinite(delta))return max;
  const n=Number(stepNumber(String(min),Number.isInteger(delta)?delta:Number(delta.toPrecision(15))));
  return Math.max(min,Math.min(max,n));
 };
 const lower=point(tick),upper=point(tick+1);
 return value-lower<upper-value?lower:upper;
}

// 无界字段需要有限的滑动区间。以打开时的值计算，避免拖动时滑条不断伸缩。
export function sliderRange(initial,defaults,tuning,field,values){
 const step=tuning.step??defaults.step;
 const current=Number(initial);
 const center=Number.isFinite(current)?current:0;
 const lower=field.lowerIndex===undefined?-Infinity:Number(values[field.lowerIndex]);
 const upper=field.upperIndex===undefined?Infinity:Number(values[field.upperIndex]);
 let min=Math.max(tuning.min??defaults.min,field.min??-Infinity,lower);
 let max=Math.min(tuning.max??defaults.max,field.max??Infinity,upper);
 if(Number.isNaN(min)||Number.isNaN(max)||min>max)return null;
 const span=Math.max(step*100,Math.abs(center)*0.5);
 // Only round generated endpoints. User limits and strict engine limits stay exact.
 const clean=value=>Number(value.toPrecision(14));
 if(!Number.isFinite(min))min=clean(Math.min(center,Number.isFinite(max)?max:center)-span);
 if(!Number.isFinite(max))max=clean(Math.max(center,min)+span);
 if(min===Number.MIN_VALUE)min=Math.min(max,step,center>0?center:step);
 if(!Number.isFinite(min)||!Number.isFinite(max)||!Number.isFinite(max-min))return null;
 return {min,max,step};
}
