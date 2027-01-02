// tm-referee-write-edit.js — 裁判的通用改账（推演两分·推2b）
//
// 局里有的都改得动：照路径（tm-referee-paths.js）设、加减、添一条、删一条，一次可改几处，全成或全撤。取代原先的 anyPath
//   （只能改单个值，皇威、民心、国库、军额、人物、势力都在禁改单上）。同志 12-28 定：裁判既是 harness，就给它足够大的权限。
// 权限大了，靠这几样兜住，不靠禁：
//   先看后写：改之前要看过现值（看过以后变了也要重看）；回执写原来和现在。
//   照同类比：写进去的东西要和同类的同一项是一个样子——类型、上下界、缺哪几样、引擎认不认得这个字段，都拿局里现成的同类去比，
//     不另写一张字段表。谁都没有的字段不收（引擎不认；记新量用 registerMeasure，记名册、清单立 customLedgers.册名，见 tm-referee-ledgers.js）。
//   走主人的门：有几样一处动、几处要跟着动的（库存、年例、军额、忠诚、纸币），折成那本账自己的落账代码去落（ROUTES）。
//   落完读回来核：和要写的不一样，整笔撤回。动了财政的，附引擎照新账重新测算的税入、支出，改没改到点子上一看就知道。
// 剩下不让改的只有三类，每条都写着缘由：LOCKED 是动了会坏局的（时辰、编号、玩家是谁、写出去的史），
//   ELSEWHERE 是一件事牵动一串、另有整套写法的（生死、任免、易主、和战……），DERIVED 是引擎每回合重算、改了留不住的（指给源头）。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};
  if (!Referee.Writes || !Referee.Paths || !Referee.Ledgers) throw new Error('tm-referee-write-edit.js 要装在 tm-referee-paths.js、tm-referee-ledgers.js、tm-referee-writes.js 之后');
  var Paths = Referee.Paths, Ledgers = Referee.Ledgers;

  var OPS = ['set', 'add', 'push', 'remove'], EDIT_MAX = 24, HIT_MAX = 3000, REASON_MAX = 160, JSON_MAX = 6000;
  var CODE = /\bfunction(?:\s+[A-Za-z_$][\w$]*)?\s*\(|=>|<script\b|\beval\s*\(|\bnew\s+Function\b|\bimport\s*\(|\brequire\s*\(/i;

  var LOCKED = [
    [/(?:^|\.)_|(?:^|\.)(?:__proto__|prototype|constructor)(?:\.|$)/, '下划线开头的是引擎自己的内部账'],
    [/^(?:turn|year|month|day|currentDay|sid|running|busy|saveName|clock|playerInfo|playerCharacterId|startContext|conf|ai|keyProfile)(?:\.|$)|\.isPlayer(?:Faction)?$/, '时辰、存档和玩家是谁，改了这局就乱了'],
    [/(?:^|\.)(?:id|sid|factionId|commanderId|holderId|characterId)$/, '编号是各处互相认人认物用的，改了就对不上'],
    [/^(?:chars|facs|armies)\.(?:[^.[\]]+|\[[^\]]*\])\.name$/, '各处照名字认他，改名会断线；要改称号，人物改 title，国号用 establish'],
    [/^(?:shijiHistory|qijuHistory|jishiRecords|biannianItems|evtLog|turnChanges|yearlyChronicles|monthlyChronicles|chronicleAfterwords|memoryArchive|conv|playerDecisions|officeChanges|battleHistory|eraStateHistory)(?:\.|$)/, '这是已经写出去、玩家看过的记录，不改旧史；要天下知道新事用 message']
  ];
  var ELSEWHERE = [
    [/^chars\..+\.(?:alive|dead|isDead|deceased|death\w*|diedAt)$/, 'death（人死了要开缺、丧仪、继承一起办）'],
    [/^chars\.(?:[^.[\]]+|\[[^\]]*\])\.(?:officialTitles?|concurrentTitles?|position|post|office|title)(?:\.|$)|^officeTree\..+\.(?:holder|actualHolders|actualCount|vacancyCount)(?:\.|$)|\.governor(?:Id|Name)?$/, 'office（任免要动官册、官衔、官库）'],
    [/^chars\.(?:[^.[\]]+|\[[^\]]*\])\.faction$/, 'person 的改投（改投要动军、官、亲族）'],
    [/^facs\.(?:[^.[\]]+|\[[^\]]*\])\.(?:leader(?:Name|Info|ship)?|ruler)(?:\.|$)/, 'succession（易主要动名分和人心）'],
    [/^(?:factionRelations(?:Map)?|activeWars|treaties)(?:\.|$)|^facs\.(?:[^.[\]]+|\[[^\]]*\])\.(?:relations?|allies|enemies|vassals?|liege|tributeRate|treaties)(?:\.|$)/, 'diplomacy（和战、盟约、宗藩两头都要记）'],
    [/^affinityMap(?:\.|$)/, 'affinity（亲疏两头都要记）'],
    [/^armies\.(?:[^.[\]]+|\[[^\]]*\])\.(?:commander\w*|general|leader|location|garrison|destination|faction|owner|marchDaysLeft)(?:\.|$)/, 'army（调防、换帅、改隶要动军令和行程）'],
    [/^place\..+\.(?:owner|currentOwner|factionId|dejureOwner|taxAuthorityFactionId)$/, 'territory（易手要动地图、军、官）'],
    [/^timeline(?:\.|$)/, 'timeline（排期）'], [/^letters(?:\.|$)|^memorials(?:\.|$)/, 'message（书信、奏疏要有人写、有路送）']
  ];

  function str(v) { return v == null ? '' : String(v).trim(); }
  function stop(reason) { return { stop: { ok: false, reason: reason + '。这笔不落' } }; }
  function isBox(v) { return !!v && typeof v === 'object'; }
  function copy(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function typeOf(v) { return v === null || v === undefined ? '空' : Array.isArray(v) ? '一列' : { number: '数', string: '字', boolean: '是非', object: '一组' }[typeof v]; }
  function same(a, b) {
    if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= Math.max(1e-6, Math.abs(b) * 1e-9);
    return JSON.stringify(a) === JSON.stringify(b);
  }
  // 「一批」写成「*」的也照每一条查；整条的路径照正名查一遍、照写法查一遍
  function barred(at) {
    var i;
    for (i = 0; i < LOCKED.length; i++) if (LOCKED[i][0].test(at)) return '「' + at + '」不能改：' + LOCKED[i][1];
    for (i = 0; i < ELSEWHERE.length; i++) if (ELSEWHERE[i][0].test(at)) return '「' + at + '」用 ' + ELSEWHERE[i][1];
    var d = Paths.derived(at);
    return d ? '「' + at + '」改了留不住：' + d : '';
  }
  function measureRule(g, at, next) { // 裁判登记的新量：只改 value，不出上下限；别的变量不动可见性和来历
    var m = /^vars\.([^.]+)(?:\.(.+))?$/.exec(at);
    if (!m) return '';
    var v = g.vars && g.vars[m[1]], M = Referee.Measures, mine = !!(M && M.isMeasureKey && M.isMeasureKey(m[1])) || !!(v && v.originKind === 'referee-register');
    if (mine && m[2] !== 'value') return '「' + m[1] + '」是登记的新量，只改它的 value；公不公开用 setMeasureVisibility';
    if (!mine && /^(?:hidden|private|secret|visibility|originKind|source\w*|public\w*|derived|formula|readonly|readOnly|armyArrears)(?:\.|$)/.test(m[2] || '')) return '变量的可见性、来历、算法不改';
    if (m[2] === 'value' && v && (v.derived || v.formula || v.readonly || v.readOnly || v.armyArrears)) return '「' + m[1] + '」是照别的数算的，改它的源头';
    if (m[2] === 'value' && v && typeof next === 'number' && ((typeof v.min === 'number' && next < v.min) || (typeof v.max === 'number' && next > v.max))) return '「' + m[1] + '」的范围是 ' + v.min + '～' + v.max;
    return '';
  }

  // ─── 照同类比 ───
  var UNSET = { 'keju.quotaPerExam': 0 }; // 剧本可以不写、引擎照样认的
  function bounds(h, old, next, kin) {
    if (typeof next !== 'number') return '';
    if (!isFinite(next)) return '不是有限数';
    var peers = kin.concat(typeof old === 'number' ? [old] : []).filter(function(x) { return typeof x === 'number'; });
    if (!peers.length) return '';
    var lo = Math.min.apply(null, peers), hi = Math.max.apply(null, peers), key = String(h.key);
    if (next < 0 && lo >= 0) return '同类没有负数';
    if (next > 1 && hi <= 1 && /rate|share|ratio|purity|level$|compliance|accuracy|prevalence/i.test(key)) return '同类都在 0～1，写成小数';
    if (next > 100 && lo >= 0 && hi <= 100 && /index|loyal|morale|training|control|ambition|minxin|corruption|satisf|influence|cohesion|prosper|strength|supply|integrity|intellig|valor|administ|unity|stabil|vibran|value|stress|health|independ|quality/i.test(key)) return '同类都在 0～100';
    return '';
  }
  // 添进来、换上去的一组：键要是同类有的，同类条条都有的不能缺
  function shape(next, kin) {
    var peers = kin.filter(function(x) { return isBox(x) && Array.isArray(x) === Array.isArray(next); }).slice(0, 60);
    if (!peers.length || Array.isArray(next)) return '';
    var known = Object.create(null), n = peers.length;
    peers.forEach(function(p) { Object.keys(p).forEach(function(k) { if (p[k] != null) (known[k] = known[k] || []).push(p[k]); }); });
    var odd = Object.keys(next).filter(function(k) { return !known[k]; });
    if (odd.length && !Paths.likeMap(peers[0])) return '同类没有「' + odd.join('、') + '」这几样，引擎不认；同类有：' + Object.keys(known).filter(function(k) { return k.charAt(0) !== '_'; }).slice(0, 30).join('、');
    var wrong = Object.keys(next).filter(function(k) { return known[k] && next[k] != null && typeOf(next[k]) !== typeOf(known[k][0]) && !known[k].some(function(x) { return typeOf(x) === typeOf(next[k]); }); });
    if (wrong.length) return wrong.map(function(k) { return '「' + k + '」同类写的是' + typeOf(known[k][0]) + '（' + Paths.short(known[k][0], 40) + '）'; }).join('；');
    var need = Object.keys(known).filter(function(k) { return known[k].length === n && k.charAt(0) !== '_' && k !== 'id' && k !== 'sid' && next[k] === undefined; });
    if (need.length && n > 1) return '还缺「' + need.slice(0, 16).join('、') + '」，同类条条都有；照一条现成的写：' + Paths.short(peers[0], 500);
    return '';
  }
  function called(x) { return isBox(x) ? str(x.id) || str(x.name) : ''; }
  // 整块换上去：原有的不许丢，里头碰到不归这里改的一样拦。引擎自己的下划线账看不见，替它带过去
  function swap(at, old, next, depth) {
    if (!isBox(old) || !isBox(next) || Array.isArray(old) !== Array.isArray(next) || depth > 8) return '';
    var list = Array.isArray(old), gone = list ? old.filter(function(x) { return called(x) && !next.some(function(y) { return called(y) === called(x); }); }).map(function(x) { return str(x.name) || str(x.id); })
      : Object.keys(old).filter(function(k) { return k.charAt(0) !== '_' && old[k] != null && next[k] === undefined; });
    if (gone.length) return '整块换会丢了「' + gone.slice(0, 8).join('、') + (gone.length > 8 ? '」等 ' + gone.length + ' 样' : '」') + '：往里写到要改的那一项；真要去掉的，一条条 remove';
    var keys = Object.keys(next);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i], x = next[k], was = list ? old.filter(function(y) { return called(x) && called(y) === called(x); })[0] : old[k], here = at + '.' + (list ? str(isBox(x) && x.name) || k : k);
      if (list && was === undefined) continue;
      if (same(was, x)) continue;
      var no = barred(here) || swap(here, was, x, depth + 1);
      if (no) return no;
    }
    if (!list) Object.keys(old).forEach(function(k) { if (k.charAt(0) === '_' && next[k] === undefined) next[k] = old[k]; });
    return '';
  }
  // 同一个人、一方、一军，别处也挂着他的（旧名册、某处的引用）：认的是他本人，只许从他自己那本改
  function alias(g, h) {
    var root = String(h.trail[0].key);
    if (/^(?:chars|facs|armies)$/.test(root)) return '';
    for (var i = 0; i < h.trail.length; i++) {
      var v = h.trail[i].value, book = isBox(v) && !Array.isArray(v) && ['chars', 'facs', 'armies'].filter(function(k) { return (g[k] || []).indexOf(v) >= 0; })[0];
      if (book) return '这就是 ' + book + '.' + (str(v.name) || str(v.id)) + ' 本身，写那条路径';
    }
    return '';
  }
  function judge(g, h, next) {
    var old = h.value, kin = Paths.kin(h), last = h.trail[h.trail.length - 1];
    if (isBox(old) && isBox(next) && h.trail.length === 1) return '这是整本账，不整本换；往里写到要改的那一项，或 push、remove 一条条改';
    if (typeof next === 'string' && CODE.test(next) || isBox(next) && CODE.test(JSON.stringify(next))) return '不收会运行的代码';
    if (isBox(next) && isBox(old) && JSON.stringify(old).length > JSON_MAX) return '这一处东西多，不整本换；往里写到要改的那一项，或 push、remove 一条条改';
    if (isBox(next) && JSON.stringify(next).length > JSON_MAX) return '一处最多写 ' + JSON_MAX + ' 字，分开写';
    if (old === undefined || old === null) {
      if (own(UNSET, h.at)) return typeOf(next) === typeOf(UNSET[h.at]) ? '' : '写' + typeOf(UNSET[h.at]);
      if (!kin.length && !(last && Paths.likeMap(last.box, last.key))) return '同类里谁都没有「' + h.key + '」这一项，引擎不认；要记局里没有的，一个数用 registerMeasure，名册、清单立一本 customLedgers.册名';
      if (kin.length && !kin.some(function(x) { return typeOf(x) === typeOf(next); })) return '同类的这一项是' + typeOf(kin[0]) + '（' + Paths.short(kin[0], 60) + '），不是' + typeOf(next);
    } else if (typeOf(next) !== typeOf(old) && !kin.some(function(x) { return typeOf(x) === typeOf(next); })) {
      return '原来是' + typeOf(old) + '（' + Paths.short(old, 60) + '），同类也没有写成' + typeOf(next) + '的';
    }
    var bad = bounds(h, old, next, kin) || (isBox(next) ? shape(next, isBox(old) && typeOf(old) === typeOf(next) ? [old] : kin) || swap(h.at, old, next, 0) : '');
    return bad;
  }

  // ─── 主人的门：回 null 是没有主人，照路径直接写；回 { rows, run } 照它落 ───
  function row(e, more) { return Object.assign({ reason: e.reason }, more); }
  function deltaOf(e, h) { return (e.op === 'add' ? e.value : Number(e.value) - Number(h.value)); }
  function failed(r) { return (r.failed || []).map(function(f) { return str(f && (f.reason || f.code)); }).filter(Boolean).join('；').slice(0, 220) || '落账代码没收'; }
  var RES = { money: '银', grain: '粮', cloth: '布', balance: '银' };
  var ROUTES = [
    // 裁判自立的册子：规矩在 tm-referee-ledgers.js；写完整本再核一遍
    { re: /^customLedgers\./, go: function(e, h, kit, post, how) {
      var g = kit.world(), name = String(h.trail[1].key), whole = h.trail.length === 2;
      if (whole && e.op === 'set') { h.next = copy(Ledgers.create(g, name, e.value, { reason: e.reason, matterId: how.matter })); return ''; }
      if (h.value !== undefined && e.op !== 'push' && !Ledgers.isPublic((Ledgers.get(g, name) || {}).entry)) { // 原先记的没公开过：改了删了，也还是不能写出去的
        if (whole) Ledgers.bury(g, [name, h.value.description, h.value.reason, h.value.data]); else { var gone = {}; gone[h.key] = copy(h.value); Ledgers.bury(g, gone); }
      }
      return put(kit, e, h) || (whole ? '' : Ledgers.settle(g, name));
    } },
    // 国库、内帑、地方库的现存：折成一笔收支，收支簿、账簿、事件都有它
    { re: /^(guoku|neitang)(?:\.ledgers)?\.(money|grain|cloth|balance)(?:\.stock)?$|^place\..+\.publicTreasury\.(money|grain|cloth)\.stock$/, go: function(e, h, kit, post, how) {
      var m = this.re.exec(h.at), k = m[2] === 'balance' ? 'money' : m[2] || m[3], n = Math.round(deltaOf(e, h) * 100) / 100, node = m[3] ? h.trail[0].value : null;
      if (!RES[k]) return '认不出是银是粮';
      if (m[3] && !h.trail[0].leaf) return '这一处的库由下属各处加总：整省出入用 treasury，要指定哪一处就写到最底下那一层：' + (h.trail[0].value.children || []).slice(0, 8).map(function(c) { return 'place.' + c.name; }).join('、');
      if (Number(h.value) + n < 0) return '现存 ' + h.value + '，不够减 ' + (-n);
      if (!n) return '';
      var r = post('fiscal_adjustments', row(e, { id: how.id + ':' + e.n, target: node ? 'province:' + str(node.id) : m[1], kind: n < 0 ? 'expense' : 'income', resource: k, amount: Math.abs(n), name: str(e.reason).slice(0, 24), category: '调整', recurring: false }));
      return r.ok ? '' : failed(r);
    } },
    // 别的势力自己那本：只有现存数的直接加减，立了收支账的照账走
    { re: /^facs\.(?:[^.[\]]+|\[[^\]]*\])\.(treasury|privateTreasury|neitang|guoku)\.(money|grain|cloth)$/, go: function(e, h, kit, post, how) {
      var fac = h.trail[1].value, k = h.key, n = Math.round(deltaOf(e, h) * 100) / 100, box = h.box;
      if (Number(h.value) + n < 0) return '现存 ' + h.value + '，不够减 ' + (-n);
      if (!(box.ledgers && box.ledgers[k])) { box[k] = Number(h.value) + n; if (k === 'money' && typeof box.balance === 'number') box.balance = box[k]; return ''; }
      var r = post('fiscal_adjustments', row(e, { id: how.id + ':' + e.n, faction: str(fac.id), target: /^(?:treasury|guoku)$/.test(h.trail[2].key) ? 'guoku' : 'neitang', kind: n < 0 ? 'expense' : 'income', resource: k, amount: Math.abs(n), name: str(e.reason).slice(0, 24), category: '调整', recurring: false }));
      return r.ok ? '' : failed(r);
    } },
    // 年例：立一条、停一条
    { re: /^(guoku|neitang)\.(extraIncome|extraExpense)(?:\.[^.]+)?$/, ops: ['push', 'remove'], go: function(e, h, kit, post, how) {
      var m = this.re.exec(h.at), kind = m[2] === 'extraIncome' ? 'income' : 'expense', v = e.value || {};
      if (e.op === 'remove') {
        var gone = post('fiscal_adjustments', row(e, { target: m[1], kind: kind, action: 'stop', id: str(h.value && h.value.id), name: str(h.value && h.value.name), resource: str(h.value && h.value.resource) || 'money', amount: 0 }));
        return gone.ok ? '' : failed(gone);
      }
      if (!str(v.name) || !(Number(v.amount) > 0) || !RES[str(v.resource) || 'money']) return '年例写成 {name 名目, amount 每年多少, resource: money|grain|cloth}，可加 stopAfterTurn 到第几回合止';
      var list = kit.world()[m[1]][m[2]] || [];
      if (list.some(function(x) { return x && x.recurring && str(x.name) === str(v.name); })) return '已有同名的年例「' + v.name + '」，改它的 amount';
      var r = post('fiscal_adjustments', row(e, { id: how.id + ':' + e.n, target: m[1], kind: kind, resource: str(v.resource) || 'money', amount: Number(v.amount), name: str(v.name), category: str(v.category) || str(v.name), recurring: true, stopAfterTurn: v.stopAfterTurn }));
      return r.ok ? '' : failed(r);
    } },
    // 兵额：增是募（本方的军照引擎支募兵银、领军械），减是裁
    { re: /^armies\.(?:[^.[\]]+|\[[^\]]*\])\.soldiers$/, go: function(e, h, kit, post) {
      var a = h.trail[1].value, n = Math.round(deltaOf(e, h));
      if (Number(h.value) + n < 0) return '现有 ' + h.value + ' 人，不够减';
      if (!n) return '';
      var r = post('army_changes', row(e, { armyId: str(a.id), name: str(a.name), faction: str(a.faction), delta: n, action: n > 0 ? 'recruit' : 'disband', reason: (n > 0 ? '募兵：' : '裁汰：') + e.reason }));
      return r.ok ? '' : failed(r);
    } },
    { re: /^armies(?:\.[^.]+)?$/, ops: ['push'], go: function(e, h, kit, post) {
      var v = e.value || {};
      if (!str(v.name) || !(Number(v.soldiers) > 0) || !str(v.faction)) return '新建一军写成 {name 军名, soldiers 兵额, faction 哪一方, garrison 驻地, armyType 兵种, commander 统帅}';
      if (!kit.find('fac', v.faction).it) return '没有「' + v.faction + '」这一方';
      if (str(v.commander) && !kit.find('char', v.commander).it) return '没有「' + v.commander + '」这个人';
      var r = post('army_changes', row(e, Object.assign({}, v, { action: 'create', reason: '建军：' + e.reason })));
      if (!r.ok) return failed(r);
      return kit.world().armies.some(function(a) { return a && str(a.name) === str(v.name); }) ? '' : '建军没有落下';
    } },
    // 名册上添一个人：新出头的，或宫里生下来的
    { re: /^chars(?:\.[^.]+)?$/, ops: ['push'], go: function(e, h, kit) {
      var v = e.value || {}, g = kit.world(), name = str(v.name), age = Number(v.age), R = TM.Roster, sex = { 男: '男', 女: '女', male: '男', female: '女' }[str(v.gender)], kin = {}, want = '添一个人写成 {name 姓名, gender 男或女, age 岁数, faction 哪一方, location 在哪, origin 出身, bio 来历}；生下来的 age 写 0，再写 mother、father';
      if (!name || !sex || !(age >= 0 && age <= 110) || v.age == null) return want;
      if (!R || typeof R.createChar !== 'function') return '名册没装上';
      if ((g.chars || []).some(function(c) { return c && str(c.name) === name; })) return '名册里已有「' + name + '」，同名的不再添；要改他，写 chars.' + name + ' 底下那一项';
      if (str(v.officialTitle) || str(v.title)) return '官、爵不在这里写：先入册，再用 office 授官、person 封爵';
      if (str(v.faction) && !kit.find('fac', v.faction).it) return '没有「' + v.faction + '」这一方';
      var lost = ['mother', 'father'].filter(function(k) { if (!str(v[k])) return false; kin[k] = kit.find('char', v[k]).it || (g.chars || []).filter(function(c) { return c && str(c.name) === str(v[k]); })[0]; return !kin[k]; });
      if (lost.length) return '名册里没有「' + str(v[lost[0]]) + '」这个人';
      var fac = str(v.faction) || str((kin.father || kin.mother || {}).faction), data = Object.assign({ loyalty: 50, ambition: 40, integrity: 50, intelligence: 50, valor: 50, military: 50, administration: 50, management: 50, diplomacy: 50, charisma: 50, benevolence: 50, stress: 0, party: '', officialTitle: '', title: '',
        location: str((kin.mother || kin.father || {}).location), resources: { health: 80, privateWealth: { money: 0, grain: 0, cloth: 0 }, publicPurse: { money: 0, grain: 0, cloth: 0 } } }, copy(v), { name: name, age: Math.floor(age), gender: sex, faction: fac, alive: true, _createdTurn: g.turn || 1, _addedBy: 'referee' });
      delete data.id; delete data.isPlayer; delete data.mother; delete data.father;
      Object.keys(data).forEach(function(k) { if (k.charAt(0) === '_' && k !== '_createdTurn' && k !== '_addedBy') delete data[k]; });
      if (typeof g.year === 'number' && data.birthYear == null) data.birthYear = g.year - data.age;
      if (kin.father && kin.father.isPlayer) data.parentOf = kin.father.name;
      var made = R.createChar(data, { world: g, father: kin.father, mother: kin.mother, defaultAge: 30, authoritative: true });
      if (kin.mother && data.age === 0 && g.harem && Array.isArray(g.harem.pregnancies)) g.harem.pregnancies = g.harem.pregnancies.filter(function(x) { return !x || (x.motherName || x.mother) !== kin.mother.name; });
      if (data.parentOf && global.HaremSettlement && global.HaremSettlement.updateSuccession) global.HaremSettlement.updateSuccession();
      return made && g.chars.indexOf(made) >= 0 ? '' : '没有入册';
    } },
    // 宫中有孕：只认在世的女眷，同一人不记两回；日子自己走，足月了由裁判写明
    { re: /^harem\.pregnancies(?:\.[^.]+)?$/, ops: ['push'], go: function(e, h, kit) {
      var v = e.value || {}, g = kit.world(), ref = str(v.motherName || v.mother || (typeof v === 'string' ? v : '')), who = kit.find('char', ref).it, list;
      if (!who) return '写成 {mother 谁, progressDays 已有多少天}；名册里没有在世的「' + ref + '」';
      list = g.harem.pregnancies = Array.isArray(g.harem.pregnancies) ? g.harem.pregnancies : [];
      if (list.some(function(x) { return x && (x.motherName || x.mother) === who.name; })) return who.name + '已经记着有孕了';
      list.push({ motherName: who.name, mother: who.name, motherId: who.id, progressDays: Math.max(0, Number(v.progressDays) || 0), startTurn: g.turn || 1, detail: str(v.detail).slice(0, 60) });
      return '';
    } },
    // 税率、立税、罢税：走税制那段，各地另定的税率跟着折，民心跟着动
    { re: /^fiscalConfig\.taxList(?:\.(?:[^.[\]]+|\[[^\]]*\])(?:\.rate)?)?$/, go: function(e, h, kit, post, how) {
      var FE = global.FiscalEngine, tax = h.key === 'rate' ? h.trail[2].value : h.value, spec, v = e.value || {};
      if (e.op === 'push') {
        var odd = shape(v, h.value || []);
        if (odd) return odd;
        spec = { op: 'add', tax: Object.assign({}, copy(v), { id: str(v.id) || how.id + ':' + e.n }) };
      } else if (e.op === 'remove' && h.key !== 'rate') spec = { op: 'remove', taxId: str(tax.id) || str(tax.name) };
      else if (h.key === 'rate' && e.op !== 'remove') spec = { op: 'rate', taxId: str(tax.id) || str(tax.name), rate: h.next };
      else return plain(kit, kit.world(), e, h);
      var r = FE.applyPlayerTaxReform(spec);
      return r && r.ok ? '' : str(r && r.reason) || '税制没落下';
    } },
    // 分地方、有期限的征免：地方、税目、成数、期限逐项写明，税务那段照着登记
    { re: /^fiscalConfig\.taxPolicies$/, ops: ['push'], go: function(e, h, kit, post, how) {
      if (!isBox(e.value)) return '写成 {region 哪里, tax 哪项税, times 照原额收几倍, days 多少天}：times 0 是全免，0.7 是减三成；改税率写 rate，复征写 restore:true；天下写「天下」，除外的写 except；长期不写 days';
      var r = TM.TaxPolicy ? TM.TaxPolicy.apply(kit.world(), e.value, { sourceId: how.id + ':' + e.n }) : null;
      return r && r.ok ? '' : str(r && r.reason) || '征免没登记上';
    } },
    // 设官、裁官：走改制那段，在任的一并离任
    { re: /^officeTree(?:\..+)?$/, ops: ['push', 'remove'], go: function(e, h, kit) {
      var last = h.trail[h.trail.length - 1], up = h.trail[h.trail.length - 2], list = e.op === 'push' ? String(last.key) : up && String(up.key), host = null, v = e.value || {}, spec;
      if (['officeTree', 'subs', 'positions'].indexOf(list) < 0) return plain(kit, kit.world(), e, h);
      if (list !== 'officeTree') host = h.trail[h.trail.length - (e.op === 'push' ? 2 : 3)].value;
      if (e.op === 'push' && !str(v.name)) return '写成 {name, …}';
      spec = Object.assign(e.op === 'push' ? { reformDetail: '增设' } : { reformDetail: '裁撤' }, { action: 'reform', reason: e.reason });
      if (list === 'positions') {
        spec = Object.assign({}, e.op === 'push' ? v : {}, spec, { dept: str(host.name), deptId: str(host.id) || undefined, position: str(e.op === 'push' ? v.name : h.value.name), newRank: v.rank });
        delete spec.name; delete spec.id;
        if (e.op === 'remove' && sameDept(kit.world().officeTree, spec.dept) > 1) return '「' + spec.dept + '」不止一处，先改名分清';
      } else if (e.op === 'push') Object.assign(spec, { dept: host ? str(host.name) : str(v.name), deptId: host ? str(host.id) || undefined : undefined, newDept: host ? str(v.name) : undefined, positions: v.positions || [] });
      else Object.assign(spec, { dept: str(h.value.name), deptId: str(h.value.id) || undefined });
      var r = global.applyReformToTree(kit.world(), spec);
      return r && r.applied ? '' : str(r && r.summary) || '改制没落下';
    } },
    { re: /^chars\.(?:[^.[\]]+|\[[^\]]*\])\.loyalty$/, go: function(e, h) {
      var ch = h.trail[1].value, r = global.adjustCharacterLoyalty(ch, deltaOf(e, h), e.reason, { source: 'referee-edit', round: false });
      return r && r.ok ? '' : str(r && r.reason) || '忠诚没落下';
    } },
    // 实力：归零就是亡了，亡国有整套后事；会战里引擎已经扣过的，不许再扣一遍
    { re: /^facs\.(?:[^.[\]]+|\[[^\]]*\])\.strength$/, go: function(e, h, kit) {
      var g = kit.world(), f = h.trail[1].value, api = TM.Endturn && TM.Endturn.AI && TM.Endturn.AI.apply, d = deltaOf(e, h);
      if (f.destroyed || (typeof h.value === 'number' && h.value <= 0 && !kit.isPlayerFac(f))) return '已经亡了';
      if (!(h.next > 0)) return '归零就是亡了，用 fall；没亡的写 1 以上';
      if (d < 0 && api && api.guardBattleStrengthDelta && api.guardBattleStrengthDelta(g, f.name, d) === 0) return '这回合会战里已经扣过了，再扣是双算';
      return put(kit, e, h);
    } },
    // 户口：丁、户照口数一同增减
    { re: /^place\..+\.populationDetail\.mouths$/, go: function(e, h, kit) {
      var d = h.box, r = Number(h.value) > 0 ? h.next / Number(h.value) : 1;
      if (!(h.next >= 0) || Math.round(h.next) !== h.next) return '口数写整数，不小于 0';
      Object.keys(d).forEach(function(k) { if (typeof d[k] === 'number' && /^(?:ding|households|(?:registered|taxable)(?:Mouths|Households|Ding))$/.test(k)) d[k] = Math.round(d[k] * r); });
      return put(kit, e, h);
    } },
    // 一处的灾异、风云：走区划状态那本账，到期自己撤
    { re: /^place\..+\.statusEffects(?:\.[^.]+)?$/, ops: ['push', 'remove'], go: function(e, h, kit) {
      var RS = TM.RegionStatus, g = kit.world(), div = h.trail[0].value, v = isBox(e.value) ? e.value : {};
      if (!RS || !RS.tracks(g, div)) return '引擎不结算这一处的境况';
      if (e.op === 'remove') return h.value && /^(?:disaster|event)$/.test(h.value.kind) && RS.remove(div, str(h.value.id), h.value.source, g) ? '' : '只撤得掉灾异、风云';
      if (!str(v.name) || !/^(?:disaster|event)$/.test(v.kind)) return '写成 {name 名, kind: disaster|event, econPct 岁入增减几成（-0.3 是减三成）, minxinPerTurn 每回合民心增减, durationDays 几日（长存不写）}';
      if (RS.list(div).some(function(x) { return x && x.name === str(v.name); })) return '那里已有「' + v.name + '」，先 remove 再立';
      return RS.invalidReason(Object.assign({ desc: e.reason }, v)) || (RS.add(div, { name: v.name, kind: v.kind, econPct: v.econPct, minxinPerTurn: v.minxinPerTurn, durationDays: v.durationDays, desc: e.reason, source: 'ai' }, g) ? '' : '境况没立下');
    } },
    // 党派的势力、内聚有两本账（parties、partyState），引擎拿两本的差并账：一起写，水位也写，不然下回合照旧数盖回来
    { re: /^(?:parties|partyState)\.(?:[^.[\]]+|\[[^\]]*\])\.(?:influence|cohesion)$/, go: function(e, h, kit) {
      var g = kit.world(), p = partyOf(g, h), b = p && g.partyState && g.partyState[p.name], k = h.key;
      if (!p) return '认不出是哪一党';
      p[k] = h.next;
      if (b) { b[k] = b['_synced_' + k] = h.next; if (Array.isArray(b.historyLog)) b.historyLog.push({ turn: g.turn, field: k, delta: Paths.tidy(h.next - Number(h.value)), reason: e.reason }); }
      return '';
    } },
    // 盟敌两头都记；引擎并账只添不减，正册也跟着改
    { re: /^parties\.(?:[^.[\]]+|\[[^\]]*\])\.(?:allies|enemies|rivals)(?:\.[^.]+)?$|^partyState\.(?:[^.[\]]+|\[[^\]]*\])\.(?:alliedWith|conflictWith)(?:\.[^.]+)?$/, go: function(e, h, kit) {
      if (e.op !== 'push' && e.op !== 'remove') return '盟敌一家一家 push、remove';
      var g = kit.world(), p = partyOf(g, h), who = e.op === 'push' ? e.value : h.value, o = partyNamed(g, isBox(who) ? who.name || who.party : who), ally = /^all/.test(String(h.trail[2].key)), api = TM.Endturn && TM.Endturn.AI && TM.Endturn.AI.apply;
      if (!p || !o || p === o) return '没有「' + str(isBox(who) ? who.name : who) + '」这一党；写党名，有：' + (g.parties || []).map(function(x) { return x.name; }).join('、');
      if (!api || !api.landPartyRelation({ party: p.name, target: o.name, relation: e.op === 'remove' ? 'neutral' : ally ? 'ally' : 'rival', reason: e.reason }, true)) return '盟敌近账没落下';
      [[p, o], [o, p]].forEach(function(x) {
        ['allies', 'enemies', 'rivals'].forEach(function(k) { if (Array.isArray(x[0][k])) x[0][k] = x[0][k].filter(function(y) { return partyNamed(g, isBox(y) ? y.name || y.party : y) !== x[1]; }); });
        if (e.op === 'push') { var to = ally ? 'allies' : 'enemies'; if (!Array.isArray(x[0][to])) x[0][to] = []; x[0][to].push(x[1].name); }
      });
      return '';
    } },
    // 党的主张：当下要争什么，由目标册派生，立成居首的目标才留得住
    { re: /^parties\.(?:[^.[\]]+|\[[^\]]*\])\.(?:currentAgenda|shortGoal)$/, go: function(e, h, kit) {
      var g = kit.world(), p = h.trail[1].value, PG = TM.PartyGoals, k = h.key;
      if (typeof h.next !== 'string' || !str(h.next)) return '写一句话';
      var goal = PG && PG.setGoal(g, p, { kind: k, text: str(h.next), priority: 96 }, { turn: g.turn, source: 'referee', expiresTurn: Number(g.turn) + 6 });
      if (!goal) return '目标册没收';
      (p.goals || []).forEach(function(x) { if (x !== goal && x.kind === k && x.priority >= goal.priority) x.priority = goal.priority - 1; });
      p[k] = goal.text;
      if (k === 'currentAgenda') p._agendaTurn = g.turn;
      return '';
    } },
    // 党魁：名册、位阶一起换
    { re: /^parties\.(?:[^.[\]]+|\[[^\]]*\])\.(?:leader|head)$/, go: function(e, h, kit) {
      var g = kit.world(), p = h.trail[1].value, c = kit.find('char', h.next).it, sink = TM.AIChange && TM.AIChange.Narrative, bad = [];
      if (!c || c.alive === false || c.dead) return '没有「' + h.next + '」这个在世的人';
      if (str(c.party) && partyNamed(g, c.party) !== p) return c.name + '是' + c.party + '的人';
      (g.chars || []).forEach(function(x) { if (x && x !== c && CHIEF.test(str(x.partyRank)) && partyNamed(g, x.party) === p) x.partyRank = str(x.partyRank).replace(CHIEF, '') || '成员'; });
      if (!sink || sink.applyStructuredPartyUpdate(g, p, { name: p.name, updates: { leader: str(c.id) || c.name }, reason: e.reason }, bad) !== 1) return bad.map(function(x) { return x.reason; }).join('；') || '党魁没换成';
      if (p.leaderId != null) p.leaderId = c.id;
      if (isBox(p.leadership) && p.leadership.chief) p.leadership.chief = c.name;
      if (!str(c.party)) c.party = p.name;
      if (!CHIEF.test(str(c.partyRank))) c.partyRank = '党魁';
      return '';
    } },
    { re: /^currency\.paper\.(?:issuances|activeIssuances)$/, ops: ['push'], go: function(e, h, kit) {
      var CE = global.CurrencyEngine, was = kit.world().currency.paper.issuances.length;
      if (!CE || typeof CE.issuePaper !== 'function') return '钞法没装上';
      var r = CE.issuePaper(e.value || {});
      return r && (r.ok || r.success) || kit.world().currency.paper.issuances.length > was ? '' : str(r && (r.reason || r.error)) || '发钞没落下';
    } }
  ];
  var CHIEF = /^(?:党魁|首领|领袖|魁首)[·\s]*/; // 剧本写位阶常带兼职：「首领·上公」「党魁·知枢密院事」
  // 剧本里写党名常带注脚：「齐党(部分)」也是齐党
  function partyNamed(g, name) {
    var n = str(name), all = g.parties || [], bare = n.split(/[（(]/)[0].trim();
    return all.filter(function(p) { return p && (p.name === n || (str(p.id) && str(p.id) === n)); })[0] || all.filter(function(p) { return p && bare && str(p.name).split(/[（(]/)[0].trim() === bare; })[0] || null;
  }
  function partyOf(g, h) { return h.trail[0].key === 'parties' ? h.trail[1].value : partyNamed(g, h.trail[1].key); }
  function sameDept(tree, name) { return (tree || []).reduce(function(n, d) { return n + (str(d && d.name) === name ? 1 : 0) + sameDept(d && d.subs, name); }, 0); }
  function routeOf(op, at) { return ROUTES.filter(function(r) { return r.re.test(at) && (!r.ops || r.ops.indexOf(op) >= 0); })[0] || null; }

  // 引擎照现在的账测算：各税入多少、各项支多少。只读，不动账
  function forecast() {
    var out = Object.create(null), CT = global.CascadeTax, FE = global.FixedExpense, g = global.GM;
    try {
      var one = CT && CT.isUnified && CT.isUnified(g, 'player') ? CT.previewBudget({ game: g, skipAnnual: true }) : null, sum = function(o) { return Object.keys(o || {}).reduce(function(t, k) { return t + (Number(o[k]) || 0); }, 0); };
      if (one && one.totals) {
        ['central', 'localRetain'].forEach(function(side) { Object.keys(RES).slice(0, 3).forEach(function(k) { if (one.totals[side]) out['每回合' + (side === 'central' ? '解中央' : '留地方') + RES[k]] = one.totals[side][k]; }); });
        var named = {};
        ((g.fiscalConfig || {}).taxList || []).forEach(function(t) { if (t && t.sourceTag) (named[t.sourceTag] = named[t.sourceTag] || []).push(str(t.name)); });
        Object.keys(one.totals.contribByCategory || {}).forEach(function(k) { out['税入·' + (named[k] ? named[k].slice(0, 2).join('、') + (named[k].length > 2 ? '等' : '') : k)] = sum(one.totals.contribByCategory[k]); });
      }
      var rev = !one && CT && CT.previewRevenue ? CT.previewRevenue({ game: g }) : null;
      ((rev && rev.regions) || []).forEach(function(r) { (r.taxes || []).forEach(function(t) { var k = '税入·' + (t.name || t.id); out[k] = (out[k] || 0) + (Number(t.collected) || 0); }); });
      if (rev && rev.totals && rev.totals.central) Object.keys(RES).forEach(function(k) { if (typeof rev.totals.central[k] === 'number') out['每年解中央' + RES[k]] = rev.totals.central[k]; });
      var exp = FE && FE.preview ? FE.preview() : null, name = { salary: '俸禄', army: '军饷', royal: '宗禄', imperial: '宫中', administration: '吏员', recurring: '经常支出' };
      Object.keys(name).forEach(function(k) { if (exp && isBox(exp[k])) Object.keys(RES).forEach(function(r) { if (typeof exp[k][r] === 'number') out['每回合支·' + name[k] + RES[r]] = exp[k][r]; }); });
    } catch (e) { return null; }
    return out;
  }
  function coffers(g) { // 国库、内帑的现存和民心：募兵扣不扣银、加税伤不伤民心，回执上看得见
    var out = {};
    if (g.minxin && typeof g.minxin.trueIndex === 'number') out['民心'] = g.minxin.trueIndex;
    [['guoku', '国库'], ['neitang', '内帑']].forEach(function(b) { Object.keys(RES).slice(0, 3).forEach(function(k) { if (g[b[0]] && typeof g[b[0]][k] === 'number') out[b[1] + RES[k]] = g[b[0]][k]; }); });
    return out;
  }
  function moneyRoot(at) { return /^(?:fiscalConfig|armies|officeTree|neitang\.neicangRules)(?:\.|$)|^place\..+\.(?:economyBase|fiscal|taxLevel|populationDetail)/.test(at); }
  function echo(was, now) {
    if (!was || !now) return '';
    var d = Object.keys(now).concat(Object.keys(was)).filter(function(k, i, all) { return all.indexOf(k) === i && Math.abs((now[k] || 0) - (was[k] || 0)) > 0.5; })
      .sort(function(a, b) { return Math.abs((now[b] || 0) - (was[b] || 0)) - Math.abs((now[a] || 0) - (was[a] || 0)); });
    return d.length ? '引擎照新账测算：' + d.slice(0, 5).map(function(k) { return k + ' ' + Math.round(was[k] || 0) + ' → ' + Math.round(now[k] || 0); }).join('；') : '引擎照新账测算：税入、俸饷都没有变化';
  }

  // ─── 落之前 ───
  function readEdit(g, raw, n, reason) {
    var e = { n: n, op: str(raw && raw.op) || 'set', value: raw && raw.value, path: str(raw && raw.path), reason: reason }, where = '第 ' + (n + 1) + ' 处';
    if (!e.path) return { error: where + '缺 path' };
    if (OPS.indexOf(e.op) < 0) return { error: where + '的 op 写 ' + OPS.join('、') + ' 之一' };
    if (e.op !== 'remove' && e.value === undefined) return { error: where + '缺 value' };
    if (typeof e.value === 'string' && /^\s*[[{]/.test(e.value)) { try { e.value = JSON.parse(e.value); } catch (x) { /* 就是一段字 */ } }
    var book = /^(?:GM\.)?customLedgers\b/i.test(e.path);
    if (book) Ledgers.box(g);
    var f = Paths.find(g, e.path);
    if (f.error) return { error: where + '：' + f.error + (book && e.op !== 'remove' ? '；还没有的册子先立：set customLedgers.册名 为 {description, data: []}' : '') };
    if (f.hits.length > HIT_MAX) return { error: where + '命中 ' + f.hits.length + ' 处，太多了，加条件' };
    e.at = f.at; e.many = f.many; e.hits = f.hits;
    for (var i = 0; i < f.hits.length; i++) {
      var h = f.hits[i], at = h.at, mine = Ledgers.is(at), no = mine ? (LOCKED[0][0].test(at) ? LOCKED[0][1] : '') : barred(at) || alias(g, h), route = routeOf(e.op, at), next;
      if (no) return { error: where + (no.charAt(0) === '「' ? '' : '「' + at + '」') + no };
      if (e.op === 'add') {
        if (typeof e.value !== 'number' || !isFinite(e.value)) return { error: where + '：add 的 value 是增减多少，写数' };
        if (typeof h.value !== 'number') return { error: where + '「' + at + '」现在不是数（' + Paths.short(h.value, 60) + '），不能加减' };
        next = Paths.tidy(h.value + e.value);
      } else if (e.op === 'set') next = e.value;
      if (e.op === 'set' || e.op === 'add') {
        var bad = mine ? Ledgers.rule(g, 'set', h, next) : measureRule(g, at, next) || judge(g, h, next);
        if (bad) return { error: where + '「' + at + '」：' + bad };
      }
      if (e.op === 'push' && !route) {
        if (!Array.isArray(h.value)) return { error: where + '：push 是往一列里添一条，「' + at + '」是' + typeOf(h.value) + (isBox(h.value) ? '，要添一样就把名字写进路径用 set' : '') };
        var peers = h.value.length ? h.value : [].concat.apply([], Paths.kin(h).filter(Array.isArray));
        var odd = isBox(e.value) && CODE.test(JSON.stringify(e.value)) ? '不收会运行的代码' : peers.length && typeOf(peers[0]) !== typeOf(e.value) ? '这一列里都是' + typeOf(peers[0]) + '（' + Paths.short(peers[0], 80) + '）' : isBox(e.value) ? shape(e.value, peers) : '';
        if (odd) return { error: where + '「' + at + '」：' + odd };
        if (isBox(e.value) && str(e.value.name) && h.value.some(function(x) { return isBox(x) && str(x.name) === str(e.value.name); })) return { error: where + '「' + at + '」里已有「' + e.value.name + '」' };
      }
      if (mine && (e.op === 'push' || e.op === 'remove') && (no = Ledgers.rule(g, e.op, h, e.value))) return { error: where + '「' + at + '」：' + no };
      if (e.op === 'remove' && h.missing) return { error: where + '「' + at + '」本来就没有' };
      if (e.op === 'remove' && /^(?:chars|facs|armies)\.(?:[^.[\]]+|\[[^\]]*\])$/.test(at)) return { error: where + '人、势力、军不删：人用 death，势力用 fall，裁撤一军把 soldiers 设成 0' };
      if (e.op === 'remove' && /\*$/.test(e.path)) return { error: where + '：删不用「*」，写条件或一条条删' };
      if (e.op === 'remove' && /^[^.]+$/.test(at)) return { error: where + '「' + at + '」是整本账，不删' };
      h.next = next;
    }
    return e;
  }
  function look(input, kit) {
    var g = kit.world(), list = Array.isArray(input.edits) ? input.edits : [], reason = str(input.reason);
    if (!list.length) return stop('缺 edits：要改的几处，[{path, op, value}]');
    if (list.length > EDIT_MAX) return stop('一次最多改 ' + EDIT_MAX + ' 处，分几次写；成片的用「*」');
    if (!reason || reason.length > REASON_MAX) return stop('reason 写缘由，' + REASON_MAX + ' 字以内');
    var edits = [], still = true;
    for (var i = 0; i < list.length; i++) {
      var e = readEdit(g, list[i], i, reason);
      if (e.error) return stop(e.error);
      if (e.op === 'push' || e.op === 'remove' || e.hits.some(function(h) { return !same(h.value, h.next); })) still = false;
      edits.push(e);
    }
    if (still) return { stop: { ok: true, changed: false, text: '要写的和现在一样，没有改动：' + edits.map(function(e) { return e.at; }).join('、') } };
    // 立新册子没有现值可看，不必先看
    return { edits: edits, reason: reason, keys: edits.filter(function(e) { return !(e.op === 'set' && isNewLedger(e)); }).map(function(e) { var m = /^vars\.(裁判量·[^.]+)\.value$/.exec(e.at); return m ? 'measure:' + m[1] : 'path:' + e.at; }).filter(function(k, j, all) { return all.indexOf(k) === j; }),
      moves: edits.filter(function(e) { return e.op === 'add' && e.value; }).map(function(e) { return { what: 'path:' + e.at, dir: e.value > 0 ? 1 : -1, text: e.at + (e.value > 0 ? '加 ' : '减 ') + Math.abs(e.value) }; }) };
  }

  function isNewLedger(e) { return Ledgers.is(e.at) && e.hits[0].missing && e.hits[0].trail.length === 2; }

  // ─── 落 ───
  // 本方自己另有一份财政配置的，引擎认那一份：两份原来一样的一起改，不一样的说明改哪份
  function plain(kit, g, e, h) {
    var key = (/^fiscalConfig\.([^.]+)/.exec(h.at) || [])[1], fac = key && kit.playerFac(), own = fac && fac.fiscalConfig;
    if (!own || own === g.fiscalConfig || own[key] === undefined || own[key] === g.fiscalConfig[key]) return put(kit, e, h);
    if (JSON.stringify(own[key]) !== JSON.stringify(g.fiscalConfig[key])) return '引擎认的是本方自己那份，改 facs.' + str(fac.name) + h.at.replace(/^/, '.');
    var bad = put(kit, e, h);
    if (!bad) own[key] = copy(g.fiscalConfig[key]);
    return bad;
  }
  function put(kit, e, h) { // 没有主人的：直接写那一格
    if (e.op === 'push') {
      var v = copy(e.value);
      if (isBox(v) && !Array.isArray(v) && !str(v.id) && h.value.some(function(x) { return isBox(x) && str(x.id); })) v.id = 'referee-' + str(e.id).replace(/[^\w-]/g, '-') + '-' + e.n;
      h.value.push(v);
      return '';
    }
    if (e.op === 'remove') {
      if (Array.isArray(h.box)) { var i = h.box.indexOf(h.value); if (i < 0) return '那一条不见了'; h.box.splice(i, 1); } else delete h.box[h.key];
      return '';
    }
    h.box[h.key] = copy(h.next);
    var m = /^vars\.(裁判量·[^.]+)\.value$/.exec(h.at);
    if (m && kit.touchMeasure) kit.touchMeasure(m[1]);
    var U = TM.AIChange && TM.AIChange.PathUtils; // 有镜像的总数（皇威、民心、吏治）几处一起动
    if (U && typeof U.syncCoreVarSideEffects === 'function') U.syncCoreVarSideEffects(h.at, h.next, { op: e.op === 'add' ? 'delta' : 'set', delta: e.value, reason: e.reason });
    return '';
  }
  function run(input, kit, how) {
    var L = how.look, id = 'referee:' + (str(how.matter.originId) || 't' + kit.world().turn) + ':' + str(how.ctx.receiptId), lines = [], items = [];
    var budget = L.edits.some(function(e) { return moneyRoot(e.at); }), before = budget ? forecast() : null, had = coffers(kit.world());
    var done = kit.land(L.edits.map(function(e) { return { field: 'anyPathChanges', row: { path: e.at, op: e.op, value: copy(e.value), reason: e.reason } }; }), function(post) {
      for (var i = 0; i < L.edits.length; i++) {
        var e = L.edits[i], f = Paths.find(kit.world(), e.path), bad = '', was, now; // 原子写里对象可能换了一份，照路径重新认
        if (f.error) return f.error;
        e.id = id;
        was = f.hits.map(function(h, j) { h.next = e.hits[j] && e.hits[j].next; return copy(h.value); });
        f.hits.forEach(function(h) {
          var route = routeOf(e.op, h.at);
          if (!bad) bad = route ? route.go(e, h, kit, post, { id: id, matter: str(how.matter.id) }) : plain(kit, kit.world(), e, h);
          if (bad) bad = '「' + h.at + '」' + bad;
        });
        if (bad) return bad;
        if (e.op === 'set' || e.op === 'add') {
          now = Paths.find(kit.world(), e.path);
          if (now.error) { if (!e.many) return '改完找不到了：' + now.error; now = null; } // 按条件挑的，改了条件那一项就挑不着了
          for (var j = 0; now && now.hits.length === f.hits.length && j < now.hits.length; j++) {
            if (!same(now.hits[j].value, f.hits[j].next)) return '「' + now.hits[j].at + '」该是 ' + Paths.short(f.hits[j].next, 60) + '，落下的是 ' + Paths.short(now.hits[j].value, 60);
          }
        }
        items.push(tell(e, f.hits, was, kit.world()));
      }
      return '';
    });
    if (!done.ok) return { ok: false, reason: '没落，几处都撤回了：' + done.reason };
    items.forEach(function(t) { lines.push(t.text); });
    L.edits.filter(isNewLedger).forEach(function(e) { // 局里没有这样东西才另立册子：记进缺口单，好让人补专门的字段
      if (kit.recordGap) kit.recordGap({ source: 'ledger', matter: how.matter.id, receipt: str(how.ctx.receiptId), round: how.ctx.round, goal: L.reason, target: e.at, workaround: '另立册子 ' + e.at + '：' + str(e.value.description) });
      lines.push('立了新册子，只有你看得见；条目往 ' + e.at + '.data 里记，要给玩家看用 setMeasureVisibility');
    });
    var left = coffers(kit.world()), moved = Object.keys(left).filter(function(k) { return Math.abs(left[k] - had[k]) > 0.5; });
    if (moved.length && !L.edits.some(function(e) { return /^(?:guoku|neitang|minxin)\./.test(e.at); })) lines.push('连带：' + moved.map(function(k) { return k + ' ' + Math.round(had[k]) + ' → ' + Math.round(left[k]); }).join('；'));
    if (budget) { var said = echo(before, forecast()); if (said) lines.push(said); }
    return { ok: true, changed: true, text: lines.join('\n'), entry: { edits: items, reason: L.reason } };
  }
  // 史书上怎么叫这一处：一路上有中文名字的照名字，常见的几样照这张表；叫不出来的不进史，只留在账上
  var CALL = { guoku: '国库', neitang: '内帑', money: '银', grain: '粮', cloth: '布', balance: '银', rate: '税率', nominalRate: '税率', amount: '额', soldiers: '兵额', morale: '士气', training: '操练', supply: '粮械', loyalty: '忠诚',
    monthlyMoneyPayPerSoldier: '每兵月饷', monthlyGrainPayPerSoldier: '每兵月粮', salaryAnnualOverride: '俸禄年额', salaryMonthlyPerRank: '月俸', minxin: '民心', corruption: '吏治之弊', huangwei: '皇威', huangquan: '皇权',
    purity: '成色', copper: '铜钱', silver: '白银', gold: '黄金', iron: '铁钱', establishedCount: '定员', salary: '俸额', treasury: '公库', prosperity: '繁荣', mouths: '丁口', households: '户', keju: '科举', quotaPerExam: '每科取士' };
  var MUTE = /^(?:fiscalConfig|taxList|customTaxes|fixedExpense|extraIncome|extraExpense|armies|currency|coins|officeTree|positions|subs|place|facs|chars|index|trueIndex|value|classes|parties|buildings|populationDetail|resources|ledgers|stock)$/;
  function label(at) {
    var words = [], keys = at.match(/\[[^\]]*\]|[^.[\]]+/g) || [];
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i].replace(/^\[|\]$/g, '');
      if (own(CALL, k)) words.push(CALL[k]); else if (/[\u4e00-\u9fff]/.test(k) && !/=/.test(k)) words.push(k); else if (!MUTE.test(k)) return '';
    }
    return words.join('·');
  }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function tell(e, hits, was, g) {
    var out = { at: e.at, op: e.op, count: hits.length, label: label(e.at) }, h = hits[0];
    if (/^(?:parties|partyState|classes|currentIssues|customLedgers)\./.test(e.at)) out.label = ''; // 党里、阶层里的动静由奏报说，数目和名目不进史；册子是裁判自己的账
    else if (e.op === 'push' || e.op === 'remove') out.label = str(isBox(e.value) ? e.value.name || e.value.text : e.value) || str(h.value && (h.value.name || h.value.text));
    if (e.op === 'push') { out.after = copy(e.value); out.text = e.at + ' 添一条：' + Paths.short(e.value, 200); }
    else if (e.op === 'remove') { out.before = was[0]; out.text = e.at + (hits.length > 1 ? ' 删去 ' + hits.length + ' 条' : ' 删去：' + Paths.short(was[0], 160)); }
    else if (hits.length === 1) { out.before = was[0]; out.after = copy(h.next); out.text = e.at + '：' + Paths.short(was[0], 120) + ' → ' + Paths.short(h.next, 200); }
    else out.text = e.at + '：' + hits.length + ' 处，如 ' + hits.slice(0, 3).map(function(x, i) { return x.at + ' ' + Paths.short(was[i], 40) + ' → ' + Paths.short(x.next, 40); }).join('；');
    return out;
  }

  Referee.Writes.define({
    name: 'edit',
    field: 'anyPathChanges',
    description: '改局里的任何东西：税率、俸饷、年例、币制、兵额、编制、户口、民心、物价、灾异、党派、阶层、取士名额、工程、国策、各势力的家底……一次可改几处，全成或全撤。\n' +
      '路径先用 search_world 搜、inspect_path 看，写成「fiscalConfig.taxList.某税.rate」；地方写「place.地名.minxin」；成片的用「*」或「armies.[faction=某方].morale」。\n' +
      'op：set 改成、add 加减、push 往一列里添一条、remove 删一条。东西要写成和同类一个样子，不对的回执说明差在哪。\n' +
      '年例 push 到 guoku.extraExpense（或 extraIncome、neitang.…）{name, amount 年额, resource}；兵额直接加减，募兵银照扣；建军 push 到 armies；新出头的人、生下来的孩子 push 到 chars；有孕 push 到 harem.pregnancies；灾异 push 到 place.地名.statusEffects；党的盟敌 push、remove 党名。\n' +
      '局里没处记、又不止一个数的（名册、清单、口供），set customLedgers.册名 为 {description, data: []} 立一本，条目往 .data 里 push，栏目自定、用中文，名字写在 name。生死、任免、易主、和战、调防、易手另有整套写法，回执会指给你。',
    parameters: {
      type: 'object',
      properties: {
        edits: { type: 'array', description: '要改的几处，按先后', items: { type: 'object', properties: {
          path: { type: 'string' }, op: { type: 'string', enum: OPS }, value: { description: 'set 写新值，add 写增减多少，push 写添的那一条；remove 不写' } }, required: ['path', 'op'] } },
        reason: { type: 'string', description: '谁的令、为什么；单位、口径拿不准的，写明你按什么认的' },
        again: { type: 'string', description: '同一件里又来一笔时，为什么不是重复' },
        matter: Referee.Writes.MATTER
      },
      required: ['edits', 'reason'],
      additionalProperties: false
    },
    look: look,
    run: run
  });
  Referee.Edit = { barred: barred, forecast: forecast };
})(typeof window !== 'undefined' ? window : globalThis);
