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
  {
    const { g, C, ctx } = world();
    const S = ctx.TM.SimTime;
    C.disable(g);
    for (let i = 0; i < 7; i++) {
      const p = S.prepare(g);
      g.turn++;
      S.commit(g, p);
    }
    const saved = JSON.parse(JSON.stringify(g));
    const clone = () => JSON.parse(JSON.stringify(saved));
    const date = S.now(g);
    assert.equal(date, 210);
    g.clock.remindedSeq = g.clock.maxWarnedSeq = g.clock.inferenceSeq;
    const original = JSON.stringify([g._tmTime, g.stock, g.timeline]);
    C.enable(g);
    C.enable(g);
    const state = C.getState(g);
    assert.equal(state.daysSinceInference, 0);
    assert.equal(state.daysUntilMonthly, 30);
    assert.equal(state.maxIntervalReached, false);
    assert.equal(state.monthlySeq, 0);
    assert.equal(state.inferenceSeq, 0);
    assert.equal(g.clock.remindedSeq, -1);
    assert.equal(g.clock.maxWarnedSeq, -1);
    assert.equal(JSON.stringify([g._tmTime, g.stock, g.timeline]), original);
    for (let i = 0; i < 29; i++) assert.equal((await C.stepDay(g)).monthlyRan, false);
    assert.equal(g.turn, 8);
    assert((await C.stepDay(g)).monthlyRan);
    assert.equal(g.turn, 9);
    assert.equal(C.getState(g).monthlySeq, 1);
    const resumed = world(JSON.parse(JSON.stringify(g)));
    assert.equal(resumed.C.getState().daysSinceInference, 30);
    assert.equal(resumed.C.getState().daysUntilMonthly, 30);
    const late = clone();
    // 已在启钟后另存，又实际走过一周。保留中途一次更新过的推演时间。
    late.clock.enabled = true;
    late.clock.shichen = 5;
    late.clock.lastInferenceDay = date + 3;
    S.advanceDay(late, 7);
    const restored = world(late);
    const live = restored.C.getState(late);
    assert.equal(live.daysSinceMonthly, 7);
    assert.equal(live.daysSinceInference, 4);
    assert.equal(live.shichen, 5);
    for (const invalidate of [
      t => { delete t.receipts[t.pending.id]; },
      t => { t.receipts[t.pending.id].fromDay++; },
      t => { t.pending.status = 'prepared'; },
      t => { t.pending.kind = 'monthly'; },
      t => { t.pending.toDay++; },
      t => { t.pending.fromTurn++; },
      t => { t.cycleStartDay--; },
      t => { t.turn++; }
    ]) {
      const copy = clone();
      invalidate(copy._tmTime);
      const loaded = world(copy);
      assert.equal(loaded.g.clock.lastMonthlyDay, 0);
      assert.equal(loaded.g.clock.lastInferenceDay, 0);
    }
    console.log('PASS 回合制转时辰时校核既结算日，保存重开不吃掉真实经过，不提前月结');
  }
  {
    const { C, T, g, ctx } = world();
    const order = [];
    T.registerHandler('courier-order', () => { order.push('timeline'); return { ok: true }; });
    T.schedule(g, { day: 1, shichen: 0, payload: { handler: 'courier-order' } });
    let guard;
    ctx.TM.CourierLetters = {
      stepDay(game, day) {
        assert.equal(game, g); assert.equal(day, 1);
        order.push('delivery');
        return { pendingNpcDecisions: ['npc-letter'] };
      },
      kickPendingNpcDecisions(game, day, options) {
        assert.equal(game, g); assert.equal(day, 1);
        assert.equal(C.getState().busy, false, 'NPC 酌覆必须在日拍解锁后');
        guard = options.worldCheck;
        order.push('kick');
        return { started: true, count: 1 };
      }
    };
    const [result, duplicate] = await Promise.all([C.stepDay(g), C.stepDay(g)]);
    assert.equal(duplicate.reason, 'busy');
    assert(result.ok && result.courier.npcDecisionKick.started);
    assert.deepEqual(order, ['delivery', 'timeline', 'kick']);
    assert.equal(guard(), true);
    ctx._tmLoadGen = 1;
    assert.equal(guard(), false, '换档后旧决定不能回写');
    console.log('PASS 送信先于同刻时间线，解锁后才发起酌覆，换档后旧决策失效');
  }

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
    const { C, T, g, read } = world();
    const deadline = T.schedule(g, { kind: 'deadline', day: 0, shichen: 8, title: '期限' });
    const later = T.schedule(g, { day: 0, shichen: 10, payload: { handler: 'issue' } });
    assert(deadline.ok && later.ok);
    const [first, second] = await Promise.all([C.stepDay(g), C.stepDay(g)]);
    assert.equal(g.stock, 100, '并发整日推进不得越过申时暂停并支用戌时款项');
    assert.equal(first.pauseReasons[0].kind, 'deadline');
    assert.equal(second.reason, 'busy');
    assert.equal(C.getState().day, 0);
    assert.equal(C.getState().shichen, 8);
    assert.equal(read().ticks, 8);
    assert.equal(read().days, 0);
    assert.deepEqual(Array.from(g.timeline.history, e => e.id), [deadline.id]);
    assert.deepEqual(Array.from(g.timeline.entries, e => e.id), [later.id]);

    assert.equal((await C.stepDay(g)).toDay, 1);
    assert.equal(g.stock, 80);
    assert.equal(read().days, 1);
    assert.deepEqual(Array.from(g.timeline.history, e => e.id), [deadline.id, later.id]);
    console.log('PASS 并发整日推进仅执行一笔，申时停下，主动续走才兑现戌时款项');
  }
  {
    const { C, T, g, fire, read } = world();
    assert(T.schedule(g, { day: 0, shichen: 10, payload: { handler: 'issue' } }).ok);
    C.setSpeed(5);
    const batch = C.stepDay(g);
    const slot = C.stepShichen(g);
    const settle = C.runMonthlySettlement(g);
    const timer = fire();
    assert.equal(C.getState().shichen, 1, '单步和计时器不能插进仍在执行的整日批次');
    const [day, reentry, earlyMonth] = await Promise.all([batch, slot, settle, timer]);
    assert.equal(reentry.reason, 'busy');
    assert.equal(earlyMonth.reason, 'busy');
    assert.equal(day.toDay, 1);
    assert.equal(g.stock, 80);
    assert.equal(read().ticks, 12);
    assert.equal(read().months, 0);
    assert.equal(C.getState().speed, 5, '计时器撞忙应稍候，而不是停钟');
    await fire();
    assert.equal(read().ticks, 13);
    assert.equal(C.getState().day, 1);
    assert.equal(C.getState().shichen, 1);
    console.log('PASS 整日批次挡住同时到来的手动时辰、直接月结与自动走钟，之后计时器恢复');
  }
  {
    const { C, T, g, ctx } = world();
    assert(T.schedule(g, { day: 0, shichen: 10, payload: { handler: 'issue' } }).ok);
    const stale = C.stepDay(g);
    ctx._tmLoadGen = 1;
    assert.equal((await stale).reason, 'world-changed');
    assert.equal(C.getState().day, 0);
    assert.equal(C.getState().shichen, 1);
    assert.equal(g.stock, 100);
    assert.equal((await C.stepDay(g)).toDay, 1);
    assert.equal(g.stock, 80);
    console.log('PASS 日内批次让步期间读档代数变化，旧批次不能继续');
  }
  {
    const { C, g, ctx, read } = world();
    const travel = [];
    let keju = 0;
    ctx.advanceCharTravelByDays = () => new Promise(resolve => travel.push(resolve));
    ctx.advanceKejuByDays = () => keju++;
    const stale = C.stepDay(g);
    assert.equal(travel.length, 1);

    const replacement = { turn: 1, stock: 100 };
    ctx.GM = replacement;
    ctx._tmLoadGen = 1;
    C._resetRuntimeForWorldChange();
    const fresh = C.stepDay(replacement);
    assert.equal(travel.length, 2);
    travel[0]();
    assert.equal((await stale).reason, 'world-changed');
    assert.equal(keju, 0, '旧局的日拍不能续办全局科举');
    assert.equal(read().days, 0, '旧局不能发出日拍完成通知');
    assert.equal((await C.stepShichen(replacement)).reason, 'busy', '旧批次不得释放新批次的锁');
    travel[1]();
    assert.equal((await fresh).toDay, 1);
    assert.equal(keju, 1);
    assert.equal(read().days, 1);
    assert.equal(C.getState().busy, false);
    console.log('PASS 异步日拍撞上换档时不续办旧局，也不影响新局批次的保护');
  }
  {
    const { C, T, g, ctx, fire, read } = world();
    assert(T.schedule(g, { day: 0, shichen: 2, payload: { handler: 'issue' } }).ok);
    C.setSpeed(5);
    ctx._tmActiveLoadTransaction = {};
    await fire(4);
    assert.equal(C.getState().shichen, 0);
    assert.equal(g.stock, 100);
    assert.equal((await C.stepDay(g)).reason, 'busy');
    assert.equal((await C.stepShichen(g)).reason, 'busy');
    assert.equal((await C.runMonthlySettlement(g)).reason, 'busy');
    assert(read().running, '读档尚未落地时计时器等待，不在旧局启动月结');
    ctx._tmActiveLoadTransaction = null;
    g._loadHydrationPending = true;
    await fire();
    assert.equal(C.getState().shichen, 0);
    delete g._loadHydrationPending;
    await fire(2);
    assert.equal(C.getState().shichen, 2);
    assert.equal(g.stock, 80);
    console.log('PASS 读档先占事务时单步、整日及月结不能启动，加载撤销后定时器继续');
  }
  {
    const { C, g, ctx, read } = world();
    ctx.setInterval = () => 1;
    ctx.addEventListener = () => {};
    ctx.generateMemorials = () => {};
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'tm-save-lifecycle.js'), 'utf8'), ctx,
      { filename: 'tm-save-lifecycle.js' });
    ctx._tmRebindRuntimeWorld = () => {};
    let startLoad = 0, rejectLoad, finishTravel, keju = 0;
    ctx._fullLoadGameApplyImpl = () => {
      startLoad++;
      return new Promise((_, reject) => { rejectLoad = reject; });
    };
    ctx.advanceCharTravelByDays = () => new Promise(resolve => { finishTravel = resolve; });
    ctx.advanceKejuByDays = () => keju++;

    const stepping = C.stepDay(g);
    assert.equal(C.getState().day, 1);
    assert.equal(read().days, 0);
    const denied = ctx.fullLoadGame({});
    const rejection = assert.rejects(denied, /走钟中，请稍后再读档/);
    rejection.catch(() => {}); // 基线未阻挡时下面的同步断言先报错
    assert.equal(startLoad, 0, '日拍半途时，真实读档入口不得开始捕获/水合事务');
    assert(!ctx._tmActiveLoadTransaction);
    await rejection;
    finishTravel();
    assert.equal((await stepping).toDay, 1);
    assert.equal(keju, 1);
    assert.equal(read().days, 1);

    const failedLoad = ctx.fullLoadGame({});
    assert.equal(startLoad, 1, '日拍已完成，真实读档入口仍可正常进入');
    assert(ctx._tmActiveLoadTransaction);
    await assert.rejects(ctx.fullLoadGame({}), /已有读档正在完成/);
    assert.equal((await C.stepDay(g)).reason, 'busy');
    rejectLoad(new Error('hydrate failed'));
    await assert.rejects(failedLoad, err => err.message === 'hydrate failed' && err._tmLoadRollbackComplete === true);
    assert.equal(ctx.GM, g, '真实回滚沿用原世界');
    assert.equal(ctx._tmLoadGen, 1, '真实回滚撤销读取但仍推进世代');
    delete ctx.advanceCharTravelByDays;
    assert.equal((await C.stepDay(g)).toDay, 2);
    assert.equal(keju, 2);
    assert.equal(read().days, 2);
    console.log('PASS 真实读档入口与日拍互斥；先读档、失败回滚后仍可续走，不漏日常科举');
  }
  {
    const { C, g, ctx, read } = world();
    for (let i = 0; i < 29; i++) await C.stepDay(g);
    let release;
    ctx.advanceCharTravelByDays = () => new Promise(resolve => { release = resolve; });
    const admitted = C.stepDay(g);
    ctx._tmActiveLoadTransaction = {};
    assert.equal((await C.stepDay(g)).reason, 'busy');
    release();
    const day = await admitted;
    assert.equal(day.toDay, 30);
    assert.equal(day.monthlyRan, true);
    assert.equal(read().months, 1, '世界和世代没换，已受理的日拍不能漏做第30日月结');
    console.log('PASS 加载标志不截断同世界已受理的第30日日拍与自动月结');
  }
  for (const replaceWorld of [false, true]) {
    const { C, g, ctx, read } = world();
    const labels = [];
    let notified = 0, release;
    C.on('clock:state', () => notified++);
    const wait = new Promise(resolve => { release = resolve; });
    C.setMonthlyPaint(label => { labels.push(label); return label === null ? undefined : wait; });
    const old = C.runMonthlySettlement(g);
    assert.equal(labels.length, 1);
    assert(labels[0], '应已显示旧月结进度');
    assert.equal(g._clockMonthlyBusy, true);

    if (replaceWorld) ctx.GM = { turn: 1, stock: 100 };
    else ctx._tmLoadGen = 1; // 世界对象不变，只有读档代数变化
    // 故意不调用重置钩子：仍由旧月结持有的界面必须在释放时关闭。
    release();
    assert.equal((await old).reason, 'world-changed');
    assert.equal(labels.at(-1), null, '仍持有旧进度的月结不能在换档后遗留遮罩');
    assert.equal(labels.filter(label => label === null).length, 1);
    assert.equal(g._clockMonthlyBusy, undefined);
    assert.equal(C.getState().settling, false);
    assert.equal(read().months, 0);
    assert.equal(notified, 0, '旧月结不得发出时钟状态通知');
    console.log('PASS 换档未触发重置时，旧月结收起自己的遮罩，不发状态：', replaceWorld ? '换世界对象' : '换读档代数');
  }
  for (const withPaint of [false, true]) {
    const { C, g, ctx, read } = world();
    const labels = [];
    if (withPaint) C.setMonthlyPaint(label => labels.push(label));
    for (let i = 0; i < 29; i++) await C.stepDay(g);
    let resumeOld, entered;
    const oldGate = new Promise(resolve => { resumeOld = resolve; });
    const systemEntered = new Promise(resolve => { entered = resolve; });
    let biannian = 0, tail = 0, indices = 0;
    ctx.SubTickRunner = { run() { entered(); return oldGate; } };
    ctx.processBiannian = () => { biannian++; };
    ctx._tmRunEndTurnDeterministicTail = () => { tail++; ctx.GM.stock -= 30; };
    ctx.buildIndices = () => { indices++; };
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'tm-endturn-systems.js'), 'utf8'), ctx,
      { filename: 'tm-endturn-systems.js' });
    const oldMonth = C.stepDay(g);
    await systemEntered;
    assert.equal(g._clockMonthlyBusy, true);
    const fresh = { turn: 1, stock: 100 };
    ctx.GM = fresh;
    ctx._tmLoadGen = 1;
    C._resetRuntimeForWorldChange();
    let releaseNew, newEntered;
    const newGate = new Promise(resolve => { releaseNew = resolve; });
    const newStarted = new Promise(resolve => { newEntered = resolve; });
    ctx._endTurn_updateSystems = async () => { newEntered(); await newGate; };
    const newMonth = C.runMonthlySettlement(fresh);
    await newStarted;
    const newPaint = labels.slice();
    resumeOld();
    assert.equal((await oldMonth).reason, 'world-changed');
    assert.equal(fresh.turn, 1, '旧月结不可推进新局回合');
    assert.equal(fresh._tmTime.turn, 1);
    assert.equal(fresh.stock, 100, '旧月结尾扫不可触碰新局存量');
    assert.equal(biannian, 0);
    assert.equal(tail, 0);
    assert.equal(indices, 0, '回滚旧局不能重建新局索引');
    assert.equal(read().months, 0, '不得发出旧局月结完成通知');
    assert.equal(g._clockMonthlyBusy, undefined);
    assert.equal(fresh._clockMonthlyBusy, true, '旧月结不能解开新局月结锁');
    assert.deepEqual(labels, newPaint, '旧月结不能收起新局界面进度');
    releaseNew();
    assert((await newMonth).ok);
    assert.equal(fresh._clockMonthlyBusy, undefined);
    assert.equal(read().months, 1);
    console.log('PASS 换档中止真实月结流水线及编年、尾扫，保留新锁与界面：', withPaint ? '节流让帧' : '无界面');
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
