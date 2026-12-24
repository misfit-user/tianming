#!/usr/bin/env node
'use strict';
// smoke-clock-timeline.js — 时钟 · 时 2 冒烟测试：
// 覆盖 TM.Timeline（排期/路程下限/到日兑现/五类依据核验与作废回案/改判撤销/期限到期/存读档/月结回滚/推演提示词与消费）
// 与 TM.ArmyMarch 日拍收口 3 项（blocked.sinceDay / 日拍只记开拔受阻抵达 / 【行军状况】自上次推演以来窗口）。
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
    const src = fs.readFileSync(path.join(WEB, f), 'utf8');
    vm.runInContext(src, ctx, { filename: f });
  }
}

function makeSandbox() {
  const events = [];
  const ebs = [];
  const appliedChanges = [];
  const ctx = {
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    Number,
    String,
    Boolean,
    RegExp,
    Error,
    TypeError,
    RangeError,
    Promise,
    Map,
    Set,
    isFinite,
    isNaN,
    parseInt,
    parseFloat,
    setTimeout,
    clearTimeout,
    _ebs: ebs,
    _events: events,
    _appliedChanges: appliedChanges,
    addEB(cat, text) { ebs.push('[' + cat + '] ' + text); },
    GameEventBus: { emit(name, payload) { events.push({ name, payload }); }, on() {} },
    GameHooks: { on() {}, emit() {} },
    applyAITurnChanges(changes) {
      appliedChanges.push(JSON.parse(JSON.stringify(changes)));
      if (changes && changes._forceFail) return { ok: false, reason: '模拟写口拒绝' };
      return { ok: true };
    },
    getTurnDays() { return 30; },
    _getDaysPerTurn() { return 30; },
    P: {
      conf: {},
      time: { daysPerTurn: 30 },
      mapData: null
    },
    GM: null
  };
  ctx.window = ctx;
  ctx.global = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  loadScripts(ctx, ['tm-sim-time.js', 'tm-timeline.js', 'tm-clock.js']);
  return ctx;
}

function makeBaseGM() {
  return {
    turn: 1,
    _energy: 60,
    _energyMax: 100,
    guoku: { money: 1000, grain: 500, cloth: 200 },
    neitang: { money: 400, grain: 100, cloth: 50 },
    chars: [
      { id: 'c-hu', name: '胡廷宴', alive: true, position: '陕西巡抚', officialTitle: '陕西巡抚', regionId: 'r-xa', location: '西安' },
      { id: 'c-sun', name: '孙传庭', alive: true, position: '兵部右侍郎', officialTitle: '兵部右侍郎', regionId: 'r-bj', location: '京师' }
    ],
    armies: [
      { id: 'a-gn', name: '关宁军', faction: '明朝廷', soldiers: 30000, regionId: 'r-ny', location: '宁远', state: 'garrison' }
    ],
    mapData: {
      regions: [
        { id: 'r-xa', name: '西安' },
        { id: 'r-bj', name: '京师' },
        { id: 'r-ny', name: '宁远' },
        { id: 'r-sy', name: '沈阳' }
      ]
    },
    adminHierarchy: {
      player: {
        factionId: 'ming',
        divisions: [
          { id: 'r-xa', name: '西安', publicTreasury: { money: { stock: 600 }, grain: { stock: 4000 }, cloth: { stock: 100 } } }
        ]
      }
    },
    officeTree: [],
    facs: [{ id: 'ming', name: '明朝廷', officeTree: [] }],
    marchOrders: [],
    letters: []
  };
}

