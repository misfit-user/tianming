// tm-referee-world.js — 给裁判看的底：剧本自己的规矩、开卷那一刻的天下（推演两分·推2b，规矩和材料）
//
// scenario(game, cfg)：剧本作者写给推演的话——必守规则、制度战法、来历、矛盾、玩家的盼头与大忌、史实松紧和难度。一局里不变，进系统词。
// brief(game)：天下大势，全是当下的实数，各方一行、不分玩家不玩家。开卷放进第一条消息，办到一半用 search_world mode=overview 重取。
// facet(game, id)：调五必审面时给的那一份，和大势同源，只是更细。
// 只读，不写局。只写中文，不带英文键名和内部编号：旧推演的同类材料有一半是机器话，模型读了学着用。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};

  // 〔初值〕剧本一项最多几字、合起来最多几字；大势里各样最多几行
  var RULE_MAX = 2400, SCENARIO_MAX = 12000, SIDES = 45, EVENTS = 45, TROUBLED = 12, PLACES = 8, VACANT = 10, TIES = 4;

  function str(v) { return v == null ? '' : String(v).trim(); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
  function clip(v, n) { v = str(v).replace(/\s+/g, ' '); return v.length > n ? v.slice(0, n) + '…' : v; }
  function wan(v) { return Math.abs(v) >= 10000 ? Math.round(v / 1000) / 10 + ' 万' : String(Math.round(v * 10) / 10); }
  function round(v) { return Math.round(v * 10) / 10; }
  function text(v) { return Array.isArray(v) ? v.map(function(x) { return '· ' + str(x); }).join('\n') : str(v); }
  function standing(f) { return !!f && !f.destroyed && !f.eliminated && !f.dissolved && f.status !== 'destroyed'; }
  function mine(g) { return arr(g.facs).filter(function(f) { return f && f.isPlayer; })[0] || null; }
  function armiesOf(g, f) { return arr(g.armies).filter(function(a) { return a && !a.destroyed && !a.dispersed && (a.factionId ? str(a.factionId) === str(f.id) : a.faction === f.name); }); }
  function men(list) { return list.reduce(function(n, a) { return n + (num(a.soldiers) || 0); }, 0); }
  function line(bits) { return bits.filter(Boolean).join('｜'); }

  // ─── 剧本的话 ───
  function scenarioOf(game, cfg) {
    var sc = null;
    if (game && game.sid && typeof global.findScenarioById === 'function') { try { sc = global.findScenarioById(game.sid); } catch (_e) { sc = null; } }
    return sc || arr(cfg && cfg.scenarios).filter(function(s) { return s && game && s.id === game.sid; })[0] || null;
  }
  var RULE_HEADS = { base: '制度', combat: '战法', economy: '财计', diplomacy: '邦交', characters: '人物' };
  function modeText(cfg) {
    var m = typeof global._getModeParams === 'function' ? global._getModeParams() : null, out = [];
    if (m) {
      out.push(({ strict_hist: '严格史实：人物性情照史料来，改制见效更慢，官报粉饰更重。', light_hist: '轻度史实：人物大体合史，过程和结局看玩家与各方怎么做。', yanyi: '演义：可以有奇遇、巧合和戏剧性，人物可以浓墨重彩。' })[m.mode] || '');
      out.push('一期里人心起落不过 ' + m.loyaltyClamp + ' 分，一方国力起落不过 ' + m.strengthClamp + ' 分。' + (m.playerDeathProtection ? '玩家所扮的人不因小概率的意外暴毙，大错仍会送命。' : '玩家所扮的人也会病死、遇刺、死于意外。'));
    }
    var hard = str(cfg && cfg.conf && cfg.conf.difficulty);
    if (/^(?:narrative|简单|叙事)$/.test(hard)) out.push('难度从宽：突发的灾祸少一些，多给玩家转圜的余地；太平也是治出来的，不为了热闹降祸。');
    else if (/^(?:hardcore|困难|地狱|硬核)$/.test(hard)) out.push('难度从严：各方更敢争，疏漏会被人抓住，失误的后果照足了算。');
    return out.filter(Boolean).join('\n');
  }
  function scenario(game, cfg) {
    var sc = scenarioOf(game, cfg), left = SCENARIO_MAX, out = [];
    function add(head, body, max) {
      body = str(body); if (!body || left <= 0) return;
      var cap = Math.min(max || RULE_MAX, left), cut = body.length > cap;
      out.push('【' + head + '】\n' + (cut ? body.slice(0, cap) + '……（太长，后略）' : body)); left -= Math.min(body.length, cap);
    }
    if (sc) {
      add('剧本的必守规则（作者定的，只让着问天指令；写明要玩家定的事，写成请旨，不替他定）', text(sc.globalRules));
      var rules = sc.rules && typeof sc.rules === 'object' ? sc.rules : {};
      add('剧本的制度与实情', Object.keys(rules).map(function(k) { return text(rules[k]) ? (RULE_HEADS[k] ? RULE_HEADS[k] + '：' : '') + text(rules[k]) : ''; }).filter(Boolean).join('\n'), 4000);
      add('作者给推演的话', sc.customPrompt);
      add('开局的来历（开局那一刻的情形；如今谁在任、剩多少，照局里的实数）', [str(sc.overview), str(sc.background), str(sc.refText)].filter(Boolean).join('\n'), 3600);
      var pi = sc.playerInfo || {};
      add('局里的死结（推演围着它们走，解开或勒紧都要有来由）', arr(pi.coreContradictions).map(function(c) {
        return c ? '· ' + str(c.title) + (str(c.parties) ? '（' + clip(c.parties, 40) + '）' : '') + '：' + clip(c.description || c.desc, 110) : '';
      }).filter(Boolean).join('\n'));
      add('玩家的盼头与大忌（只用来掂轻重，不为成全它、也不为拦住它改判）', [str(sc.winCond) && '盼头：' + clip(sc.winCond, 400), str(sc.loseCond) && '大忌：' + clip(sc.loseCond, 400)].filter(Boolean).join('\n'));
    }
    add('这一局的松紧', modeText(cfg));
    var HA = TM.HistoricalAgency;
    if (sc && HA && HA.isPlayerDriven(sc)) add('史实在这一局里的分量', str(HA.promptText(sc)).replace(/^【[^】]*】/, ''));
    return out.join('\n\n');
  }

  // ─── 天下大势：一样一段 ───
  var REL = { war: '交战', enemy_total: '死敌', enemy: '为敌', hostile: '敌视', rival: '相争', alliance: '结盟', ally: '结盟', vassal: '藩属', suzerain: '宗主', tributary: '朝贡', friendly: '交好', wary: '提防' };
  function ties(g, f, n) { // 剧本只记一头的，两头都算；平平淡淡的不列
    var seen = {};
    return arr(g.factionRelations).map(function(r) {
      if (!r) return null;
      var out = r.fromId === f.id || r.from === f.name, back = r.toId === f.id || r.to === f.name, desc = str(r.desc);
      return out || back ? { to: str(out ? r.to : r.from), v: num(r.value) || 0, desc: /[A-Za-z]{4}|补丁/.test(desc) ? '' : desc, // 数据里有占位的英文和「补丁外交关系」，不当真话给
         say: REL[r.type] || '' } : null;
    }).filter(function(r) { return r && r.to && (r.desc || r.say || Math.abs(r.v) >= 30); }).sort(function(x, y) { return Math.abs(y.v) - Math.abs(x.v); })
      .filter(function(r) { var had = seen[r.to]; seen[r.to] = 1; return !had; }).slice(0, n || TIES).map(function(r) { return '对' + r.to + '：' + clip(r.desc || r.say || '亲疏 ' + r.v, 24); }).join('；');
  }
  function side(g, f) {
    var own = armiesOf(g, f), n = men(own), t = f.isPlayer ? { money: g.guoku && g.guoku.money, grain: g.guoku && g.guoku.grain } : f.treasury || {}, moral = n ? Math.round(own.reduce(function(s, a) { return s + (num(a.morale) == null ? 50 : a.morale) * (num(a.soldiers) || 0); }, 0) / n) : null;
    var owed = own.filter(function(a) { return (num(a.payArrearsMonths) || 0) >= 1; }).length, war = arr(f.warState && f.warState.active).map(function(x) { return typeof x === 'string' ? x : str(x && (x.enemy || x.title)); }).filter(Boolean);
    return '· ' + f.name + (f.isPlayer ? '（玩家这一方）' : '') + '：' + line([
      str(f.leader) ? '主事 ' + clip(f.leader, 14) : '没有共主', num(f.strength) == null ? '' : '国力 ' + Math.round(f.strength),
      n || num(f.militaryStrength) ? '兵 ' + wan(n || f.militaryStrength) + (moral == null ? '' : '、军心 ' + moral) + (owed ? '、' + owed + ' 支欠饷' : '') : '',
      [num(t.money) == null ? '' : '钱 ' + wan(t.money), num(t.grain) == null ? '' : '粮 ' + wan(t.grain)].filter(Boolean).join(' '),
      num(f.stability) != null && f.stability !== 50 ? '安稳 ' + Math.round(f.stability) : '', war.length ? '在打 ' + clip(war.slice(0, 2).join('、'), 30) : '', ties(g, f),
      arr(f.goals).length || str(f.goal || f.longTermStrategy) ? '图谋 ' + clip(f.goal || arr(f.goals)[0] || f.longTermStrategy, 30) : ''
    ]);
  }
  function sides(g) {
    var list = arr(g.facs).filter(standing).sort(function(a, b) { return (num(b.strength) || 0) - (num(a.strength) || 0); });
    return list.slice(0, SIDES).map(function(f) { return side(g, f); }).concat(list.length > SIDES ? '（另有 ' + (list.length - SIDES) + ' 方：' + list.slice(SIDES).map(function(f) { return f.name; }).join('、') + '）' : []);
  }
  function wars(g) {
    return arr(g.activeWars).filter(function(w) { return w && !w.ended && !w.endTurn; }).map(function(w) { return '· 交战：' + str(w.attacker) + '攻' + str(w.defender) + '，第 ' + (w.startTurn || 1) + ' 期起' + (str(w.casusBelliName || w.reason) ? '，由头 ' + clip(w.casusBelliName || w.reason, 24) : ''); })
      .concat(arr(g.treaties).filter(function(t) { return t && t.status !== 'broken' && t.status !== 'expired'; }).map(function(t) { return '· 成约：' + clip([t.name || t.typeName || '约', arr(t.parties).join('与') || [t.from || t.a, t.to || t.b].filter(Boolean).join('与')].filter(Boolean).join('，'), 60); }));
  }
  function phase(name) { // 引擎给那几个数起的说法：威严、民怨……
    var A = global.AuthorityEngines, all = '';
    try { all = A && A.getAuthorityAIContext ? str(A.getAuthorityAIContext()) : ''; } catch (_e) { all = ''; }
    var m = all.match(new RegExp('【' + name + '】\\d+ \\(([^)]+)\\)')); return m ? '（' + m[1] + '）' : '';
  }
  function court(g) {
    function two(o) { return o && num(o.trueIndex) != null ? Math.round(o.trueIndex) + (num(o.perceivedIndex) != null && Math.abs(o.perceivedIndex - o.trueIndex) >= 3 ? '，报上来 ' + Math.round(o.perceivedIndex) : '') : ''; }
    var me = mine(g), bits = [];
    if (g.huangwei && num(g.huangwei.index) != null) bits.push('皇威 ' + Math.round(g.huangwei.index) + phase('皇威'));
    if (g.huangquan && num(g.huangquan.index) != null) bits.push('皇权 ' + Math.round(g.huangquan.index) + phase('皇权'));
    if (two(g.minxin)) bits.push('民心 ' + two(g.minxin));
    if (two(g.corruption)) bits.push('贪腐 ' + two(g.corruption) + '（越高越坏）');
    return bits.length ? ['· ' + (me ? me.name + '：' : '') + line(bits)] : [];
  }
  function purse(g) {
    var F = TM.TurnLedgerFacts && TM.TurnLedgerFacts._parts, me = mine(g), out = [];
    try { if (F && F.treasuryLines) out = arr(F.treasuryLines(g)).filter(function(l) { return !/^（/.test(l); }).map(function(l) { return '· ' + (me ? me.name : '') + l.replace('（期初未记）', ''); }); } catch (_e) { out = []; }
    ['CurrencyEngine', 'CentralLocalEngine', 'HujiEngine', 'EnvCapacityEngine'].forEach(function(k) {
      try { var t = global[k] && global[k].getAIContext ? str(global[k].getAIContext()) : ''; if (t) out.push('· ' + t.replace(/【([^】]*)】\s*/, '$1：').replace(/\s*\n\s*/g, '；')); } catch (_e) { /* 这一样引擎没起来，就不说 */ }
    });
    return out;
  }
  function troops(g, n) {
    var list = arr(g.armies).filter(function(a) { return a && !a.destroyed && !a.dispersed && (num(a.soldiers) || 0) > 0; });
    function risk(a) { return (num(a.mutinyRisk) || 0) + Math.max(0, 35 - (num(a.morale) == null ? 100 : a.morale)) + (num(a.payArrearsMonths) || 0) * 10 + Math.max(0, 30 - (num(a.supply) == null ? 100 : a.supply)); }
    function going(a) { return (num(a.marchDaysLeft) || 0) > 0 && str(a.destination); }
    var bad = list.filter(function(a) { return going(a) || (num(a.mutinyRisk) || 0) >= 50 || (num(a.morale) != null && a.morale < 35) || (num(a.supply) != null && a.supply < 30) || (num(a.payArrearsMonths) || 0) >= 2; })
      .sort(function(a, b) { return (going(b) ? 1 : 0) - (going(a) ? 1 : 0) || risk(b) - risk(a); });
    return bad.slice(0, n || TROUBLED).map(function(a) {
      return '· ' + str(a.faction) + '·' + a.name + '：' + line(['兵 ' + wan(a.soldiers) + '，驻' + clip(a.garrison || a.location, 14), str(a.commander) ? '将 ' + clip(a.commander, 10) : '没有主将', going(a) ? '在往' + clip(a.destination, 14) + '的路上，还有 ' + Math.ceil(a.marchDaysLeft) + ' 日' : '',
        '军心 ' + Math.round(num(a.morale) || 0), num(a.supply) != null && a.supply < 50 ? '补给 ' + Math.round(a.supply) : '', (num(a.payArrearsMonths) || 0) >= 1 ? '欠饷 ' + round(a.payArrearsMonths) + ' 个月' : '', (num(a.mutinyRisk) || 0) >= 30 ? '哗变之险 ' + Math.round(a.mutinyRisk) : '']);
    }).concat(bad.length > (n || TROUBLED) ? '（不安稳的一共 ' + bad.length + ' 支）' : []);
  }
  function parties(g) {
    var many = {}; arr(g.parties).forEach(function(p) { if (p) many[str(p.faction)] = 1; });
    return arr(g.parties).filter(function(p) { return p && p.name && p.status !== 'dissolved'; }).sort(function(a, b) { return (num(b.influence) || 0) - (num(a.influence) || 0); }).map(function(p) {
      return '· ' + p.name + (Object.keys(many).length > 1 && str(p.faction) ? '（' + p.faction + '）' : '') + '：' + line([str(p.leader) ? '领头 ' + clip(p.leader, 10) : '', '声势 ' + Math.round(num(p.influence) || 0), num(p.cohesion) == null ? '' : '抱团 ' + Math.round(p.cohesion), str(p.currentAgenda || p.shortGoal) ? '在图 ' + clip(p.currentAgenda || p.shortGoal, 36) : '', arr(p.enemies).length ? '仇家 ' + clip(arr(p.enemies).slice(0, 2).join('、'), 20) : '']);
    });
  }
  function classes(g) {
    return arr(g.classes).filter(function(c) { return c && c.name; }).sort(function(a, b) { return (num(a.satisfaction) || 0) - (num(b.satisfaction) || 0); }).map(function(c) {
      var sat = Math.round(num(c.satisfaction) || 0), edge = num(c.unrestThreshold), want = Array.isArray(c.demands) ? c.demands.map(function(d) { return str(d && d.text || d); }).join('、') : str(c.demands);
      return '· ' + c.name + '：满意 ' + sat + (edge != null && sat < edge ? '（低过闹事的线 ' + edge + '）' : '') + '｜分量 ' + Math.round(num(c.influence) || 0) + (want ? '｜求 ' + clip(want, 30) : '');
    });
  }
  function places(g, n) {
    var AH = g.adminHierarchy || {}, me = mine(g), all = [];
    Object.keys(AH).forEach(function(k) {
      var f = k === 'player' ? me : arr(g.facs).filter(function(x) { return x && (str(x.id) === k || x.name === k); })[0], top = arr(AH[k] && AH[k].divisions);
      top.forEach(function(d) { if (d) all.push({ d: d, who: f ? f.name : '', mx: num(d.minxin) == null ? num(d.minxinLocal) : d.minxin }); });
    });
    function note(d) { return clip([d.disaster && (d.disaster.type || d.disaster.name || d.disaster), d.recentDisasters].map(function(x) { return Array.isArray(x) ? x.join('、') : str(x); }).filter(function(x) { return x && !/^(?:无|平|none|暂无|未见)/.test(x); }).join('、'), 26); }
    return all.filter(function(x) { return x.mx != null; }).sort(function(a, b) { return a.mx - b.mx; }).slice(0, n || PLACES).map(function(x) {
      return '· ' + (x.who ? x.who + '·' : '') + x.d.name + '：' + line(['民心 ' + Math.round(x.mx), str(x.d.governor) ? '守臣 ' + clip(x.d.governor, 10) : '', note(x.d) ? '灾伤 ' + note(x.d) : '', str(x.d.threats) ? '忧在 ' + clip(Array.isArray(x.d.threats) ? x.d.threats.join('、') : x.d.threats, 26) : '']);
    });
  }
  function risings(g) {
    return arr(g.minxin && g.minxin.revolts).filter(function(r) { return r && r.status === 'ongoing'; }).slice(0, 10).map(function(r) { return '· 民变：' + str(r.name || r.leaderName || r.region) + (num(r.scale || r.followers) ? '，约 ' + wan(num(r.followers) || num(r.scale)) + ' 众' : ''); });
  }
  function vacant(g, n) {
    var out = [];
    (function walk(list, up) {
      arr(list).forEach(function(d) {
        if (!d) return;
        arr(d.positions).forEach(function(p) { if (p && str(p.name) && !str(p.holder) && !p.abolished && !p.disabled && (num(p.vacancyCount) || 0) > 0) out.push({ n: str(d.name || up) + '·' + p.name, r: '一二三四五六七八九'.indexOf((str(p.rank).match(/[一二三四五六七八九]/) || ['九'])[0]) }); });
        walk(d.subs, d.name); walk(d.children, d.name);
      });
    })(g.officeTree, '');
    out.sort(function(a, b) { return a.r - b.r; });
    return out.length ? ['· 缺着的官一共 ' + out.length + ' 处，品级高的：' + out.slice(0, n || VACANT).map(function(x) { return clip(x.n, 24); }).join('、')] : [];
  }
  function gauges(g) {
    var M = Referee.Measures, vars = g.vars && typeof g.vars === 'object' ? g.vars : {};
    return Object.keys(vars).map(function(k) { return vars[k]; }).filter(function(v) { // 和账本撞名的（国库、民心……）是剧本开局时的估数，不给，免得和实账打架
      return v && str(v.name) && v.value != null && v.originKind !== 'referee-register' && v.kind !== 'base' && !(M && M.isReservedName && M.isReservedName(v.name));
    }).map(function(v) { return '· ' + v.name + ' ' + (num(v.value) == null ? str(v.value) : num(v.value) >= 100000 ? wan(v.value) : round(v.value)) + str(v.unit).replace(/^index$/i, '') + (v.inversed || v.inverse ? '（越高越坏）' : '') + (str(v.desc) ? '：' + clip(v.desc, 26) : ''); });
  }
  function waiting(g) { // 剧本伏着的事：还没出的，已成过去的不列
    return arr(g.events).filter(function(e) { return e && str(e.name) && !e.triggered && !/^已发生/.test(str(e.trigger)); });
  }
  function when(e) { return str(e.trigger).replace(/\bturn\b/gi, '期数') || (e.type === 'random' ? '随机' : '看时机'); }
  function hanging(g) {
    var list = waiting(g).sort(function(a, b) { return (b.importance === '关键' ? 1 : 0) - (a.importance === '关键' ? 1 : 0); });
    return list.slice(0, EVENTS).map(function(e) { return '· ' + e.name + (e.importance === '关键' ? '（要紧）' : '') + '：' + clip(when(e), 60); }).concat(list.length > EVENTS ? '（另有 ' + (list.length - EVENTS) + ' 件）' : []);
  }
  function lately(g, each) {
    var past = arr(g.shijiHistory).slice(-2).map(function(h) { return h && str(h.turnSummary || h.szjSummary) ? '· 第 ' + h.turn + ' 期：' + clip(h.turnSummary || h.szjSummary, 120) : ''; });
    return past.concat(logged(g, each || 2)).filter(Boolean);
  }
  // 事件簿上这一段新记的：照簿上写明的分类排，程序不挑哪条要紧，也不照字眼定轻重。够分量的，裁判自己用 addMatter 立件
  var LOG_SKIP = /^(?:系统|哨兵|成就|里程碑|策名|技术|朝代|时代演化|诏令|⚠)/; // 游戏自己的提示；照令动账时自己记的话，令上头已经写了
  function logged(g, each) {
    var turn = Number(g.turn) || 1, secret = Referee.Casebook && Referee.Casebook.isSecretEvtEntry, types = [], by = Object.create(null);
    arr(g.evtLog).forEach(function(e) {
      if (!e || !(Number(e.turn) >= turn - 1) || LOG_SKIP.test(str(e.type)) || /^referee-evt:/.test(str(e.ref))) return; // 裁判自己发的公告不拿回来问他
      var text = typeof e.text === 'string' ? str(e.text) : e.text ? JSON.stringify(e.text) : '', key = (str(e.type) || '事件') + (secret && secret(e) ? '（暗里的，玩家不知道）' : '');
      if (!text) return;
      if (!by[key]) { by[key] = []; types.push(key); }
      by[key].push(text);
    });
    return types.map(function(k) {
      var rows = by[k], some = rows.slice(-each);
      return '· 簿上记的·' + k + (rows.length > 1 ? ' ' + rows.length + ' 条' : '') + '：' + some.map(function(t) { return clip(t, 60); }).join('；') + (rows.length > some.length ? '；另有 ' + (rows.length - some.length) + ' 条' + (each > 2 ? '，全的查 evtLog' : '') : '');
    });
  }
  function today(g) { try { return typeof global.getTSText === 'function' ? str(global.getTSText(g.turn)) : ''; } catch (_e) { return ''; } }

  function join(parts) { return parts.filter(function(p) { return p[1].length; }).map(function(p) { return '■ ' + p[0] + '\n' + p[1].join('\n'); }).join('\n'); }
  function brief(game) {
    var g = game || {}, day = today(g);
    var body = join([
      ['各方', sides(g)], ['战和', wars(g)], ['玩家这一方的朝局', court(g)], ['钱粮户口', purse(g)], ['不安稳的军伍和在路上的军队', troops(g)], ['党派', parties(g)], ['阶层', classes(g).slice(0, 12)],
      ['民心最差的地方', places(g).concat(risings(g))], ['官缺', vacant(g)], ['剧本记的数', gauges(g)], ['剧本伏着的事（条件到了用 fireEvent 让它发生；到不了就不发生，不必凑；已经是局里实情的不用再点）', hanging(g)], [Referee.Signs ? Referee.Signs.TITLE : '苗头', Referee.Signs ? Referee.Signs.brief(g) : []], ['近来', lately(g)]
    ]);
    return body ? '【天下大势】' + (day ? day + '。' : '') + '都是开卷这一刻的实数，各方同一把尺子。只供通盘掂量：动哪一样，仍要先查那一样的现值。' + '\n' + body : '';
  }
  // 五必审面各看各的，比开卷那份细
  var FACET = {
    'facet-diplomacy': function(g) { return [['各方', sides(g)], ['战和', wars(g)]]; },
    'facet-military': function(g) { return [['战和', wars(g)], ['各方兵马', arr(g.facs).filter(standing).map(function(f) { var own = armiesOf(g, f); return own.length ? '· ' + f.name + '：' + own.length + ' 支，兵 ' + wan(men(own)) : ''; }).filter(Boolean)], ['不安稳的军伍和在路上的军队', troops(g, 40)], ['民变', risings(g)]]; },
    'facet-fiscal': function(g) { return [['钱粮户口', purse(g)], ['各方的库', arr(g.facs).filter(standing).map(function(f) { var t = f.treasury || {}; return f.isPlayer || num(t.money) == null && num(t.grain) == null ? '' : '· ' + f.name + '：' + [num(t.money) == null ? '' : '钱 ' + wan(t.money), num(t.grain) == null ? '' : '粮 ' + wan(t.grain)].filter(Boolean).join(' '); }).filter(Boolean)], ['剧本记的数', gauges(g)]]; },
    'facet-local': function(g) { return [['民心最差的地方', places(g, 24)], ['民变', risings(g)], ['阶层', classes(g)]]; },
    'facet-court': function(g) { return [['玩家这一方的朝局', court(g)], ['党派', parties(g)], ['官缺', vacant(g, 30)], ['剧本伏着的事', hanging(g)], ['近来', lately(g, 6)]]; }
  };
  function facet(game, id) { return FACET[id] && game ? join(FACET[id](game).concat(Referee.Signs ? Referee.Signs.facet(game, id) : [])) : ''; }

  Referee.World = { scenario: scenario, brief: brief, facet: facet, ties: ties, waiting: waiting, when: when, LIMITS: { scenario: SCENARIO_MAX } };
})(typeof window !== 'undefined' ? window : globalThis);
