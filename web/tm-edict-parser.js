// @ts-check
/// <reference path="types.d.ts" />
// ─────────────────────────────────────────────
// tm-edict-parser.js — 结构化政策动作的执行，动态机构的账
//
// 名字是旧的（写回包里按 EdictParser 找它），里头已经不认诏令了：诏令、奏疏、书信里写的是什么意思，
// 由裁判或模型读原文，用字段交回来；这里只照字段办，办不了就说为什么，不从文字里补地方、数目、动作。
// 原来照字眼分诏书类型、抓金额地名、转奏疏追问的那一套 12-31 删了，见规划稿第〇章。
//
//   §1 政策动作   货币 / 户口 / 央地财政 / 环境（模型回的 *_adjustments、*_actions）
//   §2 官制设立   executeOfficeCreation
//   §3 动态机构   设、废、试行、年度经费、给模型看的一段
//   §4 奏疏朱批   准了就是下了一道令，办得怎样由推演判
//   §5 历代典范诏（帮助页、编辑器里看的）
// ─────────────────────────────────────────────
(function(global) {
  'use strict';

  function _turnsForMonthsLocal(months) {
    return (typeof global.turnsForMonths === 'function') ? global.turnsForMonths(months) : months;
  }

  function _getMonthRatioLocal(ctx) {
    return (ctx && typeof ctx.monthRatio === 'number') ? ctx.monthRatio
      : ((typeof global._getDaysPerTurn === 'function') ? global._getDaysPerTurn() / 30 : 1);
  }

  function _clamp01(v) {
    v = Number(v);
    if (!isFinite(v)) return 0;
    return Math.max(0, Math.min(1, v));
  }

  function no(reason) { return { ok: false, reason: reason }; }
  function str(v) { return String(v == null ? '' : v).trim(); }

  // 流水：办了什么、成没成，一样一条
  function _log(key, row) {
    var G = global.GM;
    if (!Array.isArray(G[key])) G[key] = [];
    G[key].push(Object.assign({ turn: G.turn || 0 }, row));
    if (G[key].length > 80) G[key].splice(0, G[key].length - 80);
  }

  // ═══════════════════════════════════════════════════════════════════
  //  §1 政策动作
  // ═══════════════════════════════════════════════════════════════════

  // 地区：编号或名字对得上才算，省名简称走写回同一套去后缀的查法。写了却对不上，不猜
  var EVERYWHERE = ['天下', '全国', 'all', 'national'];
  function _region(params) {
    var G = global.GM, want = str(params.regionId || params.region), hits = new Map(), seen = new Set();
    if (!want || EVERYWHERE.indexOf(want) >= 0) return { all: true, id: '' };
    function put(id, name) { if (id != null && (String(id) === want || str(name) === want)) hits.set(String(id), str(name) || String(id)); }
    function visit(row) {
      if (!row || typeof row !== 'object' || seen.has(row)) return;
      seen.add(row);
      if (Array.isArray(row)) { row.forEach(visit); return; }
      if (row.id) put(row.id, row.name || row.title);
      ['divisions', 'children', 'subs'].forEach(function(key) { visit(row[key]); });
    }
    Object.keys(G.adminHierarchy || {}).forEach(function(key) { visit(G.adminHierarchy[key]); });
    Object.keys(G.regionMap || {}).forEach(function(key) { visit(G.regionMap[key]); });
    var fiscal = G.fiscal && G.fiscal.regions || {};
    Object.keys(fiscal).forEach(function(id) { put(id, fiscal[id] && (fiscal[id].name || fiscal[id].regionName)); });
    (Array.isArray(G.regions) ? G.regions : []).forEach(function(r) { if (r) put(r.id, r.name || r.title); });
    if (hits.size === 1) return { id: hits.keys().next().value, name: hits.values().next().value };
    if (hits.size > 1) return { error: '「' + want + '」不止一处，请写编号' };
    var paths = global.TM && global.TM.AIChange && global.TM.AIChange.PathUtils;
    var near = paths && typeof paths.findDivisionByNameFuzzy === 'function' ? paths.findDivisionByNameFuzzy(G, want) : null;
    return near && near.id ? { id: String(near.id), name: near.name || want } : { error: '没有「' + want + '」这个地方' };
  }
  function _amount(params) {
    var n = Number(params.amount);
    return Number.isFinite(n) && n > 0 && n <= 1000000000000 ? n : 0;
  }

  // ── 货币 ──
  function _paper(params) {
    var paper = global.GM.currency.paper, list = paper && Array.isArray(paper.issuances) ? paper.issuances : [];
    return list.find(function(p) {
      return p && p.state !== 'abolish' && (params.paperId ? p.id === params.paperId : str(params.paperName) && str(p.name) === str(params.paperName));
    }) || null;
  }
  var CURRENCY = {
    ban_private_mint: function() { global.CurrencyEngine.banPrivateMint(); return true; },
    issue_paper: function(p) {
      if (!_amount(p)) return no('发多少没写：amount');
      return global.CurrencyEngine.issuePaper({ id: p.paperId || 'edict_paper_' + (global.GM.turn || 0), name: str(p.paperName) || '纸币', originalAmount: _amount(p),
        reserveRatio: p.reserveRatio != null ? _clamp01(p.reserveRatio) : 0.3 });
    },
    abolish_paper: function(p) {
      var hit = _paper(p);
      if (!hit) return no('没有这种在用的纸钞，请写 paperName 或 paperId');
      global.CurrencyEngine.abolishPaper(hit.id);
      return true;
    },
    debase_coin: function(p) {
      var coins = global.GM.currency.coins || {};
      if (!coins[p.coinType]) return no('coinType 写 ' + Object.keys(coins).join(' / '));
      global.CurrencyEngine.debaseCoin(p.coinType, p.level != null ? _clamp01(p.level) : 0.1);
      return true;
    }
  };

  // ── 户口 ──
  var POPULATION = {
    recount: function(p, P) { P.meta = P.meta || {}; P.meta.lastRegistrationTurn = 0; return true; },
    purge_hidden: function(p, P) {
      var purged = Math.round((P.hiddenCount || 0) * 0.5), book = P.byLegalStatus && P.byLegalStatus.huangji;
      P.hiddenCount = Math.max(0, (P.hiddenCount || 0) - purged);
      if (book) book.households += purged;
      if (global.addEB) global.addEB('户籍', '清查隐户 ' + purged + ' 户');
      return true;
    },
    resettle_refugees: function(p, P) {
      var status = P.byLegalStatus || {}, away = status.taoohu || {}, n = Math.round((away.mouths || 0) * 0.3), book = status.huangji;
      if (!(n > 0)) return no('册上没有在逃的户口');
      away.mouths -= n;
      away.households = Math.max(0, (away.households || 0) - Math.round(n / 5));
      away.ding = Math.max(0, (away.ding || 0) - Math.round(n * 0.3));
      if (book) { book.mouths += n; book.households += Math.round(n / 5); book.ding += Math.round(n * 0.3); }
      P.fugitives = Math.max(0, (P.fugitives || 0) - n);
      if (global.addEB) global.addEB('招抚', '流民 ' + n + ' 口复业');
      if (typeof global.AuthorityComplete !== 'undefined') global.AuthorityComplete.triggerHuangweiEvent('benevolence');
      return true;
    },
    baojia_setup: function(p, P) {
      Object.keys(P.byRegion || {}).forEach(function(rid) {
        var r = P.byRegion[rid];
        r.baojiaUnits = Math.round(r.households / 10);
        r.lijiaUnits = Math.round(r.households / 110);
      });
      if (global.addEB) global.addEB('户籍', '全国编设保甲');
      return true;
    }
  };

  // ── 央地财政：地方必写 ──
  var CENTRAL_LOCAL = {
    transfer_to_region: function(p, at) {
      if (!_amount(p)) return no('拨多少没写：amount');
      if (!global.EconomyLinkage || typeof global.EconomyLinkage.createTransferOrder !== 'function') return no('调拨账本未加载，尚未扣款或创建调拨单');
      return global.EconomyLinkage.createTransferOrder({ fromAccount: p.fromAccount || 'guoku.money', toRegion: at.id, regionName: at.name, toAccount: p.toAccount || 'regional',
        amount: _amount(p), purpose: p.purpose || 'regional_support', durationMonths: p.durationMonths || 3 });
    },
    force_levy: function(p, at) {
      return _amount(p) ? global.EconomyGapFill.forceLevy(at.id, _amount(p), p.purpose || 'edict') : no('征多少没写：amount');
    },
    dispatch_censor: function(p, at) {
      return global.CentralLocalEngine.dispatchCensor({ targetRegion: at.id, cost: p.cost || 3000, inspector: '监察御史', type: 'touring' });
    },
    set_region_allocation: function(p, at) {
      var up = p.qiyunRatio != null ? _clamp01(p.qiyunRatio) : null, keep = p.cunliuRatio != null ? _clamp01(p.cunliuRatio) : null, perTax = {};
      if (up == null && keep == null) return no('起运、存留各几成没写：qiyunRatio、cunliuRatio');
      if (up == null) up = 1 - keep;
      if (keep == null) keep = 1 - up;
      ['land_grain', 'head_tax', 'salt', 'commerce'].forEach(function(k) { perTax[k] = { qiyun: up, cunliu: keep }; });
      return global.CentralLocalEngine.setRegionAllocation(at.id, { mode: 'qiyun_cunliu', perTax: perTax });
    }
  };

  // ── 环境：动作对应哪条政策；也可以直接写 policyId ──
  var ENV_ACTIONS = { ban_logging: 'jin_hu_kui', dredge: 'yi_he_shui', reclaim: 'tun_tian', fallow: 'fan_gu', open_waste: 'ken_huang' };

  var FIELDS = {
    currency_adjustments: { typeKey: 'currency_reform', names: CURRENCY, log: '_currencyPolicyActions', go: function(action, p) {
      return !CURRENCY[action] ? null : global.GM.currency ? CURRENCY[action](p) : no('没有钱法账');
    } },
    population_adjustments: { typeKey: 'huji_reform', names: POPULATION, log: '_populationPolicyActions', go: function(action, p) {
      return !POPULATION[action] ? null : global.GM.population ? POPULATION[action](p, global.GM.population) : no('没有户口账');
    } },
    central_local_actions: { typeKey: 'central_local_finance', names: CENTRAL_LOCAL, log: '_centralLocalPolicyActions', go: function(action, p) {
      if (!CENTRAL_LOCAL[action]) return null;
      var at = _region(p);
      return at.error || at.all ? no(at.error || '哪个地方没写：region') : CENTRAL_LOCAL[action](p, at);
    } },
    environment_actions: { typeKey: 'environment_policy', names: ENV_ACTIONS, log: '_envPolicyActions', go: function(action, p) {
      var policy = p.policyId || ENV_ACTIONS[action] || action, at = _region(p), E = global.EnvCapacityEngine;
      if (!E.ENV_POLICIES.some(function(x) { return x.id === policy; })) return null;
      return at.error ? no(at.error) : E.enactPolicy(policy, at.id || undefined);
    } }
  };

  /**
   * 照模型回的一条结构化动作办。text 只记进流水，不看它写了什么
   * @param {string} text @param {any} params 归一过的参数（action、region、amount…） @param {any} ctx {field, raw}
   */
  function tryExecute(text, params, ctx) {
    var kind = ctx && Object.prototype.hasOwnProperty.call(FIELDS, ctx.field) && FIELDS[ctx.field], p = params || {}, action = str(p.action).toLowerCase(), out, ok;
    if (!kind || !global.GM) return { ok: false, pathway: 'invalid', reason: '只办结构化的政策动作，不从文字里认' };
    var raw = ctx.raw || {};
    if (!p.regionId && !p.region) p = Object.assign({}, p, { region: raw.regionName || raw.target || raw.province });
    try { out = kind.go(action, p); }
    catch (e) {
      try { global.TM.errors.capture(e, '政策动作 ' + ctx.field); } catch (_) {}
      out = no('办的时候出错：' + (e && e.message || e));
    }
    if (out === null) out = no('不认得动作「' + (action || '空') + '」，写 ' + Object.keys(kind.names).join(' / '));
    ok = !!out && !(typeof out === 'object' && (out.ok === false || out.success === false));
    var reason = ok ? '' : str(out && (out.reason || out.code)) || '没有办成';
    _log(kind.log, { action: action, ok: ok, regionId: p.regionId || p.region || '', amount: Number(p.amount) || 0, reason: reason, text: str(text).slice(0, 120) });
    return { ok: ok, pathway: 'direct', reason: reason, classification: { typeKey: kind.typeKey }, executionResult: out };
  }

  // ═══════════════════════════════════════════════════════════════════
  //  §2 官制设立
  // ═══════════════════════════════════════════════════════════════════

  function _executeOfficeCreation(changes, params) {
    params = params || {};
    var G = global.GM, creation = global.TM && global.TM.OfficeCreation;
    if (!G || !creation || typeof global.applyReformToTree !== 'function') return { ok: false, reason: '官制创建入口未加载，未施行' };
    var checked = creation.preflight(G.officeTree, changes);
    if (!checked.ok) { if (global.addEB) global.addEB('官制未施行', checked.summary); return { ok: false, reason: checked.summary }; }
    var pending = false, applied = 0, results = [];
    changes.forEach(function (row) {
      var reform = creation.normalize(row), plan = creation.prepare(G.officeTree, reform);
      var adjudication = typeof global.officeFlagOn === 'function' && global.officeFlagOn('officeReformAdjudicationEnabled');
      if (adjudication) {
        var queued = global.enqueuePendingReform(G, reform, G.turn || 0);
        pending = true; results.push({ pending: true, dept: reform.newDept || reform.dept, queued: !!queued });
        if (global.addEB) global.addEB('官制拟议', '设立之议已入拟制，待廷议裁定：' + (reform.newDept || reform.dept) + (reform.position ? '／' + reform.position : ''));
        return;
      }
      if (!plan.ok) { results.push({ ok: false, reason: plan.summary }); return; }
      if (plan.unchanged) { results.push({ unchanged: true, dept: reform.dept }); if (global.addEB) global.addEB('官制核对', '官制已在册，无须重复设立：' + plan.path.join('／')); return; }
      if (plan.postOnly || plan.existing) {
        var direct = global.applyReformToTree(G, reform); results.push(direct); if (direct.applied) applied++;
        if (global.addEB) global.addEB(direct.applied ? '官制改革' : '官制未施行', direct.summary);
        return;
      }
      var existing = _findDynamicInstitutionByName(reform.newDept || reform.dept);
      if (existing && existing._officeTreeLinked && existing._officeTreeNodeId !== plan.node.id) existing = null;
      if (existing) {
        var linked = global.applyReformToTree(G, reform);
        if (linked.applied) { existing._officeTreeNodeId = linked.nodeId; existing._officeTreeLinked = true; applied++; }
        results.push(linked); return;
      }
      var inst = registerDynamicInstitution({ name: reform.newDept || reform.dept, rank: params.rank || reform.newRank || 5,
        duties: params.duties || reform.reason || '', subordinateTo: reform.newDept ? reform.dept : null,
        region: params.region || 'central', staffSize: params.staffSize || 20,
        annualBudget: params.annualBudget != null ? params.annualBudget : 50000, fundingSource: params.fundingSource || 'guoku.central',
        createdBy: params.createdBy || 'edict', officeReform: reform });
      results.push(inst); if (inst && inst._officeTreeLinked) applied++;
    });
    var failure = results.find(function (r) { return r && (r.ok === false || (r.applied === false && !r.unchanged)); });
    return { ok: !failure, pending: pending, applied: applied, results: results, reason: failure && (failure.reason || failure.summary) || '' };
  }

  function _findDynamicInstitutionByName(name) {
    var G = global.GM || {};
    var list = Array.isArray(G.dynamicInstitutions) ? G.dynamicInstitutions : [];
    name = String(name || '').trim();
    if (!name) return null;
    return list.find(function(inst) {
      return inst && inst.stage !== 'abolished' && String(inst.name || '') === name;
    }) || null;
  }
  // ═══════════════════════════════════════════════════════════════════
  //  §3 动态机构
  // ═══════════════════════════════════════════════════════════════════

  function _institutionLifecycleText(inst, action, detail) {
    detail = detail || {};
    if (action === 'court_debate') return (inst && inst.name || '') + ' 廷议：' + (detail.decision || detail.summary || '准入廷议');
    if (action === 'trial_start') return (inst && inst.name || '') + ' 试行：' + (detail.summary || '择期试行');
    if (action === 'trial_failed') return (inst && inst.name || '') + ' 试行失败：' + (detail.reason || detail.summary || '成效未达');
    if (action === 'historical_reference') return (inst && inst.name || '') + ' 历史引用：' + (detail.note || detail.citedBy || '后续制度议案引用');
    if (action === 'status_feedback') return (inst && inst.name || '') + ' 状态反馈：' + (detail.summary || detail.text || '状态已更新');
    var name = inst && inst.name || '未名机构';
    if (action === 'created') return '新设机构 ' + name;
    if (action === 'underfunded') return name + ' 经费不足，运行受挫';
    if (action === 'corruption_high') return name + ' 腐化偏高，需监察';
    if (action === 'abolished') return '裁撤机构 ' + name;
    return name + ' 制度状态变化';
  }

  function _institutionLifecyclePhase(action) {
    var map = {
      created: { key: 'proposed', label: '提出', affectsStage: true },
      proposed: { key: 'proposed', label: '提出', affectsStage: true },
      court_debate: { key: 'court_debate', label: '廷议', affectsStage: true },
      trial_start: { key: 'trial_start', label: '试行', affectsStage: true },
      running: { key: 'trial_start', label: '试行', affectsStage: true },
      trial_failed: { key: 'trial_failed', label: '失败', affectsStage: true },
      underfunded: { key: 'trial_failed', label: '失败', affectsStage: true },
      corruption_high: { key: 'status_feedback', label: '状态反馈', affectsStage: false },
      abolished: { key: 'abolished', label: '废止', affectsStage: true },
      historical_reference: { key: 'historical_reference', label: '历史引用', affectsStage: false },
      status_feedback: { key: 'status_feedback', label: '状态反馈', affectsStage: false }
    };
    return map[action] || { key: action || 'unknown', label: '状态反馈', affectsStage: false };
  }

  function _ensureInstitutionLifecycleProduct(inst) {
    if (!inst) return null;
    if (!inst.lifecycle || typeof inst.lifecycle !== 'object') inst.lifecycle = {};
    if (!Array.isArray(inst.lifecycle.timeline)) inst.lifecycle.timeline = [];
    if (!Array.isArray(inst.lifecycle.feedback)) inst.lifecycle.feedback = [];
    if (!Array.isArray(inst.lifecycle.historicalReferences)) inst.lifecycle.historicalReferences = [];
    return inst.lifecycle;
  }

  function _updateInstitutionLifecycleProduct(inst, event, phase) {
    var product = _ensureInstitutionLifecycleProduct(inst);
    if (!product || !event) return;
    phase = phase || _institutionLifecyclePhase(event.action);
    var item = {
      turn: event.turn,
      action: event.action,
      key: phase.key,
      label: phase.label,
      stage: event.stage,
      text: event.text,
      detail: event.detail || {}
    };
    product.timeline.push(item);
    if (product.timeline.length > 80) product.timeline.splice(0, product.timeline.length - 80);
    if (phase.affectsStage) {
      product.currentStage = phase.key;
      product.currentLabel = phase.label;
    }
    if (phase.key === 'historical_reference') {
      product.historicalReferences.push(Object.assign({ turn: event.turn, text: event.text }, event.detail || {}));
      if (product.historicalReferences.length > 20) product.historicalReferences.splice(0, product.historicalReferences.length - 20);
    }
    if (phase.key === 'status_feedback' || event.action === 'trial_failed' || event.action === 'underfunded') {
      product.feedback.push(Object.assign({ turn: event.turn, action: event.action, text: event.text }, event.detail || {}));
      if (product.feedback.length > 30) product.feedback.splice(0, product.feedback.length - 30);
    }
  }

  function _recordInstitutionLifecycleEvent(inst, action, detail) {
    var G = global.GM;
    if (!G || !inst || !action) return null;
    var turn = G.turn || 0;
    detail = detail || {};
    if (!Array.isArray(G._institutionLifecycleEvents)) G._institutionLifecycleEvents = [];
    var exists = G._institutionLifecycleEvents.some(function(e) {
      return e && e.turn === turn && e.id === inst.id && e.action === action;
    });
    if (exists) return null;
    var phase = _institutionLifecyclePhase(action);
    var event = {
      turn: turn,
      id: inst.id || '',
      name: inst.name || '',
      action: action,
      phaseKey: phase.key,
      phaseLabel: phase.label,
      stage: inst.stage || '',
      rank: inst.rank || null,
      annualBudget: inst.annualBudget || 0,
      corruption: typeof inst.corruption === 'number' ? inst.corruption : null,
      effectiveness: typeof inst.effectiveness === 'number' ? inst.effectiveness : null,
      text: _institutionLifecycleText(inst, action, detail),
      detail: detail
    };
    G._institutionLifecycleEvents.push(event);
    if (G._institutionLifecycleEvents.length > 120) {
      G._institutionLifecycleEvents.splice(0, G._institutionLifecycleEvents.length - 120);
    }
    _updateInstitutionLifecycleProduct(inst, event, phase);
    if (!Array.isArray(inst.history)) inst.history = [];
    inst.history.push({
      turn: event.turn,
      action: event.action,
      phaseKey: event.phaseKey,
      phaseLabel: event.phaseLabel,
      stage: event.stage,
      text: event.text,
      detail: detail
    });
    if (inst.history.length > 40) inst.history.splice(0, inst.history.length - 40);
    if (Array.isArray(G._turnReport)) {
      G._turnReport.push({
        type: 'institution_lifecycle',
        action: action,
        phaseKey: event.phaseKey,
        phaseLabel: event.phaseLabel,
        id: event.id,
        name: event.name,
        stage: event.stage,
        text: event.text,
        turn: turn
      });
    }
    return event;
  }

  // 动态机构归一为数组（兜旧版/老档对象池 {ministries,regions,militaryUnits}·防 push/forEach on object 崩·与 ai-change-applier 数组表示统一）
  function _ensureDynInstArray(G) {
    if (!G) return [];
    if (Array.isArray(G.dynamicInstitutions)) return G.dynamicInstitutions;
    var pool = G.dynamicInstitutions, out = [];
    if (pool && typeof pool === 'object') {
      [['ministries', 'ministry'], ['regions', 'region'], ['militaryUnits', 'military']].forEach(function (pair) {
        var p = pool[pair[0]];
        if (p && typeof p === 'object') Object.keys(p).forEach(function (k) {
          if (p[k] && typeof p[k] === 'object') { if (p[k].type == null) p[k].type = pair[1]; out.push(p[k]); }
        });
      });
    }
    G.dynamicInstitutions = out;
    return out;
  }

  function registerDynamicInstitution(spec) {
    var G = global.GM;
    _ensureDynInstArray(G);
    var hq = (G.huangquan && G.huangquan.index) || 50;
    var inst = {
      id: 'inst_' + (G.turn || 0) + '_' + Math.floor(Math.random()*10000),
      name: spec.name || '新设衙门',
      rank: spec.rank || 5,
      duties: spec.duties || '',
      region: spec.region || 'central',
      subordinateTo: spec.subordinateTo || null,
      staffSize: spec.staffSize || 20,
      publicTreasuryBinding: spec.fundingSource || 'guoku.central',
      annualBudget: spec.annualBudget != null ? spec.annualBudget : 50000,
      headOfficial: spec.headOfficial || null,
      createdTurn: G.turn || 0,
      createdBy: spec.createdBy || 'edict',
      stage: 'proposal',
      effectiveness: hq < 40 ? 0.4 : hq < 70 ? 0.75 : 1.0,
      corruption: hq < 40 ? 40 : 15,
      history: []
    };
    // 官制活化 Slice④d·双表示收口：开 officeReformAdjudicationEnabled 时·设衙门改走 officeTree 改制拟制态(过廷议裁定·归官制树)·早返回·不再另造 dynamicInstitution(防双表示)·关则原样零回归
    var _viaReform = false;
    try {
      if (typeof global.officeFlagOn === 'function' && global.officeFlagOn('officeReformAdjudicationEnabled') && typeof global.enqueuePendingReform === 'function') {
        global.enqueuePendingReform(G, { action: 'reform', reformDetail: '增设', dept: inst.name, reason: inst.duties || '设衙门', newRank: inst.rank }, G.turn || 0);
        _viaReform = true; inst.stage = 'pendingReform'; inst._viaReform = true;
      }
    } catch (_grdE) {}
    if (_viaReform) {
      if (global.addEB) global.addEB('机构', '设 ' + inst.name + ' 之议入拟制·待廷议裁定（官制活化·改制归官制树·不另立机构）');
      _recordInstitutionLifecycleEvent(inst, 'pending_reform', { source: inst.createdBy || 'edict' });
      return inst;
    }
    if (spec.officeReform) {
      var officeApplied = typeof global.applyReformToTree === 'function' ? global.applyReformToTree(G, spec.officeReform) : null;
      if (!officeApplied || !officeApplied.applied) return { ok: false, reason: officeApplied && officeApplied.summary || '官制创建未落地，未扣款' };
      inst._officeTreeNodeId = officeApplied.nodeId; inst._officeTreeLinked = true;
    }
    G.dynamicInstitutions.push(inst);
    if (hq > 75 && typeof G.huangquan === 'object') {
      if (global.AuthorityEngines && global.AuthorityEngines.adjustHuangquan) {
        global.AuthorityEngines.adjustHuangquan('cabinetization', -5, '\u65b0\u8bbe\u673a\u6784\u5206\u6743');
      } else {
        G.huangquan.index = Math.max(0, G.huangquan.index - 5);
      }
    }
    var fiscal = global.FiscalEngine;
    var initialPayment = fiscal && typeof fiscal.trySpendFromGuoku === 'function'
      ? fiscal.trySpendFromGuoku({
          amounts: { money: inst.annualBudget },
          sinkTag: '诏令·新设机构·' + inst.name,
          gameRef: G,
          requireFullAmount: true
        })
      : { ok: false, code: 'fiscal-engine-unavailable' };
    if (!initialPayment || initialPayment.ok !== true) {
      inst.stage = 'underfunded';
      inst.effectiveness *= 0.5;
    }
    if (global.addEB) global.addEB('机构', '新设 ' + inst.name + '（品 ' + inst.rank + '，岁支 ' + inst.annualBudget + '）');
    _recordInstitutionLifecycleEvent(inst, 'created', { source: inst.createdBy || 'edict' });
    return inst;
  }

  function _tickDynamicInstitutions(ctx, mr) {
    var G = global.GM;
    if (!G || !G.dynamicInstitutions) return;
    _ensureDynInstArray(G);
    var isFiscalYear = (typeof global.isYearBoundary === 'function') ? global.isYearBoundary(ctx.turn || G.turn || 0) : ((G.month || 1) === 1 && G.turn > 0);
    G.dynamicInstitutions.forEach(function(inst) {
      if (inst.stage === 'abolished') return;
      if (inst._migratedToTree) return;   // 批四·已归官制树→岁支旧账停走(俸给改循官制 calcSalary·flag 关时无此标记=零回归)
      if (isFiscalYear) {
        var fiscal = global.FiscalEngine;
        var annualPayment = fiscal && typeof fiscal.trySpendFromGuoku === 'function'
          ? fiscal.trySpendFromGuoku({
              amounts: { money: inst.annualBudget },
              sinkTag: '诏令·机构年度拨款·' + inst.name,
              gameRef: G,
              requireFullAmount: true
            })
          : { ok: false, code: 'fiscal-engine-unavailable' };
        if (annualPayment && annualPayment.ok === true) {
          inst.stage = 'running';
        } else {
          inst.stage = 'underfunded';
          inst.effectiveness *= 0.8;
          if (global.addEB) global.addEB('机构', inst.name + ' 拨款不足，裁员');
          _recordInstitutionLifecycleEvent(inst, 'underfunded', { annualBudget: inst.annualBudget, money: G.guoku.money || 0 });
        }
      }
      inst.corruption = Math.min(100, inst.corruption + 0.1 * mr);
      if (inst.corruption > 80 && G.corruption) {
        G.corruption.trueIndex = Math.min(100, (typeof G.corruption.trueIndex === 'number' ? G.corruption.trueIndex : (G.corruption.overall || 0)) + 0.05 * mr);
        G.corruption.overall = G.corruption.trueIndex;
        _recordInstitutionLifecycleEvent(inst, 'corruption_high', { corruption: inst.corruption });
      }
    });
    G.dynamicInstitutions = G.dynamicInstitutions.filter(function(inst) {
      if (inst.stage === 'abolished' && (ctx.turn - inst.abolishedTurn) > _turnsForMonthsLocal(60)) return false;
      return true;
    });
  }

  function _findDynamicInstitutionById(instId) {
    var G = global.GM || {};
    var list = Array.isArray(G.dynamicInstitutions) ? G.dynamicInstitutions : [];
    return list.find(function(i) { return i && i.id === instId; }) || null;
  }

  function advanceInstitutionLifecycle(instId, action, detail) {
    var inst = _findDynamicInstitutionById(instId);
    if (!inst || !action) return null;
    detail = detail || {};
    if (action === 'court_debate') inst.stage = 'debate';
    else if (action === 'trial_start') inst.stage = 'trial';
    else if (action === 'trial_failed') {
      inst.stage = 'failed';
      inst.failureReason = detail.reason || detail.summary || inst.failureReason || '';
      if (typeof inst.effectiveness === 'number') inst.effectiveness = Math.max(0, inst.effectiveness * 0.65);
    } else if (action === 'abolished') {
      inst.stage = 'abolished';
      inst.abolishedTurn = (global.GM && global.GM.turn) || 0;
    }
    return _recordInstitutionLifecycleEvent(inst, action, detail);
  }

  function getInstitutionLifecycleView(instId) {
    var inst = _findDynamicInstitutionById(instId);
    if (!inst) return null;
    var product = _ensureInstitutionLifecycleProduct(inst);
    var timeline = product.timeline.slice();
    if (timeline.length === 0 && Array.isArray(inst.history)) {
      timeline = inst.history.map(function(e) {
        var phase = _institutionLifecyclePhase(e.action);
        return Object.assign({}, e, { key: e.phaseKey || phase.key, label: e.phaseLabel || phase.label });
      });
    }
    var steps = [
      { key: 'proposed', label: '提出' },
      { key: 'court_debate', label: '廷议' },
      { key: 'trial_start', label: '试行' },
      { key: 'trial_failed', label: '失败' },
      { key: 'abolished', label: '废止' },
      { key: 'historical_reference', label: '历史引用' },
      { key: 'status_feedback', label: '状态反馈' }
    ].map(function(step) {
      var hit = timeline.find(function(e) { return e && (e.key === step.key || e.phaseKey === step.key); });
      return {
        key: step.key,
        label: step.label,
        status: hit ? 'done' : 'pending',
        turn: hit ? hit.turn : null,
        text: hit ? hit.text : ''
      };
    });
    var currentStage = inst.stage === 'abolished' ? 'abolished' : (product.currentStage || (steps.find(function(s) { return s.status === 'done'; }) || {}).key || inst.stage || 'proposed');
    var currentPhase = _institutionLifecyclePhase(currentStage === 'trial' ? 'trial_start' : currentStage);
    return {
      id: inst.id,
      name: inst.name,
      stage: inst.stage || '',
      currentStage: currentStage,
      currentLabel: currentStage === 'abolished' ? '废止' : (product.currentLabel || currentPhase.label),
      visibleSteps: steps,
      timeline: timeline,
      feedback: product.feedback.slice(),
      historicalReferences: product.historicalReferences.slice()
    };
  }

  function abolishInstitution(instId) {
    var G = global.GM;
    if (!G.dynamicInstitutions) return;
    var inst = G.dynamicInstitutions.find(function(i){return i.id===instId;});
    if (!inst) return;
    if (inst.stage === 'abolished') return inst;
    if (inst._officeTreeLinked && inst._officeTreeNodeId) {
      var removed = typeof global.applyReformToTree === 'function' ? global.applyReformToTree(G, { action: 'reform', reformDetail: '裁撤', dept: inst.name, deptId: inst._officeTreeNodeId }) : null;
      if (!removed || (!removed.applied && !removed.unchanged)) { if (global.addEB) global.addEB('官制未施行', removed && removed.summary || '官制裁撤入口未加载'); return false; }
    }
    inst.stage = 'abolished';
    inst.abolishedTurn = G.turn || 0;
    if (global.addEB) global.addEB('机构', inst.name + ' 已废');
    _recordInstitutionLifecycleEvent(inst, 'abolished', {});
    return inst;
  }

  function _institutionStageLabel(stage) {
    if (stage === 'running') return '运行';
    if (stage === 'proposal') return '拟设';
    if (stage === 'underfunded') return '欠费';
    if (stage === 'abolished') return '已废';
    return stage || '未定';
  }

  function _institutionContextItem(inst) {
    var bits = [String(inst.name || '未名机构')];
    bits.push(_institutionStageLabel(inst.stage));
    if (inst.rank) bits.push('品级' + inst.rank);
    if (typeof inst.annualBudget === 'number') bits.push('岁支' + Math.round(inst.annualBudget));
    if (typeof inst.corruption === 'number') bits.push('腐化' + Math.round(inst.corruption));
    if (typeof inst.effectiveness === 'number') bits.push('效能' + Math.round(inst.effectiveness * 100) + '%');
    if (inst.duties) bits.push('职掌' + String(inst.duties).slice(0, 18));
    return bits.join('/');
  }

  function _appendInstitutionAIContext(lines, G) {
    var list = Array.isArray(G.dynamicInstitutions) ? G.dynamicInstitutions : [];
    if (list.length === 0) return;
    var active = list.filter(function(inst) {
      return inst && inst.stage !== 'abolished';
    }).slice(0, 4);
    if (active.length > 0) {
      lines.push('【制度】在册动态机构 ' + active.length + ' 个：' + active.map(_institutionContextItem).join('；'));
    }
    var turn = G.turn || 0;
    var recentLimit = _turnsForMonthsLocal(24);
    var recentAbolished = list.filter(function(inst) {
      if (!inst || inst.stage !== 'abolished') return false;
      var abolishedTurn = typeof inst.abolishedTurn === 'number' ? inst.abolishedTurn : 0;
      return turn - abolishedTurn <= recentLimit;
    }).slice(0, 3);
    if (recentAbolished.length > 0) {
      lines.push('【制度废止】近来裁撤：' + recentAbolished.map(function(inst) {
        return String(inst.name || '未名机构') + '（第' + (inst.abolishedTurn || 0) + '回合）';
      }).join('、'));
    }
  }

  function getAIContext() {
    var G = global.GM;
    if (!G) return '';
    var lines = [];
    var pending = (G._pendingMemorials || []).filter(function(m) { return m && m.status === 'drafted'; });
    if (pending.length > 0) lines.push('【奏疏】已拟就待朱批 ' + pending.length + ' 本：' + pending.slice(0, 3).map(function(m) { return m.typeName; }).join('、'));
    var recent = (G._abductions || []).filter(function(o) { return (G.turn || 0) - o.turn < 5; });
    if (recent.length > 0) lines.push('【抗疏】近有 ' + recent.length + ' 起');
    _appendInstitutionAIContext(lines, G);
    return lines.length ? '\n' + lines.join('\n') : '';
  }

  // ═══════════════════════════════════════════════════════════════════
  //  §4 奏疏朱批（反触急奏那几本）
  // ═══════════════════════════════════════════════════════════════════

  /** 朱批。准了等于下了一道令：原文记进诏令簿，办得怎样由推演判，这里不动账 */
  function processImperialAssent(memoId, decision, modifications) {
    var G = global.GM, memo = (G._pendingMemorials || []).find(function(m) { return m && m.id === memoId; });
    if (!memo) return { ok: false, reason: '未找到奏疏' };
    if (decision === 'approve') {
      if (memo.status === 'approved') return { ok: true, status: memo.status };
      memo.status = 'approved';
      var said = str(memo.subject || memo.originalEdictText || memo.draftText || memo.typeName);
      // 准一本奏疏就是下一道令，和朝议、书信一样记进诏令簿
      if (!Array.isArray(G._edictTracker)) G._edictTracker = [];  // arch-ok 同上
      G._edictTracker.push({  // arch-ok 同上
        id: 'assent_' + memo.id, content: '准' + str(memo.drafter) + '所奏：' + said, category: '政令', turn: G.turn || 0, status: 'pending',
        assignee: str(memo.drafter), feedback: '', progressPercent: 0, source: 'memorial', memorialId: memo.id });
      if (global.addEB) global.addEB('朱批', '准' + str(memo.drafter) + '所奏：' + said);
    } else if (decision === 'reject') {
      memo.status = 'rejected';
      if (global.addEB) global.addEB('朱批', str(memo.typeName || memo.subject) + ' 不准');
    } else if (decision === 'modify') {
      memo.status = 'modified';
      memo.draftParams = Object.assign({}, memo.draftParams || {}, modifications || {});
    }
    return { ok: true, status: memo.status };
  }

  /** 每回合：动态机构的年度经费和风气，过期的奏疏清掉 */
  function tick(ctx) {
    ctx = ctx || {};
    var G = global.GM;
    if (Array.isArray(G && G._pendingMemorials)) G._pendingMemorials = G._pendingMemorials.filter(function(m) { return (ctx.turn || 0) - m.turn < _turnsForMonthsLocal(30); });
    try { _tickDynamicInstitutions(ctx, _getMonthRatioLocal(ctx)); } catch (e) { (global.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'edict] inst:') : console.error('[edict] inst:', e); }
  }

  // ═══════════════════════════════════════════════════════════════════
  //  §5 历代典范诏（帮助页、编辑器里看的，不参与执行）
  // ═══════════════════════════════════════════════════════════════════

  var HISTORICAL_EDICT_PRESETS = [
    // 货币改革 (5)
    { id:'qin_banliang', type:'currency_reform', dynasty:'秦', text:'统一币制，废六国异币，铸圆方孔半两' },
    { id:'han_wuzhu', type:'currency_reform', dynasty:'汉', text:'铸五铢钱，禁郡国铸' },
    { id:'tang_kaiyuan', type:'currency_reform', dynasty:'唐', text:'废五铢，立开元通宝' },
    { id:'song_jiaozi', type:'currency_reform', dynasty:'宋', text:'发交子于蜀' },
    { id:'ming_baochao', type:'currency_reform', dynasty:'明', text:'发大明宝钞' },
    // 税种设立 (5)
    { id:'han_suanfu', type:'tax_reform', dynasty:'汉', text:'立算赋，每人每年一百二十钱' },
    { id:'tang_zuyongdiao', type:'tax_reform', dynasty:'唐', text:'租庸调：丁岁粟二石、绢二丈、役二十日' },
    { id:'liangshui', type:'tax_reform', dynasty:'唐', text:'行两税法，夏秋两征' },
    { id:'wang_junshushi', type:'tax_reform', dynasty:'唐', text:'立均输实钱' },
    { id:'yitiao_bian', type:'tax_reform', dynasty:'明', text:'一条鞭法：赋役合一折银' },
    // 户籍制度 (4)
    { id:'qin_bianhu', type:'huji_reform', dynasty:'秦', text:'编户齐民，什伍连坐' },
    { id:'ming_huangce', type:'huji_reform', dynasty:'明', text:'造黄册，十年一大造' },
    { id:'qing_baojia', type:'huji_reform', dynasty:'清', text:'推行保甲，十户一牌，十牌一甲' },
    { id:'tandin_rumu', type:'huji_reform', dynasty:'清', text:'摊丁入亩，永不加赋' },
    // 徭役改革 (5)
    { id:'qin_gengyi', type:'corvee_reform', dynasty:'秦', text:'立更役，丁岁一月' },
    { id:'tang_yongzhi', type:'corvee_reform', dynasty:'唐', text:'庸役折绢，岁二丈' },
    { id:'ming_junyao', type:'corvee_reform', dynasty:'明', text:'均徭，按丁田轮派' },
    { id:'yitiao_bian_corvee', type:'corvee_reform', dynasty:'明', text:'役银合一，摊入田赋' },
    { id:'qing_huomao', type:'corvee_reform', dynasty:'清', text:'火耗归公，养廉银制' },
    // 兵制改革 (6)
    { id:'fubing', type:'military_reform', dynasty:'唐', text:'立府兵，府兵轮番宿卫' },
    { id:'mubing', type:'military_reform', dynasty:'宋', text:'行募兵制' },
    { id:'weisuo', type:'military_reform', dynasty:'明', text:'立卫所，军户世袭' },
    { id:'baqi', type:'military_reform', dynasty:'清', text:'立八旗，兵民合一' },
    { id:'luying', type:'military_reform', dynasty:'清', text:'立绿营，募汉人' },
    { id:'xiangyong', type:'military_reform', dynasty:'清', text:'湘军淮军，团练练勇' },
    // 官制设立 (5)
    { id:'qin_sangong', type:'office_reform', dynasty:'秦', text:'立三公九卿' },
    { id:'han_cishi', type:'office_reform', dynasty:'汉', text:'立刺史部十三州' },
    { id:'tang_sansheng', type:'office_reform', dynasty:'唐', text:'立三省六部' },
    { id:'song_zhonshu', type:'office_reform', dynasty:'宋', text:'立中书门下政事堂' },
    { id:'ming_neige', type:'office_reform', dynasty:'明', text:'立内阁大学士' }
  ];

  global.EdictParser = {
    tryExecute: tryExecute,
    processImperialAssent: processImperialAssent,
    tick: tick,
    getAIContext: getAIContext,
    HISTORICAL_EDICT_PRESETS: HISTORICAL_EDICT_PRESETS,
    // 动态访问（支持 scriptData.customPresets.edictPresets 覆盖/追加）
    getHistoricalEdictPresets: function() {
      var sd = global.scriptData || {};
      var cps = sd.customPresets || {};
      var overrides = cps.edictPresets || cps.classicalEdicts;  // 两个键都支持
      if (!Array.isArray(overrides) || overrides.length === 0) return HISTORICAL_EDICT_PRESETS;
      var map = {};
      HISTORICAL_EDICT_PRESETS.forEach(function(x){ if (x && x.id) map[x.id] = x; });
      overrides.forEach(function(x){ if (x && x.id) map[x.id] = Object.assign({}, map[x.id]||{}, x); });
      return Object.keys(map).map(function(k){ return map[k]; });
    },
    registerDynamicInstitution: registerDynamicInstitution,
    executeOfficeCreation: _executeOfficeCreation,
    abolishInstitution: abolishInstitution,
    advanceInstitutionLifecycle: advanceInstitutionLifecycle,
    getInstitutionLifecycleView: getInstitutionLifecycleView,
    VERSION: 3
  };

})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