function makeMarchSandbox() {
  const ebs = [];
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp,
    Error, TypeError, RangeError, Promise, Map, Set, isFinite, isNaN, parseInt, parseFloat,
    setTimeout, clearTimeout,
    _ebs: ebs,
    addEB(cat, text) { ebs.push('[' + cat + '] ' + text); },
    GameEventBus: { emit() {}, on() {} },
    GameHooks: { on() {}, emit() {} },
    getTurnDays() { return 30; },
    _getDaysPerTurn() { return 30; },
    BattleEngine: { _getSeason() { return '秋'; } },
    MarchSystem: { _getConfig() { return {}; } },
    P: { conf: {}, time: { daysPerTurn: 30 } },
    GM: null
  };
  ctx.window = ctx;
  ctx.global = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  // 极简直线四城地图：甲城(0,0) -170km-> 乙城 -170km-> 丙城 -170km-> 丁城（日行 17km → 每程 10 日）
  const regions = [
    { id: 'r-a', name: '甲城' },
    { id: 'r-b', name: '乙城' },
    { id: 'r-c', name: '丙城' },
    { id: 'r-d', name: '丁城' }
  ];
  const order = ['r-a', 'r-b', 'r-c', 'r-d'];
  ctx.TMMapLocations = {
    enabled(m) { return !!(m && Array.isArray(m.regions) && m.regions.length > 0); },
    read(army) { return { regionId: army.regionId }; },
    getArmyRegionId(army) { return army.regionId; },
    moveArmy(army, game, rid) {
      army.regionId = String(rid);
      const r = regions.find((x) => x.id === String(rid));
      army.location = r ? r.name : String(rid);
    },
    resolveText(q) {
      const s = String(q || '').trim();
      const r = regions.find((x) => x.id === s || x.name === s);
      return r ? { regionId: r.id, candidateRegionIds: [r.id] } : { regionId: '', candidateRegionIds: [] };
    },
    placeRegionIds() { return []; }
  };
  ctx.TM = {
    MapRouteDays: {
      planRoute(map, fromId, toId) {
        const i = order.indexOf(String(fromId));
        const j = order.indexOf(String(toId));
        if (i < 0 || j < 0) return { status: 'unreachable', km: Infinity, path: [], segments: [] };
        const step = i <= j ? 1 : -1;
        const pathIds = [];
        for (let k = i; k !== j + step; k += step) pathIds.push(order[k]);
        const segs = [];
        for (let k = 0; k < pathIds.length - 1; k++) {
          segs.push({ fromRegionId: pathIds[k], toRegionId: pathIds[k + 1], km: 170 });
        }
        return { status: 'reachable', path: pathIds, segments: segs, km: segs.length * 170 };
      }
    }
  };
  loadScripts(ctx, ['tm-sim-time.js', 'tm-army-march.js', 'tm-timeline.js', 'tm-clock.js']);
  ctx.GM = {
    turn: 1,
    _energy: 100,
    _energyMax: 100,
    mapData: { regions },
    facs: [{ id: 'ming', name: '明朝廷' }, { id: 'jin', name: '后金' }],
    activeWars: [{ attacker: 'ming', defender: 'jin' }],
    armies: [
      { id: 'a1', name: '步营', faction: '明朝廷', factionId: 'ming', soldiers: 5000, regionId: 'r-a', location: '甲城', state: 'garrison', composition: [{ type: '步兵', count: 5000 }] }
    ],
    marchOrders: [],
    letters: []
  };
  ctx.P.mapData = ctx.GM.mapData;
  return ctx;
}

