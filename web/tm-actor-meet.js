// tm-actor-meet.js — NPC 之间的见：说完了的整理一份纪要（推演两分·演4，tuiyan-liangfen.md 5.9、5.16）
//
// 登门的那位要说什么、见不见、怎么答，都是两个人各自拿的主意，记在来客那张「见」上（tm-acts.js）。这里只做最后一步：
// 另起一次调用，把说出口的话记成一份纪要，顺手抄下当面应承的事。写回那张单子，两边读到的是同一份。
//
// 规矩：
//   · 整理的那一次只看得到说出口的话。两人心里想探的、想瞒的、交接、扮演想法，一样不给（smoke-actor-meet.js 拿真请求查）。
//   · 纪要只记话，不判谈成没谈成：结果归裁判，亲疏归两人自己。
//   · 一场见面整理一回。没整理成也不补，两边的原话还在单子上。
(function (root) {
  'use strict';
  var TM = root.TM = root.TM || {};
  if (TM.ActorMeet) return;

  // 〔初值〕请了几位的，等齐了再整理，至多等 10 日；见过 30 日还没轮上的不整理了
  var WAIT = 10, STALE = 30, MAX_TOKENS = 2000;

  function str(v) { return v == null ? '' : String(v).trim(); }
  function arr(v) { return Array.isArray(v) ? v : []; }

  var RULES = [
    '你是旁边记话的人。两三个人当面说了话，你照他们说出口的记一份纪要。',
    '一、只记说出口的。谁心里怎么想、为什么这样说、说的是不是真话，不猜，不写；原话里没有的事不添。',
    '二、用第三人称，照先后写，一百五十字以内。说定了什么、什么没说定、谁推脱了，写明白。',
    '三、「应承」只抄当面亲口答应去办的具体的事，一事一行。客气话（尽力、放心、自当留意）不算，一方要求、另一方没应的也不算。没有就空着。',
    '交回的格式（照抄标记，标记之外不写别的话）：',
    '<<<纪要',
    '经过：纪要的全文',
    '应承：',
    '{"who":"谁答应的","to":"答应谁","what":"答应办什么，三十字以内","days":10,"said":"原话里答应的那一句"}',
    '纪要毕>>>',
    'days 是说好几日之内办，没说日子就不写这一格。who、to 只写在场的人名。'
  ].join('\n');

  function last(row) { return Math.max.apply(null, arr(row.receipt.meet).map(function (m) { return m.state === '见了' ? Number(m.day) || 0 : -1; })); }
  /** 见过面、话都说完了、还没有纪要的 */
  function ready(G, day) {
    return arr(G.acts && G.acts.rows).filter(function (r) {
      var meet = arr(r && r.receipt && r.receipt.meet), at;
      if (!meet.length || r.minutes || arr(r.said).length < 2) return false;   // 求见玩家的，话在纪事里，单子上没有
      at = last(r);
      return at >= 0 && day - at < STALE && (day - at >= WAIT || !meet.some(function (m) { return m.state === '候见'; }));
    });
  }
  function request(G, row) {
    var who = TM.Acts.present(row).map(function (p) { var c = TM.Acts.person(G, p), t = str(c && (c.officialTitle || c.title)); return p.name + (t ? '（' + t + '）' : ''); });
    return {
      system: RULES,
      user: '【在场的】' + who.join('、') + '\n【在哪、哪天】' + (row.at || '不明') + '，开局以来第' + Math.floor(last(row)) + '日' + (row.secret ? '，没有旁人' : '') + '\n【说出口的话，照先后】\n' + arr(row.said).map(function (s) { return s.name + '：「' + s.text + '」'; }).join('\n') + '\n\n现在记这份纪要，交回 <<<纪要 到 纪要毕>>> 这一整块。'
    };
  }
  function parse(text) {
    var m = /<<<\s*纪要[^\n]*\n([\s\S]*?)\n?\s*纪要毕\s*>>>/.exec(str(text).replace(/\r/g, '')), body, cut;
    if (!m) return { ok: false, why: '没有照格式交回' };
    body = m[1];
    cut = body.search(/(?:^|\n)\s*(?:\*\*)?应承(?:\*\*)?\s*[：:]/);
    var told = str((cut < 0 ? body : body.slice(0, cut)).replace(/^\s*(?:\*\*)?经过(?:\*\*)?\s*[：:](?:\*\*)?/, ''));
    return told ? { ok: true, text: told, vows: cut < 0 ? [] : TM.ActorModel.lines(body.slice(cut).replace(/^\s*(?:\*\*)?应承(?:\*\*)?\s*[：:](?:\*\*)?/, '')).filter(function (v) { return !v.bad; }) } : { ok: false, why: '纪要是空的' };
  }
  async function write(G, f, opts) {
    var row = TM.Acts.get(G, f.scribe), call = (opts && opts.call) || root.callAIConversation, req, r, got;
    if (!row || typeof call !== 'function') return { ok: false, why: '没有这场见面，或多轮调法没装上' };
    req = request(G, row);
    r = await call({ system: req.system, tools: [], messages: [{ role: 'user', text: req.user }], transport: 'native' }, { id: 'minutes:' + f.id, acrossTurns: true, maxTokens: MAX_TOKENS, temperature: 0.3, tier: typeof root._useSecondaryTier === 'function' && root._useSecondaryTier() ? 'secondary' : undefined, priority: 'normal' });
    got = parse(typeof r === 'string' ? r : r && r.text);
    if (!got.ok && r && r.error) got.why = str(r.error.message || r.error.code) || got.why;
    got.raw = str(typeof r === 'string' ? r : r && r.text);
    return got;
  }
  /** 回来了，写回单子。回时间线要的那一句 */
  function land(G, f) {
    var got = f.reply, row = got && got.ok ? TM.Acts.minute(G, f.scribe, got) : null;
    TM.ActorMind.log(G, { id: f.id, day: TM.ActorMind.today(G), who: '', name: '纪要', got: [{ kind: '纪要', from: '', title: f.scribe, ref: f.scribe }], failed: row ? undefined : str(got && got.why) || '到日子没回来', raw: str(got && got.raw), rows: arr(row && row.vows).map(function (v, i) { return { part: '应承', line: i, ok: true, what: v.who.name + '答应' + v.to.name + '：' + v.what }; }) });
    return { applied: !!row, summary: row ? '纪要记下了' : '纪要没整理成，原话还在' };
  }

  TM.ActorMeet = { RULES: RULES, ready: ready, request: request, parse: parse, write: write, land: land };
})(typeof window !== 'undefined' ? window : globalThis);
