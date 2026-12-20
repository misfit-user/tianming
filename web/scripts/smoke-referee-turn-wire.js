'use strict';
// Original transaction, double-slot store and conversation transport; responses are only local fixtures.
const assert = require('node:assert/strict');
const {setup,cash,balances}=require('./smoke-referee-intake');
const {scripted}=require('./verify-referee-turn-official');
const {fixture}=require('./lib-storage-read-deadlines');
async function trial(c,act,source){
 c.callAI=async()=>JSON.stringify({actions:[act],rationale:'测试来案'});
 const opts={actorId:act.type==='office_change'?'b':'a',actingPositionId:act.actingPositionId,sourceId:source,maxAttempts:1};
 assert.equal((await c.TM.Referee.Pending.planForTrial(opts.actorId==='b'?'乙国':'甲国',opts)).queued,true);
 return c.GM._npcActionState.politicalPending.find(x=>x.sourceId===source);
}
async function world(opts={}){
  const c=setup(),g=c.GM,R=c.TM.Referee,db=fixture(opts),events=[],errors=[];
  await db.api.open();
  const no=()=>{}, hooks={register:no,registerFragment:no,execute:async()=>{}};
  Object.assign(g,{_campaignId:'tmc_fixture',_timelineId:'tml_fixture_branch_1234',running:true,busy:false,playerCharacterId:'fixture-ruler',turn:2,shijiHistory:[],balance:100});
  Object.assign(c.P,{ai:{key:'offline-only'},time:{daysPerTurn:30},meta:{v:'fixture'},scenarios:[]});
  Object.assign(c,{
    Blob,structuredClone,deepClone:structuredClone,_safeClone:structuredClone,localStorage:db.c.localStorage,TM_SaveDB:db.api,
    SettlementPipeline:hooks,EndTurnHooks:hooks,GameHooks:{on:no},getTimeRatio:()=>1,_tmLoadGen:0,_$:id=>id==='launch'||id==='btn-end'?{style:{}}:null,
    ChronicleSystem:{addMonthDraft:no,serialize:()=>({})},generateMemorials:no,
    _dbg:no,showLoading:no,hideLoading:no,toast:s=>events.push('toast:'+s),showTurnResult:h=>events.push('result:'+h),
    _showEndgameScreen:(k,goal)=>events.push('end:'+k),_isSameLocation:()=>true,recordPlayerDecision:no,
    resetTurnChanges:no,generateChancellorSuggestions:()=>[],
    console:{log:no,warn:(...a)=>{errors.push(String(a[1]?.stack||a[0]));},error:(...a)=>errors.push(String(a[1]?.stack||a[0]))}});
  for (const f of ['tm-save-lifecycle','tm-save-manager','tm-court-meter','tm-endturn-helpers','tm-endturn-core',
    'tm-endturn-mode-contract','tm-endturn-validity','tm-endturn-record','tm-endturn-ai-infer','tm-endturn-apply','tm-referee-turn',
    'tm-endturn-pipeline-steps','tm-endturn-pipeline-executor','tm-endturn-save-reconcile','tm-endturn-render',
    'tm-endturn-edict','tm-endturn-prep','tm-guoku-engine'])c.load(f+'.js');
  let sid='fa',ruler=true;
  c.TM.SimTime={prepare:()=>{},read:()=>({pending:{fromTurn:c.GM.turn,fromDay:30,toDay:60,kind:'turn'}})};
  const player={id:'fixture-ruler',name:'甲君',factionId:'fa',faction:'甲国',alive:true,isPlayer:true,role:'headOfState'};
  g.chars.push(player);c.fa.leaderId=player.id;c.fa.leader=player.name;
  c.load('tm-seat.js');
  c.TM.Seat.of=()=>({isPlayer:true,ruler,channels:{pi:{open:true,level:'full'}},character:{id:player.id,alive:true},faction:{id:sid}});
  c.TM.ImperialOrders={tick:()=>events.push('orders')};
  Object.assign(c,{
    _ensureGMDefaults:no,_ensurePDefaults:no,_tmHasOwn:(o,k)=>o&&Object.hasOwn(o,k),
    _tmStripAiKeyInPlace:p=>{delete p.ai;return p;},_tmAdoptCommittedWorldSnapshot:()=>true,
    _tmRequestEndTurnDesktopAutoSaveFlush:w=>events.push('flush:'+w),
    _runPreSubmitPartyClassCalibration:()=>{throw Error('legacy calibration invoked')},
    _endTurn_aiInfer:()=>{throw Error('legacy infer invoked')},
    _endTurn_updateSystems:async()=>{c.GM.turn++;events.push('systems');},
    _endTurn_init:()=>({}),_updateSaveIndex:no});
  c.TM.Endturn.AgentMode={run:async()=>{throw Error('legacy agent invoked')}};
  const source='audit:tx';let p=await trial(c,cash,source);
  assert.ok(p._reviewProof&&p._refereeCustody);
  c.GM.turn++; const initial=c.GM.turn;
  const slots=['autosave','slot_0']; const previous=slots.map(slot=>db.seed(slot,initial));
  const saved=async()=>Promise.all(slots.map(async slot=>(await db.api.load(slot)).gameState));
  const pending=()=>db.transactions.find(t=>t.mode==='readwrite'&&!t.finished&&!t.aborted);
  let m;
  function model(args={}){m=scripted(c,{source,tool:'transferPublic',own:sid==='fa'&&ruler,...args});
     c.callAIConversation=m.judge;return m;}
  model();
  return {c,g,db,R,p,events,errors,source,slots,previous,saved,pending,model,view:(id,king=true)=>{sid=id;ruler=king;},current:()=>m,initial};
}
async function replay(test){
const x=await world(),{c,g,R,source}=x;
const calls=[];
const mockFetch=async(url,args)=>{
 const body=JSON.parse(args.body),ms=body.messages.filter(i=>i.role!=='system'),m=ms.at(-1),last=m.role==='tool'?{role:'tool',results:[{name:ms.at(-2).tool_calls[0].function.name,content:m.content,isError:false}]}:{role:'user',text:m.content};
 const confidential=!!g.adminHierarchy.fa.divisions[0].private;
 calls.push(confidential);
 if(confidential)throw Error('a transport attempt saw an invalid visibility lease');
 const kind=body.tools?.length?'referee-turn':'referee-chronicle';
 const messages=[{role:'user',text:ms[0].content}]; if(ms.length!==1)messages.push(last);
 const r=await x.current().judge({messages,tools:body.tools||[],system:body.messages[0]?.content},{id:kind}), tools=r.assistant.toolCalls.map(call=>({id:call.id,type:'function',function:{name:call.name,arguments:JSON.stringify(call.input)}}));
 return new Response(JSON.stringify({choices:[{finish_reason:tools.length?'tool_calls':'stop',message:{role:'assistant',content:r.text,tool_calls:tools}}]}),{status:200,headers:{'content-type':'application/json'}});
};
Object.assign(c,{TextDecoder,TextEncoder,URL,Headers,Response,performance,fetch:mockFetch,_tmAIFetch:mockFetch});Object.assign(c.P.ai,{url:'https://offline.invalid/v1',model:'fixture'});
for(const f of ['tm-ai-request-options','tm-ai-infra-json','tm-ai-infra-retry','tm-ai-infra','tm-ai-infra-conversation','tm-endturn-reliability']) c.load(f+'.js');
c.calcDateFromTurn=()=>({year:10,month:1,day:1});c.getTSText=()=>"T3"; const orig=c._aiQueue.enqueue.bind(c._aiQueue);let q=0;c._aiQueue.enqueue=(fn,...args)=>orig(async()=>{if(++q===test)g.adminHierarchy.fa.divisions[0].private=true;return fn()},...args);
const verdict=await R.Turn.start();
 assert.equal(calls.some(Boolean),false);
 assert.equal(q,10===test||!test?10:2);
 assert.equal(calls.length,test?q-1:q);
 assert.equal(verdict.state,test?'rolled-back':'committed');
 assert.deepEqual(balances(c),test?[100,70,80]:[40,130,80]);
 const saved=await x.saved();
 assert.deepEqual(saved.map(x=>x.GM.turn),test?[x.initial,x.initial]:[x.initial+1,x.initial+1]);
 console.log('PASS before-wire visibility',test||'unchanged');
}
async function compat(){
  const {c}=await world();
  let allow=true,calls=0;
  const guard=()=>{if(!allow)throw Object.assign(Error('expired visibility'),{code:'AI_STALE_WORLD'});};
  Object.assign(c,{URL,Headers,Response,location:new URL('https://app.test/'),fetch:async()=>{
    calls++;allow=false;throw TypeError('Failed to fetch');
  }});
  c.load('tm-ai-infra-retry.js');
  c._tmIsWebBrowserContext=()=>true;
  c._tmGetWebCorsProxyUrl=()=>'https://relay.test/gateway';
  c._tmAiLikelyWebCors=()=>true;
  await assert.rejects(c._tmFetchWebWithCorsRelay('https://model.test/v1',{method:'POST',body:'{}',_beforeWire:guard}),/expired visibility/);
  assert.equal(calls,1,'do not relay stale material after a failed direct attempt');
  allow=true;calls=0;
  c._tmAINativePlatform=()=>true;
  c.Capacitor={Plugins:{CapacitorHttp:{request:async()=>{calls++;return{status:200,data:'{}'};}}}};
  const pending=c._tmAIFetch('https://model.test/v1',{method:'POST',body:'{}',_beforeWire:guard});
  allow=false;
  await assert.rejects(pending,/expired visibility/);
  assert.equal(calls,0,'recheck at the scheduled native bridge dispatch');
  console.log('PASS before-wire compatibility paths');
}
(async()=>{for(const t of [2,10,0])await replay(t);await compat();})().catch(e=>{console.error(e.stack);process.exitCode=1;});
