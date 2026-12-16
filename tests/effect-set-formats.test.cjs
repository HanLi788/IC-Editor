const {test}=require('node:test');
const assert=require('node:assert/strict');
const {domainFormat:domain,rangeFormat:range,plotParts,changePlotBounds}=require('../src/effectSetFormats.mjs');
const {parseEffectSet}=require('../src/effectSets.mjs');
const keys=(format,text)=>format.options(format.read(text),0).map(entry=>entry.key);

test('set controls keep original order, signs, precision and mixed union delimiters',()=>{
 const text='[-0.02,1e2) or {9,-1,+3.000} ∪ (5,10]';
 const terms=domain.read(text);
 assert.equal(domain.write(terms),text);
 assert.deepEqual(terms[1].values,['9','-1','+3.000']);
 assert.equal(domain.paste('  '+text+'  '),text);
 for(const kind of ['[]','[)','(]','()']){
  const next=domain.apply(terms,0,1,kind);
  assert.equal(domain.write(next.terms),kind[0]+'-0.02,1e2'+kind[1]+' or {9,-1,+3.000} ∪ (5,10]');
  assert.deepEqual(next.terms[0].values,['-0.02','1e2']);
 }
 assert.equal(domain.write(terms),text);
});

test('partial numeric keystrokes cannot edit punctuation, and complete paste is validated',()=>{
 for(const value of ['','-','+.','.5','-.1','1e','1E-','-3E+6'])assert.ok(domain.accepts(value),value);
 for(const value of ['1,2','[0,3]','a','∪','or','{','3]','0x1','1.2.3'])assert.equal(domain.accepts(value),false,value);
 for(const value of ['[3,1]','(2,2]','[a,b]','{1,,2}','[1,2] ∪ ','[0,Infinity]','[0,1e500]'])assert.throws(()=>domain.paste(value));
 assert.equal(domain.validate('[,]'),'端点必须是有限十进制数字');
 assert.equal(domain.validate('[0,0]'),'');
});

test('output menu restricts choices and accepts only singletons or closed intervals on paste',()=>{
 assert.deepEqual(keys(range,'[0,1]'),['[]','point']);
 assert.deepEqual(keys(range,'{4}'),['[]','point']);
 for(const value of ['[1,2)','(1,2]','(1,2)','{1,2}','[1,2] ∪ [2,3]'])assert.throws(()=>range.paste(value));
 for(const value of ['{5}','[1,2]','[-3,-3]'])assert.equal(range.paste(value),value);
 assert.equal(range.write(range.read('[1,2] or [2,3]')),'[1,3]');
 assert.equal(range.write(range.apply(range.read('[1,2]'),0,1,'point').terms),'{1}');
});

test('append, edit and remove only the selected set or element',()=>{
 let {terms,index,slot}=domain.apply(domain.read('[0,1]'),0,0,'union');
 assert.deepEqual([index,slot],[1,0]);
 assert.equal(domain.write(terms),'[0,1] ∪ [,]');
 terms=domain.apply(terms,1,0,'points').terms;
 assert.deepEqual(terms[1].values,['','','']);
 terms[1].values=['3','5','9'];
 const added=domain.apply(terms,1,2,'addPoint');
 assert.equal(added.slot,3);
 added.terms[1].values[3]='14';
 terms=domain.apply(added.terms,1,1,'removePoint').terms;
 assert.equal(domain.write(terms),'[0,1] ∪ {3,9,14}');
 assert.equal(domain.write(domain.apply(terms,1,1,'remove').terms),'[0,1]');
 assert.equal(domain.write(domain.apply(terms,0,0,'remove').terms),'{3,9,14}');
 const full='{'+Array.from({length:256},(_,i)=>i).join(',')+'}';
 const options=domain.options(domain.read(full),0);
 assert.ok(options.find(action=>action.key==='union').disabled);
 assert.ok(options.find(action=>action.key==='addPoint').disabled);
 assert.throws(()=>domain.paste(full+' ∪ {8}'));
});

test('plot handles update source elements without sorting or expanding discrete sets',()=>{
 const source='{3,1,2} or (5,9.0] ∪ {13}';
 const parts=plotParts(source);
 assert.deepEqual(parts.map(p=>p.min),[3,1,2,5,13]);
 assert.equal(changePlotBounds(source,parts[1],0.5,1),'{3,0.5,2} or (5,9.0] ∪ {13}');
 const changed=changePlotBounds(source,parts[3],6,9);
 assert.equal(changed,'{3,1,2} or (6,9.0] ∪ {13}');
 assert.equal(parseEffectSet(changed).parts[3].left,false);
 assert.deepEqual(plotParts('[0,]'),[]);
});
