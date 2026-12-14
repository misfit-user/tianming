#!/usr/bin/env node
// W02 first cut: referee path, genuine local book, old LLM writeback and normal save reader.
'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const {boot,plain,eq}=require('./lib-referee-stub');
const golden=require('./verify-writeback-golden'), WEB=path.resolve(__dirname,'..');
const statusFile='tm-referee-write-region-status.js';
const baseFiles=['tm-utils.js','tm-change-queue.js','tm-indices.js','tm-relations.js','tm-field-pipelines.js','tm-sim-time.js','tm-region-status.js',
 'tm-ai-change-pathutils.js','tm-ai-change-army.js','tm-ai-change-narrative.js','generated/tm-ai-change-applier.bundle.js','tm-ai-apply-deaths.js','tm-endturn-apply.js'];
const has=(f)=>fs.existsSync(path.join(WEB,f));
const add={region:'e-zhou',action:'add',name:'河涨伤苗',kind:'disaster',econPct:-0.2,minxinPerTurn:-1.5,durationDays:15,reason:'连日大雨与水泛'};
const pref='regionStatus:e-zhou';
const Fx={ id:'bld-1',kind:'building',source:'works',name:'修堤之利',desc:'工成',econPct:.05,minxinPerTurn:0,expiresTurn:null };
const leaf=(id='e-zhou', name='同名州')=>({id,name,minxin:51,prosperity:55,statusEffects:[{...Fx}]});
const openTree=()=>({
 player:{factionId:'e',divisions:[{id:'e-top',name:'东道',children:[leaf()]}]},
 w:{factionId:'w',divisions:[{id:'w-top',name:'西道',divisions:[leaf('w-zhou')]}]}
});
const seed=()=>({
 turn:3,_campaignId:'camp',_timelineId:'tl',playerCharacterId:'pc',playerInfo:{characterId:'pc'},
 chars:[{id:'pc',name:'玩家',faction:'东',alive:true},{id:'npc',name:'前称',faction:'西',alive:true}], facs:[{id:'e',name:'东',isPlayer:true},{id:'w',name:'西'}],
 armies:[],parties:[],classes:[],evtLog:[],rels:{},_turnReport:[],affinityMap:{'前称|另一人':20},
 _tmTime:{version:1,currentDay:42,turn:3,legacy:{throughTurn:1,daysPerTurn:30},segments:[{startTurn:1,startDay:0,daysPerTurn:30}],receipts:{}},
 adminHierarchy:openTree(),
 guoku:{money:100,balance:97,grain:40,ledgers:{money:{stock:71},grain:{stock:41}}},
 neitang:{money:11,balance:22,ledgers:{money:{stock:7}}}
});
function real(world=seed()){
 const c=boot('http://127.0.0.1:9/v1/messages',{before:baseFiles,after:['tm-referee-writes.js'].concat(has(statusFile)?[statusFile]:[]),
 globals:{SettlementPipeline:{register(){}},addEB(){throw Error('本刀不向世界发消息');},_dbg(){},escHtml:String,getTSText:()=>''}});
 c.GM=world;c.P.adminHierarchy=openTree();c.P.playerInfo={characterName:'玩家'};c.buildIndices();return c;
}
function target(c){return c.GM.adminHierarchy.player.divisions[0].children[0];}
function distant(c){return c.GM.adminHierarchy.w.divisions[0].divisions[0];}
function make(c){
 const R=c.TM.Referee, w=R.Writes.create(), tool=w.tools.find(t=>t.name==='regionStatus');
 assert.ok(tool,'正式裁判地块状态写口须已登记');
 const docket=R.Docket.create([{title:'河患'}]);docket.activate('m1');
 const seen=R.seenBook(()=>true);let round=0,id=0;
 const state=()=>{const receiptId='r'+(++id);return {docket,round,receiptId,seen:seen.bind(receiptId,round)};};
 return {w,next(){round++;},read(key=pref){return R.Writes.show(state(),key);},act(args=add){return plain(tool.handler(args,state()));}};
}
function snap(c,except=false){
 const gm=plain(c.GM), p=plain(c.P);
 delete gm._indices;delete p._indices;
 if(except){const div=gm.adminHierarchy.player.divisions[0].children[0]; delete div.statusEffects;delete div._fieldLedger;}
 return {gm,p};
}
function reject(r,re){
 assert.equal(r.ok,false,JSON.stringify(r));assert.equal(Boolean(r.changed),false);
 if(re)assert.match(r.reason,re);
}
function loaded(d){d.next(); d.read(); d.next();}
function tests(){
 {
  const c=real(), d=make(c), unchanged=snap(c);
  assert.equal(c.TM.Referee.Writes.now('regionStatus:同名州'),null);
  d.next();assert.match(d.read().text,/同名州（东，属东道）/);
  reject(d.act(add),/写前先看/);
  eq(snap(c),unchanged);
  d.next();const got=d.act();assert.ok(got.ok&&got.changed,JSON.stringify(got));
  const v=target(c), fx=v.statusEffects[1];
  eq(v.statusEffects[0],Fx); assert.equal(fx.name,add.name);
  assert.equal(fx.startDay,42);assert.equal(fx.expiresDay,57);
  eq(v._fieldLedger.status,[{turn:3,delta:-1,why:'状态「河涨伤苗」立'}]);eq(distant(c).statusEffects,[Fx]);
  eq(snap(c,true),{...unchanged,gm:{...unchanged.gm,adminHierarchy:stripTargetState(unchanged.gm.adminHierarchy)}});
  eq(plain(d.w.book.of('m1')[0].status),plain(fx));
  const once=snap(c); d.next();reject(d.act(add),/不重复/); eq(snap(c),once);assert.equal(d.w.book.size(),1);
  assert.equal(c.TM.RegionStatus.econMult(v),.84);assert.equal(v.minxin,51);
  d.next();const gone=d.act({region:'e-zhou',action:'remove',id:fx.id,reason:'水势已经消退'});
  assert.ok(gone.ok&&gone.changed,JSON.stringify(gone));eq(v.statusEffects,[Fx]);assert.equal(v._fieldLedger.status.length,2);
  assert.equal(c.TM.RegionStatus.econMult(v),1.05);
  console.log('PASS 多方同名区划按编号；先看后写、精确立与除；只动原状态/状态近账，原始经济账与 P 不变');
 }
 {
  const c=real(), d=make(c);loaded(d);
  const initial=snap(c);
  const bad=[
   [{...add,region:'同名州'},/有2处/],[{...add,side:'西'},/不在/],[{...add,region:'州'},/未找到/],
   [{...add,kind:'player'},/只可立/],[{...add,kind:'building'},/只可立/],
   [{...add,durationDays:0},/正整数/],[{...add,durationDays:1.5},/正整数/],
   [{...add,durationDays:Number.MAX_SAFE_INTEGER},/精度/],[{...add,econPct:-1.01},/至多减尽/],
   [{...add,econPct:1e308},/精度/],[{...add,minxinPerTurn:Infinity},/有限数/],
   [{...add,statusEffects:[]},/不收/],
   [{region:'e-zhou',action:'remove',id:'bld-1',reason:'不动建筑'},/不是唯一可消解/]
  ];
  for(const [row,re] of bad) {reject(d.act(row),re);eq(snap(c),initial);}
  // Real source updates statuses after look. The game should disclose new state first.
  c.TM.RegionStatus.add(target(c),{name:'新风',kind:'event',econPct:.1,source:'local'},c.GM);
  const after=snap(c);
  reject(d.act(add),/以后它变了/);eq(snap(c),after);assert.equal(d.w.book.size(),0);
  d.next();assert.equal(d.act({...add,region:'同名州',side:'东'}).ok,true);
  console.log('PASS 拒绝歧义、越权撤状态、过期现值、不合理幅度和超出时钟精度的期限');
 }
 {
  const c=real(), d=make(c);loaded(d);
  const before=snap(c);
  const native=c.TM.RegionStatus.add;
  c.TM.RegionStatus.add=()=>({});
  reject(d.act(),/实账.*不符/);assert.equal(d.w.book.size(),0);eq(snap(c),before);
  let refresh=0;c.buildIndices=()=>{refresh++;};
  c.TM.RegionStatus.add=(div,raw,g)=>{native(div,raw,g); throw Error('真落了一半后出错');};
  d.next();reject(d.act(),/真落了一半/);assert.equal(refresh,0);eq(snap(c),before);assert.equal(d.w.book.size(),0);
  c.TM.RegionStatus.add=native;
  d.next();assert.ok(d.act().ok);
  const r=c.TM.Referee.Writes.regionStatusTarget('e-zhou');
  const valid={...add, name:'蓄水过多',expected:r.signature};
  const packet={_landRegionStatusChanges:true,_strictValidation:true,region_status_changes:[valid]};
  const now=snap(c);
  const bad=[{...packet,_landAffinityChanges:true},{...packet,_commitMode:'per-item'},{...packet,narrative:'欠款'},
   {...packet,region_status_changes:[{...valid,statusEffects:[]} ]},{...packet,region_status_changes:[valid,valid]},
   {...packet,region_status_changes:[{...valid,expected:'[]'}]}];
  for (const row of bad) {assert.equal(c.applyAITurnChanges(row).ok,false);eq(snap(c),now);}
  const fx=target(c).statusEffects.find(f=>f.name===add.name);
  target(c).statusEffects.push({...fx,id:'counterfeit',name:fx.id});
  d.next();d.read();d.next();
  reject(d.act({region:'e-zhou',action:'remove',id:fx.id,reason:'只能删一条'}),/不是唯一可消解/);
  console.log('PASS 混合批、坏现值、碰撞编号与伪成功都不落；途中抛错回滚，零索引刷新、零成功回执');
 }
 {
  const c=real(), d=make(c);loaded(d);
  const fx=c.TM.RegionStatus.normalize({...add,desc:add.reason,source:'ai'},c.GM);
  target(c).statusEffects.push({...Fx,id:fx.id});
  d.next();d.read();d.next();reject(d.act(add),/编号冲突/);
  for (const id of [undefined,'e-zhou']) {
   const z=real(), t=make(z);
   if(id===undefined)delete target(z).id;
   else distant(z).id=id;
   t.next();assert.equal(t.read(),null);
   t.next();reject(t.act({...add,region:id||'同名州',side:'东'}),/没有唯一编号|有2处/);
  }
  const z=real(), root=z.GM.adminHierarchy.player.divisions[0], old=root.children;
  root.divisions=old;root.children=[];
  const t=make(z);
  assert.equal(z.TM.RegionStatus.tracks(z.GM,old[0]),false);
  t.next();assert.match(t.read().text,/不能写/);t.next();
  reject(t.act(),/状态引擎未结算/);
  root.subRegions=[leaf('side-book')];
  t.next();assert.match(t.read('regionStatus:side-book').text,/不能写/);t.next();
  reject(t.act({...add,region:'side-book'}),/状态引擎未结算/);
  assert.equal(t.w.book.size(),0);eq(old[0].statusEffects,[Fx]);
  console.log('PASS 拒绝重编号、无编号旧地块、旧状态自生编号碰撞及状态引擎无法到达的旧区划');
 }
}
function stripTargetState(a){
 const row=a.player.divisions[0].children[0];delete row.statusEffects;delete row._fieldLedger;return a;
}

