#!/usr/bin/env node
'use strict';
// smoke-clock-phase3.js — 时钟 · 时 3 验收冒烟测试（总纲 5.5 / 5.7 / 5.9 与第八章「时3」）：
// 1. 桩模型「三节一推演」（连走 90 日跨 3 次月结、触发 90 日提醒、再做 1 次 clockDriven 全推，零双算且写回排未来）
// 2. 桩模型「一节三推演」（30 日内第 7 / 16 / 25 日连做 3 次短/中推，第 30 日准时统一月结，期间改判与撤销未兑现条目）
// 3. 推演排未来约束：30 日排演期上限、路程下限自动校验、已兑现拒绝改判/撤销、拒收写入回执
// 4. 走满三十日三档（pause / continue / auto_infer 含无密钥降级）、180 日硬上限停钟（有密钥阻断 vs 无密钥不死锁）
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const WEB = path.resolve(__dirname, '..');
let pass = 0;
let fail = 0;

function ok(cond, msg) {
  if (cond) {
    pass++;
    console.log('  ok - ' + msg);
  } else {
    fail++;
    console.error('  FAIL - ' + msg);
  }
}

function loadScripts(ctx, files) {
  for (const f of files) {
    vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), ctx, { filename: f });
  }
}

function makeSandbox(opts) {
  opts = opts || {};
  const busEvents = [];
  const unapplied = [];
  const applied = [];
  const counters = { tax: 0, expense: 0, systems: 0, armory: 0, tail: 0 };

  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp,
    Error, TypeError, RangeError, Promise, Map, Set, isFinite, isNaN, parseInt, parseFloat,
    setTimeout, clearTimeout,
    _busEvents: busEvents,
    _unapplied: unapplied,
    _applied: applied,
    _counters: counters,
    addEB() {},
    recordUnappliedChange(field, item, reason, source) {
      unapplied.push({ field, item, reason, source });
    },
    GameEventBus: { emit(name, payload) { busEvents.push({ name, payload }); }, on() {} },
    GameHooks: { on() {}, emit() {} },
    getTurnDays() { return 30; },
    _getDaysPerTurn() { return 30; },
    CascadeTax: { collect() { counters.tax++; } },
    FixedExpense: { collect() { counters.expense++; } },
    TMArmory: { runTurn() { counters.armory++; } },
    _tmRunEndTurnDeterministicTail() { counters.tail++; },
    _endTurn_updateSystems(tr, zw, o) {
      counters.systems++;
      if (o && o.clockMonthly && ctx.TM.SimTime && ctx.TM.SimTime.prepareMonthly) {
        const iv = ctx.TM.SimTime.prepareMonthly(ctx.GM, o.days || 30);
        ctx.GM.turn = (Number(ctx.GM.turn) || 1) + 1;
        ctx.TM.SimTime.commit(ctx.GM, iv);
      } else {
        ctx.GM.turn = (Number(ctx.GM.turn) || 1) + 1;
      }
    },
    applyAITurnChanges(changes) {
      applied.push(JSON.parse(JSON.stringify(changes)));
      return { ok: true };
    },
    P: {
      conf: { aiCallDepth: 'full' },
      api: opts.hasKey ? { key: 'sk-stub', url: 'https://stub.invalid/v1' } : {},
      time: { daysPerTurn: 30 },
      mapData: null
    },
    GM: null
  };
  ctx.window = ctx;
  ctx.global = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);

  // 简易路程：京师(r-bj) 到 西安(r-xa) 900km（常行 100km/日 → 9日，加急 300km/日 → 3日）
  ctx.TM = {
    MapRouteDays: {
      planRoute(map, fromId, toId) {
        if ((fromId === 'r-bj' && toId === 'r-xa') || (fromId === 'r-xa' && toId === 'r-bj')) {
          return { status: 'reachable', km: 900, path: [fromId, toId], segments: [{ fromRegionId: fromId, toRegionId: toId, km: 900 }] };
        }
        return { status: 'unreachable', km: Infinity, path: [], segments: [] };
      }
    }
  };
  loadScripts(ctx, [
    'tm-sim-time.js',
    'tm-timeline.js',
    'tm-clock.js',
    'tm-endturn-pipeline-executor.js',
    'tm-endturn-pipeline-steps.js'
  ]);

  ctx.GM = {
    turn: 1,
    _energy: 80,
    _energyMax: 100,
    guoku: { money: 2000, grain: 1000, cloth: 300 },
    neitang: { money: 500, grain: 200, cloth: 100 },
    chars: [
      { id: 'c-hu', name: '胡廷宴', alive: true, position: '陕西巡抚', officialTitle: '陕西巡抚', regionId: 'r-xa', location: '西安' }
    ],
    armies: [],
    mapData: { regions: [{ id: 'r-bj', name: '京师' }, { id: 'r-xa', name: '西安' }] },
    officeTree: [],
    facs: [{ id: 'ming', name: '明朝廷', officeTree: [] }],
    marchOrders: [],
    letters: []
  };
  ctx.P.mapData = ctx.GM.mapData;
  return ctx;
}

