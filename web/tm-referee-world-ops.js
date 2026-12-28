// tm-referee-world-ops.js — 裁判完整 Harness 世界探索、全局检索、分页查读、会话差异与结构化编辑引擎
//
// 职责：
//   1. 全世界无白名单探索：explore(ls)、search(全量递归 grep)、readPath(分页/限深 read)、formatDiff(会话改动账 diff)。
//   2. 完整结构化编辑引擎（applyEdit）：在严格守护安全红线与多表引擎不变量的前提下，
//      支持对任意非禁区世界路径、新可选属性、自定义剧本状态与 GM.customLedgers 执行原子级 set/delta/merge/push/remove，
//      绝不放松旧版传统 LLM（applyAITurnChanges / tm-ai-change-pathutils.js）的既有写回门禁。
//   3. 动态结构化账册（GM.customLedgers）：允许裁判随时创建/维护新的结构化名录或表册（array/object），
//      与 TM.Referee.Measures 共用严格公开凭据核验与防泄密契约，随存档持久化并受先看后写与可见性门禁保护。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};

  var CODE_LIKE_RE = /\bfunction(?:\s+[A-Za-z_$][\w$]*)?\s*\(|=>|<script\b|\beval\s*\(|\bnew\s+Function\b|\bimport\s*\(|\brequire\s*\(|\bjavascript\s*:|\bdocument\.cookie\b|\blocalStorage\b|\bipcRenderer\b|\belectronAPI\b/i;
  var PROTO_KEY_RE = /^(?:__proto__|prototype|constructor)$/i;
  var CREDENTIAL_KEY_RE = /^(?:api[_-]?key|secret[_-]?key|access[_-]?token|refresh[_-]?token|auth[_-]?token|bearer[_-]?token|private[_-]?key|client[_-]?secret|password|passwd|pwd|credentials?|authorization|cookie|session[_-]?token|x[_-]?api[_-]?key)$/i;
  var CREDENTIAL_PARENT_RE = /^(?:ai|api|auth|oauth|llm|provider|providers|relay|proxy|account|session|headers)$/i;
  var CREDENTIAL_CHILD_RE = /^(?:key|keys|token|tokens|secret|secrets|auth|authorization|cookie|headers|proxyKey|relayKey|fallbackKey|secondaryKey|primaryKey|masterKey)$/i;

  function isCredentialKey(keyName, parentSeg, inCredCtx) {
    var k = str(keyName);
    if (!k) return false;
    if (CREDENTIAL_KEY_RE.test(k)) return true;
    var hasCredParent = inCredCtx === true || !!(parentSeg && CREDENTIAL_PARENT_RE.test(str(parentSeg)));
    if (hasCredParent && CREDENTIAL_CHILD_RE.test(k)) return true;
    return false;
  }

  function isSensitivePath(segs) {
    if (!Array.isArray(segs)) return false;
    var inCredCtx = false;
    for (var i = 0; i < segs.length; i++) {
      var sg = String(segs[i]);
      var prev = i > 0 ? String(segs[i - 1]) : '';
      if (isCredentialKey(sg, prev, inCredCtx)) return true;
      if (CREDENTIAL_PARENT_RE.test(sg)) inCredCtx = true;
    }
    return false;
  }

  function segmentsInCredContext(segs) {
    if (!Array.isArray(segs)) return false;
    for (var i = 0; i < segs.length; i++) {
      if (CREDENTIAL_PARENT_RE.test(String(segs[i]))) return true;
    }
    return false;
  }

  var LEDGER_DEFAULT_CAP = 40;
  var LEDGER_MAX_CAP = 100;
  var LEDGER_NAME_MAX = 32;
  var LEDGER_DESC_MAX = 200;
  var LEDGER_PUBLIC_DESC_MAX = 160;
  var LEDGER_REASON_MAX = 200;
  var LEDGER_MAX_BYTES = 65536;
  var LEDGER_MAX_ARRAY = 500;
  var LEDGER_MAX_KEYS = 200;
  var EDIT_MAX_DEPTH = 6;
  var EDIT_MAX_BYTES = 32768;
  var EDIT_MAX_ARRAY = 500;

  var SKIP_GEOMETRY_KEYS = {
    polygon: 1, polygons: 1, coords: 1, coordinates: 1, geometry: 1,
    svgPath: 1, pixels: 1, tileCache: 1, bitmap: 1, base64: 1,
    portraitData: 1, imageData: 1, pathD: 1
  };
  var SKIP_INTERNAL_SEARCH_KEYS = {
    _indices: 1, _aiTelemetry: 1, _subcallTimings: 1, _rawMapBackup: 1,
    _memoryArchiveFull: 1, _historyIndex: 1, _saveSnapshotCache: 1
  };
  var CORE_ENTITY_ARRAYS = {
    chars: 1, facs: 1, armies: 1, parties: 1, classes: 1, items: 1
  };
  var CORE_IDENTITY_KEYS = {
    id: 1, name: 1, isPlayer: 1, factionId: 1, faction: 1, alive: 1, dead: 1,
    originKind: 1, visibility: 1, sourceVisibility: 1, publicBasis: 1, publicDescription: 1,
    hidden: 1, private: 1, secret: 1
  };
  var CORE_ROOT_COLLECTIONS = {
    chars: 1, facs: 1, armies: 1, parties: 1, classes: 1, items: 1,
    adminHierarchy: 1, officeTree: 1, officeChanges: 1, vars: 1, customLedgers: 1,
    culturalWorks: 1, letters: 1, activeSchemes: 1, allCharacters: 1,
    mapData: 1, map: 1, evtLog: 1, news: 1, knows: 1, timeline: 1,
    memorials: 1, activeEdicts: 1, currentIssues: 1, activeProjects: 1,
    activeDisasters: 1, activeWars: 1, treaties: 1, shijiHistory: 1,
    qijuHistory: 1, biannianItems: 1, conv: 1, commandOrders: 1,
    turnChanges: 1, guoku: 1, neitang: 1, neiku: 1, minxin: 1,
    population: 1, corruption: 1, huangwei: 1, huangquan: 1,
    eraState: 1, globalState: 1, affinityMap: 1, factionRelations: 1,
    factionRelationsMap: 1, harem: 1, families: 1, playerDecisions: 1,
    memoryArchive: 1, renli: 1, startContext: 1, playerInfo: 1,
    playerCharacterId: 1, playerCharId: 1, currentPlayerCharacterId: 1,
    playerFactionId: 1, playerName: 1, eraName: 1, startYear: 1,
    year: 1, month: 1, day: 1, running: 1, busy: 1, saveName: 1,
    clock: 1, simDay: 1, turn: 1, sid: 1, conf: 1, ai: 1
  };
  var STRUCTURAL_ARRAY_KEYS = {
    divisions: 1, children: 1, subRegions: 1, subdivisions: 1, subs: 1,
    positions: 1, regions: 1
  };
  var LEDGER_META_KEYS = {
    name: 1, kind: 1, description: 1, owner: 1, reason: 1, originKind: 1,
    createdTurn: 1, updatedTurn: 1, visibility: 1, sourceVisibility: 1,
    sourceMatterId: 1, publishedByMatterId: 1, publicBasis: 1, publicDescription: 1,
    hidden: 1, private: 1, secret: 1
  };
  var LEDGER_VISIBILITY_KEYS = {
    visibility: 1, sourceVisibility: 1, publicDescription: 1, publicBasis: 1,
    hidden: 1, private: 1, secret: 1
  };

  // 与 tm-referee-write-fallback.js 共享的多表引擎不变量红线：拦截并给出明确改道指引
  var GUARD_RULES = [
    { re: /^minxin(?:\.(?:trueIndex|value|perceivedIndex|overall|index))?$/i,
      reason: '这是聚合量（全国民心），不可经任意改直写；请改对应地块民心或走专门写口' },
    { re: /^population(?:\.(?:national(?:\.|$)|total$|registered$|fugitives$|hiddenCount$)|$)/i,
      reason: '这是聚合量（全国人口/户籍），不可经任意改直写；请以叶州户籍为准（调用 populationLoss 等地方写口）' },
    { re: /^corruption(?:\.(?:trueIndex|overall|perceivedIndex|value|index))?$/i,
      reason: '这是聚合量（全局吏治/腐败），不可经任意改直写；请改具体部门或走专门写口' },
    { re: /^(?:guoku|neitang|neiku)(?:\.|$)/i,
      reason: '国库/内帑属财政原账，不可经任意改直写；请走财政写口或报缺口（reportGap）' },
    { re: /^(?:huangwei|huangquan)(?:\.|$)/i,
      reason: '皇威/皇权属全局聚合势态，不可经任意改直写；请走专门写口或报缺口（reportGap）' },
    { re: /^eraState(?:\.|$)/i,
      reason: '朝代稳定属全局势态，不可经任意改直写；请改用 eraStability 写口' },
    { re: /^globalState\.taxPressure(?:\.|$)/i,
      reason: '全局税压属全局势态，不可经任意改直写；请改用 taxPressure 写口' },
    { re: /^timeline(?:\.|$)/i,
      reason: '时间线属排期账本，不可经任意改直写；请改用 timeline 或 case_review 写口' },
    { re: /^(?:news|knows)(?:\.|$)/i,
      reason: '三层消息与所知账本有专门传播与知情门禁，不可经任意改直写；请改用 message 写口' },
    { re: /^(?:evtLog|shijiHistory|qijuHistory|biannianItems|conv)(?:\.|$)/i,
      reason: '事件簿/史录/对话账本不可经任意改直写；公开事件与风闻请改用 message 写口，自建账册请用 createLedger' },
    { re: /^(?:affinityMap|factionRelations|factionRelationsMap|activeWars|treaties)(?:\.|$)/i,
      reason: '亲疏/战和/盟约属专门账本，不可经任意改直写；请改用 affinity 或 diplomacy 写口' },
    { re: /^chars\.[^.]+\.(?:loyalty|ambition|stress|intelligence|valor|military|administration|management|charisma|diplomacy|benevolence|legitimacy|location|personalGoals|personalGoal|titles)(?:\.|$)/i,
      reason: '人物心性/所在/目标/爵位已有专门写口 person，不可经任意改绕过' },
    { re: /^armies\.[^.]+\.(?:morale|training|supply|loyalty|soldiers|destination|location|garrison|faction|factionId)(?:\.|$)/i,
      reason: '军队数值与调防已有专门写口 army，不可经任意改绕过' },
    { re: /^facs\.[^.]+\.(?:strength|economy|succession|liege|relationType|tributeRate)(?:\.|$)/i,
      reason: '势力消长/继承/宗藩已有专门写口 fortune、succession、diplomacy，不可经任意改绕过' },
    { re: /^parties\.[^.]+\.(?:influence|cohesion|agenda|goals|alliedWith|conflictWith)(?:\.|$)/i,
      reason: '党派属性已有专门写口 partyFortune、partyAgenda、partyBond、partyChief，不可经任意改绕过' },
    { re: /^classes\.[^.]+\.(?:influence|demands|new_demands)(?:\.|$)/i,
      reason: '阶层属性已有专门写口 classInfluence、classDemand、classAlert，不可经任意改绕过' },
    { re: /^items\.[^.]+\.(?:owner|acquired)(?:\.|$)/i,
      reason: '物品易手已有专门写口 item，不可经任意改绕过' },
    { re: /^officeTree(?:\.|$).*\.(?:holder|holderId|actualHolders|actualHolderIds)(?:\.|$)/i,
      reason: '官职任职归属已有专门写口 office，不可经任意改绕过' },
    { re: /^(?:adminHierarchy|regionMap|provinceStats)(?:\.|$).*\.(?:governor|governorId|governorName|officialPosition)(?:\.|$)/i,
      reason: '地方长官任免已有专门写口 office，不可经任意改绕过' },
    { re: /^(?:playerCharacterId|playerCharId|currentPlayerCharacterId|playerFactionId|playerName|eraName|startYear|year|month|day|running|busy|saveName|turn|simDay|clock|startContext|sid|conf|ai)(?:\.|$)/i,
      reason: '玩家身份、系统时钟、回合与全局配置不可经任意改直写' }
  ];

  function str(v) { return v == null ? '' : String(v).trim(); }
  function pathUtils() { return TM.AIChange && TM.AIChange.PathUtils ? TM.AIChange.PathUtils : null; }
  function isScalar(v) { return v === null || typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean'; }
  function isPlainObject(v) {
    if (!v || Object.prototype.toString.call(v) !== '[object Object]') return false;
    var proto = Object.getPrototypeOf(v);
    return proto === null || !!(proto && Object.prototype.hasOwnProperty.call(proto, 'constructor') &&
      typeof proto.constructor === 'function' && proto.constructor.name === 'Object');
  }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function clip(s, n) {
    s = String(s == null ? '' : s);
    return s.length > n ? s.slice(0, n) + '…（共 ' + s.length + ' 字）' : s;
  }
  function hasOwn(obj, k) { return !!(obj && Object.prototype.hasOwnProperty.call(obj, k)); }

  function utf8ByteLength(s) {
    s = String(s || '');
    var bytes = 0;
    for (var i = 0; i < s.length; i++) {
      var code = s.charCodeAt(i);
      if (code < 0x80) bytes += 1;
      else if (code < 0x800) bytes += 2;
      else if (code >= 0xd800 && code <= 0xdbff) { bytes += 4; i++; }
      else bytes += 3;
    }
    return bytes;
  }

  function fnv1a(text) {
    var h = 2166136261;
    var s = String(text || '');
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return String(s.length) + ':' + (h >>> 0).toString(16);
  }

  function rawJsonByteLength(v) {
    try {
      var raw = JSON.stringify(v);
      return raw == null ? 0 : utf8ByteLength(raw);
    } catch (_e) {
      return Infinity;
    }
  }

  function safeStringify(v, maxLen, parentSeg, inCredCtx) {
    var seen = new WeakSet();
    var out = '';
    var rootCred = inCredCtx === true || !!(parentSeg && CREDENTIAL_PARENT_RE.test(str(parentSeg)));
    try {
      var redactObj = function(node, pSeg, credCtx) {
        if (node === null || node === undefined || typeof node !== 'object') return node;
        if (seen.has(node)) return '[Circular]';
        seen.add(node);
        var res;
        if (Array.isArray(node)) {
          res = node.map(function(el) { return redactObj(el, pSeg, credCtx); });
        } else {
          res = {};
          Object.keys(node).forEach(function(k) {
            if (isCredentialKey(k, pSeg, credCtx)) res[k] = '[REDACTED]';
            else res[k] = redactObj(node[k], k, credCtx || CREDENTIAL_PARENT_RE.test(k));
          });
        }
        seen.delete(node);
        return res;
      };
      out = JSON.stringify(redactObj(v, parentSeg || '', rootCred));
    } catch (_e) {
      out = String(v);
    }
    if (out == null) out = 'undefined';
    if (maxLen && out.length > maxLen) return out.slice(0, maxLen) + '…';
    return out;
  }

  function formatSegment(seg, isFirst) {
    if (typeof seg === 'number') return '[' + seg + ']';
    var s = String(seg);
    if (/^\d+$/.test(s) && !isFirst) return '[' + s + ']';
    if (!s || /[\s.\[\]"']/.test(s)) return '[' + JSON.stringify(s) + ']';
    return isFirst ? s : '.' + s;
  }

  function joinSegments(segs) {
    var out = '';
    for (var i = 0; i < segs.length; i++) {
      out += formatSegment(segs[i], i === 0);
    }
    return out;
  }

  function parsePathSegments(rawPath) {
    var s = str(rawPath);
    if (!s) return { ok: true, segments: [], hasQuoted: false };
    if (/^GM\.?$/i.test(s)) return { ok: true, segments: [], hasQuoted: false };
    var hasQuoted = /\[['"]/.test(s);
    if (!hasQuoted) {
      var U = pathUtils();
      var p = U && typeof U.normalizeCoreVarPath === 'function'
        ? U.normalizeCoreVarPath(s)
        : s.replace(/\s+/g, '').replace(/\[(\d+)\]/g, '.$1').replace(/^GM\./i, '');
      if (!p) return { ok: true, segments: [], hasQuoted: false };
      return { ok: true, segments: p.split('.').filter(function(x) { return x !== ''; }), hasQuoted: false, normalizedText: p };
    }
    // 支持带引号括号键，例如 customLedgers["淮安 漕运"].data[0]
    s = s.replace(/^GM\./i, '');
    var segs = [];
    var i = 0;
    while (i < s.length) {
      if (s[i] === '.') { i++; continue; }
      if (s[i] === '[') {
        i++;
        if (s[i] === '"' || s[i] === '\'') {
          var q = s[i++];
          var buf = '';
          while (i < s.length && s[i] !== q) {
            if (s[i] === '\\' && i + 1 < s.length) { buf += s[i + 1]; i += 2; }
            else { buf += s[i++]; }
          }
          if (s[i] !== q || s[i + 1] !== ']') return { ok: false, error: '路径括号引号未闭合：' + rawPath };
          i += 2;
          segs.push(buf);
        } else {
          var close = s.indexOf(']', i);
          if (close < 0) return { ok: false, error: '路径方括号未闭合：' + rawPath };
          var inner = s.slice(i, close).trim();
          if (!inner) return { ok: false, error: '路径存在空方括号：' + rawPath };
          segs.push(inner);
          i = close + 1;
        }
      } else {
        var start = i;
        while (i < s.length && s[i] !== '.' && s[i] !== '[') i++;
        var token = s.slice(start, i).trim();
        if (token) segs.push(token);
      }
    }
    if (segs.length && /^factions$/i.test(segs[0])) segs[0] = 'facs';
    if (segs.length >= 2 && /^(?:variables|var|变量|變量)$/i.test(segs[0])) segs[0] = 'vars';
    return { ok: true, segments: segs, hasQuoted: true };
  }

  function expandMeasureShortcut(game, segs) {
    if (!game || !game.vars || typeof game.vars !== 'object' || !segs.length) return segs;
    if (segs.length === 1 && hasOwn(game.vars, segs[0]) && game.vars[segs[0]] && typeof game.vars[segs[0]] === 'object' && hasOwn(game.vars[segs[0]], 'value')) {
      return ['vars', segs[0], 'value'];
    }
    if (segs.length === 2 && segs[0] === 'vars' && hasOwn(game.vars, segs[1]) && game.vars[segs[1]] && typeof game.vars[segs[1]] === 'object' && hasOwn(game.vars[segs[1]], 'value')) {
      return ['vars', segs[1], 'value'];
    }
    return segs;
  }

  function findInArrayStrict(arr, seg, pathSoFar) {
    if (/^\d+$/.test(seg)) {
      var idx = Number(seg);
      if (!Number.isInteger(idx) || idx < 0) return { error: '非法数组下标：' + seg };
      if (idx >= arr.length) return { index: idx, exists: false, outOfBounds: true, value: undefined };
      return { index: idx, exists: true, value: arr[idx] };
    }
    var byId = [];
    for (var i = 0; i < arr.length; i++) {
      var it = arr[i];
      if (it && typeof it === 'object' && it.id != null && String(it.id) === seg) byId.push({ index: i, value: it });
    }
    if (byId.length === 1) return { index: byId[0].index, exists: true, value: byId[0].value, matchedBy: 'id' };
    if (byId.length > 1) {
      return { error: '路径「' + (pathSoFar || 'root') + '」中存在 ' + byId.length + ' 项重复编号「' + seg + '」，请改用数组下标' };
    }
    var byName = [];
    for (var j = 0; j < arr.length; j++) {
      var item = arr[j];
      if (item && typeof item === 'object' && item.name != null && String(item.name) === seg) byName.push({ index: j, value: item });
    }
    if (byName.length === 1) return { index: byName[0].index, exists: true, value: byName[0].value, matchedBy: 'name' };
    if (byName.length > 1) {
      var ids = byName.map(function(h) { return h.value && h.value.id != null ? String(h.value.id) : ('[' + h.index + ']'); }).join('、');
      return { error: '路径「' + (pathSoFar || 'root') + '」中存在 ' + byName.length + ' 项同名「' + seg + '」（' + ids + '），请改用稳定编号或数组下标' };
    }
    return { index: -1, exists: false, value: undefined };
  }

  function canonicalArraySegment(parentArr, idx, elem, parentSeg) {
    if (elem && typeof elem === 'object' && elem.id != null) {
      var sid = String(elem.id);
      if (/^[A-Za-z0-9_-]{1,64}$/.test(sid)) {
        var count = 0;
        for (var i = 0; i < parentArr.length; i++) {
          if (parentArr[i] && typeof parentArr[i] === 'object' && String(parentArr[i].id) === sid) count++;
        }
        if (count === 1 && (CORE_ENTITY_ARRAYS[parentSeg] || parentSeg === 'divisions' || parentSeg === 'regions')) {
          return sid;
        }
      }
    }
    return idx;
  }

  /**
   * 严格路径解析：支持对象键、数组下标、唯一 id / 唯一 name（同名冲突立即报错，绝不静默误认）。
   */
  function resolvePath(game, rawPath, opts) {
    opts = opts || {};
    if (!game || typeof game !== 'object') return { ok: false, error: '当前世界未就绪' };
    var parsed = parsePathSegments(rawPath);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    var segs = parsed.segments.slice();
    if (opts.expandVarShortcut) segs = expandMeasureShortcut(game, segs);
    if (!segs.length) {
      return {
        ok: true,
        isRoot: true,
        segments: [],
        canonicalSegments: [],
        normPath: '',
        canonicalPath: '',
        parentPath: '',
        parent: null,
        key: null,
        exists: true,
        value: game
      };
    }

    var cur = game;
    var parent = null;
    var lastKey = null;
    var canonicalSegs = [];
    var normSegs = [];
    for (var i = 0; i < segs.length; i++) {
      var seg = String(segs[i]);
      if (PROTO_KEY_RE.test(seg)) return { ok: false, error: '路径包含非法原型键：' + seg };
      var isLast = i === segs.length - 1;
      var prevSeg = i > 0 ? String(segs[i - 1]) : '';
      if (Array.isArray(cur)) {
        var hit = findInArrayStrict(cur, seg, joinSegments(normSegs));
        if (hit.error) return { ok: false, error: hit.error };
        if (!hit.exists) {
          if (isLast) {
            normSegs.push(hit.outOfBounds ? hit.index : seg);
            canonicalSegs.push(hit.outOfBounds ? hit.index : seg);
            return {
              ok: true,
              isRoot: false,
              segments: normSegs,
              canonicalSegments: canonicalSegs,
              normPath: joinSegments(normSegs),
              canonicalPath: joinSegments(canonicalSegs),
              parentPath: joinSegments(canonicalSegs.slice(0, -1)),
              parent: cur,
              key: hit.outOfBounds ? hit.index : seg,
              exists: false,
              outOfBounds: !!hit.outOfBounds,
              value: undefined
            };
          }
          return { ok: false, error: '路径段「' + seg + '」在「' + (joinSegments(normSegs) || 'GM') + '」中不存在' };
        }
        var cSeg = canonicalArraySegment(cur, hit.index, hit.value, prevSeg);
        normSegs.push(hit.matchedBy ? seg : hit.index);
        canonicalSegs.push(cSeg);
        parent = cur;
        lastKey = hit.index;
        cur = hit.value;
      } else if (cur && typeof cur === 'object') {
        var exists = hasOwn(cur, seg);
        normSegs.push(seg);
        canonicalSegs.push(seg);
        if (!exists) {
          if (isLast) {
            return {
              ok: true,
              isRoot: false,
              segments: normSegs,
              canonicalSegments: canonicalSegs,
              normPath: joinSegments(normSegs),
              canonicalPath: joinSegments(canonicalSegs),
              parentPath: joinSegments(canonicalSegs.slice(0, -1)),
              parent: cur,
              key: seg,
              exists: false,
              value: undefined
            };
          }
          return { ok: false, error: '路径段「' + seg + '」在「' + (joinSegments(normSegs.slice(0, -1)) || 'GM') + '」中不存在' };
        }
        parent = cur;
        lastKey = seg;
        cur = cur[seg];
      } else {
        return { ok: false, error: '路径「' + joinSegments(normSegs) + '」不是对象或数组，无法继续向下访问「' + seg + '」' };
      }
    }

    return {
      ok: true,
      isRoot: false,
      segments: normSegs,
      canonicalSegments: canonicalSegs,
      normPath: joinSegments(normSegs),
      canonicalPath: joinSegments(canonicalSegs),
      parentPath: joinSegments(canonicalSegs.slice(0, -1)),
      parent: parent,
      key: lastKey,
      exists: true,
      value: cur
    };
  }

  // ─── 1. 通用世界探索（ls / read / grep / diff） ───
  function isPathSensitive(game, rawPath) {
    var parsed = parsePathSegments(rawPath);
    if (parsed.ok && isSensitivePath(parsed.segments)) return true;
    var res = resolvePath(game, rawPath, { expandVarShortcut: false });
    if (res.ok && isSensitivePath(res.canonicalSegments)) return true;
    return false;
  }

  function summarizeValue(val, keyName, parentSeg, inCredCtx) {
    var credCtx = inCredCtx === true || !!(parentSeg && CREDENTIAL_PARENT_RE.test(str(parentSeg)));
    if (keyName && isCredentialKey(keyName, parentSeg, credCtx)) return '[敏感字段已隐藏]';
    if (keyName && SKIP_GEOMETRY_KEYS[keyName]) {
      return Array.isArray(val) ? '[几何数组已省略，' + val.length + ' 项]' : '[几何/二进制数据已省略]';
    }
    if (val === null) return 'null';
    if (val === undefined) return 'undefined';
    var t = typeof val;
    if (t === 'number' || t === 'boolean') return t + ' = ' + String(val);
    if (t === 'string') {
      if (keyName === 'd' && val.length > 400) return 'string(' + val.length + ' 字，矢量路径已省略)';
      return 'string(' + val.length + ') = ' + JSON.stringify(clip(val, 72));
    }
    var nextCredCtx = credCtx || !!(keyName && CREDENTIAL_PARENT_RE.test(str(keyName)));
    if (Array.isArray(val)) {
      var preview = val.slice(0, 3).map(function(el) {
        if (el && typeof el === 'object') {
          var id = el.id != null ? String(el.id) : '';
          var nm = str(el.name || el.title || el.label || el.type);
          if (id && nm && id !== nm) return id + ':' + clip(nm, 20);
          if (nm) return clip(nm, 24);
          if (id) return id;
          return '{' + Object.keys(el).filter(function(k) { return !isCredentialKey(k, keyName, nextCredCtx); }).slice(0, 3).join(',') + '}';
        }
        return clip(JSON.stringify(el), 24);
      }).join(', ');
      return 'array(' + val.length + ')' + (val.length ? ' [' + preview + (val.length > 3 ? ', …' : '') + ']' : ' []');
    }
    if (t === 'object') {
      var ks = Object.keys(val).filter(function(k) { return !isCredentialKey(k, keyName, nextCredCtx); });
      return 'object(' + ks.length + ')' + (ks.length ? ' {' + ks.slice(0, 5).join(', ') + (ks.length > 5 ? ', …' : '') + '}' : ' {}');
    }
    return t;
  }

  function compactRender(val, depth, maxDepth, keyName, seen, parentSeg, inCredCtx) {
    var credCtx = inCredCtx === true || !!(parentSeg && CREDENTIAL_PARENT_RE.test(str(parentSeg)));
    if (keyName && isCredentialKey(keyName, parentSeg, credCtx)) return '[REDACTED]';
    if (keyName && SKIP_GEOMETRY_KEYS[keyName]) {
      return Array.isArray(val) ? ('[几何数组已省略: ' + val.length + ' 项]') : '[几何数据已省略]';
    }
    if (val === null || val === undefined || typeof val === 'number' || typeof val === 'boolean') return val;
    if (typeof val === 'string') {
      if (keyName === 'd' && val.length > 400) return '[矢量路径已省略: ' + val.length + ' 字]';
      return val.length > 600 ? val.slice(0, 600) + '…（共 ' + val.length + ' 字）' : val;
    }
    if (typeof val !== 'object') return '[' + typeof val + ']';
    if (seen.has(val)) return '[Circular]';
    if (depth >= maxDepth) {
      return Array.isArray(val) ? ('[array(' + val.length + ')]') : ('{object(' + Object.keys(val).length + ' keys)}');
    }
    seen.add(val);
    var nextCredCtx = credCtx || !!(keyName && CREDENTIAL_PARENT_RE.test(str(keyName)));
    var out;
    if (Array.isArray(val)) {
      var cap = Math.min(val.length, 25);
      out = [];
      for (var i = 0; i < cap; i++) out.push(compactRender(val[i], depth + 1, maxDepth, '', seen, keyName, nextCredCtx));
      if (val.length > cap) out.push('…（其余 ' + (val.length - cap) + ' 项请用 offset/limit 分页查）');
    } else {
      out = {};
      var keys = Object.keys(val);
      var kCap = Math.min(keys.length, 40);
      for (var j = 0; j < kCap; j++) {
        var k = keys[j];
        out[k] = compactRender(val[k], depth + 1, maxDepth, k, seen, keyName, nextCredCtx);
      }
      if (keys.length > kCap) out['…'] = '其余 ' + (keys.length - kCap) + ' 键请用 offset/limit 分页查';
    }
    seen.delete(val);
    return out;
  }

  function explore(game, opts) {
    opts = opts || {};
    var rawPath = str(opts.path);
    var prefix = str(opts.prefix).toLowerCase();
    var includeInternal = opts.includeInternal === true;
    var offset = Math.max(0, Math.floor(Number(opts.offset) || 0));
    var limit = Math.max(1, Math.min(100, Math.floor(Number(opts.limit) || 40)));

    if (rawPath && isPathSensitive(game, rawPath)) {
      return { ok: false, reason: '敏感凭据路径不可探索' };
    }
    var res = resolvePath(game, rawPath);
    if (!res.ok) return { ok: false, reason: res.error };
    if (!res.exists) return { ok: false, reason: '路径「' + (rawPath || 'GM') + '」不存在' };
    if (isSensitivePath(res.canonicalSegments)) return { ok: false, reason: '敏感凭据路径不可探索' };
    var target = res.value;
    var labelPath = res.canonicalPath || 'GM';
    var curParentSeg = res.canonicalSegments.length ? String(res.canonicalSegments[res.canonicalSegments.length - 1]) : '';
    var curCredCtx = segmentsInCredContext(res.canonicalSegments);

    if (Array.isArray(target)) {
      var indices = [];
      for (var i = 0; i < target.length; i++) {
        var rowLabel = summarizeValue(target[i], '', curParentSeg, curCredCtx);
        if (!prefix || rowLabel.toLowerCase().indexOf(prefix) >= 0 || String(i) === prefix) {
          indices.push({ idx: i, summary: rowLabel });
        }
      }
      var slice = indices.slice(offset, offset + limit);
      var lines = ['【目录·' + labelPath + '】array（共 ' + target.length + ' 项' + (prefix ? '，筛选命中 ' + indices.length + ' 项' : '') + '；展示 ' + offset + '～' + (offset + slice.length) + '）'];
      slice.forEach(function(item) {
        lines.push('· [' + item.idx + '] ' + item.summary);
      });
      if (offset + slice.length < indices.length) {
        lines.push('（尚余 ' + (indices.length - offset - slice.length) + ' 项，可传 offset=' + (offset + slice.length) + ' 继续翻页）');
      }
      return { ok: true, text: lines.join('\n'), path: labelPath, total: indices.length };
    }

    if (target && typeof target === 'object') {
      var keys = Object.keys(target).filter(function(k) {
        if (isCredentialKey(k, curParentSeg, curCredCtx)) return false;
        if (!includeInternal && k.charAt(0) === '_') return false;
        if (prefix && k.toLowerCase().indexOf(prefix) < 0) return false;
        return true;
      });
      var kSlice = keys.slice(offset, offset + limit);
      var oLines = ['【目录·' + labelPath + '】object（共 ' + keys.length + ' 键' + (includeInternal ? '，含内部键' : '，未含 _ 开头内部键') + '；展示 ' + offset + '～' + (offset + kSlice.length) + '）'];
      kSlice.forEach(function(k) {
        oLines.push('· ' + k + ': ' + summarizeValue(target[k], k, curParentSeg, curCredCtx));
      });
      if (offset + kSlice.length < keys.length) {
        oLines.push('（尚余 ' + (keys.length - offset - kSlice.length) + ' 键，可传 offset=' + (offset + kSlice.length) + ' 继续翻页）');
      }
      return { ok: true, text: oLines.join('\n'), path: labelPath, total: keys.length };
    }

    var prevSeg = res.canonicalSegments.length > 1 ? String(res.canonicalSegments[res.canonicalSegments.length - 2]) : '';
    return {
      ok: true,
      text: '【目录·' + labelPath + '】' + summarizeValue(target, String(res.key || ''), prevSeg, curCredCtx),
      path: labelPath,
      total: 1
    };
  }

  function readPath(game, rawPath, opts) {
    opts = opts || {};
    var pStr = str(rawPath);
    if (!pStr) return { ok: false, reason: '须写明要查的路径（path）' };
    if (isPathSensitive(game, pStr)) {
      return { ok: false, reason: '敏感凭据字段不可读取' };
    }
    var res = resolvePath(game, pStr, { expandVarShortcut: false });
    if (!res.ok) return { ok: false, reason: res.error };
    if (!res.exists) {
      // 允许裸量名或 vars.某量 兜底查 .value
      var resAlt = resolvePath(game, pStr, { expandVarShortcut: true });
      if (resAlt.ok && resAlt.exists) res = resAlt;
      else return { ok: false, reason: '未找到路径「' + pStr + '」' };
    }
    if (isSensitivePath(res.canonicalSegments)) {
      return { ok: false, reason: '敏感凭据字段不可读取' };
    }

    var offset = Math.max(0, Math.floor(Number(opts.offset) || 0));
    var depth = Math.max(1, Math.min(6, Math.floor(Number(opts.depth) || 3)));
    var keysOnly = opts.keysOnly === true;
    var val = res.value;
    var labelPath = res.canonicalPath || 'GM';
    var curParentSeg = res.canonicalSegments.length ? String(res.canonicalSegments[res.canonicalSegments.length - 1]) : '';
    var curCredCtx = segmentsInCredContext(res.canonicalSegments);

    if (typeof val === 'string') {
      var charLimit = Math.max(100, Math.min(12000, Math.floor(Number(opts.limit) || 3200)));
      var part = val.slice(offset, offset + charLimit);
      var more = offset + part.length < val.length;
      return {
        ok: true,
        path: labelPath,
        text: '【字段·' + labelPath + '】string（共 ' + val.length + ' 字；展示 ' + offset + '～' + (offset + part.length) + '）\n' +
          part + (more ? '\n（尚余 ' + (val.length - offset - part.length) + ' 字，可传 offset=' + (offset + part.length) + ' 继续查读）' : '')
      };
    }

    if (isScalar(val)) {
      return { ok: true, path: labelPath, text: '【字段·' + labelPath + '】' + JSON.stringify(val) };
    }

    if (Array.isArray(val)) {
      var aLimit = Math.max(1, Math.min(100, Math.floor(Number(opts.limit) || 30)));
      var aSlice = val.slice(offset, offset + aLimit);
      var aLines = ['【字段·' + labelPath + '】array（共 ' + val.length + ' 项；展示 ' + offset + '～' + (offset + aSlice.length) + '，depth=' + depth + '）'];
      aSlice.forEach(function(item, i) {
        var idx = offset + i;
        var rendered = keysOnly ? summarizeValue(item, '', curParentSeg, curCredCtx) : safeStringify(compactRender(item, 0, depth, '', new WeakSet(), curParentSeg, curCredCtx), 800, curParentSeg, curCredCtx);
        aLines.push('[' + idx + '] ' + rendered);
      });
      if (offset + aSlice.length < val.length) {
        aLines.push('（尚余 ' + (val.length - offset - aSlice.length) + ' 项，可传 offset=' + (offset + aSlice.length) + ' 继续查读）');
      }
      return { ok: true, path: labelPath, text: aLines.join('\n') };
    }

    if (val && typeof val === 'object') {
      var oKeys = Object.keys(val).filter(function(k) { return !isCredentialKey(k, curParentSeg, curCredCtx); });
      var oLimit = Math.max(1, Math.min(100, Math.floor(Number(opts.limit) || 30)));
      var oSlice = oKeys.slice(offset, offset + oLimit);
      var oLines = ['【字段·' + labelPath + '】object（共 ' + oKeys.length + ' 键；展示 ' + offset + '～' + (offset + oSlice.length) + '，depth=' + depth + '）'];
      if (keysOnly) {
        oSlice.forEach(function(k) { oLines.push('· ' + k + ': ' + summarizeValue(val[k], k, curParentSeg, curCredCtx)); });
      } else {
        var subset = {};
        oSlice.forEach(function(k) {
          subset[k] = compactRender(val[k], 0, depth, k, new WeakSet(), curParentSeg, curCredCtx);
        });
        oLines.push(safeStringify(subset, 12000, curParentSeg, curCredCtx));
      }
      if (offset + oSlice.length < oKeys.length) {
        oLines.push('（尚余 ' + (oKeys.length - offset - oSlice.length) + ' 键，可传 offset=' + (offset + oSlice.length) + ' 继续查读）');
      }
      return { ok: true, path: labelPath, text: oLines.join('\n') };
    }

    return { ok: true, path: labelPath, text: '【字段·' + labelPath + '】' + String(val) };
  }

  function compileSearchMatcher(query, useRegex) {
    var q = str(query);
    if (!q) return { error: '缺检索关键词（query）' };
    if (q.length > 120) return { error: '检索关键词不可超过 120 字' };
    if (!useRegex) {
      var low = q.toLowerCase();
      return {
        find: function(s) {
          var idx = s.toLowerCase().indexOf(low);
          return idx >= 0 ? { index: idx, length: low.length } : null;
        }
      };
    }
    // 严格拦截灾难性/多项式回溯 ReDoS 风险模式：
    //   1. 禁止反向引用 \1..9 与环视 (?= / (?! / (?<= / (?<!
    //   2. 禁止任何括号分组后直接挂重复量词（如 (a+)+、(a|aa)+、(ab|a)*、(x){2,} 等）
    //   3. 按顶层 | 分支逐段核验：单分支至多 1 处无界量词（+ / * / {m,}）、至多 3 处 ? 量词、至多 2 处有界 {m,n} 且上限 <= 20，保证线性时间匹配
    if (/\\[1-9]|\(\?[=!<]/.test(q)) {
      return { error: '正则表达式不允许使用反向引用或环视断言，请简化模式' };
    }
    if (/\)(?:\s*)[+*?{]/.test(q)) {
      return { error: '正则表达式不允许对分组施加量词（防回溯超时，如 (a|aa)+ 或 (a+)+），请简化模式' };
    }
    var branches = [];
    var curBranch = '';
    var parenDepth = 0;
    var inCharClass = false;
    for (var bi = 0; bi < q.length; bi++) {
      var ch = q[bi];
      if (ch === '\\' && bi + 1 < q.length) { curBranch += ch + q[bi + 1]; bi++; continue; }
      if (ch === '[' && !inCharClass) { inCharClass = true; curBranch += ch; continue; }
      if (ch === ']' && inCharClass) { inCharClass = false; curBranch += ch; continue; }
      if (!inCharClass) {
        if (ch === '(') parenDepth++;
        else if (ch === ')' && parenDepth > 0) parenDepth--;
        else if (ch === '|' && parenDepth === 0) { branches.push(curBranch); curBranch = ''; continue; }
      }
      curBranch += ch;
    }
    branches.push(curBranch);
    for (var bj = 0; bj < branches.length; bj++) {
      var br = branches[bj];
      var brUnbounded = 0;
      var brOptional = 0;
      var brBounded = 0;
      var inCls = false;
      for (var ci = 0; ci < br.length; ci++) {
        var c = br[ci];
        if (c === '\\' && ci + 1 < br.length) { ci++; continue; }
        if (c === '[' && !inCls) { inCls = true; continue; }
        if (c === ']' && inCls) { inCls = false; continue; }
        if (inCls) continue;
        if (c === '+' || c === '*') {
          brUnbounded++;
        } else if (c === '?') {
          var prevC = ci > 0 ? br[ci - 1] : '';
          if (prevC !== '(' && prevC !== '+' && prevC !== '*' && prevC !== '?' && prevC !== '}') brOptional++;
        } else if (c === '{') {
          var closeBrace = br.indexOf('}', ci + 1);
          if (closeBrace > ci + 1) {
            var qSpec = br.slice(ci + 1, closeBrace);
            var qm = qSpec.match(/^(\d+)(?:,(\d*))?$/);
            if (qm) {
              var loQ = parseInt(qm[1], 10);
              var hasComma = qSpec.indexOf(',') >= 0;
              var hiQ = hasComma ? (qm[2] === '' ? Infinity : parseInt(qm[2], 10)) : loQ;
              if (!isFinite(hiQ)) {
                brUnbounded++;
              } else {
                brBounded++;
                if (hiQ > 20 || loQ > 20) {
                  return { error: '正则表达式重复次数上限不可超过 20（防回溯超时），请简化模式' };
                }
              }
              ci = closeBrace;
            }
          }
        }
      }
      if (brUnbounded > 1) {
        return { error: '正则表达式单个分支至多包含 1 处无界量词（防多项式回溯），请简化模式' };
      }
      if (brOptional > 3 || brBounded > 2) {
        return { error: '正则表达式单个分支量词过多（防回溯超时），请简化模式' };
      }
    }
    try {
      var re = new RegExp(q, 'i');
      return {
        find: function(s) {
          var m = re.exec(s);
          return m ? { index: m.index, length: m[0] ? m[0].length : 0 } : null;
        }
      };
    } catch (e) {
      return { error: '正则表达式语法错误：' + str(e && e.message || e) };
    }
  }

  function matchLongString(s, matcher, deadline) {
    var CHUNK = 4096;
    var OVERLAP = 256;
    var MAX_SCAN = 262144;
    var cap = Math.min(s.length, MAX_SCAN);
    if (cap <= CHUNK) {
      var direct = matcher.find(s.slice(0, cap));
      return direct ? { offset: direct.index, length: direct.length, truncatedScan: s.length > MAX_SCAN } : null;
    }
    var step = CHUNK - OVERLAP;
    for (var pos = 0; pos < cap; pos += step) {
      if (Date.now() > deadline) return { timedOut: true };
      var slice = s.slice(pos, Math.min(cap, pos + CHUNK));
      var hit = matcher.find(slice);
      if (hit) {
        return { offset: pos + hit.index, length: hit.length, truncatedScan: s.length > MAX_SCAN };
      }
      if (pos + CHUNK >= cap) break;
    }
    return null;
  }

  function formatMatchPreview(s, offset, length) {
    if (s.length <= 120) return s;
    var start = Math.max(0, offset - 36);
    var end = Math.min(s.length, Math.max(start + 100, offset + length + 36));
    var snip = (start > 0 ? '…' : '') + s.slice(start, end) + (end < s.length ? '…' : '');
    return snip + '（offset=' + offset + '，共 ' + s.length + ' 字）';
  }

  function search(game, opts) {
    opts = opts || {};
    var matcher = compileSearchMatcher(opts.query, opts.regex === true);
    if (matcher.error) return { ok: false, reason: matcher.error };
    var rootPath = str(opts.path);
    var includeInternal = opts.includeInternal === true;
    var offset = Math.max(0, Math.floor(Number(opts.offset) || 0));
    var limit = Math.max(1, Math.min(80, Math.floor(Number(opts.limit) || 25)));

    if (rootPath && isPathSensitive(game, rootPath)) {
      return { ok: false, reason: '敏感凭据路径不可检索' };
    }
    var startRes = resolvePath(game, rootPath);
    if (!startRes.ok) return { ok: false, reason: startRes.error };
    if (!startRes.exists) return { ok: false, reason: '检索子树「' + rootPath + '」不存在' };
    if (isSensitivePath(startRes.canonicalSegments)) {
      return { ok: false, reason: '敏感凭据路径不可检索' };
    }

    var rootAllowsInternal = includeInternal || startRes.canonicalSegments.some(function(sg) {
      return String(sg).charAt(0) === '_';
    });

    var MAX_COLLECT = 200;
    var MAX_NODES = 40000;
    var MAX_DEPTH = 12;
    var deadline = Date.now() + 250;
    var hits = [];
    var visited = new WeakSet();
    var nodes = 0;
    var truncated = false;

    function walk(val, segs, depth, entityHint) {
      if (hits.length >= MAX_COLLECT || nodes >= MAX_NODES || depth > MAX_DEPTH) {
        if (hits.length >= MAX_COLLECT || nodes >= MAX_NODES) truncated = true;
        return;
      }
      if ((nodes & 255) === 0 && Date.now() > deadline) {
        truncated = true;
        return;
      }
      nodes++;
      if (val === null || val === undefined) return;
      if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
        var s = String(val);
        var found = matchLongString(s, matcher, deadline);
        if (found && found.timedOut) { truncated = true; return; }
        if (found) {
          hits.push({
            path: joinSegments(segs) || 'GM',
            hint: entityHint,
            preview: formatMatchPreview(s, found.offset, found.length)
          });
        }
        return;
      }
      if (typeof val !== 'object') return;
      if (visited.has(val)) return;
      visited.add(val);

      if (Array.isArray(val)) {
        var parentSeg = segs.length ? String(segs[segs.length - 1]) : '';
        for (var i = 0; i < val.length; i++) {
          if (hits.length >= MAX_COLLECT || nodes >= MAX_NODES || Date.now() > deadline) { truncated = true; break; }
          var el = val[i];
          var cSeg = canonicalArraySegment(val, i, el, parentSeg);
          var nextHint = entityHint;
          if (!nextHint && el && typeof el === 'object' && (el.name || el.title) && CORE_ENTITY_ARRAYS[parentSeg]) {
            nextHint = str(el.name || el.title);
          }
          walk(el, segs.concat([cSeg]), depth + 1, nextHint);
        }
        return;
      }

      var curParentSeg = segs.length ? String(segs[segs.length - 1]) : '';
      var curCredCtx = segmentsInCredContext(segs);
      var keys = Object.keys(val);
      for (var j = 0; j < keys.length; j++) {
        if (hits.length >= MAX_COLLECT || nodes >= MAX_NODES || Date.now() > deadline) { truncated = true; break; }
        var k = keys[j];
        if (isCredentialKey(k, curParentSeg, curCredCtx)) continue;
        if (SKIP_GEOMETRY_KEYS[k]) continue;
        if (k === 'd' && typeof val[k] === 'string' && val[k].length > 400) continue;
        if (depth === 0 && !rootPath && SKIP_INTERNAL_SEARCH_KEYS[k]) continue;
        if (!rootAllowsInternal && k.charAt(0) === '_') continue;
        var nextSegs = segs.concat([k]);
        if (matcher.find(k)) {
          hits.push({
            path: joinSegments(nextSegs),
            hint: entityHint,
            preview: '[键名命中] ' + summarizeValue(val[k], k, curParentSeg, curCredCtx)
          });
          if (hits.length >= MAX_COLLECT) { truncated = true; break; }
        }
        walk(val[k], nextSegs, depth + 1, entityHint);
      }
    }

    walk(startRes.value, startRes.canonicalSegments.slice(), 0, '');

    if (!hits.length) {
      return {
        ok: true,
        total: 0,
        truncated: truncated,
        text: '在「' + (startRes.canonicalPath || 'GM') + '」全量检索未命中「' + str(opts.query) + '」' +
          (rootAllowsInternal ? '' : '（默认跳过 _ 内部键，可传 includeInternal=true 重搜）') + '。'
      };
    }

    var page = hits.slice(offset, offset + limit);
    var lines = ['【全局检索·' + (startRes.canonicalPath || 'GM') + '】命中 ' + hits.length + (truncated ? '+（已达单次扫描上限）' : '') +
      ' 条；展示 ' + offset + '～' + (offset + page.length) + '：'];
    page.forEach(function(h) {
      lines.push('· ' + h.path + (h.hint ? '（' + h.hint + '）' : '') + ' = ' + h.preview);
    });
    if (offset + page.length < hits.length) {
      lines.push('（尚余 ' + (hits.length - offset - page.length) + ' 条，可传 offset=' + (offset + page.length) + ' 继续翻页）');
    }
    return { ok: true, total: hits.length, truncated: truncated, text: lines.join('\n') };
  }

  function formatDiff(book, opts) {
    opts = opts || {};
    if (!book || typeof book.list !== 'function') {
      return { ok: true, text: '【会话变动账】当前会话尚未接入落账簿。', total: 0 };
    }
    var matter = str(opts.matter);
    var tool = str(opts.tool);
    var allowed = Array.isArray(opts.allowedMatters) ? opts.allowedMatters : null;
    var offset = Math.max(0, Math.floor(Number(opts.offset) || 0));
    var limit = Math.max(1, Math.min(100, Math.floor(Number(opts.limit) || 40)));

    var rows = book.list().filter(function(r) {
      if (!r) return false;
      if (allowed && allowed.indexOf(str(r.matter)) < 0) return false;
      if (matter && str(r.matter) !== matter) return false;
      if (tool && str(r.tool) !== tool) return false;
      return true;
    });

    if (!rows.length) {
      return { ok: true, text: '【会话变动账】尚无符合条件的已落账目（共 0 笔）。', total: 0 };
    }

    var byMatter = Object.create(null);
    rows.forEach(function(r) {
      var m = str(r.matter) || '未归件';
      byMatter[m] = (byMatter[m] || 0) + 1;
    });
    var summaryBits = Object.keys(byMatter).map(function(m) { return m + ':' + byMatter[m]; }).join('、');
    var page = rows.slice(offset, offset + limit);
    var lines = ['【会话变动账】共 ' + rows.length + ' 笔（' + summaryBits + '）；展示 ' + offset + '～' + (offset + page.length) + '：'];
    page.forEach(function(r) {
      var head = '· [' + (r.receipt || '?') + '] 第' + (r.round || '?') + '轮 · ' + (r.matter || '?') + ' · ' + (r.tool || '?');
      if (r.path) {
        var bStr = r.before !== undefined ? safeStringify(r.before, 100) : 'undefined';
        var aStr = r.after !== undefined ? safeStringify(r.after, 100) : 'undefined';
        head += ' | ' + r.path + ' (' + (r.op || 'edit') + '): ' + bStr + ' → ' + aStr;
      } else if (r.ledger) {
        head += ' | customLedgers.' + r.ledger + (r.kind ? ' (' + r.kind + ')' : '') + (r.visibility ? ' [' + r.visibility + ']' : '');
      } else if (r.key && r.value !== undefined) {
        head += ' | ' + r.key + ' = ' + safeStringify(r.value, 80);
      } else {
        var copyRow = {};
        Object.keys(r).forEach(function(k) {
          if (k === 'matter' || k === 'tool' || k === 'field' || k === 'receipt' || k === 'round' || k === 'moves' || k === 'landed') return;
          copyRow[k] = r[k];
        });
        head += ' | ' + safeStringify(copyRow, 180);
      }
      if (r.slip) head += ' [⚠回执异常:' + r.slip + ']';
      lines.push(head);
    });
    if (offset + page.length < rows.length) {
      lines.push('（尚余 ' + (rows.length - offset - page.length) + ' 笔，可传 offset=' + (offset + page.length) + ' 继续翻页）');
    }
    return { ok: true, text: lines.join('\n'), total: rows.length };
  }

  // ─── 2. 动态结构化账册（GM.customLedgers） ───
  function ledgerCapOf(game, cfg) {
    var raw = cfg && cfg.conf && cfg.conf.refereeLedgerCap;
    if (raw == null && game && game.conf) raw = game.conf.refereeLedgerCap;
    if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1) {
      return Math.min(LEDGER_MAX_CAP, raw);
    }
    return LEDGER_DEFAULT_CAP;
  }

  function normalizeLedgerName(raw) {
    var s = str(raw);
    if (!s || s.length > LEDGER_NAME_MAX) return '';
    if (/[\u0000-\u001f.<>\[\]{}|\\/"']/.test(s) || s.charAt(0) === '_') return '';
    if (PROTO_KEY_RE.test(s)) return '';
    return s;
  }

  function isLedgerPublicVisible(entry) {
    if (!entry || typeof entry !== 'object') return false;
    if (entry.originKind !== 'referee-ledger') return false;
    if (entry.hidden || entry.private || entry.secret) return false;
    if (entry.visibility !== 'public') return false;
    if (entry.sourceVisibility === 'hidden') return false;
    var M = Referee.Measures;
    var basis = M && typeof M.normalizePublicBasis === 'function' ? M.normalizePublicBasis(entry.publicBasis) : entry.publicBasis;
    if (!basis || typeof basis !== 'object' || !str(basis.ref) || !str(basis.label)) return false;
    return !!str(entry.publicDescription);
  }

  function validateJsonPayload(val, opts, depth, parentSeg, inCredCtx) {
    opts = opts || {};
    depth = depth || 0;
    var maxDepth = opts.maxDepth || EDIT_MAX_DEPTH;
    var maxArray = opts.maxArray || EDIT_MAX_ARRAY;
    var maxKeys = opts.maxKeys || LEDGER_MAX_KEYS;
    var maxBytes = opts.maxBytes || EDIT_MAX_BYTES;
    if (depth === 0) {
      // 严按真实未脱敏 UTF-8 JSON 字节数计量，防止借脱敏键名绕过体积上限
      var serializedBytes = rawJsonByteLength(val);
      if (!isFinite(serializedBytes) || serializedBytes > maxBytes) {
        return { ok: false, reason: '单次写入数据体过大（' + serializedBytes + ' 字节，上限 ' + maxBytes + ' 字节）' };
      }
    }
    if (depth > maxDepth) return { ok: false, reason: '数据结构嵌套过深（最多 ' + maxDepth + ' 层）' };
    if (val === null || typeof val === 'boolean') return { ok: true };
    if (typeof val === 'number') {
      return isFinite(val) ? { ok: true } : { ok: false, reason: '数值须为有限数' };
    }
    if (typeof val === 'string') {
      if (val.length > 4000) return { ok: false, reason: '单段文本不可超过 4000 字' };
      if (CODE_LIKE_RE.test(val)) return { ok: false, reason: '写入内容严禁夹带脚本或可执行代码' };
      return { ok: true };
    }
    var credCtx = inCredCtx === true || !!(parentSeg && CREDENTIAL_PARENT_RE.test(str(parentSeg)));
    if (Array.isArray(val)) {
      if (val.length > maxArray) return { ok: false, reason: '数组长度超出上限（最多 ' + maxArray + ' 项）' };
      for (var i = 0; i < val.length; i++) {
        var cr = validateJsonPayload(val[i], opts, depth + 1, parentSeg, credCtx);
        if (!cr.ok) return cr;
      }
    } else if (isPlainObject(val)) {
      var keys = Object.keys(val);
      if (keys.length > maxKeys) return { ok: false, reason: '对象键数超出上限（最多 ' + maxKeys + ' 键）' };
      for (var j = 0; j < keys.length; j++) {
        var k = keys[j];
        if (PROTO_KEY_RE.test(k)) return { ok: false, reason: '禁止写入原型链保留键：' + k };
        if (k.charAt(0) === '_') return { ok: false, reason: '禁止通过通用写口写入下划线开头的内部键：' + k };
        if (isCredentialKey(k, parentSeg, credCtx)) return { ok: false, reason: '禁止通过通用写口或账册写入敏感凭据键：' + k };
        if (k.length > 80) return { ok: false, reason: '对象键名不可超过 80 字：' + k.slice(0, 24) };
        if (CODE_LIKE_RE.test(k)) return { ok: false, reason: '对象键名严禁夹带可执行代码' };
        var vr = validateJsonPayload(val[k], opts, depth + 1, k, credCtx || CREDENTIAL_PARENT_RE.test(k));
        if (!vr.ok) return vr;
      }
    } else {
      return { ok: false, reason: '只允许写入纯 JSON 值（数、字、是非、null、普通对象或数组）' };
    }
    return { ok: true };
  }

  function listLedgers(game) {
    var box = game && game.customLedgers;
    if (!box || typeof box !== 'object' || Array.isArray(box)) return [];
    var out = [];
    Object.keys(box).forEach(function(k) {
      var e = box[k];
      if (!e || typeof e !== 'object' || e.originKind !== 'referee-ledger') return;
      out.push({
        name: k,
        kind: e.kind === 'object' ? 'object' : 'array',
        description: str(e.description),
        owner: str(e.owner) || '全局',
        createdTurn: e.createdTurn,
        updatedTurn: e.updatedTurn,
        visibility: isLedgerPublicVisible(e) ? 'public' : 'hidden',
        publicDescription: str(e.publicDescription),
        size: Array.isArray(e.data) ? e.data.length : (e.data && typeof e.data === 'object' ? Object.keys(e.data).length : 0)
      });
    });
    return out;
  }

  function listPublicLedgers(game) {
    var box = game && game.customLedgers;
    if (!box || typeof box !== 'object' || Array.isArray(box)) return [];
    var out = [];
    Object.keys(box).forEach(function(k) {
      var e = box[k];
      if (!isLedgerPublicVisible(e)) return;
      out.push({
        name: k,
        kind: e.kind === 'object' ? 'object' : 'array',
        owner: str(e.owner) || '全局',
        createdTurn: e.createdTurn,
        updatedTurn: e.updatedTurn,
        publicDescription: str(e.publicDescription),
        publicBasis: clone(e.publicBasis),
        data: clone(e.data)
      });
    });
    return out;
  }

  function getLedger(game, rawName) {
    var nm = normalizeLedgerName(rawName);
    if (!nm || !game || !game.customLedgers || typeof game.customLedgers !== 'object') return null;
    if (!hasOwn(game.customLedgers, nm)) return null;
    var entry = game.customLedgers[nm];
    if (!entry || typeof entry !== 'object' || entry.originKind !== 'referee-ledger') return null;
    return { name: nm, entry: entry };
  }

  function viewLedger(game, rawName) {
    var hit = getLedger(game, rawName);
    if (!hit) return null;
    var e = hit.entry;
    var vis = isLedgerPublicVisible(e) ? '公开' : '内部隐匿';
    var sz = Array.isArray(e.data) ? (e.data.length + ' 项') : (Object.keys(e.data || {}).length + ' 键');
    var text = 'customLedgers.' + hit.name + '（' + e.kind + '，' + sz + '，归属 ' + (str(e.owner) || '全局') +
      '，可见性 ' + vis + (str(e.description) ? '；' + str(e.description) : '') + '）';
    var sig = fnv1a(safeStringify([hit.name, e.kind, vis, str(e.publicDescription), e.data]));
    return { key: 'ledger:' + hit.name, name: hit.name, text: text, signature: sig, entry: clone(e) };
  }

  function validateLedgerCreate(game, cfg, input) {
    if (!game || typeof game !== 'object') return { ok: false, reason: '当前世界未就绪，不能建账册' };
    input = input || {};
    var name = normalizeLedgerName(input.name);
    if (!name) return { ok: false, reason: '账册名须为 1 至 ' + LEDGER_NAME_MAX + ' 字，不可含点号、括号、引号、斜杠或下划线开头' };
    var M = Referee.Measures;
    if ((M && typeof M.isReservedName === 'function' && M.isReservedName(name)) || CORE_ROOT_COLLECTIONS[name]) {
      return { ok: false, reason: '「' + name + '」与核心世界账本撞名，不可另建平行账册，请走既有专门写口' };
    }
    if (game.customLedgers && hasOwn(game.customLedgers, name)) {
      return { ok: false, reason: '自定义账册「' + name + '」已存在（路径 customLedgers.' + name + '.data），请直接用 anyPath 读写' };
    }
    var cap = ledgerCapOf(game, cfg);
    var cur = listLedgers(game).length;
    if (cur >= cap) return { ok: false, reason: '本局自定义账册已达上限（' + cur + '/' + cap + '），不可继续新建' };
    var kind = str(input.kind) || 'array';
    if (kind !== 'array' && kind !== 'object') return { ok: false, reason: 'kind 只能是 array（名录列表）或 object（键值表册）' };
    var desc = str(input.description);
    if (!desc || desc.length > LEDGER_DESC_MAX) return { ok: false, reason: '说明（description）须为 1 至 ' + LEDGER_DESC_MAX + ' 字' };
    if (CODE_LIKE_RE.test(desc)) return { ok: false, reason: '说明严禁夹带可执行代码' };
    var reason = str(input.reason);
    if (!reason || reason.length > LEDGER_REASON_MAX) return { ok: false, reason: '缘由（reason）须为 1 至 ' + LEDGER_REASON_MAX + ' 字' };
    if (CODE_LIKE_RE.test(reason)) return { ok: false, reason: '缘由严禁夹带可执行代码' };
    var owner = str(input.owner) || '全局';
    if (owner.length > 40) return { ok: false, reason: '归属说明过长（40 字以内）' };

    var initData = input.data !== undefined ? input.data : (kind === 'array' ? [] : {});
    if (kind === 'array' && !Array.isArray(initData)) return { ok: false, reason: 'kind=array 时初始 data 须为数组' };
    if (kind === 'object' && !isPlainObject(initData)) return { ok: false, reason: 'kind=object 时初始 data 须为普通对象' };
    var dataCheck = validateJsonPayload(initData, { maxBytes: LEDGER_MAX_BYTES, maxArray: LEDGER_MAX_ARRAY, maxKeys: LEDGER_MAX_KEYS });
    if (!dataCheck.ok) return dataCheck;

    var rawVis = str(input.visibility);
    if (rawVis && rawVis !== 'hidden' && rawVis !== 'public') return { ok: false, reason: 'visibility 只能选 hidden 或 public' };
    var rawPubDesc = str(input.publicDescription);
    if (rawPubDesc.length > LEDGER_PUBLIC_DESC_MAX) return { ok: false, reason: 'publicDescription 不可超过 ' + LEDGER_PUBLIC_DESC_MAX + ' 字' };
    if (CODE_LIKE_RE.test(rawPubDesc)) return { ok: false, reason: 'publicDescription 严禁夹带可执行代码' };
    var sourceVisibility = str(input.sourceVisibility) === 'public' ? 'public' : 'hidden';
    var basis = M && typeof M.normalizePublicBasis === 'function' ? M.normalizePublicBasis(input.publicBasis) : null;
    var canBePublic = rawVis === 'public' && sourceVisibility === 'public' && !!basis && !!rawPubDesc;

    return {
      ok: true,
      spec: {
        name: name,
        kind: kind,
        description: desc,
        owner: owner,
        reason: reason,
        data: clone(initData),
        visibility: canBePublic ? 'public' : 'hidden',
        sourceVisibility: sourceVisibility,
        sourceMatterId: str(input.sourceMatterId).slice(0, 60),
        publicBasis: canBePublic ? basis : null,
        publicDescription: canBePublic ? rawPubDesc : ''
      }
    };
  }

  function createLedger(game, cfg, input) {
    var checked = validateLedgerCreate(game, cfg, input);
    if (!checked.ok) return checked;
    var s = checked.spec;
    if (!game.customLedgers || typeof game.customLedgers !== 'object' || Array.isArray(game.customLedgers)) {
      game.customLedgers = {}; // arch-ok TM.Referee.WorldOps owns GM.customLedgers container
    }
    var turn = Number(game.turn) || 0;
    var isPublic = s.visibility === 'public' && s.sourceVisibility === 'public' && !!s.publicBasis && !!s.publicDescription;
    var entry = {
      name: s.name,
      kind: s.kind,
      description: s.description,
      owner: s.owner,
      reason: s.reason,
      originKind: 'referee-ledger',
      createdTurn: turn,
      updatedTurn: turn,
      visibility: isPublic ? 'public' : 'hidden',
      sourceVisibility: s.sourceVisibility === 'public' ? 'public' : 'hidden',
      sourceMatterId: s.sourceMatterId || '',
      publicBasis: isPublic ? clone(s.publicBasis) : null,
      publicDescription: isPublic ? s.publicDescription : '',
      data: clone(s.data)
    };
    game.customLedgers[s.name] = entry; // arch-ok TM.Referee.WorldOps creates referee-owned custom ledger entry
    return { ok: true, name: s.name, path: 'customLedgers.' + s.name + '.data', entry: clone(entry) };
  }

  function setLedgerVisibility(game, input) {
    if (!game || typeof game !== 'object') return { ok: false, reason: '当前世界未就绪' };
    input = input || {};
    var hit = getLedger(game, input.name);
    if (!hit) return { ok: false, reason: '未找到自定义账册「' + str(input.name) + '」' };
    var nextVis = str(input.visibility);
    if (nextVis !== 'public' && nextVis !== 'hidden') return { ok: false, reason: 'visibility 只能选 hidden 或 public' };
    var e = hit.entry;
    var beforeVis = isLedgerPublicVisible(e) ? 'public' : 'hidden';
    var turn = Number(game.turn) || 0;
    if (nextVis === 'hidden') {
      e.visibility = 'hidden'; // arch-ok TM.Referee.WorldOps transitions custom ledger visibility
      e.publicBasis = null; // arch-ok TM.Referee.WorldOps clears publicBasis when hiding ledger
      e.publicDescription = ''; // arch-ok TM.Referee.WorldOps clears publicDescription when hiding ledger
      e.updatedTurn = turn; // arch-ok TM.Referee.WorldOps stamps ledger update turn
      return { ok: true, name: hit.name, before: beforeVis, after: 'hidden', entry: clone(e) };
    }
    var M = Referee.Measures;
    var basis = M && typeof M.normalizePublicBasis === 'function' ? M.normalizePublicBasis(input.publicBasis) : null;
    var pubDesc = str(input.publicDescription);
    if (!basis) return { ok: false, reason: '公开自定义账册须提供经核验的公开凭据（publicBasis）' };
    if (!pubDesc || pubDesc.length > LEDGER_PUBLIC_DESC_MAX) {
      return { ok: false, reason: '公开自定义账册须提供 1 至 ' + LEDGER_PUBLIC_DESC_MAX + ' 字的玩家可知描述（publicDescription）' };
    }
    if (CODE_LIKE_RE.test(pubDesc)) return { ok: false, reason: 'publicDescription 严禁夹带可执行代码' };
    e.visibility = 'public'; // arch-ok TM.Referee.WorldOps transitions custom ledger visibility
    e.sourceVisibility = 'public'; // arch-ok TM.Referee.WorldOps marks formal publication source visibility
    e.publicBasis = clone(basis); // arch-ok TM.Referee.WorldOps records verified publicBasis
    e.publicDescription = pubDesc; // arch-ok TM.Referee.WorldOps records player-facing description
    if (basis.matterId) e.publishedByMatterId = basis.matterId; // arch-ok TM.Referee.WorldOps records publishing matter id
    e.updatedTurn = turn; // arch-ok TM.Referee.WorldOps stamps ledger update turn
    return { ok: true, name: hit.name, before: beforeVis, after: 'public', entry: clone(e) };
  }

  // ─── 3. 通用结构化编辑门禁与原子落账（anyPath v2） ───
  function presetCulturalWriteError(game, segs, op, payload) {
    if (!segs.length || segs[0] !== 'culturalWorks' || segs.length < 2) return '';
    var itemRes = resolvePath(game, joinSegments(segs.slice(0, 2)));
    if (!itemRes.ok || !itemRes.exists || !itemRes.value || !itemRes.value._scenarioPreset) return '';
    var fields = ['id', 'title', 'name', 'author', 'creator', 'content', 'text', 'preview', 'background', 'narrativeContext', 'description'];
    if (segs.length === 2) {
      if (op === 'remove') return '预设典籍不可删除';
      if (op === 'set') return '预设典籍不可整体覆盖；如需补充非正文自定义标注请用 op="merge"';
      if (isPlainObject(payload) && fields.some(function(k) { return hasOwn(payload, k); })) {
        return '预设典籍正文不可改写';
      }
      return '';
    }
    if (fields.indexOf(String(segs[2])) >= 0) return '预设典籍正文不可改写';
    return '';
  }

  function guardSinglePath(game, segs, op, payload) {
    if (!segs || !segs.length) return '缺目标路径（path）';
    for (var i = 0; i < segs.length; i++) {
      var sg = String(segs[i]);
      var prevSg = i > 0 ? String(segs[i - 1]) : '';
      if (PROTO_KEY_RE.test(sg)) return '路径包含非法原型键：' + sg;
      if (sg.charAt(0) === '_') return '路径「' + joinSegments(segs) + '」属于内部下划线字段，不可经任意改写入';
      if (isCredentialKey(sg, prevSg)) return '路径「' + joinSegments(segs) + '」属于敏感凭据字段，不可经任意改写入';
    }
    var normPath = joinSegments(segs);
    var dotPath = segs.map(String).join('.');
    var U = pathUtils();
    if (U && typeof U.isPathBlocked === 'function' && (U.isPathBlocked(normPath) || U.isPathBlocked(dotPath))) {
      return '路径「' + normPath + '」属于系统禁区，不可经任意改写入';
    }
    for (var g = 0; g < GUARD_RULES.length; g++) {
      if (GUARD_RULES[g].re.test(normPath) || GUARD_RULES[g].re.test(dotPath)) {
        return GUARD_RULES[g].reason;
      }
    }
    var cwErr = presetCulturalWriteError(game, segs, op, payload);
    if (cwErr) return cwErr;

    var root = String(segs[0]);
    if (root === 'P' || root === 'p' || root === 'saveName') {
      return '路径「' + normPath + '」属于系统禁区，不可经任意改写入';
    }

    // 1) GM.vars.* 与裁判自定义记量元数据的严格保护
    if (root === 'vars') {
      if (segs.length === 1) return '不可整体覆盖或增删 GM.vars；新增数值量请用 registerMeasure';
      var vKey = String(segs[1]);
      var vSub = segs.slice(2).join('.');
      var vObj = game && game.vars && hasOwn(game.vars, vKey) ? game.vars[vKey] : null;
      var M = Referee.Measures;
      var isMeasure = (M && typeof M.isMeasureKey === 'function' && M.isMeasureKey(vKey)) ||
        (vObj && typeof vObj === 'object' && vObj.originKind === 'referee-register');
      if (segs.length === 2) {
        if (isMeasure) return '「' + vKey + '」属裁判自定义记量，anyPath 仅允许按 [min, max] 修改其 .value；其余元数据（originKind/上下限/来源等）不可经 anyPath 篡改';
        return '不可整体替换、合并或删除变量对象「vars.' + vKey + '」；修改数值请定位到 vars.' + vKey + '.value，新建变量请用 registerMeasure';
      }
      if (isMeasure && vSub !== 'value') {
        if (/^(?:visibility|sourceVisibility|publicDescription|publicBasis(?:\.|$))/.test(vSub)) {
          return '「' + vKey + '」的可见性与公开说明不可经 anyPath 暗改；请改用专门写口 setMeasureVisibility 办理';
        }
        return '「' + vKey + '」属裁判自定义记量，anyPath 仅允许按 [min, max] 修改其 .value；其余元数据（originKind/上下限/来源等）不可经 anyPath 篡改';
      }
      if (isMeasure && op === 'remove') {
        return '裁判自定义记量「' + vKey + '」的 .value 不可删除';
      }
      if (!isMeasure && /^(?:hidden|private|secret|visibility|originKind|sourceVisibility|sourceMatterId|publishedByMatterId|publicBasis(?:\.|$)|publicDescription|derived|formula|readonly|readOnly|armyArrears)$/.test(vSub)) {
        return '变量「' + vKey + '」的可见性、来源或只读控制字段（' + vSub + '）不可经 anyPath 改写';
      }
      if (vSub === 'value' && vObj && typeof vObj === 'object' && (vObj.derived || vObj.formula || vObj.readonly || vObj.readOnly || vObj.armyArrears)) {
        return '「' + vKey + '」是派生或只读变量，不可经任意改直写，请改其基础源账';
      }
      return '';
    }

    // 2) GM.customLedgers.* 保护：仅允许经 anyPath 自由编辑 customLedgers.<name>.data 及其子树
    if (root === 'customLedgers') {
      if (segs.length === 1) return '不可经 anyPath 整体修改或新建 GM.customLedgers；请调用专门写口 createLedger 新建自定义账册';
      var lName = String(segs[1]);
      if (segs.length === 2) {
        return '不可经 anyPath 直接新建、整体覆盖、合并或删除账册壳「customLedgers.' + lName + '」；新建请用 createLedger，读写内容请定位到 customLedgers.' + lName + '.data';
      }
      var lField = String(segs[2]);
      if (lField !== 'data') {
        if (LEDGER_VISIBILITY_KEYS[lField]) {
          return '自定义账册「' + lName + '」的可见性与公开说明不可经 anyPath 暗改；请改用专门写口 setLedgerVisibility 办理';
        }
        if (LEDGER_META_KEYS[lField]) {
          return '自定义账册「' + lName + '」的元数据（' + lField + '）不可经 anyPath 篡改；账册内容请读写 customLedgers.' + lName + '.data';
        }
        return '自定义账册「' + lName + '」仅允许读写 .data 子树（路径 customLedgers.' + lName + '.data）';
      }
      if (segs.length === 3 && op === 'remove') {
        return '不可删除自定义账册「' + lName + '」的 data 根容器；可将其设为 [] / {} 或按索引/匹配移除其中条目';
      }
      return '';
    }

    // 3) 顶层 GM 根键保护：不可用 anyPath 凭空新增顶层根键，也不可整体覆盖/删除/追加核心系统根集合
    if (segs.length === 1) {
      if (CORE_ROOT_COLLECTIONS[root]) {
        return '核心世界集合「' + root + '」不可经 anyPath 整体覆盖、追加或删除；请改用对应专门写口或定位到其允许改写的子属性';
      }
      if (!hasOwn(game, root)) {
        return '不可经 anyPath 在 GM 顶层凭空新增根键「' + root + '」；如需建立新的结构化账册或名录，请调用 createLedger 建在 GM.customLedgers 下';
      }
      if (op === 'remove') return '不可经 anyPath 删除顶层世界字段「' + root + '」';
      return '';
    }

    // 4) 核心实体数组的元素级保护：禁止整体替换/删除实体对象，允许对其非受控字段 merge/set/remove；禁止篡改核心身份键
    if (CORE_ENTITY_ARRAYS[root]) {
      if (segs.length === 2) {
        if (op === 'merge') return '';
        return '不可经 anyPath 整体替换或删除核心实体「' + normPath + '」；添加或修改该实体的自定义/非受控属性请用 op="merge" 或定位到具体子键';
      }
      var entityProp = String(segs[2]);
      if (CORE_IDENTITY_KEYS[entityProp]) {
        return '核心实体身份或控制字段「' + normPath + '」不可经 anyPath 改写或删除';
      }
    }

    // 5) 行政区划、官制树与地图格核心结构容器与节点保护（防整表替换/删节点/省字段覆写；仍允许对具体非受控自定义子属性 merge/set/remove）
    if (root === 'adminHierarchy' || root === 'mapData' || root === 'map' || root === 'officeTree') {
      var lastSegName = String(segs[segs.length - 1]);
      var parentSegName = segs.length >= 2 ? String(segs[segs.length - 2]) : '';
      if (STRUCTURAL_ARRAY_KEYS[lastSegName] && (op === 'set' || op === 'remove' || op === 'push')) {
        return '核心结构数组「' + normPath + '」不可经 anyPath 整体替换、追加或删除；请走专门写口或定位到单个节点的非受控自定义属性';
      }
      if (STRUCTURAL_ARRAY_KEYS[parentSegName] && (op === 'set' || op === 'remove')) {
        return '核心结构节点「' + normPath + '」不可经 anyPath 整体替换或删除（以免丢失 holder/governor/id 等受控字段）；请改用 op="merge" 或定位到具体的非受控自定义子字段';
      }
      if (op === 'remove' && segs.length <= 3) {
        return '核心结构路径「' + normPath + '」不可经 anyPath 删除';
      }
      if (root === 'officeTree' && (op === 'set' || op === 'remove') && segs.length === 2) {
        return '官制部门节点「' + normPath + '」不可经 anyPath 整体替换或删除；如需补充自定义字段请用 op="merge"';
      }
      if (CORE_IDENTITY_KEYS[lastSegName]) {
        return '核心结构身份或控制字段「' + normPath + '」不可经 anyPath 改写或删除';
      }
    }

    return '';
  }

  // 变更前旧子树守护：set 整体替换对象/数组或 remove 删除节点时，递归检查旧值里是否包含受保护字段/内部标志，防止借省略字段或整删绕过红线
  function guardExistingSubtree(game, baseSegs, op, existingVal) {
    if (existingVal === null || existingVal === undefined || typeof existingVal !== 'object') return '';
    if (baseSegs[0] === 'customLedgers' && baseSegs[2] === 'data') return '';
    var seen = new WeakSet();
    var walkExisting = function(curSegs, node, depth) {
      if (node === null || node === undefined || typeof node !== 'object') return '';
      if (seen.has(node) || depth > 10) return '';
      seen.add(node);
      if (Array.isArray(node)) {
        for (var i = 0; i < node.length; i++) {
          var elSegs = curSegs.concat([i]);
          var elCw = presetCulturalWriteError(game, elSegs, op, null);
          if (elCw) return elCw;
          var elErr = walkExisting(elSegs, node[i], depth + 1);
          if (elErr) return elErr;
        }
        return '';
      }
      var keys = Object.keys(node);
      for (var j = 0; j < keys.length; j++) {
        var k = keys[j];
        var childSegs = curSegs.concat([k]);
        if (k.charAt(0) === '_' || PROTO_KEY_RE.test(k)) {
          return '目标「' + joinSegments(baseSegs) + '」包含内部受保护字段「' + joinSegments(childSegs) + '」，不可经 anyPath 整体替换或删除；请改用 op="merge" 或修改非受控自定义子字段';
        }
        var childGuard = guardSinglePath(game, childSegs, op, null);
        if (childGuard) {
          return '目标「' + joinSegments(baseSegs) + '」包含受保护字段「' + joinSegments(childSegs) + '」（' + childGuard + '），不可经 anyPath 整体替换或删除';
        }
        var nested = walkExisting(childSegs, node[k], depth + 1);
        if (nested) return nested;
      }
      return '';
    };
    return walkExisting(baseSegs, existingVal, 0);
  }

  function guardWriteTree(game, segs, op, payload, existingVal) {
    var topErr = guardSinglePath(game, segs, op, payload);
    if (topErr) return topErr;
    // 1. 核验变更前旧子树：禁止用 set 省略或 remove 删掉任何嵌套受保护字段或内部控制标记
    if ((op === 'set' || op === 'remove') && existingVal !== undefined && existingVal !== null && typeof existingVal === 'object') {
      var prevErr = guardExistingSubtree(game, segs, op, existingVal);
      if (prevErr) return prevErr;
    }
    // 2. 核验变更后新载荷子树：递归核验 merge/set/push 写入对象或数组的每个子键是否触碰受保护领地
    //    （customLedgers.<name>.data 属裁判自由结构化账册，其 _/原型键/凭据键/代码/体积由 validateJsonPayload 严审，不套用核心实体路径阻断表）
    var inLedgerData = segs[0] === 'customLedgers' && segs[2] === 'data';
    if (!inLedgerData && (op === 'merge' || op === 'set' || op === 'push') && payload && typeof payload === 'object') {
      var checkChildren = function(baseSegs, node, depth) {
        if (depth > EDIT_MAX_DEPTH) return '数据结构嵌套过深（最多 ' + EDIT_MAX_DEPTH + ' 层）';
        if (Array.isArray(node)) {
          for (var ai = 0; ai < node.length; ai++) {
            if (node[ai] && typeof node[ai] === 'object') {
              var aErr = checkChildren(baseSegs.concat([ai]), node[ai], depth + 1);
              if (aErr) return aErr;
            }
          }
          return '';
        }
        if (!isPlainObject(node)) return '';
        var keys = Object.keys(node);
        for (var i = 0; i < keys.length; i++) {
          var k = keys[i];
          var childSegs = baseSegs.concat([k]);
          var err = guardSinglePath(game, childSegs, 'set', node[k]);
          if (err) return err;
          if (node[k] && typeof node[k] === 'object') {
            var nestedErr = checkChildren(childSegs, node[k], depth + 1);
            if (nestedErr) return nestedErr;
          }
        }
        return '';
      };
      return checkChildren(segs, payload, 0);
    }
    return '';
  }

  function viewPath(game, rawPath) {
    if (!game || typeof game !== 'object') return null;
    if (isPathSensitive(game, rawPath)) return null;
    var res = resolvePath(game, rawPath, { expandVarShortcut: true });
    if (!res.ok || res.isRoot) return null;
    if (isSensitivePath(res.canonicalSegments)) return null;
    for (var i = 0; i < res.canonicalSegments.length; i++) {
      var seg = String(res.canonicalSegments[i]);
      if (PROTO_KEY_RE.test(seg)) return null;
    }

    var canonical = res.canonicalPath;
    if (res.exists) {
      var val = res.value;
      if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean' || val === null) {
        var displayVal = typeof val === 'string' && val.length > 180
          ? JSON.stringify(val.slice(0, 180) + '…（共 ' + val.length + ' 字）')
          : JSON.stringify(val);
        return {
          key: 'path:' + canonical,
          normPath: canonical,
          text: canonical + ' = ' + displayVal,
          signature: fnv1a(JSON.stringify([canonical, typeof val, val]))
        };
      }
      var parentSeg = res.canonicalSegments.length > 1 ? String(res.canonicalSegments[res.canonicalSegments.length - 2]) : '';
      var credCtx = segmentsInCredContext(res.canonicalSegments);
      var summary = summarizeValue(val, String(res.key || ''), parentSeg, credCtx);
      return {
        key: 'path:' + canonical,
        normPath: canonical,
        text: canonical + ' = ' + summary,
        signature: fnv1a(canonical + '|' + safeStringify(val, 0, String(res.key || ''), credCtx))
      };
    }

    // 尚未存在但父对象存在（用于新可选字段 set 前的先看后写）
    if (res.parent && isPlainObject(res.parent) && !res.outOfBounds) {
      return {
        key: 'path:' + canonical,
        normPath: canonical,
        text: canonical + ' = <未设>（父对象已存在）',
        signature: 'missing:' + canonical
      };
    }
    return null;
  }

  function deepMergeInto(target, patch) {
    var keys = Object.keys(patch);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var pv = patch[k];
      if (isPlainObject(pv) && isPlainObject(target[k])) {
        deepMergeInto(target[k], pv);
      } else {
        target[k] = clone(pv);
      }
    }
  }

  function findRemoveMatchIndex(arr, match) {
    if (match === undefined) return { error: '对数组执行 remove 时须指定数组下标路径（如 path[0]）或传 match 条件' };
    var hits = [];
    for (var i = 0; i < arr.length; i++) {
      var item = arr[i];
      if (isPlainObject(match)) {
        if (hasOwn(match, 'id')) {
          if (item && typeof item === 'object' && String(item.id) === String(match.id)) hits.push(i);
        } else if (hasOwn(match, 'key') && hasOwn(match, 'value')) {
          var mk = String(match.key);
          if (item && typeof item === 'object' && hasOwn(item, mk) && item[mk] === match.value) hits.push(i);
        } else {
          var mKeys = Object.keys(match);
          if (mKeys.length && item && typeof item === 'object' && mKeys.every(function(k) { return item[k] === match[k]; })) {
            hits.push(i);
          }
        }
      } else {
        if (item === match) hits.push(i);
      }
    }
    if (hits.length === 0) return { error: '数组中未找到匹配条件的条目，未删除' };
    if (hits.length > 1) return { error: '数组中有 ' + hits.length + ' 项同时命中 match 条件（存在歧义），请改用更精确的条件或明确下标' };
    return { index: hits[0] };
  }

  /**
   * 裁判 Harness 专用结构化编辑预检（纯只读，供 anyPath.look 调用）
   */
  function planEdit(game, input) {
    if (!game || typeof game !== 'object') return { ok: false, reason: '当前世界未就绪' };
    input = input || {};
    var op = str(input.op);
    if (['set', 'delta', 'merge', 'push', 'remove'].indexOf(op) < 0) {
      return { ok: false, reason: 'op 只能是 set、delta、merge、push 或 remove' };
    }
    var rawPath = str(input.path);
    if (!rawPath) return { ok: false, reason: '缺目标路径（path）' };

    var expandShortcut = op === 'set' || op === 'delta';
    var res = resolvePath(game, rawPath, { expandVarShortcut: expandShortcut });
    if (!res.ok) return { ok: false, reason: res.error };
    if (res.isRoot) return { ok: false, reason: '不可直接覆盖 GM 根对象' };

    var canonical = res.canonicalPath;
    var guardErr = guardWriteTree(game, res.canonicalSegments, op, input.value, res.exists ? res.value : undefined);
    if (guardErr) return { ok: false, reason: guardErr };

    var inCustomLedgerData = res.canonicalSegments[0] === 'customLedgers' && res.canonicalSegments[2] === 'data';
    var ledgerName = inCustomLedgerData ? String(res.canonicalSegments[1]) : '';
    var ledgerObj = ledgerName && game.customLedgers && game.customLedgers[ledgerName] ? game.customLedgers[ledgerName] : null;
    if (inCustomLedgerData && (!ledgerObj || ledgerObj.originKind !== 'referee-ledger')) {
      return { ok: false, reason: '自定义账册「' + ledgerName + '」不存在，请先调用 createLedger 创建' };
    }

    var measureKey = '';
    var vm = canonical.match(/^vars\.([^.]+)\.value$/);
    if (vm && Referee.Measures && Referee.Measures.get(game, vm[1])) {
      measureKey = vm[1];
    }

    // 校验各种 op 的前置条件与载荷安全
    if (op === 'delta') {
      if (input.value !== undefined) return { ok: false, reason: 'op=delta 时请写 delta，不要写 value' };
      if (typeof input.delta !== 'number' || !isFinite(input.delta)) return { ok: false, reason: 'op=delta 时 delta 须为有限数' };
      if (!res.exists) return { ok: false, reason: '路径「' + canonical + '」不存在，不可用 delta（如需新增字段请用 op="set"）' };
      if (typeof res.value !== 'number' || !isFinite(res.value)) return { ok: false, reason: '路径「' + canonical + '」当前不是数值，不可用 delta' };
      if (input.delta === 0) return { ok: true, noop: true, text: '路径「' + canonical + '」增减为 0，没有改动。' };
      var nextDeltaVal = res.value + input.delta;
      if (!isFinite(nextDeltaVal)) {
        return { ok: false, reason: '路径「' + canonical + '」增减后数值溢出（非有限数），这笔不落' };
      }
      if (Referee.Measures && typeof Referee.Measures.checkPathBounds === 'function') {
        var b1 = Referee.Measures.checkPathBounds(game, canonical, nextDeltaVal);
        if (!b1.ok) return { ok: false, reason: b1.reason + '，这笔不落' };
      }
      return {
        ok: true,
        op: 'delta',
        normPath: canonical,
        parentPath: res.parentPath,
        seenKey: measureKey ? 'measure:' + measureKey : 'path:' + canonical,
        measureKey: measureKey,
        ledgerName: ledgerName,
        oldVal: res.value,
        expectedVal: nextDeltaVal,
        delta: input.delta,
        creating: false
      };
    }

    if (op === 'set') {
      if (input.delta !== undefined) return { ok: false, reason: 'op=set 时请写 value，不要写 delta' };
      if (input.value === undefined) return { ok: false, reason: 'op=set 时须写明 value' };
      var payCheck = validateJsonPayload(input.value, { maxBytes: inCustomLedgerData ? LEDGER_MAX_BYTES : EDIT_MAX_BYTES });
      if (!payCheck.ok) return { ok: false, reason: payCheck.reason };

      if (!res.exists) {
        if (!res.parent || !isPlainObject(res.parent) || res.outOfBounds) {
          return { ok: false, reason: '路径「' + canonical + '」的父级不是已有普通对象，无法新增键（数组新增请用 op="push"）' };
        }
        // 新增可选键：检查父级是否存在且不在禁区
        return {
          ok: true,
          op: 'set',
          normPath: canonical,
          parentPath: res.parentPath,
          seenKey: 'path:' + res.parentPath,
          altSeenKey: 'path:' + canonical,
          measureKey: '',
          ledgerName: ledgerName,
          oldVal: undefined,
          expectedVal: clone(input.value),
          creating: true
        };
      }

      var oldVal = res.value;
      // 保持自定义账册 data 根容器类型与 kind 一致
      if (inCustomLedgerData && res.canonicalSegments.length === 3) {
        if (ledgerObj.kind === 'array' && !Array.isArray(input.value)) {
          return { ok: false, reason: '账册「' + ledgerName + '」类型为 array，.data 须为数组' };
        }
        if (ledgerObj.kind === 'object' && !isPlainObject(input.value)) {
          return { ok: false, reason: '账册「' + ledgerName + '」类型为 object，.data 须为普通对象' };
        }
      }
      // 保护非自定义账册的既有非空引擎字段类型（标量保持同类型、数组保持数组、对象保持对象），避免破坏既有系统读法
      if (!inCustomLedgerData && oldVal !== null && oldVal !== undefined) {
        if (Array.isArray(oldVal) && !Array.isArray(input.value)) {
          return { ok: false, reason: '「' + canonical + '」原值为数组，不可改写为非数组' };
        }
        if (isPlainObject(oldVal) && !isPlainObject(input.value)) {
          return { ok: false, reason: '「' + canonical + '」原值为对象，不可改写为非对象' };
        }
        if (isScalar(oldVal) && typeof input.value !== typeof oldVal) {
          return { ok: false, reason: '「' + canonical + '」原值类型为 ' + typeof oldVal + '，不可改写为 ' + typeof input.value };
        }
      }
      if (isScalar(oldVal) && isScalar(input.value) && oldVal === input.value) {
        return { ok: true, noop: true, text: '路径「' + canonical + '」当前已是 ' + JSON.stringify(oldVal) + '，没有改动。' };
      }
      if (Referee.Measures && typeof Referee.Measures.checkPathBounds === 'function') {
        var b2 = Referee.Measures.checkPathBounds(game, canonical, input.value);
        if (!b2.ok) return { ok: false, reason: b2.reason + '，这笔不落' };
      }
      return {
        ok: true,
        op: 'set',
        normPath: canonical,
        parentPath: res.parentPath,
        seenKey: measureKey ? 'measure:' + measureKey : 'path:' + canonical,
        measureKey: measureKey,
        ledgerName: ledgerName,
        oldVal: clone(oldVal),
        expectedVal: clone(input.value),
        creating: false
      };
    }

    if (op === 'merge') {
      if (!isPlainObject(input.value)) return { ok: false, reason: 'op=merge 时 value 须为普通 JSON 对象' };
      if (!Object.keys(input.value).length) return { ok: true, noop: true, text: 'merge 对象为空，没有改动。' };
      if (!res.exists || !isPlainObject(res.value)) {
        return { ok: false, reason: '路径「' + canonical + '」不是已存在的普通对象，不可执行 merge' };
      }
      var mPay = validateJsonPayload(input.value, { maxBytes: inCustomLedgerData ? LEDGER_MAX_BYTES : EDIT_MAX_BYTES });
      if (!mPay.ok) return { ok: false, reason: mPay.reason };
      // 模拟合并核查对象总大小与键数（宿主既有实体常含 _memory/_scenarioPreset 等内部键，补丁本身已由 mPay 严审，宿主旧键不误杀）
      var simObj = clone(res.value);
      deepMergeInto(simObj, input.value);
      if (inCustomLedgerData) {
        var postCheck = validateJsonPayload(simObj, { maxBytes: LEDGER_MAX_BYTES, maxKeys: LEDGER_MAX_KEYS });
        if (!postCheck.ok) return { ok: false, reason: '合并后超出约束：' + postCheck.reason };
      } else {
        var prevKeyCount = Object.keys(res.value).length;
        var nextKeyCount = Object.keys(simObj).length;
        if (nextKeyCount > Math.max(LEDGER_MAX_KEYS, prevKeyCount + 32)) {
          return { ok: false, reason: '合并后对象键数超出上限（' + nextKeyCount + ' 键）' };
        }
        var prevBytes = rawJsonByteLength(res.value);
        var nextBytes = rawJsonByteLength(simObj);
        if (!isFinite(nextBytes) || nextBytes > Math.max(LEDGER_MAX_BYTES, prevBytes + EDIT_MAX_BYTES)) {
          return { ok: false, reason: '合并后对象体积超出上限（' + nextBytes + ' 字节）' };
        }
      }
      return {
        ok: true,
        op: 'merge',
        normPath: canonical,
        parentPath: res.parentPath,
        seenKey: 'path:' + canonical,
        measureKey: '',
        ledgerName: ledgerName,
        oldVal: clone(res.value),
        patch: clone(input.value),
        expectedVal: simObj,
        creating: false
      };
    }

    if (op === 'push') {
      if (input.value === undefined) return { ok: false, reason: 'op=push 时须提供要追加的 value' };
      if (!res.exists || !Array.isArray(res.value)) {
        return { ok: false, reason: '路径「' + canonical + '」不是已存在的数组，不可执行 push' };
      }
      var pCap = inCustomLedgerData ? LEDGER_MAX_ARRAY : EDIT_MAX_ARRAY;
      if (res.value.length >= pCap) {
        return { ok: false, reason: '数组「' + canonical + '」已达上限（' + res.value.length + '/' + pCap + '），不可继续追加' };
      }
      var pPay = validateJsonPayload(input.value, { maxBytes: 16384 });
      if (!pPay.ok) return { ok: false, reason: pPay.reason };
      return {
        ok: true,
        op: 'push',
        normPath: canonical,
        parentPath: res.parentPath,
        seenKey: 'path:' + canonical,
        measureKey: '',
        ledgerName: ledgerName,
        oldLen: res.value.length,
        pushedValue: clone(input.value),
        creating: false
      };
    }

    // op === 'remove'
    if (!res.exists) return { ok: false, reason: '路径「' + canonical + '」不存在，无需删除' };
    if (Array.isArray(res.value)) {
      var hitRm = findRemoveMatchIndex(res.value, input.match);
      if (hitRm.error) return { ok: false, reason: hitRm.error };
      var matchedElem = res.value[hitRm.index];
      var elemSegs = res.canonicalSegments.concat([hitRm.index]);
      var elemErr = guardWriteTree(game, elemSegs, 'remove', null, matchedElem);
      if (elemErr) return { ok: false, reason: elemErr };
      return {
        ok: true,
        op: 'remove',
        removeMode: 'array-match',
        removeIndex: hitRm.index,
        normPath: canonical,
        parentPath: res.parentPath,
        seenKey: 'path:' + canonical,
        measureKey: '',
        ledgerName: ledgerName,
        oldVal: clone(matchedElem),
        oldLen: res.value.length,
        creating: false
      };
    }
    if (Array.isArray(res.parent)) {
      return {
        ok: true,
        op: 'remove',
        removeMode: 'array-index',
        removeIndex: res.key,
        normPath: canonical,
        parentPath: res.parentPath,
        seenKey: 'path:' + res.parentPath,
        altSeenKey: 'path:' + canonical,
        measureKey: '',
        ledgerName: ledgerName,
        oldVal: clone(res.value),
        oldLen: res.parent.length,
        creating: false
      };
    }
    if (isPlainObject(res.parent)) {
      return {
        ok: true,
        op: 'remove',
        removeMode: 'object-key',
        normPath: canonical,
        parentPath: res.parentPath,
        seenKey: 'path:' + canonical,
        altSeenKey: 'path:' + res.parentPath,
        measureKey: '',
        ledgerName: ledgerName,
        oldVal: clone(res.value),
        creating: false
      };
    }
    return { ok: false, reason: '路径「' + canonical + '」不支持 remove' };
  }

  /**
   * 原子执行裁判 Harness 编辑（带局部快照与失败回滚；绝不放松旧版 applyAITurnChanges 守卫）
   */
  function applyEdit(game, input, reason) {
    var plan = planEdit(game, input);
    if (!plan.ok) return { ok: false, reason: plan.reason };
    if (plan.noop) return { ok: true, changed: false, text: plan.text };

    var res = resolvePath(game, plan.normPath, { expandVarShortcut: false });
    if (!res.ok || !res.parent) return { ok: false, reason: res.error || '写入时目标路径失效' };

    var ledger = plan.ledgerName && game.customLedgers ? game.customLedgers[plan.ledgerName] : null;
    var prevLedgerBytes = 0;
    if (ledger) prevLedgerBytes = rawJsonByteLength(ledger.data);

    // 拍局部快照，确保任何异常原子回滚
    var snapshotExisted = hasOwn(res.parent, res.key);
    var snapshotVal = snapshotExisted ? clone(res.parent[res.key]) : undefined;
    var snapshotArr = Array.isArray(res.parent) ? clone(res.parent) : null;
    var beforeSummary = plan.oldVal;
    var afterSummary;

    try {
      if (plan.op === 'delta') {
        var nextNum = res.value + plan.delta;
        if (!isFinite(nextNum)) throw new Error('数值增减溢出（非有限数）');
        res.parent[res.key] = nextNum;
        afterSummary = res.parent[res.key];
      } else if (plan.op === 'set') {
        res.parent[res.key] = clone(plan.expectedVal);
        afterSummary = clone(res.parent[res.key]);
      } else if (plan.op === 'merge') {
        deepMergeInto(res.value, plan.patch);
        afterSummary = clone(plan.patch);
      } else if (plan.op === 'push') {
        res.value.push(clone(plan.pushedValue));
        beforeSummary = { length: plan.oldLen };
        afterSummary = { length: res.value.length, pushed: clone(plan.pushedValue) };
      } else if (plan.op === 'remove') {
        if (plan.removeMode === 'array-match') {
          res.value.splice(plan.removeIndex, 1);
          afterSummary = { removedIndex: plan.removeIndex, length: res.value.length };
        } else if (plan.removeMode === 'array-index') {
          res.parent.splice(plan.removeIndex, 1);
          afterSummary = { removedIndex: plan.removeIndex, length: res.parent.length };
        } else {
          delete res.parent[res.key];
          afterSummary = null;
        }
      }

      // 自定义账册整表真实未脱敏 UTF-8 体积核查（防反复 push/merge 撑爆存档）
      if (ledger) {
        var newBytes = rawJsonByteLength(ledger.data);
        if (!isFinite(newBytes) || (newBytes > LEDGER_MAX_BYTES && newBytes > prevLedgerBytes)) {
          throw new Error('自定义账册「' + plan.ledgerName + '」总大小超出上限（' + newBytes + '/' + LEDGER_MAX_BYTES + ' 字节）');
        }
        ledger.updatedTurn = Number(game.turn) || 0; // arch-ok TM.Referee.WorldOps stamps custom ledger update turn
      }

      if (plan.measureKey && Referee.Measures && typeof Referee.Measures.touch === 'function') {
        Referee.Measures.touch(game, plan.measureKey);
      }

      // 非自定义账册的普通标量改写沿用原有侧效同步与 turnChanges 记录
      var U = pathUtils();
      if (!plan.ledgerName && U && (plan.op === 'set' || plan.op === 'delta') && isScalar(afterSummary)) {
        if (typeof U.syncCoreVarSideEffects === 'function') {
          U.syncCoreVarSideEffects(plan.normPath, afterSummary, { op: plan.op, delta: plan.delta, reason: str(reason) });
        }
        if (typeof U.recordToTurnChanges === 'function') {
          U.recordToTurnChanges(plan.normPath, plan.oldVal, afterSummary, str(reason));
        }
      }
    } catch (e) {
      // 原子回滚
      if (snapshotArr && Array.isArray(res.parent)) {
        res.parent.length = 0;
        snapshotArr.forEach(function(x) { res.parent.push(x); });
      } else if (snapshotExisted) {
        res.parent[res.key] = snapshotVal;
      } else {
        delete res.parent[res.key];
      }
      return { ok: false, reason: '落账失败已原子回滚：' + str(e && e.message || e) };
    }

    return {
      ok: true,
      changed: true,
      op: plan.op,
      normPath: plan.normPath,
      ledgerName: plan.ledgerName,
      measureKey: plan.measureKey,
      before: beforeSummary,
      after: afterSummary,
      creating: !!plan.creating
    };
  }

  function guardReason(game, rawPath, op, payload) {
    var parsed = parsePathSegments(rawPath);
    if (!parsed.ok) return parsed.error;
    var segs = parsed.segments.slice();
    if (op === undefined || op === 'set' || op === 'delta') segs = expandMeasureShortcut(game, segs);
    if (!segs.length) return '缺目标路径（path）';
    var res = resolvePath(game, rawPath, { expandVarShortcut: op === undefined || op === 'set' || op === 'delta' });
    var checkSegs = res.ok && res.canonicalSegments && res.canonicalSegments.length ? res.canonicalSegments : segs;
    return guardWriteTree(game, checkSegs, op || 'set', payload, res.ok && res.exists ? res.value : undefined);
  }

  Referee.WorldOps = {
    GUARD_RULES: GUARD_RULES,
    LEDGER_DEFAULT_CAP: LEDGER_DEFAULT_CAP,
    LEDGER_MAX_CAP: LEDGER_MAX_CAP,
    LEDGER_MAX_BYTES: LEDGER_MAX_BYTES,
    isCredentialKey: isCredentialKey,
    isSensitivePath: isSensitivePath,
    isPathSensitive: isPathSensitive,
    parsePathSegments: parsePathSegments,
    resolvePath: resolvePath,
    explore: explore,
    readPath: readPath,
    search: search,
    formatDiff: formatDiff,
    ledgerCapOf: ledgerCapOf,
    normalizeLedgerName: normalizeLedgerName,
    isLedgerPublicVisible: isLedgerPublicVisible,
    listLedgers: listLedgers,
    listPublicLedgers: listPublicLedgers,
    getLedger: getLedger,
    viewLedger: viewLedger,
    validateLedgerCreate: validateLedgerCreate,
    createLedger: createLedger,
    setLedgerVisibility: setLedgerVisibility,
    guardReason: guardReason,
    viewPath: viewPath,
    planEdit: planEdit,
    applyEdit: applyEdit
  };
})(typeof window !== 'undefined' ? window : globalThis);
