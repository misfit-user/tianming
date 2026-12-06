#!/usr/bin/env node
// scripts/smoke-referee-resume.js — 裁判的录、撤、续（推演两分·推1d）
//
// tuiyan-liangfen.md 3.12「撤、续、录」与第九章推1d 的验收：中途掐断再重放，账不重复落；同一份录制重放逐条相同；
// v2 的录制明确拒绝，v3 有金样（金样在 smoke-turn-recorder.js）。桩模型、桩世界见 lib-referee-stub.js。
'use strict';
const { need, plain, eq, model, noViolations, session, closeBoth } = require('./lib-referee-stub');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}
// 回执里只有落下的时刻每次不同
const receipts = (run) => plain(run.receipts()).map((r) => { delete r.at; return r; });

(async () => {
  await test('录了再放：同一份录制重放，模型一次不调，对话、回执、账逐条相同；v2 的录制不认', async () => {
    const m = model();
    const steps = [m.use([['look', {}], ['open', { id: 'm1' }]], '先看案单。'), m.use([['grain', { delta: -30 }]]), m.empty(), closeBoth(m), m.say('收工。')];
    const a = await session(steps);
    const R = a.c.TM.TurnRecorder;
    R.begin({ transactionId: 'rec' });
    const ra = await a.run.go();
    R.finish('committed', { transactionId: 'rec' });
    noViolations(a.s);
    const tape = JSON.parse(JSON.stringify(R.last()));
    need(ra.stop.reason === 'done' && tape.version === 3, JSON.stringify([ra.stop, tape.version]));
    eq(tape.calls.map((x) => x.kind + '|' + x.id + '#' + x.n), ['conversation|referee#1', 'conversation|referee#2', 'conversation|referee#3', 'conversation|referee#4', 'conversation|referee#5']);
    await a.s.close();

    // 换一台：桩模型一条脚本都没有，真发出去就是违规
    const b = await session([]);
    const B = b.c.TM.TurnRecorder;
    B.replay(tape);
    B.begin({ transactionId: 'replay' });
    const rb = await b.run.go();
    B.finish('committed', { transactionId: 'replay' });
    need(b.s.seen.length === 0, '重放时调到了模型：' + b.s.seen.length + ' 次');
    eq(plain(rb), plain(ra));
    eq(plain(b.run.conversation()), plain(a.run.conversation()));
    eq(receipts(b.run), receipts(a.run));
    eq([b.w.grain, b.w.log], [a.w.grain, a.w.log]);
    const rep = plain(B.replayReport());
    need(rep.hits === 5 && !rep.miss.length && !rep.changed.length && !rep.unused.length, JSON.stringify(rep));
    let stale = null;
    try { B.replay(Object.assign({}, tape, { version: 2 })); } catch (e) { stale = e; }
    need(stale && stale.message.includes('这一盘是 v2'), String(stale && stale.message));
    await b.s.close();
  });

  console.log('[smoke-referee-resume] ' + pass + ' pass / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
