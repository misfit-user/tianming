#!/usr/bin/env node
'use strict';
const A=require('node:assert/strict'),{boot,plain}=require('./lib-referee-stub');
function use(c){
 const R=c.TM.Referee,w=R.Writes.create(),tool=w.tools.find(t=>t.name==='partyAgenda');A.ok(tool);
 const docket=R.Docket.create([{title:'检核议程'}]);docket.activate('m1');
 const seen=R.seenBook(()=>true);let round=0;
 function ctx(){const receiptId='r'+(++round);return {docket,round,receiptId,seen:seen.bind(receiptId,round)};}
 return {w,read(pair='a'){return R.Writes.show(ctx(),'partyAgenda:'+pair);},act(v){return plain(tool.handler(v,ctx()));}};
}
function fixture(){
 const c=boot('http://127.0.0.1:9/v1/messages',{before:['tm-utils.js','tm-change-queue.js','tm-indices.js','tm-party-goals.js','tm-social-foundation.js',
 'tm-ai-change-pathutils.js','tm-ai-change-army.js','tm-ai-change-narrative.js','generated/tm-ai-change-applier.bundle.js',
 'tm-ai-apply-deaths.js','tm-endturn-apply.js','tm-native-scope.js'],after:['tm-referee-writes.js','tm-referee-write-party.js'],
 globals:{SettlementPipeline:{register(){}},addEB(){throw Error('本刀不能发消息');},_dbg(){},escHtml:String,getTSText:()=>''}});
 const p=(id,name)=>({id,name,factionId:'e',influence:50,cohesion:62,enemies:[],allies:[],currentAgenda:'旧',shortGoal:'短期'});
 const s=name=>({name,alliedWith:[],conflictWith:[],historyLog:[]});
 c.GM={turn:5,chars:[],armies:[],classes:[],facs:[{id:'e',name:'东',isPlayer:true},{id:'w',name:'西'}],
  parties:[p('a','清流'),p('b','书院'),p('c','言官')],partyState:{清流:s('清流'),书院:s('书院'),言官:s('言官')},evtLog:[],_turnReport:[]};
 c.P.playerInfo={factionId:'e',factionName:'东'};c.buildIndices();return c;
}
const row={party:'a',side:'e',agenda:'请减关税',reason:'商路始复'};
const snap=c=>{const v=plain(c.GM);delete v._indices;return JSON.stringify(v);};
function reject(r){A.equal(r.ok,false,JSON.stringify(r));A.ok(!r.changed);}
function check(c,party,prev,shortGoal,inf,turn){
 const p=c.GM.parties.find(p=>p.id===party),h=p.agenda_history.at(-1);
 A.equal(p.currentAgenda,row.agenda);A.equal(p.shortGoal,shortGoal);A.equal(p.influence,inf);
 A.deepEqual(plain(h),{turn,agenda:row.agenda,outcome:row.reason,prev});
 const active=c.TM.PartyGoals.getActiveGoals(c.GM,p,{turn:turn+1,kind:'currentAgenda'});
 A.equal(active[0].text,row.agenda);A.equal(active[0].source,'referee-agenda');A.equal(active[0].priority,92);
 A.equal(p.currentAgenda,row.agenda);A.equal(p.shortGoal,shortGoal);
}
function basic(){
 const c=fixture(),d=use(c),g=c.GM,p=g.parties[0];
 g.classes=[{name:'商人',supportingParties:['清流']}];p.agenda_history=Array.from({length:19},(_,i)=>({i}));
 c.TM.PartyGoals.getActiveGoals(g,p,{turn:g.turn});
 const priorGoals=plain(p.goals),old=snap(c);
 reject(d.act(row));A.equal(snap(c),old);A.ok(d.read());
 for(const v of [{party:'清流'},{side:'w'},{party:'外'},{agenda:''},{agenda:'甲'.repeat(61)},{agenda:'旧'},{agenda:'短期'},
  {agenda:'甲  乙'},{reason:''},{reason:'乙'.repeat(121)},{influence_delta:7}]){reject(d.act({...row,...v}));A.equal(snap(c),old);}
 const r=d.act(row);A.ok(r.ok,JSON.stringify(r));A.equal(p.agenda_history.length,20);
 A.deepEqual(plain(p.goals.slice(1)),priorGoals);A.deepEqual(plain(p.goals[0].linkedClasses),['商人']);
 A.equal(p.goals[0].expiresTurn,g.turn+6);A.ok(d.read());A.equal(d.w.book.size(),1);
 reject(d.act({...row,agenda:'更改',again:'新报'}));check(c,'a','旧','短期',50,5);
 for(let now=6;now<=15;now++){
  const items=c.TM.PartyGoals.getActiveGoals(g,p,{turn:now,kind:'currentAgenda'});
  const goal=p.goals.find(v=>v.source==='referee-agenda');
  A.equal(goal.expiresTurn,11);A.equal(items.includes(goal),now<=11);
  A.equal(goal.status,now<=11?'active':'expired');
 }
 A.equal(p.agenda_history.filter(h=>h.goalKind==='currentAgenda'&&h.agenda===row.agenda).length,1);
 for(const alter of [g=>g.classes.push({name:'士绅',supportingParties:['清流']}),g=>{g.parties[0].shortGoal='新报';},g=>{g.turn++;}]){
  const c=fixture(),d=use(c);d.read();alter(c.GM);const prior=snap(c);
  reject(d.act(row));A.equal(snap(c),prior);A.ok(d.act(row).ok);
 }
 for(const key of ['唯一别名','本名优先','正册直列','两党同号','同号对象']){
  const c=fixture(),d=use(c),g=c.GM,[p,q]=g.parties;
  p.aliases=['联合议社'];if(key!=='唯一别名')q.aliases=[key==='本名优先'?'清流':'联合议社'];
  if(key==='正册直列')p.socialBase=['本方里民'];
  g.classes=[{name:'本方里民',factionId:'e',supportingParties:[key==='本名优先'?'清流':key==='同号对象'?{partyName:'联-合议社'}:'联合议社']}];
  const prior=snap(c);d.read();const r=d.act(row);
  if(key==='两党同号'||key==='同号对象'){reject(r);A.equal(snap(c),prior);}
  else{A.ok(r.ok,JSON.stringify(r));A.deepEqual(plain(p.goals[0].linkedClasses),['本方里民']);}
 }
 for(const mutate of [
  g=>{g.parties[0]._dissolvedTurn=3;},g=>{g.parties[0].status='已解散';},g=>{g.parties[0].mergedWith='他党';},
  g=>{g.classes=[{name:'商人',factionId:'w',supportingParties:['清流']}];},
  g=>{g.classes=[{name:'商人',factionId:'e',supportingParties:['清流']},{name:'商人',factionId:'w'}];},
  g=>{g.classes=[{name:'商人',factionId:'e',supportingParties:['清流']},{name:'商贾',aliases:['商人'],factionId:'w'}];},
  g=>{delete g.partyState.清流;},g=>{g.partyState.清流.factionId='w';},g=>{g.parties[1].name='清流';},
  g=>{g.parties[1].id='a';},g=>{g._indices.partyByName.delete('清流');},
  g=>{g.parties[0].goals={};},g=>{g.parties[0].partyGoals=[];},g=>{g.parties[0].agenda_history=[null];},
  g=>{g.parties[0].agenda_history=Array.from({length:20},()=>({}));},g=>{g.parties[0].agenda_history=g.parties[1].agenda_history=[];},
  g=>{g.parties[0].goals=g.parties[1].goals=[];},g=>{g.parties[0].currentAgenda=null;},
  g=>{g.parties[0]._agendaTurn=g.turn+1;},g=>{g.parties[0].goals=[{id:'pre',kind:'currentAgenda',party:'清流',text:'旧',priority:92,status:'active'}];},
  g=>{g.parties[0].goals=[{id:'pre',kind:'currentAgenda',party:'清流',text:row.agenda,priority:70,status:'expired'}];}
 ]){
  const c=fixture(),d=use(c);mutate(c.GM);const s=snap(c);d.read();reject(d.act(row));A.equal(snap(c),s);A.equal(d.w.book.size(),0);
 }
 for(const fault of [()=>true,(old,...v)=>{old(...v);throw Error('中断');},(old,...v)=>{old(...v);return false;},(old,...v)=>old(...v)]){
  const c=fixture(),g=c.GM,d=use(c),sink=c.TM.Endturn.AI.apply,old=sink.landPartyAgenda;
  g.nativeWorld={parties:g.parties,classes:[],events:[],scope:{factionId:'e',partyIds:['a','b','c']}};
  c.TM.NativeScope.bind(g);d.read();const prior=snap(c);
  sink.landPartyAgenda=(...v)=>{const ok=fault(old,...v);g.parties[1].influence++;return ok;};
  reject(d.act(row));A.equal(snap(c),prior);A.equal(d.w.book.size(),0);
  sink.landPartyAgenda=old;A.ok(d.read());A.ok(d.act(row).ok);A.equal(g.parties[0],g.nativeWorld.parties[0]);
 }
 console.log('PASS 真实目标、保留旧目标与短期目标、关联阶层、次回合复读、过期依据、拒绝共账、原子拒写和原生再写');
}
async function live(){
 const B=require('./smoke-start-game-data-integrity'),c=B.loadGame();
 c.P.ai.key=c.P.ai.url=c.P.ai.model='';c.fetch=async()=>{throw Error('no network');};
 if(c.TM_SaveDB){c.TM_SaveDB.save=async()=>true;c.TM_SaveDB.listChronicleRecords=async()=>[];}
 try{
  A.ok(B.attachTianqiMap(c));c.doActualStart('sc-tianqi7-1627');
  for(let i=0;i<180&&!c.__entered;i++)await new Promise(r=>setTimeout(r,30));A.ok(c.__entered);
  const p=c.GM.parties.find(v=>v.name==='东林党'),party=p.id,prev=p.currentAgenda,st=p.shortGoal,inf=p.influence,turn=c.GM.turn;
  const d=use(c),side=c._tmPlayerFaction(c.GM,c.P).id;
  A.ok(d.read(party),c.TM.Referee.PartyAgenda.view(party).error);
  const r=d.act({...row,party,side});A.ok(r.ok,JSON.stringify(r));check(c,party,prev,st,inf,turn);
  c.TM.SocialFoundation.syncPartyTruth(c.GM);check(c,party,prev,st,inf,turn);
  const save=plain(c._buildSaveState({format:'idb',detach:true}));
  await c.fullLoadGame({gameState:save},{source:'referee-agenda'});check(c,party,prev,st,inf,turn);
  console.log('PASS 天启东林党议程转向→次回合读目标→并账→正式存读；影响力、短期目标不变');
 }finally{B.stop();}
}
(async()=>{if(!process.argv.includes('--live'))basic();if(!process.argv.includes('--tiny'))await live();process.exit(0);})().catch(e=>{console.error((e.stack||String(e)).slice(0,1000));process.exit(1);});
