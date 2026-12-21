#!/usr/bin/env node
'use strict';
// 真实时钟与时间线，宿主计时器由可控的毫秒时钟替换。无网络和模型依赖。
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const assert = require('node:assert/strict');

function world(saved) {
  let ms = 0, timer = null, days = 0, months = 0, ticks = 0;
  const g = saved || { turn: 1, letters: [], stock: 100, revision: 1 };
  const ctx = {
    console, GM: g, P: { conf: {} }, Date: class extends Date { static now() { return ms; } },
    setTimeout(fn, delay) {
      assert.equal(timer, null, '同一时间只能有一个计时器');
      return (timer = { fn, delay });
    },
    clearTimeout(id) { if (timer === id) timer = null; }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const name of ['tm-sim-time.js', 'tm-timeline.js', 'tm-clock.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', name), 'utf8'), ctx, { filename: name });
  }
  const { Clock: C, Timeline: T } = ctx.TM;
  C.enable(g);
  C.on('clock:day', () => days++);
  C.on('clock:month', () => months++);
  C.on('clock:shichen', () => ticks++);
  T.registerHandler('new-order', game => { game.revision++; return { ok: true }; });
  T.registerHandler('issue', game => { game.stock -= 20; return { ok: true }; });
  async function fire(n = 1) {
    for (let i = 0; i < n; i++) {
      assert(timer, '应有下一次计时');
      const task = timer;
      timer = null;
      ms += task.delay;
      task.fn();
      await new Promise(resolve => setImmediate(resolve));
    }
  }
  return { g, ctx, C, T, fire, read: () => ({ ms, days, months, ticks, running: !!timer }) };
}

