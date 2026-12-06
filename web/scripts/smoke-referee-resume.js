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

  await test('撤回整次：照开工前快照回到按键之前；撤回了再 go、再收束都不调模型', async () => {
    const m = model();
    let t = null, restores = 0, release = null;
    const held = new Promise((r) => { release = r; });
    t = await session([m.use([['grain', { delta: -30 }], ['halt', {}], ['grain', { delta: -7 }]]), closeBoth(m), m.say('收工。')],
      { rollback: async () => { restores++; await held; Object.assign(t.w, JSON.parse(before)); return true; } });
    const before = JSON.stringify(t.w);
    const r = await t.run.go();
    need(r.stop.reason === 'aborted' && t.w.grain === 70, JSON.stringify(r));
    // 回滚当中再 go 不认
    const pending = t.run.undo();
    let mid = null;
    try { await t.run.go(); } catch (err) { mid = err; }
    release();
    const u = await pending;
    need(mid && /已在办/.test(mid.message), String(mid && mid.message));
    need(u.stop.reason === 'undone' && restores === 1 && t.run.closed, JSON.stringify(u));
    eq([t.w.grain, t.w.log], [100, []]);
    const again = await t.run.go(), wrapped = await t.run.wrapUp(), twice = await t.run.undo();
    need([again, wrapped, twice].every((x) => x.stop.reason === 'undone') && restores === 1 && t.s.seen.length === 1, JSON.stringify([again.stop, wrapped.stop, twice.stop, restores, t.s.seen.length]));
    noViolations(t.s);
    await t.s.close();
  });

  await test('就此收束：没结的留案（增补的也一样），已结的照旧；收束了再 go 不调模型', async () => {
    const m = model();
    const t = await session([m.use([['close', { id: 'm1', account: '拨粮赈济' }], ['add', { title: '查盐课' }], ['halt', {}]]), m.say('不该发到这里')]);
    const r = await t.run.go();
    need(r.stop.reason === 'aborted', JSON.stringify(r));
    const w = await t.run.wrapUp();
    need(w.stop.reason === 'wrapped' && /没结的 2 件已留案/.test(w.stop.message) && t.run.closed, JSON.stringify(w));
    eq(t.run.docket.items().map((i) => [i.id, i.status, i.reason, i.by]), [['m1', 'closed', '', ''], ['m2', 'deferred', '玩家就此收束', 'player'], ['m3', 'deferred', '玩家就此收束', 'player']]);
    eq(w.docket, { total: 3, open: 0, active: 0, closed: 1, failed: 0, deferred: 2 });
    const again = await t.run.go();
    need(again.stop.reason === 'wrapped' && t.s.seen.length === 1, JSON.stringify([again.stop, t.s.seen.length]));
    let e = null;
    try { await t.run.undo(); } catch (err) { e = err; }
    need(e && /没有开工前快照/.test(e.message), String(e && e.message));
    await t.s.close();
  });

  await test('撤、收束：推演还在办时不认；办完了再 go 不调模型；存档换了撤不了', async () => {
    const m = model();
    let restores = 0;
    const t = await session([Object.assign(m.say('迟到'), { delayMs: 300 }), closeBoth(m), m.say('收工。')], { rollback: () => { restores++; return true; } });
    const p = t.run.go();
    await new Promise((r) => setTimeout(r, 40));
    const errs = [];
    for (const act of ['undo', 'wrapUp']) { try { await t.run[act](); errs.push(null); } catch (err) { errs.push(err.message); } }
    need(errs.every((x) => /还在办/.test(x)) && restores === 0, JSON.stringify(errs));
    t.run.stop();
    need((await p).stop.reason === 'aborted', '停下');
    const done = await t.run.go();
    need(done.stop.reason === 'done' && t.run.closed, JSON.stringify(done));
    const seen = t.s.seen.length, more = await t.run.go();
    need(more.stop.reason === 'done' && t.s.seen.length === seen, JSON.stringify([more.stop, seen, t.s.seen.length]));
    noViolations(t.s);
    await t.s.close();

    // 撤回没成（回 false、抛错）：推演照旧停着，没了结，可以接着办
    const m2 = model();
    let answer = false;
    const u = await session([m2.use([['grain', { delta: -5 }], ['halt', {}]]), closeBoth(m2), m2.say('收工。')], { rollback: () => { if (answer === 'throw') throw new Error('快照坏了'); return answer; } });
    need((await u.run.go()).stop.reason === 'aborted', '停下');
    const fails = [];
    for (const a of [false, 'throw']) { answer = a; try { await u.run.undo(); fails.push(null); } catch (err) { fails.push(err.message); } }
    eq(fails, ['撤回没成：开工前快照回不去', '撤回没成：快照坏了']);
    need(!u.run.closed && !u.run.running && (await u.run.go()).stop.reason === 'done', '撤回没成照旧能接着办');
    await u.s.close();

    let stale = 0;
    const v = await session([], { call: async () => ({ ok: false, error: { code: 'stale-world', message: '存档已换' } }), rollback: () => { stale++; return true; } });
    need((await v.run.go()).stop.reason === 'stale-world', 'stale');
    let e = null;
    try { await v.run.undo(); } catch (err) { e = err; }
    need(e && /存档已换，撤回不了/.test(e.message) && stale === 0, String(e && e.message));
    await v.s.close();
  });

  console.log('[smoke-referee-resume] ' + pass + ' pass / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
