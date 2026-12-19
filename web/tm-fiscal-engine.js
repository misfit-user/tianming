// @ts-check
/// <reference path="types.d.ts" />
// ============================================================
// Module: tm-fiscal-engine.js — 财政引擎 (CascadeTax + FixedExpense + FiscalEngine)
// Domain: 财政 (税收级联 + 固定支出 + 19 原子税种 + 14 项地方支出 + 调拨 + 区域 fiscal cascade + PhaseH 防御 shim)
// Status: active · Last Updated: 2026-05-04 (Phase 3 R10 redistribute + R10 fiscal compat·R11d head note 还原 by Claude)
// Owner: TM 团队
// Imports: GM (global)·findScenarioById·_adjAuthority·EventBus·addEB·TM.errors
// Exports:
//   - global.CascadeTax (VERSION 2)·collect / tick / sumEconomyBase / getDivEconomy / getTopContributors / triggerSurvey / _ensureEconomyBase / _settleLandFlow / DEFAULT_TAXES / DEFAULT_ALLOCATION
//   - global.FixedExpense (VERSION 2)·collect / tick / preview / DEFAULT_RANK_SALARY / DEFAULT_ARMY_PAY / DEFAULT_IMPERIAL_MONTHLY
//   - global.FiscalEngine (R10a 起·api 对象)·DEFAULT_TAXES / DEFAULT_ALLOCATION / ATOMIC_TAX_TYPES_19 / EXPENDITURE_EFFECTS_14 / enableTaxesByDynasty / _ensureRegionFiscal / splitTaxByAllocation / executeLocalAction / createTransferOrder / createTransferOrderAtomic / _tickTransferOrders / init / tick
//   - global.PhaseH (防御 shim)·init / tick (R10 collapse 后保留·防 3rd party reference·0 live caller)
//   - global.TM.Economy (alias)·sum / getDiv / topContributors / triggerSurvey
// Used by: tm-game-loop·tm-endturn-systems·tm-var-drawers·official-scenario-smoke·smoke-1627-fiscal·smoke-guoku-*·tm-fiscal-ui·index/editor.html
// Side effects: GM.fiscalConfig·GM.guoku·GM.regions[*].fiscal mutation·SettlementPipeline·EventBus·addEB·DOM via callers
// Test: official-scenario-smoke
// Notes: Phase 3·R3 (2026-05-03) 由 tm-fiscal-cascade + tm-fiscal-fixed-expense 5→2 合并·rename 至 tm-fiscal-engine
//        R10a-h (2026-05-04)·吸 tm-tax-atomic §A·D·E·F·G (ATOMIC_TAX_TYPES_19·_ensureRegionFiscal·splitTaxByAllocation·EXPENDITURE_EFFECTS_14·executeLocalAction·_tickTransferOrders)
//        R10 fiscal compat (2026-05-04·Codex)·重构 export 段·api 对象 + CascadeTax/FixedExpense VERSION 2 + PhaseH 防御 shim + TM.Economy alias + 字段双名 alias (claimed/claimedRevenue·remitted/remittedToCenter·retained/retainedBudget) + customTaxes (perMu/flat/perDing) + Tianqi salaryAnnualOverride/armyAnnualOverride
//        R11d (2026-05-04·Claude)·head note 还原·DEFAULT_TAXES + ATOMIC_TAX_TYPES_19 中文显示名还原 (R10 fiscal compat 时被替换为英文·var-drawers L1194 等 UI 直接显示 t.name·中文是用户可见 contract)
// ============================================================
(function(global) {
  'use strict';

  var DEFAULT_TAXES = [
    { id: 'land_grain', name: '田赋（粮）', base: 'arableLand', baseFallback: 'mouths', baseFactor: 0.3, rate: 0.13, storeAs: 'grain', sourceTag: 'tianfu', annual: true },
    { id: 'land_silver', name: '田赋折银', base: 'arableLand', baseFallback: 'mouths', baseFactor: 1, rate: 0.012, storeAs: 'money', sourceTag: 'tianfu_silver', annual: true },
    { id: 'head_tax', name: '丁税', base: 'ding', baseFallback: 'mouths', baseFactor: 1, rate: 0.3, storeAs: 'money', sourceTag: 'dingshui', annual: true },
    { id: 'corvee_cloth', name: '庸役折布', base: 'ding', baseFallback: 'mouths', baseFactor: 1, rate: 0.15, storeAs: 'cloth', sourceTag: 'yongBu', annual: true },
    { id: 'commerce', name: '商税', base: 'commerceVolume', baseFallback: 'prosperity', baseFactor: 1, rate: 0.03, storeAs: 'money', sourceTag: 'shangShui', annual: true },
    { id: 'salt_iron', name: '盐铁专卖', base: 'consumption', baseFallback: 'mouths', baseFactor: 1, rate: 0.2, storeAs: 'money', sourceTag: 'salt_iron', annual: true }
  ];

  var ATOMIC_TAX_TYPES_19 = {
    tianfu:        { name: '田赋',         base: 'land',         rate: 0.05,  enabled: true,  dynasties: 'all' },
    dingshui:      { name: '丁税',         base: 'head',         rate: 0.01,  enabled: true,  dynasties: 'preQing' },
    caoliang:      { name: '漕粮',         base: 'land',         rate: 0.02,  enabled: true,  dynasties: 'MingQing' },
    yanlizhuan:    { name: '盐利专卖',     base: 'consumption',  rate: 0.2,   enabled: true,  dynasties: 'HanTangSongMing' },
    shipaiShui:    { name: '市舶税',       base: 'trade',        rate: 0.1,   enabled: true,  dynasties: 'SongMingQing' },
    quanShui:      { name: '权税/关税',    base: 'trade',        rate: 0.05,  enabled: true,  dynasties: 'all' },
    juanNa:        { name: '捐纳',         base: 'custom',       rate: 0,     enabled: false, dynasties: 'MingQing' },
    qita:          { name: '其他杂税',     base: 'head',         rate: 0.005, enabled: true,  dynasties: 'all' },
    shangshui:     { name: '商税',         base: 'commerce',     rate: 0.03,  enabled: true,  dynasties: 'SongMingQing' },
    chashui:       { name: '茶税',         base: 'consumption',  rate: 0.1,   enabled: true,  dynasties: 'TangSong' },
    jiushui:       { name: '酒税',         base: 'consumption',  rate: 0.15,  enabled: true,  dynasties: 'all' },
    tieshui:       { name: '坑冶税(铁)',   base: 'mining',       rate: 0.1,   enabled: true,  dynasties: 'HanTangSongMing' },
    tongshui:      { name: '坑冶税(铜)',   base: 'mining',       rate: 0.08,  enabled: true,  dynasties: 'TangSong' },
    yongshou:      { name: '庸税（折绢）', base: 'corvee',       rate: 0.02,  enabled: true,  dynasties: 'Tang' },
    diaoshou:      { name: '调税（绢布）', base: 'household',    rate: 0.015, enabled: true,  dynasties: 'Tang' },
    suanmin:       { name: '算缗',         base: 'wealth',       rate: 0.08,  enabled: false, dynasties: 'Han' },
    imperialEstate:{ name: '皇庄租',       base: 'imperial',     rate: 0.15,  enabled: true,  dynasties: 'MingQing', destination: 'neitang' },
    shuimoShui:    { name: '税磨税',       base: 'commerce',     rate: 0.02,  enabled: false, dynasties: 'SongYuan' },
    zajuan:        { name: '杂捐',         base: 'household',    rate: 0.01,  enabled: true,  dynasties: 'all' },
    // 宋特色财源(通用层·dynasty 标签限宋·惠及所有宋系剧本·非绍宋硬编)
    jingzongzhi:   { name: '经总制钱',     base: 'commerce',     rate: 0.04,  enabled: true,  dynasties: 'Song' },
    yuezhuangqian: { name: '月桩钱',       base: 'commerce',     rate: 0.025, enabled: true,  dynasties: 'Song' },
    mianyiqian:    { name: '免役钱',       base: 'household',    rate: 0.02,  enabled: true,  dynasties: 'Song' },
    hemaizhebo:    { name: '和买折帛钱',   base: 'household',    rate: 0.015, enabled: true,  dynasties: 'Song' }
  };

  var EXPENDITURE_EFFECTS_14 = {
    disaster_relief: { refMinxin: 8, cost: 100000, duration: 3 },
    public_works_water: { refFarmland: 0.1, cost: 150000, duration: 12 },
    public_works_road: { refCommerce: 0.05, cost: 80000, duration: 6 },
    local_garrison: { refSecurity: 0.1, cost: 60000, duration: 12 },
    education_school: { refCulture: 0.08, cost: 40000, duration: 24 },
    census_effort: { refHujiAccuracy: 0.1, cost: 50000, duration: 6 },
    patronage_local_elite: { refGentryLoyalty: 5, cost: 30000, duration: 12 },
    religious_patronage: { refMinxin: 3, cost: 25000, duration: 6 },
    embezzlement: { refCorruption: 3, cost: 0 },
    military_spending: { refMilitary: 0.08, cost: 120000, duration: 12 },
    frontier_fortification: { refSecurity: 0.12, cost: 140000, duration: 24 },
    grain_reserve: { refFood: 0.15, cost: 90000, duration: 18 },
    palace_construction: { refPrestige: 0.1, cost: 200000, duration: 36 },
    tax_relief: { refStability: 0.06, cost: 50000, duration: 6 }
  };

  var SINGLE_DYNASTY_MAP = {
    '秦': 'Qin',
    '汉': 'Han',
    '漢': 'Han',
    '魏': 'Wei',
    '晋': 'Jin',
    '晉': 'Jin',
    '唐': 'Tang',
    '宋': 'Song',
    '元': 'Yuan',
    '明': 'Ming',
    '清': 'Qing',
    Qin: 'Qin',
    Han: 'Han',
    Wei: 'Wei',
    Jin: 'Jin',
    Tang: 'Tang',
    Song: 'Song',
    Yuan: 'Yuan',
    Ming: 'Ming',
    Qing: 'Qing'
  };

  var COMBO_DYNASTY_MAP = {
    '汉唐': 'HanTang',
    '漢唐': 'HanTang',
    '唐宋': 'TangSong',
    '宋元': 'SongYuan',
    '明清': 'MingQing',
    '汉唐明': 'HanTangMing',
    '漢唐明': 'HanTangMing',
    '唐宋明': 'TangSongMing',
    '宋明清': 'SongMingQing',
    '宋元明清': 'SongYuanMingQing',
    '汉唐宋': 'HanTangSong',
    '漢唐宋': 'HanTangSong',
    '汉唐明清': 'HanTangMingQing',
    '漢唐明清': 'HanTangMingQing'
  };

  function clone(value) {
    if (!value || typeof value !== 'object') return value;
    return (global.FiscalStatement && global.FiscalStatement.fastClone) ? global.FiscalStatement.fastClone(value) : JSON.parse(JSON.stringify(value));
  }
  function _ebComplete(eb) {
    return !!(eb && typeof eb.farmland === 'number' && typeof eb.arableLand === 'number' && typeof eb.households === 'number' && typeof eb.mouths === 'number' && typeof eb.ding === 'number' && typeof eb.commerceCoefficient === 'number' && typeof eb.commerceVolume === 'number' && typeof eb.maritimeTradeVolume === 'number' && typeof eb.saltProduction === 'number' && typeof eb.mineralProduction === 'number' && typeof eb.horseProduction === 'number' && typeof eb.fishingProduction === 'number' && typeof eb.imperialFarmland === 'number' && eb.imperialAssets && typeof eb.postRelays === 'number' && typeof eb.kejuQuota === 'number' && Array.isArray(eb.disasterRecord) && typeof eb.landsAnnexed === 'number' && typeof eb.landsReclaimed === 'number' && typeof eb.landsSurveyed === 'number' && typeof eb.roadQuality === 'number');
  }
  function _shallowFiscalDiv(node, cloneEcon) {
    var d = Object.assign({}, node), tg = node.tags, eb = node.economyBase;
    if (!tg || typeof tg.hasPort !== 'boolean' || typeof tg.saltRegion !== 'boolean' || typeof tg.mineralRegion !== 'boolean' || typeof tg.horseRegion !== 'boolean' || typeof tg.fishingRegion !== 'boolean' || typeof tg.imperialDomain !== 'boolean') d.tags = tg ? Object.assign({}, tg) : {};
    if (cloneEcon || !_ebComplete(eb)) { d.economyBase = eb ? Object.assign({}, eb) : {}; if (eb && eb.imperialAssets) d.economyBase.imperialAssets = Object.assign({}, eb.imperialAssets); if (eb && Array.isArray(eb.disasterRecord)) d.economyBase.disasterRecord = eb.disasterRecord.slice(); }
    return d;
  }

  function getGame(G) {
    if (G) return G;
    if (typeof global.GM !== 'undefined' && global.GM) return global.GM;
    if (typeof GM !== 'undefined' && GM) return GM;
    return null;
  }

  function resolveDynasty(G) {
    if (global.TMWorldEra && typeof global.TMWorldEra.resolve === 'function') {
      return global.TMWorldEra.resolve(G, global.P, global.scriptData);
    }
    var sc = null;
    if (G && G.sid && typeof global.findScenarioById === 'function') {
      try {
        sc = global.findScenarioById(G.sid);
      } catch (error) {
        if (global.TM && global.TM.errors && typeof global.TM.errors.capture === 'function') {
          global.TM.errors.capture(error, 'FiscalEngine.resolveDynasty');
        } else if (global.console && typeof global.console.warn === 'function') {
          global.console.warn('[FiscalEngine] resolveDynasty failed', error);
        }
      }
    }
    return (sc && (sc.dynasty || sc.era))
      || (G && G.eraState && (G.eraState.dynasty || G.eraState.era))
      || (G && (G.dynasty || G.era))
      || (global.P && (global.P.dynasty || global.P.era))
      || (global.scriptData && (global.scriptData.dynasty
        || (global.scriptData.settings && global.scriptData.settings.dynasty)))
      || '';
  }

  function splitCamelTokens(text) {
    var out = [];
    if (!text) return out;
    var m = String(text).match(/[A-Z][a-z]*/g);
    if (m && m.length) {
      for (var i = 0; i < m.length; i++) out.push(m[i]);
    }
    return out;
  }

  function dynastyTokens(dy) {
    var raw = String(dy || '').replace(/末$/, '');
    var out = [];
    var seen = {};

    function push(token) {
      if (!token || seen[token]) return;
      seen[token] = true;
      out.push(token);
    }

    push(raw);
    if (COMBO_DYNASTY_MAP[raw]) push(COMBO_DYNASTY_MAP[raw]);
    if (SINGLE_DYNASTY_MAP[raw]) push(SINGLE_DYNASTY_MAP[raw]);

    if (/^[A-Za-z]+$/.test(raw)) {
      var camel = splitCamelTokens(raw);
      for (var i = 0; i < camel.length; i++) push(camel[i]);
    } else {
      for (var j = 0; j < raw.length; j++) {
        var ch = raw.charAt(j);
        if (SINGLE_DYNASTY_MAP[ch]) push(SINGLE_DYNASTY_MAP[ch]);
      }
    }

    if (raw === 'preQing') push('preQing');
    return out;
  }

  function dynastyMatches(spec, dyn) {
    if (!spec || spec === 'all') return true;
    var tokens = dynastyTokens(dyn);
    if (!tokens.length) return false;
    if (spec === 'preQing') {
      return tokens.indexOf('Qing') === -1;
    }
    for (var i = 0; i < tokens.length; i++) {
      if (spec.indexOf(tokens[i]) >= 0) return true;
    }
    return spec === String(dyn || '').replace(/末$/, '');
  }

  function normalizeTaxMap(source) {
    var out = {};
    if (!source) return out;
    if (Array.isArray(source)) {
      source.forEach(function(item) {
        if (item && item.id) out[item.id] = clone(item);
      });
      return out;
    }
    if (typeof source === 'object') {
      Object.keys(source).forEach(function(key) {
        var item = source[key];
        if (item && typeof item === 'object') out[key] = clone(item);
        else if (typeof item === 'boolean') out[key] = item ? { enabled: true, authorEnabled: true } : { enabled: false, authorDisabled: true }; // 2026-10-17：编辑器存的布尔开关原先在此被丢弃，作者关掉的税种照征；开也记来源（复审 F6）
      });
    }
    return out;
  }

  function enableTaxesByDynasty(G) {
    G = getGame(G);
    if (!G) return {};

    if (!G.fiscalConfig) G.fiscalConfig = {};

    // 新开局保存显式税表；读档生命周期会清掉 fresh 标记，旧档不从新剧本迁移。
    var authored = G._isFreshNewGame === true && G.turn === 1 && global.findScenarioById && global.findScenarioById(G.sid);
    if (authored && authored.fiscalConfig && authored.fiscalConfig.productionTaxVersion && !G.fiscalConfig.productionTaxVersion) G.fiscalConfig = Object.assign({}, clone(authored.fiscalConfig), G.fiscalConfig); // arch-ok fiscal initializer seeds the declared config only for a fresh opted-in world

    var sourceMap = normalizeTaxMap(G.fiscalConfig.taxesEnabled || G.fiscalConfig.taxes || {});
    var dynasty = resolveDynasty(G);
    if (!G.dynasty && dynasty) G.dynasty = dynasty;

    var result = {};
    var customKeys = Object.keys(sourceMap);
    for (var i = 0; i < customKeys.length; i++) {
      var customKey = customKeys[i];
      if (!ATOMIC_TAX_TYPES_19[customKey]) result[customKey] = clone(sourceMap[customKey]);
    }

    var taxKeys = Object.keys(ATOMIC_TAX_TYPES_19);
    for (var j = 0; j < taxKeys.length; j++) {
      var tid = taxKeys[j];
      var base = clone(ATOMIC_TAX_TYPES_19[tid]);
      var override = sourceMap[tid] ? clone(sourceMap[tid]) : null;
      var merged = {};
      var k;
      for (k in base) merged[k] = base[k];
      if (override) {
        for (k in override) merged[k] = override[k];
      }
      if (typeof merged.enabled === 'undefined') merged.enabled = true;
      merged.enabled = !!merged.enabled && dynastyMatches(merged.dynasties, dynasty);
      merged.dynasty = dynasty;
      result[tid] = merged;
    }

    G.fiscalConfig.taxes = result;
    G.fiscalConfig.taxesEnabled = result;
    return result;
  }

  // 合规率读侧归一（2026-10-16）：全仓口径是 0..1 比例；旧版 MinxinHardLinks 非统一分支曾写成百分数（85）→ splitCascadeAmount 乘上解额放大百倍（E.B 自建剧本真档 1.41 亿/回合）。>1.5 不可能是比例，按百分数折回（四位小数）并夹 0..1。
  function _complianceRatio(v, fallback) { var n = Number(v); if (v == null || v === '' || !isFinite(n)) return fallback; if (n > 1.5) n = Math.round(n * 100) / 10000; return Math.max(0, Math.min(1, n)); }
  function _resumeRegionalLedger(ledger, archived, id, kind) {
    if (ledger == null) return {};
    if (typeof ledger === 'object' && !Array.isArray(ledger)) return ledger;
    var number = typeof ledger === 'number' || typeof ledger === 'string' &&
      /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(ledger.trim()) ? Number(ledger) : NaN;
    if (!Number.isFinite(number)) {
      var error = new Error('地方财政存量无法安全读取：' + (id || '?') + '.' + kind);
      error.code = 'regional-fiscal-ledger-invalid';
      error.fiscalPosting = true;
      throw error;
    }
    // The old central-local view and the formal division share this book.
    // Its scalar is the live *post-spend* stock. The displaced object is
    // useful only for named accounting history, never for balances or a
    // former available amount. Do not replay ledgerAudit or touch publicTreasury.
    var restored = { stock:number };
    if (archived && typeof archived === 'object' && !Array.isArray(archived)) {
      ['unit','currency','thisTurnIn','thisTurnOut','lastTurnIn','lastTurnOut',
        'sources','sinks','history','sourceDetails','sinkDetails'].forEach(function(key) {
        if (Object.prototype.hasOwnProperty.call(archived,key)) restored[key] = clone(archived[key]);
      });
    }
    return restored;
  }
  function _ensureRegionFiscal(region, parentRegion, seen) {
    if (!region || typeof region !== 'object') return region;

    if (!seen) {
      seen = typeof WeakSet !== 'undefined' ? new WeakSet() : null;
    }
    if (seen) {
      if (seen.has(region)) return region;
      seen.add(region);
    }

    if (!region.fiscal || typeof region.fiscal !== 'object') {
      region.fiscal = region.fiscalDetail && typeof region.fiscalDetail === 'object' ? clone(region.fiscalDetail) : {};
    }
    var f = region.fiscal;
    var fd = region.fiscalDetail && typeof region.fiscalDetail === 'object' ? region.fiscalDetail : null;

    function readFiscalNumber(keys) {
      for (var r = 0; r < keys.length; r++) {
        var key = keys[r];
        if (f[key] != null && f[key] !== '') return Number(f[key]) || 0;
        if (fd && fd[key] != null && fd[key] !== '') return Number(fd[key]) || 0;
      }
      return 0;
    }

    var claimed = readFiscalNumber(['claimed', 'claimedRevenue', 'annualTax']);
    var actual = readFiscalNumber(['actual', 'actualRevenue']);
    var remitted = readFiscalNumber(['remitted', 'remittedToCenter']);
    var retained = readFiscalNumber(['retained', 'retainedBudget']);

    f.claimed = claimed;
    f.actual = actual;
    f.remitted = remitted;
    f.retained = retained;
    f.claimedRevenue = claimed;
    f.actualRevenue = actual;
    f.remittedToCenter = remitted;
    f.retainedBudget = retained;
    if (f.annualTax === undefined) f.annualTax = actual;
    f.compliance = _complianceRatio(f.compliance !== undefined ? f.compliance : (fd && fd.compliance !== undefined ? fd.compliance : 0.85), 0.85); // 2026-10-16：合规率统一按比例·旧档百分数在此折回
    if (f.skimmingRate === undefined) f.skimmingRate = fd && fd.skimmingRate !== undefined ? fd.skimmingRate : 0.1;
    if (f.autonomyLevel === undefined) f.autonomyLevel = fd && fd.autonomyLevel !== undefined ? fd.autonomyLevel : 0.3;
    if (!f.peasantBurden) f.peasantBurden = { claimed: 0, actual: 0 };
    if (!f.ledgers) f.ledgers = {};
    var currencies = ['money', 'grain', 'cloth'];
    var preparedLedgers = currencies.map(function(kind) {
      return _resumeRegionalLedger(f.ledgers[kind],f._centralLocalLegacyLedgers?.[kind],region.id,kind);
    });
    currencies.forEach(function(kind,index) {
      var led = f.ledgers[kind] = preparedLedgers[index];
      if (typeof led.stock !== 'number') led.stock = Number(led.stock || 0);
      if (typeof led.thisTurnIn !== 'number') led.thisTurnIn = Number(led.thisTurnIn || 0);
      if (typeof led.thisTurnOut !== 'number') led.thisTurnOut = Number(led.thisTurnOut || 0);
      if (typeof led.lastTurnIn !== 'number') led.lastTurnIn = Number(led.lastTurnIn || 0);
      if (typeof led.lastTurnOut !== 'number') led.lastTurnOut = Number(led.lastTurnOut || 0);
      if (!led.sources) led.sources = {};
      if (!led.sinks) led.sinks = {};
      if (!Array.isArray(led.history)) led.history = [];
    });
    if (parentRegion && parentRegion.id && !region.fiscal.parentRegionId) {
      region.fiscal.parentRegionId = parentRegion.id;
    }

    var childGroups = [];
    if (Array.isArray(region.subRegions)) childGroups.push(region.subRegions);
    if (Array.isArray(region.children)) childGroups.push(region.children);
    if (Array.isArray(region.divisions)) childGroups.push(region.divisions);
    for (var i = 0; i < childGroups.length; i++) {
      for (var c = 0; c < childGroups[i].length; c++) {
        _ensureRegionFiscal(childGroups[i][c], region, seen);
      }
    }

    var childSum = 0;
    for (var j = 0; j < childGroups.length; j++) {
      for (var k = 0; k < childGroups[j].length; k++) {
        var sub = childGroups[j][k];
        childSum += Number(sub && sub.fiscal && (sub.fiscal.actualRevenue || sub.fiscal.actual) || 0);
      }
    }
    if (childSum > 0 && region.fiscal.actual < childSum) {
      region.fiscal.actual = childSum;
      region.fiscal.actualRevenue = childSum;
    }
    return region;
  }

  function splitTaxByAllocation(tax, amount, allocationMode) {
    var modes = {
      tang_three: { central: 0.4, provincial: 0.3, local: 0.3 },
      qiyun_cunliu: { central: 0.6, local: 0.4 },
      song_cash: { central: 0.7, local: 0.3 },
      equal: { central: 0.5, local: 0.5 }
    };
    var alloc = modes[allocationMode || 'qiyun_cunliu'] || modes.qiyun_cunliu;
    var result = {};
    var keys = Object.keys(alloc);
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      result[key] = Math.floor(Number(amount || 0) * alloc[key]);
    }
    return result;
  }

  function resolveRegionById(G, id) {
    if (!G || !id) return null;
    if (!Array.isArray(G.regions)) return null;

    var queue = G.regions.slice();
    while (queue.length) {
      var region = queue.shift();
      if (!region || typeof region !== 'object') continue;
      if (region.id === id || region.name === id || region.code === id) return region;
      if (Array.isArray(region.subRegions) && region.subRegions.length) {
        queue = queue.concat(region.subRegions);
      }
    }
    return null;
  }

  function applyEffectDelta(target, key, delta) {
    if (!target || typeof delta !== 'number') return;
    if (typeof target[key] !== 'number') target[key] = 0;
    target[key] += delta;
  }

  function executeLocalAction(action, G, ctx) {
    G = getGame(G);
    if (!G) return { ok: false, reason: 'no game state' };

    var payload = typeof action === 'string' ? { type: action } : (action || {});
    var type = payload.type || payload.actionType || payload.id || '';
    var effect = payload.effect || EXPENDITURE_EFFECTS_14[type] || null;
    if (!effect) return { ok: false, reason: 'unknown action type', type: type };

    var regionId = payload.regionId || payload.region || payload.targetRegionId || payload.toRegion || payload.target || null;
    var targetRegion = resolveRegionById(G, regionId);
    var target = targetRegion || G;
    var cost = Math.max(0, safeNumber(effect.cost, 0));
    var payment = cost > 0 ? spendFromGuoku({ money: cost }, '地方行动:' + type, G) : { ok: true, money: { deducted: 0, deficit: 0 } };

    if (effect.refMinxin !== undefined && typeof global._adjAuthority === 'function') {
      global._adjAuthority('minxin', effect.refMinxin);
    }
    if (effect.refHuangwei !== undefined && typeof global._adjAuthority === 'function') {
      global._adjAuthority('huangwei', effect.refHuangwei);
    }

    var map = {
      refMinxin: 'minxin',
      refFarmland: 'farmland',
      refCommerce: 'commerce',
      refSecurity: 'security',
      refCulture: 'culture',
      refHujiAccuracy: 'hujiAccuracy',
      refGentryLoyalty: 'gentryLoyalty',
      refCorruption: 'corruption',
      refTreasury: 'treasury',
      refFood: 'food',
      refMilitary: 'military',
      refStability: 'stability',
      refPrestige: 'prestige',
      refFaith: 'faith',
      refMorale: 'morale',
      refManpower: 'manpower'
    };

    Object.keys(map).forEach(function(effectKey) {
      if (typeof effect[effectKey] === 'number') {
        applyEffectDelta(target, map[effectKey], effect[effectKey]);
      }
    });

    if (!G.fiscalConfig) G.fiscalConfig = {};
    G.fiscalConfig.lastLocalAction = {
      type: type,
      turn: G.turn || 0,
      regionId: regionId || null,
      cost: cost,
      paid: payment && payment.money ? payment.money.deducted : 0,
      deficit: payment && payment.money ? payment.money.deficit : 0
    };

    if (typeof global.addEB === 'function') {
      try { global.addEB('fiscal-action', type); } catch (_e) {}
    }

    return { ok: true, type: type, effect: clone(effect), regionId: regionId || null, payment: payment };
  }

  function createTransferOrderAtomic(from, toRegion, amount) {
    var G = getGame();
    if (!G) return null;
    if (!Array.isArray(G._transferOrders)) G._transferOrders = [];

    var turn = Number(G.turn || 0);
    var order = {
      id: 'trans_' + turn + '_' + Math.floor(Math.random() * 10000),
      from: from,
      toRegion: toRegion,
      amount: Number(amount || 0),
      createdTurn: turn,
      expectedArrival: turn + ((typeof global.turnsForMonths === 'function') ? global.turnsForMonths(2) : 2),
      status: 'pending',
      progress: 0
    };
    G._transferOrders.push(order);
    return order;
  }

  function settleTransferOrder(G, order, turn) {
    if (!order || order.status !== 'pending') return false;
    if (turn < order.expectedArrival) return false;

    var fromRegion = null;
    var toRegion = null;
    if (typeof order.from === 'string') fromRegion = resolveRegionById(G, order.from);
    else if (order.from && typeof order.from === 'object') fromRegion = order.from;
    if (typeof order.toRegion === 'string') toRegion = resolveRegionById(G, order.toRegion);
    else if (order.toRegion && typeof order.toRegion === 'object') toRegion = order.toRegion;

    // Transfer attrition: en-route skimming (magnate/bandit wave). Sender remits full; receiver gets less; gap = lost in transit.
    var _amt = Number(order.amount || 0);
    var _lost = (typeof _transferAttritionRate === 'function') ? Math.round(_amt * _transferAttritionRate(G)) : 0;
    var _arrived = Math.max(0, _amt - _lost);
    order.lost = _lost;
    order.arrived = _arrived;
    if (fromRegion && fromRegion.fiscal) {
      fromRegion.fiscal.remitted = Number(fromRegion.fiscal.remitted || 0) - _amt;
    }
    if (toRegion && toRegion.fiscal) {
      toRegion.fiscal.actual = Number(toRegion.fiscal.actual || 0) + _arrived;
      toRegion.fiscal.retained = Number(toRegion.fiscal.retained || 0) + _arrived;
    }

    order.status = 'delivered';
    order.deliveredTurn = turn;
    return true;
  }

  function _tickTransferOrders(ctx, mr) {
    var G = getGame();
    if (!G) return { processed: 0, delivered: 0 };

    if (!Array.isArray(G._transferOrders)) G._transferOrders = [];

    var turn = Number((ctx && ctx.turn) || G.turn || 0);
    var ratio = Number(mr || (ctx && ctx.monthRatio) || 1) || 1;
    var processed = 0;
    var delivered = 0;

    for (var i = 0; i < G._transferOrders.length; i++) {
      var order = G._transferOrders[i];
      if (!order || order.status !== 'pending') continue;
      processed += 1;
      order.progress = Number(order.progress || 0) + ratio;
      if (turn >= Number(order.expectedArrival || 0)) {
        if (settleTransferOrder(G, order, turn)) delivered += 1;
      }
    }

    return { processed: processed, delivered: delivered };
  }

  function init(G) {
    G = getGame(G);
    if (!G) return null;
    enableTaxesByDynasty(G);
    if (Array.isArray(G.regions)) {
      for (var i = 0; i < G.regions.length; i++) {
        _ensureRegionFiscal(G.regions[i], null);
      }
    }
    if (G.adminHierarchy) {
      walkAdminDivisions(G, function(div) {
        _ensureRegionFiscal(div, null);
        _ensureEconomyBase(div);
      }, { leafOnly: false });
    }
    return G;
  }

  function tick(ctx, mr) {
    return _tickTransferOrders(ctx, mr);
  }

  var DEFAULT_ALLOCATION = {
    mode: 'qiyun_cunliu',
    perTax: {
      land_grain: { qiyun: 0.6, cunliu: 0.4 },
      land_silver: { qiyun: 0.7, cunliu: 0.3 },
      head_tax: { qiyun: 0.8, cunliu: 0.2 },
      corvee_cloth: { qiyun: 0.5, cunliu: 0.5 },
      commerce: { qiyun: 0.5, cunliu: 0.5 },
      salt_iron: { qiyun: 0.9, cunliu: 0.1 },
      liaoxiang: { qiyun: 1, cunliu: 0 }
    },
    defaultPerTax: { qiyun: 0.7, cunliu: 0.3 }
  };
  var DEFAULT_LOGISTICS_LOSS = 0.15;
  // 口径开关：存档里那份整份财政配置没写的，照开局时的口径算、不从新剧本层拾（11-11，见 getFiscalConfig）
  var SAVE_PINNED_FISCAL_KEYS = ['collectionLoss', 'logisticsLoss'];

  var DEFAULT_RANK_SALARY = {
    '正一品': 100, '从一品': 90,
    '正二品': 80, '从二品': 72,
    '正三品': 65, '从三品': 58,
    '正四品': 50, '从四品': 44,
    '正五品': 38, '从五品': 33,
    '正六品': 28, '从六品': 24,
    '正七品': 20, '从七品': 17,
    '正八品': 14, '从八品': 12,
    '正九品': 10, '从九品': 8
  };
  var DEFAULT_UNRANKED_SALARY = 6;
  var DEFAULT_ARMY_PAY = { money: 0.5, grain: 0.3, cloth: 0.02 };
  var DEFAULT_IMPERIAL_MONTHLY = { money: 20000, grain: 5000, cloth: 1000 };

  function safeNumber(value, fallback) {
    if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) {
      return fallback !== undefined ? fallback : 0;
    }
    var n = Number(value);
    return isFinite(n) ? n : (fallback !== undefined ? fallback : 0);
  }

  function copyFields(target, source) {
    if (!target || !source || typeof source !== 'object') return target;
    Object.keys(source).forEach(function(key) {
      target[key] = source[key];
    });
    return target;
  }

  function getFiscalConfig(G, faction) {
    G = getGame(G);
    var cfg = {};
    var sc = null;
    if (G && G.sid && typeof global.findScenarioById === 'function') {
      try { sc = global.findScenarioById(G.sid); } catch (_e) { sc = null; }
    }
    if (sc && sc.fiscalConfig) copyFields(cfg, sc.fiscalConfig);
    if (global.P && global.P.fiscalConfig) copyFields(cfg, global.P.fiscalConfig);
    if (G && G.fiscalConfig) copyFields(cfg, G.fiscalConfig);
    // 旧档不从新剧本迁移（11-11）：新开局时剧本财政配置整份存进 GM.fiscalConfig（带 productionTaxVersion）。此后剧本才加的口径开关
    //   （折损取最重 collectionLoss、路损 logisticsLoss），存档那份里没有，就是开局在它之前——照开局时的口径（连乘、默认路损），
    //   不从新剧本层拾。原先照拾：甲之前开局的天启旧档一读，太仓起运年额由四百八十余万跳到九百一十余万。
    if (G && G.fiscalConfig && G.fiscalConfig.productionTaxVersion) SAVE_PINNED_FISCAL_KEYS.forEach(function(k) { if (!Object.prototype.hasOwnProperty.call(G.fiscalConfig, k)) delete cfg[k]; });
    if (global.scriptData && global.scriptData.fiscalConfig) copyFields(cfg, global.scriptData.fiscalConfig);
    var fac = budgetFaction(G, faction);
    var override = cfg.factionOverrides && (cfg.factionOverrides[fac.id] || cfg.factionOverrides[fac.name]);
    if (override) copyFields(cfg, override);
    if (fac.fiscalConfig) copyFields(cfg, fac.fiscalConfig);
    var taxSwitches = {}, FS = global.FiscalStatement; // 作者税种开关按层单独收集（2026-10-17）：GM 层 taxesEnabled 已被 enableTaxesByDynasty 整理成对象表，上面整字段覆盖会盖掉 P/剧本里的布尔开关。
    if (FS && FS.taxSwitches) [sc && sc.fiscalConfig, global.P && global.P.fiscalConfig, G && G.fiscalConfig, global.scriptData && global.scriptData.fiscalConfig, override, fac.fiscalConfig].forEach(function(layer) { if (layer) FS.taxSwitches(layer.taxesEnabled, taxSwitches); });
    Object.defineProperty(cfg, '_taxSwitches', { value: taxSwitches, writable: true, configurable: true }); // 不可枚举：不进快照与存档
    if (cfg.productionTaxVersion && G && !(G.fiscalConfig && G.fiscalConfig.productionTaxVersion) && G._isFreshNewGame !== true) {
      var oldLayers = [cfg.legacyTaxConfig, global.P && global.P.fiscalConfig, G.fiscalConfig, global.scriptData && global.scriptData.fiscalConfig, fac.fiscalConfig];
      var saved = Object.assign.apply(Object, [{}].concat(oldLayers.filter(function(c) { return c && !c.productionTaxVersion; })));
      cfg._taxSwitches = {}; [cfg.legacyTaxConfig || (global.P && global.P.fiscalConfig)].concat([global.P && global.P.fiscalConfig, G.fiscalConfig, global.scriptData && global.scriptData.fiscalConfig, override, fac.fiscalConfig].filter(function(c) { return c && !c.productionTaxVersion; })).forEach(function(layer) { if (layer && FS && FS.taxSwitches) FS.taxSwitches(layer.taxesEnabled, cfg._taxSwitches); }); // 旧档的税种开关同样按旧税配置收集，与国库旧入口 sourceFiscalConfig 同源（2026-10-17·二次复审 R2-4：原来仍按新模板外层开关，有无财政引擎结果不同；三次复审 R3-5：补回 factionOverrides 层；不带生产税版本的层本身就是旧格式，照样生效，与上面 saved 筛税表同一口径）
      ['taxList','taxes','customTaxes','centralLocalRules'].forEach(function(k) { if (saved[k] != null) cfg[k] = saved[k]; else delete cfg[k]; });
      // 开局在整份财政配置之前的旧档（11-11）：取最重的折损口径那时还没有，不拾；剧本在 legacyTaxConfig 里写明了旧档口径的
      //   （固定支出、内帑规则、路损），照写明的算——这些旧档向来随剧本层走，剧本改了它们，旧档就按改前写明的值。
      delete cfg.collectionLoss;
      var legacy = cfg.legacyTaxConfig || {};
      ['fixedExpense', 'neicangRules', 'logisticsLoss'].forEach(function(k) { if (Object.prototype.hasOwnProperty.call(legacy, k)) cfg[k] = legacy[k]; });
      delete cfg.productionTaxVersion;
    }
    return cfg;
  }

  // Opt-in resource accounts: one tax base for player and foreign treasuries.
  function budgetFaction(G, requested) {
    var info = (G && G.playerInfo) || (global.P && global.P.playerInfo) || {};
    var key = requested && requested !== 'player' ? requested : (info.factionId || info.factionName || 'player');
    return ((G && G.facs) || []).find(function(f) { return f && (f.id === key || f.name === key); }) || { id: key, name: key };
  }
  // Explicit contract of the account that will actually be debited. A display
  // default, a paper denomination, or a conversion inferred from a dynasty
  // is not an account unit. This does not alter any stock or old receipt.
  function explicitCentralMoneyUnit(G) {
    if(!G)return null;
    var book=G.guoku,unit=book?.unit?.money,fac=budgetFaction(G,'player');
    if(!['两','贯','文','缗','张','钱'].includes(unit))return null;
    var views=[book.accounting?.unit?.money,book.ledgers?.money?.unit,G.fiscalConfig?.unit?.money,G.fiscal?.unit?.money,
      fac.fiscalConfig?.unit?.money,getFiscalConfig(G,fac.id)?.unit?.money];
    if(G===global.GM||G._campaignId&&G._campaignId===global.GM?._campaignId&&G.sid===global.GM?.sid){
      var sc=G.sid&&global.findScenarioById?.(G.sid);
      if(sc?.id===G.sid)views.push(sc.fiscalConfig?.unit?.money);
      views.push(global.P?.fiscalConfig?.unit?.money,global.scriptData?.fiscalConfig?.unit?.money);
    }
    var native=global.TM?.NativeWorld;
    if(native?.enabled?.(G)){
      var side=G.startContext?.playerFactionId,accounts=Array.isArray(G.nativeWorld?.accounts)?
        G.nativeWorld.accounts.filter(a=>a?.ownerFactionId===side&&a.kind==='public'&&a.resource==='money'):[];
      if(!side||side!==fac.id||accounts.length!==1)return null;
      views.push(accounts[0].unit);
    }
    return views.every(v=>v==null||v===unit)?unit:null;
  }
  function unifiedAccounting(G, faction) {
    var cfg = getFiscalConfig(G, faction);
    return !!(cfg.accounting && cfg.accounting.schema === 'tm-fiscal-ledger/2');
  }
  function fiscalYearDays(G, faction) { return unifiedAccounting(G, faction) ? 360 : 365; }
  function resourceZero() { return { money: 0, grain: 0, cloth: 0 }; }
  function fiscalRound(v) { return Math.round(safeNumber(v, 0) * 10000) / 10000; }
  function resourceAdd(to, from, factor) {
    ['money','grain','cloth'].forEach(function(k) { to[k] = fiscalRound(to[k] + safeNumber(from && from[k], 0) * (factor == null ? 1 : factor)); });
    return to;
  }
  function _budgetLeafIndex(G, cache) {
    if (cache && cache.leafIndex) return cache.leafIndex;
    var all = [], byId = Object.create(null), byMapId = Object.create(null), byName = Object.create(null), roots = Object.create(null), parents = Object.create(null);
    walkAdminDivisions(G, function(n, parent, key) { all.push(n); roots[n.id || n.name] = key; if (parent) parents[n.id || n.name] = parent; if(n.id)byId[n.id]=n; if(n.mapRegionId)byMapId[n.mapRegionId]=n; if(n.name){if(!byName[n.name])byName[n.name]=[];byName[n.name].push(n);} }, { leafOnly: true });
    var idx = { all:all, byId:byId, byMapId:byMapId, byName:byName, roots:roots, parents:parents };
    if (cache) cache.leafIndex = idx;
    return idx;
  }
  function ownedBudgetDivisions(G, fac, cache) {
    var idx = _budgetLeafIndex(G, cache), all = idx.all, byId = idx.byId, byMapId = idx.byMapId, byName = idx.byName, roots = idx.roots, found = [], seen = Object.create(null);
    function add(n) { var id = n && (n.id || n.name); if (id && !seen[id]) { seen[id] = true; found.push(n); } }
    function own(v) { return v === fac.id || v === fac.name; }
    function named(name){
      var candidates=byName[name]||[];if(candidates.length===1)return candidates[0];
      var player=budgetFaction(G,'player'),matching=candidates.filter(function(n){var key=roots[n.id||n.name],root=(G.adminHierarchy||{})[key]||{};return own(root.factionId||root.name||key)||(key==='player'&&own(player.id));});
      return matching.length===1?matching[0]:null;
    }
    var map = G.mapData || G.map;
    if (map && Array.isArray(map.regions) && map.regions.length) {
      map.regions.forEach(function(r) {
        if (!r || !own(r.currentOwner || r.owner || r.factionId)) return;
        var binding = r.adminBinding && typeof r.adminBinding === 'object' ? (r.adminBinding.id || r.adminBinding.divisionId) : r.adminBinding;
        if (map.sourceBudgetModel === 'source-partition-v1' && Array.isArray(r.accountingLeafIds)) {
          r.accountingLeafIds.forEach(function(id) { add(byId[id]); });
        } else add(byId[binding] || byId[r.mapRegionId] || byId[r.id] || byMapId[binding] || byMapId[r.mapRegionId] || byMapId[r.id] || named(r.name));
      });
    } else {
      var player = budgetFaction(G, 'player');
      all.forEach(function(n) {
        var key = roots[n.id || n.name], root = (G.adminHierarchy || {})[key] || {};
        if (own(root.factionId || root.name || key) || (key === 'player' && own(player.id))) add(n);
      });
    }
    return found;
  }
  function budgetTaxOverride(div, tax) {
    var fd = div.fiscalDetail || {}, live = div.fiscal || {};
    var edits = Object.assign({}, (fd.taxOverrides || {})[tax.id] || {}, (live.taxOverrides || {})[tax.id] || {});
    return Object.assign({}, tax, edits);
  }
  function registeredTaxBase(tax) {
    return !!(tax && (tax.registrationAdjusted === true || /^(taxableMouths|taxableHouseholds|registeredDing)$/.test(tax.base || '')));
  }
  function unifiedSplit(div, tax, amount, ctx) {
    var rules = ctx.centralLocalRules || {}, overrides = rules.regionOverrides || {};
    var local = overrides[div.id] || overrides[div.name] || {};
    var row = (local.perTax && (local.perTax[tax.id] || local.perTax[tax.sourceTag])) ||
      (rules.perTax && (rules.perTax[tax.id] || rules.perTax[tax.sourceTag])) || rules.defaultPerTax || { qiyun: 1 };
    var q = Math.max(0, Math.min(1, safeNumber(row.qiyun, safeNumber(row.central, 1))));
    var fiscal = div.fiscal || div.fiscalDetail || {};
    var skim = fiscalRound(amount * Math.max(0, Math.min(1, safeNumber(fiscal.skimmingRate, 0))));
    var available = fiscalRound(amount - skim), gross = fiscalRound(available * q);
    var loss = fiscalRound(gross * Math.max(0, Math.min(1, safeNumber(fiscal.logisticsLoss, safeNumber(ctx.logisticsLoss, 0)))));
    return { toCentral: fiscalRound(gross - loss), cunliu: fiscalRound(available - gross), skimmed: skim, lostInTransit: loss };
  }
  function budgetRevenue(G, fac, cfg, turnDays, divisions, cache, monthlyLevy) {
    var totals = { central:resourceZero(), localRetain:resourceZero(), nominal:resourceZero(), grossCollected:resourceZero(), skimmed:resourceZero(), lostTransit:resourceZero(), divisionCount:divisions.length, contribByCategory:{}, sourcesByResource:{money:{},grain:{},cloth:{}} };
    totals.collection={money:global.FiscalStatement.collectionZero(),grain:global.FiscalStatement.collectionZero(),cloth:global.FiscalStatement.collectionZero()};
    var rows = [], taxes = normalizeTaxListForCascade(G, cfg), parents = _budgetLeafIndex(G, cache).parents;
    var ctx = { game:G, fiscalConfig:cfg, accountingV2:true, turnDays:turnDays, turnFracOfYear:turnDays/360,
      centralLocalRules:cfg.centralLocalRules || {}, logisticsLoss:safeNumber(cfg.logisticsLoss, 0), monthlyLevy:monthlyLevy };
    divisions.forEach(function(node) {
      var div = _shallowFiscalDiv(node), fd = div.fiscalDetail || {}, live = div.fiscal || {};
      div.fiscal = Object.assign({}, fd, live);
      if(Array.isArray(G.activeDisasters)){
        var reduction={farmland:0,commerceVolume:0};
        G.activeDisasters.forEach(function(d){if(d&&_divMatchesDisasterRegion(div,parents[node.id||node.name],d.region)){var fields=_disasterReduceFields(d.category||d.type,d.severity);reduction.farmland=Math.max(reduction.farmland,fields.farmland);reduction.commerceVolume=Math.max(reduction.commerceVolume,fields.commerceVolume);}});
        div._disasterEconomyReduce=reduction;
      }
      var rec = { id:node.id || node.name, name:node.name || node.id, resources:{}, taxes:[], collection:{money:global.FiscalStatement.collectionZero(),grain:global.FiscalStatement.collectionZero(),cloth:global.FiscalStatement.collectionZero()} };
      ['money','grain','cloth'].forEach(function(k) { rec.resources[k] = { claimedRevenue:0, actualRevenue:0, collectedRevenue:0, remittedToCenter:0, retainedBudget:0, skimmed:0, lostInTransit:0 }; });
      taxes.forEach(function(original) {
        var tax = budgetTaxOverride(div, original);
        if (global.TM && global.TM.TaxPolicy) tax = global.TM.TaxPolicy.effectiveTax(G, div, tax, ctx);
        var kind = tax.storeAs || 'money';
        if(tax.annual==null)tax.annual=true;
        if (tax.enabled === false || !rec.resources[kind]) return;
        var base = taxBase(div, tax), yf = tax.annual === false ? 1 : ctx.turnFracOfYear;
        var adjust = cfg.annualFuyi && Number(cfg.annualFuyi.taxRateAdjust);
        var fuyi = tax.annual && isFinite(adjust) ? 1 + Math.max(-0.5, Math.min(0.5, adjust)) : 1;
        var nominal = fiscalRound(Math.max(0, rawTaxAmount(div, tax) * yf * fuyi));
        var eligible=computeTaxAmount(div,tax,ctx),collected=fiscalRound(eligible*_complianceRatio(div.fiscal.compliance,1));
        var split = unifiedSplit(div, tax, collected, ctx), r = rec.resources[kind];
        var collection=global.FiscalStatement.collectionTax({nominal:nominal,eligible:eligible,collected:collected,skimmed:split.skimmed,config:Object.assign({},cfg.collection,div.fiscal.collection,tax.collection)});
        global.FiscalStatement.addCollection(rec.collection[kind],collection);global.FiscalStatement.addCollection(totals.collection[kind],collection);
        r.claimedRevenue = fiscalRound(r.claimedRevenue + nominal);
        r.collectedRevenue = fiscalRound(r.collectedRevenue + collected);
        r.actualRevenue = fiscalRound(r.actualRevenue + split.toCentral + split.cunliu);
        r.remittedToCenter = fiscalRound(r.remittedToCenter + split.toCentral);
        r.retainedBudget = fiscalRound(r.retainedBudget + split.cunliu);
        r.skimmed = fiscalRound(r.skimmed + split.skimmed); r.lostInTransit = fiscalRound(r.lostInTransit + split.lostInTransit);
        totals.nominal[kind] = fiscalRound(totals.nominal[kind] + nominal);
        totals.grossCollected[kind] = fiscalRound(totals.grossCollected[kind] + collected);
        [['central','toCentral'],['localRetain','cunliu'],['skimmed','skimmed'],['lostTransit','lostInTransit']].forEach(function(pair) { totals[pair[0]][kind] = fiscalRound(totals[pair[0]][kind] + split[pair[1]]); });
        var tag = tax.sourceTag || tax.id, sources = totals.sourcesByResource[kind];
        sources[tag] = fiscalRound(safeNumber(sources[tag], 0) + split.toCentral);
        if (kind === 'money') {
          if (!totals.contribByCategory[tag]) totals.contribByCategory[tag] = {};
          totals.contribByCategory[tag][rec.name] = fiscalRound(safeNumber(totals.contribByCategory[tag][rec.name], 0) + split.toCentral);
        }
        rec.taxes.push({ id:tax.id, name:tax.name || tax.id, sourceTag:tax.sourceTag || tax.id, resource:kind, base:tax.base, baseValue:base, productionTax:tax.productionTax || null, taxBasePolicy:tax.taxBasePolicy || '', nominal:nominal, collected:collected, central:split.toCentral, local:split.cunliu, skimmed:split.skimmed, transit:split.lostInTransit, collection:collection });
      });
      rows.push(rec);
    });
    return { totals:totals, regions:rows };
  }
  function armyMonthlyCost(army, opts) {
    opts=opts||{};var cfg=getFiscalConfig(getGame(opts.game),opts.faction),fixed=cfg.fixedExpense||{};
    var basePay=Object.assign({},DEFAULT_ARMY_PAY,fixed.armyMonthlyPay||{}),pay=resourceZero();
    if(!army || army.destroyed)return pay;
    var n=Math.max(0,safeNumber(army.payrollStrength,safeNumber(army.soldiers,safeNumber(army.size,0))));
    ['money','grain','cloth'].forEach(function(k){var field='monthly'+k.charAt(0).toUpperCase()+k.slice(1)+'PayPerSoldier';pay[k]=n*Math.max(0,safeNumber(army[field],basePay[k]));});
    return resourceAdd(pay,army.monthlyUpkeep||{});
  }
  // One budget reads one administrative tree. Keep duplicate IDs/names and their
  // traversal order, but do not walk the full world again for every local expense.
  function fundingNodeIndex(G) {
    var index = { ids:new Map(), names:new Map() };
    walkAdminDivisions(G,function(n){
      [[index.ids,n.id],[index.names,n.name]].forEach(function(pair){
        var rows=pair[0].get(pair[1]);
        if(!rows){rows=[];pair[0].set(pair[1],rows);}
        rows.push(n);
      });
    },{leafOnly:false});
    return index;
  }
  function fundingRegionIds(opts, nodeIndex) {
    opts=opts||{};var G=getGame(opts.game),cache=opts._cache,fac=budgetFaction(G,opts.faction),divs=opts.divisions||ownedBudgetDivisions(G,fac,cache),key=String(opts.regionId||'');
    if(!key)return []; if(key===fac.id||key===fac.name)return divs.map(function(n){return n.id||n.name;});
    if(!nodeIndex&&cache)nodeIndex=cache.fundingNodes||(cache.fundingNodes=fundingNodeIndex(G));
    var exact=[],names=[];
    if(nodeIndex){exact=nodeIndex.ids.get(key)||[];names=nodeIndex.names.get(key)||[];}else walkAdminDivisions(G,function(n){if(n.id===key)exact.push(n);else if(n.name===key)names.push(n);},{leafOnly:false});
    var roots=exact.length?exact:names; if(!roots.length)return [];
    var posMap=cache&&cache.ownedPosByDivs&&cache.ownedPosByDivs.get(divs);
    if(!posMap&&cache){if(!cache.ownedPosByDivs)cache.ownedPosByDivs=new WeakMap();posMap=new Map();for(var pi=0;pi<divs.length;pi++)posMap.set(divs[pi].id||divs[pi].name,pi);cache.ownedPosByDivs.set(divs,posMap);}
    if(posMap){var picked=[],seenSel=Object.create(null);(function gf(node){var gs=childArrays(node);if(gs.some(function(a){return a.length;}))gs.forEach(function(a){a.forEach(gf);});else if(node){var id=node.id||node.name;if(!seenSel[id]&&posMap.has(id)){seenSel[id]=true;picked.push(id);}}})(roots.length===1?roots[0]:{children:roots});if(picked.length>1)picked.sort(function(a,b){return posMap.get(a)-posMap.get(b);});return picked;}
    var selected={}; (function g(node){var gs=childArrays(node);if(gs.some(function(a){return a.length;}))gs.forEach(function(a){a.forEach(g);});else if(node)selected[node.id||node.name]=true;})(roots.length===1?roots[0]:{children:roots});
    return divs.filter(function(n){return selected[n.id||n.name];}).map(function(n){return n.id||n.name;});
  }
  function budgetExpenses(G, fac, cfg, days, divisions, revenueRows, cache) {
    var fixed = cfg.fixedExpense || {}, ratio = days/30, fundingIndex=Object.create(null), fundingNodes=(cache&&cache.fundingNodes)||null, revenueIndex=Object.create(null);
    (revenueRows||[]).forEach(function(row){if(!Object.prototype.hasOwnProperty.call(revenueIndex,String(row.id)))revenueIndex[String(row.id)]=row;});
    var out = { central:resourceZero(), local:resourceZero(), internal:resourceZero(), total:resourceZero(), salary:resourceZero(), army:resourceZero(), administration:resourceZero(), recurring:resourceZero(), transfers:resourceZero(), transferIn:resourceZero(), items:[], warnings:[] };
    function put(name, monthly, funding, regionId, category, count, meta) {
      var amounts = resourceAdd(resourceZero(), monthly, ratio * (count == null ? 1 : Math.max(0, safeNumber(count, 0))));
      funding = funding || 'central'; if (!out[funding]) funding = 'central';
      if (!amounts.money && !amounts.grain && !amounts.cloth) return;
      resourceAdd(out[funding], amounts); resourceAdd(out[category], amounts);
      if(meta&&meta.destination){resourceAdd(out.transfers,amounts);resourceAdd(out.transferIn,amounts);}else resourceAdd(out.total, amounts);
      function item(extra){return Object.assign({name:name,amounts:amounts,funding:funding,regionId:regionId||'',category:category},meta||{},extra||{});}
      if(funding==='local'){
        var cacheKey=String(regionId||''),ids=fundingIndex[cacheKey]||(fundingIndex[cacheKey]=fundingRegionIds({game:G,faction:fac.id,regionId:regionId,divisions:divisions,_cache:cache},fundingNodes||(fundingNodes=fundingNodeIndex(G),cache&&(cache.fundingNodes=fundingNodes),fundingNodes))),shares={};
        if(!ids.length){out.warnings.push('地方支出未找到承付区域：'+name+' / '+String(regionId||''));out.items.push(item());return;}
        ids.forEach(function(id){shares[id]=resourceZero();});
        ['money','grain','cloth'].forEach(function(k){
          if(!amounts[k])return;
          var weights=ids.map(function(id){var row=revenueIndex[String(id)];return Math.max(0,safeNumber(row&&row.resources[k].retainedBudget,0));}),sum=weights.reduce(function(a,b){return a+b;},0),left=amounts[k];
          if(!sum){weights=ids.map(function(){return 1;});sum=ids.length;}
          ids.forEach(function(id,i){var value=i===ids.length-1?left:Math.min(left,fiscalRound(amounts[k]*weights[i]/sum));shares[id][k]=value;left=fiscalRound(left-value);});
        });
        ids.forEach(function(id){var part=shares[id];if(part.money||part.grain||part.cloth)out.items.push(item({amounts:part,funding:'local',regionId:id,fundingRegionId:regionId}));});
      }else out.items.push(item());
    }
    if (fixed.includeNamedOfficeSalaries !== false) {
      var player = budgetFaction(G, 'player');
      var tree = (fac.id === player.id ? G.officeTree || fac.officeTree : fac.officeTree) || [];
      var payroll=global.TM&&global.TM.PublicTreasury&&global.TM.PublicTreasury.payrollItems;
      if(payroll)payroll({game:G,tree:tree}).forEach(function(p){put(p.name,p.monthly,p.funding,p.regionId,'salary',p.count,{positionId:p.positionId,characterId:p.characterId});});
      else
      (function walk(nodes) { (nodes || []).forEach(function(d) {
        (d.positions || []).forEach(function(p) {
          var count = p.salaryHeadcount != null ? p.salaryHeadcount : (p.holder || p.holderId ? 1 : 0);
          var pay = p.monthlyPay || {}; if (!p.monthlyPay) pay[p.salaryKind || 'money'] = safeNumber(p.salary, safeNumber(p.perPersonSalary, 0));
          put(p.name || d.name || '官俸', pay, p.fiscalFunding, p.regionId, 'salary', count);
        });
        walk(d.subs || d.children || []);
      }); })(tree);
    }
    (fixed.administrativeStaff || []).forEach(function(r) { put(r.name || r.id || '官署吏员', r.monthlyPay, r.funding, r.regionId, 'administration', r.count, {expenseId:r.id||r.name,sourceTag:r.sourceTag,sourceName:r.sourceName}); });
    (fixed.recurringExpenses || []).forEach(function(r) { put(r.name || r.id || '经常支出', r.monthly, r.funding, r.regionId, 'recurring',1,{expenseId:r.id||r.name,destination:r.destination||null,sourceTag:r.sourceTag,sourceName:r.sourceName}); });
    getArmies(G).forEach(function(a) {
      if (!a || a.destroyed) return;
      var payer=(a.funding&&a.funding.factionId)||a.payingFactionId||a.faction||a.owner;
      if(payer!==fac.id && payer!==fac.name)return;
      var pay=armyMonthlyCost(a,{game:G,faction:fac.id}),funding=a.funding||{};
      var place=funding.regionId || a.fiscalRegionId || a.locationId || a.garrison || a.location;
      var share=Math.max(0,Math.min(1,safeNumber(funding.localShare,a.fiscalFunding==='local'?1:0)));
      var meta={sourceTag:a.sourceTag,sourceName:a.sourceName,armyId:a.id,payrollRecipients:clone(a.payrollRecipients||[]),armyPeriodCost:resourceAdd(resourceZero(),pay,ratio)};
      if(funding.localShareByResource){
        var centralPay=resourceZero(),localPay=resourceZero();
        ['money','grain','cloth'].forEach(function(k){var part=Math.max(0,Math.min(1,safeNumber(funding.localShareByResource[k],share)));localPay[k]=fiscalRound(pay[k]*part);centralPay[k]=fiscalRound(pay[k]-localPay[k]);});
        put(a.name||'军饷',centralPay,'central','','army',1,meta);
        put(a.name||'军饷',localPay,'local',place,'army',1,meta);
      }else{
        if(share<1)put(a.name||'军饷',pay,'central','','army',1-share,meta);
        if(share>0)put(a.name||'军饷',pay,'local',place,'army',share,meta);
      }
    });
    if (fixed.imperialMonthly) put('宫中常用', fixed.imperialMonthly, fixed.imperialFunding || 'internal', '', 'recurring');
    return out;
  }
  function previewBudget(opts, monthlyLevy) {
    opts=opts || {}; var G=getGame(opts.game), fac=budgetFaction(G, opts.faction), cfg=getFiscalConfig(G, fac.id);
    if (!G || !unifiedAccounting(G, fac.id)) return null;
    var cache=opts._cache||{}, days=Math.max(0.001, safeNumber(opts.turnDays, getTurnDays(opts, G))), divs=ownedBudgetDivisions(G, fac, cache);
    var rev=budgetRevenue(G,fac,cfg,days,divs,cache,monthlyLevy), exp=budgetExpenses(G,fac,cfg,days,divs,rev.regions,cache), annual={};
    if (!opts.skipAnnual) {
      var yearRevenue=days===360?rev:budgetRevenue(G,fac,cfg,360,divs,cache),yearExpense=days===360?exp:budgetExpenses(G,fac,cfg,360,divs,yearRevenue.regions,cache);
      ['central','localRetain','nominal','grossCollected','skimmed','lostTransit','collection'].forEach(function(k) { annual[k]=clone(yearRevenue.totals[k]); });
      annual.expenses={}; ['central','local','internal','total','salary','army','administration','recurring','transfers','transferIn'].forEach(function(k) { annual.expenses[k]=clone(yearExpense[k]); });
    }
    return { schema:'tm-fiscal-ledger/2', factionId:fac.id || fac.name, factionName:fac.name || fac.id,
      period:{turn:G.turn||0,turnKey:String(G.sid||'')+':'+String(G.turn||0),days:days,daysPerMonth:30,daysPerYear:360,unit:clone(cfg.unit || {money:'贯',grain:'石',cloth:'匹'})},
      totals:rev.totals, regions:rev.regions, expenses:exp, annual:annual };
  }
  function characterPayrollItems(opts) {
    opts=opts||{};var G=getGame(opts.game),service=global.TM&&global.TM.PublicTreasury,id=String(opts.characterId||''),days=Math.max(0.001,safeNumber(opts.days,getTurnDays(opts,G))),ratio=days/30,player=budgetFaction(G,'player'),items=[],seen={};
    if(!service)return {known:false,items:items};
    var facs=(G.facs||[]).slice();if(!facs.some(function(f){return f&&f.id===player.id;}))facs.push(player);
    facs.forEach(function(fac){
      if(!fac||seen[fac.id])return;seen[fac.id]=true;
      var tree=(fac.id===player.id?G.officeTree||fac.officeTree:fac.officeTree)||[],rows=service.payrollItems({game:G,tree:tree,characterId:id});
      if(!rows.length||!unifiedAccounting(G,fac.id))return;
      if((getFiscalConfig(G,fac.id).fixedExpense||{}).includeNamedOfficeSalaries===false)return;
      rows.forEach(function(p){items.push({name:p.name,amounts:resourceAdd(resourceZero(),p.monthly,ratio*p.count),funding:p.funding,regionId:p.regionId,category:'salary',positionId:p.positionId,characterId:id,factionId:fac.id});});
    });
    getArmies(G).forEach(function(a){
      if(!a||a.destroyed)return;var recipients=(a.payrollRecipients||[]).filter(function(r){return r&&String(r.characterId)===id;});if(!recipients.length)return;
      var payer=(a.funding&&a.funding.factionId)||a.payingFactionId||a.faction||a.owner;if(!unifiedAccounting(G,payer))return;
      var cost=armyMonthlyCost(a,{game:G,faction:payer});recipients.forEach(function(r){var amounts=resourceZero();['money','grain','cloth'].forEach(function(k){amounts[k]=cost[k]>0?fiscalRound(Math.max(0,safeNumber(r.monthlyPay&&r.monthlyPay[k],0))*ratio):0;});items.push({name:a.name||'军饷',amounts:amounts,category:'army',armyId:a.id,positionId:'army:'+a.id,characterId:id,factionId:payer});});
    });
    return {known:unifiedAccounting(G),items:items};
  }
  function budgetAccount(G, fac) {
    var player=budgetFaction(G,'player');
    if(fac.id===player.id){ensureGuoku(G);return G.guoku;}
    if(!fac.treasury || typeof fac.treasury!=='object')fac.treasury={};
    var a=fac.treasury;if(!a.ledgers)a.ledgers={};
    ['money','grain','cloth'].forEach(function(k){var led=ensureLedger(a.ledgers,k,safeNumber(a[k],0));led._authoritativeStock=true;if(led.deficit==null)led.deficit=safeNumber(fac._scenarioFiscalDebt&&fac._scenarioFiscalDebt[k],k==='money'?safeNumber(fac._fiscalDebt,0):0);});return a;
  }
  function accountStatement(opts, write) {
    opts=Object.assign({},opts||{});var G=getGame(opts.game),fac=budgetFaction(G,opts.faction);opts.game=G;opts.marker=fac.id===budgetFaction(G,'player').id?G:fac;
    opts.account=opts.account||(opts.scope==='internal'?G.neitang:G.guoku)||{};
    var recorded=opts.account.accounting||opts.account.period,days=opts.turnDays;
    if(!days&&global.FiscalStatement&&global.FiscalStatement.flowIsActual(opts)&&recorded)days=recorded.days;
    if(!opts.budget)opts.budget=previewBudget({game:G,faction:opts.faction||'player',turnDays:days||getTurnDays(opts,G)});
    if(!global.FiscalStatement){if(opts.budget)throw Error('FiscalStatement provider missing');return {account:opts.account,forecast:opts.account.flowBasis==='forecast',unit:opts.account.unit,budget:null};}
    if(!opts.pending&&opts.scope!=='internal'&&opts.marker===G&&global.GuokuEngine&&global.GuokuEngine.pendingOutflows&&!global.FiscalStatement.flowIsActual(opts))opts.pending=global.GuokuEngine.pendingOutflows(G,opts.budget); // 预估带上清偿旧欠
    return global.FiscalStatement[write?'sync':'read'](opts);
  }
  function writeBudgetDisplay(account, budget, useActual, pending) {
    account.budgetPreview=clone(budget);
    global.FiscalStatement.sync({account:account,budget:budget,scope:'central',actual:useActual,pending:useActual?null:pending});
  }
  function applyBudgetSnapshot(opts) {
    opts=opts || {};var G=getGame(opts.game),budget=opts.budget || previewBudget(opts);if(!G||!budget)return null;
    var fac=budgetFaction(G,opts.faction),player=budgetFaction(G,'player');
    // Derived display only: no ledger creation, stock change, elapsed time or collection marker.
    if(fac.id===player.id){if(!G.guoku)G.guoku={};writeBudgetDisplay(G.guoku,budget,false,global.GuokuEngine&&global.GuokuEngine.pendingOutflows?global.GuokuEngine.pendingOutflows(G,budget):null);if(G.neitang)global.FiscalStatement.sync({game:G,account:G.neitang,budget:budget,scope:'internal',actual:false});} // arch-ok fiscal preview mutator initializes its owned display container
    else {fac.budgetPreview=clone(budget);}
    return budget;
  }
  function writeRegionBudget(node, row, budget, receive) {
    _ensureRegionFiscal(node); var f=node.fiscal;
    f.resources=clone(row.resources);f.period=clone(budget.period);f.annualResources={};
    if(receive)f.taxCollection={period:clone(budget.period),resources:clone(row.collection)};
    ['money','grain','cloth'].forEach(function(k) {
      f.annualResources[k]={};Object.keys(row.resources[k]).forEach(function(field){f.annualResources[k][field]=fiscalRound(row.resources[k][field]*360/budget.period.days);});
      if(!receive)return;
      if(!node.publicTreasury && node.publicTreasuryInit){node.publicTreasury={};['money','grain','cloth'].forEach(function(x){node.publicTreasury[x]={stock:safeNumber(node.publicTreasuryInit[x],0),available:safeNumber(node.publicTreasuryInit[x],0)};});}
      var box=ensurePublicTreasury(node)[k],amount=row.resources[k].retainedBudget;
      box.stock=fiscalRound(safeNumber(box.stock,0)+amount);box.available=box.stock;
      box.thisTurnIn=fiscalRound(safeNumber(box.thisTurnIn,0)+amount);if(!box.sources)box.sources={};box.sources['地方税入']=fiscalRound(safeNumber(box.sources['地方税入'],0)+amount);
      var led=f.ledgers[k];resetTurnLedger(led,false);led.stock=box.stock;led.thisTurnIn=box.thisTurnIn;led.thisTurnOut=safeNumber(box.thisTurnOut,0);led.sources=clone(box.sources);led.sinks=clone(box.sinks||{});
    });
    ['claimedRevenue','actualRevenue','remittedToCenter','retainedBudget'].forEach(function(k){f[k]=row.resources.money[k];});
    f.claimed=f.claimedRevenue;f.actual=f.actualRevenue;f.remitted=f.remittedToCenter;f.retained=f.retainedBudget;
    f.annualTax=f.annualResources.money.actualRevenue;
  }
  function collectUnifiedRevenue(opts) {
    opts=opts || {};var G=getGame(opts.game),fac=budgetFaction(G,opts.faction),player=budgetFaction(G,'player'),marker=fac.id===player.id?G:fac,turn=G.turn||0;
    if(!opts.force&&marker._lastCascadeTaxTurn===turn)return {ok:false,skipped:'already-collected-this-turn'};
    var days=getTurnDays(opts,G),divs=ownedBudgetDivisions(G,fac),budget=previewBudget({game:G,faction:fac.id,turnDays:days},opts),service=global.TM&&global.TM.PublicTreasury;
    var openingPending=!!(service&&fac.id===player.id&&G.guoku&&G.guoku.openingFiscalPending);
    var useFastTxn=!openingPending&&global.FiscalStatement&&typeof global.FiscalStatement.captureUnifiedTxn==='function';
    var snapshot=useFastTxn?global.FiscalStatement.captureUnifiedTxn(G,fac,divs,{economyBase:true}):_captureFiscalTransaction(G,['adminHierarchy','guoku','neitang','facs','officeTree','_publicTreasuryOpeningTransfers','_publicTreasuryTransfers']);
    try {
      var account=budgetAccount(G,fac);
      if(service&&fac.id===player.id&&account.openingFiscalPending){var opening=service.initialize({game:G,settleOpening:true});if(!opening.ok)throw Error('opening transfers failed: '+opening.missing.join(','));}if(service)service.beginPeriod({game:G,factionId:fac.id,period:budget.period});
      divs.forEach(function(n){_settleLandFlow(n,{turnDays:days,turnFracOfYear:days/360,fiscalConfig:getFiscalConfig(G,fac.id)});});
      ['money','grain','cloth'].forEach(function(k){var led=account.ledgers[k];if(!service)resetTurnLedger(led,false);reconcileLedgerScalar(led,account[k],k==='money'?account.balance:null);Object.keys(budget.totals.sourcesByResource[k]).forEach(function(tag){addToLedger(led,budget.totals.sourcesByResource[k][tag],tag);});});
      var revDivById=Object.create(null);for(var rdi=0;rdi<divs.length;rdi++){var rdk=divs[rdi].id||divs[rdi].name;if(!Object.prototype.hasOwnProperty.call(revDivById,rdk))revDivById[rdk]=divs[rdi];}
      budget.regions.forEach(function(row){var n=revDivById[row.id];writeRegionBudget(n,row,budget,true);if(opts._faultInjector)opts._faultInjector('division',n,budget.totals);});
      var sourceFlows=global.FiscalStatement.budgetFlows(budget,'central');
      ['money','grain','cloth'].forEach(function(k){account.ledgers[k].sourceDetails=clone(sourceFlows[k].sourceDetails);});
      syncAccountScalars(account,account.ledgers);writeBudgetDisplay(account,budget,true);
      account.taxCollection={period:clone(budget.period),totals:clone(budget.totals),regions:budget.regions.map(function(r){return {id:r.id,name:r.name,resources:clone(r.resources),collection:clone(r.collection)};})};
      account._sourceContributors=clone(budget.totals.contribByCategory);
      marker._lastCascadeTaxTurn=turn;
      if(fac.id===player.id){G._lastCascadeTurn=turn;G._lastCascadeSummary=budget.totals;if(global.GuokuEngine&&global.GuokuEngine.finishOpeningFiscal)global.GuokuEngine.finishOpeningFiscal(G);} // arch-ok fiscal settlement owns its idempotence and summary
      return {ok:true,totals:budget.totals,budget:budget};
    } catch(e){if(useFastTxn)global.FiscalStatement.restoreUnifiedTxn(G,snapshot);else _restoreFiscalTransaction(G,snapshot);throw e;}
  }
  function collectUnifiedExpense(opts) {
    opts=opts || {};var G=getGame(opts.game),fac=budgetFaction(G,opts.faction),player=budgetFaction(G,'player'),marker=fac.id===player.id?G:fac,turn=G.turn||0;
    if(!opts.force&&marker._lastFixedExpenseTurn===turn)return {ok:false,skipped:'already-collected-this-turn'};
    var budget=opts.budget || previewBudget(opts),divs=ownedBudgetDivisions(G,fac);
    var hasExtDest=budget.expenses.items.some(function(it){return it&&it.destination&&it.destination!=='neitang'&&it.destination!=='guoku';});
    var useFastTxn=!hasExtDest&&global.FiscalStatement&&typeof global.FiscalStatement.captureUnifiedTxn==='function';
    var snapshot=useFastTxn?global.FiscalStatement.captureUnifiedTxn(G,fac,divs,{economyBase:false}):_captureFiscalTransaction(G,['adminHierarchy','guoku','neitang','facs','officeTree','_publicTreasuryTransfers']);
    try {
      var account=budgetAccount(G,fac),deducted={central:resourceZero(),local:resourceZero(),internal:resourceZero()},deficit=resourceZero(),transferShortfall=resourceZero(),payments=[],service=global.TM&&global.TM.PublicTreasury;
      var regionAccountRefs=service?service.getRegionAccountRefs({game:G,factionId:fac.id}):{};
      var divByKey=Object.create(null);for(var di=0;di<divs.length;di++){var dn=divs[di];if(dn.id&&!Object.prototype.hasOwnProperty.call(divByKey,dn.id))divByKey[dn.id]=dn;if(dn.name&&!Object.prototype.hasOwnProperty.call(divByKey,dn.name))divByKey[dn.name]=dn;}
      if(service)service.beginPeriod({game:G,factionId:fac.id,period:budget.period});
      budget.expenses.items.forEach(function(item){
        var target=account,local=null,paid=resourceZero(),fundId=service?service.getFactionAccountRef({game:G,factionId:fac.id,kind:item.funding==='internal'?'internal':'central'}):item.funding;
        if(item.funding==='local'&&service)fundId=regionAccountRefs[item.regionId]||item.regionId;
        if(item.destination){
          var destination=item.destination==='neitang'&&service?service.getFactionAccountRef({game:G,factionId:fac.id,kind:'internal'}):item.destination;
          if(!service||!fundId||!destination)throw Error('transfer-account-missing:'+item.name);
          var moved=service.transfer({game:G,from:fundId,to:destination,amounts:item.amounts,allowPartial:true,transactionId:'fixed-transfer:'+String(G.sid||'')+':'+turn+':'+fac.id+':'+(item.expenseId||item.name)+':'+(item.regionId||''),reason:item.name,sinkTag:global.FiscalStatement.expenseLabel(item)});
          if(!moved.ok)throw Error('transfer-failed:'+moved.reason);
          ['money','grain','cloth'].forEach(function(k){deducted[item.funding][k]=fiscalRound(deducted[item.funding][k]+moved.paid[k]);transferShortfall[k]=fiscalRound(transferShortfall[k]+moved.shortfall[k]);});return;
        }
        if(item.funding==='local'){
          local=divByKey[item.regionId];
          if(!local)throw Error('local-expense-region-missing:'+item.name);
          _ensureRegionFiscal(local);ensurePublicTreasury(local);target={ledgers:local.fiscal.ledgers};
          ['money','grain','cloth'].forEach(function(k){target.ledgers[k].stock=safeNumber(local.publicTreasury[k].stock,0);});
        }else if(item.funding==='internal'){if(fac.id===player.id){ensureNeitang(G);target=G.neitang;}else {target=fac.innerTreasury;if(!target)throw Error('internal-account-missing:'+fac.id);if(!target.ledgers)target.ledgers={};['money','grain','cloth'].forEach(function(k){ensureLedger(target.ledgers,k,target[k]);});}}
        ['money','grain','cloth'].forEach(function(k){
          var r=deductFromLedger(target.ledgers[k],item.amounts[k],global.FiscalStatement.expenseLabel(item),true);paid[k]=r.deducted;
          global.FiscalStatement.recordExpense(target.ledgers[k],item,r.deducted,r.deficit);deducted[item.funding][k]=fiscalRound(deducted[item.funding][k]+r.deducted);deficit[k]=fiscalRound(deficit[k]+r.deficit);
          if(local){local.publicTreasury[k].stock=target.ledgers[k].stock;local.publicTreasury[k].available=target.ledgers[k].stock;local.publicTreasury[k].deficit=target.ledgers[k].deficit||0;local.publicTreasury[k].thisTurnOut=target.ledgers[k].thisTurnOut;local.publicTreasury[k].sinks=clone(target.ledgers[k].sinks||{});local.publicTreasury[k].sinkDetails=clone(target.ledgers[k].sinkDetails||{});local.publicTreasury[k].deficitDetails=clone(target.ledgers[k].deficitDetails||{});}
        });
        if(!local)syncAccountScalars(target,target.ledgers);
        if(item.characterId)payments.push({characterId:item.characterId,positionId:item.positionId,fundId:fundId,amount:paid,due:item.amounts});
        (item.payrollRecipients||[]).forEach(function(recipient){var amount=resourceZero(),due=resourceZero();['money','grain','cloth'].forEach(function(k){var total=safeNumber(item.armyPeriodCost&&item.armyPeriodCost[k],0),all=(item.payrollRecipients||[]).reduce(function(n,p){return n+Math.max(0,safeNumber(p.monthlyPay&&p.monthlyPay[k],0))*budget.period.days/30;},0),entitlement=Math.max(0,safeNumber(recipient.monthlyPay&&recipient.monthlyPay[k],0))*budget.period.days/30;due[k]=total>0?fiscalRound(entitlement*item.amounts[k]/total):0;amount[k]=Math.max(total,all)>0?fiscalRound(entitlement*paid[k]/Math.max(total,all)):0;});payments.push({characterId:recipient.characterId,positionId:'army:'+item.armyId,fundId:fundId,amount:amount,due:due});});
      });
      if(opts._faultInjector)opts._faultInjector('after-deductions',deducted);
      writeBudgetDisplay(account,budget,true);marker._lastFixedExpenseTurn=turn;
      if(service)service.recordSalaryPayments({game:G,factionId:fac.id,turn:turn,period:budget.period,payments:payments});
      var expense=global.FiscalStatement.fixedSummary(budget);
      if(fac.id===player.id&&G.neitang)global.FiscalStatement.sync({game:G,account:G.neitang,budget:budget,scope:'internal',actual:true});
      if(fac.id===player.id)G._lastFixedExpense=expense; // arch-ok fixed-expense settlement owns its period summary
      if(fac.id===player.id&&global.TM.MilitaryArrears&&global.TM.MilitaryArrears.syncVariables)global.TM.MilitaryArrears.syncVariables(G);
      return {ok:true,turnExpense:expense,budget:budget,deducted:deducted,deficit:deficit,transferShortfall:transferShortfall};
    }catch(e){if(useFastTxn)global.FiscalStatement.restoreUnifiedTxn(G,snapshot);else _restoreFiscalTransaction(G,snapshot);throw e;}
  }
  function settleFactionBudget(opts) {
    opts=opts || {};var G=getGame(opts.game),fac=budgetFaction(G,opts.faction),turn=G.turn||0;
    if(!opts.force&&fac._lastScenarioFiscalTurn===turn)return null;
    var snapshot=_captureFiscalTransaction(G,['adminHierarchy','guoku','neitang','facs']),before=clone(fac.treasury || {});
    try {
      var received=collectUnifiedRevenue(opts);if(!received.ok)return null;
      var expense=collectUnifiedExpense(Object.assign({},opts,{budget:received.budget}));
      var account=fac.treasury,kinds=['money','grain','cloth'],resources={},crisis=false;
      kinds.forEach(function(k){var led=account.ledgers[k],debt=safeNumber(led.deficit,0),manual=Object.keys(led.deficitDetails||{}).reduce(function(n,c){return n+(led.deficitDetails[c]||[]).filter(function(r){return r.manualSettlement===true;}).reduce(function(s,r){return s+safeNumber(r.amount,0);},0);},0),repayment=Math.min(Math.max(0,safeNumber(led.stock,0)),Math.max(0,debt-manual));
        if(repayment>0){deductFromLedger(led,repayment,'偿付旧欠');led.deficit=fiscalRound(debt-repayment);global.FiscalStatement.repayDeficits(led,repayment,{excludeManual:true});account[k]=led.stock;}
        debt=safeNumber(led.deficit,0);crisis=crisis||debt>0;
        resources[k]={income:received.budget.totals.central[k],expense:received.budget.expenses.central[k],before:safeNumber(before[k],0),after:account[k],net:fiscalRound(received.budget.totals.central[k]-received.budget.expenses.central[k]),debtRepaid:repayment,debtAfter:debt};});
      syncAccountScalars(account,account.ledgers);
      fac._scenarioFiscalDebt={money:account.ledgers.money.deficit||0,grain:account.ledgers.grain.deficit||0,cloth:account.ledgers.cloth.deficit||0};
      fac._fiscalDebt=fac._scenarioFiscalDebt.money;fac._fiscalCrisis=crisis;fac._lastScenarioFiscalTurn=turn;
      return {monthlyIncome:resources.money.income,monthlyExpense:resources.money.expense,periodIncome:resources.money.income,periodExpense:resources.money.expense,daysPerTurn:received.budget.period.days,monthRatio:received.budget.period.days/30,daysPerYear:360,net:resources.money.net,treasuryBefore:resources.money.before,treasuryAfter:resources.money.after,crisis:crisis,debtAccumulated:fac._fiscalDebt,resources:resources,model:'tm-fiscal-ledger/2',noGrainClothConversion:true};
    }catch(e){_restoreFiscalTransaction(G,snapshot);throw e;}
  }

  function getTurnDays(ctx, G) {
    G = getGame(G);
    if (ctx && ctx.turnDays) return safeNumber(ctx.turnDays, 30);
    if (ctx && ctx.daysPerTurn) return safeNumber(ctx.daysPerTurn, 30);
    if (global.TM && global.TM.SimTime && typeof global.TM.SimTime.monthlyLockedDays === 'function') { var mDays = global.TM.SimTime.monthlyLockedDays(G); if (mDays != null) return mDays; }
    if (G && G.turnDays) return safeNumber(G.turnDays, 30);
    var fc = getFiscalConfig(G);
    if (fc.daysPerTurn) return safeNumber(fc.daysPerTurn, 30);
    if (fc.turnDays) return safeNumber(fc.turnDays, 30);
    if (global.scriptData && global.scriptData.turnDays) return safeNumber(global.scriptData.turnDays, 30);
    if (typeof global._getDaysPerTurn === 'function') {
      try {
        var gd = global._getDaysPerTurn();
        if (gd) return safeNumber(gd, 30);
      } catch (_e) {}
    }
    return 30;
  }

  function ensureLedger(root, key, initialStock) {
    if (!root[key] || typeof root[key] !== 'object') root[key] = {};
    var led = root[key];
    if (typeof led.stock !== 'number') led.stock = safeNumber(initialStock, 0);
    if (typeof led.lastTurnIn !== 'number') led.lastTurnIn = safeNumber(led.lastTurnIn, 0);
    if (typeof led.lastTurnOut !== 'number') led.lastTurnOut = safeNumber(led.lastTurnOut, 0);
    if (typeof led.thisTurnIn !== 'number') led.thisTurnIn = safeNumber(led.thisTurnIn, 0);
    if (typeof led.thisTurnOut !== 'number') led.thisTurnOut = safeNumber(led.thisTurnOut, 0);
    if (!led.sources) led.sources = {};
    if (!led.sinks) led.sinks = {};
    if (!Array.isArray(led.history)) led.history = [];
    return led;
  }

  function resetTurnLedger(led, keepSources) {
    if (!led) return;
    led.lastTurnIn = safeNumber(led.thisTurnIn, 0);
    led.lastTurnOut = safeNumber(led.thisTurnOut, 0);
    led.thisTurnIn = 0;
    led.thisTurnOut = 0;
    if (!keepSources) led.sources = {};
    if (!keepSources) {led.sinks = {};led.sourceDetails={};led.sinkDetails={};}
  }

  function addToLedger(ledger, amount, sourceTag) {
    amount = safeNumber(amount, 0);
    if (!ledger || amount <= 0) return;
    ledger.stock = safeNumber(ledger.stock, 0) + amount;
    if(ledger.available!=null)ledger.available=safeNumber(ledger.available,0)+amount;
    ledger.thisTurnIn = safeNumber(ledger.thisTurnIn, 0) + amount;
    if (sourceTag) {
      if (!ledger.sources) ledger.sources = {};
      ledger.sources[sourceTag] = safeNumber(ledger.sources[sourceTag], 0) + amount;
    }
  }

  function deductFromLedger(ledger, amount, sinkTag, rowless) {
    amount = safeNumber(amount, 0);
    if (!ledger || amount <= 0) return { deducted: 0, deficit: 0 };
    var have = safeNumber(ledger.stock, 0);
    var deducted = Math.min(have, amount);
    var deficit = amount - deducted;
    ledger.stock = have - deducted;
    if(ledger.available!=null)ledger.available=Math.max(0,safeNumber(ledger.available,0)-deducted);
    ledger.thisTurnOut = safeNumber(ledger.thisTurnOut, 0) + deducted;
    if (sinkTag) {
      if (!ledger.sinks) ledger.sinks = {};
      ledger.sinks[sinkTag] = safeNumber(ledger.sinks[sinkTag], 0) + deducted;
      if (deficit > 0) ledger.sinks[sinkTag + '_欠'] = safeNumber(ledger.sinks[sinkTag + '_欠'], 0) + deficit;
    }
    if (deficit > 0) { ledger.deficit = safeNumber(ledger.deficit, 0) + deficit; if (sinkTag && !rowless && global.FiscalStatement && global.FiscalStatement.recordArrears) global.FiscalStatement.recordArrears(ledger, sinkTag, deficit); } // 欠下的也记一条明细，欠项总数才对得上明细；统一预算按条记在 recordExpense，传 rowless
    return { deducted: deducted, deficit: deficit };
  }

  function ensureGuoku(G) {
    G = getGame(G);
    if (!G.guoku) G.guoku = {};
    if (!G.guoku.ledgers) G.guoku.ledgers = {};
    var money = ensureLedger(G.guoku.ledgers, 'money', G.guoku.money != null ? G.guoku.money : (G.guoku.balance || 0));
    var grain = ensureLedger(G.guoku.ledgers, 'grain', G.guoku.grain || 0);
    var cloth = ensureLedger(G.guoku.ledgers, 'cloth', G.guoku.cloth || 0);
    if(unifiedAccounting(G)) [money,grain,cloth].forEach(function(led){led._authoritativeStock=true;});
    return { money: money, grain: grain, cloth: cloth };
  }

  function ensureNeitang(G) {
    G = getGame(G);
    if (!G.neitang) G.neitang = {};
    if (!G.neitang.ledgers) G.neitang.ledgers = {};
    var money = ensureLedger(G.neitang.ledgers, 'money', G.neitang.money != null ? G.neitang.money : (G.neitang.balance || 0));
    var grain = ensureLedger(G.neitang.ledgers, 'grain', G.neitang.grain || 0);
    var cloth = ensureLedger(G.neitang.ledgers, 'cloth', G.neitang.cloth || 0);
    if(unifiedAccounting(G)) [money,grain,cloth].forEach(function(led){led._authoritativeStock=true;});
    return { money: money, grain: grain, cloth: cloth };
  }

  function syncAccountScalars(account, ledgers) {
    if (!account || !ledgers) return;
    account.money = safeNumber(ledgers.money && ledgers.money.stock, 0);
    account.grain = safeNumber(ledgers.grain && ledgers.grain.stock, 0);
    account.cloth = safeNumber(ledgers.cloth && ledgers.cloth.stock, 0);
    account.balance = account.money;
  }

  function reconcileLedgerScalar(ledger, scalarValue, balanceValue) {
    if (!ledger || ledger._authoritativeStock && typeof ledger.stock==='number' && isFinite(ledger.stock)) return;
    var stock = safeNumber(ledger.stock, 0);
    var sd = scalarValue != null ? safeNumber(scalarValue, stock) - stock : 0;
    var bd = balanceValue != null ? safeNumber(balanceValue, stock) - stock : 0;
    var diff = Math.abs(sd) >= Math.abs(bd) ? sd : bd;
    if (Math.abs(diff) < 0.5) return;
    ledger.stock = stock + diff;
    if (diff > 0) {
      if (!ledger.sources) ledger.sources = {};
      ledger.sources['外部调整'] = safeNumber(ledger.sources['外部调整'], 0) + diff;
      ledger.thisTurnIn = safeNumber(ledger.thisTurnIn, 0) + diff;
    } else {
      if (!ledger.sinks) ledger.sinks = {};
      ledger.sinks['外部调整'] = safeNumber(ledger.sinks['外部调整'], 0) + (-diff);
      ledger.thisTurnOut = safeNumber(ledger.thisTurnOut, 0) + (-diff);
    }
  }

  function childArrays(node) {
    var out = [];
    if (node && Array.isArray(node.children)) out.push(node.children);
    if (node && Array.isArray(node.divisions)) out.push(node.divisions);
    if (node && Array.isArray(node.subRegions)) out.push(node.subRegions);
    return out;
  }

  function walkAdminDivisions(G, callback, opts) {
    G = getGame(G);
    opts = opts || {};
    if (!G || !G.adminHierarchy) return 0;
    var count = 0;

    function visit(node, parent, faction) {
      if (!node || typeof node !== 'object') return;
      var groups = childArrays(node);
      var hasChild = false;
      for (var g = 0; g < groups.length; g++) {
        if (groups[g].length) hasChild = true;
      }
      if (!opts.leafOnly || !hasChild) {
        count += 1;
        callback(node, parent, faction, hasChild);
      }
      for (var i = 0; i < groups.length; i++) {
        for (var j = 0; j < groups[i].length; j++) visit(groups[i][j], node, faction);
      }
    }

    if (Array.isArray(G.adminHierarchy)) {
      for (var a = 0; a < G.adminHierarchy.length; a++) visit(G.adminHierarchy[a], null, null);
      return count;
    }

    var _facKeys = Object.keys(G.adminHierarchy);
    if (opts.faction) {
      if (_facKeys.indexOf(opts.faction) >= 0) {
        _facKeys = [opts.faction];
      } else if (opts.faction === 'player' && _facKeys.length) {
        var _playerKey = (typeof global._tmResolvePlayerAdminKey === 'function')
          ? global._tmResolvePlayerAdminKey(G.adminHierarchy) : (_facKeys.length === 1 ? _facKeys[0] : null);
        _facKeys = _playerKey && _facKeys.indexOf(_playerKey) >= 0 ? [_playerKey] : [];
      } else {
        _facKeys = [];
      }
    }
    _facKeys.forEach(function(factionKey) {
      var tree = G.adminHierarchy[factionKey];
      if (tree && Array.isArray(tree.divisions)) {
        for (var i = 0; i < tree.divisions.length; i++) visit(tree.divisions[i], null, factionKey);
      } else if (Array.isArray(tree)) {
        for (var j = 0; j < tree.length; j++) visit(tree[j], null, factionKey);
      } else {
        visit(tree, null, factionKey);
      }
    });
    return count;
  }

  function defaultFarmlandPerHousehold(terrain) {
    var t = String(terrain || '');
    if (t.indexOf('平原') >= 0) return 32;
    if (t.indexOf('盆地') >= 0) return 24;
    if (t.indexOf('丘陵') >= 0) return 22;
    if (t.indexOf('沿海') >= 0) return 16;
    if (t.indexOf('高原') >= 0) return 14;
    if (t.indexOf('山') >= 0) return 9;
    if (t.indexOf('草原') >= 0 || t.indexOf('游牧') >= 0) return 4;
    if (t.indexOf('荒漠') >= 0 || t.indexOf('戈壁') >= 0) return 2;
    return 22;
  }

  function defaultRoadQuality(terrain) {
    var t = String(terrain || '');
    if (t.indexOf('平原') >= 0) return 60;
    if (t.indexOf('沿海') >= 0) return 55;
    if (t.indexOf('盆地') >= 0) return 48;
    if (t.indexOf('丘陵') >= 0) return 42;
    if (t.indexOf('高原') >= 0) return 30;
    if (t.indexOf('山') >= 0) return 22;
    if (t.indexOf('草原') >= 0 || t.indexOf('游牧') >= 0) return 35;
    if (t.indexOf('荒漠') >= 0 || t.indexOf('戈壁') >= 0) return 18;
    return 45;
  }

  function inferResourceText(div) {
    var parts = [];
    if (!div) return '';
    ['name', 'terrain', 'description', 'specialResources', 'resources', 'resourceTags'].forEach(function(key) {
      var v = div[key];
      if (Array.isArray(v)) parts.push(v.join(' '));
      else if (v && typeof v === 'object') parts.push(Object.keys(v).join(' '));
      else if (v != null) parts.push(String(v));
    });
    return parts.join(' ');
  }

  function _ensureEconomyBase(div) {
    if (!div || typeof div !== 'object') return null;
    if (!div.tags) div.tags = {};
    var tg = div.tags;
    if (typeof tg.hasPort !== 'boolean' || typeof tg.saltRegion !== 'boolean' || typeof tg.mineralRegion !== 'boolean' ||
        typeof tg.horseRegion !== 'boolean' || typeof tg.fishingRegion !== 'boolean' || typeof tg.imperialDomain !== 'boolean') {
      var text = inferResourceText(div);
      if (typeof tg.hasPort !== 'boolean') tg.hasPort = /港|海|市舶|沿海|舟|澳门|月港/.test(text);
      if (typeof tg.saltRegion !== 'boolean') tg.saltRegion = /盐|鹽|长芦|两淮|河东/.test(text);
      if (typeof tg.mineralRegion !== 'boolean') tg.mineralRegion = /矿|礦|铁|鐵|铜|銅|银|銀|煤/.test(text);
      if (typeof tg.horseRegion !== 'boolean') tg.horseRegion = /马|馬|牧|草原|边镇|九边/.test(text);
      if (typeof tg.fishingRegion !== 'boolean') tg.fishingRegion = /渔|漁|鱼|魚|湖|海|江/.test(text);
      if (typeof tg.imperialDomain !== 'boolean') tg.imperialDomain = /皇庄|宫庄|庄宅|内府|织造|御窑/.test(text); // 原先单字「陵」撞上地势「丘陵」（晚唐 259 块连新罗都成了皇庄、织造），「御」撞防御使，「京畿」撞倭国畿内
    }

    if (_ebComplete(div.economyBase)) return div.economyBase;
    if (!div.economyBase) div.economyBase = {};
    var eb = div.economyBase;
    var pop = div.populationDetail || (div.population && typeof div.population === 'object' ? div.population : null);
    var mouths = safeNumber(pop && pop.mouths, safeNumber(typeof div.population === 'number' ? div.population : 0, 0));
    var households = safeNumber(pop && pop.households, Math.floor(mouths / 5));
    var ding = safeNumber(pop && pop.ding, Math.floor(mouths * 0.25));

    if (typeof eb.farmland !== 'number') {
      eb.farmland = safeNumber(eb.arableLand, 0)
        || safeNumber(div.arableLand, 0)
        || safeNumber(div.environment && div.environment.arableLand, 0)
        || safeNumber(div.carryingCapacity && div.carryingCapacity.arable, 0)
        || households * defaultFarmlandPerHousehold(div.terrain);
    }
    if (typeof eb.arableLand !== 'number') eb.arableLand = eb.farmland;
    if (typeof eb.households !== 'number') eb.households = households;
    if (typeof eb.mouths !== 'number') eb.mouths = mouths;
    if (typeof eb.ding !== 'number') eb.ding = ding;
    if (typeof eb.commerceCoefficient !== 'number') eb.commerceCoefficient = Math.max(0.4, safeNumber(div.prosperity, 50) / 50);
    if (typeof eb.commerceVolume !== 'number') eb.commerceVolume = Math.round(mouths * 0.05 * eb.commerceCoefficient);
    if (typeof eb.maritimeTradeVolume !== 'number') eb.maritimeTradeVolume = div.tags.hasPort ? Math.round(mouths * 0.02) : 0;
    if (typeof eb.saltProduction !== 'number') eb.saltProduction = div.tags.saltRegion ? Math.round(mouths * 0.5) : 0;
    if (typeof eb.mineralProduction !== 'number') eb.mineralProduction = div.tags.mineralRegion ? Math.round(mouths * 0.1) : 0;
    if (typeof eb.horseProduction !== 'number') eb.horseProduction = div.tags.horseRegion ? Math.round(mouths * 0.001) : 0;
    if (typeof eb.fishingProduction !== 'number') eb.fishingProduction = div.tags.fishingRegion ? Math.round(mouths * 0.05) : 0;
    if (typeof eb.imperialFarmland !== 'number') eb.imperialFarmland = div.tags.imperialDomain ? Math.round(eb.farmland * 0.05) : 0;
    if (!eb.imperialAssets) eb.imperialAssets = {
      zhizao: div.tags.imperialDomain ? 1 : 0,
      kuangchang: div.tags.mineralRegion && div.tags.imperialDomain ? 1 : 0,
      yuyao: 0
    };
    if (typeof eb.postRelays !== 'number') eb.postRelays = Math.max(2, Math.floor(households / 50000));
    if (typeof eb.kejuQuota !== 'number') eb.kejuQuota = Math.max(20, Math.floor(mouths / 100000));
    if (!Array.isArray(eb.disasterRecord)) eb.disasterRecord = [];
    if (typeof eb.landsAnnexed !== 'number') eb.landsAnnexed = 0;
    if (typeof eb.landsReclaimed !== 'number') eb.landsReclaimed = 0;
    if (typeof eb.landsSurveyed !== 'number') eb.landsSurveyed = 0;
    if (typeof eb.roadQuality !== 'number') eb.roadQuality = defaultRoadQuality(div.terrain);
    return eb;
  }

  // B2/B3a 共用：首回合以剧本量为自然基础，之后按同一口径随人口/田亩浮动；建筑增量沿用 B1 的差额捕获。
  function settleProductionBase(eb, key, driver, fallbackRate, acceptLoss) {
    var lastKey = '_' + key + 'NaturalLast', rateKey = '_' + key + 'NaturalRate';
    var driverKey = '_' + key + 'NaturalDriverLast';
    var current = Math.max(0, safeNumber(eb[key], 0));
    var hasLast = typeof eb[lastKey] === 'number' && isFinite(eb[lastKey]);
    driver = Math.max(0, safeNumber(driver, 0));
    if (typeof eb[rateKey] !== 'number' || !isFinite(eb[rateKey])) {
      // 旧存档已有 NaturalLast：沿用旧人口系数，不把已建增量重认成自然产量。
      // 新开局连显式 0、低于兜底公式的量也保留；不能用 max(剧本值, 人口公式)。
      eb[rateKey] = hasLast ? fallbackRate : (driver > 0 ? current / driver : fallbackRate);
    }
    if (acceptLoss && hasLast && current < eb[lastKey]) {
      eb[rateKey] = eb[driverKey] > 0 ? current / eb[driverKey] : 0;
      eb[lastKey] = current;
    }
    var natural = hasLast ? (driver === eb[driverKey] ? eb[lastKey] : Math.round(driver * Math.max(0, eb[rateKey]))) : current;
    var built = hasLast ? Math.max(0, current - eb[lastKey]) : 0;
    eb[key] = natural + built;
    eb[lastKey] = natural;
    eb[driverKey] = driver;
  }

  function _settleLandFlow(div, ctx) {
    if (!div) return null;
    var declared = ctx && ctx.fiscalConfig;
    if (declared && declared.productionTaxVersion) {
      if (!div.economyBase) div.economyBase = {};
      (declared.taxList || []).forEach(function(t) {
        if (t.productionTax && !Object.prototype.hasOwnProperty.call(div.economyBase, t.base)) div.economyBase[t.base] = 0;
      });
    }
    var eb = _ensureEconomyBase(div);
    if (!eb) return null;
    var turnFrac = safeNumber(ctx && ctx.turnFracOfYear, 30 / 365);
    var corruption = safeNumber(div.corruption, safeNumber(div.corruptionLocal, 50));
    var minxin = safeNumber(div.minxin, safeNumber(div.minxinLocal, 50));
    var ccArable = safeNumber(div.carryingCapacity && div.carryingCapacity.arable, 0);
    var historicalCap = safeNumber(div.carryingCapacity && div.carryingCapacity.historicalCap, ccArable * 1.1);
    var carryingLoad = safeNumber(div.carryingCapacity && div.carryingCapacity.currentLoad, 0.85);
    var before = safeNumber(eb.farmland, 0);

    var annexAnnualRate = Math.max(0, (corruption - 50) / 100) * 0.04;
    var annexLoss = Math.round(before * annexAnnualRate * turnFrac);
    if (annexLoss > 0) {
      eb.farmland = Math.max(0, eb.farmland - annexLoss);
      eb.arableLand = eb.farmland;
      eb.landsAnnexed += annexLoss;
    }

    var encourage = !!(global.GM && global.GM.policies && global.GM.policies.encourageFarming);
    var reclaimRate = Math.max(0, 1 - carryingLoad) * 0.015 * (encourage ? 2.5 : 1);
    var reclaimGain = Math.round(before * reclaimRate * turnFrac);
    // 2026-10-14：carryingCapacity.arable / historicalCap 的单位是「口」（tm-region-enrich：每亩养 0.3 口；编辑器 historicalCap = mouths×1.3），
    // farmland 的单位是「亩」。原来拿口数直接给亩数封顶，口数只有亩数的三成，中原各府开局就被判「已开满」，
    // 劝农/屯田诏在中原一亩不涨（bot 10-13 实测：官方天启本只有云贵几十府在涨，晚唐一府不涨）。
    // 按同一换算把口数折回亩；没有承载力数据的府州按开局田亩的两成封顶（与原「ccArable×1.2」的本意一致）。
    var MU_PER_MOUTH = 1 / 0.3;
    if (typeof eb._farmlandBaseline !== 'number' || !isFinite(eb._farmlandBaseline)) eb._farmlandBaseline = before;
    var capMu = Math.max(historicalCap || 0, ccArable * 1.2 || 0) * MU_PER_MOUTH;
    var cap = Math.max(capMu, eb._farmlandBaseline * 1.2, before);
    if (reclaimGain > 0 && eb.farmland < cap) {
      reclaimGain = Math.min(reclaimGain, Math.max(0, cap - eb.farmland));
      eb.farmland += reclaimGain;
      eb.arableLand = eb.farmland;
      eb.landsReclaimed += reclaimGain;
    } else {
      reclaimGain = 0;
    }

    var surveyed = 0;
    if (div._surveyTrigger && eb.landsAnnexed > 0) {
      var pct = 0.30 + Math.max(0, minxin) / 100 * 0.30;
      surveyed = Math.round(eb.landsAnnexed * pct);
      eb.farmland += surveyed;
      eb.arableLand = eb.farmland;
      eb.landsAnnexed = Math.max(0, eb.landsAnnexed - surveyed);
      eb.landsSurveyed += surveyed;
      delete div._surveyTrigger;
    }

    // P1-B1·商贸随人口/繁荣浮动(物产卷·拆自然基础+建筑加成·增量捕获不改 building-works)·去 _ensureEconomyBase:824 懒初始化冻结。
    //   建筑加成 = 现 commerceVolume - 上回合自然基础(building-works/AI 写入的增量·持久保留)。
    //   灾异折损在 computeTaxAmount:1028 算税时乘 disasterPenalty·不改存储·与此重算正交。
    //   物产活化恒开(owner 拍板·物产活化直接生效·2026-07 斩旗转正删 productionFloatEnabled flag)·物产卷 B1-B4 共用。
    var _coefB1 = Math.max(0.4, safeNumber(div.prosperity, 50) / 50);
    var _mouthsB1 = safeNumber(div.populationDetail && div.populationDetail.mouths, safeNumber(eb.mouths, 0));
    var _commNatural = Math.round(_mouthsB1 * 0.05 * _coefB1);
    var _commBuilt = (typeof eb._commerceNaturalLast === 'number')
      ? Math.max(0, safeNumber(eb.commerceVolume, 0) - eb._commerceNaturalLast)
      // 首回合(无 _commerceNaturalLast)：剧本 authored commerceVolume 超出自然基础的部分 = 初始建筑/authored 商业加成·须保留·
      // 否则首回合把 authored 值(如绍宋雅州 664万)整个丢弃·只剩自然基础(mouths×0.05×coef=4.78万)→ 商税骤减 139 倍 → 开局收入畸低(绍宋七万)。跨剧本根治。
      : Math.max(0, safeNumber(eb.commerceVolume, 0) - _commNatural);
    eb.commerceVolume = _commNatural + _commBuilt;
    eb._commerceNaturalLast = _commNatural;
    eb.commerceCoefficient = _coefB1;
    div._thisTurnCommerce = { natural: _commNatural, built: _commBuilt, total: eb.commerceVolume };

    // P1-B2·盐矿马渔/海贸随人口浮动+建筑加成(同 B1 拆基础/加成模型·增量捕获不改 building-works)·仅产区(tag)浮动。
    //   建矿场(building-works +mineralProduction)→增量捕获保留→矿课升(税基 fiscal:1024)。灾异减产走 computeTaxAmount disasterPenalty。
    //   开采枯竭(矿/盐有限衰减)需储量状态·留 B2 后续。
    var _prodFields = [
      ['saltProduction', div.tags.saltRegion ? 0.5 : 0],
      ['mineralProduction', div.tags.mineralRegion ? 0.1 : 0],
      ['horseProduction', div.tags.horseRegion ? 0.001 : 0],
      ['fishingProduction', div.tags.fishingRegion ? 0.05 : 0],
      ['maritimeTradeVolume', div.tags.hasPort ? 0.02 : 0]
    ];
    for (var _pi = 0; _pi < _prodFields.length; _pi++) {
      var _pk = _prodFields[_pi][0], _prate = _prodFields[_pi][1];
      if (_prate <= 0) continue;                                   // 非产区·不浮动(保持 0/剧本值)
      settleProductionBase(eb, _pk, _mouthsB1, _prate, !!(ctx && ctx.fiscalConfig &&
        ctx.fiscalConfig.productionTaxVersion && (ctx.fiscalConfig.taxList || []).some(function(t) { return t.productionTax && t.base === _pk; })));
    }

    // P1-B3a·皇庄田 imperialFarmland 随 farmland 同步(farmland 已活·皇庄田跟着浮动·imperialDomain 才有)
    if (div.tags.imperialDomain) settleProductionBase(eb, 'imperialFarmland', eb.farmland, 0.05);

    div._thisTurnLandFlow = {
      annexed: annexLoss,
      reclaimed: reclaimGain,
      surveyed: surveyed,
      net: -annexLoss + reclaimGain + surveyed,
      before: before,
      after: eb.farmland
    };
    return div._thisTurnLandFlow;
  }

  function estimateNationalMouths(G) {
    G = getGame(G);
    if (G && G.population && G.population.national && G.population.national.mouths > 0) {
      return G.population.national.mouths;
    }
    var total = 0;
    walkAdminDivisions(G, function(div) {
      var pop = div.populationDetail || (div.population && typeof div.population === 'object' ? div.population : null);
      total += safeNumber(pop && pop.mouths, safeNumber(typeof div.population === 'number' ? div.population : 0, 0));
    }, { leafOnly: true });
    return Math.max(50000000, total);
  }

  // opts.occupationAtSplit（剧本选了「折损取最重一项」的旧账路）：自定义税的侵占率不乘进税率，留到分账时与腐败、上解率取最重的一项（11-11）。
  function normalizeTaxListForCascade(G, fc, opts) {
    var taxes = [];
    var keepOccupation = !!(opts && opts.occupationAtSplit);
    // 数据驱动税制根治(2026-06)：剧本工坊/国师 authored 的 fiscalConfig.taxList(数组)为权威·**支持架空朝代**
    //   (税制是剧本内容非引擎常量·dynasty 硬编码遇架空即失效)。未 authored 则回落 DEFAULT_TAXES(零回归)。
    //   fc.taxes 若已是数组(旧式/enableTaxesByDynasty 前)亦兼容。
    if (Array.isArray(fc && fc.taxList) && (fc.taxList.length || (fc.accounting && fc.accounting.schema==='tm-fiscal-ledger/2'))) {
      taxes = fc.taxList.map(function(t) { return clone(t); });
    } else if (Array.isArray(fc && fc.taxes) && fc.taxes.length) {
      taxes = fc.taxes.map(function(t) { return clone(t); });
    } else {
      taxes = DEFAULT_TAXES.map(function(t) { return clone(t); });
    }

    if (Array.isArray(fc && fc.customTaxes)) {
      fc.customTaxes.forEach(function(ct) {
        if (!ct || !ct.id || !ct.formulaType) return;
        var occupation = typeof ct.occupationRate === 'number' ? Math.max(0, Math.min(0.99, ct.occupationRate)) : 0;
        var nominalRate = typeof ct.nominalRate === 'number' ? ct.nominalRate : ct.rate;
        var effectiveRate = typeof nominalRate === 'number' ? nominalRate * (keepOccupation ? 1 : 1 - occupation) : null;
        var converted = null;
        if (ct.formulaType === 'perMu' && effectiveRate > 0) {
          converted = {
            id: ct.id,
            name: ct.name || ct.id,
            base: 'arableLand',
            baseFallback: 'mouths',
            baseFactor: 1,
            rate: effectiveRate,
            storeAs: ct.storeAs || 'money',
            sourceTag: ct.sourceTag || ct.id,
            annual: true,
            _nominalRate: nominalRate,
            _occupationRate: occupation
          };
        } else if (ct.formulaType === 'flat' && safeNumber(ct.amount, 0) > 0) {
          var effectiveAmount = safeNumber(ct.amount, 0) * (keepOccupation ? 1 : 1 - occupation);
          converted = {
            id: ct.id,
            name: ct.name || ct.id,
            base: 'mouths',
            baseFallback: null,
            baseFactor: 1,
            rate: effectiveAmount / estimateNationalMouths(G),
            storeAs: ct.storeAs || 'money',
            sourceTag: ct.sourceTag || ct.id,
            annual: true,
            _nominalAmount: ct.amount,
            _occupationRate: occupation
          };
        } else if (ct.formulaType === 'perDing' && effectiveRate > 0) {
          converted = {
            id: ct.id,
            name: ct.name || ct.id,
            base: 'ding',
            baseFallback: 'mouths',
            baseFactor: 1,
            rate: effectiveRate,
            storeAs: ct.storeAs || 'money',
            sourceTag: ct.sourceTag || ct.id,
            annual: true,
            _nominalRate: nominalRate,
            _occupationRate: occupation
          };
        }
        if (converted) taxes.push(converted);
      });
    }
    // 作者税种开关（2026-10-17）：按 id、标签、国库大类三层认「关」，自定义税合并之后统一过滤（复审 F4）；朝代推断的 enabled:false 不算（见 FiscalStatement.taxSwitches）。
    var FS = global.FiscalStatement, switches = (fc && fc._taxSwitches) || (FS && FS.taxSwitches ? FS.taxSwitches(fc && fc.taxesEnabled) : {});
    if (Object.keys(switches).length) taxes = taxes.filter(function(t) { return switches[t.id] !== false && switches[t.sourceTag] !== false && switches[FS && FS.taxCategory ? FS.taxCategory(t.sourceTag) : t.sourceTag] !== false; });
    if (fc && fc.productionTaxVersion) taxes.forEach(function(t) { t._productionTaxScope = true; });
    return taxes;
  }

  function taxBase(div, tax) {
    if (tax._productionTaxScope && Array.isArray(tax.regionIds) && tax.regionIds.indexOf(div.id) < 0) return 0;
    if (tax.productionTax) return global.FiscalStatement.productionTaxBase(div, tax);
    var eb = _ensureEconomyBase(div) || {};
    var pop = div.populationDetail || (div.population && typeof div.population === 'object' ? div.population : null);
    var mouths = safeNumber(pop && pop.mouths, safeNumber(typeof div.population === 'number' ? div.population : eb.mouths, 0));
    if (tax.base === 'arableLand' || tax.base === 'land') {
      var arable = safeNumber(eb.farmland, 0) || safeNumber(eb.arableLand, 0);
      if (arable <= 0 && tax.baseFallback === 'mouths') arable = mouths * 0.3;
      return arable;
    }
    if (/^(taxableMouths|taxableHouseholds|registeredDing)$/.test(tax.base || '')) return Math.max(0, safeNumber(pop && pop[tax.base], safeNumber(div[tax.base], 0)));
    if (tax.base === 'mouths' || tax.base === 'head') return mouths;
    if (tax.base === 'ding') return safeNumber(pop && pop.ding, Math.floor(mouths * 0.25));
    if (tax.base === 'households' || tax.base === 'household') return safeNumber(pop && pop.households, Math.floor(mouths / 5));
    if (tax.base === 'prosperity') return safeNumber(div.prosperity, 50);
    if (tax.base === 'commerceVolume' || tax.base === 'commerce' || tax.base === 'trade') return safeNumber(eb.commerceVolume, safeNumber(div.prosperity, 50) * 10000);
    if (tax.base === 'consumption') return mouths;
    if (tax.base === 'mining') return safeNumber(eb.mineralProduction, 0);
    if (tax.base === 'imperial') return safeNumber(eb.imperialFarmland, 0) + safeNumber((eb.imperialAssets && Object.keys(eb.imperialAssets).length) || 0, 0) * 10000;
    if (tax.base && eb[tax.base] != null) return safeNumber(eb[tax.base], 0);
    return 0;
  }

  function rawTaxAmount(div, tax) {
    var amount = taxBase(div, tax) * safeNumber(tax.baseFactor, 1) * safeNumber(tax.rate, 0);
    return tax.productionTax ? global.FiscalStatement.productionTaxAmount(amount, tax.productionTax) : amount;
  }

  function previewRevenue(opts) {
    return global.FiscalStatement.previewRevenue(opts, {
      getGame:getGame, getFiscalConfig:getFiscalConfig, unifiedAccounting:unifiedAccounting, safeNumber:safeNumber,
      normalizeTaxListForCascade:normalizeTaxListForCascade, ownedBudgetDivisions:ownedBudgetDivisions, budgetFaction:budgetFaction, walkAdminDivisions:walkAdminDivisions,
      budgetRevenue:budgetRevenue, DEFAULT_ALLOCATION:DEFAULT_ALLOCATION, DEFAULT_LOGISTICS_LOSS:DEFAULT_LOGISTICS_LOSS, clone:clone, _shallowFiscalDiv:_shallowFiscalDiv,
      applyDisasterEconomyReduction:applyDisasterEconomyReduction, _ensureRegionFiscal:_ensureRegionFiscal, _settleLandFlow:_settleLandFlow, rawTaxAmount:rawTaxAmount,
      computeTaxAmount:computeTaxAmount, splitCascadeAmount:splitCascadeAmount, taxBase:taxBase
    });
  }

  // 当地腐败对征收的折损（0～0.5）。剧本选了「折损取最重一项」的旧账路在分账时与上解率、侵占率取最重的一项折（见 splitCascadeAmount），其余在算税时折。
  function _corruptionPenalty(div) {
    var corruption = safeNumber(div && div.corruption, safeNumber(div && div.corruptionLocal, 0));
    return Math.min(0.5, corruption / 100 * 0.4);
  }
  // 剧本财政配置写了 collectionLoss.mode:'heaviest'（一笔钱只折一次，见 splitCascadeAmount）
  function _lossOnceModel(fc) { return !!(fc && fc.collectionLoss && fc.collectionLoss.mode === 'heaviest'); }

  function computeTaxAmount(div, tax, ctx) {
    if (global.TM && global.TM.TaxPolicy) tax = global.TM.TaxPolicy.effectiveTax((ctx && ctx.game) || getGame(), div, tax, ctx);
    var base = taxBase(div, tax);
    if (base <= 0) return 0;
    var amount = rawTaxAmount(div, tax);
    if (tax.annual && ctx && ctx.turnFracOfYear) amount *= ctx.turnFracOfYear;

    var lossAtSplit = !!(ctx && ctx.collectionLossAtSplit);
    var corrPenalty = lossAtSplit ? 0 : Math.min(0.5, safeNumber(div.corruption, safeNumber(div.corruptionLocal, 0)) / 100 * 0.4); // 与 _corruptionPenalty 同式
    var disasterPenalty = 0;
    if (div.environment && div.environment.currentLoad > 0.9) disasterPenalty = 0.2;
    if (div.environment && div.environment.ecoScars && Object.keys(div.environment.ecoScars).length > 0) disasterPenalty += 0.1;
    if (Array.isArray(div.economyBase && div.economyBase.disasterRecord) && div.economyBase.disasterRecord.length) disasterPenalty += 0.1;
    // 当前活跃天灾(GM.activeDisasters)对受灾区税基的折减·读单一生产者 _disasterEconomyReduce(applyDisasterEconomyReduction 每回合按区域写)
    // 治"灾不削税基":此前 disasterPenalty 只读静态历史/环境疤痕(disasterRecord/ecoScars)·不读正在发生的灾→受灾区照常足额征税
    if (div._disasterEconomyReduce) {
      var _derField = (tax.base === 'commerceVolume' || tax.base === 'commerce' || tax.base === 'trade') ? 'commerceVolume' : 'farmland';
      disasterPenalty += safeNumber(div._disasterEconomyReduce[_derField], 0);
    }
    disasterPenalty = Math.min(0.5, disasterPenalty);

    var exemption = 0;
    if (div.regionType === 'jimi' || div.regionType === 'tusi' || div.regionType === 'fanbang') exemption = 0.7;
    if (div.regionType === 'imperial_clan') exemption = Math.max(exemption, 0.5);

    var disruption = 0;
    if (div._warZone) disruption = 0.3;
    if (div._revoltActive) disruption = Math.max(disruption, 0.5);

    // S6（2026-06-12）逃隐户税基折减：逃户全免、隐户六成不纳，封顶 35%。
    // 无 fugitives/hiddenCount 数据 = 0 = 行为不变（零数据零变更）。
    var fleePenalty = 0;
    try {
      var _fp = (typeof TM !== 'undefined' && TM.FieldPipes) || (typeof window !== 'undefined' && window.TM && window.TM.FieldPipes);
      if (_fp && typeof _fp.fleeTaxPenalty === 'function' && !(ctx && ctx.accountingV2 && registeredTaxBase(tax))) fleePenalty = _fp.fleeTaxPenalty(div) || 0;
    } catch (_) {}

    // 地块状态乘子（2026-06-12）：奇观/灾异/圣裁/风云/营造之利 → 地方经济一本账的读取点。
    // 零状态 = 1 = 行为不变；模块缺位安全。乘子为 0（状态把岁入减尽）照乘：原先写「|| 1」，0 被当成没状态、照收全额（2026-11-17）。
    var statusMult = 1;
    try {
      var _rs = (typeof TM !== 'undefined' && TM.RegionStatus) || (typeof window !== 'undefined' && window.TM && window.TM.RegionStatus);
      if (_rs && typeof _rs.econMult === 'function') { var _sm = Number(_rs.econMult(div)); if (isFinite(_sm) && _sm >= 0) statusMult = _sm; }
    } catch (_) {}

    // 「自主」只在没选「折损取最重一项」的旧账路上折（11-11）：统一预算早已不乘；自主经央地博弈逐月压低上解率
    //   （tm-central-local-engine _updateCompliance），分账时上解率再折，等于同一件事折两回。绍宋的作者是照连乘校准的，照旧。
    var autonomy = (ctx && ctx.accountingV2) || lossAtSplit ? 0 : Math.max(0, Math.min(1, safeNumber(div.fiscal && div.fiscal.autonomyLevel, 0)));
    // 年度赋役总纲·税率调整真入征收（2026-06-15·#6 假数字治理收尾）：玩家在赋役滑块设的 taxRateAdjust
    //   此前只算了 _annualFuyiAdjust 却无人读入收入。此处接入权威 cascade 税额路径——仅对年度农赋
    //   （赋役之所指）生效·无政令=0=乘 1 不改旧行为·夹 ±50% 防极端。让"赋役滑块"从空旋钮变真。
    var fuyiMult = 1;
    if (tax && tax.annual) {
      try {
        var _gFuyi = getGame();
        var _fcfg = (ctx && ctx.fiscalConfig) || (_gFuyi && _gFuyi.fiscalConfig) || (typeof P !== 'undefined' && P && P.fiscalConfig) || {};
        var _fa = _fcfg.annualFuyi && Number(_fcfg.annualFuyi.taxRateAdjust);
        if (isFinite(_fa) && _fa !== 0) fuyiMult = 1 + Math.max(-0.5, Math.min(0.5, _fa));
      } catch (_) {}
    }
    // 货币侵蚀财政（#27·货币系统接权威税收）：钱税按「这笔钱本身」掉了多少折，只认货币自身的事（11-09 同志定）——
    //   银本位（明清）：银两按分量成色收，粮价贵贱、季节、年景、战事都不改每亩几厘，白银也无私铸，不折；
    //   铜钱本位：按铜钱降成色、私铸恶钱折；兼行纸币的本位再按纸币滥发折（会子、交钞）。
    //   原先拿主币购买力折，那里头含随季节、战事、每年正月随机重掷的「年景」起落的粮价「通胀」：
    //   天启同一开局两局，第二个月银税一局少收 13%、一局一文不少；封顶 35%。
    //   仅 money 税（粮/布实物不折）；货币模块缺位或购买力≥1 = 不折。
    var inflationPenalty = 0;
    if ((tax.storeAs || 'money') === 'money') {
      try {
        // 只认货币自身的购买力挂在 CurrencyEngine（tm-economy-engine-currency.js）；EconomyGapFill.getPurchasingPower 含粮价，不用。
        var _ce = (typeof window !== 'undefined' && window.CurrencyEngine) || (typeof global !== 'undefined' && global.CurrencyEngine) || (typeof CurrencyEngine !== 'undefined' && CurrencyEngine) || null;
        if (_ce && typeof _ce.getMonetaryPurchasingPower === 'function') {
          var _pp = _ce.getMonetaryPurchasingPower();
          if (isFinite(_pp) && _pp < 1) inflationPenalty = Math.min(0.35, 1 - _pp);
        }
      } catch (_) {}
    }
    amount = amount * (1 - corrPenalty) * (1 - disasterPenalty) * (1 - exemption) * (1 - disruption) * (1 - fleePenalty) * (1 - autonomy * 0.8) * (1 - inflationPenalty) * statusMult * fuyiMult;
    return Math.max(0, ctx && ctx.accountingV2 ? fiscalRound(amount) : Math.round(amount));
  }

  function splitCascadeAmount(div, tax, amount, ctx) {
    var rules = ctx.centralLocalRules || DEFAULT_ALLOCATION;
    var perTax = rules.perTax || DEFAULT_ALLOCATION.perTax;
    var regionOverride = null;
    if (rules.regionOverrides) {
      regionOverride = rules.regionOverrides[div.id] || rules.regionOverrides[div.name] || null;
    }
    var cfg = (regionOverride && regionOverride.perTax && (regionOverride.perTax[tax.id] || regionOverride.perTax[tax.sourceTag]))
      || perTax[tax.id]
      || perTax[tax.sourceTag]
      || rules.defaultPerTax
      || DEFAULT_ALLOCATION.defaultPerTax;
    var qiyun = cfg.qiyun != null ? safeNumber(cfg.qiyun, 0.7) : safeNumber(cfg.central, 0.7);
    var cunliu = cfg.cunliu != null ? safeNumber(cfg.cunliu, 1 - qiyun) : safeNumber(cfg.local, 1 - qiyun);
    if (tax.id === 'liaoxiang' || tax.sourceTag === 'liaoxiang') {
      qiyun = Math.max(qiyun, 0.95);
      cunliu = Math.max(0, 1 - qiyun);
    }
    var compliance = _complianceRatio(div.fiscal && div.fiscal.compliance, 0.85); // 2026-10-16：比例口径·百分数折回·上解乘数不可能 >1
    // 剧本选了「折损取最重一项」（ctx.collectionLossAtSplit，11-11）：当地腐败的侵蚀、该税作者写的侵占率、上解不力，
    //   是同一笔钱短下来的几种说法。连乘时天启辽饷名义五百零八万只到一百八十五万（腐败折两成六、自主一成六、上解两成七、路损一成五）。
    //   起运按三者中最重的一项折，短下的记作截留（主官照旧分得一半）；存留按腐败与侵占率中较重的折。
    var loss = ctx && ctx.collectionLossAtSplit ? Math.max(_corruptionPenalty(div), Math.max(0, Math.min(0.99, safeNumber(tax && tax._occupationRate, 0)))) : 0;
    var qiyunGross = amount * qiyun;
    var cunliuAmount = amount * cunliu * (1 - loss);
    var qiyunNet = qiyunGross * (ctx && ctx.collectionLossAtSplit ? Math.min(1 - loss, compliance) : compliance);
    var skimmed = qiyunGross - qiyunNet;
    var lossRate = ctx.logisticsLoss != null ? safeNumber(ctx.logisticsLoss, DEFAULT_LOGISTICS_LOSS) : DEFAULT_LOGISTICS_LOSS;
    var lost = qiyunNet * lossRate;
    return {
      toCentral: Math.max(0, Math.round(qiyunNet - lost)),
      cunliu: Math.max(0, Math.round(cunliuAmount)),
      skimmed: Math.max(0, Math.round(skimmed)),
      lostInTransit: Math.max(0, Math.round(lost))
    };
  }

  function ensurePublicTreasury(div) {
    if (!div.publicTreasury) div.publicTreasury = {};
    ['money', 'grain', 'cloth'].forEach(function(kind) {
      if (!div.publicTreasury[kind]) div.publicTreasury[kind] = {};
      var box = div.publicTreasury[kind];
      if (typeof box.stock !== 'number') box.stock = safeNumber(box.stock, 0);
      if (typeof box.available !== 'number') box.available = safeNumber(box.available, box.stock);
      if (typeof box.quota !== 'number') box.quota = safeNumber(box.quota, 0);
      if (typeof box.used !== 'number') box.used = safeNumber(box.used, 0);
      if (typeof box.deficit !== 'number') box.deficit = safeNumber(box.deficit, 0);
    });
    return div.publicTreasury;
  }

  function ensureCharWealth(ch) {
    if (!ch.resources) ch.resources = {};
    if (!ch.resources.privateWealth) ch.resources.privateWealth = {};
    var w = ch.resources.privateWealth;
    if (w.money === undefined && w.cash !== undefined) w.money = w.cash;
    if (w.money === undefined) w.money = 0;
    if (w.grain === undefined) w.grain = 0;
    if (w.cloth === undefined) w.cloth = 0;
    if (w.land === undefined) w.land = 0;
    if (w.treasure === undefined) w.treasure = 0;
    if (w.slaves === undefined) w.slaves = 0;
    if (w.commerce === undefined) w.commerce = 0;
    return w;
  }

  function cascadeDivision(div, taxes, ctx, ledgers, totals, G) {
    if (!div) return;
    _ensureRegionFiscal(div);
    ensurePublicTreasury(div);
    _ensureEconomyBase(div);
    totals.divisionCount += 1;

    ['money', 'grain', 'cloth'].forEach(function(kind) {
      var rf = div.fiscal.ledgers && div.fiscal.ledgers[kind];
      if (rf) resetTurnLedger(rf, true);
    });

    if (div.fiscal && (div.fiscal.claimedRevenue || div.fiscal.actualRevenue || div.fiscal.remittedToCenter)) {
      div._lastTurnFiscal = {
        claimedRevenue: safeNumber(div.fiscal.claimedRevenue, 0),
        actualRevenue: safeNumber(div.fiscal.actualRevenue, 0),
        remittedToCenter: safeNumber(div.fiscal.remittedToCenter, 0),
        retainedBudget: safeNumber(div.fiscal.retainedBudget, 0),
        farmland: safeNumber(div.economyBase && div.economyBase.farmland, 0)
      };
    }

    _settleLandFlow(div, ctx);

    var claimedTotal = 0;
    var actualTotal = 0;
    var remitMoney = 0;
    var retainMoney = 0;
    var contribByCategory = {};
    var govName = div.governor || div.currentHead || null;
    var govChar = null;
    if (govName && Array.isArray(G.chars)) {
      for (var gi = 0; gi < G.chars.length; gi++) {
        if (G.chars[gi] && G.chars[gi].name === govName) { govChar = G.chars[gi]; break; }
      }
    }

    taxes.forEach(function(tax) {
      var amount = computeTaxAmount(div, tax, ctx);
      const landWitness=tax.id==='land_silver'&&ctx.nativeLandLevy;
      if (amount <= 0) {
        if(landWitness)landWitness(div,tax,amount,0);
        return;
      }
      var storeAs = tax.storeAs || 'money';
      if (!totals.central[storeAs]) totals.central[storeAs] = 0;
      if (!totals.localRetain[storeAs]) totals.localRetain[storeAs] = 0;
      if (!totals.skimmed[storeAs]) totals.skimmed[storeAs] = 0;
      if (!totals.lostTransit[storeAs]) totals.lostTransit[storeAs] = 0;

      claimedTotal += amount;
      var split = splitCascadeAmount(div, tax, amount, ctx);
      if(landWitness)landWitness(div,tax,amount,split.toCentral);
      actualTotal += split.toCentral + split.cunliu;

      var centralLedger = storeAs === 'grain' ? ledgers.grain : (storeAs === 'cloth' ? ledgers.cloth : ledgers.money);
      addToLedger(centralLedger, split.toCentral, tax.sourceTag || tax.id);
      totals.central[storeAs] += split.toCentral;
      totals.localRetain[storeAs] += split.cunliu;
      totals.skimmed[storeAs] += split.skimmed;
      totals.lostTransit[storeAs] += split.lostInTransit;
      if (storeAs === 'money') {
        remitMoney += split.toCentral;
        retainMoney += split.cunliu;
      }

      var catKey = tax.sourceTag || tax.id;
      contribByCategory[catKey] = safeNumber(contribByCategory[catKey], 0) + split.toCentral;
      if (!totals.contribByCategory) totals.contribByCategory = {};
      if (!totals.contribByCategory[catKey]) totals.contribByCategory[catKey] = {};
      var divName = div.name || div.id || 'unknown';
      totals.contribByCategory[catKey][divName] = safeNumber(totals.contribByCategory[catKey][divName], 0) + split.toCentral;

      if (div.fiscal.ledgers && div.fiscal.ledgers[storeAs]) {
        var rfLed = div.fiscal.ledgers[storeAs];
        rfLed.stock = safeNumber(rfLed.stock, 0) + split.cunliu;
        rfLed.thisTurnIn = safeNumber(rfLed.thisTurnIn, 0) + split.cunliu;
      }
      if (div.publicTreasury && div.publicTreasury[storeAs]) {
        div.publicTreasury[storeAs].stock = safeNumber(div.publicTreasury[storeAs].stock, 0) + split.cunliu;
        div.publicTreasury[storeAs].available = safeNumber(div.publicTreasury[storeAs].available, 0) + split.cunliu;
      }

      if (govChar && split.skimmed > 0) {
        var wealth = ensureCharWealth(govChar);
        var hit = Math.round(split.skimmed * 0.5);
        if (storeAs === 'money') wealth.money = safeNumber(wealth.money, 0) + hit;
        if (storeAs === 'grain') wealth.grain = safeNumber(wealth.grain, 0) + hit;
        if (storeAs === 'cloth') wealth.cloth = safeNumber(wealth.cloth, 0) + hit;
      }
    });

    // 2026-08 玩家剧本事故根治·preferStaticRemit（剧本未 authored 任何税制 → DEFAULT_TAXES 兜底·旗置于一 cascadeCollect ctx）：
    // 架空/压缩尺度 economyBase 会算出≈0 伪收入并抹掉作者 fiscalDetail 静态账（国库月入全灭）。
    // 计算上供不足作者 fiscalDetail.remittedToCenter(年额折回合)一半 = 计算路径对此地无真税基 →
    // 中央钱入补足到作者口径、地方静态账保持原样（不覆写不归零·与下方归零病修同理）；
    // 计算健康（≥作者口径一半）则照旧走计算覆写（零变更）。fiscalDetail 优先于可能被旧版覆写过的 fiscal。
    var _staticRemitAnnual = (ctx && ctx.preferStaticRemit)
      ? safeNumber(div.fiscalDetail && div.fiscalDetail.remittedToCenter, safeNumber(div.fiscal && div.fiscal.remittedToCenter, 0))
      : 0;
    if (_staticRemitAnnual > 0) {
      var _staticTaxFactor = global.TM && global.TM.TaxPolicy ? global.TM.TaxPolicy.staticFactor(G, div, ctx) : 1;
      var _staticExpect = Math.max(0, Math.round(_staticRemitAnnual * safeNumber(ctx && ctx.turnFracOfYear, 0) * _staticTaxFactor));
      if (_staticExpect > 0 && remitMoney < _staticExpect * 0.5) {
        var _srTopUp = _staticExpect - remitMoney;
        if (_srTopUp > 0) {
          addToLedger(ledgers.money, _srTopUp, 'staticRemit');
          totals.central.money += _srTopUp;
          if (!totals.contribByCategory) totals.contribByCategory = {};
          if (!totals.contribByCategory.staticRemit) totals.contribByCategory.staticRemit = {};
          var _srDivName = div.name || div.id || 'unknown';
          totals.contribByCategory.staticRemit[_srDivName] = safeNumber(totals.contribByCategory.staticRemit[_srDivName], 0) + _srTopUp;
        }
        if (div.fiscal) { div.fiscal._thisTurnRemitMoney = _staticExpect; div.fiscal._thisTurnRemitTurn = G.turn || 0; }
        return; // 作者静态账保持原样·不走下方计算覆写
      }
    }

    // 2026-06-12 归零病修：cascade 在此区划一文未征（无 economyBase 税基/全免科）时，
    // 不得用 0 抹掉剧本静态账——否则册页「应征 234 万/实征 0」自相矛盾、财赋视图直接归零。
    // 一文未征 = 本引擎对此地无话语权，账面保持原样（剧本/上回合值）。
    if (claimedTotal <= 0 && actualTotal <= 0) {
      div.fiscal._cascadeIdleTurn = (ctx && ctx.turn) || true; // 留痕：本回合 cascade 未触此账
      return;
    }
    div.fiscal.claimedRevenue = claimedTotal;
    div.fiscal.actualRevenue = actualTotal;
    div.fiscal.remittedToCenter = remitMoney;
    div.fiscal.retainedBudget = retainMoney;
    div.fiscal.claimed = claimedTotal;
    div.fiscal.actual = actualTotal;
    div.fiscal.remitted = remitMoney;
    div.fiscal.retained = retainMoney;
    div.fiscal.annualTax = ctx.turnFracOfYear > 0 ? Math.round(actualTotal / ctx.turnFracOfYear) : actualTotal;
    div.fiscal._thisTurnRemitMoney = remitMoney;
    div.fiscal._thisTurnRemitTurn = G.turn || 0;   // 本回合征过才记（截川纲按本回合起运数截，tm-fiscal-local-expense.js）
    div.fiscal.contributionsByCategory = contribByCategory;
  }

  function aggregateParentFiscal(G) {
    function fold(node) {
      if (!node || typeof node !== 'object') return null;
      _ensureRegionFiscal(node);
      var groups = childArrays(node);
      var hasChild = false;
      var sum = { claimedRevenue: 0, actualRevenue: 0, remittedToCenter: 0, retainedBudget: 0 };
      for (var i = 0; i < groups.length; i++) {
        for (var j = 0; j < groups[i].length; j++) {
          hasChild = true;
          var child = fold(groups[i][j]);
          if (!child) continue;
          sum.claimedRevenue += safeNumber(child.claimedRevenue, 0);
          sum.actualRevenue += safeNumber(child.actualRevenue, 0);
          sum.remittedToCenter += safeNumber(child.remittedToCenter, 0);
          sum.retainedBudget += safeNumber(child.retainedBudget, 0);
        }
      }
      if (hasChild) {
        node.fiscal.claimedRevenue = sum.claimedRevenue;
        node.fiscal.actualRevenue = sum.actualRevenue;
        node.fiscal.remittedToCenter = sum.remittedToCenter;
        node.fiscal.retainedBudget = sum.retainedBudget;
        node.fiscal.claimed = sum.claimedRevenue;
        node.fiscal.actual = sum.actualRevenue;
        node.fiscal.remitted = sum.remittedToCenter;
        node.fiscal.retained = sum.retainedBudget;
        return node.fiscal;
      }
      return node.fiscal;
    }
    walkAdminDivisions(G, function(div) { fold(div); }, { leafOnly: false });
  }

  function pushCascadeTurnChanges(G, totals) {
    if (!G.turnChanges || !Array.isArray(G.turnChanges.variables)) return;
    function push(name, value, reason) {
      if (!value) return;
      G.turnChanges.variables.push({
        name: name,
        oldValue: 0,
        newValue: Math.round(value),
        delta: Math.round(value),
        reasons: [{ type: 'cascade', amount: Math.round(value), desc: reason }]
      });
    }
    push('上解中央·钱', totals.central.money, '本回合各区上解中央钱');
    push('上解中央·粮', totals.central.grain, '本回合各区上解中央粮');
    push('上解中央·布', totals.central.cloth, '本回合各区上解中央布');
    push('地方留存·钱', totals.localRetain.money, '州县留存日常用度');
    push('胥吏私分', totals.skimmed.money, '腐败漏损');
    push('路途损耗·钱', totals.lostTransit.money, '漕运/陆运损耗');
  }

  // ═══ 活跃天灾 → 受灾区税基折减（治"灾不削税基"+复活死字段 _disasterEconomyReduce）═══
  // 单一生产者：每回合(collect 开头)按 GM.activeDisasters 的 region 写各 division 的 _disasterEconomyReduce(清-设·无灾即清·防陈旧泄漏)。
  // 两消费方各取：computeTaxAmount(权威 cascade·加进 disasterPenalty) + sumEconomyBase(兜底/聚合·已 *=(1-reduce))·不同收入路径不双扣。
  function _disasterReduceFields(cat, severity) {
    var sv = String(severity == null ? '' : severity).toLowerCase();
    var sevF = (/severe|严重|major|大|extreme|catastroph/.test(sv)) ? 0.35 : (/minor|light|轻|small|小/.test(sv) ? 0.1 : 0.2); // 默认 moderate 0.2(小系数)
    var c = String(cat || '').toLowerCase();
    var farm = 0, commerce = 0;
    if (/(旱|drought)/.test(c)) farm = sevF;
    else if (/(蝗|locust)/.test(c)) farm = sevF;
    else if (/(水|洪|flood)/.test(c)) { farm = sevF; commerce = sevF * 0.5; }
    else if (/(瘟|疫|plague)/.test(c)) { farm = sevF * 0.7; commerce = sevF * 0.5; }
    else if (/(震|quake|earthquake)/.test(c)) { farm = sevF * 0.6; commerce = sevF * 0.6; }
    else { farm = sevF * 0.5; }
    return { farmland: farm, commerceVolume: commerce };
  }
  function _divMatchesDisasterRegion(div, parent, region) {
    if (!region) return false;
    var rg = String(region).trim();
    if (!rg) return false;
    var cands = [div && div.name, div && div.id, div && div.regionName, div && div.province, parent && parent.name, parent && parent.id];
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i]; if (c == null) continue; c = String(c).trim(); if (!c) continue;
      if (c === rg) return true;
      if (rg.length >= 2 && (c.indexOf(rg) >= 0 || rg.indexOf(c) >= 0)) return true; // 省名子串(陕西 ↔ 陕西布政司)·≥2字防单字误配
    }
    return false;
  }
  function applyDisasterEconomyReduction(G) {
    G = getGame(G);
    if (!G || !G.adminHierarchy) return 0;
    var disasters = Array.isArray(G.activeDisasters) ? G.activeDisasters : [];
    var dlist = [];
    for (var k = 0; k < disasters.length; k++) {
      var d = disasters[k]; if (!d) continue;
      dlist.push({ region: d.region, fields: _disasterReduceFields(d.category || d.type, d.severity), type: d.type || d.category, severity: d.severity });
    }
    var affected = 0;
    walkAdminDivisions(G, function(div, parent) {
      if (!div) return;
      if (!dlist.length) { if (div._disasterEconomyReduce) div._disasterEconomyReduce = null; return; } // 无灾 → 清(防陈旧泄漏)
      var farm = 0, comm = 0, hit = false, matched = null;
      for (var i = 0; i < dlist.length; i++) {
        if (_divMatchesDisasterRegion(div, parent, dlist[i].region)) { hit = true; farm = Math.max(farm, dlist[i].fields.farmland); comm = Math.max(comm, dlist[i].fields.commerceVolume); if (!matched) matched = dlist[i]; }
      }
      if (hit) {
        div._disasterEconomyReduce = { farmland: Math.min(0.6, farm), commerceVolume: Math.min(0.6, comm) };
        affected++;
        // P1-B4·天灾 push disasterRecord(让面板「在灾实录」显近期灾异·同回合同类去重·限近 8 条)
        if (matched) {
          if (!div.economyBase) div.economyBase = {};
          if (!Array.isArray(div.economyBase.disasterRecord)) div.economyBase.disasterRecord = [];
          var _drec = div.economyBase.disasterRecord, _exists = false;
          for (var _ri = 0; _ri < _drec.length; _ri++) { if (_drec[_ri] && _drec[_ri].startTurn === G.turn && _drec[_ri].type === matched.type) { _exists = true; break; } }
          if (!_exists) { _drec.push({ type: matched.type, severity: matched.severity, startTurn: G.turn }); if (_drec.length > 8) div.economyBase.disasterRecord = _drec.slice(-8); }
        }
      }
      else if (div._disasterEconomyReduce) { div._disasterEconomyReduce = null; } // 此区已无灾 → 清
    }, { leafOnly: false });
    return affected;
  }

  function _captureFiscalTransaction(G, keys) {
    var out = {};
    (keys || []).forEach(function(key) {
      out[key] = {
        exists: Object.prototype.hasOwnProperty.call(G, key),
        value: Object.prototype.hasOwnProperty.call(G, key)
          ? ((typeof global.deepClone === 'function') ? global.deepClone(G[key]) : JSON.parse(JSON.stringify(G[key])))
          : undefined
      };
    });
    return out;
  }

  function _restoreFiscalTransaction(G, snapshot) {
    Object.keys(snapshot || {}).forEach(function(key) {
      if (!snapshot[key].exists) { try { delete G[key]; } catch (_) {} } // arch-ok fiscal transaction restores its declared ledger keys
      else G[key] = snapshot[key].value; // arch-ok fiscal transaction restores its declared ledger keys
    });
  }

  function cascadeCollect(opts) {
    var G = getGame(opts && opts.game);
    if (global.TM && global.TM.NativeFiscal && global.TM.NativeFiscal.enabled(G)) return global.TM.NativeFiscal.tick(G, opts, 'public');
    if (G && unifiedAccounting(G, opts && opts.faction)) return collectUnifiedRevenue(opts);
    if (!G || !G.adminHierarchy) return { ok: false, reason: 'no adminHierarchy' };
    // 回合幂等(2026-07-04 审查定罪)：征税埋在 sc1 体内·推演失败重试整段重跑=同回合双征。
    // 非 force 且本回合已成功结算即跳过。幂等标记必须和账簿同一提交点；
    // 过去在开头置位会令中途异常永久漏征。
    if (!(opts && opts.force) && G._lastCascadeTaxTurn != null && G._lastCascadeTaxTurn === (G.turn || 0)) {
      return { ok: false, skipped: 'already-collected-this-turn' };
    }
    var _cascadeTxn = _captureFiscalTransaction(G, ['adminHierarchy','guoku','turnChanges','_lastCascadeTaxTurn','_lastCascadeSummary','_lastCascadeTurn']);
    try {
    applyDisasterEconomyReduction(G); // 每回合刷新受灾区税基折减(清-设·幂等)·须在 per-division 征税前

    opts = opts || {};
    var fc = getFiscalConfig(G);
    var lossOnce = _lossOnceModel(fc);
    var taxes = normalizeTaxListForCascade(G, fc, { occupationAtSplit: lossOnce });
    var ledgers = ensureGuoku(G);
    resetTurnLedger(ledgers.money, false);
    resetTurnLedger(ledgers.grain, false);
    resetTurnLedger(ledgers.cloth, false);
    reconcileLedgerScalar(ledgers.money, G.guoku.money, G.guoku.balance);
    reconcileLedgerScalar(ledgers.grain, G.guoku.grain, null);
    reconcileLedgerScalar(ledgers.cloth, G.guoku.cloth, null);

    var turnDays = getTurnDays(opts, G);
    var turnFrac = Math.max(0.01, Math.min(1, turnDays / 365));
    var ctx = {
      game:G, fiscalConfig:fc,
      centralLocalRules: fc.centralLocalRules || DEFAULT_ALLOCATION,
      logisticsLoss: fc.logisticsLoss != null ? safeNumber(fc.logisticsLoss, DEFAULT_LOGISTICS_LOSS) : DEFAULT_LOGISTICS_LOSS,
      turnDays: turnDays,
      turnFracOfYear: turnFrac,
      collectionLossAtSplit: lossOnce,
      monthlyLevy: opts
    };

    // 2026-08 玩家剧本事故根治：剧本未 authored 任何税制（无 taxList/taxes/customTaxes → DEFAULT_TAXES 兜底）时，
    // DEFAULT_TAXES×economyBase 对架空/压缩尺度数据会算出≈0 伪收入、并抹掉作者 fiscalDetail 静态账（国库月入全灭）。
    // 此时各区以作者 fiscalDetail.remittedToCenter(年额)折回合为中央钱入（cascadeDivision 内落地）。authored 税制剧本 = 旧行为零变更。
    ctx.preferStaticRemit = !(Array.isArray(fc.taxList) && fc.taxList.length)
      && !(Array.isArray(fc.taxes) && fc.taxes.length)
      && !(Array.isArray(fc.customTaxes) && fc.customTaxes.length);

    var totals = {
      central: { money: 0, grain: 0, cloth: 0 },
      localRetain: { money: 0, grain: 0, cloth: 0 },
      skimmed: { money: 0, grain: 0, cloth: 0 },
      lostTransit: { money: 0, grain: 0, cloth: 0 },
      divisionCount: 0,
      contribByCategory: {}
    };

    if(typeof opts.nativeLandLevy==='function'&&global.TM?.Clock?.nativeTaxAssessmentStart?.(G,opts)!=null)
      ctx.nativeLandLevy=function(){try{opts.nativeLandLevy.apply(null,arguments);}catch(_){ /* An observer must not alter levy. */ }};
    walkAdminDivisions(G, function(div) {
      cascadeDivision(div, taxes, ctx, ledgers, totals, G);
      if (opts && typeof opts._faultInjector === 'function') opts._faultInjector('division', div, totals);
    }, { faction: opts.faction || 'player', leafOnly: true });

    aggregateParentFiscal(G);
    syncAccountScalars(G.guoku, ledgers);
    G.guoku.turnIncome = G.guoku.turnTaxMoney = Math.round(totals.central.money); // turnTaxMoney：本期实征正税入帑廪（turnIncome 其后还会被户籍折损、月结改写），皇权征收效率按它算
    G.guoku.turnGrainIncome = Math.round(totals.central.grain);
    G.guoku.turnClothIncome = Math.round(totals.central.cloth);
    G.guoku.turnDays = turnDays;
    G.guoku.monthlyIncome = Math.round(totals.central.money * (30 / Math.max(1, turnDays)));
    G.guoku.monthlyGrainIncome = Math.round(totals.central.grain * (30 / Math.max(1, turnDays)));
    G.guoku.monthlyClothIncome = Math.round(totals.central.cloth * (30 / Math.max(1, turnDays)));
    G.guoku.annualIncome = turnFrac > 0 ? Math.round(totals.central.money / turnFrac) : 0;
    G.guoku.annualGrainIncome = turnFrac > 0 ? Math.round(totals.central.grain / turnFrac) : 0;
    G.guoku.annualClothIncome = turnFrac > 0 ? Math.round(totals.central.cloth / turnFrac) : 0;

    G.guoku.sources = {};
    var tagToLegacy = {
      tianfu: 'tianfu',
      tianfu_silver: 'tianfu',
      dingshui: 'dingshui',
      yongBu: 'qita',
      shangShui: 'shipaiShui',
      yanlizhuan: 'yanlizhuan',
      caoliang: 'caoliang',
      staticRemit: 'qita'
    };
    ['money', 'grain', 'cloth'].forEach(function(kind) {
      var led = ledgers[kind];
      Object.keys(led.sources || {}).forEach(function(tag) {
        var key = tagToLegacy[tag] || tag;
        G.guoku.sources[key] = safeNumber(G.guoku.sources[key], 0) + safeNumber(led.sources[tag], 0);
      });
    });

    G.guoku._sourceContributors = totals.contribByCategory || {};
    var customStats = {};
    var customMeta = {};
    taxes.forEach(function(tax) {
      if (tax._nominalRate == null && tax._nominalAmount == null && tax._occupationRate == null) return;
      var key = tax.sourceTag || tax.id;
      var turnAmount = 0;
      var contrib = totals.contribByCategory[key] || {};
      Object.keys(contrib).forEach(function(divName) { turnAmount += safeNumber(contrib[divName], 0); });
      customStats[key] = {
        name: tax.name || key,
        amount: turnFrac > 0 ? Math.round(turnAmount / turnFrac) : Math.round(turnAmount),
        turnAmount: Math.round(turnAmount),
        nominalRate: tax._nominalRate,
        nominalAmount: tax._nominalAmount,
        occupationRate: tax._occupationRate || 0
      };
      customMeta[key] = {
        name: tax.name || key,
        nominalRate: tax._nominalRate,
        nominalAmount: tax._nominalAmount,
        occupationRate: tax._occupationRate || 0,
        effectiveRate: tax.rate,
        formulaType: tax.base === 'arableLand' ? 'perMu' : (tax.base === 'ding' ? 'perDing' : (tax._nominalAmount != null ? 'flat' : 'other'))
      };
    });
    G.guoku._customTaxStats = customStats;
    G.guoku._customTaxMeta = customMeta;
    G._lastCascadeSummary = totals;
    G._lastCascadeTurn = G.turn || 0;
    pushCascadeTurnChanges(G, totals);
    G._lastCascadeTaxTurn = G.turn || 0;
    if (global.GuokuEngine && global.GuokuEngine.finishOpeningFiscal) global.GuokuEngine.finishOpeningFiscal(G);
    return { ok: true, totals: totals };
    } catch (e) {
      _restoreFiscalTransaction(G, _cascadeTxn);
      throw e;
    }
  }

  function cascadeTick(ctx) {
    try { return cascadeCollect(ctx); } catch (e) {
      if (global.TM && global.TM.errors && global.TM.errors.capture) global.TM.errors.capture(e, 'CascadeTax.tick');
      else if (typeof console !== 'undefined' && console.error) console.error('[CascadeTax.tick]', e);
      return { ok: false, error: e && e.message || String(e) };
    }
  }

  function sumEconomyBase(field, opts) {
    opts = opts || {};
    var G = getGame();
    if (!G || !G.adminHierarchy) return 0;
    var total = 0;
    walkAdminDivisions(G, function(div) {
      // readOnly：预估只读账，默认值补在副本上，不动地块本身
      var d = opts.readOnly ? Object.assign({}, div, {tags:Object.assign({}, div.tags), economyBase:Object.assign({}, div.economyBase)}) : div;
      var eb = _ensureEconomyBase(d);
      var value = safeNumber(eb && eb[field], 0);
      if (opts.requireTag && (!d.tags || !d.tags[opts.requireTag])) value = 0;
      var reduce = safeNumber(div._disasterEconomyReduce && div._disasterEconomyReduce[field], 0);
      if (reduce > 0) value *= Math.max(0, 1 - reduce);
      total += value;
    }, { faction: opts.faction || null, leafOnly: true }); // 父级 economyBase 可存下属合计，产量只计叶子。
    return total;
  }

  function getDivEconomy(divId, field) {
    var found = null;
    walkAdminDivisions(getGame(), function(div) {
      if (found) return;
      if (div.id === divId || div.name === divId || div.code === divId) found = div;
    }, { leafOnly: false });
    if (!found) return 0;
    var eb = _ensureEconomyBase(found);
    return safeNumber(eb && eb[field], 0);
  }

  function getTopContributors(category, topN) {
    var G = getGame();
    if (!G || !G.guoku || !G.guoku._sourceContributors) return [];
    var map = G.guoku._sourceContributors[category] || {};
    var rows = Object.keys(map).map(function(name) {
      return { name: name, amount: safeNumber(map[name], 0) };
    });
    rows.sort(function(a, b) { return b.amount - a.amount; });
    var total = rows.reduce(function(sum, row) { return sum + row.amount; }, 0);
    rows.forEach(function(row) { row.pct = total > 0 ? row.amount / total * 100 : 0; });
    return rows.slice(0, topN || 5);
  }

  function triggerSurvey(divIdOrName) {
    var found = null;
    walkAdminDivisions(getGame(), function(div) {
      if (found) return;
      if (div.id === divIdOrName || div.name === divIdOrName || div.code === divIdOrName) found = div;
    }, { leafOnly: false });
    if (!found) return false;
    found._surveyTrigger = true;
    return true;
  }

  // P-VWF·2026-05-29·确定性升本势力各 division 的 compliance（cascade 真读·splitCascadeAmount qiyunNet=qiyunGross×compliance）
  // 复用 walkAdminDivisions 正确遍历·delta 由对账层给（AI 力度 或 粗保底）·此处只夹安全护栏·返回生效 division 数
  function _officeScopeFilter(scope) {
    if (!scope || (!scope.regionId && !scope.regionName)) return function() { return true; };
    var matches = [], allowed = [];
    walkAdminDivisions(getGame(), function(div) {
      if (scope.regionId ? String(div.id) === String(scope.regionId) : div.name === scope.regionName) matches.push(div);
    });
    // A broken ID or an ambiguous place name never widens the operation to the realm.
    if (matches.length === 1) (function add(div) {
      if (allowed.indexOf(div) >= 0) return;
      allowed.push(div); childArrays(div).forEach(function(children) { children.forEach(add); });
    })(matches[0]);
    return function(div) { return allowed.indexOf(div) >= 0; };
  }
  function adjustPlayerCompliance(faction, delta, clampMin, clampMax, scope) {
    var d = Number(delta) || 0;
    if (!d) return 0;
    var lo = typeof clampMin === 'number' ? clampMin : 0.1;
    var hi = typeof clampMax === 'number' ? clampMax : 1;
    var inScope = _officeScopeFilter(scope);
    var n = 0;
    walkAdminDivisions(getGame(), function(div, parent, fac) {
      if (faction && fac && fac !== faction) return;
      if (div && inScope(div) && div.fiscal && typeof div.fiscal.compliance === 'number') {
        div.fiscal.compliance = Math.max(lo, Math.min(hi, div.fiscal.compliance + d));
        n++;
      }
    }, { faction: faction || undefined });
    return n;
  }

  // P-DZ·2026-05-29·确定性降本势力各 division 的 corruption（cascade corrPenalty 真读·computeTaxAmount → 中央实收；且 aggregateRegionsToVariables 把它聚合成 subDepts.provincial.true → 实征率面板）
  // delta 由对账层给（AI 力度 或 粗保底·负值=降浊度）·此处只夹安全护栏·返回生效 division 数
  function adjustPlayerDivisionCorruption(faction, delta, clampMin, clampMax, scope) {
    var d = Number(delta) || 0;
    if (!d) return 0;
    var lo = typeof clampMin === 'number' ? clampMin : 0;
    var hi = typeof clampMax === 'number' ? clampMax : 100;
    var inScope = _officeScopeFilter(scope);
    var n = 0;
    walkAdminDivisions(getGame(), function(div, parent, fac) {
      if (faction && fac && fac !== faction) return;
      if (div && inScope(div) && typeof div.corruption === 'number') {
        div.corruption = Math.max(lo, Math.min(hi, div.corruption + d));
        n++;
      }
    }, { faction: faction || undefined });
    return n;
  }

  // P-VWF·对本势力每个 division 触发清丈（triggerSurvey 现成·按 landsAnnexed 查回隐田）·返回触发数
  function triggerPlayerSurvey(faction) {
    var n = 0;
    walkAdminDivisions(getGame(), function(div, parent, fac) {
      if (faction && fac && fac !== faction) return;
      var id = div && (div.id || div.name || div.code);
      if (id && triggerSurvey(id)) n++;
    }, { faction: faction || undefined });
    return n;
  }

  function getSalaryConfig(G) {
    var fc = getFiscalConfig(G);
    var cfg = {};
    if (fc.fixedExpense) copyFields(cfg, fc.fixedExpense);
    if (G && G.fiscal && G.fiscal.fixedExpense) copyFields(cfg, G.fiscal.fixedExpense);
    return cfg;
  }

  function salaryTable(cfg) {
    var table = {};
    copyFields(table, DEFAULT_RANK_SALARY);
    if (cfg && cfg.salaryMonthlyPerRank) copyFields(table, cfg.salaryMonthlyPerRank);
    return table;
  }

  function salaryUnit(cfg) {
    var note = String((cfg && cfg.salaryNote) || '');
    if (/[石米]|月米石|米石/.test(note)) return 'grain_stone';
    if (/[贯文]/.test(note)) return 'coin';
    return 'silver';
  }

  // S1·俸禄认人开关(默认关)。原 calcSalary 只认「编制×虚拟在岗率」·换谁来当、冗员超编对国库零差别。
  //   开 → 实有人数超编制虚拟在岗时按实有计俸(冗官有财政代价)。关 → 零回归。
  //   启用：P.conf.officeSalaryHeadcountEnabled = true（或 P.ai.同名）。
  function _salaryHeadcountOn() {
    var P = global.P || {};
    return !!((P.conf && P.conf.officeSalaryHeadcountEnabled) || (P.ai && P.ai.officeSalaryHeadcountEnabled));
  }
  // 职位实有人数(跨新旧双模型：actualHolders 已具象 优先·否则 holder + additionalHolders)
  function _salaryActualBodies(pos) {
    if (!pos) return 0;
    var ah = Array.isArray(pos.actualHolders)
      ? pos.actualHolders.filter(function (h) { return h && h.name && h.generated !== false; }).length : 0;
    if (ah > 0) return ah;
    var n = (pos.holder && pos.holder !== '空缺' && pos.holder !== '(空缺)') ? 1 : 0;
    if (Array.isArray(pos.additionalHolders)) n += pos.additionalHolders.filter(Boolean).length;
    return n;
  }

  function calcSalary(ctx) {
    var G = getGame(ctx&&ctx.game);
    if (global.TM && global.TM.NativeFiscal && global.TM.NativeFiscal.enabled(G)) { var nq = global.TM.NativeFiscal.quote(G, ctx); return { total:nq.salary, byDept:nq._salaryByDept }; }
    if(unifiedAccounting(G,ctx&&ctx.faction)){
      var b=previewBudget(ctx),s=global.FiscalStatement.fixedSummary(b),byDept={};
      b.expenses.items.filter(function(r){return r.funding==='central'&&(r.category==='salary'||r.category==='administration');}).forEach(function(r){byDept[r.name]=safeNumber(byDept[r.name],0)+r.amounts.money;});
      return {total:s.salary,byDept:byDept,unit:b.period.unit.money,turnDays:b.period.days};
    }
    var cfg = getSalaryConfig(G);
    var turnDays = getTurnDays(ctx, G);
    if (cfg.salaryAnnualOverride) {
      var ov = cfg.salaryAnnualOverride;
      var yf = turnDays / 365;
      return {
        total: {
          money: safeNumber(ov.money, 0) * yf,
          grain: safeNumber(ov.grain, 0) * yf,
          cloth: safeNumber(ov.cloth, 0) * yf
        },
        byDept: { override: safeNumber(ov.money, 0) * yf },
        unit: 'annual_override'
      };
    }

    var table = salaryTable(cfg);
    var unit = salaryUnit(cfg);
    var grainRatio = cfg.salaryGrainRatio != null ? safeNumber(cfg.salaryGrainRatio, 0.3) : 0.3;
    var stoneToSilver = cfg.salaryStoneToSilver != null ? safeNumber(cfg.salaryStoneToSilver, 0.6) : 0.6;
    var turnFracMonth = turnDays / 30;
    var virtualFillRate = cfg.virtualFillRate != null ? safeNumber(cfg.virtualFillRate, 0.6) : 0.6;
    var total = { money: 0, grain: 0, cloth: 0 };
    var byDept = {};

    function walkOffice(nodes, path) {
      (nodes || []).forEach(function(node) {
        if (!node) return;
        var dept = (path ? path + '·' : '') + (node.name || '');
        (node.positions || []).forEach(function(pos) {
          if (!pos) return;
          var hasHolder = !!(pos.holder && pos.holder !== '空缺' && pos.holder !== '(空缺)');
          var established = safeNumber(pos.establishedCount, 1);
          var heads = hasHolder ? Math.max(1, Math.floor(established * virtualFillRate)) : 0;
          if (!hasHolder && established > 5) heads = Math.floor(established * virtualFillRate * 0.5);
          // S1·俸禄认人(flag 默认关)：实有人数超过编制虚拟在岗(冗员超编) → 按实有计俸(冗官有财政代价)。
          //   关 → heads 不变=零回归；开且超编 → heads=实有。空缺/常编/缺员不变(只惩超编·缺员不另省)。
          if (_salaryHeadcountOn()) {
            var _bodies = _salaryActualBodies(pos);
            if (_bodies > heads) heads = _bodies;
          }
          if (heads <= 0) return;
          var monthly = pos.salary != null ? safeNumber(pos.salary, 0)
            : (pos.perPersonSalary != null ? safeNumber(pos.perPersonSalary, 0)
              : safeNumber(table[pos.rank], DEFAULT_UNRANKED_SALARY));
          var amount = monthly * turnFracMonth * heads;
          if (pos.salaryKind && total[pos.salaryKind] != null) total[pos.salaryKind] += amount;
          else if (unit === 'grain_stone') {
            total.grain += amount * grainRatio;
            total.money += amount * (1 - grainRatio) * stoneToSilver;
          } else {
            total.money += amount;
          }
          byDept[dept] = safeNumber(byDept[dept], 0) + amount;
        });
        if (node.subs) walkOffice(node.subs, dept);
        if (node.children) walkOffice(node.children, dept);
      });
    }
    walkOffice((G && G.officeTree) || [], '');
    return { total: total, byDept: byDept, unit: unit };
  }

  function calcRoyalStipend(ctx) {
    var G = getGame();
    if (global.TM && global.TM.NativeFiscal && global.TM.NativeFiscal.enabled(G)) return {total:{money:0,grain:0,cloth:0},members:0,arrears:0,native:true};
    var fc = getFiscalConfig(G);
    var rcp = (fc.neicangRules && fc.neicangRules.royalClanPressure)
      || (G && G.neitang && G.neitang.neicangRules && G.neitang.neicangRules.royalClanPressure)
      || (G && G.fiscal && G.fiscal.royalClanPressure)
      || null;
    if (!rcp || !rcp.enabled) return { total: { money: 0, grain: 0, cloth: 0 }, members: 0, arrears: 0 };
    var annualStone = safeNumber(rcp.annualStipendPaid, 0) * 10000;
    var turnFrac = getTurnDays(ctx, G) / 365;
    var stoneThis = annualStone * turnFrac;
    var cfg = getSalaryConfig(G);
    var grainRatio = cfg.royalGrainRatio != null ? safeNumber(cfg.royalGrainRatio, 0.5) : 0.5;
    var stoneToSilver = cfg.salaryStoneToSilver != null ? safeNumber(cfg.salaryStoneToSilver, 0.6) : 0.6;
    // 演义旋钮（粮赤字②·E.B 拍 P-FUV）：宗禄（明末宗藩这座大山）折粮按难度松绑——标准/硬核/默认维持满压保真(×1.0)、只叙事档松。
    //   硬核/标准让玩家在真实宗藩+军饷重压下治国；叙事/演义档给宗禄减半、不至于一上来被宗禄压垮。系数·可调。
    var _diff = String((global.P && global.P.conf && global.P.conf.difficulty) || '').toLowerCase();
    var _royalMult = /narrative|叙事|简单|演义/.test(_diff) ? 0.5 : 1.0;   // 仅叙事 0.5·标准/硬核/默认满压保真（P-FUV）
    // 剧本写明宗禄出存留（paidFrom:'存留'，11-11）：明代王府禄米由所在布政司存留支给，不入太仓岁出（《明史·食货志》载嘉靖四十一年
    //   林润疏：山西存留百五十二万石而宗禄三百十二万石，河南存留八十四万三千石而宗禄百九十二万石）。太仓这里记零；
    //   剧本给了各布政司份额（byRegion，11-12）的，fixedCollect 经 tm-fiscal-local-expense.js 从各司存留扣、不够记欠禄；没给的照旧不扣。
    if (rcp.paidFrom === '存留') return { total: { money: 0, grain: 0, cloth: 0 }, members: safeNumber(rcp.totalClanMembers, 0), arrears: safeNumber(rcp.cumulativeArrears, 0), paidFrom: '存留',
      byRegion: Array.isArray(rcp.byRegion) && rcp.byRegion.length ? rcp.byRegion : null, annualStone: annualStone, grainRatio: grainRatio, stoneToSilver: stoneToSilver, mult: _royalMult };
    stoneThis *= _royalMult;
    return {
      total: {
        money: stoneThis * (1 - grainRatio) * stoneToSilver,
        grain: stoneThis * grainRatio,
        cloth: 0
      },
      members: safeNumber(rcp.totalClanMembers, 0),
      arrears: safeNumber(rcp.cumulativeArrears, 0)
    };
  }

  function getArmies(G) {
    if (G && Array.isArray(G.armies)) return G.armies;
    if (G && G.military && Array.isArray(G.military.initialTroops)) return G.military.initialTroops;
    if (G && G.military && Array.isArray(G.military.armies)) return G.military.armies;
    if (global.P && global.P.military && Array.isArray(global.P.military.initialTroops)) return global.P.military.initialTroops;
    return [];
  }

  function calcArmyPay(ctx) {
    var G = getGame();
    if (global.TM && global.TM.NativeFiscal && global.TM.NativeFiscal.enabled(G)) { var nq = global.TM.NativeFiscal.quote(G, ctx); return { total:nq.army, byArmy:nq._armyByArmy }; }
    var cfg = getSalaryConfig(G);
    var turnDays = getTurnDays(ctx, G);
    // 演义旋钮（P-FUV·军饷半）：军饷按难度松绑·比宗禄轻（军饷是国防核心·连着欠饷/哗变机制）。标准/硬核/默认满压·只叙事 0.7。可调。
    var _diffA = String((global.P && global.P.conf && global.P.conf.difficulty) || '').toLowerCase();
    var _armyMult = /narrative|叙事|简单|演义/.test(_diffA) ? 0.7 : 1.0;   // 仅叙事 0.7·标准/硬核/默认满压（P-FUV）
    if (cfg.armyAnnualOverride) {
      var ov = cfg.armyAnnualOverride;
      var yf = turnDays / 365;
      return {
        total: {
          money: safeNumber(ov.money, 0) * yf * _armyMult,
          grain: safeNumber(ov.grain, 0) * yf * _armyMult,
          cloth: safeNumber(ov.cloth, 0) * yf * _armyMult
        },
        byArmy: { override: { money: safeNumber(ov.money, 0) * yf * _armyMult, soldiers: safeNumber(ov.soldiers, 0) } }
      };
    }
    var pay = {};
    copyFields(pay, DEFAULT_ARMY_PAY);
    if (cfg.armyMonthlyPay) copyFields(pay, cfg.armyMonthlyPay);
    var turnFracMonth = turnDays / 30;
    var total = { money: 0, grain: 0, cloth: 0 };
    var byArmy = {};
    var items = [], localItems = [], feastItems = [], perArmy = false;
    // 根治(2026-06·绍宋财政):军饷只结算玩家势力自己的军·非本势力军不上玩家国库账。
    //   旧 bug:此处遍历 getArmies(全势力 initialTroops) 一律从玩家国库发饷=玩家替金军/群盗买单。
    //   修:按 army.faction 匹配玩家势力名(与 _playerFactionNameForArmy/_isPlayerOwnedArmy 同源)。
    //   向后兼容——无 faction 标记的军(旧剧本如天启)仍计入·行为不变·不回归。
    var _P0 = global.P || {};
    var _pfn = String((_P0.playerInfo && _P0.playerInfo.factionName) || _P0.playerFaction
      || (G && Array.isArray(G.chars) ? ((G.chars.find(function(x){ return x && x.isPlayer; }) || {}).faction || '') : '')).trim();
    getArmies(G).forEach(function(army) {
      if (!army || army.destroyed) return;
      var _af = String(army.faction || army.owner || '').trim();
      if (_pfn && _af && _af !== _pfn && !army._edictBuilt) return;   // 非玩家势力军·不上玩家国库账
      // 写明出饷户头（army.funding）的军（11-11）：屯军自给（selfSupplied）不由太仓开支；地方出的那一份（localShare）不进太仓；
      //   太仓那一份按户头（account：辽饷、年例、京营……）出账，短发的按军记欠（见 _payArmiesByAccount）。没写的军照旧全由太仓出。
      var funding = army.funding && typeof army.funding === 'object' ? army.funding : null;
      if (funding) perArmy = true;
      if (funding && funding.selfSupplied) return;
      var localShare = funding ? Math.max(0, Math.min(1, safeNumber(funding.localShare, 0))) : 0, centralShare = 1 - localShare;
      var soldiers = safeNumber(army.soldiers, safeNumber(army.strength, safeNumber(army.size, 0)));
      if (soldiers <= 0) return;
      // 依例犒设（11-14）：写了 funding.feast 的军，到期另由太仓发（tm-fiscal-army-pay.js _payArmyFeasts），同军饷一样认玩家军、乘演义旋钮
      if (funding && funding.feast && typeof funding.feast === 'object') feastItems.push({ armyId: army.id, name: army.name || army.id || '军', soldiers: soldiers, everyDays: safeNumber(funding.feast.everyDays, 0), perSoldier: safeNumber(funding.feast.perSoldier, 0) * _armyMult });
      var moneyPay = army.monthlyMoneyPayPerSoldier != null ? safeNumber(army.monthlyMoneyPayPerSoldier, pay.money) : pay.money;
      var grainPay = army.monthlyGrainPayPerSoldier != null ? safeNumber(army.monthlyGrainPayPerSoldier, pay.grain) : pay.grain;
      var clothPay = army.monthlyClothPayPerSoldier != null ? safeNumber(army.monthlyClothPayPerSoldier, pay.cloth) : pay.cloth;
      // 地方出的那一份（11-13）不进太仓，交存留开支从剧本写明的承付之路扣（tm-fiscal-local-expense.js payArmiesFromRetained；没写的照旧不扣）
      if (localShare > 0) localItems.push({ army: army, armyId: army.id, name: army.name || army.id || '军', localShare: localShare, money: soldiers * moneyPay * turnFracMonth * localShare * _armyMult, grain: soldiers * grainPay * turnFracMonth * localShare * _armyMult, cloth: soldiers * clothPay * turnFracMonth * localShare * _armyMult });
      if (centralShare <= 0) return;
      var item = {
        money: soldiers * moneyPay * turnFracMonth * centralShare,
        grain: soldiers * grainPay * turnFracMonth * centralShare,
        cloth: soldiers * clothPay * turnFracMonth * centralShare,
        soldiers: soldiers
      };
      items.push({ armyId: army.id, name: army.name || army.id || '军', account: funding && funding.account ? String(funding.account) : '', money: item.money * _armyMult, grain: item.grain * _armyMult, cloth: item.cloth * _armyMult });
      total.money += item.money;
      total.grain += item.grain;
      total.cloth += item.cloth;
      byArmy[army.name || army.id || '军'] = item;
    });
    total.money *= _armyMult; total.grain *= _armyMult; total.cloth *= _armyMult;   // 演义旋钮·军饷松绑（P-FUV·硬核 ×1 不动）
    return { total: total, byArmy: byArmy, items: items, localItems: localItems, feastItems: feastItems, perArmy: perArmy };
  }

  function calcImperialExpense(ctx) {
    var G = getGame();
    if (global.TM && global.TM.NativeFiscal && global.TM.NativeFiscal.enabled(G)) return {total:{money:0,grain:0,cloth:0},royalCount:0,scale:0,native:true};
    var cfg = getSalaryConfig(G);
    var base = {};
    copyFields(base, DEFAULT_IMPERIAL_MONTHLY);
    if (cfg.imperialMonthly) copyFields(base, cfg.imperialMonthly);
    var scale = 1;
    if (G && G.huangwei && typeof G.huangwei.index === 'number') scale = 0.7 + G.huangwei.index / 100 * 0.6;
    var royalCount = 0;
    if (G && Array.isArray(G.chars)) {
      G.chars.forEach(function(ch) {
        if (ch && ch.alive !== false && (ch.isRoyal || ch.royalRelation === 'emperor_family' || (Array.isArray(ch.tags) && ch.tags.indexOf('皇室') >= 0))) royalCount += 1;
      });
    }
    if (royalCount > 10) scale *= 1 + (royalCount - 10) * 0.02;
    var turnFracMonth = getTurnDays(ctx, G) / 30;
    return {
      total: {
        money: safeNumber(base.money, 0) * scale * turnFracMonth,
        grain: safeNumber(base.grain, 0) * scale * turnFracMonth,
        cloth: safeNumber(base.cloth, 0) * scale * turnFracMonth
      },
      scale: scale,
      royalCount: royalCount
    };
  }

  function fixedPreview(ctx) {
    var ng = getGame(ctx && ctx.game);
    if (global.TM && global.TM.NativeFiscal && global.TM.NativeFiscal.enabled(ng)) return global.TM.NativeFiscal.quote(ng, ctx);
    if (unifiedAccounting(getGame(ctx && ctx.game), ctx && ctx.faction)) {
      var b=previewBudget(ctx),e=b.expenses;
      return Object.assign(global.FiscalStatement.fixedSummary(b),{budget:b});
    }
    var salary = calcSalary(ctx);
    var royal = calcRoyalStipend(ctx);
    var army = calcArmyPay(ctx);
    var imperial = calcImperialExpense(ctx);
    return {
      salary: salary.total,
      royal: royal.total,
      army: army.total,
      imperial: imperial.total,
      totalMoney: safeNumber(salary.total.money, 0) + safeNumber(royal.total.money, 0) + safeNumber(army.total.money, 0) + safeNumber(imperial.total.money, 0),
      totalGrain: safeNumber(salary.total.grain, 0) + safeNumber(royal.total.grain, 0) + safeNumber(army.total.grain, 0) + safeNumber(imperial.total.grain, 0),
      totalCloth: safeNumber(salary.total.cloth, 0) + safeNumber(royal.total.cloth, 0) + safeNumber(army.total.cloth, 0) + safeNumber(imperial.total.cloth, 0),
      _salaryByDept: salary.byDept,
      _royalMembers: royal.members,
      _royalArrears: royal.arrears,
      _armyByArmy: army.byArmy,
      _imperialScale: imperial.scale,
      _royalCount: imperial.royalCount
    };
  }

  // 军饷按户头出账三件（各军按户头同比例发、短发按军记欠、专款户头先由指定税入支给）拆在 tm-fiscal-army-pay.js（11-12·第二十八拆·origin-first bucket）：
  //   本片装载时把那边要用的账本工具放进 bucket TM.__fiscalParts；那边紧随本片装载，捕获后回填，下面两个转发到 fixedCollect 调用时才去取。
  global.TM = global.TM || {};
  var _fiscalParts = global.TM.__fiscalParts = global.TM.__fiscalParts || {};
  _fiscalParts.deductFromLedger = deductFromLedger;
  _fiscalParts.safeNumber = safeNumber;
  _fiscalParts.fiscalRound = fiscalRound;
  function _payArmiesByAccount() { return _fiscalParts.payArmiesByAccount.apply(this, arguments); }
  function _payEarmarkedArmies() { return _fiscalParts.payEarmarkedArmies.apply(this, arguments); }

  function fixedCollect(ctx) {
    var G = getGame(ctx && ctx.game);
    if (global.TM && global.TM.NativeFiscal && global.TM.NativeFiscal.enabled(G)) return global.TM.NativeFiscal.collect(G, ctx);
    if (G && unifiedAccounting(G, ctx && ctx.faction)) return collectUnifiedExpense(ctx);
    if (!G) return { ok: false, reason: 'no GM' };
    // 回合幂等(同 cascadeCollect)：重试不双扣俸饷·成功旗标 _lastFixedExpenseTurn 在尾部既有
    if (!(ctx && ctx.force) && G._lastFixedExpenseTurn != null && G._lastFixedExpenseTurn === (G.turn || 0)) {
      return { ok: false, skipped: 'already-collected-this-turn' };
    }
    var _fixedTxn = _captureFiscalTransaction(G, ['guoku','neitang','_lastFixedExpense','_lastFixedExpenseTurn','_armyFeast']);
    try {
    var guokuLedgers = ensureGuoku(G);
    var neitangLedgers = ensureNeitang(G);
    // 内帑本期账从这里起算（帑廪在 cascadeCollect 起算）；不复位，宫廷会一期期累加
    resetTurnLedger(neitangLedgers.money, false);
    resetTurnLedger(neitangLedgers.grain, false);
    resetTurnLedger(neitangLedgers.cloth, false);
    reconcileLedgerScalar(guokuLedgers.money, G.guoku.money, G.guoku.balance);
    reconcileLedgerScalar(guokuLedgers.grain, G.guoku.grain, null);
    reconcileLedgerScalar(guokuLedgers.cloth, G.guoku.cloth, null);
    reconcileLedgerScalar(neitangLedgers.money, G.neitang.money, G.neitang.balance);
    reconcileLedgerScalar(neitangLedgers.grain, G.neitang.grain, null);
    reconcileLedgerScalar(neitangLedgers.cloth, G.neitang.cloth, null);

    var salary = calcSalary(ctx);
    var royal = calcRoyalStipend(ctx);
    var army = calcArmyPay(ctx);
    var imperial = calcImperialExpense(ctx);
    // 专款户头先发（在俸禄之前，见 _payEarmarkedArmies）
    var earmarked = army.perArmy ? _payEarmarkedArmies(G, guokuLedgers, army.items || [], getSalaryConfig(G).earmarkedArmyAccounts) : null;

    var salaryDed = {
      money: deductFromLedger(guokuLedgers.money, salary.total.money, '俸禄'),
      grain: deductFromLedger(guokuLedgers.grain, salary.total.grain, '俸禄'),
      cloth: deductFromLedger(guokuLedgers.cloth, salary.total.cloth, '俸禄')
    };
    var royalDed = {
      money: deductFromLedger(guokuLedgers.money, royal.total.money, '宗禄'),
      grain: deductFromLedger(guokuLedgers.grain, royal.total.grain, '宗禄'),
      cloth: deductFromLedger(guokuLedgers.cloth, royal.total.cloth, '宗禄')
    };
    var armyDed = army.perArmy ? _payArmiesByAccount(G, guokuLedgers, earmarked ? earmarked.rest : (army.items || [])) : {
      money: deductFromLedger(guokuLedgers.money, army.total.money, '军饷'),
      grain: deductFromLedger(guokuLedgers.grain, army.total.grain, '军饷'),
      cloth: deductFromLedger(guokuLedgers.cloth, army.total.cloth, '军饷')
    };
    if (earmarked) armyDed.money = { deducted: armyDed.money.deducted + earmarked.deducted, deficit: armyDed.money.deficit + earmarked.deficit };
    // 依例犒设（11-14）：军饷之后，到期的由太仓发，不够的按军记欠（tm-fiscal-army-pay.js；状态随本事务快照回滚）
    var feastDed = army.feastItems && army.feastItems.length && _fiscalParts.payArmyFeasts ? _fiscalParts.payArmyFeasts(G, guokuLedgers, army.feastItems, getTurnDays(ctx, G)) : null;
    var imperialDed = {
      money: deductFromLedger(neitangLedgers.money, imperial.total.money, '宫廷'),
      grain: deductFromLedger(neitangLedgers.grain, imperial.total.grain, '宫廷'),
      cloth: deductFromLedger(neitangLedgers.cloth, imperial.total.cloth, '宫廷')
    };
    if (ctx && typeof ctx._faultInjector === 'function') ctx._faultInjector('after-deductions', { salary: salaryDed, royal: royalDed, army: armyDed, imperial: imperialDed });

    ['money', 'grain', 'cloth'].forEach(function(kind) {
      var shortfall = safeNumber(imperialDed[kind].deficit, 0);
      if (shortfall <= 0) return;
      var gLed = guokuLedgers[kind];
      var nLed = neitangLedgers[kind];
      var r = deductFromLedger(gLed, shortfall, '户部补内帑');
      if (r.deducted > 0 && nLed) {
        nLed.deficit = Math.max(0, safeNumber(nLed.deficit, 0) - r.deducted);
        if (nLed.sinks && nLed.sinks['宫廷_欠']) nLed.sinks['宫廷_欠'] = Math.max(0, nLed.sinks['宫廷_欠'] - r.deducted); if (global.FiscalStatement && global.FiscalStatement.repayDeficits) global.FiscalStatement.repayDeficits(nLed, r.deducted, {excludeManual:true}); // 户部补上的，明细一起减
      }
    });

    syncAccountScalars(G.guoku, guokuLedgers);
    syncAccountScalars(G.neitang, neitangLedgers);
    var turnExpense = {
      salary: salary.total,
      royal: royal.total,
      army: army.total,
      imperial: imperial.total,
      totalMoney: safeNumber(salary.total.money, 0) + safeNumber(royal.total.money, 0) + safeNumber(army.total.money, 0) + safeNumber(imperial.total.money, 0),
      totalGrain: safeNumber(salary.total.grain, 0) + safeNumber(royal.total.grain, 0) + safeNumber(army.total.grain, 0) + safeNumber(imperial.total.grain, 0),
      totalCloth: safeNumber(salary.total.cloth, 0) + safeNumber(royal.total.cloth, 0) + safeNumber(army.total.cloth, 0) + safeNumber(imperial.total.cloth, 0),
      turnDays: getTurnDays(ctx, G),
      feast: feastDed
    };
    // 宫廷扣在内帑，帑廪的本期支出不含它
    var guokuMoneyOut = turnExpense.totalMoney - safeNumber(imperial.total.money, 0);
    G.guoku.turnExpense = Math.round(guokuMoneyOut);
    G.guoku.turnGrainExpense = Math.round(turnExpense.totalGrain - safeNumber(imperial.total.grain, 0));
    G.guoku.turnClothExpense = Math.round(turnExpense.totalCloth - safeNumber(imperial.total.cloth, 0));
    var turnFrac30 = Math.max(1, getTurnDays(ctx, G)) / 30;
    G.guoku.monthlyExpense = Math.round(guokuMoneyOut / turnFrac30);
    G.guoku.annualExpense = Math.round(guokuMoneyOut * (365 / Math.max(1, getTurnDays(ctx, G))));
    // 宗禄出存留（11-12）：剧本给了各布政司份额的，从各司存留扣，不够的记欠禄（tm-fiscal-local-expense.js；同一回合只扣一次）
    if (royal.paidFrom === '存留' && royal.byRegion && _fiscalParts.payRoyalFromRetained) turnExpense.royalRetained = _fiscalParts.payRoyalFromRetained(G, royal, getTurnDays(ctx, G));
    // 本路军饷出存留（11-13）：写明 localShare 的军，地方那一份从剧本写明的承付之路（funding.regionId / regionIds）存留扣，不够的按军记欠；
    //   没写承付之路的（旧档的军）照旧不扣；同一回合只扣一次
    if (army.localItems && army.localItems.length && _fiscalParts.payArmiesFromRetained) turnExpense.armyRetained = _fiscalParts.payArmiesFromRetained(G, army.localItems, getTurnDays(ctx, G));
    G._lastFixedExpense = turnExpense;
    G._lastFixedExpenseTurn = G.turn || 0;
    if (global.TM.MilitaryArrears && global.TM.MilitaryArrears.syncVariables) global.TM.MilitaryArrears.syncVariables(G);
    if (global.GuokuEngine && global.GuokuEngine.finishOpeningFiscal) global.GuokuEngine.finishOpeningFiscal(G);
    return {
      ok: true,
      salary: salary,
      royal: royal,
      army: army,
      imperial: imperial,
      deducted: { salary: salaryDed, royal: royalDed, army: armyDed, imperial: imperialDed },
      turnExpense: turnExpense
    };
    } catch (e) {
      _restoreFiscalTransaction(G, _fixedTxn);
      throw e;
    }
  }

  // 从国库确定性支出·走 ledger（扣 stock + 回写标量·面板即时反映）。amounts:{money,grain,cloth}。
  //   供"建军招募开销/补饷"等复用——AI 定额、此处落账，绝不让花费飘在叙事里；国库不足则尽扣并记欠（deficit）。
  function spendFromGuoku(amounts, sinkTag, gameRef) {
    var G = getGame(gameRef);
    if (!G) return { ok: false, reason: 'no GM' };
    amounts = amounts || {};
    var L = ensureGuoku(G);
    reconcileLedgerScalar(L.money, G.guoku.money, G.guoku.balance);
    reconcileLedgerScalar(L.grain, G.guoku.grain, null);
    reconcileLedgerScalar(L.cloth, G.guoku.cloth, null);
    var out = {};
    ['money', 'grain', 'cloth'].forEach(function(kind) {
      var amt = safeNumber(amounts[kind], 0);
      out[kind] = (amt > 0) ? deductFromLedger(L[kind], amt, sinkTag || '支出') : { deducted: 0, deficit: 0 };
    });
    syncAccountScalars(G.guoku, L);
    return { ok: true, deducted: out };
  }

  // 皇威漏损是已发生的钱项减损，不是待审批支出、应付欠款或旧差额对账。
  // 只从本来一致的实账记本期这一笔。旧无账／三值矛盾或另有原生账户合同的局，
  // 保留其原路径，不以显示值补造以前的流水，也不把粮布一起重算。
  function bookAuthorityLeakage(G, turn, assessed) {
    if (G !== global.GM || !Number.isSafeInteger(turn) || turn !== G?.turn || turn < 1 ||
        !Number.isSafeInteger(assessed) || assessed <= 0 || global.TM?.NativeFiscal?.enabled?.(G)) return null;
    var account = G.guoku, money = account?.ledgers?.money, previous = account?._authorityLeakageReceipt;
    if (previous?.turn === turn) {
      if (Number.isSafeInteger(previous.assessed) && previous.assessed > 0 && Number.isFinite(previous.posted) &&
          previous.posted >= 0 && previous.posted <= previous.assessed) return previous;
      throw new Error('原皇威漏损回执不完整，不重复记账');
    }
    var before = money?.stock, tag = '皇威漏损', floor = -9e9, statement = global.FiscalStatement;
    if (!Number.isFinite(before) || before < floor || account.money !== before || account.balance !== before ||
        !Number.isFinite(money.thisTurnOut) || !money.sinks || typeof money.sinks !== 'object' || Array.isArray(money.sinks) ||
        money.sinks[tag] != null && !Number.isFinite(money.sinks[tag]) || !statement?.recordFlow) return null;
    var after = Math.max(floor, before - assessed), posted = Math.min(assessed, before - floor);
    var snapshot = _captureFiscalTransaction(G, ['guoku']);
    try {
      if (posted > 0) {
        money.stock = after;
        money.thisTurnOut += posted;
        money.sinks[tag] = (money.sinks[tag] || 0) + posted;
        if (Number.isFinite(money.available)) money.available = Math.max(0, money.available - posted);
        statement.recordFlow(money, 'central', 'out', tag, 'authority-leakage', tag, posted);
        account.money = account.balance = after;
      }
      var receipt = { turn: turn, assessed: assessed, posted: posted };
      account._authorityLeakageReceipt = receipt;
      return receipt;
    } catch (error) {
      _restoreFiscalTransaction(G, snapshot);
      throw error;
    }
  }

  function _readFiniteNonNegativeAmount(value, field) {
    if (value == null || value === '') return { ok: true, value: 0 };
    var parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return { ok: false, code: 'invalid-fiscal-amount', field: field, value: value };
    }
    return { ok: true, value: parsed };
  }

  // 固定支出入口：先验证全部资源和余额，再一次性落账。资金不足时不发生“有多少扣多少”。
  function trySpendFromGuoku(spec) {
    spec = spec || {};
    var G = getGame(spec.gameRef);
    if (!G) return { ok: false, code: 'no-game-state' };
    var requested = spec.amounts || {};
    var normalized = {};
    var kinds = ['money', 'grain', 'cloth'];
    for (var i = 0; i < kinds.length; i++) {
      var parsed = _readFiniteNonNegativeAmount(requested[kinds[i]], 'amounts.' + kinds[i]);
      if (!parsed.ok) return parsed;
      normalized[kinds[i]] = parsed.value;
    }

    var snapshot = _captureFiscalTransaction(G, ['guoku']);
    try {
      var L = ensureGuoku(G);
      reconcileLedgerScalar(L.money, G.guoku.money, G.guoku.balance);
      reconcileLedgerScalar(L.grain, G.guoku.grain, null);
      reconcileLedgerScalar(L.cloth, G.guoku.cloth, null);
      var available = {
        money: safeNumber(L.money.stock, 0),
        grain: safeNumber(L.grain.stock, 0),
        cloth: safeNumber(L.cloth.stock, 0)
      };
      if (spec.requireFullAmount !== false) {
        for (var a = 0; a < kinds.length; a++) {
          var kind = kinds[a];
          if (available[kind] < normalized[kind]) {
            _restoreFiscalTransaction(G, snapshot);
            return {
              ok: false,
              code: 'insufficient-guoku-' + kind,
              resource: kind,
              required: normalized[kind],
              available: available[kind]
            };
          }
        }
      }

      var deducted = {};
      var deficits = {};
      for (var d = 0; d < kinds.length; d++) {
        var resource = kinds[d];
        var result = normalized[resource] > 0
          ? deductFromLedger(L[resource], normalized[resource], spec.sinkTag || '支出')
          : { deducted: 0, deficit: 0 };
        deducted[resource] = result.deducted;
        deficits[resource] = result.deficit;
      }
      if (typeof spec._faultInjector === 'function') spec._faultInjector('after-deduct', G, deducted);
      syncAccountScalars(G.guoku, L);
      if (typeof spec._faultInjector === 'function') spec._faultInjector('after-sync', G, deducted);
      return { ok: true, deducted: deducted, deficits: deficits };
    } catch (error) {
      _restoreFiscalTransaction(G, snapshot);
      return {
        ok: false,
        code: 'guoku-spend-transaction-failed',
        error: error && error.message ? error.message : String(error)
      };
    }
  }

  function _ensureRegionTransferAudit(regionFiscal) {
    if (!regionFiscal.ledgerAudit || typeof regionFiscal.ledgerAudit !== 'object') regionFiscal.ledgerAudit = {};
    if (!regionFiscal.ledgerAudit.money || typeof regionFiscal.ledgerAudit.money !== 'object') {
      regionFiscal.ledgerAudit.money = { thisTurnIn: 0, thisTurnOut: 0, sources: {}, sinks: {}, history: [] };
    }
    var audit = regionFiscal.ledgerAudit.money;
    if (!Number.isFinite(Number(audit.thisTurnIn))) audit.thisTurnIn = 0;
    if (!Number.isFinite(Number(audit.thisTurnOut))) audit.thisTurnOut = 0;
    if (!audit.sources || typeof audit.sources !== 'object') audit.sources = {};
    if (!audit.sinks || typeof audit.sinks !== 'object') audit.sinks = {};
    if (!Array.isArray(audit.history)) audit.history = [];
    return audit;
  }

  function _restoreObjectInPlace(target, snapshot) {
    Object.keys(target || {}).forEach(function(key) {
      if (!Object.prototype.hasOwnProperty.call(snapshot || {}, key)) delete target[key];
    });
    Object.keys(snapshot || {}).forEach(function(key) {
      target[key] = snapshot[key];
    });
  }

  // 地方留存 → 中央国库原子转账。地方仍保留旧式 numeric ledger，审计明细另存 ledgerAudit。
  function transferRegionToGuokuAtomic(spec) {
    spec = spec || {};
    var G = getGame(spec.gameRef);
    if (!G) return { ok: false, code: 'no-game-state' };
    var regionId = String(spec.regionId || '').trim();
    if (!regionId) return { ok: false, code: 'region-id-required' };
    var amountResult = _readFiniteNonNegativeAmount(spec.amount, 'amount');
    if (!amountResult.ok) return amountResult;
    if (!G.fiscal || !G.fiscal.regions || !G.fiscal.regions[regionId]) {
      return { ok: false, code: 'region-fiscal-not-found', regionId: regionId };
    }
    var rf = G.fiscal.regions[regionId];
    if (!rf.ledgers || typeof rf.ledgers !== 'object') {
      return { ok: false, code: 'region-ledger-missing', regionId: regionId };
    }
    var availableResult = _readFiniteNonNegativeAmount(rf.ledgers.money, 'region.' + regionId + '.ledgers.money');
    if (!availableResult.ok) return availableResult;

    var requested = amountResult.value;
    var actual = Math.min(requested, availableResult.value);
    if (requested === 0) {
      return { ok: true, changed: false, requested: 0, actual: 0, actualAmount: 0, limitedBySource: false };
    }

    var guokuSnapshot = _captureFiscalTransaction(G, ['guoku']);
    var regionSnapshot = clone(rf);
    var sourceTag = spec.sourceTag || '地方上解';
    try {
      rf.ledgers.money = availableResult.value - actual;
      var audit = _ensureRegionTransferAudit(rf);
      audit.thisTurnOut = safeNumber(audit.thisTurnOut, 0) + actual;
      audit.sinks[sourceTag] = safeNumber(audit.sinks[sourceTag], 0) + actual;
      audit.history.push({
        turn: Number(G.turn || 0),
        direction: 'to-guoku',
        amount: actual,
        tag: sourceTag
      });
      if (audit.history.length > 60) audit.history.splice(0, audit.history.length - 60);
      if (rf.annualReport && typeof rf.annualReport === 'object') {
        rf.annualReport.remitted = safeNumber(rf.annualReport.remitted, 0) + actual;
      }
      if (typeof spec._faultInjector === 'function') spec._faultInjector('after-region-deduct', G, rf);

      var credit = addToGuoku({ money: actual }, sourceTag, G);
      if (!credit || credit.ok !== true) throw new Error('guoku credit failed');
      if (typeof spec._faultInjector === 'function') spec._faultInjector('after-guoku-credit', G, rf);
      return {
        ok: true,
        changed: actual > 0,
        requested: requested,
        actual: actual,
        actualAmount: actual,
        limitedBySource: actual < requested,
        deducted: { money: actual },
        credited: { money: actual }
      };
    } catch (error) {
      _restoreFiscalTransaction(G, guokuSnapshot);
      _restoreObjectInPlace(rf, regionSnapshot);
      return {
        ok: false,
        code: 'region-guoku-transfer-failed',
        regionId: regionId,
        error: error && error.message ? error.message : String(error)
      };
    }
  }

  // 入账（#25·外交收贡/赔款/互市之利等 → 国库）·镜像 spendFromGuoku·走 ledger.stock + thisTurnIn + sources + 同步 balance/money
  function addToGuoku(amounts, sourceTag, gameRef) {
    var G = getGame(gameRef);
    if (!G) return { ok: false, reason: 'no GM' };
    amounts = amounts || {};
    var L = ensureGuoku(G);
    reconcileLedgerScalar(L.money, G.guoku.money, G.guoku.balance);
    reconcileLedgerScalar(L.grain, G.guoku.grain, null);
    reconcileLedgerScalar(L.cloth, G.guoku.cloth, null);
    ['money', 'grain', 'cloth'].forEach(function(kind) {
      var amt = safeNumber(amounts[kind], 0);
      if (amt > 0) {
        var led = L[kind];
        led.stock = (Number(led.stock) || 0) + amt;
        led.thisTurnIn = (Number(led.thisTurnIn) || 0) + amt;
        if (!led.sources) led.sources = {};
        led.sources[sourceTag || '入账'] = (Number(led.sources[sourceTag || '入账']) || 0) + amt;
      }
    });
    syncAccountScalars(G.guoku, L);
    return { ok: true };
  }

  // ── 内帑对称写口（2026-07-04 守卫v3收口）────────────────────────────────
  // 此前八处外部金流散写 GM.neitang.balance/money（赐金/科举补贴/宫廷俸禄/侵吞/追赃/抄没/归公/调度）
  // =内帑侧「两本账」病灶：neitang ledger 不知情·monthlySettle 对账漂移。语义与国库口一致：尽扣记欠·同步标量镜像。
  function spendFromNeitang(amounts, sinkTag) {
    var G = getGame();
    if (!G) return { ok: false, reason: 'no GM' };
    amounts = amounts || {};
    var L = ensureNeitang(G);
    reconcileLedgerScalar(L.money, G.neitang.money, G.neitang.balance);
    reconcileLedgerScalar(L.grain, G.neitang.grain, null);
    reconcileLedgerScalar(L.cloth, G.neitang.cloth, null);
    var out = {};
    ['money', 'grain', 'cloth'].forEach(function(kind) {
      var amt = safeNumber(amounts[kind], 0);
      out[kind] = (amt > 0) ? deductFromLedger(L[kind], amt, sinkTag || '内帑支出') : { deducted: 0, deficit: 0 };
    });
    syncAccountScalars(G.neitang, L);
    return { ok: true, deducted: out };
  }

  function addToNeitang(amounts, sourceTag) {
    var G = getGame();
    if (!G) return { ok: false, reason: 'no GM' };
    amounts = amounts || {};
    var L = ensureNeitang(G);
    reconcileLedgerScalar(L.money, G.neitang.money, G.neitang.balance);
    reconcileLedgerScalar(L.grain, G.neitang.grain, null);
    reconcileLedgerScalar(L.cloth, G.neitang.cloth, null);
    ['money', 'grain', 'cloth'].forEach(function(kind) {
      var amt = safeNumber(amounts[kind], 0);
      if (amt > 0) {
        var led = L[kind];
        led.stock = (Number(led.stock) || 0) + amt;
        led.thisTurnIn = (Number(led.thisTurnIn) || 0) + amt;
        if (!led.sources) led.sources = {};
        led.sources[sourceTag || '入账'] = (Number(led.sources[sourceTag || '入账']) || 0) + amt;
      }
    });
    syncAccountScalars(G.neitang, L);
    return { ok: true };
  }

  // Symmetric all-or-nothing credit; transaction rollback remains inside the treasury owner.
  function tryAddToGuoku(spec) {
    spec=spec||{};var G=getGame(spec.gameRef);
    if(!G)return {ok:false,code:'no-game-state'};
    var normalized={},kinds=['money','grain','cloth'];
    for(var i=0;i<kinds.length;i++){
      var k=kinds[i],parsed=_readFiniteNonNegativeAmount((spec.amounts||{})[k],'amounts.'+k);
      if(!parsed.ok)return parsed;normalized[k]=parsed.value;
    }
    var snapshot=_captureFiscalTransaction(G,['guoku']);
    try{
      var result=addToGuoku(normalized,spec.sourceTag||'议定交付',G);
      if(!result||!result.ok)throw Error('treasury-credit-failed');
      if(typeof spec._faultInjector==='function')spec._faultInjector('after-credit',G);
      return {ok:true,added:normalized};
    }catch(error){_restoreFiscalTransaction(G,snapshot);return {ok:false,code:'treasury-credit-failed',error:error.message||String(error)};}
  }

  function fixedTick(ctx) {
    try { return fixedCollect(ctx); } catch (e) {
      if (global.TM && global.TM.errors && global.TM.errors.capture) global.TM.errors.capture(e, 'FixedExpense.tick');
      else if (typeof console !== 'undefined' && console.error) console.error('[FixedExpense.tick]', e);
      return { ok: false, error: e && e.message || String(e) };
    }
  }

  // ── ③ 运行时·玩家在游戏中改税制(通用·惠及所有剧本) ──────────────────────
  //   reform: {op:'rate'|'add'|'remove', taxId, rate?, tax?}
  //   写回 GM.fiscalConfig.taxList(getFiscalConfig 合并时覆盖剧本原表)→CascadeTax 下回合用新表重算。
  //   民心后果:加重民负→民心降·减负→升(税率变化×100·系数可调)。玩家诏令/税制面板调此。
  function applyPlayerTaxReform(reform) {
    var G = getGame();
    if (!G || !reform || !reform.op) return { ok: false, reason: 'no_game_or_reform' };
    var fc = getFiscalConfig(G);
    var src = (Array.isArray(fc.taxList) && (fc.taxList.length || unifiedAccounting(G,'player'))) ? fc.taxList
            : ((Array.isArray(fc.taxes) && fc.taxes.length) ? fc.taxes : DEFAULT_TAXES);
    var tl = src.map(function(t){ return clone(t); });
    function findIdx(id){ var i; for (i = 0; i < tl.length; i++) if (tl[i].id === id) return i; for (i = 0; i < tl.length; i++) if (tl[i].sourceTag === id || tl[i].name === id) return i; return -1; }
    var change = null, burdenDelta = 0;
    if (reform.op === 'rate') {
      var i = findIdx(reform.taxId); if (i < 0) return { ok: false, reason: 'tax_not_found' };
      var oldR = safeNumber(tl[i].rate, 0), newR = Math.max(0, Math.min(unifiedAccounting(G,'player')?1000000:1, safeNumber(reform.rate, oldR)));
      burdenDelta = newR - oldR; tl[i].rate = newR;
      change = { op: 'rate', id: tl[i].id, name: tl[i].name, oldRate: oldR, newRate: newR };
    } else if (reform.op === 'remove') {
      var ri = findIdx(reform.taxId); if (ri < 0) return { ok: false, reason: 'tax_not_found' };
      burdenDelta = -safeNumber(tl[ri].rate, 0); change = { op: 'remove', id: tl[ri].id, name: tl[ri].name }; tl.splice(ri, 1);
    } else if (reform.op === 'add') {
      if (!reform.tax || !reform.tax.id) return { ok: false, reason: 'bad_tax' };
      if (findIdx(reform.tax.id) >= 0) return { ok: false, reason: 'dup_id' };
      tl.push(clone(reform.tax)); burdenDelta = safeNumber(reform.tax.rate, 0);
      change = { op: 'add', id: reform.tax.id, name: reform.tax.name || reform.tax.id };
    } else { return { ok: false, reason: 'unknown_op:' + reform.op }; }
    if (!G.fiscalConfig) G.fiscalConfig = {};
    G.fiscalConfig.taxList = tl;   // 运行时覆盖·CascadeTax 下回合用新表
    if(unifiedAccounting(G,'player')){
      var payer=budgetFaction(G,'player');if(!payer.fiscalConfig)payer.fiscalConfig={};payer.fiscalConfig.taxList=clone(tl);
      if(change.op==='rate')ownedBudgetDivisions(G,payer).forEach(function(div){
        var fd=div.fiscalDetail||{},live=div.fiscal||{},override=Object.assign({},(fd.taxOverrides||{})[change.id]||{},(live.taxOverrides||{})[change.id]||{});
        if(override.rate==null)return;
        if(!div.fiscal)div.fiscal=Object.assign({},fd);
        if(!div.fiscal.taxOverrides)div.fiscal.taxOverrides={};
        override.rate=change.oldRate>0?safeNumber(override.rate,0)*change.newRate/change.oldRate:change.newRate;
        div.fiscal.taxOverrides[change.id]=override;
      });
    }
    var minxinDelta = -Math.round(burdenDelta * 100);
    if(unifiedAccounting(G,'player'))minxinDelta=change.op==='rate'?-Math.round(Math.max(-.5,Math.min(.5,burdenDelta/Math.max(.000001,change.oldRate)))*20):Math.max(-10,Math.min(10,minxinDelta));
    try { var mx = G.minxin; if (mx) {
      if (typeof mx.trueIndex === 'number') mx.trueIndex = Math.max(0, Math.min(100, mx.trueIndex + minxinDelta));
      if (typeof mx.index === 'number') mx.index = Math.max(0, Math.min(100, mx.index + minxinDelta));
    } } catch (_) {}
    G._fiscalDirty = true;
    G._lastTaxReform = { turn: G.turn || 0, change: change, minxinDelta: minxinDelta };
    return { ok: true, change: change, minxinDelta: minxinDelta, taxCount: tl.length };
  }

  function publicTreasuryCall(method, options) {
    var service=global.TM&&global.TM.PublicTreasury;
    if(!service||typeof service[method]!=='function')return {ok:false,known:false,reason:'public-treasury-service-missing'};
    return service[method](options||{});
  }

  var api = {
    taxPolicyCatalog: function(G){ return normalizeTaxListForCascade(getGame(G), getFiscalConfig(G)); },
    assessTax: computeTaxAmount,
    VERSION: 1,
    DEFAULT_TAXES: DEFAULT_TAXES,
    DEFAULT_ALLOCATION: DEFAULT_ALLOCATION,
    ATOMIC_TAX_TYPES_19: ATOMIC_TAX_TYPES_19,
    EXPENDITURE_EFFECTS_14: EXPENDITURE_EFFECTS_14,
    resolveDynasty: resolveDynasty,
    enableTaxesByDynasty: enableTaxesByDynasty, authorTaxSwitches: function(G) { return getFiscalConfig(G)._taxSwitches || {}; }, // 国库旧税表分支与征税过滤共用的分层作者开关（2026-10-17·复审 F9）
    _ensureRegionFiscal: _ensureRegionFiscal,
    splitTaxByAllocation: splitTaxByAllocation,
    executeLocalAction: executeLocalAction,
    createTransferOrderAtomic: createTransferOrderAtomic,
    _tickTransferOrders: _tickTransferOrders,
    init: init,
    tick: tick,
    triggerSurvey: triggerSurvey,
    adjustPlayerCompliance: adjustPlayerCompliance,
    adjustPlayerDivisionCorruption: adjustPlayerDivisionCorruption,
    triggerPlayerSurvey: triggerPlayerSurvey,
    spendFromGuoku: spendFromGuoku,
    bookAuthorityLeakage: bookAuthorityLeakage,
    trySpendFromGuoku: trySpendFromGuoku,
    addToGuoku: addToGuoku,
    tryAddToGuoku: tryAddToGuoku,
    transferRegionToGuokuAtomic: transferRegionToGuokuAtomic,
    spendFromNeitang: spendFromNeitang,
    addToNeitang: addToNeitang,
    applyPlayerTaxReform: applyPlayerTaxReform,
    initializePublicTreasuries:function(o){return publicTreasuryCall('initialize',o);},
    getAccountView:function(o){return publicTreasuryCall('getAccountView',o);},
    getFactionAccountRef:function(o){return publicTreasuryCall('getFactionAccountRef',o);},
    getCharacterPayroll:function(o){return publicTreasuryCall('getCharacterPayroll',o);},
    getCharacterSalaryReceipts:function(o){return publicTreasuryCall('getCharacterSalaryReceipts',o);},
    receivePrivateRecovery:function(o){return publicTreasuryCall('receivePrivateRecovery',o);},
    listAccountViews:function(o){return publicTreasuryCall('listAccountViews',o);},
    getConsolidatedView:function(o){return publicTreasuryCall('getConsolidatedView',o);},
    getCharacterPublicAccounts:function(o){return publicTreasuryCall('getCharacterPublicAccounts',o);},
    transferAccountResources:function(o){return publicTreasuryCall('transfer',o);},
    trySpendFromAccount:function(o){return publicTreasuryCall('spend',o);},
    recordLiability:function(o){return publicTreasuryCall('recordLiability',o);},
    repayLiability:function(o){return publicTreasuryCall('repayLiability',o);},
    getLiabilities:function(o){return publicTreasuryCall('getLiabilities',o);},
    officeTreasuryAssignmentChanged:function(o){return publicTreasuryCall('officeAssignmentChanged',o);},
    explicitCentralMoneyUnit:explicitCentralMoneyUnit,
    // S1·俸禄认人单测钩子
    calcSalary: calcSalary,
    readAccountStatement:function(o){return accountStatement(o,false);},
    readFiscalContext:function(o){
      var G=getGame(o&&o.game),g=accountStatement({game:G,account:G.guoku,scope:'central'},false),n=accountStatement({game:G,account:G.neitang,scope:'internal',budget:g.budget},false),S=global.FiscalStatement;
      var service=global.TM&&global.TM.PublicTreasury,known=!service||!service.isDeclared(G)||!!service.getFactionAccountRef({game:G,factionId:budgetFaction(G,'player').id,kind:'internal'});
      var out={guoku:S?S.contextAccount(g):g.account,neitang:known?(S?S.contextAccount(n):n.account):{known:false}};
      if(g.budget&&S){var recorded=G.guoku&&G.guoku.taxCollection,source=recorded||{period:g.budget.period,totals:g.budget.totals};out.guoku.taxCollection={flowBasis:recorded?'actual':'forecast',period:clone(source.period),governmentScope:'central-and-regional',resources:{}};['money','grain','cloth'].forEach(function(k){out.guoku.taxCollection.resources[k]=S.taxThree(source.totals,k);});}
      return out;
    },
    syncAccountStatement:function(o){return accountStatement(o,true);},
    _salaryActualBodies: _salaryActualBodies
  };

  global.FiscalEngine = global.FiscalEngine || {};
  Object.keys(api).forEach(function(key) {
    global.FiscalEngine[key] = api[key];
  });
  global.FiscalEngine.createTransferOrder = createTransferOrderAtomic;

  global.PhaseH = global.PhaseH || {};
  global.PhaseH.init = init;
  global.PhaseH.tick = tick;

  global.CascadeTax = {
    VERSION: 2,
    DEFAULT_TAXES: DEFAULT_TAXES,
    DEFAULT_ALLOCATION: DEFAULT_ALLOCATION,
    collect: cascadeCollect,
    previewBudget: previewBudget,
    previewRevenue: previewRevenue,
    fundingRegionIds: fundingRegionIds,
    applyBudgetSnapshot: applyBudgetSnapshot, readAdminDivisions: walkAdminDivisions,
    settleFactionBudget: settleFactionBudget,
    isUnified: unifiedAccounting,
    fiscalYearDays: fiscalYearDays,
    tick: cascadeTick,
    applyDisasterEconomyReduction: applyDisasterEconomyReduction,
    _ensureEconomyBase: _ensureEconomyBase,
    _settleLandFlow: _settleLandFlow,
    sumEconomyBase: sumEconomyBase,
    getDivEconomy: getDivEconomy,
    getTopContributors: getTopContributors,
    triggerSurvey: triggerSurvey,
    adjustPlayerCompliance: adjustPlayerCompliance,
    adjustPlayerDivisionCorruption: adjustPlayerDivisionCorruption,
    triggerPlayerSurvey: triggerPlayerSurvey
  };

  global.FixedExpense = {
    VERSION: 2,
    collect: fixedCollect,
    tick: fixedTick,
    preview: fixedPreview,
    armyMonthlyCost: armyMonthlyCost,
    characterPayrollItems: characterPayrollItems,
    DEFAULT_RANK_SALARY: DEFAULT_RANK_SALARY,
    DEFAULT_ARMY_PAY: DEFAULT_ARMY_PAY,
    DEFAULT_IMPERIAL_MONTHLY: DEFAULT_IMPERIAL_MONTHLY
  };

  // ─── R203 (P5-δ 2026-05-04·Claude)·dead code 删除 ───
  // 原有·global.TM.Economy.sum/getDiv/topContributors/triggerSurvey
  // 因·tm-namespaces.js 在本文件 load 之后用 R87 facade 重写 TM.Economy·
  //     这 4 处直写实际从未生效·无 live caller (grep 0 hit)·
  // 替代·tm-namespaces.js R203 段统一接·TM.Fiscal.cascade = window.CascadeTax·
  //       CascadeTax.sumEconomyBase / getDivEconomy / getTopContributors / triggerSurvey 透传
  //       并在 R203 加 TM.Economy.sum 等 alias·保 changelog 历史契约

})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
