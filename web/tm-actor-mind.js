// tm-actor-mind.js — 演员线·他心里的东西：交接、扮演想法、常例、对人的看法、志向和立场、演员日志（推演两分·演2、演5d，tuiyan-liangfen.md 5.12、5.20）
//
// 扮一个人只扮这一回。这回扮完交接，下回开扮先读：换一次调用、换本地判断、换玩家附身，接着的都是同一个人。
//
// 规矩：
//   · 记在人身上（GM.actors.people[编号]），不记在场合上；只认稳定编号。
//   · 每一笔都要写缘由，没写的不落。改得了的只有他心里的；官职钱兵只能经行动单。
//   · 只给本人看。别人的请求、成史都不读：本人言行里它是「心思」，一个人执笔替好几个人写的那种名单也不带。
//   · 整份日志在存档里留 30 日，更早的搬进本机（tm-actor-log.js），不删。
(function (root) {
  'use strict';
  var TM = root.TM = root.TM || {};
  if (TM.ActorMind) return;

  // 〔初值〕交接 400 字、扮演想法 600 字、常例 8 条管 90 日、一回改 5 个人的看法、日志留 30 日；志向一句 40 字、立场 30 字，心思怎么变的记 12 笔
  var LIMITS = { handoff: 400, thought: 600, standing: 8, days: 90, toward: 5, logDays: 30, aim: 40, stance: 30, shifts: 12 };
  // 例行的应法：常例只能从这里选，本地判断也只会这几样（5.7 那张表）
  var HOWS = {
    信: ['客套', '不回', '转托'],
    交办: ['照办', '打折扣', '拖'],
    详文: ['准', '驳', '转呈', '压下'],
    馈赠: ['收', '不收'],
    来见: ['不见']
  };
  // 对人的看法变多少：程度 × 他的脾气 × 离头还有多远（推演稿 5.5）
  var DEGREES = { 轻: 2, 中: 5, 重: 10, 极: 18 };

  function str(v) { return v == null ? '' : String(v).trim(); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function obj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function clip(v, n) { v = str(v); return v.length > n ? v.slice(0, n) : v; }
  function today(G) { return TM.SimTime && typeof TM.SimTime.now === 'function' ? Number(TM.SimTime.now(G)) || 0 : ((Number(G && G.turn) || 1) - 1) * 30; }

  function book(G) {
    if (!obj(G.actors) || !obj(G.actors.people)) G.actors = { v: 1, seq: 0, people: {}, quota: [], flights: [], log: [], seen: {} }; // arch-ok TM.ActorMind 建演员线这本账
    return G.actors;
  }
  function peek(G, ch) { return (G && obj(G.actors) && obj(G.actors.people) && ch && G.actors.people[str(ch.id)]) || null; }
  function of(G, ch) {
    var people = book(G).people, id = str(ch.id);
    return people[id] || (people[id] = { inbox: [] });
  }

  // ─── 常例 ───
  function live(row, day) { return row && day < row.until; }
  function fits(row, item) {
    if (row.on !== item.kind) return false;
    var f = item.from || {};
    return !row.from || row.from === str(f.name) || row.from === str(f.id) || row.from === str(f.office) || row.from === str(item.ref);
  }
  /** 这件东西对上他留的哪一条：几条都对上，取最近留的；过了期的不用 */
  function standing(G, ch, item) {
    var p = peek(G, ch), day = today(G);
    return arr(p && p.standing).filter(function (r) { return live(r, day) && fits(r, item); }).slice(-1)[0] || null;
  }
  function addStanding(G, ch, raw) {
    var on = str(raw && raw.on), how = str(raw && raw['do']), from = str(raw && raw.from), why = str(raw && raw.why), p = of(G, ch), day = today(G);
    p.standing = arr(p.standing).filter(function (r) { return live(r, day); });
    if (!why) return { ok: false, why: '缺缘由' };
    if (!HOWS[on]) return { ok: false, why: '常例不认「' + on + '」这一种' };
    var same = p.standing.filter(function (r) { return r.on === on && r.from === from; });
    if (how === '撤') {
      if (!same.length) return { ok: false, why: '没有这一条可撤' };
      p.standing = p.standing.filter(function (r) { return same.indexOf(r) < 0; });
      return { ok: true, what: '撤了' + (from || '各方') + '的' + on + '这条常例' };
    }
    if (HOWS[on].indexOf(how) < 0) return { ok: false, why: on + '的应法只有' + HOWS[on].join('、') };
    p.standing = p.standing.filter(function (r) { return same.indexOf(r) < 0; });
    if (p.standing.length >= LIMITS.standing) return { ok: false, why: '常例已有' + LIMITS.standing + '条，先撤一条' };
    var days = Number(raw.days);
    p.standing.push({ on: on, from: from, 'do': how, why: clip(why, 80), day: day, until: day + (days > 0 ? Math.min(360, Math.round(days)) : LIMITS.days) });
    return { ok: true, what: (from || '各方') + '的' + on + '，一概' + how };
  }
  function standingText(p, day) {
    return arr(p && p.standing).filter(function (r) { return live(r, day); }).map(function (r) { return (r.from || '各方') + '的' + r.on + '一概' + r['do'] + '（' + r.why + '，还管' + Math.ceil(r.until - day) + '日）'; });
  }

  // ─── 对人的看法 ───
  // 性情系数 0.6～1.4：坏下去时记仇的放大、宽厚的缩小；好起来时反过来；离头越近动得越少
  function temper(ch, dir) {
    var d = TM.Person && typeof TM.Person.disposition === 'function' ? TM.Person.disposition(ch) : null;
    var v = d ? (Number(d.vengefulness) || 0) - (Number(d.compassion) || 0) : 0;
    return Math.max(0.6, Math.min(1.4, 1 + (dir > 0 ? -v : v) / 500));
  }
  function regard(G, ch, other) { var D = TM.NPC && TM.NPC.DailyActivities; return D && typeof D.relation === 'function' ? D.relation(ch, other, G) : 0; }
  function toward(G, ch, raw, ref) {
    var other = TM.Acts.person(G, raw && raw.who), step = DEGREES[str(raw && raw.deg)], dir = Number(raw && raw.dir), why = str(raw && raw.why);
    if (!why) return { ok: false, why: '缺缘由' };
    if (!other || other === ch) return { ok: false, why: '认不出「' + str(obj(raw && raw.who) ? raw.who.name : raw && raw.who) + '」是谁' };
    if (!step || !dir) return { ok: false, why: '方向写 1 或 -1，程度写轻、中、重、极' };
    if (!root.OpinionSystem || typeof root.OpinionSystem.addEventOpinion !== 'function') return { ok: false, why: '关系账没装上' };
    var now = regard(G, ch, other), room = Math.max(0.3, Math.min(1, (100 - (dir > 0 ? now : -now)) / 100));
    var by = Math.max(1, Math.round(step * temper(ch, dir) * room)) * (dir > 0 ? 1 : -1);
    root.OpinionSystem.addEventOpinion(ch, other, by, clip(why, 80), { sourceId: ref });
    return { ok: true, what: '对' + other.name + (by > 0 ? '好了' : '坏了') + Math.abs(by) + '分', by: by };
  }

  // ─── 志向和立场（演5d）：他自己定。落的是人身上那一份，和裁判写的同一处、走同一段落法（tm-endturn-apply.js） ───
  var SORTS = { 权位: 'power', 财货: 'wealth', 复仇: 'revenge', 守护: 'protect', 学问: 'knowledge', 信仰: 'faith', 其他: 'custom' };
  /** 他记着的志向，照记的先后；只记一句的旧档当一个（编号 goal_0，和落法那段一样） */
  function goals(ch) {
    var list = arr(ch.personalGoals).filter(obj);
    return list.length || !str(ch.personalGoal) ? list : [{ id: 'goal_0', longTerm: ch.personalGoal, progress: 0, priority: 5 }];
  }
  function will(G, ch, raw, ref, was) {
    var apply = TM.Endturn && TM.Endturn.AI && TM.Endturn.AI.apply, what = str(raw && raw['do']), why = str(raw && raw.why), at = /^志?([1-9])$/.exec(str(raw && raw.goal)), g = at && was[at[1] - 1], row = { characterId: ch.id, name: ch.name, own: true }, aim, got, said, step = clip(raw && raw.step, LIMITS.aim), rank = Number(raw && raw.priority), by;
    if (!why) return { ok: false, why: '缺缘由' };
    if (!apply || !apply.landGoalUpdate || !apply.landCharUpdate || root.GM !== G) return { ok: false, why: '志向那本账没装上' };
    if (what === '立场') {
      aim = clip(raw.stance, LIMITS.stance);
      if (!aim || aim === str(ch.stance)) return { ok: false, why: aim ? '本来就是这个立场' : '立场要写 stance' };
      got = apply.landCharUpdate({ characterId: ch.id, name: ch.name, new_stance: aim }, { referee: true }); said = '立场改成「' + aim + '」';
    } else {
      if (['立志', '进展', '遂志', '弃志'].indexOf(what) < 0) return { ok: false, why: '志向只有立志、进展、遂志、弃志、立场' };
      if (rank >= 1 && rank <= 10) row.priority = Math.round(rank);
      if (what === '立志') {
        aim = clip(raw.aim, LIMITS.aim);
        if (!aim) return { ok: false, why: '立志要写 aim' };
        if (goals(ch).some(function (x) { return str(x.longTerm) === aim; })) return { ok: false, why: '已经有这个志向' };
        Object.assign(row, { action: 'add', goalId: 'goal_' + ref, longTerm: aim, type: SORTS[str(raw.sort)] || 'custom', shortTerm: step }); said = '立志「' + aim + '」';
      } else {
        if (!g) return { ok: false, why: '写明是哪一个志向（志1、志2……）' };
        row.goalId = str(g.id); aim = row.goalText = g.longTerm;
        if (what === '进展') {
          by = (DEGREES[str(raw.degree)] || 0) * (str(raw.way) === '退' ? -1 : 1);
          if (!by && !step && !row.priority) return { ok: false, why: '进展要写走了多远（way、degree）、眼前一步 step 或者 priority' };
          row.action = 'update'; if (step) row.shortTerm = step;
          if (by) row.progress = Math.max(0, Math.min(100, (Number(g.progress) || 0) + by));
          said = '「' + clip(aim, 20) + '」' + (by ? '走到' + row.progress + '分' : '') + (step ? '，眼前「' + step + '」' : '');
        } else { row.action = what === '遂志' ? 'complete' : 'abandon'; said = '「' + clip(aim, 20) + '」' + (what === '遂志' ? '遂了愿' : '放下了'); }
      }
      got = apply.landGoalUpdate(row, { referee: true });
    }
    if (got !== true) return { ok: false, why: str(got) || '没落下' };
    shift(G, ch, { id: ref, text: said + '，因为' + clip(why, 60) });
    return { ok: true, what: said };
  }
  // 心思怎么变的：自己改的带缘由；裁判替他定的只写结果（缘由是它全看得见写下的，他未必知道）
  function shift(G, ch, row) { var p = of(G, ch); row.day = today(G); p.shifts = arr(p.shifts).filter(function (x) { return x.id !== row.id; }).concat(row).slice(-LIMITS.shifts); }
  /**
   * 裁判动了谁的心思（忠诚、野心、立场、志向、亲疏、改投）：照落，不拦（〇章 0.3）。告诉本人，下回扮他认得出来，不至于一边变了心、一边不知道。
   * landed 是写口真落下的批 [{field,row}]；回动到了谁
   */
  function fated(G, landed, ref) {
    var out = [];
    function tell(who, text) {
      var ch = TM.Acts.person(G, who);
      if (!text || !ch || !TM.ActorInbox.free(G, ch)) return;
      shift(G, ch, { id: 'fate:' + (G.turn || 1) + ':' + ref + ':' + out.length, by: '推演', text: text });
      out.push(ch.name);
    }
    function drift(what, by) { return by ? what + (by > 0 ? '长了' : '减了') + Math.abs(by) + '分' : ''; }
    arr(landed).forEach(function (l) {
      var r = l.row || {}, me = { id: r.characterId, name: r.name || r.character }, aim = '「' + clip(r.longTerm || r.goalText, LIMITS.aim) + '」';
      if (l.field === 'char_updates') tell(me, [drift('对主上的忠心', r.loyalty_delta), drift('野心', r.ambition_delta), r.new_stance ? '立场成了「' + r.new_stance + '」' : ''].filter(Boolean).join('，'));
      else if (l.field === 'goal_updates') tell(me, r.action === 'add' ? '有了志向' + aim : r.action === 'complete' ? aim + '遂了愿' : r.action === 'abandon' ? aim + '放下了' : aim + '有了进退');
      else if (l.field === 'allegiance_changes') tell({ id: r.character, name: r.character }, '改投了别家');
      else if (l.field === 'affinity_changes') { tell({ id: r.aId, name: r.a }, drift('和' + r.b + '的交情', r.delta)); tell({ id: r.bId, name: r.b }, drift('和' + r.a + '的交情', r.delta)); }
    });
    return out;
  }
  function fresh(p) { return arr(p && p.shifts).filter(function (x) { return x.by === '推演' && !x.told; }); }

  /**
   * 这回扮完，把他心里的落下：对人、常例、志向、记、交接、扮演想法。做的那几张行动单不在这里办。
   * 回每一行落没落、为什么；缺了必交的，照记「缺某样」，下回扮他时提醒。
   */
  function settle(G, ch, reply, ref, f) {
    // f 是这一回：请求里给他看过哪几桩心思的变化（fates），志1、志2 是哪几个（aims）——想的当口推演改过，照当时的编号认
    var p = of(G, ch), day = today(G), rows = [], lost = [], now = goals(ch), was = f && f.aims ? arr(f.aims).map(function (id) { return now.filter(function (g) { return str(g.id) === id; })[0]; }) : now.slice();
    arr(p.shifts).forEach(function (x) { if (f && arr(f.fates).indexOf(x.id) >= 0) x.told = true; });
    arr(reply.will).forEach(function (r, i) { var got = will(G, ch, r, ref + ':志' + i, was); rows.push({ part: '志向', line: i, ok: got.ok, what: got.what || '', why: got.why || '' }); });
    arr(reply.toward).forEach(function (r, i) {
      var got = i < LIMITS.toward ? toward(G, ch, r, ref + ':对人' + i) : { ok: false, why: '一回至多改' + LIMITS.toward + '个人' };
      rows.push({ part: '对人', line: i, ok: got.ok, what: got.what || '', why: got.why || '' });
    });
    arr(reply.standing).forEach(function (r, i) { var got = addStanding(G, ch, r); rows.push({ part: '常例', line: i, ok: got.ok, what: got.what || '', why: got.why || '' }); });
    if (str(reply.note) && root.NpcMemorySystem && typeof root.NpcMemorySystem.remember === 'function') {
      // 不写相关的人：写了会被抄进那人的记忆，这是他自己心里记的
      root.NpcMemorySystem.remember(ch.name, clip(reply.note, 200), str(reply.mood) || '平', 6, '', { characterRef: ch, sourceId: 'actor:' + ref });
    }
    [['note', '记'], ['inner', '心里想'], ['handoff', '交接'], ['thought', '扮演想法']].forEach(function (x) { if (!str(reply[x[0]])) lost.push(x[1]); });
    if (str(reply.handoff)) p.handoff = { text: clip(reply.handoff, LIMITS.handoff), day: day, by: '演员' };
    if (str(reply.thought)) p.thought = { text: clip(reply.thought, LIMITS.thought), day: day };
    if (lost.length) p.lost = lost; else delete p.lost;
    return { rows: rows, lost: lost };
  }

  // ─── 日志：每次调用一条，整份留着 ───
  function log(G, row) {
    var b = book(G);
    b.log = arr(b.log);
    b.log.push(row);
    tidy(G);
    return row;
  }
  /** 30 日以前的搬进本机日志库；存不进本机的也不赖在存档里 */
  function tidy(G) {
    var b = G && obj(G.actors) ? G.actors : null, day = today(G);
    if (!b || !arr(b.log).length || day - b.log[0].day <= LIMITS.logDays) return 0;
    var old = b.log.filter(function (r) { return day - r.day > LIMITS.logDays; });
    b.log = b.log.filter(function (r) { return day - r.day <= LIMITS.logDays; });
    if (TM.ActorLog && typeof TM.ActorLog.keep === 'function') TM.ActorLog.keep(G, old);
    return old.length;
  }

  // ─── 附身（5.10、5.12）：玩家来了由玩家拿主意，走的时候代码照他办过的事写一份交接，不调模型 ───
  function enter(G, ch) { of(G, ch).heldSince = today(G); }
  function leave(G, ch) {
    var p = of(G, ch), day = today(G), since = p.heldSince != null ? p.heldSince : day - 30, id = str(ch.id);
    delete p.heldSince;
    var did = arr(G.acts && G.acts.rows).filter(function (r) { return r && r.who && r.who.id === id && r.by === '玩家' && r.day >= since && r.receipt && r.receipt.ok; })
      .map(function (r) { return TM.ActKinds.title(r) + (r.text ? '「' + (r.text.length > 40 ? r.text.slice(0, 40) + '…' : r.text) + '」' : ''); });
    if (!did.length) return null;
    var text = '', head = '这些日子亲自办过：';
    did.reverse().some(function (x) { if ((head + x + '；' + text).length > LIMITS.handoff) return true; text = x + (text ? '；' + text : ''); return false; });
    p.handoff = { text: head + (text || did[0].slice(0, LIMITS.handoff - head.length)) , day: day, by: '附身' };
    delete p.thought;
    return p.handoff;
  }

  // ─── 读回给本人：不论在哪个场合扮他，都先看得到上回自己记下的打算（5.0 第五条）───
  function ownMind(G, ch) {
    var p = peek(G, ch), id = str(ch && ch.id), out = [], day = today(G);
    if (!p) return out;
    arr(G.actors.log).forEach(function (r) { if (r.who === id && str(r.inner)) out.push({ ref: 'mind:' + r.id, layer: 'mind', day: r.day, mine: true, head: '心里想', text: r.inner }); });
    var rule = standingText(p, day);
    arr(p.shifts).forEach(function (r) { out.push({ ref: 'shift:' + r.id, layer: 'mind', day: r.day, mine: true, head: r.by ? '心里变了' : '拿定了', text: r.text }); });
    if (p.handoff || rule.length) out.push({ ref: 'handoff:' + id, layer: 'mind', pin: true, day: p.handoff ? p.handoff.day : day, mine: true, head: '自己记着要办的', text: [p.handoff ? p.handoff.text : ''].concat(rule).filter(Boolean).join('；') });
    return out;
  }
  // 裁判开卷前替他拿过的主意（GM._refereeMoves，裁判那条线记的）：那也是他做过的事。演员接过手来得认账，不能当没有过
  function movesOf(G, ch) {
    var rows = arr(G && G._refereeMoves), sole = arr(G && G.chars).filter(function (c) { return c && c.name === ch.name; }).length === 1;
    var side = arr(G && G.facs).filter(function (f) { return f && (f.leaderId || f.leaderCharacterId ? str(f.leaderId || f.leaderCharacterId) === str(ch.id) : sole && str(f.leader) === ch.name); })[0];
    return rows.filter(function (r) { return r && str(r.what) && ((sole && r.who === ch.name) || (side && r.who === side.name)); }).map(function (r, i) {
      return { ref: 'move:' + r.turn + ':' + r.who + ':' + i, turn: Number(r.turn) || 1, mine: true, head: '拿主意', text: str(r.what) + (str(r.outcome) ? '（' + r.outcome + '）' : '') };
    });
  }
  if (TM.OwnRecord && typeof TM.OwnRecord.register === 'function') { TM.OwnRecord.register('mind', ownMind); TM.OwnRecord.register('moves', movesOf); }

  TM.ActorMind = {
    LIMITS: LIMITS, HOWS: HOWS, DEGREES: DEGREES, book: book, peek: peek, of: of, today: today,
    standing: standing, addStanding: addStanding, standingText: standingText, toward: toward, goals: goals, will: will, fated: fated, fresh: fresh, settle: settle, log: log, tidy: tidy, enter: enter, leave: leave
  };
})(typeof window !== 'undefined' ? window : globalThis);
