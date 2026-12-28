// tm-referee-movers.js — 各方的动议：别的势力、有名有姓的人，这一段自己要做什么（推演两分·推2b，人物和势力接回来）
//
// 裁判开卷以前先问一遍：主意由他们各自拿，成不成归裁判判。两次调用并着发，一次问各方势力（各有主事人），一次问玩家这一方有名有姓的人。
//   回来的每一条都核过：人在世、方还在、不替玩家拿主意；一人一方一件立进案单（来处写「动」），多出来的并成一件，不丢。
//   写给玩家的信和奏疏不用判，照原来的信路、奏疏的口寄出去，几日到按驿路。上回的动议和着落记在 GM._refereeMoves，下回接着给他看，不必重起一遍。
// 问不到（没回音、交不出来）：照常开卷，在面上请裁判代各方拟，不挡推演。
// 演员线接手哪一块（自己上「动」），这里就少问哪一块：它立的件和这里立的件，裁判看着是一样的。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};

  var MAX_TOKENS = 6000, PEOPLE = 30, ROSTER = 160, OWN = 8, KEEP_TURNS = 6, KEEP_ROWS = 160, COURIER_KM = 80; // 〔初值〕

  function str(v) { return v == null ? '' : String(v).trim(); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function clip(v, n) { v = str(v).replace(/\s+/g, ' '); return v.length > n ? v.slice(0, n) + '…' : v; }
  function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
  function wan(v) { return v >= 10000 ? Math.round(v / 1000) / 10 + ' 万' : String(Math.round(v)); }

  function alive(c) { return !!c && c.alive !== false && !c.dead; }
  function standing(f) { return !!f && !f.destroyed && !f.eliminated && !f.dissolved && f.status !== 'destroyed'; }
  function player(g) { return TM.Player && TM.Player.getCharacter ? TM.Player.getCharacter(g) : arr(g.chars).filter(function(c) { return c && c.isPlayer; })[0] || null; }
  function facOf(g, c) { return arr(g.facs).filter(function(f) { return f && ((c.factionId && str(f.id) === str(c.factionId)) || (c.faction && str(f.name) === str(c.faction))); })[0] || null; }
  function only(list, name) { var hit = arr(list).filter(function(x) { return x && str(x.name) === name; }); return hit.length === 1 ? hit[0] : null; }
  function past(g) { return arr(g._refereeMoves); }
  function lastOf(g, who) { return past(g).filter(function(r) { return r.who === who; }).slice(-1)[0] || null; }
  function lastText(g, who) {
    var r = lastOf(g, who);
    return r ? '上回（第 ' + r.turn + ' 期）' + r.what + '，' + r.outcome : '';
  }

  // ─── 给他们看的处境 ───
  function ties(g, f) { // 剧本只记一头的，两头都算
    var seen = {};
    return arr(g.factionRelations).map(function(r) {
      if (!r) return null;
      var out = r.fromId === f.id || r.from === f.name, back = r.toId === f.id || r.to === f.name;
      return out || back ? { to: str(out ? r.to : r.from), v: num(r.value) || 0, desc: str(r.desc) } : null;
    }).filter(Boolean).sort(function(x, y) { return Math.abs(y.v) - Math.abs(x.v); }).filter(function(r) { var had = seen[r.to]; seen[r.to] = 1; return !had && r.to; }).slice(0, 5)
      .map(function(r) { return '对' + r.to + (r.desc ? '：' + clip(r.desc, 30) : ' ' + r.v); }).join('；');
  }
  function front(ws) {
    return arr(ws && ws.active).map(function(x) { return typeof x === 'string' ? x : str(x && (x.enemy || x.title)) + (x && x.front ? '·' + x.front : ''); }).filter(Boolean).slice(0, 3).join('；');
  }
  function person(c) { return TM.Person && TM.Person.line ? TM.Person.line(c, {}) : c.name + (str(c.officialTitle || c.title) ? '（' + str(c.officialTitle || c.title) + '）' : ''); }
  function side(g, f) {
    var head = only(g.chars, str(f.leader)), t = f.treasury || {}, men = arr(g.armies).filter(function(a) { return a && (a.factionId === f.id || a.faction === f.name); }).reduce(function(n, a) { return n + (num(a.soldiers) || 0); }, 0);
    var staff = arr(g.chars).filter(function(c) { return alive(c) && c !== head && facOf(g, c) === f; }).slice(0, 4), prof = f.aiProfile || {};
    return '■ ' + f.name + (f.capital ? '（' + clip(f.capital, 14) + '）' : '') + [
      head && alive(head) ? '主事 ' + clip(person(head), 110) : str(f.leader) ? '主事 ' + clip(f.leader, 20) : '没有共主',
      num(f.strength) == null ? '' : '国力 ' + f.strength, men || num(f.militaryStrength) ? '兵 ' + wan(men || f.militaryStrength) : '',
      num(t.money) == null ? '' : '银 ' + wan(t.money), num(t.grain) == null ? '' : '粮 ' + wan(t.grain),
      str(f.goal || f.longTermStrategy || f.strategy) ? '图谋 ' + clip(f.goal || f.longTermStrategy || f.strategy, 50) : '',
      arr(f.strategicPriorities).length ? '眼下要紧 ' + clip(arr(f.strategicPriorities).slice(0, 4).join('、'), 60) : '',
      str(prof.decisionStyle) ? '行事 ' + clip(prof.decisionStyle, 50) : '', front(f.warState) ? '战事 ' + clip(front(f.warState), 70) : '', ties(g, f) ? '往来 ' + ties(g, f) : '',
      staff.length ? '手下 ' + staff.map(function(c) { return c.name + (str(c.officialTitle || c.title) ? '·' + clip(c.officialTitle || c.title, 12) : ''); }).join('、') : '', lastText(g, f.name)
    ].filter(Boolean).map(function(s) { return '｜' + s; }).join('');
  }
  function away(g, c, memo) { // 离玩家几日驿程：他这一段能不能听见刚下的令
    var from = str((player(g) || {}).location) || str(g._capital), to = str(c.location);
    if (!to || !from || typeof global._ltRouteKm !== 'function') return 0;
    if (memo[to] == null) { try { var km = global._ltRouteKm(from, to); memo[to] = num(km) > 0 ? Math.round(km / COURIER_KM) : 0; } catch (e) { memo[to] = 0; } }
    return memo[to];
  }
  // 谁先问：令里点了名的、党魁、统兵的、上回没了的，再就是久没动过的；不看他是不是玩家常见的
  function cast(g, mine, orders) {
    var me = player(g), turn = Number(g.turn) || 1, heads = {}, generals = {};
    arr(g.parties).forEach(function(p) { if (p && p.leader) heads[str(p.leader)] = 1; });
    arr(g.armies).forEach(function(a) { if (a && a.commander) generals[str(a.commander)] = 1; });
    return arr(g.chars).filter(function(c) { return alive(c) && c !== me && !c.isPlayer && str(c.name) && facOf(g, c) === mine; }).map(function(c, i) {
      var last = lastOf(g, c.name), s = -i * 0.4;
      if (orders.indexOf(c.name) >= 0) s += 100;
      if (str(mine && mine.leader) === c.name) s += 60;
      if (heads[c.name]) s += 40;
      if (generals[c.name]) s += 20;
      if (last && last.open) s += 30;
      s += Math.min(12, last ? turn - last.turn : 6) * 3;
      if ((num(c.ambition) || 50) > 70 || (num(c.loyalty) == null ? 50 : c.loyalty) < 40) s += 8;
      return { c: c, s: s };
    }).sort(function(a, b) { return b.s - a.s; }).map(function(x) { return x.c; });
  }
  function one(g, c, memo) {
    var d = away(g, c, memo), did = arr(g._npcActionLedger).filter(function(r) { return r && (r.actor === c.name || (r.characterId && r.characterId === c.id)); }).slice(-1)[0];
    return '■ ' + [clip(person(c), 130), c.location ? '在 ' + clip(c.location, 16) + (d ? '，离玩家 ' + d + ' 日驿程' : '') : '', num(c.loyalty) == null ? '' : '忠 ' + Math.round(c.loyalty), str(c.party) ? '党 ' + clip(c.party, 12) : '',
      did && str(did.action || did.content) ? '前些日子 ' + clip(did.action || did.content, 40) : '', lastText(g, c.name)].filter(Boolean).join('｜');
  }

  var RULES = ['1. 只写他打算做、动手做的事，不写成没成：成不成、落多少，另有人照实判。',
    '2. 照他自己的处境、性情、所求、利害动，只凭他知道的：不在场、没传到的事他不知道，远处的消息按驿程走。',
    '3. 谁都不是陪衬：大国小邦、当权失势，都有自己的算盘；不迎合玩家，也不专跟玩家作对。',
    '4. 写具体：找谁、调什么、写给谁、花多少、在哪里做。「加强戒备」「继续观望」这种空话不写。',
    '5. 接得上：对刚发生的事、别家的举动有反应；上回没了的，接着办、换个法子或者罢手，不重起一遍。大事一步一步走，不在一期里从起意到成功。',
    '6. 没有理由动的就不写，不凑数；真要动的一个也别漏，要紧的写在前头。'];
  var SHAPE = '只交一个 JSON 数组，每条 {"who":"谁（照抄上面的名字）","do":"做什么，20 到 60 字","aim":"图什么","why":"因为什么","to":"对着谁或哪里，没有就空着","open":true}。open：旁人看得见的写 true，暗中做的写 false。';

  function request(kind, g, list, extra) {
    var what = kind === 'sides' ? '各方势力的主事人' : '玩家这一方的这些人';
    return { system: ['你替' + what + '各自拿主意：这一段日子里，他自己要做什么。'].concat(RULES, kind === 'sides'
      ? ['7. 一方至多两条。派了具体的人去办，在 do 里写明是谁。', SHAPE]
      : ['7. 一个人至多一条，一共至多十二条。', '8. 要给玩家上奏疏、写信的，写成 "to":"玩家"，另加 "words"：奏疏或信的原文，80 到 200 字，照他的口气写。', SHAPE]).join('\n'),
      tools: [], transport: 'native', messages: [{ role: 'user', text: extra.concat(list).filter(Boolean).join('\n') }] };
  }
  function read(text) {
    var t = str(text).replace(/^```\w*\s*|\s*```$/g, ''), got = null;
    try { got = JSON.parse(t); } catch (e) { got = typeof global.robustParseJSON === 'function' ? global.robustParseJSON(t) : null; }
    return Array.isArray(got) ? got : arr(got && (got.moves || got.list));
  }

  /**
   * 问一遍。回来的行已核过，能直接存进推演日志：续办时照存的用，不再问。
   * @param {object} game
   * @param {{orders:string, call:function, signal:object, callOptions:object}} opts orders 是玩家这一段的令
   * @returns {Promise<{rows:Array<object>, asked:number, error:string, usage:{input:number, output:number}|null}>}
   */
  async function ask(game, opts) {
    var me = player(game), mine = me ? facOf(game, me) : null, leads = !!(me && mine && str(mine.leader) === me.name), orders = str(opts.orders);
    var last = arr(game.shijiHistory).slice(-1)[0], when = typeof global.getTSText === 'function' ? global.getTSText(Number(game.turn) || 1) : '', memo = {};
    var news = ['【时间】' + (when || '第 ' + game.turn + ' 期'), last && str(last.shizhengji) ? '【上一段的大事（离得远的只听到个大概）】\n' + str(last.shizhengji).slice(0, 900) : ''];
    var sides = arr(game.facs).filter(function(f) { return standing(f) && f !== mine; }), people = cast(game, mine, orders);
    var rest = people.slice(PEOPLE, PEOPLE + ROSTER).map(function(c) { return c.name + (str(c.officialTitle || c.title) ? '·' + clip(c.officialTitle || c.title, 10) : ''); });
    var jobs = [sides.length ? ['sides', sides.map(function(f) { return side(game, f); }), news.concat('【各方】')] : null,
      people.length ? ['people', people.slice(0, PEOPLE).map(function(c) { return one(game, c, memo); }).concat(rest.length ? '【别的在世的人，也可以动】' + rest.join('、') : []), news.concat('【玩家】' + (me ? me.name + (leads ? '，' + mine.name + '之主' : '') : '') + '。不替玩家拿主意。', orders ? '【玩家这一段下的令（当地当日知道，别处照各人驿程，到不了的就是还不知道）】\n' + clip(orders, 1500) : '', '【各人】')] : null].filter(Boolean);
    var usage = null, errors = [], rows = [];
    var got = await Promise.all(jobs.map(async function(j) {
      try {
        var r = typeof opts.call === 'function' ? await opts.call(request(j[0], game, j[1], j[2]), Object.assign({ id: 'referee-movers', maxTokens: MAX_TOKENS, temperature: 0.8, signal: opts.signal }, opts.callOptions || {})) : null;
        if (r && r.usage) { usage = usage || { input: 0, output: 0 }; usage.input += Number(r.usage.input) || 0; usage.output += Number(r.usage.output) || 0; }
        if (!r || !r.ok) { errors.push(j[0] === 'sides' ? '各方势力没有回音' : '各人没有回音'); return []; }
        return read(r.text || (r.assistant && r.assistant.text));
      } catch (e) { errors.push('问动议失败：' + clip(e && e.message || e, 60)); return []; }
    }));
    got.forEach(function(list, i) {
      var kind = jobs[i][0], count = {};
      list.forEach(function(m) {
        var who = str(m && m.who), what = clip(m && m['do'], 160), f = null, c = null;
        if (!who || !what) return;
        if (kind === 'sides') { // 写主事人的名字也认
          f = only(sides, who) || sides.filter(function(x) { return str(x.leader) === who; })[0] || null;
          c = f && only(game.chars, str(f.leader));
        } else { c = only(people, who); f = mine; }
        if (kind === 'sides' ? !f : !c) return;
        var name = kind === 'sides' ? f.name : c.name;
        count[name] = (count[name] || 0) + 1;
        if (count[name] > (kind === 'sides' ? 2 : 1)) return;
        rows.push({ kind: kind, who: name, by: c && alive(c) ? c.name : '', byId: c && alive(c) ? str(c.id) : '', faction: f ? f.name : '', what: what, aim: clip(m.aim, 80), why: clip(m.why, 80), to: clip(m.to, 30), open: m.open !== false,
          words: kind === 'people' && me && (/玩家/.test(str(m.to)) || str(m.to) === me.name) ? str(m.words).slice(0, 800) : '' });
      });
    });
    return { rows: rows, asked: jobs.length, error: errors.join('；'), usage: usage };
  }

  // 写给玩家的：照原来的信路、奏疏的口寄出去，成不成由那边按人在不在跟前、驿路通不通定
  function post(game, rows) {
    var L = TM.NPC && TM.NPC.ActionLedger, sent = 0;
    if (!L || typeof L.ingest !== 'function') return 0;
    rows.filter(function(r) { return r.words && r.byId; }).forEach(function(r) {
      var c = arr(game.chars).filter(function(x) { return x && str(x.id) === r.byId; })[0];
      if (!alive(c)) return;
      var near = typeof global._npcIsAtPlayerLocation === 'function' && global._npcIsAtPlayerLocation(c), out = null;
      try { out = L.ingest({ name: c.name, actorId: c.id, characterId: c.id, behaviorType: near ? 'petition' : 'send_letter', type: 'report', content: r.words, intent: r.what, target: '天子' }, 'referee:movers'); }
      catch (e) { try { console.warn('[裁判·动议] 书信没寄出', e); } catch (_) { /* 没有控制台 */ } }
      if (out && !/^(?:blocked|noop|failed)$/.test(str(out.outcome))) { r.posted = near ? '奏疏已递上' : '信已上路'; sent++; }
    });
    return sent;
  }

  /** 立案：一人一方一件；每类多过 OWN 件的并成一件。寄出去的信不用判，不立案 */
  function items(game, rows) {
    var me = player(game), mine = me ? facOf(game, me) : null, turn = Number(game.turn) || 1, out = [], seq = 0;
    function touches(r) { return r.kind === 'people' || (!!mine && (r.to === mine.name || (!!r.to && r.what.indexOf(mine.name) >= 0))); }
    function text(r) {
      return '【' + (r.by && r.by !== r.who ? r.who + '·' + r.by : r.who) + (r.open ? '·明' : '·暗') + '】' + r.what + (r.aim ? '；图的是' + r.aim : '') + (r.why ? '；因为' + r.why : '') + (r.to ? '；对着' + r.to : '') + (r.words ? '；原文：' + r.words : '');
    }
    function file(group, title) {
      var known = group.every(function(r) { return r.open && touches(r); }), id = 'move:' + turn + ':' + (++seq);
      group.forEach(function(r) { r.key = id; });
      out.push({ kind: 'move', from: '动', title: title, known: known, publicTitle: known ? title : '', priority: true, score: 700 - seq, keys: [id], note: group.map(function(r) { return (r.open ? '' : '（暗）') + r.what; }).join('／'), materials: group.map(text) });
    }
    ['sides', 'people'].forEach(function(kind) {
      var by = {}, names = [];
      rows.forEach(function(r) { if (r.kind !== kind || r.posted) return; if (!by[r.who]) { by[r.who] = []; names.push(r.who); } by[r.who].push(r); });
      names.slice(0, OWN).forEach(function(n) { file(by[n], n + '：' + clip(by[n][0].what, 22)); });
      var rest = names.slice(OWN);
      if (rest.length) file(rest.reduce(function(all, n) { return all.concat(by[n]); }, []), kind === 'sides' ? '其余几方的举动（' + rest.length + ' 方）' : '其余几人的举动（' + rest.length + ' 人）');
    });
    return out;
  }

  /** 收工记下各自的着落，下回接着给他看 */
  function remember(game, rows, docket) {
    var turn = Number(game.turn) || 1, all = docket ? docket.items() : [];
    var now = rows.map(function(r) {
      var it = r.key ? all.filter(function(x) { return arr(x.keys).indexOf(r.key) >= 0; })[0] : null, open = !!it && !/^(?:closed|failed)$/.test(it.status);
      return { turn: turn, who: r.who, faction: r.faction, what: clip(r.what, 60), open: open,
        outcome: r.posted || (!it ? '没有下文' : open ? '还没有了' : (it.status === 'failed' ? '没成' : '了了') + '：' + clip(it.report || it.account || it.reason, 70)) };
    });
    game._refereeMoves = past(game).filter(function(r) { return r && r.turn > turn - KEEP_TURNS && r.turn !== turn; }).concat(now).slice(-KEEP_ROWS); // arch-ok TM.Referee.Movers：各方动议和着落，给下回接着办
  }

  Referee.Movers = { ask: ask, post: post, items: items, remember: remember };
})(typeof window !== 'undefined' ? window : globalThis);
