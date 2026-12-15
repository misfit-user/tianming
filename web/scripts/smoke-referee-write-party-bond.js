#!/usr/bin/env node
'use strict';
const A=require('node:assert/strict'),{boot,plain}=require('./lib-referee-stub');
function use(c){
 const R=c.TM.Referee,w=R.Writes.create(),tool=w.tools.find(t=>t.name==='partyBond');A.ok(tool);
 const docket=R.Docket.create([{title:'检核两党近情'}]);docket.activate('m1');
 const seen=R.seenBook(()=>true);let round=0;
 function ctx(){const receiptId='r'+(++round);return {docket,round,receiptId,seen:seen.bind(receiptId,round)};}
 return {w,read(pair='a|b'){return R.Writes.show(ctx(),'partyBond:'+pair);},act(v){return plain(tool.handler(v,ctx()));}};
}
function fixture(){
 const c=boot('http://127.0.0.1:9/v1/messages',{before:['tm-utils.js','tm-change-queue.js','tm-indices.js','tm-party-goals.js','tm-social-foundation.js',
 'tm-ai-change-pathutils.js','tm-ai-change-army.js','tm-ai-change-narrative.js','generated/tm-ai-change-applier.bundle.js',
 'tm-ai-apply-deaths.js','tm-endturn-apply.js','tm-native-scope.js'],after:['tm-referee-writes.js','tm-referee-write-party.js'],
 globals:{SettlementPipeline:{register(){}},addEB(){throw Error('本刀不能发消息');},_dbg(){},escHtml:String,getTSText:()=>''}});
 const p=(id,name)=>({id,name,factionId:'e',influence:50,cohesion:62,enemies:[],allies:[],currentAgenda:'旧'});
 const s=name=>({name,alliedWith:[],conflictWith:[],historyLog:[]});
 c.GM={turn:5,chars:[],armies:[],classes:[],facs:[{id:'e',name:'东',isPlayer:true},{id:'w',name:'西'}],
  parties:[p('a','清流'),p('b','书院'),p('c','言官')],partyState:{清流:s('清流'),书院:s('书院'),言官:s('言官')},evtLog:[],_turnReport:[]};
 c.P.playerInfo={factionId:'e',factionName:'东'};c.buildIndices();return c;
}
const row={party:'a',target:'b',side:'e',relation:'ally',reason:'共同上书'};
const snap=c=>{const v=plain(c.GM);delete v._indices;return JSON.stringify(v);};
function reject(r){A.equal(r.ok,false,JSON.stringify(r));A.ok(!r.changed);}
function check(g,a,b,rel){
 for(const [n,o]of [[a,b],[b,a]]){
  const p=g.parties.find(v=>v.name===n),s=g.partyState[n];
  for(const list of [p.allies,s.alliedWith])A.equal(list.includes(o),rel==='ally');
  for(const list of [p.enemies,s.conflictWith])A.equal(list.includes(o),rel==='rival');
  A.equal(s.historyLog.at(-1).field,'relation');
 }
}
function basic(){
 const c=fixture(),d=use(c),g=c.GM;
 g.partyState.清流.historyLog=Array.from({length:16},(_,i)=>({turn:0,i}));
 const before=snap(c);reject(d.act(row));A.equal(snap(c),before);
 for(const v of [{target:'a'},{party:'清流'},{side:'w'},{target:'外'},{relation:'error'},{influence_delta:3},{reason:'甲'.repeat(41)}]){
  reject(d.act({...row,...v}));A.equal(snap(c),before);
 }
 A.ok(d.read('b|a'));
 const r=d.act(row);A.ok(r.ok,JSON.stringify(r));check(g,'清流','书院','ally');reject(d.act(row));
 A.equal(g.partyState.清流.historyLog.length,16);A.equal(g.partyState.清流.historyLog[0].i,1);
 for(const rel of ['rival','neutral']){
  const change={...row,party:'b',target:'a',relation:rel};reject(d.act(change));
  const r=d.act({...change,again:'另据新报'});A.ok(r.ok,JSON.stringify(r));check(g,'清流','书院',rel);
 }
 c.TM.SocialFoundation.syncPartyTruth(g);check(g,'清流','书院','neutral');A.equal(d.w.book.size(),3);
 for(const alias of ['清议派','清-流']){
  const c=fixture(),g=c.GM,d=use(c),[a,b]=g.parties;a.aliases=['清议派'];
  a.enemies=['书院'];g.partyState.清流.conflictWith=['书院'];
  b.enemies=['清流',alias];g.partyState.书院.conflictWith=['清流'];
  d.read();const r=d.act({...row,relation:'neutral'});A.ok(r.ok,JSON.stringify(r));
  A.equal(b.enemies.length,0);A.equal(a.enemies.length,0);
  g.classes=[{name:'士绅',supportingParties:['清流'],demands:'守成',satisfaction:31}];
  c.TM.PartyGoals.deriveFromClassDemands(g,{turn:g.turn});
  A.ok(!(b.goals||[]).some(z=>z.kind==='counterClassDemand'));
 }
 const t=fixture(),f=use(t);f.read();t.GM.partyState.书院.historyLog.push({turn:5,reason:'新报'});
 const snapshot=snap(t);reject(f.act(row));A.equal(snap(t),snapshot);A.ok(f.act(row).ok);
 for(const mutate of [
  g=>{g.parties[0]._dissolvedTurn=3;},g=>{g.parties[0].status='已解散';},g=>{g.parties[0].mergedWith='他党';},
  g=>{g.parties[0].aliases=['学社'];g.parties[2].alias='学社';g.parties[1].enemies=['清流','学社'];g.partyState.书院.conflictWith=['清流'];g.parties[0].enemies=['书院'];g.partyState.清流.conflictWith=['书院'];},
  g=>{delete g.partyState.书院;},g=>{g.partyState.书院.factionId='w';},g=>{g.parties[2].name='书院';},
  g=>{g.parties[1].id='a';},g=>{g._indices.partyByName.delete('清流');},
  g=>{g.partyState.清流.conflictWith=['书院'];},g=>{g.partyState.书院.alliedWith=['清流'];},
  g=>{g.parties[1].rivalParty='清流';},g=>{g.parties[0].enemies=['书院(早年)'];},
  g=>{g.partyState.清流.neutralWith=['书院'];},g=>{g.partyState.清流.historyLog=g.partyState.言官.historyLog;},
  g=>{g.partyState.清流.alliedWith=[{name:'书院'}];},g=>{g.parties[0].allies=['书院','书院'];},
  g=>{g.parties[1].allies=g.parties[2].allies;},g=>{g.partyState.书院.historyLog='坏';},
  g=>{g.parties[1].factionId='w';g.partyState.书院.factionId='w';}
 ]){
  const c=fixture(),d=use(c);mutate(c.GM);const s=snap(c);d.read();reject(d.act(row));A.equal(snap(c),s);A.equal(d.w.book.size(),0);
 }
 for(const fault of [(old)=>true,(old,...v)=>{old(...v);throw Error('中断');},(old,...v)=>{old(...v);return false;},(old,...v)=>old(...v)]){
  const c=fixture(),g=c.GM,d=use(c),sink=c.TM.Endturn.AI.apply,old=sink.landPartyRelation;
  g.nativeWorld={parties:g.parties,classes:[],events:[],scope:{factionId:'e',partyIds:['a','b','c']}};
  c.TM.NativeScope.bind(g);d.read();const prior=snap(c);
  sink.landPartyRelation=(...v)=>{const ok=fault(old,...v);g.partyState.言官.historyLog.push({turn:5});return ok;};
  reject(d.act(row));A.equal(snap(c),prior);A.equal(d.w.book.size(),0);
  sink.landPartyRelation=old;A.ok(d.read());A.ok(d.act(row).ok);A.equal(g.parties[1],g.nativeWorld.parties[1]);
 }
 console.log('PASS 双方正册和近账同步、归平不复燃、反向重发、过期事实、宿敌与一面账拒写，异常后原生可续写');
}
async function live(){
 const B=require('./smoke-start-game-data-integrity'),c=B.loadGame();
 c.P.ai.key=c.P.ai.url=c.P.ai.model='';c.fetch=async()=>{throw Error('no network');};
 if(c.TM_SaveDB){c.TM_SaveDB.save=async()=>true;c.TM_SaveDB.listChronicleRecords=async()=>[];}
 try{
  A.ok(B.attachTianqiMap(c));c.doActualStart('sc-tianqi7-1627');
  for(let i=0;i<180&&!c.__entered;i++)await new Promise(r=>setTimeout(r,30));A.ok(c.__entered);
  const a='楚党',b='昆党',id=n=>c.GM.parties.find(p=>p.name===n).id,party=id(a),target=id(b),pair=party+'|'+target;
  const d=use(c),side=c._tmPlayerFaction(c.GM,c.P).id;
  // 宣党原册虽仍有记录，已明确记为依附并被现役筛选排除。
  A.ok(c.GM.parties.find(p=>p.name==='宣党').mergedWith);
  A.ok(c.TM.Referee.PartyBond.view(id('宣党')+'|'+target).error);
  A.ok(d.read(pair),c.TM.Referee.PartyBond.view(pair).error);
  const rt={...row,party,target,side},r=d.act(rt);A.ok(r.ok,JSON.stringify(r));check(c.GM,a,b,'ally');
  c.TM.SocialFoundation.syncPartyTruth(c.GM);check(c.GM,a,b,'ally');
  const save=plain(c._buildSaveState({format:'idb',detach:true}));
  await c.fullLoadGame({gameState:save},{source:'referee-bond'});check(c.GM,a,b,'ally');
  const e=use(c);A.ok(e.read(pair));const v=e.act({...rt,relation:'neutral',reason:'呈文已撤'});A.ok(v.ok,JSON.stringify(v));
  c.TM.SocialFoundation.syncPartyTruth(c.GM);check(c.GM,a,b,'neutral');
  const save2=plain(c._buildSaveState({format:'idb',detach:true}));
  await c.fullLoadGame({gameState:save2},{source:'referee-bond-neutral'});check(c.GM,a,b,'neutral');
  console.log('PASS 天启楚党与昆党结盟→并账→正式存读→归平→并账→正式存读');
 }finally{B.stop();}
}
(async()=>{if(!process.argv.includes('--live'))basic();if(!process.argv.includes('--tiny'))await live();process.exit(0);})().catch(e=>{console.error((e.stack||String(e)).slice(0,1000));process.exit(1);});
