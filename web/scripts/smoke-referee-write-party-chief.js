#!/usr/bin/env node
'use strict';
const A=require('node:assert/strict'),{boot,plain}=require('./lib-referee-stub');
function use(c,id='q'){
 const R=c.TM.Referee,w=R.Writes.create(),tool=w.tools.find(t=>t.name==='partyChief');A.ok(tool);
 const docket=R.Docket.create([{title:'同党改推'}]);docket.activate('m1');
 const seen=R.seenBook(()=>true);let round=0;
 function ctx(){const receiptId='r'+(++round);return {docket,round,receiptId,seen:seen.bind(receiptId,round)};}
 return {w,read(){return R.Writes.show(ctx(),'partyChief:'+id);},act(v){return plain(tool.handler(v,ctx()));}};
}
const row={party:'q',actor:'b',side:'e',reason:'同请清查河帑，公推继任'};
function create(c,a,b){
 const g=c.GM;
 const result=c.TM.SocialFormation.createParty(g,{id:'q',name:'清议乡社',leaderId:a.id,members:[b.id],reason:'同请清查河帑'});
 A.ok(result.ok,result.reason);
 if(c.ThreeSystemsExt)c.ThreeSystemsExt.initPartyState();
 else g.partyState.清议乡社={name:'清议乡社',historyLog:[]};
 g.turn++;c.buildIndices();return result.entity;
}
function fixture(){
 const c=boot('http://127.0.0.1:9/v1/messages',{before:['tm-utils.js','tm-change-queue.js','tm-indices.js','tm-party-goals.js',
  'tm-social-formation.js','tm-ai-change-pathutils.js','tm-ai-change-army.js','tm-ai-change-narrative.js',
  'generated/tm-ai-change-applier.bundle.js','tm-ai-apply-deaths.js','tm-endturn-apply.js','tm-native-scope.js'],
  after:['tm-referee-writes.js','tm-referee-write-party.js'],
  globals:{SettlementPipeline:{register(){}},addEB(){},_dbg(){},escHtml:String,getTSText:()=>''}});
 const g=c.GM={turn:3,chars:[{id:'a',name:'张知县',factionId:'e',alive:true},{id:'b',name:'李通判',factionId:'e',alive:true}],
  classes:[],armies:[],parties:[],facs:[{id:'e',name:'东',isPlayer:true},{id:'w',name:'西'}],partyState:{},evtLog:[],_turnReport:[]};
 c.P.playerInfo={factionId:'e',factionName:'东'};create(c,g.chars[0],g.chars[1]);return c;
}
function snap(c){const v=plain(c.GM);delete v._indices;return JSON.stringify(v);}
function reject(r){A.equal(r.ok,false,JSON.stringify(r));A.ok(!r.changed);}
function verify(p,a,b){
 A.equal(p.leader,b.name);A.equal(p.head,b.name);A.equal(p.leaderId,b.id);A.equal(a.partyRank,'成员');A.equal(b.partyRank,'党魁');
 for(const v of [a,b]){A.equal(v.partyId,p.id);A.equal(v.party,p.name);}
}
function tests(){
 // 原写口只改两个名字；留一份对照，确保未改日常整批行为。
 const z=fixture(),q=z.GM.parties[0],bad=[];
 A.equal(z.TM.AIChange.Narrative.applyStructuredPartyUpdate(z.GM,q,{name:q.name,updates:{leader:'b'}},bad),1);
 A.equal(q.leader,'李通判');A.equal(q.head,'李通判');A.equal(q.leaderId,'a');A.equal(z.GM.chars[0].partyRank,'党魁');
 const c=fixture(),g=c.GM,d=use(c),p=g.parties[0],[a,b]=g.chars,book=JSON.stringify(g.partyState);
 A.ok(d.read(),c.TM.Referee.PartyChief.view('q').error);
 const r=d.act(row);A.ok(r.ok,JSON.stringify(r));verify(p,a,b);A.equal(JSON.stringify(g.partyState),book);
 A.equal(d.w.book.size(),1);reject(d.act({...row,actor:'a',again:'再举'}));
 g.turn++;const dd=use(c);A.ok(dd.read());A.ok(dd.act({...row,actor:'a'}).ok);verify(p,b,a);
 for(const edit of [
  (p,a,b)=>b.isPlayer=true,(p,a,b,g,c)=>c.P.playerInfo.characterId=a.id,(p,a,b)=>b._fakeDeath=true,(p,a)=>a.alive=false,
  (p,a,b)=>b.factionId='w',(p,a,b)=>b.partyId='另册',(p,a,b)=>b.party='另册',(p,a,b)=>b.partyRank='次魁',
  (p,a)=>a.partyRank='党魁·上公',p=>p.leaderId='b',p=>p.leadership={chief:'张知县(某郡)'},
  p=>p.memberIds.reverse(),p=>p.members='李通判·张知县',p=>p.memberCount=12,p=>p._createdTurn=4,
  p=>p._dissolvedTurn=3,p=>p.status='已解散',p=>p.crossFaction=true,
  (p,a,b,g)=>g.chars.push({...b,id:'c'}),(p,a,b,g)=>g.chars.push({id:'c',name:'新客',party:p.name}),
  (p,a,b,g)=>g.parties.push({id:'other',name:'他党',members:b.name+'（松江）'}),
  (p,a,b,g)=>g._indices.charByName.set(a.name,b),(p,a,b,g)=>g._indices.charById.delete(b.id),
  (p,a,b,g)=>g.partyState.清议乡社.leader=a.name,(p,a,b,g)=>delete g.partyState.清议乡社
 ]){
  const c=fixture(),g=c.GM,d=use(c);edit(g.parties[0],g.chars[0],g.chars[1],g,c);
  const old=snap(c);A.equal(d.read(),null,String(edit));reject(d.act(row));A.equal(snap(c),old);
 }
 for(const extra of [{actor:'李通判'},{actor:'a'},{side:'w'},{leader:'b'},{influence:8},{reason:''}]){
  const c=fixture(),d=use(c),s=snap(c);d.read();reject(d.act({...row,...extra}));A.equal(snap(c),s);
 }
 const x=fixture(),v=use(x);v.read();x.GM.parties[0].cohesion--;const prior=snap(x);
 reject(v.act(row));A.equal(snap(x),prior);
 const direct={_strictValidation:true,_landPartyChief:true,party_updates:[{...row,expected:'stale'}]};
 for(const p of [direct,{...direct,changes:[]},{...direct,party_updates:[row,row]}]){
  reject(x.applyAITurnChanges(p));A.equal(snap(x),prior);
 }
 for(const corrupt of [()=>1,(old,...a)=>{old(...a);throw Error('中断');},
  (old,g,...a)=>{const n=old(g,...a);g._turnReport.push({});return n;}]){
  const c=fixture(),d=use(c),api=c.TM.AIChange.Narrative,old=api.applyStructuredPartyUpdate;
  d.read();const s=snap(c);api.applyStructuredPartyUpdate=(...a)=>corrupt(old,...a);
  reject(d.act(row));A.equal(snap(c),s);A.equal(d.w.book.size(),0);api.applyStructuredPartyUpdate=old;
  A.ok(d.read());A.ok(d.act(row).ok);
 }
 console.log('PASS 真正形成的党册换首、双向位阶、旧批对照、本人、兼党、重号、旁账、回滚');
}
async function live(){
 const B=require('./smoke-start-game-data-integrity'),c=B.loadGame();
 c.P.ai.key=c.P.ai.url=c.P.ai.model='';c.fetch=async()=>{throw Error('no network');};
 if(c.TM_SaveDB){c.TM_SaveDB.save=async()=>true;c.TM_SaveDB.listChronicleRecords=async()=>[];}
 try{
  A.ok(B.attachTianqiMap(c));c.doActualStart('sc-tianqi7-1627');
  for(let i=0;i<180&&!c.__entered;i++)await new Promise(r=>setTimeout(r,30));A.ok(c.__entered);
  const g=c.GM,a=c.findCharByName('李国普'),b=c.findCharByName('胡廷宴');
  A.ok(a&&b&&!a.party&&!b.party);
  const p=create(c,a,b),input={...row,side:c._tmPlayerFaction(g,c.P).id,actor:b.id},d=use(c);
  A.equal(c._ty3_getPartyLeader(p.name),a);A.ok(d.read(),c.TM.Referee.PartyChief.view('q').error);
  const result=d.act(input);A.ok(result.ok,JSON.stringify(result));verify(p,a,b);
  A.equal(c._ty3_getPartyLeader(p.name),b);
  const save=plain(c._buildSaveState({format:'idb',detach:true}));await c.fullLoadGame({gameState:save},{source:'referee-party-chief'});
  const after=c.GM.parties.find(v=>v.id===p.id);verify(after,c.findCharByName(a.name),c.findCharByName(b.name));
  A.equal(c._ty3_getPartyLeader(after.name).id,b.id);
  const next=use(c);A.ok(next.read());reject(next.act({...input,actor:a.id}));
  console.log('PASS 天启原创建入口→清议乡社李国普改推胡廷宴→廷议及正式存读核对三处，不代改本有党派');
 }finally{B.stop();}
}
(async()=>{if(!process.argv.includes('--live'))tests();if(!process.argv.includes('--tiny'))await live();process.exit(0);})().catch(e=>{console.error((e.stack||String(e)).slice(0,720));process.exit(1);});
