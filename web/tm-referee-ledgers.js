// tm-referee-ledgers.js — 裁判自立的册子（推演两分·推2b；数据样式取自 #168 的自定义账册，存在 GM.customLedgers，两边认得）
//
// 局里没有、又不止一个数的东西——义军各营的名册、各府欠赈的单子、一桩案子的口供——立一本册子记着，随存档走，过几十回合还在。
// 一个数的用 registerMeasure（tm-referee-measures.js）；局里本来有账的不许另立一本。
// 没有另设工具：立、记、改、销都走 edit（tm-referee-write-edit.js），路径 customLedgers.册名；公开与收回走 setMeasureVisibility。
// 册里的条目由裁判定栏目，不照同类比；管的只有：纯数据、不夹代码、大小有限。
// 缺省只有裁判看得见；公开要有公开凭据（和登记的新量一个规矩），公开的册子玩家连条目一起看得见，所以公开与没公开的内情别记在一本里。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};

  var ROOT = 'customLedgers', NAME_MAX = 32, NOTE_MAX = 160, OWNER_MAX = 40, CAP = 40, BYTES = 65536, ROWS = 500, KEYS = 200, DEPTH = 6, TEXT = 4000;
  var CODE = /\bfunction(?:\s+[A-Za-z_$][\w$]*)?\s*\(|=>|<script\b|\beval\s*\(|\bnew\s+Function\b|\bimport\s*\(|\brequire\s*\(|\bjavascript\s*:/i;
  var OURS = /^(?:人物|势力|军队|各军|官制|政区|地方|税目|年例|阶层|党派|书信|奏疏|诏令|史记|起居注|后宫|科举|驿路|chars|facs|armies|officeTree|adminHierarchy|classes|parties|letters|memorials|harem|items|vars)$/;

  function str(v) { return v == null ? '' : String(v).trim(); }
  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function isBox(v) { return !!v && typeof v === 'object'; }
  function copy(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function bytes(v) { var s = JSON.stringify(v) || '', n = 0; for (var i = 0; i < s.length; i++) n += s.charCodeAt(i) < 128 ? 1 : s.charCodeAt(i) < 2048 ? 2 : 3; return n; }
  function sizeOf(e) { return Array.isArray(e.data) ? e.data.length : Object.keys(e.data || {}).length; }

  function box(g) {
    if (!isBox(g.customLedgers) || Array.isArray(g.customLedgers)) g.customLedgers = {}; // arch-ok 裁判的册子只由本模块起架子
    return g.customLedgers;
  }
  function bare(raw) { return str(raw).replace(/^(?:GM\.)?customLedgers\./, '').replace(/\.data$/, ''); }
  function get(g, raw) {
    var n = bare(raw), all = g && g.customLedgers, e = own(all, n) ? all[n] : null;
    return isBox(e) && e.originKind === 'referee-ledger' ? { name: n, entry: e } : null;
  }
  function all(g) { return Object.keys((g && isBox(g.customLedgers) && g.customLedgers) || {}).map(function(k) { return get(g, k); }).filter(Boolean); }

  // ─── 公开 ───
  function isPublic(e) {
    var M = Referee.Measures;
    return isBox(e) && e.originKind === 'referee-ledger' && e.visibility === 'public' && e.sourceVisibility === 'public' && !e.hidden && !e.private && !e.secret &&
      !!(M && M.normalizePublicBasis(e.publicBasis)) && !!str(e.publicDescription);
  }
  function setVisibility(g, how) {
    var hit = get(g, how.name), e = hit && hit.entry, was = e && isPublic(e) ? 'public' : 'hidden', open = how.visibility === 'public', M = Referee.Measures, basis = open && M ? M.normalizePublicBasis(how.publicBasis) : null, said = str(how.publicDescription);
    if (!hit) return { ok: false, reason: '没有「' + bare(how.name) + '」这本册子' };
    if (open && (!basis || !said || said.length > NOTE_MAX || CODE.test(said))) return { ok: false, reason: '公开要有公开凭据，和 ' + NOTE_MAX + ' 字以内给玩家看的说明' };
    e.visibility = open ? 'public' : 'hidden'; // arch-ok 册子的公开范围只由本模块改
    if (open) e.sourceVisibility = 'public'; // arch-ok 同上
    e.publicBasis = basis; // arch-ok 同上
    e.publicDescription = open ? said : ''; // arch-ok 同上
    e.updatedTurn = Number(g.turn) || 0; // arch-ok 同上
    return { ok: true, name: hit.name, before: was, after: open ? 'public' : 'hidden', entry: copy(e) };
  }

  // ─── 立、记、改、销 ───
  // 册里的东西合不合规矩：纯数据、不夹代码、不太深不太大。回缘由，空就是合
  function badData(v, depth) {
    if (v === null || typeof v === 'boolean') return '';
    if (typeof v === 'number') return isFinite(v) ? '' : '数要是有限数';
    if (typeof v === 'string') return v.length > TEXT ? '一段字不过 ' + TEXT + ' 字' : CODE.test(v) ? '不收会运行的代码' : '';
    if (!isBox(v)) return '只收数、字、是非、一列、一组';
    if (depth >= DEPTH) return '套得太深，最多 ' + DEPTH + ' 层';
    var keys = Object.keys(v), list = Array.isArray(v);
    if (list && keys.length > ROWS) return '一列不过 ' + ROWS + ' 条';
    if (!list && keys.length > KEYS) return '一组不过 ' + KEYS + ' 样';
    for (var i = 0; i < keys.length; i++) {
      if (!list && (/^_|^(?:prototype|constructor)$/.test(keys[i]) || keys[i].length > 80 || CODE.test(keys[i]))) return '栏目名「' + keys[i].slice(0, 24) + '」不收';
      var bad = badData(v[keys[i]], depth + 1);
      if (bad) return bad;
    }
    return '';
  }
  function badWhole(data) { return !isBox(data) ? 'data 写一列 [] 或一组 {}' : badData(data, 0) || (bytes(data) > BYTES ? '一本册子装不下了（最多 ' + Math.round(BYTES / 1024) + 'KB），销掉没用的条目，或另立一本' : ''); }
  function badNew(g, name, spec) {
    var M = Referee.Measures;
    if (!name || name.length > NAME_MAX || /[\u0000-\u001f.<>[\]{}|\\/"'*=]/.test(name) || /^_|^(?:prototype|constructor)$/i.test(name)) return '册名 1 至 ' + NAME_MAX + ' 字，不带点号、括号、引号、斜杠';
    if (OURS.test(name) || (M && M.isReservedName && M.isReservedName(name))) return '「' + name + '」局里本来就有账，直接改那本，不另立';
    if (all(g).length >= CAP) return '已有 ' + CAP + ' 本册子，先销掉没用的（remove customLedgers.册名）';
    if (!isBox(spec) || Array.isArray(spec)) return '立册子写成 {description 记什么, data: [] 或 {}}，可加 owner 归哪一方';
    var odd = Object.keys(spec).filter(function(k) { return ['name', 'kind', 'description', 'owner', 'data'].indexOf(k) < 0; });
    if (odd.length) return '立册子只收 description、data、owner，没有「' + odd.join('、') + '」；条目写进 data，公开用 setMeasureVisibility';
    return badNote(spec.description, '缺 description，写明记什么') || (str(spec.owner).length > OWNER_MAX ? 'owner 不过 ' + OWNER_MAX + ' 字' : '') || badWhole(spec.data === undefined ? [] : spec.data);
  }
  function badNote(v, none) { return typeof v !== 'string' || !str(v) ? none : str(v).length > NOTE_MAX ? '说明不过 ' + NOTE_MAX + ' 字' : CODE.test(v) ? '不收会运行的代码' : ''; }

  function is(at) { return at === ROOT || at.indexOf(ROOT + '.') === 0; }
  /** 这一处能不能这么改。hit 是 Paths.find 找着的一处。回缘由，空就是能 */
  function rule(g, op, hit, next) {
    var way = hit.trail, name = String((way[1] || {}).key), part = way[2] && String(way[2].key);
    if (way.length < 2) return '写到哪一本：customLedgers.册名';
    if (way.length === 2) {
      if (op === 'remove') return '';
      if (op !== 'set') return '条目记在 customLedgers.' + name + '.data 里';
      return hit.missing ? badNew(g, name, next) : '已有这本册子；条目往 customLedgers.' + name + '.data 里记，不整本换';
    }
    if (part === 'data') return op === 'remove' && way.length === 3 ? '要清空就 set 成 []，整本不要了 remove customLedgers.' + name : op !== 'push' ? '' : !Array.isArray(hit.value) ? '这里是一组，要添一样就把名字写进路径用 set' :
      isBox(next) && str(next.name) && hit.value.some(function(x) { return isBox(x) && str(x.name) === str(next.name); }) ? '册里已有「' + str(next.name) + '」，改它那一条' : '';
    if (op === 'set' && part === 'description' && way.length === 3) return badNote(next, '写一句说明');
    if (op === 'set' && part === 'owner' && way.length === 3) return typeof next === 'string' && str(next) && str(next).length <= OWNER_MAX ? '' : '写归哪一方';
    return /^(?:visibility|public\w*|source\w*)$/.test(part) ? '公不公开用 setMeasureVisibility' : '册子的来历不改；条目在 customLedgers.' + name + '.data';
  }
  /** 落：立一本回那一条的全样；别的照路径写了以后，整本再核一遍大小和东西。回 { bad, made } */
  function create(g, name, spec, why) {
    var turn = Number(g.turn) || 0, data = copy(spec.data === undefined ? [] : spec.data);
    var e = { name: name, kind: Array.isArray(data) ? 'array' : 'object', description: str(spec.description), owner: str(spec.owner) || '全局', reason: str(why && why.reason), originKind: 'referee-ledger', createdTurn: turn, updatedTurn: turn,
      visibility: 'hidden', sourceVisibility: 'hidden', sourceMatterId: str(why && why.matterId), publicBasis: null, publicDescription: '', data: data };
    box(g)[name] = e; // arch-ok 册子只由本模块立
    return e;
  }
  function settle(g, name) {
    var hit = get(g, name), bad = hit ? badWhole(hit.entry.data) : '';
    if (!hit || bad) return bad;
    hit.entry.kind = Array.isArray(hit.entry.data) ? 'array' : 'object'; // arch-ok 同上
    hit.entry.updatedTurn = Number(g.turn) || 0; // arch-ok 同上
    return '';
  }

  // ─── 给人看 ───
  function plain(v) {
    if (Array.isArray(v)) return v.map(plain).filter(Boolean).join('、');
    if (isBox(v)) return Object.keys(v).filter(function(k) { return k !== 'id'; }).map(function(k) { return k + ' ' + plain(v[k]); }).join('，');
    return v === true ? '是' : v === false ? '否' : str(v);
  }
  function rowText(k, v) {
    var name = k || (isBox(v) ? str(v.name || v.title) : ''), rest = isBox(v) && !Array.isArray(v) ? Object.assign({}, v) : v;
    if (!k && name) { delete rest.name; if (!v.name) delete rest.title; }
    return [name, plain(rest)].filter(Boolean).join('：');
  }
  function rows(e) { return Array.isArray(e.data) ? e.data.map(function(v) { return rowText('', v); }) : Object.keys(e.data || {}).map(function(k) { return rowText(k, e.data[k]); }); }
  /** 册里一段段的字：查心得有没有把没公开的写出去用 */
  function words(v, out) {
    out = out || [];
    if (typeof v === 'string') out.push(v);
    else if (isBox(v)) Object.keys(v).forEach(function(k) { if (k !== 'name' && k !== 'title' && k !== 'id') words(v[k], out); });
    return out;
  }
  /** 册里的名目，一样也不能写出去：条目的名字（两个字起）、一组里各条的名目（三个字起）、栏目名（四个字起，短的多是「经手」「兵数」这类寻常栏目）。回 [{text, min}] */
  function names(v, out) {
    out = out || [];
    if (!isBox(v)) return out;
    Object.keys(v).forEach(function(k) {
      var x = v[k], list = Array.isArray(v);
      if (!list && /^(?:name|title|id)$/.test(k)) { if (typeof x === 'string') out.push({ text: x, min: k === 'id' ? 4 : 2 }); return; }
      if (!list) out.push({ text: k, min: isBox(x) ? 3 : 4 });
      names(x, out);
    });
    return out;
  }
  // 没公开的册子里改掉、删掉的，和收回公开以前就没公开过的：账上没有了，往后各回合照样不许写出去。只留近的 PAST 条
  var PAST = 400;
  function past(g) { return Array.isArray(g && g._refereeLedgerPast) ? g._refereeLedgerPast : []; }
  function bury(g, v) {
    var had = Object.create(null), rows = past(g).slice();
    rows.forEach(function(r) { had[r.min + ':' + r.text] = true; });
    words(typeof v === 'string' ? [v] : v).map(function(t) { return { text: t.slice(0, 400), min: 0 }; }).concat(names(v)).forEach(function(r) {
      if (!str(r.text) || had[r.min + ':' + r.text]) return;
      had[r.min + ':' + r.text] = true; rows.push(r);
    });
    g._refereeLedgerPast = rows.slice(-PAST); // arch-ok 册子的旧密只由本模块记
  }
  /** 玩家看得见的册子，条目已写成一行行的字 */
  function listPublic(g) {
    return all(g).filter(function(x) { return isPublic(x.entry); }).map(function(x) {
      var e = x.entry;
      return { name: x.name, owner: str(e.owner) || '全局', description: str(e.publicDescription), basis: str(e.publicBasis.label), createdTurn: e.createdTurn, updatedTurn: e.updatedTurn, rows: rows(e) };
    });
  }
  /** 开卷告诉裁判手上有哪些册子 */
  function brief(g) {
    return all(g).map(function(x) {
      var e = x.entry;
      return '· ' + ROOT + '.' + x.name + '（' + sizeOf(e) + ' 条，' + (str(e.owner) || '全局') + '，' + (isPublic(e) ? '玩家看得见' : '只有你看得见') + '，第 ' + e.updatedTurn + ' 期记到）：' + str(e.description);
    });
  }

  Referee.Ledgers = { ROOT: ROOT, CAP: CAP, box: box, get: get, all: all, is: is, isPublic: isPublic, setVisibility: setVisibility, rule: rule, create: create, settle: settle, rows: rows, words: words, names: names, past: past, bury: bury, listPublic: listPublic, brief: brief };
})(typeof window !== 'undefined' ? window : globalThis);
