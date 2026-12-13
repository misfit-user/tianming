#!/usr/bin/env node
'use strict';
// 双方真实代表按权签署。观察立约当刻，不只看事后被覆盖的字段。
const assert=require('node:assert/strict');
const {politicalFixture}=require('./lib-political-action-fixture');
let pass=0,fail=0;
function test(label, fn){
  try {fn();pass++;console.log('PASS '+label);}
  catch(e){fail++;console.error('FAIL '+label+': '+e.message.slice(0,300));}
}
function signed(turns) {
  const c=politicalFixture(), B=c.TM.PoliticalActions, D=c.TM.FactionDiplomacy;
  c.turnsForMonths=n=>n*30;
  c.GM.treaties=Array.from({length:85},(_,i)=>({id:'old-'+i,parties:['丙国','丁国'],type:'alliance',active:true,expiryTurn:0}));
  const events=[];
  const refresh=c.TreatySystem.onChange;
  c.TreatySystem.onChange=()=>{events.push(JSON.parse(JSON.stringify(c.GM.treaties.at(-1))));refresh();};
  const submitted=D.recordProposals(c.fa,[{toFactionId:'fb',type:'alliance',terms:'共同守边',durationTurns:turns}],c.GM.turn,
    {binding:B.bind(c.fa,'a',{actingPositionId:'pa',sourceId:'draft'})});
  assert.equal(submitted.recorded,1);
  assert.equal(c.GM.treaties.length,85);
  D.advance();
  const p=D.get(submitted.results[0].proposalId);
  const reply=D.applyResponses(c.fb,[{proposalId:p.id,proposalVersion:p.version,decision:'accept'}],c.GM.turn,
    {binding:B.bind(c.fb,'b',{actingPositionId:'pb',sourceId:'sign'})});
  assert.equal(reply.resolved,1,JSON.stringify(reply));
  assert.equal(c.GM.treaties.length,86);
  assert.equal(c.GM.treaties[0].id,'old-0');
  return {c,events,t:c.GM.treaties.at(-1)};
}
for(const turns of [0,3]){
  test('议约期限 '+turns+' 回合，入册即为双签的约期、无第二个到期字段',()=>{
    const {c,t,events}=signed(turns);
    assert.equal(events.length,1);
    assert.equal(events[0].durationTurns,turns);
    assert.equal(events[0].expiryTurn,turns ? c.GM.turn+turns : 0);
    assert.equal(events[0].signatures.length,2);
    assert.equal(t.expiresTurn,undefined);
    assert.equal(t.expiryTurn,events[0].expiryTurn);
    assert.ok(c.GM.evtLog.some(r=>r.text.includes(turns?'期限3回合':'永久')));
  });
}
test('已届满待清理的双签约不能再算主动毁约',()=>{
  const {c,t}=signed(3);
  c.GM.turn=t.expiryTurn;
  c.TM.FactionDiplomacy.advance();
  const r=c.TM.FactionActionEngine.applyDecision(c.fa,{actions:[{type:'diplomacy',diplomacyAction:'withdraw_treaty',treatyId:t.id}]},
    {actorId:'a',actingPositionId:'pa',sourceId:'expired'});
  assert.equal(r.actions,0);
  assert.equal(c.GM.treaties.at(-1).brokenBy,undefined);
});
test('普通条文里夹带伪签名、期限不成为议约回执，公开第五参照旧按月换算',()=>{
  const c=politicalFixture();
  c.turnsForMonths=n=>n*3;
  const t=c.TreatySystem.createTreaty('trade','甲国','乙国',{text:'市约',signatures:[{},{}],durationTurns:1,effectiveRule:'both_signatures'},4);
  assert.equal(t.durationTurns,12);
  assert.equal(t.signatures,undefined);
});
console.log('faction-treaty-signing: '+pass+' passed, '+fail+' failed');
if(fail)process.exitCode=1;
