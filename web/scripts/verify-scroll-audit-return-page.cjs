'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const s=fs.readFileSync(path.join(process.argv[2]||path.resolve(__dirname,'..'),'preview','scroll-workshop.js'),'utf8');
const start=s.indexOf('  function auditRowKey('),end=s.indexOf('  function canPlanCheck(',start);assert(start>=0&&end>start);
const nodes={}, trail=[];let focus,html;
nodes['#auditSearch']={value:'甲',focus:()=>focus='search'};
nodes['#auditLevel']={value:'identity'};
nodes['#auditResults']={set innerHTML(v){html=v}};
const make=new Function('x',`
const {$,$$,trail,locate}=x,doc='vol',dict=[['甲章']],btn=(id)=>id,E=String;
let auditSheet; ${s.slice(start,end)}
return {load:rows=>auditSheet={rows,limit:60},auditResults,activateAuditRow};
`);
const link=make({$:s=>nodes[s],$$:()=>[...html.matchAll(/auditHit:([0-9]+)/g)].map(m=>({focus:()=>focus=Number(m[1]),scrollIntoView:()=>{}})),trail,locate:()=>{}});
const makeRow=i=>({m:0,path:'people.'+i,title:'甲'+i,kind:'人物',label:'家属',level:'identity',messages:['原编号']});
const rows=Array.from({length:130},(_,i)=>makeRow(i));
link.load(rows);link.auditResults();link.auditResults(true);link.activateAuditRow(rows[89]);const saved=trail[0].audit;
assert.equal(saved.limit,120);assert.equal(saved.query,'甲');assert.equal(saved.level,'identity');
link.load(rows);link.auditResults(false,saved);assert.equal(focus,89);assert.match(html,/auditHit:119/);
link.load(rows.filter((_,i)=>i!==89));link.auditResults(false,saved);assert.equal(focus,'search');assert.match(html,/auditHit:119/);
link.load(rows.concat(rows[89]));link.auditResults(false,saved);assert.equal(focus,'search');
link.auditResults();assert.doesNotMatch(html,/auditHit:60/);
console.log('PASS: 核对关联返回保留筛词、原因、展开数量；问题仍在则回原条，已修正或不唯一则回搜索。');
