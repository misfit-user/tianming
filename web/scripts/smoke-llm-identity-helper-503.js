'use strict';
// Old LLM main writeback, not referee mode. Only the HTTP reply is replaced.
const assert = require('node:assert/strict');
const { fixture, load } = require('./lib-turn-response-recovery');
const transportStatus = status => ({
  ok: false, status, headers: { get: () => null }, text: async () => 'fixed local fixture'
});
const baseChange = () => ({
  shizhengji: '原册备查。',
  char_updates: [
    { characterId: 'fixture-stale-id', name: '甲', updates: { loyalty: 60 } },
    { name: '乙', updates: { loyalty: 58 } }
  ],
  changes: [{ path: 'custom.score', delta: 3, reason: '独立账项' }]
});
const stageContext = (payload, signal, deadline) => ({
  input: { edicts: [] }, results: { sc1: payload }, meta: { sc1RecoveryDeadline: deadline }, signal, prompt: {}, record: {}, apply: {}
});
function boot() {
  const f = fixture(), c = f.c;
  c.structuredClone = structuredClone;
  Object.assign(c.GM, {
    chars: [{ id: 'char-a', name: '甲', alive: true, loyalty: 50 }, { id: 'char-b', name: '乙', alive: true, loyalty: 50 }],
    facs: [], parties: [], classes: [], armies: [], activeProjects: [], activeWars: [],
    activeDisasters: [], activeEdicts: [], omens: [], religions: [], adminHierarchy: {},
    minxin: { trueIndex: 50, revolts: [] }, corruption: { trueIndex: 20 },
    guoku: { money: 1000 }, neitang: { money: 500 }, custom: { score: 40 },
    turnChanges: { variables: [], characters: [] }, _turnReport: [], memorials: [], currentIssues: []
  });
  c.addEB = () => {};
  for (const path of ['tm-ai-change-pathutils.js', 'tm-ai-change-army.js', 'tm-ai-change-narrative.js',
    'generated/tm-ai-change-applier.bundle.js', 'tm-endturn-apply-stages.js']) load(c, path);
  return { ...f, apply: c.TM.Endturn.AI.apply, state: () => [...c.GM.chars.map(x => x.loyalty), c.GM.custom.score] };
}
function setReply(f, respond) {
  let calls = 0;
  f.c.fetch = async (url, req) => {
    calls++;
    assert.equal(url, 'https://fixture.invalid/v1/chat/completions');
    const body = JSON.parse(req.body);
    assert.match(body.messages[0].content, /AI 主写回定向修复/);
    assert(!body.messages[0].content.includes('独立账项'), 'independent valid effect not submitted for identity repair');
    return respond(req);
  };
  return () => calls;
}
async function main() {
  const f = boot();
  try {
    const calls = setReply(f, () => transportStatus(503));
    const ctx = stageContext(baseChange());
    await f.apply.stages._applyCore_reconcile(ctx);
    assert.deepEqual(f.state(), [50, 58, 43], 'valid entries land; the invalid identity never applies');
    assert.equal(calls(), 1, 'one helper failure, no retry and no full-turn redo');
    assert.deepEqual(Array.from(ctx.results.sc1.char_updates, x => x.name), ['乙']);
    assert.equal(f.c.GM._unappliedChanges.filter(x => x.field === 'char_updates' && x.index === 0).length, 1);
    assert.equal(f.c.GM._unappliedChanges.find(x => x.field === 'char_updates').repairUnavailable, 'http-503');
  } finally { f.dispose(); }
  const healthy = boot();
  try {
    const answer = { repairs: [{ field: 'char_updates', index: 0, item: { characterId: 'char-a', name: '甲', updates: { loyalty: 60 } } }],
      semanticUnchanged: true, narrativePatch: '' };
    const calls = setReply(healthy, () => healthy.okay(healthy.response(JSON.stringify(answer))));
    await healthy.apply.stages._applyCore_reconcile(stageContext(baseChange()));
    assert.deepEqual(healthy.state(), [60, 58, 43]);
    assert.equal(calls(), 1, 'healthy targeted repair still applies the original intended value');
  } finally { healthy.dispose(); }
  for (const failure of ['cancel', 'deadline', 'changed-save', 'other-status', 'non-item', 'whole-shape', 'not-locatable']) {
    const t = boot(), { c, apply } = t, controller = new AbortController();
    try {
      let when = Date.now(), deadline;
      if (failure === 'deadline') {
        deadline = when + 60000;
        c.Date = class extends Date { static now() { return when; } };
      }
      const calls = setReply(t, () => {
        if (failure === 'cancel') controller.abort();
        if (failure === 'deadline') when += 60001;
        if (failure === 'changed-save') c.GM = { ...c.GM, _campaignId: 'replacement-save' };
        return transportStatus(failure === 'other-status' ? 500 : 503);
      });
      const data = failure === 'whole-shape' ? [] : baseChange();
      if (failure === 'not-locatable') data.timeRatio = Infinity;
      const before = JSON.stringify(data);
      const expected = {
        cancel: e => e?.code === 'AI_ABORTED' || e?.code === 'AI_STALE_WORLD',
        deadline: e => e?.code === 'AI_REQUEST_DEADLINE',
        'changed-save': e => e?.code === 'AI_STALE_WORLD',
        'whole-shape': e => e?.code === 'ai-writeback-preflight-failed',
        'other-status': e => e?.status === 500,
        'non-item': e => e?.status === 503,
        'not-locatable': e => e?.status === 503
      }[failure];
      const run = failure === 'non-item' ?
        () => apply._validateAndRepairMainWriteback(data, { signal: controller.signal, deadlineAt: deadline }) :
        () => apply.stages._applyCore_reconcile(stageContext(data, controller.signal, deadline));
      await assert.rejects(run, expected, failure);
      assert.deepEqual(t.state(), [50, 50, 40], failure + ': no writeback');
      assert.equal(calls(), failure === 'whole-shape' ? 0 : 1);
      assert.equal(JSON.stringify(data), before, failure + ': caller payload untouched');
      if (failure === 'not-locatable') assert.equal(data.timeRatio, Infinity);
    } finally { t.dispose(); }
  }
  console.log('PASS original LLM writeback: one helper 503 can discard only locatable bad entries; controls unchanged');
}
main().catch(e => { console.error(e.stack); process.exitCode = 1; });
