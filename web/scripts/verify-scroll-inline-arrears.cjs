'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const web=process.argv[2]||path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(web,p),'utf8');
const w=read('preview/scroll-workshop.js');
const begin=w.indexOf('  function studioInlineSpec('), end=w.indexOf('  function studioFactInput(',begin);
assert(begin>=0&&end>begin);
const ctx={};ctx.window=ctx;vm.createContext(ctx);for(const p of ['preview/scroll-locale.js','preview/scroll-fields.js'])vm.runInContext(read(p),ctx);
const fields=ctx.TM.ScrollFields;
const key='military.initialTroops.0.payArrearsMonths',outside='military.initialTroops.1.payArrearsMonths';
const make=new Function('x',`
const {fields,source,t,viewTable}=x,m=6,base=()=> 'military.initialTroops.0',listPath=()=> 'military.initialTroops',groups=()=>fields.groups(source,m,base(),0),val=p=>fields.at(source,p),fiscalFieldLabels={};
${w.slice(begin,end)}
return studioInlineSpec;
`);
const doc=entry=>({military:{initialTroops:[{name:'某营',soldiers:250,...entry},{name:'他营',payArrearsMonths:9}]}});
const check=(entry,p=key,t=0,viewTable)=>make({fields,source:doc(entry),t,viewTable})(p);
const zero=check({payArrearsMonths:0}), debt=check({payArrearsMonths:6});
assert.equal(zero.row[0],key);assert.equal(zero.row[1],'欠饷月数');assert.deepEqual(Array.from(zero.row),Array.from(debt.row));
assert.equal(check({}),null);assert.equal(check({payArrearsMonths:0},outside),null);assert.equal(check({payArrearsMonths:0},key,1),null);
assert.equal(check({payArrearsMonths:{count:3}}),null);
assert.equal(check({payArrearsMonths:0,ownerFactionId:'明'},'military.initialTroops.0.ownerFactionId'),null);
assert.equal(check({payArrearsMonths:0},key,0,{describe:()=>true}),null);
for(const invalid of ['-1','1.5',''])assert.throws(()=>fields.checkedValue(0,invalid,zero.row[2],key));
assert.equal(fields.checkedValue(6,'0',zero.row[2],key),0);
assert.equal(fields.checkedValue('6','0',zero.row[2],key),'0');
assert.match(w,/return spec\?fieldHTML\(spec.row,1,spec.index\):''/);
assert.match(read('preview/scroll-fields.js'),/bounded\("payArrearsMonths","欠饷月数",0,Number.MAX_SAFE_INTEGER\)/);
console.log('PASS: 欠饷月数在军籍原位复用有界整数字段；保留零和原卷缺省，不跨部伍或涉及出饷关系。');
