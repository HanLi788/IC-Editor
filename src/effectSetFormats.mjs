import {parseEffectSet} from './effectSets.mjs';

// Keep source order, decimal literals and union spelling. parseEffectSet sorts
// and merges the same data for evaluation, which is unsuitable for editing.
const partial=/^[+-]?(?:(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d*)?|\.)?$/;
const empty=()=>({left:'[',right:']',values:['',''],join:''});
function readTerms(text){
 const pieces=text.split(/(∪|\bor\b)/);
 if(pieces.length>511||text.length>8192)return null;
 const terms=[];
 for(let i=0;i<pieces.length;i+=2){
  const raw=pieces[i].trim(),left=raw[0],right=raw.at(-1);
  const values=raw.slice(1,-1).split(',').map(s=>s.trim());
  if(!(left==='{'&&right==='}'||['[','('].includes(left)&&[']',')'].includes(right)&&values.length===2)||
     values.length>256||!values.every(n=>partial.test(n)))return null;
  terms.push({left,right,values,join:pieces[i-1]??''});
 }
 return terms;
}
function write(terms){
 return terms.map(({left,right,values,join},i)=>(i?' '+(join||'∪')+' ':'')+left+values.join(',')+right).join('');
}

const presets=[
 ['[]','[a, b]','闭区间'],['[)','[a, b)','左闭右开'],['(]','(a, b]','左开右闭'],['()','(a, b)','开区间'],
 ['point','{a}','单点'],['points','{a, b, c, …}','离散集合']
];
const count=terms=>terms.reduce((n,t)=>n+(t.left==='{'?t.values.length:1),0);
function options(terms,index,output){
 const {left,right,values}=terms[index];
 const kind=left==='{'?(values.length===1?'point':'points'):left+right;
 const total=count(terms);
 const actions=presets.filter(([key])=>!output||key==='[]'||key==='point').map(([key,sample,label])=>({
  key,sample,label,selected:key===kind,disabled:key==='points'&&kind!=='points'&&total+2>256
 }));
 if(!output){
  actions.push({key:'union',sample:'∪',label:'追加并集',disabled:total>=256});
  if(terms.length>1)actions.push({key:'remove',sample:'−',label:'移除当前集合'});
  if(left==='{'){
   actions.push({key:'addPoint',sample:'+',label:'添加元素',disabled:total>=256});
   if(values.length>1)actions.push({key:'removePoint',sample:'−',label:'移除当前元素'});
  }
 }
 return actions;
}
function apply(terms,index,slot,key){
 const next=terms.slice(),term={...terms[index],values:terms[index].values.slice()};
 next[index]=term;
 let focus=0;
 if(key==='union'){
  index=next.length;
  next.push({...empty(),join:'∪'});
 }else if(key==='remove'){
  next.splice(index,1);index=Math.min(index,next.length-1);
 }else if(key==='addPoint'){
  focus=term.values.length;term.values.push('');
 }else if(key==='removePoint'){
  term.values.splice(slot,1);focus=Math.min(slot,term.values.length-1);
 }else if(key==='point'||key==='points'){
  term.left='{';term.right='}';
  if(key==='point')term.values=[term.values[0]];
  else if(term.values.length<2||terms[index].left!=='{'){
   while(term.values.length<3)term.values.push('');
  }
 }else{
  [term.left,term.right]=key;
  term.values=[term.values[0],term.values[1]??''];
  focus=Math.min(slot,1);
 }
 const blank=next[index].values.indexOf('');
 return {terms:next,index,slot:blank<0?focus:blank};
}

function createFormat(output){
 return {
  separator:'∪',delimiter:',',accepts:text=>partial.test(text),write,apply,
  read(text){
   const terms=readTerms(text);
   if(!terms)return [empty()];
   if(output&&!outputShape(terms)){
    // An old, valid union can describe a single closed output interval.
    try{
     const {min,max}=parseEffectSet(text,true);
     return [{...empty(),values:[String(min),String(max)]}];
    }catch{return [empty()];}
   }
   return terms;
  },
  validate(text){
   try{parseEffectSet(text,output);return '';}catch(error){return error.message;}
  },
  paste(text){
   parseEffectSet(text,output);
   const terms=readTerms(text);
   if(!terms)throw Error('集合表达式无效');
   if(output&&!outputShape(terms))throw Error('值域须为有限闭区间或单点');
   return text.trim();
  },
  options:(terms,index)=>options(terms,index,output)
 };
}
function outputShape(terms){
 const [{left,right,values}]=terms;
 return terms.length===1&&(left==='['&&right===']'||left==='{'&&values.length===1);
}
export const domainFormat=createFormat(false);
export const rangeFormat=createFormat(true);

// Associate graph handles with source terms without flattening point sets.
export function plotParts(text){
 if(domainFormat.validate(text))return [];
 return domainFormat.read(text).flatMap(({left,right,values},term)=>left==='{'?
  values.map((n,slot)=>({term,slot,min:Number(n),max:Number(n),left:true,right:true})):
  [{term,slot:-1,min:Number(values[0]),max:Number(values[1]),left:left==='[',right:right===']'}]);
}
export function changePlotBounds(text,part,min,max){
 const terms=domainFormat.read(text),term=terms[part.term];
 if(part.slot>=0&&term.values.length>1){
  // Dragging either handle moves this point within its own discrete set.
  term.values[part.slot]=String(min===part.min?max:min);
 }else if(part.slot>=0&&min!==max){
  terms[part.term]={...empty(),join:term.join,values:[String(min),String(max)]};
 }else if(part.slot>=0){
  term.values[0]=String(min);
 }else{
  if(min!==part.min)term.values[0]=String(min);
  if(max!==part.max)term.values[1]=String(max);
 }
 return write(terms);
}
