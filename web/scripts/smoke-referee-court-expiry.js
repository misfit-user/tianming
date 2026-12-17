'use strict';
// Native 常朝 close + old projection, then the real traditional referee entry.
// Only the world size, browser storage transport and model responses are fixtures.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const G=require('./verify-writeback-golden');
const {enter}=require('./lib-referee-rehearsal-storage');
const {tick}=require('./lib-storage-read-deadlines');
const clone=x=>JSON.parse(JSON.stringify(x));
const rows=g=>g._courtResolutions;
const request=(source,topic)=>({topic,forum:'常朝',decision:'复核原乡仓册',source_court_id:source,adopted_by_emperor:true,required_actions:['复核原乡仓册']});
const agenda=(topic,extras={})=>({title:topic,detail:'复核原乡仓册',presenter:'甲代表',...extras});
const corpus=fs.readFileSync(path.join(__dirname,'../tm-chaoyi-changchao-flows.js'),'utf8');
function normal(){
 const c=G.buildSandbox(),events=[];
 G.installCommonStubs(c,events,[]);
 c.GM=G.makeBaseGM();c.P.conf={courtResolutionMaxAge:2};
 c.addEB=(...args)=>{events.push(args);};
 vm.runInContext(corpus,c,{filename:'tm-chaoyi-changchao-flows.js'});
 return {c,events};
}
function register(c,item,action='approve'){
 c.state={decisions:[{item,action,label:action==='approve'?'准':'另议'}],attendees:['甲代表'],_isPostTurn:false,_transcript:[]};
 c.AGENDA=[];
 c._cc3_persistCourtRecord();
 return c.GM._courtRecords.at(-1);
}
async function oldWrite(c,notes=[]){
 c.GM._turnAiResults={subcall1q:{collective_resolutions:notes}};
 const p1=G.makeP1();p1.court_resolution_feedback=[];
 await c.TM.Endturn.AI.apply.writeBack({input:{},prompt:{sc:{}},subcalls:{},results:{sc1:p1},apply:{},followup:{},record:{},meta:{errors:[],warnings:[],timing:{},retries:{}}});
}
async function original(suffix=''){
 const {c,events}=normal(),g=c.GM;g.turn=1;g._courtRecords=[];g._courtResolutions=[];
 const title='核对乡仓'+suffix,record=register(c,agenda(title));
 assert.match(record.id,/^cc3_1_[0-9]+$/);assert.equal(record.decisions[0].approved,true);
 await oldWrite(c,[request(record.id,title)]);
 assert.equal(rows(g).length,1);assert.equal(rows(g)[0].sourceCourtId,record.id);
 assert.equal(rows(g)[0].status,'pending');assert.equal(rows(g)[0].topic,title);
 return {c,g,events,record:clone(record),resolution:clone(rows(g)[0])};
}
async function canonical(){
 const source=await original(),w=await enter({partial:'court-expiry'}),{game,B,db,c}=w,seen=[];
 c.load('tm-referee-write-public-ledger.js');
 c.P.conf.courtResolutionMaxAge=2;
 game._courtRecords=[source.record];game._courtResolutions=[source.resolution];
 c.addEB=(...a)=>seen.push(a);
 w.hook((conv,opt)=>{
  assert.doesNotMatch(JSON.stringify(conv.messages),/核对乡仓|复核原乡仓册/);
  if(opt.id==='referee-chronicle')assert.deepEqual(JSON.parse(conv.messages[0].text).rows,[]);
 });
 const originalRecord=clone(source.record),start=clone(source.resolution),done={...start,status:'lapsed',lapsedTurn:3};
 for(const expectedTurn of [2,3,4,5]){
  const t=await B.run(B.request().ticket);
  assert.equal(t.state,'committed',w.errors.join('\n'));
  const verifying=[game,...(await Promise.all(['autosave','slot_0'].map(k=>db.api.load(k)))).map(x=>x.gameState.GM)];
  for(const state of verifying){
   assert.equal(state.turn,expectedTurn);
   assert.equal(c.TM.SimTime.now(state),30*(expectedTurn-1));
   assert.deepEqual(clone(rows(state)),[expectedTurn>=4?done:start],
     'only the original verified case ages; the due case lapses once on its canonical turn');
   assert.deepEqual(clone(state._courtRecords),[originalRecord]);
   assert.doesNotMatch(JSON.stringify(state.shijiHistory),/核对乡仓|复核原乡仓册|决而不行/);
  }
 }
 assert(!seen.some(x=>x[0]==='朝议·搁置'),'the scoped transition never publishes a second story');
 assert.equal(w.online(),0);
 console.log('PASS actual public court approval expires once in the correct original referee turn and both save slots');
 const legacy=source.g;source.events.length=0;
 legacy.turn=2;await oldWrite(source.c);assert.equal(rows(legacy)[0].status,'pending');
 for(const n of [3,4]){legacy.turn=n;await oldWrite(source.c);}
 assert.deepEqual(clone(rows(legacy)[0]),done,'ordinary writeback ages at the exact same opening turn as before');
 assert.equal(source.events.filter(x=>x[0]==='朝议·搁置').length,1,'ordinary original notice still emitted once');
 console.log('PASS ordinary SC1 age and original notice unchanged');
}
async function unproven(){
 const base=await original(),w=await enter({partial:'court-expiry-negatives'}),{game,B,db,c}=w;
 c.load('tm-referee-write-public-ledger.js');
 c.P.conf.courtResolutionMaxAge=1;
 // Original producer refuses to sign a private agenda or a close that was not approved.
 const normalGame=base.g;normalGame.turn=1;
 const privateClose=register(base.c,agenda('乡仓秘奏',{private:true}));
 const nonApproval=register(base.c,agenda('另候原册'),'hold');
 assert.equal(privateClose.id,undefined);assert.equal(nonApproval.id,undefined);
 // Simulate incompatible imported entries: verify that none acquire authority
 // merely from a well-shaped projection or old record alongside it.
 const entry=(i,source,rec)=>({
  resolution:{...clone(base.resolution),topic:'原题'+i,id:'cr_1_'+i,sourceCourtId:source},
  record:rec?{...clone(base.record),id:source,
   decisions:[{...clone(base.record.decisions[0]),title:'原题'+i,source_court_id:source,...rec.decision}],
   adopted:[{...clone(base.record.adopted[0]),content:'原题'+i+'：复核原乡仓册'}],...rec.extra}:null
 });
 const samples=[
  entry(0,'cc3_1_501',null), // source agenda absent
  entry(1,'cc3_1_502',{decision:{approved:false,action:'hold'}}),
  entry(2,'cc3_1_503',{extra:{_secret:true}}),
  entry(3,'cc3_1_504',{}), // duplicate original source
  entry(4,'cc3_1_505',{}) // duplicate original projection
 ];
 game._courtRecords=samples.map(x=>x.record).filter(Boolean);
 game._courtRecords.push(clone(samples[3].record));
 game._courtResolutions=samples.map(x=>x.resolution);
 game._courtResolutions.push(clone(samples[4].resolution));
 const before=clone(rows(game)),orig=clone(game._courtRecords);
 for(const expectedTurn of [2,3]){
  const t=await B.run(B.request().ticket);
  assert.equal(t.state,'committed',w.errors.join('\n'));
  for(const state of [game,...(await Promise.all(['autosave','slot_0'].map(k=>db.api.load(k)))).map(x=>x.gameState.GM)]){
   assert.equal(state.turn,expectedTurn);
   assert.deepEqual(clone(rows(state)),before);
   assert.deepEqual(clone(state._courtRecords),orig);
  }
 }
 assert.equal(w.online(),0);
 console.log('PASS missing, unapproved, private and duplicate originals do not age or block ordinary progression');
}
async function stalled({alter=false,abort=false}={}){
 const src=await original('乙'),w=await enter({partial:'court-stalled-expiry'}),{game,B,db,c}=w;
 c.load('tm-referee-write-public-ledger.js');
 c.P.conf.courtResolutionMaxAge=1;
 game._courtRecords=[src.record];game._courtResolutions=[src.resolution];
 const turn=()=>B.run(B.request().ticket);
 assert.equal((await turn()).state,'committed',w.errors.join('\n'));
 const note='原册仍在复核';
 c.TM.Endturn.AI.apply.landCourtFeedback(rows(game)[0],{status:'stalled',note},true);
 const stalled=clone(rows(game)[0]),record=clone(game._courtRecords[0]);
 assert.equal(stalled.status,'stalled');assert.equal(stalled.lastUpdateTurn,2);
 if(alter){
  const update=c._endTurn_updateSystems;
  c._endTurn_updateSystems=async(...args)=>{
   await update(...args);
   assert.equal(rows(game)[0].status,'lapsed');
   game._courtRecords[0].adopted[0].content+='；原文被错改';
  };
 }
 if(abort||alter){
  if(abort){
   const ledger=[...w.worldBooks.backings.values()][0];
   ledger.options.holdWrites=true;
   const pending=()=>ledger.transactions.find(x=>x.mode==='readwrite'&&!x.aborted&&!x.finished);
   const run=turn();
   await tick();assert(pending(),'pre-turn write is separate');pending().complete();await tick();
   assert(pending(),'native dual-slot write is pending');
   assert.equal(rows(game)[0].status,'lapsed');
   pending().abort();await tick();
   assert.equal((await run).state,'rolled-back',w.errors.join('\n'));
  }else{
   assert.equal((await turn()).state,'rolled-back',w.errors.join('\n'));
   assert.match(w.errors.join('\n'),/原公开常朝决议的期限状态在封盘前发生不明变化/);
  }
  assert.equal(game.turn,2);
  assert.deepEqual(clone(rows(game)),[stalled]);
  assert.deepEqual(clone(game._courtRecords),[record]);
  for(const slot of ['autosave','slot_0']){
   const saved=(await db.api.load(slot)).gameState.GM;
   assert.equal(saved.turn,2);assert.equal(rows(saved)[0].status,'pending');
   assert.deepEqual(clone(saved._courtRecords),[record]);
  }
 }else{
  assert.equal((await turn()).state,'committed',w.errors.join('\n'));
  const expected={...stalled,status:'lapsed',lapsedTurn:2};
  for(const state of [game,...(await Promise.all(['autosave','slot_0'].map(k=>db.api.load(k)))).map(x=>x.gameState.GM)]){
   assert.equal(state.turn,3);
   assert.deepEqual(clone(rows(state)),[expected],'first stall neither erases original note nor grants a new term');
   assert.doesNotMatch(JSON.stringify(state.shijiHistory),new RegExp(note));
  }
 }
 assert.equal(w.online(),0);
}
if(require.main===module)(async()=>{
 await canonical();await unproven();await stalled();await stalled({alter:true});await stalled({abort:true});
 console.log('PASS stalled originals keep their original due term and note; source tampering or an aborted dual-slot write does not publish expiry');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
