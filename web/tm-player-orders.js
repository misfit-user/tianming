// tm-player-orders.js — 玩家的按钮只管下令（推演两分，docs/guanben-roleplay-20260930/tuiyan-liangfen.md 0.4、0.6）
//
// 裁判开着时，按一下按钮，当场成的只有一件事：令下了。记进诏令簿，带编号、哪一种、对谁、多少，谁下的、哪一回下的。
// 换没换人、付没付钱、有没有人抗命，回合里由裁判落账；同一道令立一件案，落账写它的编号，不办两回。
// 裁判关着（传统、Agent 两种模式）一概照旧：on() 为假，按钮走原来那条路。
//
//   on()       这会儿按钮该不该只下令：裁判开着，又不在推演、结算当中（那时动手的是裁判和日历，不是玩家）。
//   issue()    下一道令。act 是哪一种，text 是令文，facts 是要项（名目和值，值可以是带编号的人、军、地）。
//   note()     不是令的：当面赏一件衣裳、把人拦在殿外、采了一句谏。程序从前照写定的数替人加减忠心、名声，现在只记下来，归成一件给裁判判。
//   withdraw() 推演以前收回。
//   HOLDS      加减人心、威望的那几个写口。玩家这一边的时候一律不加减，连缘由记成一条 note。开局、读档、结算、推演当中不拦。
//   GATES      引擎里只有按钮才用的那些动作，新旧两套界面都走得到，在这里一处拦下。夹着读输入、关窗口的，在各自的函数里拦。
(function (root) {
  'use strict';
  var TM = root.TM = root.TM || {};
  if (TM.PlayerOrders) return;

  function str(v) { return v == null ? '' : String(v).trim(); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function world() { return typeof GM !== 'undefined' && GM ? GM : root.GM || null; }

  /** 是不是裁判模式 */
  function mode() {
    var H = TM.Referee && TM.Referee.Harness;
    try { return !!(H && H.isEnabled && H.isEnabled()); } catch (_e) { return false; }
  }
  function turning(G) { return !!(G.busy || G._endTurnBusy || G._endTurnCommitPending || G._clockMonthlyBusy); }
  function on() { var G = world(); return !!G && mode() && !turning(G); }
  // 进了局才算轮到玩家：开局、读档时也在写人心的初值，那不是谁做了什么
  var seated = null;
  function clockStepping(G) { try { return !!(TM.Clock && TM.Clock.getState && (TM.Clock.getState(G) || {}).busy); } catch (_e) { return false; } }
  function holding() { var G = world(); return !!G && seated === G && mode() && !turning(G) && !clockStepping(G); }

  // ─── 要项里指的东西，带着编号 ───
  function ref(type, x, name) {
    if (x && typeof x === 'object') return { type: type, id: str(x.id), name: str(x.name || name || x.id) };
    return { type: type, id: '', name: str(name || x) };
  }
  function person(name) {
    var hits = arr(world() && world().chars).filter(function (c) { return c && (str(c.name) === str(name) || str(c.id) === str(name)); });
    return hits.length === 1 ? ref('char', hits[0]) : ref('char', name);
  }
  function army(name) {
    var hits = arr(world() && world().armies).filter(function (a) { return a && (str(a.name) === str(name) || str(a.id) === str(name)); });
    return hits.length === 1 ? ref('army', hits[0]) : ref('army', name);
  }
  function faction(name) {
    var hits = arr(world() && world().facs).filter(function (f) { return f && (str(f.name) === str(name) || str(f.id) === str(name)); });
    return hits.length === 1 ? ref('faction', hits[0]) : ref('faction', name);
  }
  function show(v) {
    if (Array.isArray(v)) return v.map(show).filter(Boolean).join('、');
    if (v && typeof v === 'object') return str(v.name) + (str(v.id) && v.id !== v.name ? '〔' + v.type + ':' + v.id + '〕' : '');
    return str(v);
  }
  /** 一道令的要项，一行一样，给裁判看 */
  function lines(entry) {
    var o = entry && entry.playerOrder;
    return o ? ['哪一种：' + o.label].concat(arr(o.facts).map(function (f) { return show(f[1]) === '' ? '' : str(f[0]) + '：' + show(f[1]); }).filter(Boolean)) : [];
  }

  // ─── 下令 ───
  function mine(G, turn) { return arr(G && G._edictTracker).filter(function (e) { return e && e.playerOrder && (turn == null || e.turn === turn); }); }
  function sayer(G) {
    var pc = TM.Player && TM.Player.getCharacter ? TM.Player.getCharacter(G) : arr(G.chars).filter(function (c) { return c && c.isPlayer; })[0];
    return pc ? { id: str(pc.id), name: str(pc.name) } : null;
  }
  function tell(text) { if (typeof toast === 'function') toast(text); else if (typeof root.toast === 'function') root.toast(text); }
  /**
   * @param {{act:string,label:string,text:string,facts?:Array<[string,*]>,deed?:boolean,set?:string,category?:string,quiet?:boolean}} spec
   *   set：这一种是「定下来」的（换谁做主帅、往哪儿调、立谁），同一回改主意就改原来那道，不另立；填对着哪一样定的。
   *   deed：不是令，是当面做的事（赏、罚、纳谏），走 note()。
   */
  function issue(spec) {
    var G = world(), turn = Number(G && G.turn) || 1, text = str(spec && spec.text);
    if (!G || !text) return { ok: false, success: false, reason: '令上没有写明要办什么' };
    if (spec.deed) return note(text, spec.facts);
    if (!Array.isArray(G._edictTracker)) G._edictTracker = []; // arch-ok 玩家的令记进诏令簿，和颁诏、朝议同一本
    var order = { act: str(spec.act), label: str(spec.label) || str(spec.act), facts: arr(spec.facts).filter(function (f) { return Array.isArray(f) && f[1] != null && f[1] !== ''; }), by: sayer(G) };
    if (spec.set != null) order.set = str(spec.set);
    var now = mine(G, turn).filter(function (e) { return e.playerOrder.act === order.act && e.status === 'pending'; });
    var back = { ok: true, success: true, ordered: true, said: '令已下，办得怎样等推演见分晓' };
    var same = now.filter(function (e) { return e.content === text && JSON.stringify(e.playerOrder.facts) === JSON.stringify(order.facts); })[0];
    if (same) { if (!spec.quiet) tell('这一道本回已经下过了'); return Object.assign(back, { id: same.id, duplicate: true }); }
    var old = order.set != null ? now.filter(function (e) { return e.playerOrder.set === order.set; })[0] : null;
    if (old) { old.content = text; old.playerOrder = order; }
    else {
      var n = mine(G, turn).length + 1, id;
      do { id = 'po_' + turn + '_' + n++; } while (G._edictTracker.some(function (e) { return e && e.id === id; }));
      old = { id: id, content: text, category: str(spec.category) || order.label, turn: turn, status: 'pending', assignee: '', feedback: '', progressPercent: 0, source: 'button', playerOrder: order };
      G._edictTracker.push(old); // arch-ok 同上
    }
    if (!spec.quiet) tell('已下令：' + text.slice(0, 40) + (text.length > 40 ? '…' : '') + '　办得怎样等推演见分晓');
    return Object.assign(back, { id: old.id });
  }
  /** 记一桩平日里的事，推演时归成一件（tm-referee-orders.js 的 notes）；收工由裁判那边清掉 */
  function note(text, facts) {
    var G = world(), row = { turn: Number(G.turn) || 1, text: str(text) };
    var who = arr(facts).filter(function (f) { return Array.isArray(f) && f[1] != null && f[1] !== ''; });
    if (who.length) row.facts = who;
    if (!Array.isArray(G.dayNotes)) G.dayNotes = []; // arch-ok 平日里的事这本账归这里
    var back = { ok: true, success: true, ordered: true, noted: true, said: '记下了，别人怎么想等推演见分晓' };
    if (G.dayNotes.some(function (n) { return n.text === row.text && JSON.stringify(n.facts) === JSON.stringify(row.facts); })) return Object.assign(back, { duplicate: true });
    G.dayNotes.push(row); // arch-ok 同上
    if (G.dayNotes.length > 200) G.dayNotes.splice(0, G.dayNotes.length - 200); // arch-ok 同上
    return back;
  }
  function noteLine(n) { return n.text + (arr(n.facts).length ? '（' + n.facts.map(function (f) { return str(f[0]) + '：' + show(f[1]); }).join('；') + '）' : ''); }
  /** 朝会上用：朝散以前推演可能已经在跑（朔朝），所以只看是不是裁判模式。是就记一条，调用的地方照写定的数加减的那几行跳过 */
  function held(text, facts) {
    if (!world() || !mode()) return false;
    if (str(text)) note(text, facts);
    return true;
  }
  /** 廷议准了改币制、改央地财赋：下一道令，改不改得成由裁判判 */
  function reform(t, approved) {
    if (!mode()) return false;
    var isMoney = t.reformType === 'currency', host = isMoney ? root.CurrencyEngine : root.CentralLocalEngine, plan = preset(host && host.REFORM_PRESETS, t.reformId);
    if (approved) issue({ act: 'economy.reform', label: isMoney ? '改币制' : '改央地财赋', category: '财计', set: str(t.reformId), text: '廷议准了，着行「' + plan.name + '」。', facts: [['哪一项', plan.name], ['大意', plan.desc || plan.description]] });
    return true;
  }
  /** 推演以前收回；已经交给裁判的收不回 */
  function withdraw(id) {
    var G = world(), turn = Number(G && G.turn) || 1;
    if (!G || turning(G)) return { ok: false, reason: '正在推演，收不回了' };
    var hit = mine(G, turn).filter(function (e) { return e.id === str(id) && e.status === 'pending'; })[0];
    if (!hit) return { ok: false, reason: '这道令已经交办，收不回了' };
    G._edictTracker.splice(G._edictTracker.indexOf(hit), 1); // arch-ok 同上
    return { ok: true, id: hit.id, text: hit.content };
  }
  /** 界面函数里用：该只下令时下令，返回回执；照旧时返回 null */
  function take(spec) { return on() ? issue(spec) : null; }

  // ─── 引擎里只有按钮才用的动作 ───
  function pct(r) { var n = Number(r); return isFinite(n) ? Math.round(n * 1000) / 10 + '%' : ''; }
  function money(n) {
    n = Math.round(Number(n) || 0);
    var u = str(world() && world().guoku && world().guoku.unit && world().guoku.unit.money) || '两';
    return n >= 10000 ? Math.round(n / 1000) / 10 + ' 万' + u : n + ' ' + u;
  }
  var SCALE = { national: '通国', regional: '一方', county: '州县' };
  var DEPT = { central: '中央', provincial: '地方', military: '军中', fiscal: '税司', judicial: '司法', imperial: '内廷' };
  function cost(n) { return Number(n) > 0 ? ['面板上报的花费', money(n)] : null; }
  function some(list) { return list.filter(Boolean); }

  // 每一行：名目、令文、要项；set 见 issue；also 是原来那个函数的调用方还要读的几格
  function preset(all, id) { return (Array.isArray(all) ? all.find(function (x) { return x.id === id; }) : (all || {})[id]) || { name: str(id) }; }
  function works(s, region) {
    var c = s.cost || {};
    return { label: '养山川', text: '着' + (region && region !== 'all' ? show(region) : '各处') + '行「' + s.name + '」。', set: s.name, facts: some([['哪一项', s.name], ['在哪里', region && region !== 'all' ? show(region) : '各处'], cost(c.money || 0), c.grain ? ['要用粮', c.grain] : null]) };
  }
  var GATES = {
    'GuokuEngine.Actions': {
      extraTax: function (r) { return { label: '加派', text: '着加派' + pct(r) + '，有司照行。', facts: [['加几成', pct(r)]], set: '' }; },
      openGranary: function (s, region) { return { label: '开仓赈济', text: '着开仓赈济' + (region ? show(region) : SCALE[s] || '') + '。', facts: [['规模', SCALE[s] || s || SCALE.regional], ['哪里', region]] }; },
      takeLoan: function (n, m) { return { label: '借贷', text: '着借' + money(n) + '充国用，限' + (m || 12) + '个月归还。', facts: [['借多少', money(n)], ['数目', Number(n)], ['几个月还', m || 12]] }; },
      takeLoanBySource: function (src, n, m) {
        var s = root.GuokuEngine && root.GuokuEngine.LOAN_SOURCES && root.GuokuEngine.LOAN_SOURCES[src];
        return { label: '借贷', text: '着向' + (s && s.name || src) + '借' + money(n) + '，限' + (m || 12) + '个月归还。', facts: [['向谁借', s && s.name || src], ['借多少', money(n)], ['数目', Number(n)], ['几个月还', m || 12], ['说定的利', s && s.interest ? pct(s.interest) : '']] };
      },
      cutOfficials: function (r) { return { label: '裁冗员', text: '着裁冗员' + pct(r == null ? 0.1 : r) + '，以省俸禄。', facts: [['裁几成', pct(r == null ? 0.1 : r)]], set: '' }; },
      reduceTax: function (r) { return { label: '减赋', text: '着减赋' + pct(r == null ? 0.2 : r) + '。', facts: [['减几成', pct(r == null ? 0.2 : r)]], set: '' }; },
      issuePaperCurrency: function (n) { return { label: '发行纸钞', text: '着发行纸钞' + money(n || 500000) + '。', facts: [['发多少', money(n || 500000)], ['数目', Number(n || 500000)]] }; }
    },
    'GuokuEngine.MintingActions': {
      lightCoining: function (r) { return { label: '减重改铸', text: '着减重改铸，新钱减重' + pct(r == null ? 0.2 : r) + '。', facts: [['减重几成', pct(r == null ? 0.2 : r)]], set: '', also: { revenue: 0 } }; },
      banPrivateMint: function () { return { label: '禁私铸', text: '着严禁私铸。', set: '' }; },
      newCoining: function (name) { return { label: '铸新钱', text: '着铸新钱「' + (name || '通宝') + '」，务求精良。', facts: some([['钱文', name || '通宝'], cost(100000)]), set: '' }; }
    },
    'GuokuEngine': {
      enactReform: function (id) {
        var r = root.GuokuEngine.FISCAL_REFORMS && root.GuokuEngine.FISCAL_REFORMS[id] || { name: id }, p = r.prerequisites || {};
        return { label: '推行改革', text: '着推行' + str(r.name) + '。', set: str(id), also: { reform: r, success: true }, facts: [['哪一项', str(r.name) + '〔guoku.reform:' + id + '〕'], ['大意', str(r.desc)], ['面板上写的施行期', r.durationMonths ? r.durationMonths + ' 个月' : ''],
          ['面板上写的前提', [p.huangquan ? '皇权 ' + p.huangquan : '', p.huangwei ? '皇威 ' + p.huangwei : '', p.minxin ? '民心 ' + p.minxin : ''].filter(Boolean).join('、')]] };
      }
    },
    'CorruptionEngine.Actions': {
      dispatchCommissioner: function (o) { o = o || {}; return { label: '派遣钦差', text: '着遣钦差查' + (DEPT[o.targetDept] || DEPT.provincial) + '贪墨。', facts: some([['查哪里', DEPT[o.targetDept] || DEPT.provincial], cost(o.cost || 50000)]), set: str(o.targetDept) }; },
      launchPurge: function (o) { var s = { dynastyWide: '通国', departmental: '各衙门' }[o && o.scale] || '一处'; return { label: '肃贪', text: '着大举肃贪，' + s + '一体清查。', facts: [['范围', s]], set: '' }; },
      reformSalary: function (o) { var m = o && o.multiplier || 1.5; return { label: '增俸养廉', text: '着增给官员俸禄，为原额的 ' + m + ' 倍。', facts: [['为原额几倍', m]], set: '' }; },
      factionExposure: function () { return { label: '授意弹劾', text: '默许言路互相揭发贪墨。', set: '' }; },
      openAppeals: function () { return { label: '开直诉', text: '着许民间击鼓直诉。', set: '' }; },
      rotateOfficials: function (o) { var y = o && o.frequency || 3; return { label: '官员轮调', text: '着定制，地方官每 ' + y + ' 年一调。', facts: [['几年一调', y]], set: '' }; },
      harshRule: function () { return { label: '用酷吏', text: '着用严吏穷治贪墨。', set: '' }; },
      setupSecretPolice: function (t) {
        var s = { militarySecretPolice: ['锦衣卫', 50000], innerCourtAgent: ['东厂', 60000], censorate: ['都察院', 35000], earlyCensorate: ['御史台', 20000] }[t] || [t, 0];
        return { label: '设监察机构', text: '着设' + s[0] + '，专司侦缉监察。', facts: some([['设什么', s[0]], cost(s[1])]), set: str(t) };
      }
    },
    'CorruptionEngine': {
      openJuanna: function (t) { var s = { restricted: '限低阶', standard: '至中阶为止', 'open-any': '不限品级' }[t] || t; return { label: '开捐纳', text: '着开捐纳，' + s + '。', facts: [['开到哪一级', s]], set: '' }; },
      closeJuanna: function () { return { label: '开捐纳', text: '着罢捐纳。', facts: [['开到哪一级', '罢']], set: '' }; }
    },
    'NeitangEngine.Actions': {
      transferFromGuoku: function (n) { return { label: '帑廪拨内帑', text: '着自帑廪拨' + money(n) + '入内帑。', facts: [['拨多少', money(n)], ['数目', Number(n)], ['从', '帑廪'], ['到', '内帑']] }; },
      rescueGuoku: function (n) { return { label: '内帑拨国用', text: '发内帑' + money(n) + '充国用。', facts: [['拨多少', money(n)], ['数目', Number(n)], ['从', '内帑'], ['到', '帑廪']] }; },
      transferResources: function (o) {
        o = o || {}; var a = o.amounts || {}, K = { money: '钱', grain: '粮', cloth: '布' }, what = Object.keys(a).filter(function (k) { return Number(a[k]) > 0; }).map(function (k) { return (K[k] || k) + ' ' + Number(a[k]); });
        function acct(x) { return x && typeof x === 'object' ? str(x.name || x.label || x.accountId || x.id) || JSON.stringify(x) : str(x); }
        return what.length ? { label: '两库互拨', text: str(o.reason || '两库互拨') + '：' + what.join('、') + '。', facts: [['拨什么', what.join('、')], ['从', acct(o.from)], ['到', acct(o.to)]] } : null;
      },
      enableSpecialTax: function (t, n) { return { label: '开特别税', text: '着开' + str(t) + '，入内帑。', facts: [['什么税', str(t)], ['每月约多少', n ? money(n) : '']], set: '' }; },
      disableSpecialTax: function () { return { label: '开特别税', text: '着罢特别税。', facts: [['什么税', '罢']], set: '' }; },
      holdCeremony: function (t) { var s = { minor: ['常礼', 50000], middle: ['大飨', 150000], major: ['告天大典', 500000] }[t] || [t, 0]; return { label: '行大典', text: '着行' + s[0] + '，所费出内帑。', facts: some([['哪一等', s[0]], cost(s[1])]), set: str(t) }; }
    },
    'HujiEngine': {
      startLargeCorvee: function (id) {
        var s = preset(root.HujiEngine.LARGE_CORVEE_PRESETS, id);
        return { label: '兴大役', text: '着兴「' + s.name + '」之役。', set: '', facts: some([['哪一项', s.name], ['征多少丁', s.laborDemand], ['预计几年', s.duration]]) };
      }
    },
    'HujiDeepFill': {
      dispatchTroops: function (o) {
        var b = (root.HujiDeepFill.MILITARY_BRANCHES || {})[o.branch] || {};
        return { label: '调兵', text: '着自' + show(o.fromRegion) + '调' + str(b.name) + o.strength + '人往' + show(o.toRegion) + '。', set: show(o.fromRegion), facts: [['从哪里', show(o.fromRegion)], ['往哪里', show(o.toRegion)], ['什么兵', b.name || o.branch], ['多少人', o.strength]] };
      }
    },
    'EnvCapacityEngine': {
      enactPolicy: function (id, region) { var s = preset(root.EnvCapacityEngine.ENV_POLICIES, id); return works(s, region); }
    },
    'EnvRecoveryFill': {
      enactRecovery: function (id, region) { var s = preset(root.EnvRecoveryFill.RECOVERY_POLICIES, id); return works(s, region); }
    },
    'MarchSystem': {
      orderMarch: function (a, to) { var r = army(a); return !r.id || !show(to) ? null : { label: '调兵', text: '着' + r.name + '移防' + show(to) + '。', facts: [['哪一支', r], ['往哪里', show(to)]], set: r.id || r.name, category: '调兵' }; }
    },
    'PhaseA': {
      dispatchAudit: function (region, how) { var s = { light: '略察', normal: '常察', intensive: '严察' }[how || 'normal'] || how; return { label: '遣御史', text: '着遣御史往' + show(region) + s + '。', facts: [['哪里', show(region)], ['多严', s]], set: show(region) }; }
    },
    '': {
      designateHeir: function (who, heir) { var h = person(heir), w = person(who); return { label: '立储', text: '立' + h.name + '为' + w.name + '的继承人。', facts: [['立谁', h], ['谁的继承人', w]], set: w.id || w.name, bare: true }; }
    }
  };
  function at(path) { return !path ? root : path.split('.').reduce(function (o, k) { return o && o[k]; }, root); }
  // 加减人心、威望的写口：第一格是谁（威望类没有），第二格是缘由在第几个参数
  var HOLDS = { 'adjustCharacterLoyalty': [0, 2], 'OpinionSystem.addEventOpinion': [0, 3, own], 'AffinityMap.add': [0, 3], 'FaceSystem.changeFace': [0, 2],
    'TM.ClassEngine.gateSatisfaction': [1, function (a) { return a[3] && a[3].reason; }],
    'AuthorityEngines.adjustHuangwei': [-1, 2], 'AuthorityEngines.adjustHuangquan': [-1, 2], 'AuthorityEngines.adjustMinxin': [-1, 2], '_adjAuthority': [-1, 2],
    'TM.MinxinLedger.recordAndApply': [-1, function (a) { return a[1] && a[1].reason; }] };
  // 带着来处编号的，是人物自己经过的事、自己心里起的念头（演员线、约见、请益、交办），不是玩家按出来的
  function own(a) { return !!(a[4] && a[4].sourceId); }
  function hold(path, args) {
    var h = HOLDS[path], why = str(typeof h[1] === 'function' ? h[1](args) : args[h[1]]), who = h[0] < 0 ? null : args[h[0]];
    if (why) note((who ? str(who.name || who) + '：' : '') + why, who ? [['谁', who.name ? ref('char', who) : person(who)]] : []);
    return { ok: false, held: true, skipped: true, reason: 'referee-decides' };
  }
  /** 装上拦口。引擎都加载完以后装一次；原来的动作还在，推演当中和旧模式照走 */
  function install() {
    var put = [];
    Object.keys(GATES).forEach(function (path) {
      var host = at(path);
      if (!host) return;
      Object.keys(GATES[path]).forEach(function (name) {
        var was = host[name], make = GATES[path][name];
        if (typeof was !== 'function' || was._playerOrderGate) return;
        var gate = function () {
          var spec = on() ? make.apply(null, arguments) : null;
          if (!spec) return was.apply(this, arguments);
          var r = issue(Object.assign({ act: (path ? path + '.' : '') + name }, spec));
          return spec.bare ? r.ok : Object.assign(r, spec.also || {});
        };
        gate._playerOrderGate = true;
        host[name] = gate;
        put.push((path ? path + '.' : '') + name);
      });
    });
    Object.keys(HOLDS).forEach(function (path) {
      var cut = path.lastIndexOf('.'), host = at(path.slice(0, Math.max(0, cut))), name = path.slice(cut + 1), was = host && host[name];
      if (typeof was !== 'function' || was._playerOrderGate) return;
      host[name] = function () { return holding() && !(HOLDS[path][2] && HOLDS[path][2](arguments)) ? hold(path, arguments) : was.apply(this, arguments); };
      host[name]._playerOrderGate = true;
      put.push(path);
    });
    if (root.GameHooks && root.GameHooks.on) root.GameHooks.on('enterGame:after', function () { seated = world(); }, 999);
    return put;
  }

  TM.PlayerOrders = { mode: mode, on: on, holding: holding, held: held, seat: function () { seated = world(); }, note: note, noteLine: noteLine, take: take, issue: issue, reform: reform, withdraw: withdraw, lines: lines, mine: mine, install: install, GATES: GATES,
    ref: ref, person: person, army: army, faction: faction, money: money };
  install();
  if (typeof module !== 'undefined' && module.exports) module.exports = TM.PlayerOrders;
})(typeof window !== 'undefined' ? window : globalThis);
