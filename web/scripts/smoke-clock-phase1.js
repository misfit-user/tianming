#!/usr/bin/env node
'use strict';

// 行为回归测试：时钟·时 1 内核（TM.SimTime 单日推进 + TM.Clock 日拍/统一 30 日月结/防双算/原子回滚/自动暂停/存读档）
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const WEB = path.resolve(__dirname, '..');
let passed = 0;

function ok(cond, label) {
  if (!cond) throw new Error('[smoke-clock-phase1] FAIL: ' + label);
  passed++;
  console.log('  ok - ' + label);
}

function jstr(v) { return JSON.stringify(v); }

function makeCtx(extra) {
  const ls = Object.create(null);
  const ctx = Object.assign({
    console, Math, Date, JSON, Array, Object, Number, String, RegExp, Map, Set, WeakMap, Promise,
    parseFloat, parseInt, isFinite, isNaN,
    setTimeout, clearTimeout,
    localStorage: {
      getItem(k) { return Object.prototype.hasOwnProperty.call(ls, k) ? ls[k] : null; },
      setItem(k, v) { ls[k] = String(v); },
      removeItem(k) { delete ls[k]; }
    },
    document: { readyState: 'loading', addEventListener() {} },
    addEventListener() {},
    _dbg() {},
    deepClone(v) { return v == null || typeof v !== 'object' ? v : JSON.parse(JSON.stringify(v)); }
  }, extra || {});
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  return ctx;
}

function load(ctx, rel) {
  vm.runInContext(fs.readFileSync(path.join(WEB, rel), 'utf8'), ctx, { filename: rel });
}

