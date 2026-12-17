'use strict';
// Actual office tenure user request handler, court decision, travel and daily clock.
const assert = require('node:assert/strict');
const { dailyFixture } = require('./lib-npc-daily-fixture');

async function setup() {
  const c = dailyFixture(), g = c.GM;
  g.mapData.regions = [
    { id: 'east', name: '东城', geographicCenter: [116, 40], neighbors: ['mid'] },
    { id: 'mid', name: '中城', geographicCenter: [116.7, 40], neighbors: ['east', 'west'] },
    { id: 'west', name: '西城', geographicCenter: [117.4, 40], neighbors: ['mid'] }
  ];
  g.facs = [{ id: 'court', name: '同方', isPlayer: true }];
  const actor = c.add('a', '玩家属官', { location: '东城', factionId: 'court', isPlayer: true });
  const boss = c.add('boss', '原上官', { location: '东城', factionId: 'court' });
  g.running = true;
  g.playerInfo = { characterId: actor.id, characterName: actor.name, factionId: 'court' };
  g.playerCharacterId = actor.id;
  const row = (id, name, ch, more = {}) => ({
    id, name, holderId: ch.id, actualHolders: [{ characterId: ch.id, name: ch.name, appointmentId: 'initial-' + ch.id, appointedTurn: 1 }], ...more
  });
  g.officeTree = [{ id: 'office', name: '东城署', authorityFactionId: 'court', positions: [
    row('sub', '署丞', actor, { officeTenure: {
      dutyMode: 'resident', usualDutyLocationId: 'east', jurisdictionIds: ['east', 'mid', 'west'],
      leave: { requiresApproval: true, decisionPositionId: 'head', allowedKinds: ['private'], maxDays: 20 }
    } }),
    row('head', '署长', boss)
  ] }];
  c._$ = () => null;
  c.toast = () => {};
  for (const f of ['tm-indices.js', 'tm-office-tenure.js', 'tm-clock.js']) c.load(f);
  const T = c.TM.OfficeTenure, L = c.TM.NPC.ActionLedger, S = c.TM.SimTime;
  const nextTurn = () => {
    const intent = S.prepare(c.GM);
    c.GM.turn++;
    assert.equal(S.commit(c.GM, intent).ok, true);
    assert.equal(L.advance(c.GM).ok, true);
  };
  const deadline = 8;
  const answers = ['west', '2', String(deadline)];
  c.prompt = () => answers.shift();
  const request = T.uiRequest('sub');
  assert.equal(request.outcome, 'submitted', request.reason);
  assert.equal(answers.length, 0);
  const args = { positionId: 'sub', organizationId: 'court', leaveId: request.leaveId };
  const find = id => c.GM.chars.find(x => x.id === id);
  const state = () => T.state(c.GM.officeTree[0].positions[0], false);
  const leave = () => state().leaves.find(x => x.id === request.leaveId);
  const plan = () => c.GM._npcPlans.find(p => p.id === request.planId);
  const go = (fn, who, actionId, more = {}, human = false) => fn(find(who), { ...args, ...more, actionId }, human);
  nextTurn();
  assert.equal(go(T.decideLeave, boss.id, 'approve-real-terms', { decision: 'approve' }).outcome, 'submitted');
  const early = go(T.beginLeave, actor.id, 'wait-for-real-delivery', {}, true);
  assert(!['started','completed','submitted'].includes(early.outcome));
  assert(!actor._officeJourney, 'request/approval is not travel before actual delivery and human departure');
  nextTurn();
  assert.equal(leave().applicantInformed, true);
  assert.equal(go(T.beginLeave, actor.id, 'explicit-outbound', {}, true).outcome, 'started');
  const step = async () => {
    const r = await c.TM.Clock.stepDay(c.GM, { skipMonthly: true, silent: true });
    assert.equal(r.ok, true, r.reason);
  };
  const day = () => S.now(c.GM);
  const walkTo = async (n) => { while (day() < n) await step(); };
  while (find(actor.id)._officeJourney.status === 'in_transit' && day() < deadline) await step();
  assert.equal(find(actor.id).location, '西城', 'real travel landed at the authorized destination');
  assert.equal(leave().status, 'at_destination');
  assert.equal(leave().latestReturnDay, deadline);
  return { c, T, deadline, day, step, walkTo, leave, state, plan, go, actor: () => find(actor.id) };
}

