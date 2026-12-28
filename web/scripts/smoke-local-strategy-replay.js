#!/usr/bin/env node
'use strict';

// 在常规回归中跑两局短对照。只断言可重放和领域约束，详细胜负与调参数据留给长跑。
const assert = require('node:assert/strict');
const { run } = require('./bench-local-strategy');

for (const [seed, swap] of [['regression-z1', false], ['regression-z2', true]]) {
  const options = { stress: true, difficulty: 'standard' };
  const direct = run(seed, 96, swap, options);
  const resumed = run(seed, 96, swap, { ...options, reverse: true, reloadEvery: 17 });
  const off = run(seed, 96, swap, { ...options, enabled: false });
  for (const field of ['decisions', 'engagements', 'military', 'totals', 'checks']) {
    assert.deepEqual(resumed[field], direct[field], seed + ': ' + field + ' changed after save/load or roster permutation');
  }
  const incident = rows => rows.map(([town, day, due, , , , , needed]) => [town, day, due, needed]);
  assert.deepEqual(incident(direct.checks), incident(off.checks), 'changing policy must not change the external alarm calendar');
  assert.equal(off.totals.dispatches, 0);
  assert.equal(off.totals.modelCalls, 0);
  const t = direct.totals;
  assert.equal(t.alerts, 12);
  assert.equal(t.finishedAlerts, t.alerts);
  assert.equal(t.stationedCovered, direct.checks.filter(row => row[4] >= row[7]).length);
  assert(t.initiallyShort > 0 && t.filledShortfall > 0, 'the fixture must demonstrate actual relief');
  assert(t.shortages && t.issued && t.accepted && t.contacts && t.arrivals && t.appointments && t.deals,
    'the replay must exercise shortages, receipts, combat, movement, appointments and contracts');
  assert.equal(t.issued, t.accepted + t.refused + t.pending);
  for (const field of ['emptyGarrisons', 'lowSupplyStarts', 'echoes', 'modelCalls']) assert.equal(t[field], 0, field);
  console.log('PASS', seed, '96 days,', t.alerts, 'alerts,', t.contacts, 'contacts, identical replay');
}
