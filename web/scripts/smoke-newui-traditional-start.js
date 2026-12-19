'use strict';
// Real NewUI adapter -> native game opener -> clock -> save/load. No remote providers or real slots.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {fixture}=require('./lib-storage-read-deadlines');
const start=require('./smoke-start-game-data-integrity');
const step=()=>new Promise(r=>setTimeout(r,15));
const sid='mini-timing-start';
async function main(){
  const c=start.loadGame(null),db=fixture();await db.api.open();
  Object.assign(c,{TMOfficialScenarioLoader:null,TM_SaveDB:db.api});
  c.P.ai={key:'',url:'',model:''};
  let network=0;c.fetch=async()=>{network++;throw Error('offline clock fixture');};
  const own={id:sid,name:'时序试局',time:{year:1000,startMonth:1,startDay:1,daysPerTurn:30},isFullyDetailed:true,aiAutoEnrich:false,keju:{tiers:[]},
    playerInfo:{characterId:'player',characterName:'本位',factionName:'甲方'},
    characters:[{id:'player',name:'本位',isPlayer:true,faction:'甲方'}],
    factions:[{id:'fa',name:'甲方',isPlayer:true,leader:'本位'}]};
  c.P.scenarios.push(own);
  const {Clock,SimTime}=c.TM;
  async function untilEntered(){
    for(let i=0;i<200&&!c.__entered;i++)await step();
    assert.equal(c.__entered,true,'the real opener reached enterGame');
  }
  const src=fs.readFileSync(path.join(__dirname,'../ui/adapter/game.js'),'utf8');
  c._waitEntered=untilEntered;
  const newGame=vm.runInContext('(()=>{const w=window,boot=async()=>{},rehearse=()=>w.TM.Referee.Rehearsal,until=()=>w._waitEntered();'+
    src.slice(src.indexOf('async function newGame'),src.indexOf('// 过回合（推演）'))+';return newGame;})()',c);
  await newGame(sid,{turnTiming:'traditional'});
  assert.equal(c.GM.sid,sid);assert.equal(c.GM.turn,1);assert.equal(c.GM._tmTurnTiming,'traditional');
  async function expectTraditional(){
    assert.equal(Clock.enable().enabled,false,'desk mounting cannot turn on day clock');
    assert.equal(Clock.setSpeed(3).speed,0);
    assert.equal(Clock.togglePause().speed,0);
    assert.equal((await Clock.stepDay()).reason,'traditional-turns');
    assert.equal((await Clock.runMonthlySettlement()).reason,'traditional-turns');
    assert.equal(Clock.getState().traditional,true);
  }
  await expectTraditional();assert.equal(SimTime.now(c.GM),0);
  const interval=SimTime.prepare(c.GM);assert.equal(interval.id,'time:1');
  assert.equal(interval.days,30);c.GM.turn++;assert(SimTime.commit(c.GM,interval).ok);
  const state=c._buildSaveState({format:'idb',detach:true});
  const encoded=JSON.parse(JSON.stringify(state));
  assert.equal(encoded.GM._tmTurnTiming,'traditional');
  assert.equal(encoded.P.conf.turnTiming,undefined,'timing is not a device preference');
  assert(await db.api.save('slot_0',encoded,{turn:2}));
  const before=c.GM;
  await c.fullLoadGame(await db.api.load('slot_0'),{source:'newui-traditional-fixture'});
  assert.notEqual(c.GM,before);assert.equal(c.GM.turn,2);
  await expectTraditional();assert.equal(SimTime.now(c.GM),30);
  const old=structuredClone(encoded);delete old.GM._tmTurnTiming;
  await c.fullLoadGame({gameState:old},{source:'old-ordinary-fixture'});
  assert.equal(Clock.enable().enabled,true);
  assert.equal((await Clock.stepDay()).ok,true);
  assert.equal(SimTime.now(c.GM),31);
  // A canceled start cannot provide timing to an old callbacks or a later start of the same volume.
  let unblock;
  c.TMOfficialScenarioLoader={ready:()=>new Promise(r=>{unblock=r;}),isLazy:()=>false};
  const cancelled=c.startGame(sid,{turnTiming:'traditional'});
  const superseded=c._tmStartRequestEpoch;
  c._tmCancelPendingStartRequest();unblock();await cancelled;
  assert.equal(c._tmApplyNewStartTiming({sid,running:true,turn:1},superseded),false);
  c.TMOfficialScenarioLoader=null;c.__entered=false;
  await newGame(sid);
  assert.equal(c.GM.sid,sid);assert.equal(c.GM.turn,1);assert.equal(c.GM._tmTurnTiming,undefined);
  assert.equal(Clock.enable().enabled,true);assert.equal(Clock.getState().traditional,false);
  // Native identity selection has a separate prepared snapshot and durable pair. The timing comes
  // from its still-current parent launch, not from the candidate, a style chosen by another game or P.
  const preparedState=c._buildSaveState({format:'idb',detach:true});
  preparedState.GM.startContext={startProfileId:'test-profile',playerCharacterId:'player',playerFactionId:'fa'};
  preparedState.GM.clock={...preparedState.GM.clock,enabled:false};
  let begun;
  c.TM.NativeStart={busy:()=>false,cancel(){},open(scene,epoch){
    begun={gm:c.GM,p:c.P,epoch,turn:c.GM.turn};
    assert.equal(scene.id,sid);
  }};
  c.TM.NativeWorld={...c.TM.NativeWorld,validateSnapshot:async g=>assert.equal(g.playerCharacterId,'player')};
  c.P.scenarios.find(sc=>sc.id===sid).nativeStart={};
  await c.startGame(sid,{turnTiming:'traditional'});
  assert(begun);assert.equal(c.GM._tmTurnTiming,undefined,'the identity picker never changes the prior world');
  const confirmedState=JSON.stringify(preparedState),bytes=new TextEncoder().encode(confirmedState);
  const result=await c.TM.StartCommit.commit({status:'initialized-not-committed',requestId:'timing-fixture',snapshotText:confirmedState,
    byteLength:bytes.byteLength,snapshotHash:await c.TM.StartCompiler.sha256(bytes)},begun);
  assert.equal(result.canonicalSaved,true);
  for(const k of ['autosave','slot_0'])assert.equal((await db.api.load(k)).gameState.GM._tmTurnTiming,'traditional');
  await expectTraditional();
  assert.equal(network,0);
  console.log('PASS title-adapter traditional launch, no daily tick, real 30-day interval, real archived restore, old/daily and cancellation controls');
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;}).finally(()=>start.stop());