(async function main() {
  console.log('=== 1. 排期、路程下限、到日兑现 ===');
  {
    const ctx = makeSandbox();
    ctx.GM = makeBaseGM();
    ctx.P.mapData = ctx.GM.mapData;
    ctx.TM.Clock.enable(ctx.GM, { resetCycle: true });

    const r1 = ctx.TM.Timeline.schedule(ctx.GM, {
      day: 2,
      minTravelDays: 5,
      kind: 'due',
      title: '延安赈灾粮抵县',
      summary: '开仓三千石落账',
      basis: [
        { type: 'char_alive', charId: 'c-hu', name: '胡廷宴' },
        { type: 'char_in_office', charId: 'c-hu', position: '陕西巡抚' },
        { type: 'army_present', armyId: 'a-gn', regionId: 'r-ny' },
        { type: 'treasury_enough', account: 'region:r-xa', resource: 'grain', amount: 3000 },
        { type: 'char_at_region', charId: 'c-hu', regionId: 'r-xa' }
      ],
      payload: { aiChanges: { fiscal_adjustments: [{ target: 'guoku', kind: 'expense', amount: 100 }] }, eventText: '赈粮准时到县。' }
    });
    ok(r1.ok && r1.entry.day === 5, 'minTravelDays=5 强制排期不得早于第 5 日（实得 day=' + r1.entry.day + '）');
    ok(ctx.TM.Timeline.listPending(ctx.GM).length === 1, '排期进入待兑现队列');

    for (let d = 1; d <= 4; d++) {
      const step = await ctx.TM.Clock.stepDay(ctx.GM, { skipMonthly: true });
      ok(step.timeline.dueCount === 0, '第 ' + d + ' 日未到期不提前兑现');
    }
    ok(ctx._appliedChanges.length === 0, '未到第 5 日前写口未触发');

    const day5 = await ctx.TM.Clock.stepDay(ctx.GM, { skipMonthly: true });
    ok(day5.toDay === 5 && day5.timeline.executed.length === 1 && day5.timeline.invalidated.length === 0, '第 5 日五项依据全成立，准时兑现 1 条');
    ok(ctx._appliedChanges.length === 1 && ctx._appliedChanges[0].fiscal_adjustments[0].amount === 100, '兑现调用 applyAITurnChanges 落账一次');
    ok(ctx.TM.Timeline.listPending(ctx.GM).length === 0 && ctx.TM.Timeline.listPendingReview(ctx.GM).length === 0, '兑现后移出待办且不进回案');
    ok(!ctx.TM.Timeline.reschedule(ctx.GM, r1.id, { day: 10 }).ok && !ctx.TM.Timeline.cancel(ctx.GM, r1.id).ok, '已兑现条目是既成事实，拒绝改判与撤销');
  }

  console.log('=== 2. 毁掉五类依据 → 到日作废回案 + 自动停钟 ===');
  {
    const ctx = makeSandbox();
    ctx.GM = makeBaseGM();
    ctx.P.mapData = ctx.GM.mapData;
    ctx.TM.Clock.enable(ctx.GM, { resetCycle: true });

    ctx.TM.Timeline.schedule(ctx.GM, { day: 3, kind: 'due', title: '甲：人死失效', basis: [{ type: 'char_alive', name: '胡廷宴' }], payload: { aiChanges: { tag: 'dead' } } });
    ctx.TM.Timeline.schedule(ctx.GM, { day: 3, kind: 'due', title: '乙：离任失效', basis: [{ type: 'char_in_office', charId: 'c-sun', position: '兵部右侍郎' }], payload: { aiChanges: { tag: 'office' } } });
    ctx.TM.Timeline.schedule(ctx.GM, { day: 3, kind: 'due', title: '丙：军移失效', basis: [{ type: 'army_present', armyId: 'a-gn', regionName: '宁远' }], payload: { aiChanges: { tag: 'army' } } });
    ctx.TM.Timeline.schedule(ctx.GM, { day: 3, kind: 'due', title: '丁：库空失效', basis: [{ type: 'treasury_enough', account: 'guoku', resource: 'money', amount: 5000 }], payload: { aiChanges: { tag: 'treasury' } } });
    ctx.TM.Timeline.schedule(ctx.GM, { day: 3, kind: 'due', title: '戊：离地失效', basis: [{ type: 'char_at_region', charId: 'c-sun', regionName: '京师' }], payload: { aiChanges: { tag: 'loc' } } });

    // 第 2 日前破坏全部 5 条依据
    ctx.GM.chars[0].alive = false;
    ctx.GM.chars[1].position = '';
    ctx.GM.chars[1].officialTitle = '';
    ctx.GM.chars[1].regionId = 'r-xa';
    ctx.GM.chars[1].location = '西安';
    ctx.GM.armies[0].regionId = 'r-sy';
    ctx.GM.armies[0].location = '沈阳';
    ctx.GM.guoku.money = 200;

    ctx.TM.Clock.setSpeed(2);
    await ctx.TM.Clock.stepDay(ctx.GM, { skipMonthly: true });
    await ctx.TM.Clock.stepDay(ctx.GM, { skipMonthly: true });
    const d3 = await ctx.TM.Clock.stepDay(ctx.GM, { skipMonthly: true });
    ok(d3.timeline.invalidated.length === 5 && d3.timeline.executed.length === 0, '五项依据均失效 → 全部作废回案、零误兑现');
    ok(ctx._appliedChanges.length === 0, '作废条目绝不触发落账');
    const revs = ctx.TM.Timeline.listPendingReview(ctx.GM);
    ok(revs.length === 5 &&
      /身故/.test(revs[0].reason) &&
      /离任/.test(revs[1].reason) &&
      /离开宁远/.test(revs[2].reason) &&
      /不足/.test(revs[3].reason) &&
      /不在京师/.test(revs[4].reason), '五条回案精确标明所失依据原因');
    ok(ctx.TM.Clock.getState(ctx.GM).speed === 0 && d3.pauseReasons.some((p) => p.kind === 'invalidated'), '依据失效回案触发时钟自动暂停');
    const pText = ctx.TM.Timeline.promptText(ctx.GM);
    ok(pText.includes('【时间线回案与到期期限') && pText.includes('作废回案') && pText.includes('身故'), '推演提示词带出回案与失效原因');
    ctx.TM.Clock.markInferenceDone(ctx.GM);
    ok(ctx.TM.Timeline.listPendingReview(ctx.GM).length === 0 && ctx.TM.Timeline.promptText(ctx.GM) === '', '推演完成后自动消费已处理回案');
  }

  console.log('=== 3. 改判、撤销、期限到期与重要到达暂停 ===');
  {
    const ctx = makeSandbox();
    ctx.GM = makeBaseGM();
    ctx.P.mapData = ctx.GM.mapData;
    ctx.TM.Clock.enable(ctx.GM, { resetCycle: true });

    const rMove = ctx.TM.Timeline.schedule(ctx.GM, { day: 2, kind: 'due', title: '可改判工程', payload: { handler: 'testBuild' } });
    const rCancel = ctx.TM.Timeline.schedule(ctx.GM, { day: 2, kind: 'due', title: '被撤销安排', payload: { handler: 'testBuild' } });
    const rDl = ctx.TM.Timeline.schedule(ctx.GM, { day: 2, kind: 'deadline', title: '陕北催赈限期', payload: { overdueNote: '逾期未报' } });
    const rArr = ctx.TM.Timeline.schedule(ctx.GM, { day: 3, kind: 'arrival', title: '巡抚回批抵京', visibility: 'public', autoPause: true });

    let builtCount = 0;
    ctx.TM.Timeline.registerHandler('testBuild', () => { builtCount++; return { ok: true, built: true }; });

    ok(ctx.TM.Timeline.reschedule(ctx.GM, rMove.id, { day: 4 }).ok, '未兑现条目允许改判推迟至第 4 日');
    ok(ctx.TM.Timeline.cancel(ctx.GM, rCancel.id, '改议作罢').ok, '未兑现条目允许撤销');
    ok(ctx.TM.Timeline.promptText(ctx.GM).includes('已排未兑现的后续事项') && ctx.TM.Timeline.promptText(ctx.GM).includes(rMove.id), '推演提示词列出未兑现后续供改判');

    ctx.TM.Clock.setSpeed(1);
    await ctx.TM.Clock.stepDay(ctx.GM, { skipMonthly: true });
    const d2 = await ctx.TM.Clock.stepDay(ctx.GM, { skipMonthly: true });
    ok(builtCount === 0, '第 2 日：已推迟与已撤销的工程均未执行');
    ok(d2.timeline.deadlines.length === 1 && d2.timeline.deadlines[0].id === rDl.id, '第 2 日期限到期并入回案');
    ok(ctx.TM.Clock.getState(ctx.GM).speed === 0 && d2.pauseReasons.some((p) => p.kind === 'deadline'), '期限到期触发自动停钟');

    // 关闭 deadline 开关、开启 interaction，验证重要到达停钟
    ctx.TM.Clock.setAutoPause({ deadline: false, interaction: true }, ctx.GM);
    ctx.TM.Clock.setSpeed(1);
    const d3 = await ctx.TM.Clock.stepDay(ctx.GM, { skipMonthly: true });
    ok(d3.timeline.arrivals.length === 1 && d3.timeline.arrivals[0].id === rArr.id, '第 3 日重要到达准时触发');
    ok(ctx.TM.Clock.getState(ctx.GM).speed === 0 && d3.pauseReasons.some((p) => p.kind === 'interaction' && p.detail === 'timeline-arrival'), 'autoPause 到达触发交互自动停钟');

    const d4 = await ctx.TM.Clock.stepDay(ctx.GM, { skipMonthly: true });
    ok(d4.timeline.executed.length === 1 && builtCount === 1, '第 4 日改判后的工程准时执行一次');
  }

  console.log('=== 4. 存读档往返不丢 + 旧档兼容 + 月结失败回滚 ===');
  {
    const ctx1 = makeSandbox();
    ctx1.GM = makeBaseGM();
    ctx1.P.mapData = ctx1.GM.mapData;
    ctx1.TM.Clock.enable(ctx1.GM, { resetCycle: true });
    ctx1.TM.Timeline.schedule(ctx1.GM, { day: 6, kind: 'due', title: '跨档兑现', payload: { aiChanges: { tag: 'after-load' } } });
    await ctx1.TM.Clock.stepDay(ctx1.GM, { skipMonthly: true });
    await ctx1.TM.Clock.stepDay(ctx1.GM, { skipMonthly: true });
    const saved = JSON.stringify(ctx1.GM);

    // 读入全新沙箱
    const ctx2 = makeSandbox();
    ctx2.GM = JSON.parse(saved);
    ctx2.P.mapData = ctx2.GM.mapData;
    ctx2.TM.Clock.ensure(ctx2.GM);
    ok(ctx2.TM.Timeline.listPending(ctx2.GM).length === 1 && ctx2.TM.Clock.getState(ctx2.GM).timelinePending === 1, '读档后待兑现时间线原样保留');
    for (let i = 0; i < 4; i++) await ctx2.TM.Clock.stepDay(ctx2.GM, { skipMonthly: true });
    ok(ctx2._appliedChanges.length === 1 && ctx2._appliedChanges[0].tag === 'after-load', '读档后走到第 6 日准时兑现');

    // 旧档缺 GM.timeline 兼容
    const legacyGM = makeBaseGM();
    delete legacyGM.timeline;
    ctx2.GM = legacyGM;
    ctx2.TM.Timeline.ensure(ctx2.GM);
    ok(Array.isArray(ctx2.GM.timeline.entries) && ctx2.GM.timeline.entries.length === 0, '旧档无 GM.timeline 时自动补空无副作用');

    // 月结失败原子回滚 GM.timeline
    ctx2.TM.Timeline.schedule(ctx2.GM, { day: 40, kind: 'due', title: '月结前排期' });
    let threw = false;
    try {
      await ctx2.TM.Clock.runMonthlySettlement(ctx2.GM, {
        _faultInjector(phase, G) {
          if (phase === 'after-head') {
            ctx2.TM.Timeline.schedule(G, { day: 45, kind: 'due', title: '故障月内脏排期' });
            throw new Error('模拟月结故障');
          }
        }
      });
    } catch (_e) { threw = true; }
    ok(threw && ctx2.TM.Timeline.listPending(ctx2.GM).length === 1 && ctx2.TM.Timeline.listPending(ctx2.GM)[0].title === '月结前排期', '月结故障回滚完整恢复 GM.timeline');
  }

  console.log('=== 5. 行军日拍收口 3 项（sinceDay / 仅记开拔受阻抵达 / 自上次推演以来） ===');
  {
    const ctx = makeMarchSandbox();
    ctx.TM.Clock.enable(ctx.GM, { resetCycle: true });

    // 甲城 -> 丁城（3 程 × 10 日 = 30 日）；在丙城埋敌军，第 10 日到乙城，第 20 日在乙城受阻于丙城敌军
    ctx.GM.armies.push({ id: 'foe1', name: '两黄旗', faction: '后金', factionId: 'jin', soldiers: 8000, regionId: 'r-c', location: '丙城', state: 'garrison' });
    const st = ctx.TM.ArmyMarch.start(ctx.GM.armies[0], '丁城', { game: ctx.GM });
    ok(st.ok && st.order.startDay === 0, '开拔记录 startDay=0');
    const startNotes = ctx._ebs.filter((x) => /开拔/.test(x)).length;
    ok(startNotes === 1, '开拔正常写入 1 条记事');

    // 走 15 天（第 10 日过乙城，时钟日拍模式不得刷「经乙城，往丁城尚余约」过境日志）
    for (let d = 1; d <= 15; d++) {
      await ctx.TM.Clock.stepDay(ctx.GM, { skipMonthly: true });
    }
    const transitSpam = ctx._ebs.filter((x) => /经乙城/.test(x)).length;
    ok(transitSpam === 0, '时钟日拍模式过境乙城不刷「经某某」过境记事（实得 ' + transitSpam + ' 条）');
    ok(ctx.GM.armies[0].regionId === 'r-b', '第 15 日步营已实际推进至乙城');

    // 走到第 20 日：在乙城遇到丙城敌军受阻
    for (let d = 16; d <= 20; d++) {
      await ctx.TM.Clock.stepDay(ctx.GM, { skipMonthly: true });
    }
    const ord = ctx.TM.ArmyMarch.activeOrder(ctx.GM.armies[0], ctx.GM);
    ok(ord && ord.blocked && ord.blocked.sinceDay === 20, '第 20 日新受阻精确记录 blocked.sinceDay=20（实得 ' + (ord && ord.blocked && ord.blocked.sinceDay) + '）');
    ok(ctx._ebs.filter((x) => /所阻/.test(x)).length === 1, '新受阻写入 1 条记事');

    // 第 21 日敌军未走，sinceDay 保持 20 不被覆写
    await ctx.TM.Clock.stepDay(ctx.GM, { skipMonthly: true });
    ok(ord.blocked && ord.blocked.sinceDay === 20, '持续受阻次日 blocked.sinceDay 保持 20 不漂移');

    // 检查时钟模式【行军状况】提示词
    const cw = ctx.TM.Clock.getInferenceWindow(ctx.GM);
    const pt = ctx.TM.ArmyMarch.promptText(ctx.GM, { clockWindow: cw });
    ok(pt.includes('自上次推演第 0 日至今日第 21 日，共 21 日'), '【行军状况】抬头写明自上次推演以来的日跨度');
    ok(pt.includes('自第 20 日起') && !/每回合 30 日/.test(pt), '受阻写明自第 20 日起，且不现旧回合步长字样');
    ok(pt.includes('[自上次推演以来行军动态]') && pt.includes('开拔') && pt.includes('所阻'), '附带自上次推演以来的开拔/受阻动态');

    // 推演完成消费行军动态，撤走敌军后走到抵达
    ctx.TM.Clock.markInferenceDone(ctx.GM);
    ctx.GM.armies[1].destroyed = true;
    for (let d = 22; d <= 45; d++) {
      await ctx.TM.Clock.stepDay(ctx.GM, { skipMonthly: true });
      if (ctx.GM.armies[0].regionId === 'r-d') break;
    }
    ok(ctx.GM.armies[0].regionId === 'r-d' && typeof ctx.GM.armies[0]._arrivedDay === 'number', '敌退后日拍续行抵达丁城并记 _arrivedDay');
    ok(ctx._ebs.filter((x) => /已抵达丁城/.test(x)).length === 1, '抵达写入 1 条记事');
    const ptAfterArrive = ctx.TM.ArmyMarch.promptText(ctx.GM, { clockWindow: ctx.TM.Clock.getInferenceWindow(ctx.GM) });
    ok(ptAfterArrive.includes('抵达丁城') && !ptAfterArrive.includes('开拔'), '即使全部在途军已抵，仍向本次推演报告本段抵达动态且不重复上次推演前事件');
    ctx.TM.Clock.markInferenceDone(ctx.GM);
    ok(ctx.TM.ArmyMarch.promptText(ctx.GM, { clockWindow: ctx.TM.Clock.getInferenceWindow(ctx.GM) }) === '', '推演消费完抵达动态且无在途军后返回空串');
  }

  console.log('=== 6. 查漏补缺回归（hidden 防剧透 / 地方状态日拍到期 / 依据字段兼容 / 写口报错与精简回执） ===');
  {
    // 6.1 hidden 排程依据失效不得向玩家 addEB 泄密，且 getState.timelinePendingPublic 不计入 hidden
    const ctx = makeSandbox();
    loadScripts(ctx, ['tm-region-status.js']);
    ctx.GM = makeBaseGM();
    ctx.P.mapData = ctx.GM.mapData;
    ctx.TM.Clock.enable(ctx.GM, { resetCycle: true });

    ctx.TM.Timeline.schedule(ctx.GM, {
      day: 3, kind: 'due', visibility: 'hidden', title: '密谋暗算某公',
      basis: [{ type: 'char_alive', charId: 'c-hu', name: '胡廷宴' }],
      payload: { aiChanges: { tag: 'secret-plot' } }
    });
    ctx.TM.Timeline.schedule(ctx.GM, {
      day: 8, kind: 'due', visibility: 'public', title: '公开拨饷',
      payload: { aiChanges: { tag: 'public-pay' } }
    });
    const st0 = ctx.TM.Clock.getState(ctx.GM);
    ok(st0.timelinePending === 2 && st0.timelinePendingPublic === 1, 'getState.timelinePendingPublic 仅统计公开排程（不暴露暗线）');

    // 令角色以 status='dead' 身故（同时验证 _isCharDead 兼容 status 字段）
    delete ctx.GM.chars[0].alive;
    ctx.GM.chars[0].status = 'dead';
    for (let d = 1; d <= 3; d++) await ctx.TM.Clock.stepDay(ctx.GM, { skipMonthly: true });
    const leaked = ctx._ebs.some((line) => line.includes('密谋暗算某公'));
    ok(!leaked, 'hidden 排程依据失效不会向玩家记事 addEB 剧透标题');
    const revHidden = ctx.TM.Timeline.listPendingReview(ctx.GM);
    ok(revHidden.length === 1 && revHidden[0].visibility === 'hidden' && /身故/.test(revHidden[0].reason), 'hidden 失效项仍正常进入回案队列且识别 status=dead');

    // 6.2 地方状态按日到期（只清 expiresDay<=today，不动民心与繁荣）
    ctx.GM.adminHierarchy = {
      ming: {
        divisions: [{
          id: 'r-xa', name: '西安', minxin: 60, prosperity: 50,
          statusEffects: [
            { id: 'se1', name: '春荒', kind: 'famine', expiresDay: 5, minxinPerTurn: -5 },
            { id: 'se2', name: '屯田兴修', kind: 'boom', expiresDay: 20, minxinPerTurn: 3 }
          ]
        }]
      }
    };
    await ctx.TM.Clock.stepDay(ctx.GM, { skipMonthly: true }); // day 4
    ok(ctx.GM.adminHierarchy.ming.divisions[0].statusEffects.length === 2, '第 4 日 expiresDay=5 状态尚未到期');
    await ctx.TM.Clock.stepDay(ctx.GM, { skipMonthly: true }); // day 5
    const leftFx = ctx.GM.adminHierarchy.ming.divisions[0].statusEffects;
    ok(leftFx.length === 1 && leftFx[0].id === 'se2', '第 5 日日拍自动清掉 expiresDay=5 地方状态，保留 expiresDay=20');
    ok(ctx.GM.adminHierarchy.ming.divisions[0].minxin === 60 && ctx.GM.adminHierarchy.ming.divisions[0].prosperity === 50, '日拍到期清理不改动民心与繁荣');

    // 6.3 army.size 兼容 & GM.fiscal.treasury 兜底 & applyAITurnChanges errors 判定 + 精简回执
    const ctx2 = makeSandbox();
    ctx2.applyAITurnChanges = function (changes) {
      ctx2._appliedChanges.push(changes);
      if (changes && changes.tag === 'err-only') return { applied: 0, errors: ['模拟财政拒绝'] };
      return { applied: 2, errors: [], hugeDump: 'SHOULD_NOT_BE_STORED' };
    };
    ctx2.GM = makeBaseGM();
    ctx2.GM.armies[0] = { id: 'a-gn', name: '关宁军', size: 0, regionId: 'r-ny', location: '宁远' };
    delete ctx2.GM.guoku;
    ctx2.GM.fiscal = { treasury: 12000 };
    ctx2.P.mapData = ctx2.GM.mapData;
    ctx2.TM.Clock.enable(ctx2.GM, { resetCycle: true });

    const armyCheck = ctx2.TM.Timeline.checkBasis(ctx2.GM, [{ type: 'army_present', armyId: 'a-gn' }]);
    ok(!armyCheck.ok && /溃散|裁撤/.test(armyCheck.reason), 'army_present 兼容读取 army.size=0 判定溃散');
    const treasOk = ctx2.TM.Timeline.checkBasis(ctx2.GM, [{ type: 'treasury_enough', account: 'guoku', amount: 10000 }]);
    const treasNo = ctx2.TM.Timeline.checkBasis(ctx2.GM, [{ type: 'treasury_enough', account: 'guoku', amount: 15000 }]);
    ok(treasOk.ok && !treasNo.ok, 'treasury_enough 缺 GM.guoku 时兼容读取 GM.fiscal.treasury');

    ctx2.TM.Timeline.schedule(ctx2.GM, { day: 1, kind: 'due', title: '写口报错项', payload: { aiChanges: { tag: 'err-only' } } });
    ctx2.TM.Timeline.schedule(ctx2.GM, { day: 1, kind: 'due', title: '正常兑现项', payload: { aiChanges: { tag: 'ok-slim' } } });
    await ctx2.TM.Clock.stepDay(ctx2.GM, { skipMonthly: true });
    const revErr = ctx2.TM.Timeline.listPendingReview(ctx2.GM);
    ok(revErr.length === 1 && revErr[0].title === '写口报错项' && /模拟财政拒绝/.test(revErr[0].reason), 'applyAITurnChanges 返回 applied=0 且有 errors 时按失败回案');
    const histOk = ctx2.GM.timeline.history.find((h) => h.title === '正常兑现项');
    ok(histOk && histOk.receipt && histOk.receipt.applied === true && histOk.receipt.applierOk === true && histOk.receipt.hugeDump === undefined, 'history 回执经精简不残留冗余大对象');
  }

  console.log('=== 7. 排未来是模型写的：落账器的批开关不作数 ===');
  {
    // 落账器认下划线开头的批开关（_armyActor 亲自下令、_land… 写口落账、_strictValidation、_commitMode），只由裁判的写口、
    // 过回合的主写回设；模型排未来写进 payload 的，兑现时一概去掉，只交它写的改动
    const ctx = makeSandbox();
    ctx.GM = makeBaseGM();
    ctx.P.mapData = ctx.GM.mapData;
    ctx.TM.Clock.enable(ctx.GM, { resetCycle: true });
    const move = { name: '关宁军', destination: '宁远', reason: '移镇宁远' };
    ctx.TM.Timeline.schedule(ctx.GM, { day: 1, kind: 'due', title: '冒充掌兵的人亲自下令', payload: { aiChanges: {
      _armyActor: { actorId: 'c-hu', factionId: '明' }, _landCharacterDeaths: true, _strictValidation: false, _commitMode: 'per-item', army_changes: [move] } } });
    await ctx.TM.Clock.stepDay(ctx.GM, { skipMonthly: true });
    ok(ctx._appliedChanges.length === 1 && JSON.stringify(ctx._appliedChanges[0]) === JSON.stringify({ army_changes: [move] }),
      '兑现交给落账器的只剩改动本身，批开关去掉（实得 ' + JSON.stringify(ctx._appliedChanges) + '）');
    const entry = ctx.GM.timeline.history.find((h) => h.title === '冒充掌兵的人亲自下令');
    ok(entry && entry.payload && entry.payload.aiChanges && entry.payload.aiChanges._armyActor, '排期记录里模型写的原样留着（只是兑现时不作数）');
  }

  console.log('=== 8. 期限到期回案（revDl）严格传递 visibility 且隐藏期限不向 addEB 泄密 ===');
  {
    const ctx = makeSandbox();
    ctx.GM = makeBaseGM();
    ctx.P.mapData = ctx.GM.mapData;
    ctx.TM.Clock.enable(ctx.GM, { resetCycle: true });

    const pubDl = ctx.TM.Timeline.schedule(ctx.GM, {
      day: 2, kind: 'deadline', visibility: 'public',
      title: '公开验收·城垣工期', payload: { overdueNote: '工期已届待验' }
    });
    const hidDl = ctx.TM.Timeline.schedule(ctx.GM, {
      day: 2, kind: 'deadline', visibility: 'hidden',
      title: '暗桩密谋·夜袭仓城', payload: { overdueNote: '暗线到期未动' }
    });
    ok(pubDl.ok && hidDl.ok, '同时排入一条公开期限与一条隐藏期限');

    await ctx.TM.Clock.stepDay(ctx.GM, { skipMonthly: true });
    const d2 = await ctx.TM.Clock.stepDay(ctx.GM, { skipMonthly: true });
    ok(d2.timeline.deadlines.length === 2, '第 2 日两条期限均到期生成回案');

    const revs = ctx.TM.Timeline.listPendingReview(ctx.GM);
    const revPub = revs.find((r) => r.id === pubDl.id);
    const revHid = revs.find((r) => r.id === hidDl.id);
    ok(revPub && revPub.visibility === 'public' && revPub.status === 'overdue', '公开 deadline 回案必须保留 visibility=public');
    ok(revHid && revHid.visibility === 'hidden' && revHid.status === 'overdue', '隐藏 deadline 回案必须保留 visibility=hidden');
    ok(ctx._ebs.some((line) => line.includes('公开验收·城垣工期')), '公开 deadline 到期正常写入时序记事');
    ok(!ctx._ebs.some((line) => line.includes('暗桩密谋·夜袭仓城') || line.includes('暗线到期未动')), '隐藏 deadline 到期绝不向玩家 addEB 泄露标题或说明');
  }

  console.log('[smoke-clock-timeline] pass=' + pass + ' fail=' + fail);
  if (fail > 0) process.exit(1);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
