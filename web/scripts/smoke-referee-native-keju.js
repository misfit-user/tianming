'use strict';
// Actual authored Tianqi open + day30 settlement + ordinary Keju adapter.
// The test begins just before the due final day of an already opened exam;
// lower tier paperwork is not in scope. All model replies are local constants.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict');
const {bootOfficial,stop}=require('./lib-referee-native-official-ui');
(async()=>{
  const {c,TM,db,stepTo,off,on,out}=await bootOfficial('天启七年·九月（官方）.json',{
    actor:'char_mp3yvbcal6op0',source:{characters:217,factions:22,officeTree:37,openingLetters:1,rigidHistoryEvents:0}
  });
  const active=()=>c.P.keju.currentExam,day=()=>TM.SimTime.now(c.GM),money=()=>Number(c.GM.guoku.money);
  await stepTo(29);
  c.startKejuExam({type:'zhengke',launchMethod:'council'});
  const exam=active(),id=exam.id;
  assert(c._kejuHasImperialExam(exam),'Tianqi uses the actual central two-stage system');
  exam.stage='huishi';
  exam.stageElapsedDays=c._kejuStageDays(exam,'huishi')-1;
  exam.huishiTopic='何以平田赋而守军储？';
  await stepTo(30);
  assert.equal(day(),30);assert.equal(c.GM.turn,2);assert.equal(c.GM.clock.monthlySeq,1);
  assert.equal(c.GM._tmTime.receipts['monthly:1:30'].toTurn,2);
  assert.equal(active().id,id);assert.equal(active().stage,'huishi');
  assert(!active().costsPaid._stage_huishi&&!active().huishiPassed.length&&!active().finalRanking);
  assert(await c.SaveManager.saveToSlot(2));assert(await c.SaveManager.loadFromSlot(2));
  assert.equal(day(),30);assert.equal(active().id,id);assert.equal(active().stage,'huishi');

  const js=fs.readFileSync(path.join(__dirname,'../ui/adapter/keju.js'),'utf8')
    .replace(/^import .*$/gm,'').replace(/^export /gm,'');
  c.claimOverlays=()=>{};c.bus={emit(){},on(){}};
  const adapter=vm.runInContext('(()=>{'+js+'\nreturn {openHuishi};})()',c);
  let attempts=0;
  c.callAISmart=async prompt=>{
    assert.match(prompt,/会试评判系统/);
    attempts++;
    return '{"passedCount":10,"dianshiCount":4,"quality":"一般"}';
  };
  const costs=()=>Number(c.GM.guoku.ledgers.money.sinks['科举经费']||0);
  const before=money(),beforeSink=costs(),fee=Number(c.P.keju.costs.huishi||10000);
  assert.equal(beforeSink,0,'the actual month did not collect a fee with no results');
  assert(before>=fee);
  on();await adapter.openHuishi();
  assert.equal(day(),30);assert.equal(active().id,id);assert.equal(active().stage,'dianshi');
  assert.equal(active().dianshiCandidates.length,4);assert.equal(attempts,1);
  assert.equal(active().costsPaid.central,fee);assert.equal(money(),before-fee);
  assert.equal(Number(c.GM.guoku.balance),money());
  assert.equal(Number(c.GM.guoku.ledgers.money.stock),money());
  assert.equal(costs(),beforeSink+fee);
  off();assert(await c.SaveManager.saveToSlot(2));
  const row=await db.load('slot_2');
  assert.equal(row.gameState.GM._savedKeju.currentExam.costsPaid.central,fee);
  assert(await c.SaveManager.loadFromSlot(2));
  assert.equal(active().stage,'dianshi');assert.equal(money(),before-fee);
  await stepTo(31);
  assert.equal(attempts,1);assert.equal(active().costsPaid.central,fee);
  assert.equal(money(),before-fee);
  assert.deepEqual([out.external,out.legacy],[0,0]);
  console.log('PASS full authored Tianqi day30, exact reopened exam and ordinary same-day Keju retry with one real fiscal debit');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(stop);