async function main() {
  // Reading older mail while daily travel yields cannot offset a distinct arrival.
  {
    const c = makeCtx({P:{time:{daysPerTurn:30},conf:{}},GM:{turn:1,running:true,playerCharacterId:'player',
      chars:[{id:'player',name:'本人',isPlayer:true}],letters:[]},SettlementPipeline:{register(){}}});
    for (const script of ['tm-sim-time.js','tm-hongyan-office.js','tm-clock.js']) load(c,script);
    const paper=(id,status='delivered',toId='player')=>({id,_npcInitiated:true,_playerRead:false,status,toId,fromId:'sender'});
    const old=paper('old'),arrival=paper('arrival','traveling'),stranger=paper('other','delivered','different');
    c.GM.letters.push(old,arrival,stranger);
    let day;
    c.TM.Clock.on('clock:day',ev=>{day=ev;});
    c.advanceCharTravelByDays=async()=>{old._playerRead=true;arrival.status='delivered';};
    const rn=await c.TM.Clock.stepDay(c.GM,{silent:true,skipMonthly:true});
    ok(day===rn && day.pauseReasons.some(x=>x.detail==='new-letter'),'旧函已读与到达同时发生仍触发新来信暂停');
    c.advanceCharTravelByDays=async()=>{c.GM.letters.push({...arrival},paper('another-transit','traveling'));};
    const dup=await c.TM.Clock.stepDay(c.GM,{silent:true,skipMonthly:true});
    ok(day===dup && !day.pauseReasons.some(x=>x.detail==='new-letter'),'未读旧原件、副本与在途不再触发来信暂停');
    c.advanceCharTravelByDays=async()=>{c.GM.letters.push(paper('third'));};
    c.TM.Clock.setAutoPause({interaction:false},c.GM);
    const quiet=await c.TM.Clock.stepDay(c.GM,{silent:true,skipMonthly:true});
    ok(quiet.newMailArrived===true && !quiet.pauseReasons.some(x=>x.detail==='new-letter'),'关闭交互暂停照样告知打开的信册来件');
  }

  // 1. TM.SimTime 单日推进 + 统一 30 日月结 + 晚唐 10 日旧步长过渡期历史日期精确保真
  {
    const ctx = makeCtx({
      P: { time: { year: 840, startMonth: 1, startDay: 1, daysPerTurn: 10 } },
      GM: { turn: 1 }
    });
    load(ctx, 'tm-sim-time.js');
    load(ctx, 'tm-utils.js');
    const ST = ctx.TM.SimTime;
    ST.ensure(ctx.GM);
    ok(ST.now(ctx.GM) === 0 && ctx._getDaysPerTurn() === 10, '未启时钟时晚唐维持既有 10 日兼容口径');

    // 先走 2 个传统 10 日回合（day 0 -> 10 -> 20, turn 1 -> 2 -> 3）
    for (let k = 0; k < 2; k++) {
      const iv = ST.prepare(ctx.GM);
      ctx.GM.turn++;
      ST.commit(ctx.GM, iv);
    }
    ok(ST.now(ctx.GM) === 20 && ctx.GM.turn === 3, '两回合旧步长走完 day=20 turn=3');

    // 中途转入即时时钟：逐日走 30 天（day 20 -> 50, turn 仍为 3）
    ctx.GM.clock = { enabled: true, monthlyDays: 30 };
    for (let d = 0; d < 30; d++) {
      const r = ST.advanceDay(ctx.GM, 1);
      if (!r.ok || r.toDay !== 20 + d + 1) throw new Error('advanceDay mismatch at day ' + (d + 1));
    }
    ok(ST.now(ctx.GM) === 50, '逐日推进 30 天到 day=50');
    ok(ST.now(ctx.GM) === 50 && ctx.GM.turn === 3, '日拍推进不提前自增 GM.turn');
    ok(ST.dayAtTurn(ctx.GM, 3) === 50, '当节 dayAtTurn 反映当前最新日序');

    // 统一 30 日月结锁定：prepareMonthly 后 _getDaysPerTurn === 30 且 monthlyLockedDays === 30
    const miv = ST.prepareMonthly(ctx.GM, 30);
    ok(ctx._getDaysPerTurn() === 30 && ST.monthlyLockedDays(ctx.GM) === 30, '月结锁定期无视晚唐 10 日步长、统一返回 30 日');
    ctx.GM.turn++;
    ST.commit(ctx.GM, miv);
    ok(ST.now(ctx.GM) === 50 && ctx.GM.turn === 4, '月结提交后不重复叠加 30 天，currentDay 保持 50、turn 进到 4');
    ok(
      ST.dayAtTurn(ctx.GM, 1) === 0 &&
      ST.dayAtTurn(ctx.GM, 2) === 10 &&
      ST.dayAtTurn(ctx.GM, 3) === 20 &&
      ST.dayAtTurn(ctx.GM, 4) === 50 &&
      ST.dayAtTurn(ctx.GM, 5) === 80,
      '历史 10 日回合与新 30 日月结段混合后，各节 dayAtTurn 逐日精确'
    );
  }

  // 2. TM.Clock 完整 90 日连走（3 次统一 30 日月结）+ 防双算 + 精力平滑回复 + 晚唐 10 日覆盖校验
  {
    let marchCalls = 0, marchDaysTotal = 0, travelDays = 0, tenureCalls = 0, kejuDays = 0, dailyActCalls = 0;
    let regionMarchInSystems = 0, cascadeCalls = [], fixedCalls = [], systemsCalls = [], armoryCalls = 0, detTailCalls = 0;
    const pipelineSteps = [
      { id: 'regionMarch', enabled: true },
      { id: 'economy', enabled: true }
    ];
    const sharedMap = {
      id: 'map-tang',
      baseImage: 'BIG_STATIC_IMAGE_REF',
      regions: [{ id: 'r1', name: '京兆', owner: 'tang', geometry: [[0, 0], [1, 1]] }]
    };
    const ctx = makeCtx({
      P: { time: { year: 840, startMonth: 1, startDay: 1, daysPerTurn: 10 }, conf: {}, map: sharedMap, mapData: sharedMap },
      GM: {
        sid: 'sc-tang840-840', turn: 1, turnDays: 10, _energy: 0, _energyMax: 100,
        guoku: { money: 1000 },
        mapData: sharedMap, map: sharedMap,
        marchOrders: [],
        letters: []
      },
      SettlementPipeline: {
        list() { return pipelineSteps.map(s => Object.assign({}, s)); },
        setEnabled(id, en) { const s = pipelineSteps.find(x => x.id === id); if (s) s.enabled = en; }
      },
      CascadeTax: {
        collect(opts) {
          cascadeCalls.push({ turnDays: opts.turnDays, dpt: ctx._getDaysPerTurn(), mLock: ctx.TM.SimTime.monthlyLockedDays(ctx.GM) });
          ctx.GM.guoku.money += 100;
        }
      },
      FixedExpense: {
        collect(opts) {
          fixedCalls.push({ turnDays: opts.turnDays, dpt: ctx._getDaysPerTurn() });
          ctx.GM.guoku.money -= 40;
        }
      },
      syncMilitarySources() {},
      IntegrationBridge: { aggregateRegionsToVariables() {} },
      TMArmory: { runTurn() { armoryCalls++; } },
      _tmRunEndTurnDeterministicTail() { detTailCalls++; },
      advanceCharTravelByDays(d) { travelDays += d; },
      advanceKejuByDays(d) { kejuDays += d; },
      async _endTurn_updateSystems(timeRatio, zhengwen, opts) {
        systemsCalls.push({ timeRatio, opts });
        const rm = pipelineSteps.find(s => s.id === 'regionMarch');
        if (rm && rm.enabled && !(opts && opts.skipSteps && opts.skipSteps.regionMarch)) regionMarchInSystems++;
        const iv = ctx.TM.SimTime.prepareMonthly(ctx.GM, 30);
        ctx.GM.turn++;
        ctx.TM.SimTime.commit(ctx.GM, iv);
      }
    });
    load(ctx, 'tm-sim-time.js');
    load(ctx, 'tm-utils.js');
    ctx.TM.ArmyMarch = {
      advance(g, d) { marchCalls++; marchDaysTotal += d; return []; }
    };
    ctx.TM.OfficeTenure = {
      tick(g, o) { tenureCalls++; }
    };
    ctx.TM.NPC = {
      DailyActivities: { needsAdvance() { return true; } },
      ActionLedger: { advance(g, o) { dailyActCalls++; return { ok: true }; } }
    };
    load(ctx, 'tm-clock.js');

    ctx.TM.Clock.enable(ctx.GM, { autoPause: { monthly: false } });
    for (let i = 0; i < 90; i++) {
      const r = await ctx.TM.Clock.stepDay(ctx.GM);
      if (!r.ok) throw new Error('stepDay failed on day ' + (i + 1) + ': ' + r.reason);
      if (i === 14) ok(ctx.GM._energy === 50, '第 15 日精力平滑回复到恰好 50/100');
      if (i === 29) ok(ctx.GM._energy === 100 && r.monthlyRan === true, '第 30 日精力恰好满 100 且触发第 1 次统一月结');
    }
    ok(ctx.TM.SimTime.now(ctx.GM) === 90 && ctx.GM.turn === 4, '连走 90 日完成 3 次统一月结（day=90, turn=4）');
    ok(marchCalls === 90 && marchDaysTotal === 90 && regionMarchInSystems === 0, '逐日行军走满 90 天且月结节尾零双算 regionMarch');
    ok(travelDays === 90 && tenureCalls === 90 && kejuDays === 90 && dailyActCalls === 90, '赶路/任期/科举/日常往来均按日推进 90 次');
    ok(
      cascadeCalls.length === 3 && fixedCalls.length === 3 &&
      cascadeCalls.every(c => c.turnDays === 30 && c.dpt === 30 && c.mLock === 30) &&
      fixedCalls.every(c => c.turnDays === 30 && c.dpt === 30),
      '3 次月结无视晚唐 daysPerTurn=10，全部锁定 30 日口径入账'
    );
    ok(ctx.GM.guoku.money === 1000 + 3 * (100 - 40), '3 次月结国库净额累计精确');
    ok(armoryCalls === 3 && detTailCalls === 3, '3 次月结各执行 1 次军工供应链与确定性尾步');

    // 3. 异常注入原子回滚（保键序、保 P.map 别名、保静态地图几何引用、自动停钟）
    const beforeFault = jstr({ turn: ctx.GM.turn, day: ctx.TM.SimTime.now(ctx.GM), guoku: ctx.GM.guoku, clock: ctx.GM.clock, regOwner: ctx.GM.mapData.regions[0].owner });
    const geomRefBefore = ctx.GM.mapData.regions[0].geometry;
    let faultThrew = false;
    try {
      await ctx.TM.Clock.runMonthlySettlement(ctx.GM, {
        _faultInjector(phase, g) {
          if (phase === 'after-head') {
            g.mapData.regions[0].owner = 'corrupted';
            throw new Error('injected-monthly-fault');
          }
        }
      });
    } catch (_) { faultThrew = true; }
    ok(faultThrew, '月结故障注入正常向上抛出');
    ok(
      jstr({ turn: ctx.GM.turn, day: ctx.TM.SimTime.now(ctx.GM), guoku: ctx.GM.guoku, clock: ctx.GM.clock, regOwner: ctx.GM.mapData.regions[0].owner }) === beforeFault,
      '月结失败后 turn / SimTime / guoku / clock / mapData.regions 动态字段完整回滚'
    );
    ok(ctx.GM.mapData === ctx.P.mapData && ctx.GM.mapData.regions[0].geometry === geomRefBefore && !ctx.GM._clockMonthlyBusy, '回滚后 P.mapData 别名、静态几何引用与月结锁均完好');

    // 4. 存读档往返（走到第 102 日，即第 4 月走过 12 天）
    for (let j = 0; j < 12; j++) await ctx.TM.Clock.stepDay(ctx.GM);
    const savedGM = JSON.parse(JSON.stringify(ctx.GM));
    ctx.TM.Clock._resetRuntimeForWorldChange();
    ctx.GM = savedGM;
    const loadedState = ctx.TM.Clock.getState(ctx.GM);
    ok(
      loadedState.enabled === true && loadedState.paused === true && loadedState.day === 102 &&
      loadedState.monthlySeq === 3 && loadedState.daysSinceMonthly === 12 && loadedState.daysUntilMonthly === 18,
      '读档后时钟保持暂停、精确延续已走 12/30 日进度'
    );
    for (let j = 0; j < 18; j++) await ctx.TM.Clock.stepDay(ctx.GM);
    ok(ctx.TM.Clock.getState(ctx.GM).monthlySeq === 4 && ctx.GM.turn === 5, '读档后再走满剩余 18 日准时触发第 4 次月结');
  }

  // 5. 自动暂停（战事受阻 / 交互待答 / 月结）与弹窗挂起恢复
  {
    let blockOnNext = false;
    let pendingMeet = false;
    const ctx = makeCtx({
      P: { time: { year: 1627, startMonth: 8, startDay: 1, daysPerTurn: 30 }, conf: {} },
      GM: { turn: 1, marchOrders: [{ armyId: 'a1', armyName: '关宁军', status: 'marching', blocked: null }], letters: [] }
    });
    load(ctx, 'tm-sim-time.js');
    ctx.TM.ArmyMarch = {
      advance(g) {
        if (blockOnNext) g.marchOrders[0].blocked = { armyId: 'foe1', armyName: '后金军', regionName: '锦州' };
        return [];
      }
    };
    ctx.TM.NPC = { Meetings: { pendingPlayerChoice() { return pendingMeet; } } };
    load(ctx, 'tm-clock.js');

    ctx.TM.Clock.enable(ctx.GM);
    ctx.TM.Clock.setSpeed(2);
    ok(ctx.TM.Clock.getState(ctx.GM).speed === 2, '切至二速生效');

    // 弹窗挂起与恢复
    ctx.TM.Clock.suspendForModal('court');
    ok(ctx.TM.Clock.getState(ctx.GM).speed === 0 && ctx.TM.Clock.getState(ctx.GM).modalSuspended === true, '全屏窗打开自动挂起时钟');
    ctx.TM.Clock.resumeFromModal('court');
    ok(ctx.TM.Clock.getState(ctx.GM).speed === 2, '关窗后恢复挂起前时速');

    // 弹窗挂起后显式 pause（如点推演/离局），关窗不得自动恢复走钟
    ctx.TM.Clock.setSpeed(2);
    ctx.TM.Clock.suspendForModal('confirm');
    ctx.TM.Clock.pause('inference');
    ctx.TM.Clock.resumeFromModal('confirm');
    ok(ctx.TM.Clock.getState(ctx.GM).speed === 0, '弹窗期显式停钟后关窗不误恢复时速');

    // 战事受阻自动暂停
    blockOnNext = true;
    const rBlock = await ctx.TM.Clock.stepDay(ctx.GM);
    ok(rBlock.pauseReasons.some(p => p.kind === 'battle') && ctx.TM.Clock.getState(ctx.GM).speed === 0, '行军遇敌新受阻触发战事自动暂停');

    // 约见待答自动暂停
    blockOnNext = false;
    ctx.GM.marchOrders[0].blocked = null;
    ctx.TM.Clock.setSpeed(3);
    pendingMeet = true;
    const rMeet = await ctx.TM.Clock.stepDay(ctx.GM);
    ok(!rMeet.ok && rMeet.reason === 'pending-meeting' && ctx.TM.Clock.getState(ctx.GM).speed === 0, '现场约见待答阻止日推并自动暂停');
    ctx.TM.Clock.pause('cleanup');
  }

  // 6. Slice 1b: 推演窗口变长追踪（0 日 / 17 日 / 跨月 43 日）+ clockDriven 管线防双算 + 传统模式零回归
  {
    let sysCalls = 0, armoryCalls = 0, travelCalls = 0, kejuCalls = 0, ledgerCalls = 0, tenureCalls = 0;
    const ctx = makeCtx({
      P: {
        time: { year: 840, startMonth: 1, startDay: 1, daysPerTurn: 10 },
        conf: {},
        keju: { enabled: false, currentExam: { stage: 'wait' } }
      },
      GM: { sid: 'sc-tang840-840', turn: 1, chars: [], facs: [], memorials: [], evtLog: [] },
      _endTurn_updateSystems(tr, zw, opts) {
        sysCalls++;
        if (opts && opts.clockMonthly) {
          const iv = ctx.TM.SimTime.prepareMonthly(ctx.GM, opts.days || 30);
          ctx.GM.turn++;
          ctx.TM.SimTime.commit(ctx.GM, iv);
        }
        return null;
      },
      TMArmory: { runTurn() { armoryCalls++; } },
      advanceCharTravelByDays() { travelCalls++; },
      advanceKejuByDays() { kejuCalls++; },
      EndTurnHooks: { async execute() {} }
    });
    load(ctx, 'tm-sim-time.js');
    load(ctx, 'tm-utils.js');
    load(ctx, 'tm-clock.js');
    load(ctx, 'tm-endturn-pipeline-executor.js');
    load(ctx, 'tm-endturn-pipeline-steps.js');
    ctx.TM.NPC = {
      ActionLedger: { advance() { ledgerCalls++; return { ok: true }; } },
      Meetings: { beforeTravelAdvance() {} }
    };
    ctx.TM.OfficeTenure = { tick() { tenureCalls++; return { ok: true }; } };

    // 6a. 变长推演窗口：17 日 -> markInferenceDone -> 43 日（跨 1 次月结）
    ctx.TM.Clock.enable(ctx.GM, { autoPause: { monthly: false } });
    for (let i = 0; i < 17; i++) await ctx.TM.Clock.stepDay(ctx.GM);
    const w1 = ctx.TM.Clock.getInferenceWindow(ctx.GM);
    ok(w1.clockDriven === true && w1.fromDay === 0 && w1.toDay === 17 && w1.elapsedDays === 17 && w1.inferenceSeq === 0, '第 17 日推演窗口精确报告 17 日跨度');
    ctx.TM.Clock.markInferenceDone(ctx.GM);
    ok(ctx.GM.turn === 1 && ctx.TM.Clock.getState(ctx.GM).inferenceSeq === 1 && ctx.TM.Clock.getInferenceWindow(ctx.GM).elapsedDays === 0, 'markInferenceDone 只递增 inferenceSeq 并重置窗口、不增 GM.turn');

    for (let i = 0; i < 43; i++) await ctx.TM.Clock.stepDay(ctx.GM);
    const w2 = ctx.TM.Clock.getInferenceWindow(ctx.GM);
    ok(w2.fromDay === 17 && w2.toDay === 60 && w2.elapsedDays === 43 && w2.monthlySeq === 2, '跨月走 43 日后推演窗口精确报告 from=17 to=60 elapsed=43 monthlySeq=2');

    // 6b. Pipeline systems & render-and-finalize 在 clockDriven=true 下跳过确定性双算步
    const steps = ctx.TM.Endturn.PipelineSteps.list;
    const sysStep = steps.find(s => s.name === 'systems');
    const finStep = steps.find(s => s.name === 'render-and-finalize');
    ok(!!sysStep && !!finStep, '已定位 pipeline systems 与 render-and-finalize 步骤');

    sysCalls = armoryCalls = travelCalls = kejuCalls = ledgerCalls = tenureCalls = 0;
    const clockCtx = ctx.TM.Endturn.Pipeline.buildCtx();
    clockCtx.meta.clockDriven = true;
    clockCtx.meta.clockWindow = w2;
    clockCtx.results.aiResult = { shizhengji: 'test', zhengwen: 'test' };
    await sysStep.fn(clockCtx);
    await finStep.fn(clockCtx);
    ok(
      sysCalls === 0 && armoryCalls === 0 && travelCalls === 0 && kejuCalls === 0 && ledgerCalls === 1 && tenureCalls === 1,
      'clockDriven=true 时 AI 推演跳过 systems/armory/travel/keju，避免与日拍/月结双算，仍同步账本与任期'
    );

    // 6c. 传统非时钟模式（clockDriven=false）保持全步照常执行
    sysCalls = armoryCalls = travelCalls = kejuCalls = ledgerCalls = tenureCalls = 0;
    const legacyCtx = ctx.TM.Endturn.Pipeline.buildCtx();
    legacyCtx.results.aiResult = { shizhengji: 'test', zhengwen: 'test' };
    await sysStep.fn(legacyCtx);
    await finStep.fn(legacyCtx);
    ok(
      sysCalls === 1 && armoryCalls === 1 && travelCalls === 1 && kejuCalls === 1 && ledgerCalls === 1 && tenureCalls === 1,
      '非时钟模式（clockDriven=false）完整保留传统回合制管线行为'
    );
  }

  console.log('[smoke-clock-phase1] pass=' + passed);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
