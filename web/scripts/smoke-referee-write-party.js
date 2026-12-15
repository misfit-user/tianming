#!/usr/bin/env node
// W03: official write path, real numeric engine, atomic faults, SC1 comparison and save/load.
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const {boot,plain,eq} = require('./lib-referee-stub');
const golden = require('./verify-writeback-golden');
const base = ['tm-utils.js','tm-change-queue.js','tm-indices.js','tm-relations.js','tm-dynamic-systems.js',
 'tm-ai-change-pathutils.js','tm-ai-change-army.js','tm-ai-change-narrative.js','generated/tm-ai-change-applier.bundle.js',
 'tm-ai-apply-deaths.js','tm-endturn-apply.js','tm-edict-effects.js','tm-native-scope.js'];
const ledger = p => ({name:p.name,influence:p.influence,cohesion:p.cohesion,alliedWith:['独立一党'],historyLog:[]});
const east = {id:'e',name:'东',isPlayer:true}, west = {id:'w',name:'西'};
const p = {id:'e-pty',name:'清议党',faction:'东',influence:90,cohesion:52.33,status:'旧况',leader:'甲'};
const input = {party:p.id,side:east.id,metric:'influence',direction:'升',degree:'极',reason:'论政获群臣相助'};
function seed(){
 const q = {id:'e-q',name:'议边党',factionId:'e',influence:22,cohesion:35};
 return {turn:3,_campaignId:'camp',_timelineId:'tl',chars:[],facs:[{...east},{...west}],armies:[],classes:[],
  parties:[{...p},q],partyState:{[p.name]:ledger(p),[q.name]:ledger(q)},
  evtLog:[],_turnReport:[],turnChanges:{variables:[],characters:[],factions:[],parties:[],classes:[],military:[],map:[]},
  guoku:{money:88},neitang:{money:7}};
}
function real(world=seed()){
 const c=boot('http://127.0.0.1:9/v1/messages',{before:base,after:['tm-referee-writes.js','tm-referee-write-party.js'],
  globals:{SettlementPipeline:{register(){}},addEB(){throw Error('本刀不能发消息');},_dbg(){},escHtml:String,getTSText:()=>''}});
 c.GM=world;c.P.parties=[{...p,id:'absent',faction:'西'}];c.buildIndices();return c;
}
function make(c){
 const R=c.TM.Referee, w=R.Writes.create(), tool=w.tools.find(t=>t.name==='partyFortune');
 assert.ok(tool,'正式党派消长写口须登记');
 const docket=R.Docket.create([{title:'论政获助'}]);docket.activate('m1');
 const seen=R.seenBook(()=>true);let round=0,id=0;
 const ctx=()=>{const receiptId='r'+(++id);return {docket,round,receiptId,seen:seen.bind(receiptId,round)};};
 return {w,next(){round++;},read(key='partyFortune:'+p.id){return R.Writes.show(ctx(),key);},act(args=input){return plain(tool.handler(args,ctx()));}};
}
const actual=c=>c.GM.parties[0], mirror=c=>c.GM.partyState[p.name];
function snap(c){
 const g=plain(c.GM), cp=plain(c.P);delete g._indices;delete cp._indices;
 return {g,p:cp};
}
function read(d){d.next();assert.ok(d.read());d.next();}
function reject(r,re){
 assert.equal(r.ok,false,JSON.stringify(r));assert.equal(Boolean(r.changed),false);
 if(re)assert.match(r.reason,re);
}
function successful(r){assert.ok(r.ok&&r.changed,JSON.stringify(r));}
function main(){
 {
  const c=real(),d=make(c),before=snap(c);
  c.GM._indices.partyByName.delete(p.name);reject(d.act(),/索引/);eq(snap(c),before);
  c.GM._indices.partyByName.set(p.name,actual(c));c.GM.parties[0]={...actual(c)};
  reject(d.act(),/索引/);eq(snap(c),before);
  c.GM._indices.partyByName.set(p.name,c.GM.parties[1]);reject(d.act(),/索引/);eq(snap(c),before);
 }
 {
  const c=real(),g=c.GM,d=make(c);
  g.nativeWorld={parties:g.parties.map(x=>Object.assign(x,{factionId:'e'})),classes:[],events:[],
   scope:{factionId:'e',partyIds:g.parties.map(p=>p.id)}};
  c.TM.NativeScope.bind(g);read(d);
  const t=c.TM.EdictEffects,old=t.partyNumeric;
  t.partyNumeric=(...a)=>{old(...a);throw Error('原生近账中断');};
  reject(d.act(),/原生近账中断/);
  assert.equal(actual(c).influence,90);assert.equal(c.findPartyByName(p.name),g.nativeWorld.parties[0]);
  assert.equal(actual(c),g.nativeWorld.parties[0]);assert.equal(mirror(c).influence,90);
  t.partyNumeric=old;read(d);successful(d.act());assert.equal(g.nativeWorld.parties[0].influence,100);
 }
 for (const switched of [false,true]){
  const c=real(),d=make(c);delete actual(c).faction;
  c.GM.playerInfo={factionId:'w',factionName:'西'};
  if(switched){
   c.GM.facs[0].isPlayer=false;c.GM.facs[1].isPlayer=true;c.GM.adminHierarchy={player:{factionId:'e'}};
  }
  const before=snap(c);assert.equal(d.read(),null);reject(d.act({...input,side:'w'}));eq(snap(c),before);
 }
 {
  const c=real(), d=make(c), before=snap(c);
  d.next();assert.match(d.read().text,/清议党.*影响力 90.*凝聚力 52.33/);
  reject(d.act(),/写前先看/);eq(snap(c),before);
  d.next();const got=d.act();successful(got);
  assert.match(got.text,/90 → 100.*请求 18.*实落 10/);
  const expected=plain(before), updated=expected.g.parties[0], near=expected.g.partyState[p.name];
  updated.influence=100;updated._edictInfluenceBudget={turn:3,net:10};near.influence=100;near._synced_influence=100;
  near.historyLog.push({turn:3,field:'influence',delta:10,reason:input.reason});
  expected.g.turnChanges.parties.push({name:p.name,changes:[{field:'influence',oldValue:90,newValue:100,reason:input.reason}]});
  eq(snap(c),expected);
  const e=d.w.book.of('m1')[0];assert.equal(e.before,90);assert.equal(e.after,100);assert.equal(e.requested,18);assert.equal(e.delta,10);
  let x=snap(c);d.next();const cap=d.act();assert.ok(cap.ok&&!cap.changed,JSON.stringify(cap));eq(snap(c),x);assert.equal(d.w.book.size(),1);

  successful(d.act({...input,party:p.name,side:east.name,metric:'cohesion',degree:'轻'}));assert.equal(actual(c).cohesion,54.33);
  x=snap(c);reject(d.act({...input,metric:'cohesion',degree:'轻'}),/疑似重复/);eq(snap(c),x);
  successful(d.act({...input,metric:'cohesion',again:'另一批谏官公开声援'}));assert.equal(actual(c).cohesion,67.33);assert.equal(actual(c)._cohesionCalibrationBudget.net,15);
  x=snap(c);
  const spent=d.act({...input,metric:'cohesion',again:'幅度用尽不记新账'});
  assert.ok(spent.ok&&!spent.changed,JSON.stringify(spent));eq(snap(c),x);
  assert.equal(actual(c)._edictInfluenceBudget.net,10);
  successful(d.act({...input,metric:'influence',direction:'降'}));assert.equal(actual(c).influence,85);assert.equal(actual(c)._edictInfluenceBudget.net,-5);

  c.GM.turn++; d.next();
  reject(d.act({...input,metric:'cohesion',degree:'轻',again:'下回合'}),/以后.*变/);
  d.next();successful(d.act({...input,metric:'cohesion',degree:'轻',again:'下回合'}));assert.equal(actual(c)._cohesionCalibrationBudget.turn,4);
  console.log('PASS 先看后写、按编号与全名、实数回执、精度、单笔/回合净限额、边界零写入；全世界对比只动有关实账');
 }
 {
  const c=real(),d=make(c);read(d);
  const before=snap(c);
  for(const [row,re] of [
   [{...input,side:'w'},/不在/],[{...input,party:'absent',side:'西'},/没有.*党派的账/],[{...input,side:''},/须写明/],
   [{...input,metric:'officeWeight'},/不写聚合量/],[{...input,metric:'status'},/只收影响力/],
   [{...input,new_leader:'乙'},/不收/],[{...input,path:'vars.乱.value'},/不收/],
   [{...input,metric:'__proto__'},/只收/],[{...input,delta:4},/不收/],
   [{...input,direction:'加'},/方向/],[{...input,degree:18},/轻重/],[{...input,degree:Infinity},/有限数/],[{...input,reason:''},/缘由/]
  ]) {reject(d.act(row),re);eq(snap(c),before);}
  assert.equal(d.w.book.size(),0);
  c.GM.parties.push({...p,id:'w-pty',faction:'西'});
  const twins=snap(c);
  reject(d.act(),/同名/);reject(d.act({...input,party:'w-pty',side:'w'}),/同名/);eq(snap(c),twins);
  c.GM.parties.pop(); c.GM.parties.push({...p,name:'另派'});
  reject(d.act(),/有2个/);
  c.GM.parties.pop();
  actual(c).factionId='e';actual(c).faction='西';reject(d.act(),/所属.*冲突/);
  actual(c).faction='东';
  mirror(c).factionId='w';reject(d.act(),/归属不符/);delete mirror(c).factionId;
  const missing=c.GM.partyState[p.name];delete c.GM.partyState[p.name];reject(d.act(),/没有这党/);c.GM.partyState[p.name]=missing;
  mirror(c).influence=91;reject(d.act(),/待并账/);mirror(c).influence=90;
  delete actual(c).id;d.next();assert.ok(d.read('partyFortune:'+p.name));d.next();successful(d.act({...input,party:p.name,degree:'轻'}));
  console.log('PASS 拒绝错方、同名共账、重复 ID、伪镜像/缺账、未并变化、聚合和越权键；能落无编号唯一旧党');
 }
 {
  const c=real(), d=make(c);read(d);
  mirror(c).historyLog.push({turn:3,reason:'变动不在文字概要'});
  const changed=snap(c);
  reject(d.act(),/实账发生变化|以后.*变/);eq(snap(c),changed);
  d.next();
  const preview=c.TM.Referee.PartyFortune.target(p.id,'e'), row={...input,expected:preview.signature};
  const batch={_landPartyFortune:true,_strictValidation:true,party_changes:[row]};
  for(const bad of [
   {...batch,_landRegionStatusChanges:true},{...batch,_commitMode:'per-item'},{...batch,narrative:'包含其它事项'},
   {...batch,party_changes:[{...row,_edictRef:'x'}]},{...batch,party_changes:[row,row]},
   {...batch,party_changes:[{...row,expected:'[]'}]},{...batch,party_changes:[{...row,side:'东'}]}
  ]) {assert.equal(c.applyAITurnChanges(bad).ok,false);eq(snap(c),changed);}
  const T=c.TM.EdictEffects, realApply=T.partyNumeric;
  T.partyNumeric=()=>({ok:true,old:90,new:100,delta:10});
  reject(d.act(),/与预计不符/);eq(snap(c),changed);
  T.partyNumeric=(G,party,field,delta,why)=>{
   const r=realApply(G,party,field,delta,why);G.parties[1].influence++;return r;
  };
  reject(d.act(),/与预计不符/);eq(snap(c),changed);
  T.partyNumeric=(...args)=>{realApply(...args);throw Error('近账途中失效');};
  reject(d.act(),/途中失效/);eq(snap(c),changed);
  assert.equal(d.w.book.size(),0);
  T.partyNumeric=realApply;successful(d.act());
  assert.equal(c.GM.partyState[p.name].historyLog.length,2);
  console.log('PASS 非公开实账也须重看；独立一条禁止混合批、错指向和旧签名；假成功、串账、半路抛错全回滚');
 }
 {
  const c=real(),d=make(c);
  mirror(c).historyLog=Array.from({length:16},(_,i)=>({turn:2,i}));
  const old=plain(mirror(c).historyLog);
  read(d);successful(d.act());
  assert.equal(mirror(c).historyLog.length,16);eq(mirror(c).historyLog.slice(0,15),old.slice(1));
  console.log('PASS 同原始近账环保留最近 16 笔');
 }
 {
  const c=real(), foreign={id:'w-pty',name:'西议党',factionId:'w',influence:42,cohesion:50};
  c.GM.partyState[foreign.name]=ledger(foreign);
  c.GM.parties.push(foreign);c.buildIndices();
  const d=make(c), ask={...input,party:foreign.id,side:'w'};
  reject(d.act(ask),/归属不符/); // no faction on mirror: legacy name key only proves player's side
  c.GM.partyState[foreign.name].factionId='w';
  d.next();assert.ok(d.read('partyFortune:'+foreign.id));d.next();successful(d.act(ask));
  assert.equal(foreign.influence,57);assert.equal(actual(c).influence,90);

  const v=real(), hidden={...foreign,name:p.name};
  const local=v.GM.parties.map(x=>Object.assign(x,{factionId:'e'}));
  v.GM.nativeWorld={parties:local.concat(hidden),classes:[],events:[],scope:{factionId:'e',partyIds:local.map(x=>x.id)}};
  v.TM.NativeScope.bind(v.GM);
  const n=make(v), sharedName=snap(v);
  n.next();assert.equal(n.read(),null);reject(n.act(),/同名/);eq(snap(v),sharedName);
  hidden.name='西议党';
  reject(n.act(ask),/没有.*党派的账/);
  read(n);successful(n.act());assert.equal(local[0].influence,100);assert.equal(hidden.influence,57);
  console.log('PASS 外方须有明确现成账；原生视图锁定纳入名册的本方对象并挡住隐藏跨方同名');
 }
}
async function legacy(){
 const c=golden.buildSandbox(),eb=[],mem=[];golden.installCommonStubs(c,eb,mem);
 const g=seed();
 c.GM={...golden.makeBaseGM(),parties:g.parties,partyState:g.partyState};
 c.P.parties=[];
 const fx='tm-edict-effects.js';vm.runInContext(fs.readFileSync(path.join(__dirname,'..',fx),'utf8'),c,{filename:fx});
 const ctx={input:{},prompt:{sc:{}},subcalls:{},results:{sc1:{...golden.makeP1(),
  party_changes:[{name:p.name,influence_delta:9,cohesion_delta:-2,new_status:'新的旧路状态',reason:'旧路原样'}]}},
  apply:{},followup:{},record:{},meta:{errors:[],warnings:[],timing:{},retries:{}}};
 await c.TM.Endturn.AI.apply.writeBack(ctx);
 const row=c.GM.parties.find(q=>q.id===p.id);
 assert.equal(row.influence,99);assert.equal(row.cohesion,50.33);assert.equal(row.status,'新的旧路状态');
 assert.equal(c.GM.partyState[p.name]._synced_influence,99);
 console.log('PASS 旧回合主写回继续接受原党派字段和作用范围，不经裁判工具');
}
async function saveProbe(){
 const start=require('./smoke-start-game-data-integrity'), c=start.loadGame();
 c.P.ai.key=c.P.ai.url=c.P.ai.model='';
 c.fetch=async()=>{throw Error('W03 测试不访问外网');};
 if(c.TM_SaveDB)c.TM_SaveDB.save=async()=>true;
 const sid='sc-tianqi7-1627', name='东林党', id='pty_mp9rsc3j26lyb';
 try {
  start.attachTianqiMap(c);c.doActualStart(sid);
  for(let i=0;i<150&&!c.__entered;i++)await new Promise(r=>setTimeout(r,20));
  assert.ok(c.__entered&&c.GM.sid===sid,'天启官方开局须通过');
  const d=make(c);d.next();const now=d.read('partyFortune:'+id);assert.ok(now && now.text.includes(name));d.next();
  const get=()=>c.GM.parties.find(q=>q.id===id), before=get().influence;
  successful(d.act({party:id,side:'明朝廷',metric:'influence',direction:'升',degree:'轻',reason:'验证完整存读链'}));
  assert.equal(get().influence,before+2);assert.equal(c.GM.partyState[name]._synced_influence,before+2);
  const old=c.GM, roll=plain(get()._edictInfluenceBudget), hist=plain(c.GM.partyState[name].historyLog);
  // 先按原次序开官卷和落账，再等明示不支持 IndexedDB 的夹具实际回执；勿让同步快照挤压回调。
  // 不接受 SAVE_OPEN_TIMEOUT，也不替换 SaveDB.open 或正式存读流程。
  await assert.rejects(c.TM_SaveDB.open(),e=>e&&e.message==='stub·no-idb'&&!e.code);
  assert.equal(c.GM,old);
  const saved=plain(c._buildSaveState({format:'idb',detach:true}));
  await c.fullLoadGame({gameState:saved},{source:'w03-party-smoke'});
  assert.notEqual(c.GM,old);assert.equal(get().influence,before+2);
  eq(get()._edictInfluenceBudget,roll);eq(c.GM.partyState[name].historyLog,hist);
  assert.equal(c.GM.partyState[name]._synced_influence,before+2);
 } finally {start.stop();}
 console.log('PASS index.html 正式装载、天启正式开局，实账/镜像/回合限额/近账随存读保留');
}
(async()=>{
 if(!process.argv.includes('--legacy'))main();
 await legacy();
 if(!process.argv.includes('--legacy') && !process.argv.includes('--unit'))await saveProbe();
 process.exit(0);
})().catch(e=>{console.error(e.stack||String(e));process.exit(1);});
