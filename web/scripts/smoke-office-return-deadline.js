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

function openNewOfficeBook(c) {
  const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
  function ui(file, names) {
    const src = fs.readFileSync(path.join(__dirname, '../ui', file + '.js'), 'utf8')
      .replace(/^import .*$/gm, '').replace(/^export /gm, '');
    return vm.runInContext('(()=>{' + src + '\nreturn {' + names + '};})()', c, { filename: file });
  }
  function h(tag, props, ...children) {
    if (!props || typeof props !== 'object' || props.tag || Array.isArray(props)) { children.unshift(props); props = {}; }
    return { tag, props, children: children.flat(Infinity).filter(x => x != null), style: {},
      classList: { add(){}, remove(){} }, addEventListener(){} };
  }
  Object.assign(c, { h, replaceChildren(n, ...children) { n.children = children.flat(Infinity).filter(x => x != null); },
    qianzi: () => ({ setValue(){} }), num: n => n, bus: { emit(){} } });
  c.load('tm-seat.js');
  let rendered, other;
  const events = new Map(), O = ui('adapter/offices', 'COURTS,groups,departments,department,ownPublicTransferRequests,checkPublicTransferPreparation,ownReturnJourneys');
  const S = ui('adapter/select', 'perspective');
  const { createOffices } = ui('screens/offices', 'createOffices');
  const book = createOffices({ root: { append(n){ rendered = n; } }, game: { offices: O, perspective: () => S.perspective(other), on(key, fn){ events.set(key, fn); } },
    profile: () => ({ annals: { decree: '公文' } }), role: () => ({ sovereign: false, self: '玩家属官', acts: { office: [] } }) });
  const text = n => typeof n === 'string' ? n : (n?.hidden ? '' : (n?.textContent || '') + (n?.children || []).map(text).join(''));
  book.show('东城署');
  return { text: () => text(rendered), update() { events.get('clock:day')?.(); }, look(who) { other = who; events.get('view:changed')(); }, book };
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
  if (process.argv.includes('--reproduce-return-view')) {
    const originalBook = openNewOfficeBook(returning.c);
    assert.doesNotMatch(originalBook.text(), /已返回任所/);
    assert.match(returning.T.renderPanel(), /returned_pending_report.*归任报告/);
    const rejected = returning.T.uiReport('sub', returning.leave().id);
    assert.equal(rejected.reason, 'return_report_authority_required');
    assert.equal(returning.state().reports.length, 0);
    console.log('REPRODUCED: NewUI has no return, while the old book offers the applicant an invalid verification action');
    return;
  }

  const notice = openNewOfficeBook(returning.c);
  assert.match(notice.text(), /署丞：已返回任所。此处只记行程，不作归任核验。/);
  assert.match(returning.T.renderPanel(), /已返回任所/);
  assert.doesNotMatch(returning.T.renderPanel(), /data-office-tenure="report"/);
  notice.look('boss');
  assert.doesNotMatch(notice.text(), /已返回任所/);
  notice.look(undefined);
  assert.match(notice.text(), /已返回任所/);
  const actualArrival = JSON.stringify(returning.c.GM);
  returning.c.GM = JSON.parse(midway);
  returning.actor()._officeJourney.planId = 'another-office-plan';
  while (returning.actor()._officeJourney.status === 'in_transit' && returning.day() < 18) await returning.step();
  assert.equal(returning.actor().location, '东城');
  assert.equal(returning.leave().status, 'overdue', 'another journey cannot close the original leave');
  assert.equal(returning.state().reports.length, 0);
  notice.update();
  assert.doesNotMatch(notice.text(), /已返回任所/, 'only the real same-case arrival may show in the original book');
  returning.c.GM = JSON.parse(actualArrival);
  const beforeRead = JSON.stringify(returning.c.GM);
  notice.update();
  assert.equal(JSON.stringify(returning.c.GM), beforeRead);
  assert.match(notice.text(), /已返回任所/);

  const actionId = returning.leave().steps.find(step => step.phase === 'return').actionId;
  delete returning.c.GM._npcActionState.receipts[JSON.stringify([actionId, 'return'])];
  notice.update();
  assert.doesNotMatch(notice.text(), /已返回任所/, 'a status label without the real return action is not displayed');
  returning.c.GM = JSON.parse(actualArrival);
  notice.update();
  assert.match(notice.text(), /已返回任所/);
  const intact = JSON.stringify([returning.state(), returning.plan()]);
  await returning.step();
  assert.equal(JSON.stringify([returning.state(), returning.plan()]), intact, 'the completed travel does not repeat its status or ledger facts');
  assert.equal(returning.go(returning.T.receiveReturnReport, 'a', 'wrong-reporting-seat', {}, true).outcome, 'blocked');
  assert.equal(returning.go(returning.T.receiveReturnReport, 'boss', 'true-return-receipt', { content: '归任事实已核' }).outcome, 'completed');
  assert.equal(returning.leave().status, 'returned');
  assert.equal(returning.state().reports.length, 1);
  assert.equal(returning.plan().status, 'done');
  notice.update();
  assert.match(notice.text(), /已返回任所。此处只记行程，不作归任核验。/);
  assert.doesNotMatch(notice.text(), /归任事实已核|已核验/, 'a real supervisor-side verification is not a received reply');
  assert.equal(returning.plan().messages.some(m => m.kind === 'return_report'), false);
  await returning.step();
  assert.equal(returning.state().reports.length, 1);
  assert.equal(returning.leave().status, 'returned');
  assert.deepEqual([...stayed.c.apiAttempts, ...returning.c.apiAttempts], []);
  console.log('PASS office return deadline: day boundary, late return after save-shaped readback, new and old office views separate arrival from a verification receipt, no model');
})().catch(e => { console.error(e.stack); process.exitCode = 1; });