(async function () {
  const stayed = await setup();
  await stayed.walkTo(stayed.deadline);
  assert.equal(stayed.leave().status, 'at_destination', 'the latest allowed day remains inclusive');
  await stayed.step();
  const oldDestinationState = stayed.leave().status;

  const returning = await setup();
  await returning.walkTo(returning.deadline);
  const start = returning.go(returning.T.returnLeave, 'a', 'explicit-homeward', {}, true);
  assert.equal(start.outcome, 'started', start.reason);
  assert.equal(returning.leave().status, 'returning');
  await returning.step();
  assert.equal(returning.leave().status, 'overdue');
  assert.equal(returning.actor()._officeJourney.status, 'in_transit');
  const midway = JSON.stringify(returning.c.GM);
  returning.c.GM = JSON.parse(midway);
  assert.equal(returning.leave().status, 'overdue');
  while (returning.actor()._officeJourney.status === 'in_transit' && returning.day() < 18) await returning.step();
  assert.equal(returning.actor().location, '东城', 'the original journey really did arrive');
  const oldReturnState = returning.leave().status;

  if (process.argv.includes('--reproduce')) {
    assert.deepEqual([oldDestinationState, oldReturnState], ['at_destination', 'overdue']);
    console.log('REPRODUCED: actual clock never expires the stay, and a late return cannot reach the pending-report state');
    return;
  }

  assert.equal(oldDestinationState, 'overdue');
  assert.equal(stayed.actor().location, '西城', 'the clock did not automatically order a return');
  assert.equal(stayed.actor()._officeJourney.phase, 'outbound');
  assert.equal(oldReturnState, 'returned_pending_report');
  assert.equal(returning.state().reports.length, 0, 'the clock does not file or approve a return report');

  const actualArrival = JSON.stringify(returning.c.GM);
  returning.c.GM = JSON.parse(midway);
  returning.actor()._officeJourney.planId = 'another-office-plan';
  while (returning.actor()._officeJourney.status === 'in_transit' && returning.day() < 18) await returning.step();
  assert.equal(returning.actor().location, '东城');
  assert.equal(returning.leave().status, 'overdue', 'another journey cannot close the original leave');
  assert.equal(returning.state().reports.length, 0);
  returning.c.GM = JSON.parse(actualArrival);

  const intact = JSON.stringify([returning.state(), returning.plan()]);
  await returning.step();
  assert.equal(JSON.stringify([returning.state(), returning.plan()]), intact, 'the completed travel does not repeat its status or ledger facts');
  assert.equal(returning.go(returning.T.receiveReturnReport, 'a', 'wrong-reporting-seat', {}, true).outcome, 'blocked');
  assert.equal(returning.go(returning.T.receiveReturnReport, 'boss', 'true-return-receipt', { content: '归任事实已核' }).outcome, 'completed');
  assert.equal(returning.leave().status, 'returned');
  assert.equal(returning.state().reports.length, 1);
  assert.equal(returning.plan().status, 'done');
  await returning.step();
  assert.equal(returning.state().reports.length, 1);
  assert.equal(returning.leave().status, 'returned');
  assert.deepEqual([...stayed.c.apiAttempts, ...returning.c.apiAttempts], []);
  console.log('PASS office return deadline: day boundary, late return after save-shaped readback, state/receipt remain separate, no model');
})().catch(e => { console.error(e.stack); process.exitCode = 1; });