(async function main() {
  for (const [speed, dayMs] of [24000, 12000, 6000, 3000, 1000].entries()) {
    const { C, g, T, fire, read } = world();
    const names = [];
    C.on('clock:shichen', e => names.push(e.shichenName));
    C.setSpeed(speed + 1);
    await fire(11);
    assert.equal(C.getState().day, 0);
    assert.equal(C.getState().shichenName, '亥时');
    await fire();
    assert.equal(names.join(''), '丑时寅时卯时辰时巳时午时未时申时酉时戌时亥时子时');
    assert.equal(read().ms, dayMs);
    assert.equal(C.getState().day, 1);
    const b = [{ type: 'custom_flag', path: 'revision', expected: 1 }];
    T.schedule(g, { id: 'old', day: 2, shichen: 5, basis: b, payload: { handler: 'issue' } });
    T.schedule(g, { day: 2, shichen: 5, kind: 'arrival', payload: { handler: 'new-order' } });
    T.schedule(g, { day: 2, shichen: 9, payload: { handler: 'issue' } });
    C.setAutoPause({ invalidated: false }, g);
    await fire(348);
    assert.deepEqual(read(), { ms: 30 * dayMs, days: 30, months: 1, ticks: 360, running: false });
    assert.equal(g.stock, 80);
    assert.equal(g.timeline.history[1].status, 'invalidated');
    assert.equal(g.timeline.history[2].resolvedShichen, 9);
    assert.equal(C.getState().monthlySeq, 1);
    console.log('PASS', speed + 1, '档，360 时辰、30 日、1 月结，同刻改令优先，旧事不落账');
  }
  {
    const { C, g, T, fire, read } = world({ turn: 1, stock: 100, clock: { enabled: true } });
    assert.equal(C.getState().shichenName, '子时');
    C.setSpeed(5);
    await fire(4);
    C.pause();
    assert(!read().running);
    assert.equal(C.getInferenceWindow().shichenName, '辰时');
    for (const s of [-1, 4, 12, 1.5]) assert.equal(T.schedule(g, { day: 0, shichen: s }).ok, false);
    const id = T.schedule(g, { day: 0, shichen: 6, payload: { handler: 'issue' } }).id;
    assert.equal(T.reschedule(g, id, { shichen: 4 }).ok, false);
    assert(T.reschedule(g, id, { shichen: 7 }).ok);
    const restored = world(JSON.parse(JSON.stringify(g)));
    assert.equal(restored.C.getState().shichenName, '辰时');
    assert.equal(restored.C.getState().speed, 0);
    restored.C.setSpeed(4);
    await restored.fire(2);
    assert.equal(restored.g.stock, 100);
    await restored.fire(6);
    assert.equal(restored.g.stock, 80);
    assert.equal(restored.g.timeline.history[0].resolvedShichen, 7);
    assert.equal(restored.read().days, 1);
    assert.equal(T.schedule(g, { day: 1, minTravelDays: 1, shichen: 3 }).entry.day, 2);
    assert.equal(T.applyInferenceDirectives(g, [{day: 0, shichen: 9, title: '收信'}]).applied.length, 1);
    assert(T.promptText(g).includes('酉时'));
    await C.stepDay(g);
    assert.equal(g.stock, 80);
    assert.equal(g.timeline.history.length, 2);
    console.log('PASS 旧档、跨时辰读档、改期、路程、推演排期和整日调用');
  }
  {
    const { C, T, g } = world();
    const id = T.schedule(g, { day: 0, shichen: 2, payload: { handler: 'issue' } }).id;
    C.holdDecision(g, id);
    const saved = JSON.stringify(g);
    const interrupted = world(JSON.parse(saved));
    await interrupted.C.stepDay(interrupted.g);
    assert.equal(interrupted.g.stock, 100);
    assert.equal(interrupted.g.timeline.pendingReview.length, 1);
    const resumed = world(JSON.parse(saved));
    assert(resumed.C.holdDecision(resumed.g, id)());
    await resumed.C.stepDay(resumed.g);
    assert.equal(resumed.g.stock, 80);
    console.log('PASS 等待中读档：未收到结果回案，重建等待并交卷只执行一次');
  }
  {
    const { C, T, g } = world();
    const order = [];
    T.registerHandler('batch', (_, entry) => { order.push(entry.id); return { ok: true }; });
    const entries = [];
    for (let i = 0; i < 509; i++) {
      const item = { id: 'packet-' + i, day: 1 + i % 3, shichen: (i * 7) % 11, payload: { handler: 'batch' } };
      assert(T.schedule(g, item).ok);
      entries.push(item);
    }
    assert(T.reschedule(g, 'packet-508', { day: 1, shichen: 0 }).ok);
    Object.assign(entries[508], { day: 1, shichen: 0 });
    const expected = entries.sort((a,b) => a.day - b.day || a.shichen - b.shichen).map(e => e.id);
    assert.deepEqual(Array.from(T.listPending(g), e => e.id), expected);
    for (let i = 0; i < 48; i++) await C.stepShichen(g);
    assert.deepEqual(order, expected);
    console.log('PASS 509 条乱序排期与改期，同刻先来先办且无漏项');
  }
  {
    const { g, C, fire, read } = world();
    C.setSpeed(5);
    await fire(359);
    C.on('clock:monthly:start', () => C.suspendForModal('legacy-dialog'));
    await fire();
    C.resumeFromModal('legacy-dialog');
    assert.equal(C.getState().lastPauseReason.kind, 'monthly');
    assert.equal(C.getState().speed, 0);
    assert(!read().running);
    assert.equal(g.clock.monthlySeq, 1);
    console.log('PASS 月结中弹出历史事件，收卷不覆盖满月暂停');
  }
  {
    const { C, g, ctx } = world();
    const labels = [];
    let proceed;
    const block = new Promise(resolve => { proceed = resolve; });
    C.setMonthlyPaint(label => { labels.push(label); return label ? block : undefined; });
    ctx.CascadeTax = { collect() { g.stock += 10; } };
    for (let day = 0; day < 30; day++) await C.stepDay(g, { skipMonthly: true });
    const job = C.runMonthlySettlement(g);
    assert.equal(g._clockMonthlyBusy, true);
    assert.equal(C.getState().settling, true);
    assert.equal((await C.stepShichen(g)).reason, 'busy');
    assert.equal((await C.runMonthlySettlement(g)).reason, 'monthly-busy');
    assert.equal(g.stock, 100);
    proceed();
    assert((await job).ok);
    assert.equal(g.stock, 110);
    assert.equal(labels.at(-1), null);
    assert.equal(g._clockMonthlyBusy, undefined);
    for (let day = 0; day < 30; day++) await C.stepDay(g, { skipMonthly: true });
    await assert.rejects(C.runMonthlySettlement(g, {
      _faultInjector(phase) { if (phase === 'after-head') throw Error('monthly test fault'); }
    }), /monthly test fault/);
    assert.equal(g.stock, 110);
    assert.equal(g.clock.monthlySeq, 1);
    assert.equal(labels.at(-1), null);
    assert.equal(C.getState().settling, false);
    console.log('PASS 月结让帧、重入保护、故障回滚、解锁');
  }
  {
    const { C, T, g, ctx } = world();
    const id = T.schedule(g, { day: 0, shichen: 7, payload: { handler: 'issue' } }).id;
    assert.equal(T.advanceToDay(g, 0, { shichen: 12 }).dueCount, 0);
    assert.equal(g.stock, 100);
    const release = C.holdDecision(g, id);
    assert(T.reschedule(g, id, { shichen: 6 }).ok);
    assert.equal(release(), false, '改期前的答复不可替新约放行');
    const releaseAgain = C.holdDecision(g, id);
    assert(T.reschedule(g, id, { basis: [] }).ok);
    assert.equal(releaseAgain(), false, '依据已替换');
    assert(C.holdDecision(g, id)());
    await C.stepDay(g);
    assert.equal(g.stock, 80);
    ctx.TM.Referee = { Rehearsal: { partition: () => true } };
    assert.equal((await C.stepShichen(g)).ok, false);
    assert.equal((await C.stepDay(g)).ok, false);
    assert.equal(C.getState().day, 1);
    assert.equal(C.getState().shichen, 0);
    console.log('PASS 错时不提前兑现、旧约答复失效、隔离预演不能手动走钟');
  }
  {
    const { C, T, g } = world();
    await C.stepShichen(g);
    const id = T.schedule(g, { day: 1, shichen: 2, title: '到埠' }).id;
    const tooLate = T.applyInferenceDirectives(g,
      [{ action: 'reschedule', id, day: 30, minTravelDays: 30, shichen: 0 }]);
    assert.equal(tooLate.applied.length, 0);
    assert.equal(tooLate.rejected.length, 1);
    assert.equal(g.timeline.entries[0].day, 1);
    assert.equal(g.timeline.entries[0].shichen, 2);
    const legal = T.applyInferenceDirectives(g, [{ action: 'update', id, shichen: 5 }]);
    assert.equal(legal.applied.length, 1);
    assert.equal(g.timeline.entries[0].shichen, 5);
    console.log('PASS 只改时辰、路程顺延不得越过排期上限');
  }
  for (const delay of [0, 5000, 14000]) {
    const { C, T, g, fire, read } = world();
    const id = T.schedule(g, { day: 0, shichen: 6, payload: { handler: 'issue' } }).id;
    const release = C.holdDecision(g, id);
    C.setSpeed(5);
    while (read().ms < delay) {
      await fire();
      assert.equal(g.stock, 100);
      assert(C.getState().shichen < 6);
    }
    if (delay) {
      assert(C.getState().waitingForDecision);
      C.pause();
      assert(!read().running);
    }
    assert(release());
    assert(!release());
    if (delay) {
      assert(!read().running, '晚到的回执不得自行重开走钟');
      C.setSpeed(2);
    }
    await fire(6 - C.getState().shichen);
    assert.equal(g.stock, 80);
    assert.equal(g.timeline.history[0].resolvedShichen, 6);
    assert.equal(C.getState().speed, delay ? 2 : 5);
    console.log('PASS 模拟延迟', delay, 'ms，午时只兑现一次');
  }
  {
    const { C, T, g, fire, read, ctx } = world();
    const id = T.schedule(g, { day: 0, shichen: 3, payload: { handler: 'issue' } }).id;
    const release = C.holdDecision(g, id);
    C.setSpeed(5);
    await fire(3);
    assert(C.getState().waitingForDecision);
    T.cancel(g, id);
    await fire(1);
    assert.equal(C.getState().shichen, 3);
    assert(!release());
    assert.equal(g.stock, 100);
    ctx._tmLoadGen = 1;
    await fire();
    assert(!read().running);
    assert.equal(C.getState().speed, 0);
    console.log('PASS 撤销等待、旧局计时器失效');
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
