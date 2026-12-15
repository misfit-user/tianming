#!/usr/bin/env node
'use strict';
const A=require('node:assert/strict'), X=require('node:crypto'), {boot,plain}=require('./lib-referee-stub');
function use(c) {
 const R=c.TM.Referee, w=R.Writes.create(), tool=w.tools.find(t=>t.name==='populationLoss');
 A.ok(tool);
 const docket=R.Docket.create([{title:'复核实地死亡'}]);docket.activate('m1');
 const seen=R.seenBook(()=>true);let round=0;
 function state(){const receiptId='r'+(++round);return {docket,round,receiptId,seen:seen.bind(receiptId,round)};}
 return {w,read(id){return R.Writes.show(state(),'population:'+id);},act(data){return plain(tool.handler(data,state()));}};
}
function simple(){
 const c=boot('http://127.0.0.1:9/v1/messages',{
  before:['tm-utils.js','tm-change-queue.js','tm-indices.js','tm-sim-time.js','tm-huji-engine.js',
   'tm-ai-change-pathutils.js','tm-ai-change-army.js','tm-ai-change-narrative.js','generated/tm-ai-change-applier.bundle.js','tm-ai-apply-deaths.js','tm-endturn-apply.js'],
  after:['tm-referee-writes.js','tm-referee-write-population.js'],globals:{SettlementPipeline:{register(){}},addEB(){throw Error('不发消息');},_dbg(){},escHtml:String,getTSText:()=>''}});
 const nums=()=>({mouths:1000,ding:200,households:250});
 const leaf=(id)=>({id,name:'同名州',population:1000,populationDetail:nums()});
 c.GM={turn:3,_campaignId:'camp',_timelineId:'tl',chars:[],facs:[{id:'e',name:'东',isPlayer:true},{id:'w',name:'西'}],
  armies:[],parties:[],classes:[],evtLog:[],rels:{},_turnReport:[],guoku:{money:100,grain:100},neitang:{money:50},
  adminHierarchy:{player:{factionId:'e',divisions:[leaf('east')]},w:{factionId:'w',divisions:[leaf('west')]}},
  population:{national:nums(),dynamics:{},byRegion:{east:nums()},byLeafRegion:{east:nums()},meta:{minimumPopulation:20}}};
 c.P.playerInfo={factionId:'e',factionName:'东'};c.buildIndices();return c;
}
const row={region:'east',side:'e',mouths:100,reason:'实地灾后清册核实'};
const snap=c=>{const g=plain(c.GM);delete g._indices;return JSON.stringify(g);};
function reject(out){A.equal(out.ok,false,JSON.stringify(out));A.ok(!out.changed);}
function tests() {
 {
  const c=simple(),d=use(c),leaf=c.GM.adminHierarchy.player.divisions[0];
  Object.assign(leaf.populationDetail,{hiddenCount:250,fugitives:340});
  d.read('east');const before=snap(c);reject(d.act({...row,mouths:800}));A.equal(snap(c),before);
 }
 {
  const c=simple(),d=use(c);d.read('east');A.ok(d.act(row).ok);
  const west=c.GM.worldPopulationSummary.byFaction.w;
  west.national.hiddenCount=10;west.byAge={juvenile:450,elderly:550};
  const prior=plain(west),e=use(c);e.read('east');A.ok(e.act({...row,mouths:20}).ok);
  A.deepEqual(plain(c.GM.worldPopulationSummary.byFaction.w),prior);
  c.GM.population.mortalityLedger=west.mortalityLedger=[];
  const f=use(c),before=snap(c);f.read('east');reject(f.act(row));A.equal(snap(c),before);
 }
 {
  const c=simple(),d=use(c),g=c.GM;
  g.population.byProvince={east:{...g.population.national}};
  g.population.byRegion.east.note='保留原人口账的自定义说明';
  A.ok(d.read('east'));const r=d.act({...row,mouths:800});A.ok(r.ok,JSON.stringify(r));
  for(const book of [g.population.byRegion,g.population.byLeafRegion,g.population.byProvince]) {
   A.equal(book.east.mouths,200);A.equal(book.east.ding,40);A.equal(book.east.households,50);
  }
  A.equal(g.population.byRegion.east.note,'保留原人口账的自定义说明');
 }
 {
  const c=simple(),d=use(c), before=snap(c);
  reject(d.act(row));A.equal(snap(c),before);
  A.ok(d.read(row.region));const r=d.act(row);A.ok(r.ok&&r.changed,JSON.stringify(r));
  const g=c.GM, l=g.adminHierarchy.player.divisions[0];
  A.equal(l.population,900);A.equal(l.populationDetail.ding,180);A.equal(l.populationDetail.households,225);
  A.equal(g.population.national.mouths,900);A.equal(g.population.byRegion.east.mouths,900);
  A.equal(g.population.byLeafRegion.east.mouths,900);A.equal(g.worldPopulationSummary.national.mouths,1900);
  A.equal(g.population.mortalityLedger[0].mouths,100);A.equal(l.yearlyDeaths,100);
  A.deepEqual(plain(d.w.book.of('m1')[0].after),[900,180,225]);
  const once=snap(c);reject(d.act(row));A.equal(snap(c),once);
  const unchanged=JSON.stringify(g.population);
  A.ok(d.read('west')); const w=d.act({...row,side:'w',region:'west'});A.ok(w.ok,JSON.stringify(w));
  A.equal(JSON.stringify(g.population),unchanged);A.equal(g.worldPopulationSummary.byFaction.w.national.mouths,900);
  A.equal(g.worldPopulationSummary.byFaction.w.mortalityLedger[0].mouths,100);
  A.equal(g.worldPopulationSummary.national.mouths,1800);
  console.log('PASS 各方分账、镜像、世界汇总与同件防重');
 }
 {
  const c=simple(),d=use(c);d.read('east');const initial=snap(c);
  for (const extra of [{side:'w'},{side:'东'},{region:'同名州'},{region:'w'},{ding:100},{action:'迁徙'},{mouths:0},{mouths:-7},{mouths:1.5},{mouths:1001},{mouths:995},{reason:' '}]) {
   reject(d.act({...row,...extra}));A.equal(snap(c),initial);
  }
  const q=c.TM.Referee.PopulationLoss.view('east');
  const packet={_landPopulationLoss:true,_strictValidation:true,population_adjustments:[{...row,expected:q.signature}]};
  for (const bad of [{...packet,_commitMode:'per-item'},{...packet,_landRegionStatusChanges:true},{...packet,narrative:'xx'},
    {...packet,population_adjustments:[row,row]},{...packet,population_adjustments:[{...row,expected:'stale'}]},
    {...packet,population_adjustments:[{...packet.population_adjustments[0],text:'诏令：征兵三千'}]}]) {
   A.equal(c.applyAITurnChanges(bad).ok,false);A.equal(snap(c),initial);
  }
  c.GM.adminHierarchy.player.divisions[0].populationDetail.hiddenCount=7;const prior=snap(c);
  reject(d.act(row));A.equal(snap(c),prior);
  console.log('PASS 拒错方、假编号、无效数量、最低人口截断、过时现值和政令夹带');
 }
 {
  const c=simple(),g=c.GM,d=use(c),root=g.adminHierarchy.player,leaf=root.divisions[0],nums={mouths:1000,ding:200,households:250};
  const province={id:'p',name:'上级',children:[leaf],population:{...nums},populationDetail:{...nums}};
  root.divisions=[province];g.population.byProvince={p:{...nums}};
  d.read('east');g.population.byProvince.p.mouths++;
  const stale=snap(c);reject(d.act(row));A.equal(snap(c),stale);
  g.population.byProvince.p.mouths--;d.read('east');
  const r=d.act(row);A.ok(r.ok,JSON.stringify(r));
  for (const mirror of [g.population.byProvince.p,province.population,province.populationDetail]) A.deepEqual(mirror,{mouths:900,households:225,ding:180});
  console.log('PASS 省级分离代理、实地上级双镜像同步；旧账偏差不覆盖');
 }
 for (const mutate of [
  c=>{c.GM.adminHierarchy.w.divisions[0].id='east';},
  c=>{c.GM.population.national.mouths++;},
  c=>{c.GM.turn=-1;},c=>{c.GM.turn=2.1;},c=>{c.GM.turn=NaN;},
  c=>{const h=c.HujiEngine, old=h.applyPopulationLoss; h.applyPopulationLoss=o=>{const r=old(o); c.GM.adminHierarchy.w.divisions[0].yearlyDeaths=9;return r;};},
  ...['ownerFactionId','currentOwner','owner','controller','controllerFactionId','sovereignFactionId','occupiedBy'].map(k=>
    c=>{c.GM.adminHierarchy.player.divisions[0][k]='w';}),
  c=>{c.GM.adminHierarchy.player.divisions[0].subRegions=[{id:'below',name:'更小辖区'}];},
  c=>{c.GM.population.byRegion.unrelated=c.GM.population.byRegion.east;},
  c=>{c.GM.population.byProvince={east:{...c.GM.population.national,newUnknown:20}};},
  c=>{c.GM.population.byProvince={east:{...c.GM.population.national,hiddenCount:9}};},
  c=>{c.GM.adminHierarchy.player.divisions[0].populationLossLedger={};},
  c=>{c.GM.adminHierarchy.player.divisions[0].population=888;},
  c=>{c.GM.adminHierarchy.w.divisions[0].populationDetail=c.GM.adminHierarchy.player.divisions[0].populationDetail;},
  c=>{const h=c.HujiEngine, old=h.applyPopulationLoss; h.applyPopulationLoss=o=>{old(o);throw Error('账后抛错');};},
  c=>{c.HujiEngine.applyPopulationLoss=o=>({ok:true,mouths:o.mouths,ding:20,regionId:o.regionId,factionId:o.factionId});},
  c=>{const h=c.HujiEngine, old=h.applyPopulationLoss;h.applyPopulationLoss=o=>{const r=old(o);c.GM.population.mortalityLedger.pop();return r;};}
 ]) {
   const c=simple(); mutate(c);const d=use(c);d.read('east');const prior=snap(c);
   reject(d.act(row));A.equal(snap(c),prior);A.equal(d.w.book.size(),0);
 }
 console.log('PASS 坏账、假成功、途中异常均不落不记');
}
async function live() {
 const B=require('./smoke-start-game-data-integrity'), c=B.loadGame();
 c.P.ai.key=c.P.ai.url=c.P.ai.model='';c.fetch=async()=>{throw Error('no network');};
 if(c.TM_SaveDB){c.TM_SaveDB.save=async()=>true;c.TM_SaveDB.listChronicleRecords=async()=>[];}
 try{
  A.ok(B.attachTianqiMap(c));c.doActualStart('sc-tianqi7-1627');
  for(let i=0;i<180&&!c.__entered;i++)await new Promise(r=>setTimeout(r,30));A.ok(c.__entered);
  const groups=()=>c.HujiEngine.factionLeafGroups(c.GM),f=groups().find(g=>g.isPlayer),id='div_pref_ming_01_01';
  const H=x=>X.createHash('sha256').update(JSON.stringify(x)).digest('hex');
  const unrelated=()=>H([groups().flatMap(g=>g.leaves).filter(a=>a.id!==id),c.GM.guoku,c.GM.neitang,c.GM.chars,c.GM.armies,c.GM._tmTime,c.P.scenarios]);
  const top=f.branch.divisions[0],province=top.population.mouths;
  const d=use(c),prior=unrelated(),before=c.GM.population.national.mouths;
  A.ok(d.read(id),JSON.stringify(c.TM.Referee.PopulationLoss.view(id).error));
  const r=d.act({...row,region:id,side:f.factionId});A.ok(r.ok&&r.changed,JSON.stringify(r));
  A.equal(unrelated(),prior);A.equal(c.GM.population.national.mouths,before-row.mouths);
  A.equal(top.population.mouths,province-row.mouths);
  A.equal(top.populationDetail.mouths,province-row.mouths);
  A.equal(c.GM.population.byProvince[top.id].mouths,province-row.mouths);
  const save=plain(c._buildSaveState({format:'idb',detach:true}));
  await c.fullLoadGame({gameState:save},{source:'referee-population-smoke'});
  A.equal(c.GM.population.national.mouths,before-row.mouths);A.ok(use(c).read(id));
  A.equal(c.GM.population.byProvince[top.id].mouths,province-row.mouths);
  const west=groups().find(g=>g.factionName==='后金'),foreign=west.leaves[0],other=use(c);
  A.ok(other.read(foreign.id),c.TM.Referee.PopulationLoss.view(foreign.id).error);const player=H(c.GM.population),old=foreign.populationDetail.mouths;
  const w=other.act({...row,region:foreign.id,side:west.factionId});
  A.ok(w.ok,JSON.stringify(w));A.equal(foreign.populationDetail.mouths,old-row.mouths);A.equal(H(c.GM.population),player);
  console.log('PASS 真天启开局、顺天府减口、其余叶账与钱粮人物未动，正式存读保持');
 }finally{B.stop();}
}
module.exports={use,row};
if(require.main===module)(async()=>{if(!process.argv.includes('--live'))tests();if(!process.argv.includes('--tiny'))await live();process.exit(0);})().catch(e=>{console.error((e.stack||String(e)).slice(0,600));process.exit(1);});