const audit={
 stale(){
   const c=real(), div=target(c);
   const fx={...Fx,id:'ai-old-status',kind:'event',source:'ai',name:'尚存风云',expiresDay:70,expiresTurn:9};
   div.statusEffects.push(fx);
   const d=make(c); d.next();const before=d.read();
   fx.expiresTurn=c.GM.turn;
   const changed=snap(c), removal={region:'e-zhou',action:'remove',id:fx.id,reason:'据先前所见，消解仍有效风云'};
   d.next();reject(d.act(removal),/以后.*变/);
   const second=c.TM.Referee.Writes.now(pref);
   assert.notEqual(before.text,second.text,'有两种期限的旧条目必须都可见');
   assert.match(second.text,/游戏日 70.*回合 3/);
   eq(snap(c),changed);assert.equal(d.w.book.size(),0);
   // 文字完全相同也不代表持久实值没变（例如旧来源附的起期）。
   fx.startDay=25;const hidden=snap(c), ordinary=c.TM.Referee.Writes.now(pref);
   assert.equal(second.text,ordinary.text);assert.deepEqual(Object.keys(ordinary).sort(),['key','text']);
   d.next();reject(d.act(removal),/实账发生变化/);
   assert.equal(d.w.book.size(),0);eq(snap(c),hidden);
   d.next();assert.equal(d.act(removal).ok,true);
 },
 ledger(){
   const c=real(), d=make(c);loaded(d);
   const saved=c.TM.FieldPipes.ledgerPush;
   const malformed=real(), wrong=make(malformed);
   target(malformed)._fieldLedger=[];
   loaded(wrong);
   const retain=snap(malformed);
   reject(wrong.act(),/近账结构损坏/);eq(snap(malformed),retain);assert.equal(wrong.w.book.size(),0);
   c.TM.FieldPipes.ledgerPush=()=>{throw Error('fixture ledger engine failed');};
   const before=snap(c);reject(d.act(),/fixture ledger engine failed/);
   eq(snap(c),before);assert.equal(d.w.book.size(),0);
   c.TM.FieldPipes.ledgerPush=()=>{};d.next();reject(d.act(),/近账.*不符/);
   eq(snap(c),before);assert.equal(d.w.book.size(),0);
   c.TM.FieldPipes.ledgerPush=saved;
   // Test actual eight-row wrap; old rows and unrelated field ring stay intact.
   const div=target(c);
   for(let i=0;i<8;i++)saved(div,'status',0,'旧行'+i,c.GM);
   saved(div,'minxin',3,'旁账',c.GM);
   d.next();assert.equal(d.act().ok,true);
   assert.equal(div._fieldLedger.status.length,8);
   assert.equal(div._fieldLedger.status[0].why,'旧行1');
   assert.equal(div._fieldLedger.status[7].why,'状态「河涨伤苗」立');
   const id=div.statusEffects[1].id, initial=snap(c);
   const remove={region:'e-zhou',action:'remove',id,reason:'雨歇'};
   c.TM.FieldPipes.ledgerPush=(...args)=>{saved(...args);throw Error('环账写后抛错');};
   d.next();reject(d.act(remove),/环账写后抛错/);eq(snap(c),initial);
   c.TM.FieldPipes.ledgerPush=saved;d.next();assert.equal(d.act(remove).ok,true);
   assert.equal(target(c)._fieldLedger.status[7].why,'状态「'+id.slice(0,16)+'」除');
   assert.equal(target(c)._fieldLedger.minxin[0].why,'旁账');
   assert.equal(d.w.book.size(),2);
 },
 overflow(){
   const c=real(), d=make(c);loaded(d);
   const x={...add, name:'罕见丰年一',econPct:1e180,minxinPerTurn:0};
   assert.equal(d.act(x).ok,true,'引擎能表示的正倍率不要人为限顶');
   assert.equal(c.TM.RegionStatus.econMult(target(c)),1.05e180);
   vm.runInContext(fs.readFileSync(path.join(WEB,'tm-fiscal-engine.js'),'utf8'),c,{filename:'tm-fiscal-engine.js'});
   target(c).economyBase={farmland:100000};
   const assessment=()=>c.FiscalEngine.assessTax(target(c),{base:'land',rate:.1},{});
   const beforeTax=assessment();
   assert.ok(Number.isFinite(beforeTax)&&beforeTax>1e183,'真实征收估算应读到这笔高额而可表示的正倍率');
   const afterFirst=snap(c);
   d.next();reject(d.act({...x,name:'罕见丰年二'}),/组合.*精度/);
   assert.equal(c.TM.RegionStatus.econMult(target(c)),1.05e180);
   eq(snap(c),afterFirst);assert.equal(d.w.book.size(),1);assert.equal(assessment(),beforeTax);
   const m=real(), z=make(m);loaded(z);
   assert.equal(z.act({...x,econPct:1e152}).ok,true);
   z.next();reject(z.act({...x,name:'四位舍入时才爆',econPct:1e153}),/组合.*精度/);
   const dest=target(m); z.next();assert.equal(z.act({...x,name:'实减尽',econPct:-1}).ok,true);
   assert.equal(m.TM.RegionStatus.econMult(dest),0,'确实把地方岁入减尽仍是真零');
   const q=real(), e=make(q);loaded(e);
   // Old saves are not rewritten; a referee can explicitly remove the one offending event.
   const old={...Fx,kind:'event',source:'ai',id:'extreme-old',name:'旧乘子爆表',econPct:1e308};
   target(q).statusEffects.push(old);
   e.next();e.read();e.next();
   assert.equal(e.act({region:'e-zhou',action:'remove',id:old.id,reason:'风云确已消解'}).ok,true);
   assert.equal(q.TM.RegionStatus.econMult(target(q)),1.05);
 }
};

