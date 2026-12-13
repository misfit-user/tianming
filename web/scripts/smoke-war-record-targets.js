#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const { politicalFixture } = require('./lib-political-action-fixture');
let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('PASS ' + name); }
  catch (e) { failed++; console.error('FAIL ' + name + ': ' + e.message.slice(0, 240)); }
}
function world(id) {
  const c = politicalFixture();
  c.P.playerInfo = {factionName: '甲国', factionId:'fa'};
  c.GM.activeWars = [
    { id, attacker:'丙国', defender:'丁国', startTurn: 1, truceMonths: 24, warScore: 5 },
    { id, attacker:'甲国', defender:'乙国', startTurn: 1, truceMonths: 12, warScore: 95 }
  ];
  if (id == null) c.GM.activeWars.forEach(w => delete w.id);
  return c;
}
const entries = {
  '边患议和'(c) {
    c.load('tm-border-invasion.js');
    assert.equal(c.TM.BorderInvasion.settlePeace(c.GM, '乙国', {playerFac: '甲国', silver: 0}).endedWar, true);
  },
  '诏令罢兵'(c) {
    c.load('tm-endturn-edict.js');
    c.applyEdictDiplomacy([{type:'peace', target:'乙国'}]);
  },
  '使节问对'(c) {
    c.load('tm-wendui.js');
    c.GM.wenduiTarget = c.b.name;
    Object.assign(c.b, {_envoy:true, fromFaction:'乙国', interactionType:'sue_for_peace'});
    c._$ = () => null; c.setTimeout = () => {};
    c._wdEnvoyDecision('accept');
  },
  '战果结算'(c) {
    c.load('tm-military.js');
    c.MilitarySystems.applyBattleResult({winnerFaction:'甲国', loserFaction:'乙国', warScoreDelta: 8}, c.GM);
  },
  '两方签和'(c) {
    const D = c.TM.FactionDiplomacy, B = c.TM.PoliticalActions;
    const proposal = D.recordProposals(c.fa, [{toFactionId:'fb', type:'peace', terms:'双方罢兵'}], c.GM.turn,
      {binding:B.bind(c.fa, 'a', {actingPositionId:'pa', sourceId:'peace-proposal'})});
    assert.equal(proposal.recorded,1);
    D.advance();
    const p = D.get(proposal.results[0].proposalId);
    const res = D.applyResponses(c.fb,[{proposalId:p.id, proposalVersion:p.version, decision:'accept'}], c.GM.turn,
      {binding:B.bind(c.fb, 'b', {actingPositionId:'pb', sourceId:'peace-accept'})});
    assert.equal(res.resolved,1,JSON.stringify(res));
  }
};
for (const [name, invoke] of Object.entries(entries)) for (const id of ['旧档重号', undefined]) {
  test(name + '：' + (id || '旧档缺号') + ' 不停错战', () => {
    const c = world(id);
    const old = JSON.stringify(c.GM.activeWars[0]);
    invoke(c);
    assert.equal(c.GM.activeWars.length, 1);
    assert.equal(JSON.stringify(c.GM.activeWars[0]), old);
    assert.equal(c.WarWeightSystem.truceUntil('甲国', '乙国'), c.GM.turn + 12);
    assert.equal(c.WarWeightSystem.truceUntil('丙国', '丁国'), 0);
  });
}
test('重号和缺号都不能凭裸编号猜第一场或第一份，指定对象可落', () => {
  for (const id of ['重号', undefined]) {
    const c = world(id);
    c.GM.treaties = [{id, type:'trade', parties:['丙国','丁国']}, {id,type:'trade',parties:['甲国','乙国']}];
    c.CasusBelliSystem.endWar(id);
    c.TreatySystem.breakTreaty(id,'甲国');
    assert.equal(c.GM.activeWars.length,2);
    assert.ok(c.GM.treaties.every(t => t.active !== false));
    c.CasusBelliSystem.endWar(c.GM.activeWars[1]);
    c.TreatySystem.breakTreaty(c.GM.treaties[1],'甲国');
    assert.equal(c.GM.activeWars[0].attacker,'丙国');
    assert.equal(c.GM.treaties[1].brokenBy,'甲国');
    assert.notEqual(c.GM.treaties[0].active,false);
  }
});
console.log('war-record-targets: '+passed+' passed, '+failed+' failed');
if (failed) process.exitCode = 1;
