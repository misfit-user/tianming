'use strict';
const assert=require('node:assert/strict');
const {bootOfficial,stop}=require('./lib-referee-native-official-ui');
const {pick,text}=require('./smoke-referee-native-edict-archive');
const {SONG_EVENT,SONG_TITLE,SONG_CHOICE}=require('./lib-referee-official-round');
const actor='char_jianyan1_01';
async function main(){
  const {c,TM,out,author,menu,stepTo,seal,on,label}=await bootOfficial('绍宋·建炎元年八月（官方）.json',{
    actor,source:{characters:513,factions:39,officeTree:32,memorials:9,openingLetters:13,rigidHistoryEvents:23},
    privateText:[SONG_CHOICE]
  });
  const current=(g=c.GM)=>g.triggeredHistoryEvents?.[SONG_EVENT]?.refereeCouncil;
  const original=author.rigidHistoryEvents.find(x=>x.id===SONG_EVENT);
  assert(original);assert.equal(original.branches.length,3);
  const unseen=g=>assert(!current(g),'the genuine original may not present before its day');
  await stepTo(1);await seal(1,1,unseen);
  await stepTo(30);await seal(30,2,unseen);
  let actualDue;
  await stepTo(60,due=>{
    if(due===60)TM.Clock.setMonthlyMode('auto_infer',c.GM);
  },(tick,day)=>{if(day===60)actualDue=tick;});
  assert(actualDue?.monthlyRan);
  assert(actualDue.pauseReasons.some(r=>r.kind==='interaction'&&r.detail==='referee-song-council'));
  assert.equal(actualDue.autoInferTriggered,false);
  const own=c.readRefereeSongCouncil();assert(own?.token);assert.equal(own.options.length,3);
  assert(current(c.GM));assert(!current(c.GM).decision);assert(!current(c.GM).receipt);assert.equal(out.fixed,13);
  on();
  const {desk,page}=menu();assert(!desk.select(page,label),'the first ballot must not hand the choice to the referee');
  const go=pick(page.opts.content,n=>n?.tag?.startsWith('button')&&text(n)==='去「政」选原议');
  assert(go);go.props.onclick();
  const room=desk.last(),card=pick(room.opts.content,n=>n?.tag?.startsWith('button.iss-card')&&text(n).includes(SONG_TITLE));
  assert(card);card.props.onclick();
  const originalSheet=desk.last(),choice=pick(originalSheet.opts.content,n=>n?.tag==='button.iss-choice'&&text(n).startsWith(SONG_CHOICE));
  assert(choice);choice.props.onclick();assert(originalSheet.closing);
  const after=c.readRefereeSongCouncil();assert.equal(after.receipt.choice,SONG_CHOICE);assert(!after.token);
  const result=current(c.GM);
  assert.deepEqual(Array.from(result.decision.effects,e=>[e.key,e.after-e.before]),
    [['主战派士气',5],['金军威胁等级',2]]);
  const evidence=JSON.stringify([result.decision,result.receipt]);
  function sameSignedOriginal(g){
    const row=current(g);assert(row);
    assert.equal(JSON.stringify([row.decision,row.receipt]),evidence);
    assert(!g.shijiHistory?.some(e=>JSON.stringify(e).includes(SONG_CHOICE)),'the limited original is not generic history');
    assert(!g.biannianItems?.some(e=>e?.ref===SONG_EVENT),'the limited original is not generic chronology');
  }
  assert.equal(out.fixed,13,'a person made the choice without a model request');
  await seal(60,3,sameSignedOriginal);
  assert(!c.readRefereeSongCouncil()?.token);
  await stepTo(61);await seal(61,4,sameSignedOriginal);
  assert(!c.readRefereeSongCouncil()?.token);
  assert.deepEqual(out,{external:0,legacy:0,fixed:26});
  console.log('PASS full Shaosong native original, actual human-only day-60 ballot, two months and next explicit window',
    JSON.stringify({traffic:out,rssKiB:process.resourceUsage().maxRSS}));
}
main().catch(error=>{console.error(error.stack);process.exitCode=1;}).finally(stop);
