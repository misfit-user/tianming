// tm-referee-measures.js — 裁判局内自定义记量表（推演两分·M1 登记新量）
//
// 朝代中立、各方对称：允许裁判在现有机制尚无专门字段时，向当前存档 GM.vars 登记
// 带「裁判量·」前缀的新数值量，随存档持久化，供后续先看后写（measure:名称）与任意改读写。
// 不允许覆盖国库、人口、民心、兵力、皇权、吏治等核心账本或已有剧本变量，撞名时指回原字段。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};

  var PREFIX = '裁判量·';
  var UNITS = ['点', '人', '户', '件', '处', '里', '日', '次'];
  var DEFAULT_CAP = 100;
  var MAX_CAP = 500;
  var NAME_MAX = 24;
  var DESC_MAX = 120;
  var PUBLIC_DESC_MAX = 120;
  var REASON_MAX = 160;
  var PUBLIC_BASIS_KINDS = ['order', 'timeline', 'evtLog', 'receipt'];
  var CODE_LIKE_RE = /\bfunction(?:\s+[A-Za-z_$][\w$]*)?\s*\(|=>|<script\b|\beval\s*\(|\bnew\s+Function\b|\bimport\s*\(|\brequire\s*\(|\bjavascript\s*:|\bdocument\.cookie\b|\blocalStorage\b|\bipcRenderer\b|\belectronAPI\b/i;

  // 核心账本与聚合势态保留字：禁止借「登记新量」另造平行假账
  var RESERVED = Object.create(null);
  [
    '国库', '國庫', '帑廪', '帑廩', '太仓', '太仓库', '外库', '公库', '公帑', '户部库',
    '内帑', '內帑', '内库', '内承运库', '私帑', '帝室库', '御库',
    '财政', '岁入', '月入', '月支', '白银', '银两', '钱粮', '欠饷',
    '人口', '户数', '户籍', '丁口', '丁壮', '逃户', '隐户',
    '兵力', '军力', '兵员', '军队', '士气', '军心', '训练', '补给',
    '民心', '皇权', '皇權', '皇威', '吏治', '腐败', '腐敗', '税压', '朝代稳定', '社会稳定', '稳定度', '党争', '叛乱度', '正统',
    'guoku', 'neitang', 'neicang', 'neiku', 'treasury', 'fiscal', 'minxin', 'corruption',
    'huangquan', 'huangwei', 'population', 'army', 'armies', 'erastate', 'taxpressure'
  ].forEach(function(word) { RESERVED[compact(word)] = true; });

  function str(v) { return v == null ? '' : String(v).trim(); }
  function compact(s) { return str(s).replace(/[\s·\-—_、，。（）()\[\].]/g, '').toLowerCase(); }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }

  function capOf(game, cfg) {
    var raw = cfg && cfg.conf && cfg.conf.refereeMeasureCap;
    if (raw == null && game && game.conf) raw = game.conf.refereeMeasureCap;
    if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1) {
      return Math.min(MAX_CAP, raw);
    }
    return DEFAULT_CAP;
  }

  function isMeasureKey(key) {
    return typeof key === 'string' && key.indexOf(PREFIX) === 0 && key.length > PREFIX.length;
  }

  function normalizeKey(rawName) {
    var s = str(rawName);
    if (s.indexOf(PREFIX) === 0) s = str(s.slice(PREFIX.length));
    if (!s || s.length > NAME_MAX) return null;
    if (/[\u0000-\u001f.<>\[\]{}|\\\/]/.test(s) || s.charAt(0) === '_') return null;
    if (/^(?:__proto__|prototype|constructor)$/i.test(s)) return null;
    return { bare: s, full: PREFIX + s };
  }

  function isReservedName(bare) {
    var c = compact(bare);
    return !c || !!RESERVED[c];
  }

  function normalizePublicBasis(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var kind = str(raw.kind);
    var ref = str(raw.ref);
    var label = str(raw.label);
    var matterId = str(raw.matterId);
    var originId = str(raw.originId);
    if (PUBLIC_BASIS_KINDS.indexOf(kind) < 0) return null;
    if (!ref || ref.length > 120 || /[\r\n\u0000-\u001f]/.test(ref)) return null;
    if (!label || label.length > 80 || /[\r\n<>〔〕\u0000-\u001f]/.test(label)) return null;
    if (matterId.length > 60 || /[\r\n\u0000-\u001f]/.test(matterId)) return null;
    if (originId.length > 80 || /[\r\n\u0000-\u001f]/.test(originId)) return null;
    var out = { kind: kind, ref: ref, label: label };
    if (matterId) out.matterId = matterId;
    if (originId) out.originId = originId;
    return out;
  }

  // 玩家侧严格公开判定（默认收紧）：仅显式 visibility==='public'、来源非隐案、具备结构化公开凭据且含独立玩家可知描述者可展示。
  function isPublicVisible(entry) {
    if (!entry || typeof entry !== 'object') return false;
    if (entry.originKind !== 'referee-register') return false;
    if (entry.hidden || entry.private || entry.secret) return false;
    if (entry.visibility !== 'public') return false;
    if (entry.sourceVisibility === 'hidden') return false;
    if (!normalizePublicBasis(entry.publicBasis)) return false;
    return !!str(entry.publicDescription);
  }

  function list(game) {
    var vars = game && game.vars;
    if (!vars || typeof vars !== 'object') return [];
    var out = [];
    Object.keys(vars).forEach(function(k) {
      var v = vars[k];
      if (!isMeasureKey(k) || !v || typeof v !== 'object' || v.originKind !== 'referee-register') return;
      out.push({
        key: k,
        bare: k.slice(PREFIX.length),
        value: v.value,
        min: v.min,
        max: v.max,
        unit: str(v.unit),
        description: str(v.description),
        owner: str(v.owner) || '全局',
        createdTurn: v.createdTurn,
        updatedTurn: v.updatedTurn,
        reason: str(v.reason),
        visibility: v.visibility === 'public' ? 'public' : 'hidden',
        sourceVisibility: v.sourceVisibility === 'public' ? 'public' : 'hidden',
        sourceMatterId: str(v.sourceMatterId),
        publicBasis: normalizePublicBasis(v.publicBasis),
        publicDescription: str(v.publicDescription)
      });
    });
    return out;
  }

  function listPublic(game) {
    var vars = game && game.vars;
    if (!vars || typeof vars !== 'object') return [];
    var out = [];
    Object.keys(vars).forEach(function(k) {
      var v = vars[k];
      if (!isMeasureKey(k) || !isPublicVisible(v)) return;
      var basis = normalizePublicBasis(v.publicBasis);
      out.push({
        key: k,
        bare: k.slice(PREFIX.length),
        value: v.value,
        min: v.min,
        max: v.max,
        unit: str(v.unit),
        owner: str(v.owner) || '全局',
        createdTurn: v.createdTurn,
        updatedTurn: v.updatedTurn,
        publicDescription: str(v.publicDescription),
        publicBasis: basis
      });
    });
    return out;
  }

  function get(game, rawName) {
    var norm = normalizeKey(rawName);
    if (!norm || !game || !game.vars || typeof game.vars !== 'object') return null;
    if (!Object.prototype.hasOwnProperty.call(game.vars, norm.full)) return null;
    var entry = game.vars[norm.full];
    if (!entry || typeof entry !== 'object' || entry.originKind !== 'referee-register') return null;
    return { key: norm.full, bare: norm.bare, entry: entry };
  }

  function findExistingCollision(game, cfg, bare) {
    var target = compact(bare);
    var vars = game && game.vars;
    if (vars && typeof vars === 'object') {
      var keys = Object.keys(vars);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        var v = vars[k];
        if (!v || typeof v !== 'object') continue;
        if (isMeasureKey(k) && v.originKind === 'referee-register') continue;
        var kBare = k.indexOf(PREFIX) === 0 ? k.slice(PREFIX.length) : k;
        if (compact(kBare) === target) {
          return { where: 'GM.vars', key: k, path: 'vars.' + k + '.value', value: v.value };
        }
      }
    }
    var pVars = cfg && cfg.variables;
    if (Array.isArray(pVars)) {
      for (var j = 0; j < pVars.length; j++) {
        var pv = pVars[j];
        var pk = str(pv && (pv.name || pv.id || pv.key));
        if (pk && compact(pk) === target) {
          return { where: 'P.variables', key: pk, path: 'vars.' + pk + '.value' };
        }
      }
    } else if (pVars && typeof pVars === 'object') {
      var pKeys = Object.keys(pVars);
      for (var m = 0; m < pKeys.length; m++) {
        if (compact(pKeys[m]) === target) {
          return { where: 'P.variables', key: pKeys[m], path: 'vars.' + pKeys[m] + '.value' };
        }
      }
    }
    return null;
  }

  function view(game, rawName) {
    var hit = get(game, rawName);
    if (!hit) return null;
    var e = hit.entry;
    var vis = isPublicVisible(e) ? '公开' : '内部隐匿';
    var text = hit.key + ' = ' + e.value + str(e.unit) +
      '（范围 ' + e.min + '～' + e.max + '，归属 ' + (str(e.owner) || '全局') + '，可见性 ' + vis +
      (str(e.description) ? '；' + str(e.description) : '') + '）';
    var signature = JSON.stringify([hit.key, e.value, e.min, e.max, e.unit, e.owner, e.description, vis, str(e.publicDescription)]);
    return { key: 'measure:' + hit.key, full: hit.key, bare: hit.bare, entry: clone(e), text: text, signature: signature };
  }

  function validate(game, cfg, input) {
    if (!game || typeof game !== 'object') return { ok: false, reason: '当前世界未就绪，不能登记新量' };
    input = input || {};
    var norm = normalizeKey(input.name !== undefined ? input.name : input.bare);
    if (!norm) return { ok: false, reason: '量名须为 1 至 ' + NAME_MAX + ' 字，不可含点号、括号、斜杠或下划线开头' };
    if (isReservedName(norm.bare)) {
      return { ok: false, reason: '「' + norm.bare + '」与核心账本或聚合势态撞名，不可另立新量，请改用既有账目或专门写口' };
    }
    var collision = findExistingCollision(game, cfg, norm.bare);
    if (collision) {
      return { ok: false, reason: '局中已有变量「' + collision.key + '」（路径 ' + collision.path +
        (collision.value !== undefined ? '，现值 ' + collision.value : '') + '），请直接读写该变量，勿重复登记' };
    }
    var existing = get(game, norm.full);
    if (existing) {
      return { ok: false, reason: '「' + norm.full + '」已登记（现值 ' + existing.entry.value + str(existing.entry.unit) +
        '），不可重复登记；如需调整请用 anyPath 修改 vars.' + norm.full + '.value' };
    }
    var cap = capOf(game, cfg);
    var curCount = list(game).length;
    if (curCount >= cap) {
      return { ok: false, reason: '本局自定义记量已达上限（' + curCount + '/' + cap + '），不可继续登记' };
    }
    var unit = str(input.unit);
    if (UNITS.indexOf(unit) < 0) {
      return { ok: false, reason: '单位只能选：' + UNITS.join('、') };
    }
    var desc = str(input.description);
    if (!desc || desc.length > DESC_MAX) {
      return { ok: false, reason: '说明须为 1 至 ' + DESC_MAX + ' 字，写清这个量记什么' };
    }
    if (CODE_LIKE_RE.test(desc)) {
      return { ok: false, reason: '说明严禁夹带脚本或可执行代码' };
    }
    var reason = str(input.reason);
    if (!reason || reason.length > REASON_MAX) {
      return { ok: false, reason: '缘由须为 1 至 ' + REASON_MAX + ' 字，写明为何现有字段放不下' };
    }
    if (CODE_LIKE_RE.test(reason)) {
      return { ok: false, reason: '缘由严禁夹带脚本或可执行代码' };
    }
    var min = input.min, max = input.max, val = input.value;
    if (typeof min !== 'number' || !isFinite(min) || typeof max !== 'number' || !isFinite(max) || typeof val !== 'number' || !isFinite(val)) {
      return { ok: false, reason: '初值与上下限须为有限数' };
    }
    if (!(min < max)) {
      return { ok: false, reason: '下限（min）须严格小于上限（max）' };
    }
    if (val < min || val > max) {
      return { ok: false, reason: '初值 ' + val + ' 超出范围 [' + min + ', ' + max + ']' };
    }
    var owner = str(input.owner) || '全局';
    if (owner.length > 40) return { ok: false, reason: '归属说明过长（40 字以内）' };
    var rawVis = str(input.visibility);
    if (rawVis && rawVis !== 'hidden' && rawVis !== 'public') {
      return { ok: false, reason: 'visibility 只能选 hidden 或 public' };
    }
    var rawPubDesc = str(input.publicDescription);
    if (rawPubDesc.length > PUBLIC_DESC_MAX) {
      return { ok: false, reason: '玩家可知描述（publicDescription）不可超过 ' + PUBLIC_DESC_MAX + ' 字' };
    }
    if (CODE_LIKE_RE.test(rawPubDesc)) {
      return { ok: false, reason: '玩家可知描述（publicDescription）严禁夹带脚本或可执行代码' };
    }
    var sourceVisibility = str(input.sourceVisibility) === 'public' ? 'public' : 'hidden';
    var publicBasis = normalizePublicBasis(input.publicBasis);
    var canBePublic = rawVis === 'public' && sourceVisibility === 'public' && !!publicBasis && !!rawPubDesc;
    return {
      ok: true,
      spec: {
        name: norm.bare,
        bare: norm.bare,
        full: norm.full,
        unit: unit,
        description: desc,
        min: min,
        max: max,
        value: val,
        owner: owner,
        reason: reason,
        visibility: canBePublic ? 'public' : 'hidden',
        sourceVisibility: sourceVisibility,
        sourceMatterId: str(input.sourceMatterId).slice(0, 60),
        publicBasis: canBePublic ? publicBasis : null,
        publicDescription: canBePublic ? rawPubDesc : ''
      }
    };
  }

  function register(game, cfg, input) {
    var checked = validate(game, cfg, input);
    if (!checked.ok) return checked;
    var s = checked.spec;
    if (!game.vars || typeof game.vars !== 'object' || Array.isArray(game.vars)) {
      game.vars = {}; // arch-ok TM.Referee.Measures initializes GM.vars container when absent
    }
    var turn = Number(game.turn) || 0;
    var isPublic = s.visibility === 'public' && s.sourceVisibility === 'public' && !!s.publicBasis && !!s.publicDescription;
    var entry = {
      value: s.value,
      min: s.min,
      max: s.max,
      unit: s.unit,
      description: s.description,
      owner: s.owner,
      originKind: 'referee-register',
      createdTurn: turn,
      updatedTurn: turn,
      reason: s.reason,
      visibility: isPublic ? 'public' : 'hidden',
      sourceVisibility: s.sourceVisibility === 'public' ? 'public' : 'hidden',
      sourceMatterId: s.sourceMatterId || '',
      publicBasis: isPublic ? clone(s.publicBasis) : null,
      publicDescription: isPublic ? s.publicDescription : ''
    };
    game.vars[s.full] = entry; // arch-ok TM.Referee.Measures owns referee-registered GM.vars entries
    return { ok: true, key: s.full, bare: s.bare, entry: clone(entry) };
  }

  function setVisibility(game, input) {
    if (!game || typeof game !== 'object') return { ok: false, reason: '当前世界未就绪，不能修改自定义记量可见性' };
    input = input || {};
    var hit = get(game, input.name !== undefined ? input.name : input.bare);
    if (!hit) return { ok: false, reason: '未找到已登记的自定义记量「' + str(input.name !== undefined ? input.name : input.bare) + '」' };
    var nextVis = str(input.visibility);
    if (nextVis !== 'public' && nextVis !== 'hidden') {
      return { ok: false, reason: 'visibility 只能选 hidden 或 public' };
    }
    var e = hit.entry;
    var beforeVis = isPublicVisible(e) ? 'public' : 'hidden';
    var turn = Number(game.turn) || 0;
    if (nextVis === 'hidden') {
      e.visibility = 'hidden'; // arch-ok TM.Referee.Measures owns referee-registered GM.vars visibility transitions
      e.publicBasis = null; // arch-ok TM.Referee.Measures clears publicBasis when hiding measure
      e.publicDescription = ''; // arch-ok TM.Referee.Measures clears publicDescription when hiding measure
      e.updatedTurn = turn; // arch-ok TM.Referee.Measures updates turn stamp on visibility change
      return { ok: true, key: hit.key, bare: hit.bare, before: beforeVis, after: 'hidden', entry: clone(e) };
    }
    var basis = normalizePublicBasis(input.publicBasis);
    var pubDesc = str(input.publicDescription);
    if (!basis) return { ok: false, reason: '公开自定义记量须提供经核验的具体公开凭据（publicBasis）' };
    if (!pubDesc || pubDesc.length > PUBLIC_DESC_MAX) {
      return { ok: false, reason: '公开自定义记量须提供 1 至 ' + PUBLIC_DESC_MAX + ' 字的玩家可知描述（publicDescription）' };
    }
    if (CODE_LIKE_RE.test(pubDesc)) {
      return { ok: false, reason: 'publicDescription 严禁夹带脚本或可执行代码' };
    }
    e.visibility = 'public'; // arch-ok TM.Referee.Measures owns referee-registered GM.vars visibility transitions
    e.sourceVisibility = 'public'; // arch-ok TM.Referee.Measures marks formal publication source visibility
    e.publicBasis = clone(basis); // arch-ok TM.Referee.Measures records verified publicBasis on publication
    e.publicDescription = pubDesc; // arch-ok TM.Referee.Measures records player-facing description on publication
    if (basis.matterId) e.publishedByMatterId = basis.matterId; // arch-ok TM.Referee.Measures records publishing matter id
    e.updatedTurn = turn; // arch-ok TM.Referee.Measures updates turn stamp on visibility change
    return { ok: true, key: hit.key, bare: hit.bare, before: beforeVis, after: 'public', entry: clone(e) };
  }

  function touch(game, rawName) {
    var hit = get(game, rawName);
    if (!hit) return false;
    hit.entry.updatedTurn = Number(game && game.turn) || 0; // arch-ok TM.Referee.Measures updates turn stamp on measure edit
    return true;
  }

  function extractVarKeyFromPath(normPath) {
    var s = String(normPath || '').trim();
    var m = s.match(/^vars\.([^.\[\]]+)\.value$/);
    if (m) return m[1];
    var mq = s.match(/^vars\[("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\]\.value$/);
    if (mq) {
      try {
        var q = mq[1][0];
        var inner = mq[1].slice(1, -1);
        return q === '"' ? JSON.parse(mq[1]) : inner.replace(/\\(.)/g, '$1');
      } catch (_e) { return ''; }
    }
    return '';
  }

  function checkPathBounds(game, normPath, nextVal) {
    var k = extractVarKeyFromPath(normPath);
    if (!k && game && game.vars && Object.prototype.hasOwnProperty.call(game.vars, String(normPath || ''))) {
      k = String(normPath);
    }
    if (!k || !game || !game.vars) return { ok: true };
    if (!Object.prototype.hasOwnProperty.call(game.vars, k)) return { ok: true };
    var v = game.vars[k];
    if (!v || typeof v !== 'object') return { ok: true };
    if (typeof nextVal !== 'number' || !isFinite(nextVal)) {
      return { ok: false, reason: '「' + k + '」的值须为有限数' };
    }
    if (typeof v.min === 'number' && isFinite(v.min) && nextVal < v.min) {
      return { ok: false, reason: '「' + k + '」新值 ' + nextVal + ' 低于下限 ' + v.min + '（范围 ' + v.min + '～' + v.max + '）' };
    }
    if (typeof v.max === 'number' && isFinite(v.max) && nextVal > v.max) {
      return { ok: false, reason: '「' + k + '」新值 ' + nextVal + ' 高于上限 ' + v.max + '（范围 ' + v.min + '～' + v.max + '）' };
    }
    return { ok: true };
  }

  // 记量统一写回契约校验（供 anyPath / WorldOps / Fallback 共用，无论经 vars.名 还是对象别名到达）
  function checkWriteContract(game, varKey, subSegs, op, nextVal) {
    var vKey = str(varKey);
    if (!vKey) return '不可整体覆盖或增删 GM.vars；新增数值量请用 registerMeasure';
    var subs = Array.isArray(subSegs) ? subSegs.map(function(x) { return String(x); }) : [];
    var vSub = subs.join('.');
    var vObj = game && game.vars && Object.prototype.hasOwnProperty.call(game.vars, vKey) ? game.vars[vKey] : null;
    var isM = isMeasureKey(vKey) || (vObj && typeof vObj === 'object' && vObj.originKind === 'referee-register');
    if (!subs.length) {
      if (isM) return '「' + vKey + '」属裁判自定义记量，anyPath 仅允许按 [min, max] 修改其 .value；其余元数据（originKind/上下限/来源等）不可经 anyPath 篡改';
      return '不可整体替换、合并或删除变量对象「vars.' + vKey + '」；修改数值请定位到其 .value，新建变量请用 registerMeasure';
    }
    if (isM && vSub !== 'value') {
      if (/^(?:visibility|sourceVisibility|publicDescription|publicBasis(?:\.|$)|hidden|private|secret)/.test(vSub)) {
        return '「' + vKey + '」的可见性与公开说明不可经 anyPath 暗改；请改用专门写口 setMeasureVisibility 办理';
      }
      return '「' + vKey + '」属裁判自定义记量，anyPath 仅允许按 [min, max] 修改其 .value；其余元数据（originKind/上下限/来源等）不可经 anyPath 篡改';
    }
    if (isM && op === 'remove') {
      return '裁判自定义记量「' + vKey + '」的 .value 不可删除';
    }
    if (!isM && /^(?:hidden|private|secret|visibility|originKind|sourceVisibility|sourceMatterId|publishedByMatterId|publicBasis(?:\.|$)|publicDescription|derived|formula|readonly|readOnly|armyArrears)$/.test(vSub)) {
      return '变量「' + vKey + '」的可见性、来源或只读控制字段（' + vSub + '）不可经 anyPath 改写';
    }
    if (vSub === 'value' && vObj && typeof vObj === 'object' && (vObj.derived || vObj.formula || vObj.readonly || vObj.readOnly || vObj.armyArrears)) {
      return '「' + vKey + '」是派生或只读变量，不可经任意改直写，请改其基础源账';
    }
    if (vSub === 'value' && (op === 'set' || op === 'delta') && nextVal !== undefined) {
      var b = checkPathBounds(game, vKey, nextVal);
      if (!b.ok) return b.reason + '，这笔不落';
    }
    return '';
  }

  Referee.Measures = {
    PREFIX: PREFIX,
    UNITS: UNITS.slice(),
    DEFAULT_CAP: DEFAULT_CAP,
    MAX_CAP: MAX_CAP,
    CODE_LIKE_RE: CODE_LIKE_RE,
    capOf: capOf,
    isMeasureKey: isMeasureKey,
    normalizeKey: normalizeKey,
    isReservedName: isReservedName,
    normalizePublicBasis: normalizePublicBasis,
    isPublicVisible: isPublicVisible,
    findExistingCollision: findExistingCollision,
    list: list,
    listPublic: listPublic,
    get: get,
    view: view,
    validate: validate,
    register: register,
    setVisibility: setVisibility,
    touch: touch,
    checkPathBounds: checkPathBounds,
    checkWriteContract: checkWriteContract
  };
})(typeof window !== 'undefined' ? window : globalThis);
