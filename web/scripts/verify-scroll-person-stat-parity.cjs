'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const web=process.argv[2]||path.resolve(__dirname,'..');
const c={};c.window=c;vm.createContext(c);
for(const f of ['scroll-locale.js','scroll-fields.js'])vm.runInContext(fs.readFileSync(path.join(web,'preview',f),'utf8'),c);
const F=c.TM.ScrollFields;
const person={name:'人物',intelligence:43.5,benevolence:90,military:0,wuchang:{ren:13,custom:77}};
const s={characters:[person]};
const book=JSON.stringify(s);
const [title,fields,help]=F.groups(s,1,'characters.0',0).find(([label])=>label==='才具、五常与心性');
assert.match(help,/仁厚与五常的仁分别记载/);
assert.deepEqual(Array.from(fields,r=>r[0].slice('characters.0.'.length)),[
  'intelligence','valor','military','administration','management','diplomacy','charisma','benevolence',
  'wuchang.ren','wuchang.yi','wuchang.li','wuchang.zhi','wuchang.xin','loyalty','ambition','integrity'
]);
assert.deepEqual(Array.from(fields.filter(x=>x[4]),x=>x[4]),['八维才具','五常心性','其他心性']);
for(const r of fields) assert.deepEqual(Array.from(r[2]),[0,100]);
assert.equal(F.at(s,fields[2][0]),0);
assert.equal(F.at(s,fields[3][0]),undefined);
assert.equal(F.at(s,fields[7][0]),90);
assert.equal(F.at(s,fields[8][0]),13);
assert.equal(F.checkedValue(43.5,'44.5',fields[0][2],fields[0][0]),44.5);
assert.equal(JSON.stringify(s),book);
console.log('PASS: 八维次序与正式列传一致，五常/心性分别填写；数值路径、缺省和精度均未改变。');
