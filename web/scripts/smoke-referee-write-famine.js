#!/usr/bin/env node
'use strict';
const A=require('node:assert/strict'),{boot,plain}=require('./lib-referee-stub');
function use(c,id='local|region1'){
 const R=c.TM.Referee,w=R.Writes.create(),tool=w.tools.find(t=>t.name==='famineSignal');A.ok(tool);
 const docket=R.Docket.create([{title:'核实灾州'}]);docket.activate('m1');
 const seen=R.seenBook(()=>true);let round=0;
 function ctx(){const receiptId='r'+(++round);return {docket,round,receiptId,seen:seen.bind(receiptId,round)};}
 return {w,read(){return R.Writes.show(ctx(),'famineSignal:'+id);},act(v){return plain(tool.handler(v,ctx()));}};
}
function effect(c,d){
 const g=c.GM;
 const x=c.TM.RegionStatus.add(d,{kind:'disaster',name:'饥荒',desc:'缺粮，百姓待赈',econPct:-.2,minxinPerTurn:-1,
  durationDays:120,source:'ai'},g,{strictLedger:true});
 const s=c.TM.SimTime,p=s.prepare(g);A.ok(s.commit(g,p).ok);g.turn=p.toTurn;
 return x;
}
function fixture(){
 const c=boot('http://127.0.0.1:9/v1/messages',{before:['tm-utils.js','tm-change-queue.js','tm-indices.js','tm-field-pipelines.js',
  'tm-sim-time.js','tm-region-status.js','tm-matters.js','tm-ai-change-pathutils.js','tm-ai-change-army.js','tm-ai-change-narrative.js',
  'generated/tm-ai-change-applier.bundle.js','tm-ai-apply-deaths.js','tm-endturn-apply.js'],
  after:['tm-referee-writes.js','tm-referee-write-project.js','tm-referee-write-class-demand.js'],
  globals:{SettlementPipeline:{register(){}},addEB(){throw Error('不应发报');},_dbg(){},escHtml:String,getTSText:()=>''}});
 const g=c.GM={turn:17,chars:[],facs:[{id:'e',name:'东',isPlayer:true},{id:'w',name:'西'}],armies:[],parties:[],
  classes:[{id:'local',name:'自耕农',factionId:'e',regionalVariants:[{region:'西安府',satisfaction:20}],
   unrestLevels:{grievance:25,petition:42,strike:65,revolt:78}},
   {id:'remote',name:'工匠',faction:'西',unrestLevels:{grievance:14}}],
  evtLog:[],rels:{},_turnReport:[],minxin:{trueIndex:70},_revoltPrecursors:[{turn:1,class:'工匠',region:'临安府',indicator:'heavyTax'}]};
 const d={id:'region1',name:'西安府',owner:'e'};
 g.adminHierarchy={player:{factionName:'东',factionId:'e',divisions:[d]},
  w:{factionId:'w',factionName:'西',divisions:[{id:'region2',name:'临安府',owner:'w'}]}};
 c.P.playerInfo={factionId:'e',factionName:'东'};c.buildIndices();
 const fx=effect(c,d),row={ref:'local|region1',side:'e',effect:fx.id,reason:'自耕农缺粮'};
 return {c,d,fx,row,g,t:g.classes[0],u:g.classes[0].unrestLevels};
}
function reject(r){A.equal(r.ok,false,JSON.stringify(r));A.ok(!r.changed);}
function verify(c,name,t,prior){
 const g=c.GM,x=g._revoltPrecursors.at(-1);
 A.equal(x.class,t.name);A.equal(x.region,name);A.equal(x.turn,g.turn);A.equal(x.detail,'自耕农缺粮');
 A.equal(x.severity,'mild');A.equal(x.indicator,'famine');A.equal(x.couldLeadTo,'');
 A.deepEqual(plain(t.unrestLevels),{...prior,grievance:prior.grievance-2});
 A.ok(c.TM.Matters.adapters.unrest(g,{names:[]}).items.some(x=>x.title==='民变苗头·'+name));
}
function oldSignal(x,region,indicator,who='工匠'){
 x.c.TM.Endturn.AI.apply.appendPrecursor(x.g,{class:who,region,indicator,severity:'mild',detail:'在册旧报'});
}
function tests(){
 const {c,g,t,row,u}=fixture(),a=use(c),prior=plain(u),old=plain(g._revoltPrecursors);
 reject(a.act(row));A.ok(a.read(),c.TM.Referee.FamineSignal.view(row.ref).error);
 for(const extra of [{side:'w'},{severity:'critical'},{reason:''},{effect:row.effect+'2'}])reject(a.act({...row,...extra}));
 const ok=a.act(row);A.ok(ok.ok,JSON.stringify(ok));verify(c,'西安府',t,prior);A.equal(a.w.book.size(),1);
 A.deepEqual(plain(g._revoltPrecursors.slice(0,-1)),old);const again=use(c);again.read();reject(again.act(row));
 {
  const x=fixture(),b=use(x.c),other=x.g.adminHierarchy.w.divisions[0];
  other.statusEffects=[{...x.fx,id:'different'}];other._fieldLedger=plain(x.d._fieldLedger);
  x.g.revoltCases={cases:[{divisionId:x.d.id,status:'brewing'}]};A.ok(b.read());A.ok(b.act(x.row).ok);
 }
 {
  const x=fixture(),b=use(x.c);delete x.g._revoltPrecursors;A.ok(b.read());
  A.ok(b.act(x.row).ok);A.equal(x.g._revoltPrecursors.length,1);A.equal(x.u.grievance,23);
 }
 for(const [region,indicator,who,accept] of [
  ['陕西布政使司·西安府','famine','工匠',false],['西安府','饥荒','工匠',false],
  ['region1','famine饥荒','工匠',false],['临安府','饥荒','自耕农',false],
  ['临安府','饥荒','工匠',true],['陕西布政使司·西安府','heavyTax','工匠',true],
  ['非陕西布政使司·西安府','饥荒','工匠',true],['陕西布政使司·西安府东','famine','工匠',true]
 ]){
  const x=fixture(),b=use(x.c);
  x.g.adminHierarchy.player.divisions=[{id:'province',name:'陕西布政使司',children:[x.d]}];
  oldSignal(x,region,indicator,who);const before=JSON.stringify(x.g);A.ok(b.read());
  const result=b.act(x.row);
  if(accept)A.ok(result.ok,JSON.stringify(result));
  else {reject(result);A.equal(JSON.stringify(x.g),before);}
 }
 for(const edit of [
  x=>x.fx.expiresDay=x.c.TM.SimTime.now(x.g),x=>x.fx.startTurn--,x=>x.fx.startDay--,x=>x.fx.source='works',
  x=>x.fx.kind='event',x=>x.fx.minxinPerTurn=0,x=>x.fx.secret=true,x=>x.fx.econPct=0,x=>x.d._fieldLedger.status=[],
  x=>x.d.statusEffects.push({...x.fx}),x=>x.u.grievance=0,x=>x.u.grievance=2,x=>x.t._dissolvedTurn=1,
  x=>x.t.regionalVariants[0].region='西安',x=>x.t.regionalVariants[0].satisfaction=90,x=>x.t.factionId='w',
  x=>x.g.classes[1].unrestLevels=x.u,x=>x.g._revoltPrecursors={},x=>x.g._savedRevoltPrecursors=[],
  x=>x.g.adminHierarchy.w.divisions[0].statusEffects=x.d.statusEffects,
  x=>x.g.adminHierarchy.w.divisions[0].statusEffects=plain(x.d.statusEffects),
  x=>x.g.adminHierarchy.w.divisions[0]._fieldLedger=x.d._fieldLedger,
  x=>x.g.adminHierarchy.w=[{id:'other',name:'别州',statusEffects:plain(x.d.statusEffects)}],
  x=>x.t.regionalVariants[0].factionId='w',x=>x.t.regionalVariants[0].districtId='region2',
  x=>x.g.revoltCases={cases:[{divisionId:x.d.id,status:'risen'}]},
  x=>x.g.minxin.revolts=[{class:x.t.name,status:'ongoing'}],
  x=>x.g.adminHierarchy.w=[x.d],x=>x.g.adminHierarchy.player.controller='w',x=>x.d.occupiedBy='w',
 ]){
  const x=fixture(),b=use(x.c);edit(x);const before=JSON.stringify(x.g);A.equal(b.read(),null,String(edit));
  reject(b.act(x.row));A.equal(JSON.stringify(x.g),before);
 }
 {
  const x=fixture(),b=use(x.c);b.read();x.fx.desc='改变既有灾情';
  const before=JSON.stringify(x.g);reject(b.act(x.row));A.equal(JSON.stringify(x.g),before);
 }
 for(const extra of [()=>{throw Error('中断');},g=>g._turnReport.push(1)]){
  const x=fixture(),b=use(x.c),api=x.c.TM.Endturn.AI.apply,native=api.applyPrecursorLevel;
  b.read();const state=()=>JSON.stringify([x.c.GM.classes,x.c.GM._revoltPrecursors,x.c.GM._turnReport]);
  const before=state();api.applyPrecursorLevel=(...a)=>{native(...a);extra(x.g);};
  reject(b.act(x.row));A.equal(state(),before);A.equal(b.w.book.size(),0);
 }
 console.log('PASS 灾异、日钟与受压阶层地域交叉核验；轻档怨阈、旧账保全、拒重和中断回滚');
}
async function live(){
 const B=require('./smoke-start-game-data-integrity'),c=B.loadGame();
 c.P.ai.key=c.P.ai.url=c.P.ai.model='';c.fetch=async()=>{throw Error('no network');};
 if(c.TM_SaveDB){c.TM_SaveDB.save=async()=>true;c.TM_SaveDB.listChronicleRecords=async()=>[];}
 try{
  A.ok(B.attachTianqiMap(c));c.doActualStart('sc-tianqi7-1627');
  for(let i=0;i<180&&!c.__entered;i++)await new Promise(r=>setTimeout(r,30));A.ok(c.__entered);
  const g=c.GM,d=g.adminHierarchy.player.divisions.find(p=>p.name==='陕西布政使司').children.find(x=>x.name==='西安府');
  const t=g.classes.find(v=>v.name==='自耕农'),before=plain(t.unrestLevels),fx=effect(c,d);
  const row={ref:t.id+'|'+d.id,effect:fx.id,side:c._tmPlayerFaction(g,c.P).id,reason:'自耕农缺粮'},b=use(c,row.ref);
  // 原先兆落法保留中文灾名和省州全路径；另一阶层同灾同州也不得重复压怨阈。
  const absent=!Object.hasOwn(g,'_revoltPrecursors'),old=g._revoltPrecursors;
  for(const indicator of ['famine','饥荒']){
   g._revoltPrecursors=(old||[]).slice();oldSignal({c,g},'陕西布政使司·西安府',indicator);
   const dup=use(c,row.ref);A.ok(dup.read());reject(dup.act(row));A.deepEqual(plain(t.unrestLevels),before);
  }
  if(absent)delete g._revoltPrecursors;else g._revoltPrecursors=old;
  A.ok(b.read(),c.TM.Referee.FamineSignal.view(row.ref).error);
  const r=b.act(row);A.ok(r.ok,JSON.stringify(r));verify(c,d.name,t,before);
  const save=plain(c._buildSaveState({format:'idb',detach:true}));await c.fullLoadGame({gameState:save},{source:'referee-famine'});
  verify(c,d.name,c.GM.classes.find(v=>v.id===t.id),before);
  const again=use(c,row.ref);A.ok(again.read());reject(again.act(row));
  console.log('PASS 天启西安府原灾异与陕西自耕农分账，轻档先兆、事项读取及正式存读');
 }finally{B.stop();}
}
(async()=>{if(!process.argv.includes('--live'))tests();if(!process.argv.includes('--tiny'))await live();process.exit(0);})().catch(e=>{console.error((e.stack||String(e)).slice(0,720));process.exit(1);});
