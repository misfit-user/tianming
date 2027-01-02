// tm-referee-write-rising.js — 裁判的写口：聚众起事、据地自立、成势立号、了结，和京师陷落以后君上的去向（推演两分，规划稿 0.7）
//
// 从前这些由程序掷骰子定：流民够数就立义军，打下城就立国，兵剩几成就算散了，京师一丢另问一次模型君上死活。裁判开着时程序只摆条件（tm-referee-signs.js），事由他判，走这里落。
// 落法全用现成的：起事走 TM.RevoltCases.riseFromAI（首领、从乱的人出自本州户口，立一支军），成势、自立、了结走 TM.RevoltBand，君上去向走 TM.CapitalFall.applyOutcome。
// 起事只管玩家这一方治下的州（民变那本账只记这一方的）；别方境内的割据用 establish。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {}, W = Referee.Writes;
  if (!W) throw new Error('tm-referee-write-rising.js 要装在 tm-referee-writes.js 之后');

  function str(v) { return v == null ? '' : String(v).trim(); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
  function stop(reason) { return { stop: { ok: false, reason: reason } }; }
  function bands(g) { return arr(g.minxin && g.minxin.revolts).filter(function(r) { return r && r.status === 'ongoing' && r.source === 'revolt-cases'; }); }
  function bandOf(g, ref) {
    var all = bands(g), hit = all.filter(function(r) { return str(r.id) === ref; });
    if (!hit.length) hit = all.filter(function(r) { return str(r.leaderName) === ref; });
    if (!hit.length) hit = all.filter(function(r) { return str(r.region) === ref; });
    return hit.length === 1 ? hit[0] : null;
  }
  function roll(g) { return bands(g).map(function(r) { return r.leaderName + '〔' + r.id + '〕在' + r.region; }).join('、') || '眼下没有'; }
  function leafOf(g, ref) { var R = TM.RevoltCases, all = R ? R.realmLeaves(g) : []; return all.filter(function(L) { return str(L.node.id) === ref || str(L.node.name) === ref; })[0] || (R && ref ? R.placeLeaf(g, ref, all) : null); }
  function head(g, name) { return arr(g.chars).filter(function(c) { return c && c.name === name && c.alive !== false && !c.dead; }); }

  W.defineThing('rising', function(ref, kit) {
    var g = kit.world(), r = bandOf(g, ref), B = TM.RevoltBand;
    return r && B && B.line ? { key: 'rising:' + r.id, text: B.line(g, r) } : null;
  });

  W.defineThing('risingAt', function(ref, kit) {
    var g = kit.world(), L = leafOf(g, ref), R = TM.RevoltCases;
    return L ? { key: 'risingAt:' + L.node.id, text: R.pressure(g, L).text } : null;
  });

  var ENDS = { 剿平: 'suppressed', 受抚: 'appeased', 自散: 'dispersed' }, FATES = ['被擒', '伏诛', '脱身'];
  function look(input, kit) {
    var g = kit.world(), kind = str(input.kind), why = str(input.reason), R = TM.RevoltCases, B = TM.RevoltBand;
    if (!R || !B || !TM.RevoltRising) return stop('民变那本账没装上');
    if (why.length < 4 || why.length > 120) return stop('reason 写因为什么、怎么起的或怎么了的，4 到 120 字');
    if (kind === '起事') {
      var L = leafOf(g, str(input.region)), n = num(input.followers);
      if (!L) return stop('「' + str(input.region) + '」不是' + str((W.playerFac() || {}).name) + '治下的一州一府；别方境内的用 establish');
      if (input.followers != null && !(n >= 100)) return stop('followers 写从乱的人数，不少于 100；不写就照本州的逃户算');
      var mouths = num((L.node.populationDetail || {}).mouths);
      if (n && mouths != null && n > mouths * 0.5) return stop(L.node.name + '实有 ' + Math.round(mouths) + ' 口，从乱的写不到 ' + n);
      return { keys: ['risingAt:' + L.node.id], kind: kind, L: L, n: n, why: why };
    }
    if (kind === '自立') {
      var who = head(g, str(input.leader)), at = leafOf(g, str(input.region) || str(who[0] && who[0].location));
      if (who.length !== 1) return stop(who.length ? '在世的有两个「' + str(input.leader) + '」，先分清是哪一个' : '在世的人里没有「' + str(input.leader) + '」');
      if (!at) return stop('自立要写在哪一州：region 写' + str((W.playerFac() || {}).name) + '治下的一州一府');
      return { keys: ['char:' + str(who[0].id != null ? who[0].id : who[0].name), 'risingAt:' + at.node.id], kind: kind, who: who[0], L: at, why: why };
    }
    var r = bandOf(g, str(input.band));
    if (!r) return stop('认不准是哪一股：「' + str(input.band) + '」。在闹的有：' + roll(g));
    if (kind === '成势') {
      var FM = TM.FactionMembership, cities = arr(input.cities).map(str).filter(Boolean), bad = cities.filter(function(c) { return !FM || !FM.regionInfo(c); });
      if (!cities.length) return stop('成势要写打下了哪几处：cities');
      return bad.length ? stop('认不出这几处：' + bad.join('、')) : { keys: ['rising:' + r.id], kind: kind, r: r, cities: cities, name: str(input.name).slice(0, 20), why: why };
    }
    if (kind === '了结') {
      if (!ENDS[str(input.end)]) return stop('end 写剿平、受抚或自散');
      if (input.end === '剿平' && FATES.indexOf(str(input.fate)) < 0) return stop('剿平要写首领的下场 fate：被擒、伏诛或脱身');
      return { keys: ['rising:' + r.id], kind: kind, r: r, end: str(input.end), fate: str(input.fate), by: str(input.by).slice(0, 20), why: why };
    }
    return stop('kind 写起事、自立、成势或了结');
  }
  function run(input, kit, how) {
    var q = how.look, g = kit.world(), R = TM.RevoltCases, B = TM.RevoltBand, text = '', entry = { kind: q.kind, reason: q.why };
    var fields = { 起事: 'class_revolt', 自立: 'revolt_transform', 成势: 'revolt_transform', 了结: 'revolt_suppress' };
    var done = kit.land([{ field: fields[q.kind], row: Object.assign({}, input) }], function() {
      if (q.kind === '起事') {
        var up = R.riseFromAI(g, { region: q.L.node.id, leaderName: str(input.leader), reason: q.why, followers: q.n, slogan: str(input.slogan), by: 'referee' });
        if (!up || !up.landed) return up && up.already ? '这一州已有一股在闹〔' + up.revoltId + '〕，添人添势直接改它，不另起' : (up && up.why ? str(input.leader) + ' ' + up.why + '：在任的官、将、宗室要反，用自立；别方的人不在这本账上' : '没有落成');
        var r = bandOf(g, up.revoltId);
        entry.id = r.id; entry.region = r.region; entry.leader = r.leaderName; entry.followers = r.followers;
        text = r.region + '：' + r.leaderName + '聚众 ' + r.followers + ' 人起事〔' + r.id + '〕，立了一支军；占不占城、打不打官军，照实另落';
        return '';
      }
      if (q.kind === '自立') {
        var who = kit.find('char', q.who.id).it, off = who && Referee.Office ? Referee.Office.quit(g, who, '据' + q.L.node.name + '自立') : '';
        if (!who || off) return off || '人找不到了';
        var s = B.secede(g, who, { leaf: q.L, cause: q.why, by: 'referee' });
        if (!s.ok) return s.why === '在京' ? '他在京城，起事成不成先看京城归了谁：用 territory 判京城，再说立不立国' : s.why;
        entry.leader = q.who.name; entry.faction = s.faction.name; entry.region = q.L.node.name; entry.soldiers = s.soldiers;
        text = q.who.name + '据' + q.L.node.name + '自立，号「' + s.faction.name + '」，带走 ' + s.armies + ' 支军、兵 ' + s.soldiers + (arr(s.wars).length ? '；' + s.wars.join('、') + '与他开战' : '') + '。原来的官职已开缺';
        return '';
      }
      var r2 = bandOf(g, q.r.id);
      if (!r2) return '那一股不见了';
      if (q.kind === '成势') {
        if (q.name) B.nameHint(g, r2.id, q.name);
        var L2 = leafOf(g, str(r2.divisionId)), e = B.establish(g, r2, L2, B.bandArmy(g, r2), { cityIds: q.cities, battleIds: [] });
        if (!e) return '没立成：' + str(r2._chengshiMiss && r2._chengshiMiss.reason || '打下的地方认不出');
        entry.id = r2.id; entry.faction = e.faction.name; entry.cities = e.cities.map(function(c) { return c.name; });
        text = r2.leaderName + '一股占住' + entry.cities.join('、') + '，' + (e.joined ? '并入' : '立号') + '「' + e.faction.name + '」，地、军、人都归了它' + (arr(e.wars).length ? '；' + e.wars.join('、') + '与它开战' : '');
        return '';
      }
      var c = B.conclude(g, { revoltId: r2.id, status: ENDS[q.end], leaderFate: { 被擒: 'captured', 伏诛: 'killed', 脱身: 'escaped' }[q.fate], by: q.by, endedBy: 'referee' });
      if (!c || !c.ok) return '没有了成';
      entry.id = r2.id; entry.end = q.end; entry.leader = r2.leaderName; entry.fate = c.leaderFate;
      text = r2.leaderName + '一股' + q.end + (q.end === '剿平' ? '，首领' + q.fate : '') + '；从乱的 ' + Math.round(num(r2.followers) || 0) + ' 人，结算时照户口归籍或四散';
      return '';
    });
    return done.ok ? { ok: true, changed: true, text: text, entry: entry } : { ok: false, reason: done.reason };
  }

  W.define({
    name: 'rising', field: 'class_revolt',
    description: '聚众起事（起事）、在任的官将宗室据州反了（自立）、起事的一股打下城立起名号（成势）、了结一股（了结）。头一次调只给那一处、那一股眼下的实情，看过再调一次才落。' +
      '起事的人出自本州户口，落了就有一支军；剿的胜负、伤亡用 army 回报；他们占住了城，用成势，地、军、人一并归新号。程序不再替谁掷骰起事：苗头到了、情理也到了，就由你落。',
    parameters: { type: 'object', additionalProperties: false, required: ['kind', 'reason'], properties: {
      kind: { type: 'string', enum: ['起事', '自立', '成势', '了结'] },
      region: { type: 'string', description: '起事、自立：哪一州一府' },
      leader: { type: 'string', description: '起事：为首的人，不写就由本地的人里出；自立：反了的那个人' },
      followers: { type: 'number', description: '起事：从乱多少人，不写就照本州的逃户算' },
      slogan: { type: 'string', description: '起事：打什么旗号，可不写' },
      band: { type: 'string', description: '成势、了结：哪一股，写编号或首领' },
      cities: { type: 'array', items: { type: 'string' }, description: '成势：占住了哪几处' },
      name: { type: 'string', description: '成势：立什么号，不写用首领的名字' },
      end: { type: 'string', enum: ['剿平', '受抚', '自散'] }, fate: { type: 'string', enum: FATES, description: '剿平时首领的下场' },
      by: { type: 'string', description: '剿平：谁剿的' },
      reason: { type: 'string', description: '因为什么、怎么起的或怎么了的，4 到 120 字' }, matter: W.MATTER
    } },
    look: look, run: run
  });

  // ─── 京师陷落以后，君上何去何从 ───
  var FALL = { 殉国: 'death', 被执: 'captured', 出走: 'escaped' };
  W.defineThing('capitalFall', function(_ref, kit) {
    var g = kit.world(), f = g._capitalFallen && g._capitalFall;
    return f ? { key: 'capitalFall:' + f.turn, text: (f.capital || f.regionName || '京城') + '在第 ' + f.turn + ' 期归了' + f.by + (f.fate ? '，君上的去向已定' : '，君上的去向还没有定') } : null;
  });
  W.define({
    name: 'capitalFall', field: 'capital_fall', census: false,
    description: '京师陷落以后君上的去向：殉国、被执、出走。京城归了别家，程序只记下陷落，不替君上定生死；先看 capitalFall:now。只定一次。',
    parameters: { type: 'object', additionalProperties: false, required: ['fate', 'scene'], properties: {
      fate: { type: 'string', enum: Object.keys(FALL) }, scene: { type: 'string', description: '那一幕，10 到 160 字，据实写，玩家看得见' }, matter: W.MATTER
    } },
    look: function(input, kit) {
      var g = kit.world(), f = g._capitalFallen && g._capitalFall, scene = str(input.scene);
      if (!f) return stop('京师没有陷落');
      if (f.fate) return stop('君上的去向已经定了，不再定一次');
      if (!FALL[str(input.fate)]) return stop('fate 写殉国、被执或出走');
      return scene.length < 10 || scene.length > 160 ? stop('scene 写那一幕，10 到 160 字') : { keys: ['capitalFall:' + f.turn], fate: str(input.fate), scene: scene };
    },
    run: function(input, kit, how) {
      var q = how.look, out = null, done = kit.land([{ field: 'capital_fall', row: { fate: q.fate } }], function() {
        out = TM.CapitalFall.applyOutcome(kit.world(), kit.world()._capitalFall, { fate: FALL[q.fate], narrative: q.scene });
        return out ? '' : '没有落成';
      });
      return done.ok ? { ok: true, changed: true, entry: { fate: q.fate, outcome: out.outcome || '' }, text: '君上' + q.fate + (out.outcome === 'succession' ? '，嗣君继统' : '') + '。' + q.scene } : { ok: false, reason: done.reason };
    }
  });

  // ─── 君上陷在敌营，或归来以后一朝二主：监国、另立、复位 ───
  var COURT = { 监国: 'regent', 另立: 'proclaim_new', 复位: 'restoration', 谋泄: 'crackdown' };
  W.defineThing('captiveCourt', function(_ref, kit) {
    var now = TM.CaptiveCourt && TM.CaptiveCourt.standing(kit.world());
    return now ? { key: 'captiveCourt:' + now, text: now } : null;
  });
  W.define({
    name: 'captiveCourt', field: 'captive_court', census: false,
    description: '君上陷在敌营时，朝中立监国、另立新君（旧主称太上皇）；君上归来而新君在位时，复位成了、复位之谋泄了。先看 captiveCourt:now。人怎么回来的用 person 的俘还。朝中还在观望，就不落。',
    parameters: { type: 'object', additionalProperties: false, required: ['kind', 'scene'], properties: {
      kind: { type: 'string', enum: Object.keys(COURT) }, who: { type: 'string', description: '监国、另立：哪一个人' },
      title: { type: 'string', description: '复位：新君降成什么名号，不写是逊位亲王' }, scene: { type: 'string', description: '那一幕，10 到 160 字，据实写，玩家看得见' }, matter: W.MATTER
    } },
    look: function(input, kit) {
      var g = kit.world(), kind = str(input.kind), scene = str(input.scene), now = TM.CaptiveCourt && TM.CaptiveCourt.standing(g), who = null;
      if (!now) return stop('君上既没有陷在敌营，朝中也没有两个主上');
      if (!COURT[kind]) return stop('kind 写监国、另立、复位或谋泄');
      if (kind === '监国' || kind === '另立') { who = kit.find('char', input.who); if (!who || !who.it) return stop(who && who.reason || '名册里没有「' + str(input.who) + '」'); }
      return scene.length < 10 || scene.length > 160 ? stop('scene 写那一幕，10 到 160 字') : { keys: ['captiveCourt:' + now], kind: kind, who: who && who.it.name || '', scene: scene };
    },
    run: function(input, kit, how) {
      var q = how.look, done = kit.land([{ field: 'captive_court', row: { kind: q.kind, who: q.who } }], function() {
        var r = TM.CaptiveCourt._applyCourtOutcome(kit.world(), { type: COURT[q.kind], name: q.who, demotedTitle: str(input.title), narrative: q.scene });
        return r && r.ok ? '' : r && r.why || '没有落成';
      });
      return done.ok ? { ok: true, changed: true, entry: { kind: q.kind, who: q.who }, text: q.kind + (q.who ? '：' + q.who : '') + '。' + q.scene } : { ok: false, reason: done.reason };
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