// 桩模型模拟一次 clockDriven 推演：跑 post-ai-edict + systems（验证跳过）+ markInferenceDone
async function runStubClockInference(ctx, sc1Payload) {
  const win = ctx.TM.Clock.getInferenceWindow(ctx.GM);
  const steps = ctx.TM.Endturn.PipelineSteps.list;
  const postStep = steps.find((s) => s.name === 'post-ai-edict');
  const sysStep = steps.find((s) => s.name === 'systems');
  const pCtx = {
    meta: { clockDriven: true, clockWindow: win },
    input: { edictActions: null, tyrantActivities: [] },
    results: { sc1: sc1Payload || {}, aiResult: sc1Payload || {} }
  };
  await postStep.fn(pCtx);
  await sysStep.fn(pCtx);
  ctx.TM.Clock.markInferenceDone(ctx.GM);
  return { win, pCtx };
}

(async function main() {
  console.log('=== 1. 桩模型「三节一推演」：连走 90 日跨 3 次月结、触发 90 日提醒，再全推写回排未来 ===');
  {
    const ctx = makeSandbox({ hasKey: true });
    ctx.TM.Clock.enable(ctx.GM, { resetCycle: true });
    ctx.TM.Clock.setMonthlyMode('continue', ctx.GM); // 走满一节不停，连走三节

    ctx.TM.Clock.setSpeed(3);
    let reminderCount = 0;
    ctx.TM.Clock.on('clock:reminder', () => { reminderCount++; });

    for (let d = 1; d <= 90; d++) {
      const r = await ctx.TM.Clock.stepDay(ctx.GM);
      ok(r.ok, '三节一推演第 ' + d + ' 日推进正常');
    }
    const st90 = ctx.TM.Clock.getState(ctx.GM);
    ok(st90.day === 90 && st90.turn === 4 && st90.monthlySeq === 3, '连走 90 日完成 3 次统一月结（day=90, turn=4, monthlySeq=3）');
    ok(st90.speed === 3, 'monthlyMode=continue 下跨 3 次月结不自动停钟');
    ok(reminderCount === 1, '第 90 日（满三节）恰好触发 1 次温和提醒');
    ok(st90.inferenceScale.scale === 'full' && st90.inferenceScale.label === '全推' && st90.inferenceScale.monthlySinceInference === 3, '90 日推演规模评定为「全推」且标明跨 3 月结');

    const taxBefore = ctx._counters.tax;
    const sysBefore = ctx._counters.systems;
    const { win, pCtx } = await runStubClockInference(ctx, {
      timeline_schedules: [
        {
          action: 'schedule',
          afterDays: 2,
          fromRegion: '京师',
          toRegion: '西安', // 900km / 100 = 9日下限，afterDays=2 须被钳至 day=99
          kind: 'due',
          title: '陕北修渠拨款落账',
          basis: [{ type: 'char_alive', charId: 'c-hu' }],
          payload: { aiChanges: { tag: 'canal-done' } }
        },
        {
          action: 'schedule',
          afterDays: 45, // 超出 30 日排演期上限 → 必须拒收并记回执
          kind: 'due',
          title: '远期不排事项'
        }
      ]
    });
    ok(win.elapsedDays === 90 && win.fromDay === 0 && win.toDay === 90, '三节一推演窗口精确报告 0→90 日（90 日）');
    ok(ctx._counters.tax === taxBefore && ctx._counters.systems === sysBefore, 'clockDriven 推演零重复征税/系统步');
    ok(ctx.GM.turn === 4 && ctx.TM.Clock.getState(ctx.GM).inferenceSeq === 1 && ctx.TM.Clock.getState(ctx.GM).daysSinceInference === 0, '推演后 inferenceSeq=1、turn 仍为 4、间隔归零');

    const td = pCtx.results.timelineDirectives;
    ok(td && td.applied.length === 1 && td.rejected.length === 1, '排未来指令：1 条落地、1 条超 30 日上限拒收');
    ok(td.applied[0].day === 99, '京师→西安 900km 常行 9 日下限生效，原 afterDays=2 被钳至第 99 日（实得 ' + td.applied[0].day + '）');
    ok(ctx._unapplied.length === 1 && /超出排演期上限/.test(ctx._unapplied[0].reason), '超 30 日上限拒收条目写入回执');

    // 走到第 99 日准时兑现
    for (let d = 91; d <= 99; d++) await ctx.TM.Clock.stepDay(ctx.GM, { skipMonthly: true });
    ok(ctx._applied.length === 1 && ctx._applied[0].tag === 'canal-done', '第 99 日排未来工程准时兑现');
    ctx.TM.Clock.pause();
  }

  console.log('=== 2. 桩模型「一节三推演」：30 日内第 7 / 16 / 25 日连推三次 + 改判撤销 + 第 30 日准时月结 ===');
  {
    const ctx = makeSandbox({ hasKey: true });
    ctx.TM.Clock.enable(ctx.GM, { resetCycle: true });

    // 第 1..7 日 → 推演 #1（轻/中推，排 2 条：day=18 可改判、day=20 可撤销）
    for (let d = 1; d <= 7; d++) await ctx.TM.Clock.stepDay(ctx.GM);
    ok(ctx.TM.Clock.estimateInferenceScale(ctx.GM).scale === 'medium', '第 7 日规模评为中推');
    const r1 = await runStubClockInference(ctx, {
      timeline_schedules: [
        { id: 'tl-edit', day: 18, kind: 'due', title: '待改判军饷', payload: { aiChanges: { tag: 'edited-pay' } } },
        { id: 'tl-drop', day: 20, kind: 'due', title: '待撤销差事', payload: { aiChanges: { tag: 'dropped-task' } } }
      ]
    });
    ok(r1.win.fromDay === 0 && r1.win.toDay === 7 && r1.win.elapsedDays === 7, '第 1 推窗口 0→7（7日）');

    // 第 8..16 日 → 推演 #2（改判 tl-edit 推迟至第 22 日、撤销 tl-drop）
    for (let d = 8; d <= 16; d++) await ctx.TM.Clock.stepDay(ctx.GM);
    const r2 = await runStubClockInference(ctx, {
      timeline_schedules: [
        { action: 'reschedule', id: 'tl-edit', day: 22 },
        { action: 'cancel', id: 'tl-drop', reason: '前线罢兵' }
      ]
    });
    ok(r2.win.fromDay === 7 && r2.win.toDay === 16 && r2.win.elapsedDays === 9, '第 2 推窗口 7→16（9日）');
    ok(r2.pCtx.results.timelineDirectives.applied.length === 2, '未兑现条目改判与撤销均生效');

    // 第 17..25 日：tl-edit 于第 22 日兑现、tl-drop 永不执行；第 25 日推演 #3 试图改判已兑现的 tl-edit → 必须拒收
    for (let d = 17; d <= 25; d++) await ctx.TM.Clock.stepDay(ctx.GM);
    ok(ctx._applied.length === 1 && ctx._applied[0].tag === 'edited-pay', '改判后的 tl-edit 第 22 日兑现一次，撤销的 tl-drop 未执行');
    const r3 = await runStubClockInference(ctx, {
      timeline_schedules: [{ action: 'reschedule', id: 'tl-edit', day: 28 }]
    });
    ok(r3.win.fromDay === 16 && r3.win.toDay === 25 && r3.win.elapsedDays === 9, '第 3 推窗口 16→25（9日）');
    ok(r3.pCtx.results.timelineDirectives.rejected.length === 1 && /已兑现/.test(r3.pCtx.results.timelineDirectives.rejected[0].reason), '已兑现条目拒绝二次改判（既成事实）');

    // 第 26..30 日：恰好触发第 1 次统一月结，且整个 30 日内 3 次推演 + 1 次月结零双算
    for (let d = 26; d <= 30; d++) await ctx.TM.Clock.stepDay(ctx.GM);
    const st30 = ctx.TM.Clock.getState(ctx.GM);
    ok(st30.day === 30 && st30.turn === 2 && st30.monthlySeq === 1 && st30.inferenceSeq === 3, '一节三推演终态：day=30, turn=2, monthlySeq=1, inferenceSeq=3');
    ok(ctx._counters.tax === 1 && ctx._counters.systems === 1, '全月恰跑 1 次统一月结（零双算）');
  }

  console.log('=== 3. 走满三十日三档（pause / continue / auto_infer 含无密钥降级） ===');
  {
    // auto_infer + 有密钥 → 触发 clock:auto-infer 并停钟
    const ctxKey = makeSandbox({ hasKey: true });
    ctxKey.TM.Clock.enable(ctxKey.GM, { resetCycle: true, monthlyMode: 'auto_infer' });
    let autoInferEvents = 0;
    ctxKey.TM.Clock.on('clock:auto-infer', () => { autoInferEvents++; });
    ctxKey.TM.Clock.setSpeed(2);
    for (let d = 1; d <= 30; d++) await ctxKey.TM.Clock.stepDay(ctxKey.GM);
    ok(autoInferEvents === 1 && ctxKey.TM.Clock.getState(ctxKey.GM).speed === 0, '有密钥 + auto_infer：第 30 日月结后触发 clock:auto-infer 并停钟');

    // auto_infer + 无密钥 → 不发 clock:auto-infer，优雅降级为停钟提示
    const ctxNoKey = makeSandbox({ hasKey: false });
    ctxNoKey.TM.Clock.enable(ctxNoKey.GM, { resetCycle: true, monthlyMode: 'auto_infer' });
    let noKeyAutoInfer = 0;
    ctxNoKey.TM.Clock.on('clock:auto-infer', () => { noKeyAutoInfer++; });
    ctxNoKey.TM.Clock.setSpeed(2);
    let lastRes = null;
    for (let d = 1; d <= 30; d++) lastRes = await ctxNoKey.TM.Clock.stepDay(ctxNoKey.GM);
    ok(noKeyAutoInfer === 0 && ctxNoKey.TM.Clock.getState(ctxNoKey.GM).speed === 0, '无密钥 + auto_infer：降级为停钟提示、不发空推演事件');
    ok(lastRes.pauseReasons.some((p) => p.detail === 'monthly-auto-infer-nokey'), '降级原因明确标为 monthly-auto-infer-nokey');
  }

  console.log('=== 4. 180 日上限强制停钟（有密钥阻断直到推演 vs 无密钥单次提示不死锁） ===');
  {
    const ctxKey = makeSandbox({ hasKey: true });
    ctxKey.TM.Clock.enable(ctxKey.GM, { resetCycle: true, monthlyMode: 'continue' });
    ctxKey.TM.Clock.setSpeed(3);
    for (let d = 1; d <= 180; d++) await ctxKey.TM.Clock.stepDay(ctxKey.GM, { skipMonthly: true });
    ok(ctxKey.TM.Clock.getState(ctxKey.GM).speed === 0 && ctxKey.TM.Clock.getState(ctxKey.GM).maxIntervalReached === true, '有密钥连走 180 日未推演 → 自动强制停钟');
    ctxKey.TM.Clock.setSpeed(2);
    ok(ctxKey.TM.Clock.getState(ctxKey.GM).speed === 0, '有密钥达 180 日上限后禁止继续提速，须先推演');
    const blocked = await ctxKey.TM.Clock.stepDay(ctxKey.GM, { skipMonthly: true });
    ok(!blocked.ok && blocked.reason === 'max-interval', '有密钥达 180 日上限后 stepDay 返回 max-interval');
    ctxKey.TM.Clock.markInferenceDone(ctxKey.GM);
    ctxKey.TM.Clock.setSpeed(1);
    ok(ctxKey.TM.Clock.getState(ctxKey.GM).speed === 1, '完成一次推演后立即解除 180 日上限并恢复调速');
    ctxKey.TM.Clock.pause();

    // 无密钥纯数值模拟：第 180 日暂停提醒一次，玩家按续行后可继续走第 181 日不死锁
    const ctxNoKey = makeSandbox({ hasKey: false });
    ctxNoKey.TM.Clock.enable(ctxNoKey.GM, { resetCycle: true, monthlyMode: 'continue' });
    ctxNoKey.TM.Clock.setSpeed(3);
    for (let d = 1; d <= 180; d++) await ctxNoKey.TM.Clock.stepDay(ctxNoKey.GM, { skipMonthly: true });
    ok(ctxNoKey.TM.Clock.getState(ctxNoKey.GM).speed === 0, '无密钥第 180 日同样温和停钟提醒一次');
    ctxNoKey.TM.Clock.setSpeed(2);
    const d181 = await ctxNoKey.TM.Clock.stepDay(ctxNoKey.GM, { skipMonthly: true });
    ok(d181.ok && d181.toDay === 181 && ctxNoKey.TM.Clock.getState(ctxNoKey.GM).speed === 2, '无密钥模式恢复后可继续走第 181 日不死锁');
    ctxNoKey.TM.Clock.pause();
  }

  console.log('[smoke-clock-phase3] pass=' + pass + ' fail=' + fail);
  if (fail > 0) process.exit(1);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
