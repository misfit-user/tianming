// tm-own-record.js — 本人言行记录：一个人只有一份（推演两分·人物线，同志 12-28：「把人物做成一个实体，不要人格分裂」）
//
// 问对、朝会、奏疏、书信、自己拿主意，扮的都是同一个人。他亲口说过、亲手写过、亲自收到的，都从这里读回去，
// 不论在哪个场合说的，换个场合、过了几回合、读档以后，前后都对得上。
//
// 规矩：
//   · 不另存一份。账在哪儿就从哪儿读：各账的主人登记一个来处（register），这里只管合成一份、挑出这次要带的。
//   · 只认本人的稳定编号，同名的另一位读不到。
//   · 每一条分两层（同志 12-28 定的后两层）：
//       lived 亲历：真发生过的事，带知情人（可以一个也没有，告诉了谁再添谁），以及他是怎么知道的；
//       mind  心思：他对人对事的看法，只他自己知道，知情人一律空着，来处写了也不认。
//   · 只给本人看。别人的提示词、成史不许读它。
(function (root) {
  'use strict';
  var TM = root.TM = root.TM || {};
  if (TM.OwnRecord) return;

  var SAID = 4, HEARD = 3, RECALL = 3;          // 近的：自己说的写的几条、收到的几条；按话题再翻几条旧的〔初值〕
  var FRESH_DAYS = 3, FRESH = 10;               // 这几日内自己说的做的都带上，免得一日里事多，早上许的话到晚上就忘了〔初值〕
  var SAID_CHARS = 240, HEARD_CHARS = 80;       // 自己的话近乎原样，收到的只要认得出是哪一件〔初值〕
  var _sources = [];

  function str(v) { return v == null ? '' : String(v).trim(); }
  // 太长的留头尾：答应的事、要办的事多半写在末尾
  function clip(s, n) {
    s = str(s).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
    if (s.length <= n) return s;
    var tail = Math.floor(n * 0.4);
    return s.slice(0, n - tail) + '……' + s.slice(-tail);
  }

  /** 各账的主人登记来处：fn(G, 人) → 条目数组。同名的后登记替换先登记的 */
  function register(name, fn) {
    name = str(name);
    if (!name || typeof fn !== 'function') return false;
    _sources = _sources.filter(function (s) { return s.name !== name; });
    _sources.push({ name: name, read: fn });
    return true;
  }

  function entry(raw, order) {
    if (!raw || !str(raw.ref) || !str(raw.text)) return null;
    var mind = raw.layer === 'mind';
    return {
      ref: str(raw.ref),
      layer: mind ? 'mind' : 'lived',
      day: typeof raw.day === 'number' && isFinite(raw.day) ? raw.day : null,
      turn: typeof raw.turn === 'number' && isFinite(raw.turn) ? raw.turn : null,
      mine: raw.mine !== false,                  // 本人说的、写的、做的；false 是别人对他说的、寄给他的
      head: str(raw.head),
      text: str(raw.text),
      mark: str(raw.mark),
      pin: raw.pin === true,                     // 不论隔了多久都带上：上回自己记下的打算
      // 怎么知道的：亲历，或听谁说的
      via: str(raw.via) || '亲历',
      from: raw.via && raw.via !== '亲历' ? str(raw.from) : '',
      knowers: mind ? [] : (Array.isArray(raw.knowers) ? raw.knowers.filter(function (k) { return k && str(k.id || k.name); }) : []),
      _order: order
    };
  }

  function timeOf(e) { return e.day != null ? e.day : (e.turn != null ? (e.turn - 1) * 30 : -1); }

  /** 本人言行，由旧到新。一个来处坏了只少那一处，不连累别处 */
  function of(G, ch) {
    var out = [], seen = Object.create(null);
    if (!G || !ch) return out;
    _sources.forEach(function (s) {
      var rows;
      try { rows = s.read(G, ch) || []; }
      catch (err) { if (TM.errors && TM.errors.captureSilent) TM.errors.captureSilent(err, 'own-record:' + s.name); return; }
      rows.forEach(function (raw) {
        var e = entry(raw, out.length);
        if (!e) return;
        if (seen[e.ref]) {                       // 两本账记的是同一件：照先登记的那本，它没记哪天的，用后一本的
          if (seen[e.ref].day == null) seen[e.ref].day = e.day;
          return;
        }
        seen[e.ref] = e;
        out.push(e);
      });
    });
    return out.sort(function (a, b) { return timeOf(a) - timeOf(b) || a._order - b._order; });
  }

  function today(G) { return TM.SimTime && typeof TM.SimTime.now === 'function' ? Number(TM.SimTime.now(G)) || 0 : null; }
  function when(e, now) {
    if (e.day == null || now == null) return e.turn == null ? '' : e.turn > 0 ? 'T' + e.turn + '，' : '开局前，';
    var gap = Math.floor(now) - Math.floor(e.day);
    return gap <= 0 ? '今日，' : gap === 1 ? '昨日，' : gap + '日前，';
  }

  // 这次要带的：近的几条，加上按话题翻出来的几条旧的
  function pick(G, ch, opts) {
    opts = opts || {};
    var skip = [].concat(opts.skip || []).map(str), all = of(G, ch).filter(function (e) { return skip.indexOf(e.ref) < 0; });   // 眼前这几件（这封信、这场话）别处已给全文
    var mine = all.filter(function (e) { return e.mine; }), now = today(G);
    var fresh = now == null ? 0 : mine.filter(function (e) { return timeOf(e) > now - FRESH_DAYS; }).length;
    var near = mine.slice(-Math.max(opts.said || SAID, Math.min(fresh, FRESH)))
      .concat(all.filter(function (e) { return !e.mine; }).slice(-(opts.heard || HEARD)));
    var tokens = opts.topic && TM.PersonalMemoryRecall && TM.PersonalMemoryRecall.tokens ? TM.PersonalMemoryRecall.tokens(opts.topic) : [];
    var old = !tokens.length ? [] : all.filter(function (e) { return near.indexOf(e) < 0; }).map(function (e) {
      return { e: e, hit: tokens.reduce(function (n, t) { return n + (e.text.indexOf(t) >= 0 || e.head.indexOf(t) >= 0 ? 1 : 0); }, 0) };
    }).filter(function (x) { return x.hit > 0; }).sort(function (a, b) { return b.hit - a.hit || timeOf(b.e) - timeOf(a.e); })
      .slice(0, RECALL).map(function (x) { return x.e; });
    var chosen = near.concat(old, all.filter(function (e) { return e.pin; }));
    return all.filter(function (e) { return chosen.indexOf(e) >= 0; });
  }

  function lineOf(e, now, chars) {
    if (e.text === e.head) return when(e, now) + e.head + (e.mark ? '（' + e.mark + '）' : '');      // 只有事、没有话的
    return when(e, now) + (e.via !== '亲历' && e.from ? '听' + e.from + '说，' : '') + e.head + (e.head ? '：' : '') + '「' + clip(e.text, chars || (e.mine ? SAID_CHARS : HEARD_CHARS)) + '」' + (e.mark ? '（' + e.mark + '）' : '');
  }

  /** 给本人看的一段。没有言行时是空串，提示词一字不变 */
  function text(G, ch, opts) {
    var rows = pick(G, ch, opts), now = today(G);
    if (!rows.length) return '';
    return '\n【本人言行】（此人自己说过、写过、收到过的，不论当时在什么场合，如今都记得，前后要对得上；要改口，得有改口的缘故）\n'
      + rows.map(function (e) { return '· ' + lineOf(e, now); }).join('\n') + '\n';
  }

  /** 一行：名单里由模型替好几个人执笔时用（奏疏）。一张纸上写着好几个人，心思不能带，带了就等于说给别人听 */
  function line(G, ch, opts) {
    var rows = of(G, ch).filter(function (e) { return e.mine && e.layer !== 'mind'; }).slice(-((opts && opts.said) || 2)), now = today(G);
    return rows.map(function (e) { return lineOf(e, now, (opts && opts.chars) || 90); }).join('；');
  }

  // 当面说过的话：问对、廷议、御前、常朝、独召都记在纪事（GM.jishiRecords）里，谁说的写在 char。一场话合成一条。
  // 纪事只写姓名，名册里有同名的就分不清是谁说的，宁可不给
  var TALK = { tinyi: '廷议', yuqian: '御前', changchao: '常朝', mizhao: '独召' };
  function talkOf(r) { return TALK[r.mode] || '问对'; }
  function ownTalk(G, ch) {
    var name = str(ch && ch.name), by = Object.create(null), rows = [], me = TM.Player && TM.Player.getCharacter ? TM.Player.getCharacter(G) : null;
    if (!name || (G.chars || []).filter(function (c) { return c && str(c.name) === name; }).length !== 1) return rows;
    (G.jishiRecords || []).forEach(function (r) {
      var words = r && str(r.char) === name ? str(r.npcSaid) : '';
      if (!words || str(r.char) === '皇帝') return;
      if (words.indexOf(name) === 0) words = words.replace(/^[^：]{1,40}奏：/, '');
      var at = talkOf(r), topic = str(r.topic || r.issueTitle), ref = 'talk:' + at + ':' + r.turn + ':' + topic, e = by[ref];
      if (!e) {
        e = by[ref] = { ref: ref, day: r.day, turn: r.turn, mine: true, head: at + (topic ? '「' + clip(topic, 24) + '」' : '') + '时说', words: [], secret: true };
        rows.push(e);
      }
      if (e.words.indexOf(words) < 0) e.words.push(words);
      if (!r.secret && r.mode !== 'private' && r.mode !== 'mizhao') e.secret = false;
    });
    rows.forEach(function (e) {
      e.text = e.words.slice(-4).join(' / ');
      e.knowers = (me && me !== ch ? [{ id: str(me.id), name: str(me.name), via: '当面' }] : []).concat(e.secret ? [] : [{ id: '', name: '在场的人', via: '当面' }]);
    });
    return rows;
  }
  /** 眼前这场话的编号：扮他的提示词里已经有这场的原话，本人言行里不再抄一遍 */
  function nowTalking(G, occasion, topic) {
    var at = TALK[occasion] || (occasion === 'wendui' ? '问对' : '');
    return at ? 'talk:' + at + ':' + (G && G.turn) + ':' + (at === '问对' ? '' : str(topic).slice(0, 60)) : '';
  }
  register('talk', ownTalk);

  TM.OwnRecord = { version: 1, register: register, of: of, text: text, line: line, nowTalking: nowTalking };
})(typeof window !== 'undefined' ? window : globalThis);
