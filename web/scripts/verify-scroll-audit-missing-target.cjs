'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const web=process.argv[2]||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(web,'preview',f),'utf8');
const env={};env.window=env;vm.createContext(env);
for(const f of ['scroll-locale.js','scroll-fields.js','scroll-links.js'])vm.runInContext(read(f),env);
const L=env.TM.ScrollLinks;
const s={factions:[{id:'court',name:'朝廷',leader:'史料旧名'}],
  characters:[{id:'c01',name:'某人',faction:''}],
  cities:[{name:'有缺号的城',regionId:'deleted'},{name:'无地块的城',regionId:''},{name:'冲突的编号',regionId:'dup'},
    {name:'两种绑定矛盾',regionId:'old-a',mapRegionId:'old-b'}],
  map:{regions:[{id:'present',name:'真地'},{id:'dup',name:'同号一'},{id:'dup',name:'同号二'}]}};
const raw=JSON.stringify(s);
const rows=Array.from(L.audit(s).issues);
const missing=rows.find(row=>row.path==='cities.0.regionId');
assert(missing?.chooseMissing);assert.equal(missing.level,'identity');
assert.match(missing.messages[0],/本卷找不到此编号对应的地块/);
assert(!rows.some(row=>row.path==='cities.1.regionId'||row.path==='characters.0.faction'));
assert(!rows.some(row=>row.path==='cities.3.regionId'||row.path==='cities.3.mapRegionId'));
const ambiguous=rows.find(row=>row.path==='cities.2.regionId');assert(!ambiguous?.chooseMissing);assert.match(ambiguous.messages[0],/同名或同号/);
const past=rows.find(row=>row.path==='factions.0.leader');assert(!past?.chooseMissing);
assert.match(past.messages[0],/史料旧称可保留/);
const onlyDuplicate=structuredClone(s);onlyDuplicate.map.regions.shift();
const unavailable=L.audit(onlyDuplicate).issues.find(r=>r.path==='cities.0.regionId');
assert.equal(unavailable.chooseMissing,false);assert.match(unavailable.messages[0],/没有可选对象/);
const w=read('scroll-workshop.js'),start=w.indexOf('  function activateAuditRow('),end=w.indexOf('  function canPlanCheck(',start);
assert(start>=0&&end>start);
const bind=new Function('d',`
 const {doc,trail,$,locate,nodeFor,links,sc,picker}=d;
 ${w.slice(start,end)}
 return activateAuditRow;
`);
const calls=[],trail=[];
let book=s, visible=true;
const go=bind({doc:'卷',trail,$:key=>({value:key==='\x23auditSearch'?'原词':'identity'}),locate:r=>calls.push(r.path),
  nodeFor:()=>({offsetWidth:visible?30:0}),links:L,sc:()=>book,picker:{open:(l)=>calls.push('picker:'+l.path)}});
go(missing);assert.deepEqual(calls,[missing.path,'picker:'+missing.path]);assert.equal(trail[0].audit.query,'原词');
calls.length=0;visible=false;go(missing);assert.deepEqual(calls,[missing.path]);
calls.length=0;visible=true;book=onlyDuplicate;go(missing);assert.deepEqual(calls,[missing.path]);
assert.equal(JSON.stringify(s),raw);
console.log('PASS: 缺编号就地改选；未填、史料旧称、重号、锁定和没有候选保持原有安全路径。');
