const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseTuning,sliderRange,snapSlider}=require('../src/adjustmentRange.mjs');

const free={min:-Infinity,max:Infinity,step:1};
const duration={min:0,max:Infinity,step:0.01};
const blank={min:'',max:'',step:''};

test('empty settings inherit the control limits and invalid preferences are rejected',()=>{
 assert.deepEqual(parseTuning(blank,duration),{});
 assert.deepEqual(parseTuning({min:'0',max:'0.6',step:'0.02'},duration),{min:0,max:0.6,step:0.02});
 assert.throws(()=>parseTuning({...blank,min:'-1'},duration),/合法范围/);
 assert.throws(()=>parseTuning({...blank,step:'0'},free),/大于零/);
 assert.throws(()=>parseTuning({...blank,min:'3',max:'1'},free),/最小值/);
 assert.throws(()=>parseTuning({...blank,step:'1.5'},free,true),/整数/);
 assert.throws(()=>parseTuning({...blank,max:'Infinity'},free),/有限/);
});

test('unbounded sliders keep finite endpoints while dragging and retain sub-step positive values',()=>{
 assert.deepEqual(sliderRange('0.2',duration,{},{},['0.42']),{min:0,max:1.2,step:0.01});
 assert.deepEqual(sliderRange('5',free,{},{},['20']),{min:-95,max:105,step:1});
 assert.deepEqual(sliderRange('0.1',{...free,min:Number.MIN_VALUE},{},{},['0.1']),{min:0.1,max:100.1,step:1});
 assert.deepEqual(sliderRange('0.32',duration,{min:0.18,max:0.25,step:0.02},{},['0.32']),{min:0.18,max:0.25,step:0.02});
});

test('the slider reaches both endpoints even with a short final step',()=>{
 const limits={min:0.18,max:0.25,step:0.02};
 assert.equal(snapSlider(0.18,limits),0.18);
 assert.equal(snapSlider(0.241,limits),0.24);
 assert.equal(snapSlider(0.249,limits),0.25);
 assert.equal(snapSlider(0.25,limits),0.25);
 assert.equal(snapSlider(0.22,{...limits,step:1}),0.25);
 assert.equal(snapSlider(0.297,{min:-1,max:2,step:0.1}),0.3);
});

test('paired and vector bounds follow the other component in the open panel',()=>{
 const tuning={min:-10,max:30},left={upperIndex:3},right={lowerIndex:0};
 const values=['-5','0','0','10','0','0'];
 assert.equal(sliderRange('-5',free,tuning,left,values).max,10);
 values[3]='22';
 assert.equal(sliderRange('-5',free,tuning,left,values).max,22);
 values[0]='12';
 assert.equal(sliderRange('10',free,tuning,right,values).min,12);
 assert.equal(sliderRange('10',free,{max:5},right,values),null);
});
