#!/usr/bin/env node
'use strict';

// 行为等价回归测试：覆盖月结推演管线纯等价优化（Batch 4）的所有缓存、批收口、轻量事务快照与快速克隆路径。
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const WEB = path.resolve(__dirname, '..');
let passed = 0;

function ok(cond, label) {
  if (!cond) throw new Error('[smoke-monthly-settlement-batch-equivalence] FAIL: ' + label);
  passed++;
  console.log('  ok - ' + label);
}

function jstr(v) {
  return JSON.stringify(v);
}

function makeCtx(extra) {
  const ctx = Object.assign({
    console, Math, Date, JSON, Array, Object, Number, String, RegExp, Map, Set, WeakMap,
    parseFloat, parseInt, isFinite, isNaN,
    setTimeout() {}, clearTimeout() {},
    document: { readyState: 'loading', addEventListener() {} },
    addEventListener() {},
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

// 1. FiscalStatement.fastClone 与 addCollection JSON/数值逐项等价
{
  const ctx = makeCtx();
  load(ctx, 'tm-fiscal-statements.js');
  const FS = ctx.FiscalStatement;
  const sample = {
    a: 1, b: NaN, c: Infinity, d: -Infinity, e: '文本', f: false, g: null, h: undefined,
    fn: function() {},
    arr: [1, undefined, NaN, { x: 2, y: undefined }],
    dt: new Date('2026-01-01T00:00:00.000Z'),
    nested: { empty: {}, list: [] }
  };
  ok(jstr(FS.fastClone(sample)) === jstr(JSON.parse(JSON.stringify(sample))), 'FiscalStatement.fastClone 与 JSON.parse(JSON.stringify) 逐字节等价');

  const c1 = FS.collectionZero();
  const c2 = {
    extraCollected: 12.345,
    withheldByAgent: { clerk: 1.5, official: 2.25, power: 0.75, unallocated: 0.5 },
    notCollected: { resistance: 3.1, other: 4.2, assessmentReduction: 5.3, assessmentIncrease: 0.4 }
  };
  FS.addCollection(c1, c2);
  FS.addCollection(c1, c2);
  ok(
    c1.extraCollected === 24.69 &&
    c1.withheldByAgent.clerk === 3 &&
    c1.withheldByAgent.official === 4.5 &&
    c1.notCollected.resistance === 6.2 &&
    c1.notCollected.assessmentReduction === 10.6,
    'FiscalStatement.addCollection 展开汇总九项字段精确等价'
  );
}

// 2. 统一预算：previewBudget 缓存复用、fundingRegionIds 排序等价、原叶子不可变性、轻量事务回滚原子性
{
  const ctx = makeCtx({
    P: { time: { daysPerTurn: 30 }, playerInfo: { factionId: 'f_tang', factionName: '大唐' } }
  });
  load(ctx, 'tm-fiscal-statements.js');
  load(ctx, 'tm-public-treasury.js');
  load(ctx, 'tm-fiscal-engine.js');

  const leafA = {
    id: 'r_a', name: '京兆', type: 'prefecture',
    populationDetail: { mouths: 300000, households: 60000, ding: 75000 },
    economyBase: { farmland: 400000, commerceVolume: 80000 },
    fiscal: { compliance: 0.9, skimmingRate: 0.05 },
    publicTreasury: {
      money: { stock: 5000, available: 5000, used: 0, deficit: 0, thisTurnIn: 0, thisTurnOut: 0, sources: {}, sinks: {} },
      grain: { stock: 2000, available: 2000, used: 0, deficit: 0, thisTurnIn: 0, thisTurnOut: 0, sources: {}, sinks: {} },
      cloth: { stock: 300, available: 300, used: 0, deficit: 0, thisTurnIn: 0, thisTurnOut: 0, sources: {}, sinks: {} }
    },
    children: []
  };
  const leafB = {
    id: 'r_b', name: '华州', type: 'prefecture',
    populationDetail: { mouths: 150000, households: 30000, ding: 37500 },
    economyBase: { farmland: 200000, commerceVolume: 20000 },
    fiscal: { compliance: 0.85, skimmingRate: 0.08 },
    publicTreasury: {
      money: { stock: 2000, available: 2000, used: 0, deficit: 0, thisTurnIn: 0, thisTurnOut: 0, sources: {}, sinks: {} },
      grain: { stock: 1000, available: 1000, used: 0, deficit: 0, thisTurnIn: 0, thisTurnOut: 0, sources: {}, sinks: {} },
      cloth: { stock: 100, available: 100, used: 0, deficit: 0, thisTurnIn: 0, thisTurnOut: 0, sources: {}, sinks: {} }
    },
    children: []
  };
  const leafASnap = jstr(leafA);
  const leafBSnap = jstr(leafB);

  ctx.GM = {
    sid: 'sc-test-unified', turn: 3, turnDays: 30,
    playerInfo: { factionId: 'f_tang', factionName: '大唐' },
    facs: [{ id: 'f_tang', name: '大唐', isPlayer: true }],
    chars: [],
    officeTree: [],
    activeDisasters: [],
    armies: [
      { id: 'arm_1', name: '神策军', faction: 'f_tang', soldiers: 1000, location: 'r_a', funding: { factionId: 'f_tang', localShare: 0.5, regionId: 'c_guan' } }
    ],
    mapData: {
      regions: [
        { id: 'r_a', name: '京兆', currentOwner: 'f_tang' },
        { id: 'r_b', name: '华州', currentOwner: 'f_tang' }
      ]
    },
    adminHierarchy: {
      f_tang: {
        factionId: 'f_tang', name: '大唐',
        divisions: [{ id: 'c_guan', name: '关内道', children: [leafA, leafB] }]
      }
    },
    fiscalConfig: {
      accounting: { schema: 'tm-fiscal-ledger/2' },
      daysPerTurn: 30,
      taxList: [
        { id: 't_land', name: '两税', base: 'farmland', rate: 0.02, storeAs: 'money', sourceTag: 'tianfu', annual: true },
        { id: 't_grain', name: '秋粮', base: 'farmland', rate: 0.01, storeAs: 'grain', sourceTag: 'caoliang', annual: true }
      ],
      centralLocalRules: { defaultPerTax: { qiyun: 0.6 } },
      fixedExpense: {
        includeNamedOfficeSalaries: false,
        recurringExpenses: [{ id: 'exp_local', name: '州府公费', monthly: { money: 200, grain: 0, cloth: 0 }, funding: 'local', regionId: 'r_b' }]
      }
    },
    publicTreasuryConfig: {
      schema: 'tm-public-treasury/2',
      accounts: [
        { id: 'guoku', name: '国库', kind: 'physical', scope: 'central', factionId: 'f_tang', source: { kind: 'guoku' } },
        { id: 'neitang', name: '内府', kind: 'physical', scope: 'palace', factionId: 'f_tang', source: { kind: 'neitang' } },
        { id: 'pt_a', name: '京兆库', kind: 'physical', scope: 'region', factionId: 'f_tang', source: { kind: 'region', id: 'r_a' } },
        { id: 'pt_b', name: '华州库', kind: 'physical', scope: 'region', factionId: 'f_tang', source: { kind: 'region', id: 'r_b' } }
      ]
    },
    guoku: {
      money: 50000, balance: 50000, grain: 20000, cloth: 5000,
      budgetPreview: { marker: 'keep-ref-on-rollback' },
      ledgers: {
        money: { stock: 50000, sources: {}, sinks: {}, history: [] },
        grain: { stock: 20000, sources: {}, sinks: {}, history: [] },
        cloth: { stock: 5000, sources: {}, sinks: {}, history: [] }
      }
    },
    neitang: {
      money: 10000, balance: 10000, grain: 2000, cloth: 1000,
      ledgers: {
        money: { stock: 10000, sources: {}, sinks: {}, history: [] },
        grain: { stock: 2000, sources: {}, sinks: {}, history: [] },
        cloth: { stock: 1000, sources: {}, sinks: {}, history: [] }
      }
    }
  };

  const bUncached = ctx.CascadeTax.previewBudget({ game: ctx.GM, faction: 'f_tang', turnDays: 30 });
  const cache = {};
  const bCached = ctx.CascadeTax.previewBudget({ game: ctx.GM, faction: 'f_tang', turnDays: 30, skipAnnual: true, _cache: cache });
  ok(jstr(bUncached.totals) === jstr(bCached.totals) && jstr(bUncached.regions) === jstr(bCached.regions) && jstr(bUncached.expenses) === jstr(bCached.expenses), 'previewBudget(_cache+skipAnnual) 与无缓存主口径逐字段一致');
  ok(jstr(leafA) === leafASnap && jstr(leafB) === leafBSnap, '_shallowFiscalDiv 预览不污染未补全的原始叶子节点 tags/economyBase');

  const idsUncached = ctx.CascadeTax.fundingRegionIds({ game: ctx.GM, faction: 'f_tang', regionId: 'c_guan' });
  const idsCached = ctx.CascadeTax.fundingRegionIds({ game: ctx.GM, faction: 'f_tang', regionId: 'c_guan', _cache: cache });
  const singleUncached = ctx.CascadeTax.fundingRegionIds({ game: ctx.GM, faction: 'f_tang', regionId: 'r_b' });
  const singleCached = ctx.CascadeTax.fundingRegionIds({ game: ctx.GM, faction: 'f_tang', regionId: 'r_b', _cache: cache });
  ok(jstr(idsUncached) === jstr(idsCached) && jstr(singleUncached) === jstr(singleCached), 'fundingRegionIds(_cache) 与无缓存顺序及单叶命中完全一致');

  // 轻量事务快照故障注入回滚校验
  const previewRefBefore = ctx.GM.guoku.budgetPreview;
  const beforeRev = jstr({ g: ctx.GM.guoku, n: ctx.GM.neitang, ah: ctx.GM.adminHierarchy, m: ctx.GM._lastCascadeTaxTurn });
  let revThrew = false;
  try {
    ctx.CascadeTax.collect({ game: ctx.GM, faction: 'f_tang', _faultInjector() { throw new Error('inject-unified-rev'); } });
  } catch (_) { revThrew = true; }
  ok(revThrew, '统一口径征税故障注入正常抛出');
  ok(jstr({ g: ctx.GM.guoku, n: ctx.GM.neitang, ah: ctx.GM.adminHierarchy, m: ctx.GM._lastCascadeTaxTurn }) === beforeRev, '统一口径征税轻量事务快照完整回滚区划与国库');
  ok(ctx.GM.guoku.budgetPreview === previewRefBefore, '轻量事务回滚保留未就地改写的 budgetPreview 引用');

  const revOk = ctx.CascadeTax.collect({ game: ctx.GM, faction: 'f_tang' });
  ok(revOk && revOk.ok === true, '统一口径征税正常提交');

  const beforeExp = jstr({ g: ctx.GM.guoku, n: ctx.GM.neitang, ah: ctx.GM.adminHierarchy, m: ctx.GM._lastFixedExpenseTurn });
  let expThrew = false;
  try {
    ctx.FixedExpense.collect({ game: ctx.GM, faction: 'f_tang', _faultInjector() { throw new Error('inject-unified-exp'); } });
  } catch (_) { expThrew = true; }
  ok(expThrew, '统一口径固定支出故障注入正常抛出');
  ok(jstr({ g: ctx.GM.guoku, n: ctx.GM.neitang, ah: ctx.GM.adminHierarchy, m: ctx.GM._lastFixedExpenseTurn }) === beforeExp, '统一口径固定支出轻量事务快照完整回滚');
}

// 3. TM.FactionMembership 批缓存等价与写后失效
{
  const ctx = makeCtx({
    GM: {
      turn: 2,
      facs: [
        { id: 'f1', name: '甲国' },
        { id: 'f2', name: '乙国' }
      ],
      mapData: {
        regions: [
          { id: 'm1', name: '长安', accountingLeafNames: ['京兆', '万年'] },
          { id: 'm2', name: '洛阳' },
          { id: 'm3', name: '重名州' },
          { id: 'm4', name: '重名州' }
        ]
      },
      _provinceToFaction: { m1: 'f1', m2: '乙国', m3: 'f1', m4: 'f2' }
    }
  });
  load(ctx, 'tm-faction-membership.js');
  const FM = ctx.TM.FactionMembership;
  const uncachedP1 = FM.getProvinces('甲国');
  const uncachedP2 = FM.getProvinces('乙国');
  const uncachedA1 = FM.getProvinceAccounts('甲国');
  const uncachedA2 = FM.getProvinceAccounts('乙国');

  FM._beginProvinceAccountCache();
  try {
    const cachedP1 = FM.getProvinces('甲国');
    const cachedP2 = FM.getProvinces('乙国');
    const cachedA1 = FM.getProvinceAccounts('甲国');
    const cachedA2 = FM.getProvinceAccounts('乙国');
    ok(jstr(cachedP1) === jstr(uncachedP1) && jstr(cachedP2) === jstr(uncachedP2), 'FactionMembership.getProvinces 批缓存与无缓存完全一致');
    ok(jstr(cachedA1) === jstr(uncachedA1) && jstr(cachedA2) === jstr(uncachedA2), 'FactionMembership.getProvinceAccounts 批缓存与无缓存完全一致');
  } finally {
    FM._endProvinceAccountCache();
  }
}

// 4. tm-indices.js 建筑查询批缓存等价
{
  const ctx = makeCtx({
    GM: {
      adminHierarchy: {
        player: {
          divisions: [
            { id: 'd1', name: '顺天府', buildings: [{ id: 'b1', name: '常平仓' }], children: [{ id: 'd1a', name: '大兴县', buildings: [{ id: 'b2', name: '义仓' }] }] },
            { id: 'd2', name: '应天府', buildings: [{ id: 'b3', name: '织造局' }] }
          ]
        }
      },
      buildings: [{ id: 'b4', name: '漕运仓', location: '顺天府' }]
    }
  });
  load(ctx, 'tm-indices.js');
  const u1 = ctx.getTerritoryBuildingsCompat('顺天府');
  const u2 = ctx.getTerritoryBuildingsCompat('应天府');
  const u3 = ctx.getTerritoryBuildingsCompat('大兴县');
  ctx._tmBeginBuildingCache();
  try {
    ok(
      jstr(ctx.getTerritoryBuildingsCompat('顺天府')) === jstr(u1) &&
      jstr(ctx.getTerritoryBuildingsCompat('应天府')) === jstr(u2) &&
      jstr(ctx.getTerritoryBuildingsCompat('大兴县')) === jstr(u3),
      'getTerritoryBuildingsCompat 批缓存与无缓存逐项一致'
    );
  } finally {
    ctx._tmEndBuildingCache();
  }
}

// 5. TMPromotion 官职树索引复用与嵌套 resolveRankLevel 等价
{
  const ctx = makeCtx({
    getRankLevel(r) {
      const m = { '正一品': 1, '正三品': 5, '正五品': 9, '正七品': 13 };
      return m[r] || 18;
    }
  });
  load(ctx, 'tm-promotion.js');
  const G = {
    turn: 5,
    officeTree: [
      { name: '六部', positions: [{ name: '吏部尚书', rank: '正三品', holder: '王甲' }, { name: '郎中', rank: '正五品', holder: '李乙' }] }
    ],
    chars: [
      { name: '王甲', alive: true, officialTitle: '吏部尚书', resources: { virtueMerit: 7000, virtueStage: 4 } },
      { name: '李乙', alive: true, officialTitle: '郎中', resources: { virtueMerit: 3000, virtueStage: 3 } },
      { name: '张丙', alive: true, officialTitle: '知县', resources: { virtueMerit: 1200, virtueStage: 2 } }
    ]
  };
  const idx = ctx.TMPromotion.buildOfficeRankIndex(G);
  ok(
    G.chars.every(c => ctx.TMPromotion.resolveRankLevel(c, G) === ctx.TMPromotion.resolveRankLevel(c, G, idx)),
    'TMPromotion.resolveRankLevel 预建索引与实时遍历完全一致'
  );
  let nestedOk = true;
  ctx.calcPromotionChance = function(ch) {
    if (ctx.TMPromotion.resolveRankLevel(ch, G) !== ctx.TMPromotion.resolveRankLevel(ch, G, idx)) nestedOk = false;
    return 0;
  };
  ctx.TMPromotion.runAutoPromotion(G, 1);
  ok(nestedOk, 'TMPromotion.runAutoPromotion 嵌套回调命中活动索引且口径一致');
}

// 6. HujiEngine.applyPopulationLoss 批收口与逐笔收口完全等价
{
  function makeHujiGame() {
    const leaf1 = {
      id: 'l1', name: '宛平', minxin: 60,
      populationDetail: { mouths: 200000, households: 40000, ding: 50000 }
    };
    const leaf2 = {
      id: 'l2', name: '大兴', minxin: 55,
      populationDetail: { mouths: 150000, households: 30000, ding: 37500 }
    };
    return {
      turn: 4,
      playerInfo: { factionId: 'ming', factionName: '明朝廷' },
      facs: [{ id: 'ming', name: '明朝廷', isPlayer: true }],
      adminHierarchy: { ming: { factionId: 'ming', name: '明朝廷', divisions: [leaf1, leaf2] } },
      population: {
        national: { mouths: 350000, households: 70000, ding: 87500 },
        dynamics: { _yearlyAccumDeaths: 0 },
        byRegion: {},
        byAge: {},
        byGender: {},
        mortalityLedger: []
      }
    };
  }
  const cUnbatched = makeCtx({ GM: makeHujiGame() });
  const cBatched = makeCtx({ GM: makeHujiGame() });
  load(cUnbatched, 'tm-huji-engine.js');
  load(cBatched, 'tm-huji-engine.js');
  cUnbatched.HujiEngine.syncDemographicViews();
  cBatched.HujiEngine.syncDemographicViews();

  const losses = [
    { cause: 'corvee:a', mouths: 120, ding: 120 },
    { cause: 'corvee:b', mouths: 85, ding: 85 },
    { cause: 'corvee:c', mouths: 40, ding: 40 }
  ];
  const r1 = losses.map(l => cUnbatched.HujiEngine.applyPopulationLoss(l));
  const r2 = losses.map(l => cBatched.HujiEngine.applyPopulationLoss(Object.assign({}, l, { deferSummary: true })));
  cBatched.HujiEngine.flushPopulationLossBatch();
  ok(r1[0].ok && r1[0].factionId === 'ming' && jstr(r1) === jstr(r2), 'HujiEngine.applyPopulationLoss 批收口逐笔返回值与逐笔收口完全一致');
  ok(
    jstr(cUnbatched.GM.population) === jstr(cBatched.GM.population) &&
    jstr(cUnbatched.GM.adminHierarchy) === jstr(cBatched.GM.adminHierarchy),
    'HujiEngine 批收口后全国人口、年龄性别结构与叶子人口逐字节一致'
  );
}

// 7. MinxinLedger 预归一 rebuildMatrix + 提升 applyToMatrix + 单趟 aggregateViews 等价
{
  const ctx = makeCtx();
  load(ctx, 'tm-minxin-ledger.js');
  const root = {
    turn: 2,
    adminHierarchy: {
      player: {
        divisions: [
          { id: 'd1', name: '顺天府', minxin: 58, populationDetail: { mouths: 200000 } },
          { id: 'd2', name: '松江府', minxin: 66, populationDetail: { mouths: 150000 } }
        ]
      }
    },
    socialClasses: [
      { id: 'peasant', name: '自耕农', share: 0.6, satisfaction: 52, regionalVariants: [{ region: '顺天府', satisfaction: 44 }] },
      { id: 'gentry', name: '士绅', share: 0.15, satisfaction: 68, regionalVariants: [{ region: '松江', satisfaction: 74 }] }
    ],
    minxin: { trueIndex: 61, perceivedIndex: 61, sources: {} }
  };
  ctx.TM.MinxinLedger.rebuildMatrix(root, { preserveExisting: false });
  const r = ctx.TM.MinxinLedger.recordAndApply(root, {
    sourceSystem: 'smoke', kind: 'tax', deltaTrue: -3, reason: '加派试算',
    targetRegions: [{ region: '顺天府', exact: true, weight: 1 }],
    targetClasses: [{ name: '自耕农' }]
  });
  ok(r && r.applied === true, 'MinxinLedger.recordAndApply 正常入账');
  ok(
    root.minxin.byRegion && root.minxin.byRegion.d1 && root.minxin.byRegion.d1.true === 55 &&
    root.minxin.byRegion.d1.perceived != null && root.minxin.byClass && root.minxin.byClass.peasant != null,
    'MinxinLedger 单趟 aggregateViews 产出完整的 byRegion(true/perceived) 与 byClass 视图'
  );
}

console.log('[smoke-monthly-settlement-batch-equivalence] pass=' + passed);