async function legacy(){
 const c=golden.buildSandbox(), eb=[], mem=[];golden.installCommonStubs(c,eb,mem);
 c.GM={...golden.makeBaseGM(),adminHierarchy:openTree()};c.P.adminHierarchy=openTree();
 for(const f of ['tm-field-pipelines.js','tm-sim-time.js','tm-region-status.js'])
    vm.runInContext(fs.readFileSync(path.join(WEB,f),'utf8'),c,{filename:f});
 const scenarios=[
  {region:'e-zhou',kind:'player',name:'筑堤告成',econPct:.12,durationTurns:2,reason:'旧回写圣裁'},
  {region:'同名州',kind:'disaster',name:'不落猜名',econPct:-.5},
  {region:'e-zhou',action:'remove',name:'修堤之利',reason:'旧路允许按名消解'},
  {region:'w-zhou',kind:'event',name:'岁入不得为负',econPct:-1.3},
  {region:'w-zhou',kind:'event',name:'当岁风顺',econPct:.08,durationDays:12}
 ];
 const ctx={input:{},prompt:{sc:{}},subcalls:{},results:{sc1:{...golden.makeP1(),region_status_changes:scenarios}},
   apply:{},followup:{},record:{},meta:{errors:[],warnings:[],timing:{},retries:{}}};
 await c.TM.Endturn.AI.apply.writeBack(ctx);
 // Old normalizer keeps its soft ledger failure behavior and literal ratio fallback.
 const compat={id:'compat',name:'旧引擎兼容'};
 vm.runInContext('TM.FieldPipes.ledgerPush=function(){throw Error("旧环账异常兼容");}',c);
 const oldApi=c.TM.RegionStatus;
 const a=oldApi.add(compat,{name:'旧丰年',kind:'event',econPct:1e180},c.GM);
 const b=oldApi.add(compat,{name:'旧丰年又一年',kind:'event',econPct:1e180},c.GM);
 const legacyFallback=oldApi.econMult(compat);
 assert.equal(legacyFallback,0);assert.ok(a&&b&&oldApi.remove(compat,a.id,undefined,c.GM));assert.equal(compat._fieldLedger,undefined);
 const evidence=plain({east:target(c).statusEffects,west:distant(c).statusEffects,eb,fail:c.GM._semanticWriteFailures||[],errors:ctx.meta.errors,
   legacyFallback, softLedger:compat});
 eq(evidence.east.map(f=>[f.kind,f.name,f.expiresDay-f.startDay]),[['player','筑堤告成',60]]);
 eq(evidence.west.map(f=>f.name),['修堤之利','当岁风顺']);
 console.log('[legacy-region-status]',JSON.stringify(evidence));
}
async function saveProbe(){
 const start=require('./smoke-start-game-data-integrity'), c=start.loadGame(null);
 c.P.ai.key=c.P.ai.url=c.P.ai.model='';
 c.fetch=async()=>{throw Error('deterministic save test forbids Internet');};if(c.TM_SaveDB)c.TM_SaveDB.save=async()=>true;
 const g=seed(), sc={id:'mini-w02-regions',name:'地方存读试卷',isFullyDetailed:true,keju:{tiers:[]},playerInfo:{characterId:'pc',characterName:'玩家',factionName:'东'},
   characters:g.chars.map(x=>({...x,isPlayer:x.id==='pc'})),factions:g.facs,adminHierarchy:openTree()};
 try{
  c.P.scenarios.push(sc);c.doActualStart(sc.id);
  for(let i=0;i<100&&!c.__entered;i++)await new Promise(r=>setTimeout(r,20));
  assert.ok(c.__entered&&c.GM.sid===sc.id);
  assert.ok(c.TM.Referee.Writes.now(pref),'真开局从剧本导入区划');
  const d=make(c);loaded(d);const result=d.act();
  assert.ok(result.ok&&result.changed,JSON.stringify(result));
  const id=d.w.book.of('m1')[0].status.id;
  const old=c.GM, get=()=>c.TM.Referee.Writes.regionStatusTarget('e-zhou').div.statusEffects.find(x=>x.id===id);
  const fx=plain(get()),state=plain(c._buildSaveState({format:'idb',detach:true}));
  await c.fullLoadGame({gameState:state},{source:'w02-status-smoke'});
  assert.notEqual(c.GM,old);eq(get(),fx);
  c.TM.RegionStatus.expireByDay(c.GM,fx.expiresDay-1);assert.ok(get());
  c.TM.RegionStatus.expireByDay(c.GM,fx.expiresDay);assert.equal(get(),undefined);
 }finally{start.stop();}
 console.log('PASS 真开局/保存/重载读到同一状态，第 15 游戏日到期，不按回合猜');
}
(async()=>{
 if(process.argv.includes('--legacy'))return legacy();
 const isolated=process.argv.find(a=>a.startsWith('--audit='));
 if(isolated){audit[isolated.slice(8)]();process.exit(0);}
 tests();
 for(const [name,run] of Object.entries(audit)){run();console.log('PASS independent audit '+name);}
 await saveProbe();
 process.exit(0);
})().catch(e=>{console.error(e.stack||String(e));process.exit(1);});
