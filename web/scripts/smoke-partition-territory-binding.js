#!/usr/bin/env node
// Exact live membership source: no external API and no real save is touched.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'), vm=require('node:vm');
const crypto=require('node:crypto');
const WEB=path.resolve(__dirname,'..'),S=path.resolve(WEB,'../scenarios'),SOURCE='source-partition-v1';
const plain=x=>JSON.parse(JSON.stringify(x));
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)??'undefined').digest('hex');
function names(g,id){
 const roots=g.adminHierarchy;
 const out=[];
 for(const [key,root] of Object.entries(roots)){
  const seen=new Set();
  function walk(a,via){if(Array.isArray(a))a.forEach(n=>{
   if(!n||seen.has(n))return;seen.add(n);
   if(n.id===id)out.push({key,via,node:n});
   for(const k of ['children','divisions','prefectures','counties'])walk(n[k],k);
  });}
  walk(root.divisions,'root');
 }
 return out;
}
function minimal(extra){
 const c={console, GM:{...extra},P:{},document:{getElementById:()=>null},setTimeout(){},clearTimeout(){},_dbg(){}};
 c.window=c; c.globalThis=c;
 vm.createContext(c);
 vm.runInContext(fs.readFileSync(path.join(WEB,'tm-faction-membership.js'),'utf8'),c,{filename:'tm-faction-membership.js'});
 return c;
}
function synthetic(){
 const A={id:'fa',name:'甲国'}, B={id:'fb',name:'乙国'};
 const geo={id:'target-tile',name:'城南',owner:'fa',currentOwner:'fa',controller:'fa',adminBinding:'division-id'};
 const absent={id:'division-id',name:'城南',compatOnly:true};
 const acct={id:'division-id',name:'城南',owner:'甲国',factionId:'fa',mapAccounting:{schema:SOURCE,logicalRegionId:geo.id}};
 const other={id:'other',name:'邻县',owner:'甲国',factionId:'fa'};
 const g={turn:3,mapData:{sourceBudgetModel:SOURCE,regions:[geo]},facs:[A,B],adminHierarchy:{
   // 先走到的是另一树的旧别名。它不是真正分账节点。
   shadow:{divisions:[{id:'dummy',name:'兼容叶',prefectures:[absent]}]},
   fa:{factionId:'fa',divisions:[{name:'正辖',children:[other,acct]}]},
   fb:{factionId:'fb',divisions:[{name:'乙域',children:[]}]}
 }};
 return {c:minimal(g),acct,absent,geo,other};
}
function testFixture(){
 {
  const f=synthetic(), F=f.c.TM.FactionMembership, G=f.c.GM, why='fixture only';
  assert.equal(F.regionInfo(f.geo.id).division,f.acct,'不能先认到旧副本');
  const copy=hash(f.absent), other=hash(f.other);
  assert.equal(F.applyProvinceTransfers([{regionRef:f.geo.id,newOwner:'fb',reason:why}]).ok,true);
  assert.equal(F.regionInfo(f.geo.id).division,f.acct);
  assert.equal(f.acct.factionId,'fb');
  assert.equal(F.applyProvinceTransfers([{regionRef:f.geo.id,newOwner:'fa',reason:why}]).ok,true);
  assert.equal(F.regionInfo(f.geo.id).division,f.acct);assert.equal(f.acct.factionId,'fa');
  assert.equal(hash(f.absent),copy);assert.equal(hash(f.other),other);
  assert.deepEqual(names(G,f.acct.id).filter(x=>x.node===f.acct).map(x=>x.key),['fa']);
 }
 {
  const f=synthetic(), F=f.c.TM.FactionMembership, G=f.c.GM;
  G.adminHierarchy.fb.divisions[0].children.push({...f.acct});
  const before=hash(G);
  assert.equal(F.regionInfo(f.geo.id),null);
  assert.throws(()=>F.applyProvinceTransfers([{regionRef:f.geo.id,newOwner:'fb'}]),/正式分账.*不唯一/);
  assert.equal(hash(G),before);
 }
 {
  const f=synthetic(), F=f.c.TM.FactionMembership, G=f.c.GM;
  // The only labelled node exists in an old compatibility column the writer cannot move.
  G.adminHierarchy.fa.divisions[0].prefectures=[f.acct];G.adminHierarchy.fa.divisions[0].children=[f.other];
  assert.equal(F.regionInfo(f.geo.id),null);
  const before=hash(G);
  assert.throws(()=>F.applyProvinceTransfers([{regionRef:f.geo.id,newOwner:'fb'}]),/正式分账.*不唯一/);
  assert.equal(hash(G),before);
 }
 {
  const f=synthetic(), F=f.c.TM.FactionMembership, G=f.c.GM;
  // Same object under two writable slots is not one known movable cell.
  G.adminHierarchy.fb.divisions[0].children.push(f.acct);
  assert.equal(F.regionInfo(f.geo.id),null);
  assert.throws(()=>F.applyProvinceTransfers([{regionRef:f.geo.id,newOwner:'fb'}]),/正式分账.*不唯一/);
 }
 {
  const f=synthetic(), F=f.c.TM.FactionMembership, G=f.c.GM;
  const different={...f.acct,mapAccounting:{schema:SOURCE,logicalRegionId:'not-this-tile'}};
  G.adminHierarchy.fb.divisions[0].children.push(different);
  assert.equal(F.regionInfo(f.geo.id).division,f.acct,'标签同源但没有互证当前格的节点不能抢走绑定');
  f.acct.mapAccounting.logicalRegionId='also-not-this-tile';
  const before=hash(G);
  assert.equal(F.regionInfo(f.geo.id),null);
  assert.throws(()=>F.applyProvinceTransfers([{regionRef:f.geo.id,newOwner:'fb'}]),/正式分账.*不唯一/);
  assert.equal(hash(G),before);
 }
 {
  const f=synthetic(), F=f.c.TM.FactionMembership;
  // Without an explicit native model preserve the old resolver's order.
  delete f.c.GM.mapData.sourceBudgetModel;
  assert.equal(F.regionInfo(f.geo.id).division,f.absent);
 }
 console.log('PASS 精确原分账位优先，不碰旧副本；同编号两本正式账、不可迁的正式标记和两个正式槽位拒绝；无声明旧地图照旧');
}
function official(name, stat){
 const sc=JSON.parse(fs.readFileSync(path.join(S,name),'utf8'));
 const map=sc.mapData||sc.map,F=minimal({mapData:map,facs:sc.factions,adminHierarchy:sc.adminHierarchy}).TM.FactionMembership;
 assert.equal(map.regions.length,stat.total);
 const index=new Map();
 for(const region of map.regions){
  const id=typeof region.adminBinding==='object'?(region.adminBinding.id||region.adminBinding.divisionId):region.adminBinding;
  if(!index.has(id))index.set(id,names({adminHierarchy:sc.adminHierarchy},id));
 }
 const positive=map.regions.filter(r=>{const rows=index.get(typeof r.adminBinding==='object'?(r.adminBinding.id||r.adminBinding.divisionId):r.adminBinding);
   return rows.filter(x=>x.node.mapAccounting?.schema===SOURCE&&x.node.mapAccounting.logicalRegionId===r.id).length===1;});
 assert.equal(positive.length,stat.native);
 const dup=Array.from(index.values()).filter(a=>a.length>1).length;assert.equal(dup,stat.dup);
 const sample=[map.regions[0],map.regions[Math.floor((map.regions.length-1)/2)],map.regions.at(-1)];
 if(name.startsWith('天启'))sample.push(map.regions.find(x=>x.id==='ming-28-p02'));
 for(const r of sample){
   const fresh=F.regionInfo(r.id);
   assert.ok(fresh?.division&&fresh.region===r&&fresh.division.id);
   if(stat.native)assert.equal(fresh.division.mapAccounting?.logicalRegionId,r.id);
   else assert.equal(fresh.division.mapAccounting?.schema,undefined);
 }
 console.log('PASS '+name+': '+map.regions.length+' 格 '+stat.native+' 原分账标记 '+dup+' 重绑定，实际 resolver 对样本照读');
}
async function game(){
 const boot=require('./smoke-start-game-data-integrity'),c=boot.loadGame();
 c.P.ai.key=c.P.ai.url=c.P.ai.model='';c.fetch=async()=>{throw Error('fixture does not contact the network');};
 // This fixture has only a world save, no durable addenda. Use an empty
 // in-memory storage port so the real loader doesn't race the stub IndexedDB open.
 if(c.TM_SaveDB) {
   c.TM_SaveDB.save=async()=>true;
   c.TM_SaveDB.listChronicleRecords=async()=>[];
 }
 try {
   assert.ok(boot.attachTianqiMap(c));c.doActualStart('sc-tianqi7-1627');
   for(let i=0;i<180&&!c.__entered;i++)await new Promise(r=>setTimeout(r,30));
   assert.ok(c.__entered);
   const F=c.TM.FactionMembership,id='ming-28-p02', initial=F.regionInfo(id), liveId=initial.division.id;
   const old=c.GM.facs.find(f=>f.id===initial.ownerId),target=c.GM.facs.find(f=>f.name==='后金'), a=old.id,b=target.id;
   const hashes=()=>Object.fromEntries(['guoku','neitang','chars','armies','clock','_tmTime'].map(k=>[k,hash(c.GM[k])]).concat(['scenarios','adminHierarchy','factions'].map(k=>['P.'+k,hash(c.P[k])])));
   const neighbors=()=>hash(c.GM.mapData.regions.filter(r=>r.id!==id).map(r=>[r.id,r.owner,r.currentOwner,r.factionId,r.color,r.development,r.troops]));
   const pre=hashes(), elsewhere=neighbors(),count=()=>[F.getProvinces(old.name).length,F.getProvinces(target.name).length];
   const preCounts=count();
   const read=(key)=>{
     const q=F.regionInfo(id), rows=names(c.GM,liveId);
     assert.equal(q.ownerId,key);assert.equal(q.region.owner,key);assert.equal(q.region.currentOwner,key);assert.equal(q.region.controller,key);
     assert.equal(q.division.mapAccounting?.logicalRegionId,id,'旧易主不应捡回旧 prefectures 副本');
     assert.equal(q.division.factionId,key);assert.ok(rows.some(r=>r.key===(key===a?'player':key)&&r.node===q.division));
     const shadow=rows.find(r=>r.via==='prefectures'&&!r.node.mapAccounting);
     assert.ok(shadow,'旧兼容副本不删除');
     return hash(shadow.node);
   };
   const copy=read(a);
   assert.equal(F.applyProvinceTransfers([{regionRef:id,newOwner:b,reason:'fixture 往'}],{silent:true}).applied,1);
   assert.equal(read(b),copy);assert.deepEqual(count(),[preCounts[0]-1,preCounts[1]+1]);assert.equal(neighbors(),elsewhere);
   assert.deepEqual(hashes(),pre);
   const prior=c.GM, state=plain(c._buildSaveState({format:'idb',detach:true}));
   await c.fullLoadGame({gameState:state},{source:'partition-binding-smoke'});assert.notEqual(c.GM,prior);assert.equal(read(b),copy);
   const reread=hashes(), afterRest=neighbors();
   assert.equal(F.applyProvinceTransfers([{regionRef:id,newOwner:a,reason:'fixture 返'}],{silent:true}).applied,1);
   assert.equal(read(a),copy);assert.deepEqual(count(),preCounts);assert.equal(neighbors(),afterRest);
   assert.deepEqual(hashes(),reread);
   const post=hash(c.GM.turnChanges.map);
   assert.equal(F.applyProvinceTransfers([{regionRef:id,newOwner:a,reason:'replay'}],{silent:true}).changed,false);
   assert.equal(hash(c.GM.turnChanges.map),post);assert.equal(read(a),copy);
   console.log('PASS 实际天启开局：宁远城明→后金，真实保存／重读后再→明；地图/区划主账/两国地块数同变；副本、不相干地块和钱粮/人军/钟/剧本原件不变');
 }finally{boot.stop();}
}
(async()=>{
 const a=process.argv.find(x=>x.startsWith('--official='));
 if(a){
   const names=['天启七年·九月（官方）.json','绍宋·建炎元年八月（官方）.json','晚唐·开成五年（官方）.json'];
   const states=[{total:307,native:307,dup:294},{total:566,native:566,dup:0},{total:575,native:0,dup:0}];
   const i=['tianqi','shaosong','tang'].indexOf(a.split('=')[1]);assert.ok(i>=0);official(names[i],states[i]);return;
 }
 if(!process.argv.includes('--real'))testFixture();
 await game();
})().catch(e=>{console.error(e.stack||e);process.exit(1);});
