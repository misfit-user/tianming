// tm-referee-delegate.js — 分办与子裁判（推演两分·推1e）
//
// 主裁判把大件（一场仗、一省的灾荒、一桩大案），或几件互不相干、可以并着办的，分给子裁判（tuiyan-liangfen.md 3.10）。
// 子裁判是同一个循环（Referee.createRun）、同一份系统词和工具清单（前缀一字不差，缓存吃得上），各开一条对话，
// 案单只有分给它的那几件（Docket.view，件的状态都记在主案单上）。它不能再分，只有一层。
// 办完交回一张回执：每件的着落和结案摘要、各件落账几条、它增补的件、它末了的话。主裁判看不到它的全部过程，只看结果。
//   · 上限、用量和主裁判共用：子裁判的调用、用字算进这次推演的总数，到了设置里的上限一样停。
//   · 玩家喊停，子裁判跟着停；子裁判停在半路（出错、上限、喊停），没结的件照旧没结，主裁判接着办。
//   · 并着办（3.10「并行」）：同时至多 3 位〔初值〕，安卓 1 位，玩家在设置里调了照设置；两位要动同一样东西的
//     （件的 keys 相交）不同时办，按调用先后排。几位一齐等模型回答，动手（查上限、落账、动案单）按轮次一位一位来，
//     重放逐条相同。
//   · 续办：子裁判的回答、回执由主裁判一并写进推演日志；续办时开到哪位，主裁判把它那份交给它照放（tm-referee-loop.js）。
//   · 拒答单办（3.12「拒答」）：主裁判的回答被拒了，拒的那件由代码交给一位子裁判（j1、j2……）另开一条只有这一件的对话
//     再办一次，它交回的接在主裁判下一轮的话后面；它再被拒就留案（拒答的次数记在主案单的件上）。
// 分办由模型定；代码只管查（件在不在、结没结、一批里有没有分重）、上限和交回。
(function(global) {
  'use strict';
  global.TM = global.TM || {};
  var TM = global.TM;
  var Referee = TM.Referee = TM.Referee || {};

  var NAME = 'delegate';
  var SPEC = {
    name: NAME,
    description: '分办：把案单上的几件交给一位子裁判去办。子裁判另开一条对话，用同一套工具，只办分给它的这几件，' +
      '办完交回每件的着落、结案摘要和落账几条。大件（一场仗、一省的灾荒、一桩大案），或几件互不相干、可以并着办的，分出去。' +
      '一次调用分给一位；一轮里连着调几次就分几位。子裁判不能再分。',
    effect: 'control',
    parameters: {
      type: 'object',
      properties: {
        items: { type: 'array', items: { type: 'string' }, description: '分给它的件的编号，如 ["m3","m5"]' },
        brief: { type: 'string', description: '交代：要它怎么办、留意什么（可不写）' },
        rules: { type: 'array', items: { type: 'string' }, description: '随件附上哪几套规矩包，写名字，如 military、fiscal，至多 3 套（可不写，它自己也能取）' }
      },
      required: ['items'],
      additionalProperties: false
    }
  };
  // 〔初值〕子裁判末了的话交回至多 600 字；交代至多 2000 字
  var LAST_WORDS = 600, BRIEF_CHARS = 2000;
  // 〔初值〕没落的写口至多逐条列 8 条
  var MISSED = 8;
  var TAGS = ['已落', '未变', '未落', '未办'];
  var STATUS = { open: '未办', active: '在办', closed: '已结', failed: '未成', deferred: '留案' };

  function str(v) { return v == null ? '' : String(v); }
  function clip(t, n) { t = str(t).trim(); return t.length > n ? t.slice(0, n) + '…' : t; }
  function unfinished(item) { return !!item && (item.status === 'open' || item.status === 'active'); }

  // 查一次分办的参数：件得在案单上、还没结、同一批里没分给别位。taken 记这一批已分出去的件。回空串是没毛病
  function check(input, docket, taken) {
    var ids = (input && input.items) || [];
    if (!ids.length) return '没写分哪几件（items 是件的编号，如 ["m3"]）';
    var seen = Object.create(null);
    for (var i = 0; i < ids.length; i++) {
      var id = str(ids[i]).trim(), item = docket.get(id);
      if (!item) return '案单里没有 ' + id;
      if (!unfinished(item)) return id + '「' + item.title + '」' + STATUS[item.status] + '，不用再分';
      if (seen[id]) return id + ' 写了两遍';
      if (taken[id]) return id + ' 这一轮已分给子裁判 ' + taken[id] + '，一件只分给一位';
      seen[id] = true;
    }
    return '';
  }

  // 子裁判的第一条消息：分给它的件、交代、规矩包（主裁判点名的）、玩家的令原文
  function firstMessage(docket, ids, brief, keep, name, rules) {
    var lines = ['【分办】主裁判把下面这几件交给你办（你是子裁判 ' + name + '）：', docket.render(ids.map(function(id) { return docket.get(id); }))];
    if (str(brief).trim()) lines.push('交代：' + clip(brief, BRIEF_CHARS));
    lines.push('只办这几件：案单上别的件不归你，你也不能再分办。办完一件结一件；这次办不了的留案并写明缘由。' +
      '都有了着落就收工（不调工具，说一两句办得怎样），你的结果交回主裁判。');
    if (str(rules).trim()) lines.push('', '〔规矩〕', str(rules).trim());
    (keep || []).forEach(function(k) { lines.push('', '〔' + k.title + '〕', k.text); });
    return lines.join('\n');
  }

  // 交回主裁判的回执：落账几条（没落的逐条写缘由）；每件的着落和结案摘要（或缘由）；它增补的件；它末了的话
  function outcome(job, out, run, docket) {
    var stop = (out && out.stop) || { reason: 'failed', message: '子裁判没有交回' };
    var rows = run ? run.receipts() : [], ids = run ? run.docket.items().map(function(i) { return i.id; }) : job.ids.slice();
    var added = ids.filter(function(id) { return job.ids.indexOf(id) < 0; });
    var counts = {}, missed = [];
    TAGS.forEach(function(t) { counts[t] = 0; });
    rows.forEach(function(r) {
      if (!r.write || counts[r.tag] == null) return;
      counts[r.tag]++;
      if (r.tag === '未落' && missed.length < MISSED) missed.push('- ' + r.id + '（' + r.tool + '）' + clip(r.reason || str(r.content).replace(/^【回执[^】]*】/, ''), 160));
    });
    var parts = TAGS.filter(function(t) { return counts[t]; }).map(function(t) { return t + ' ' + counts[t]; });
    function line(id) {
      var item = docket.get(id);
      var why = item.status === 'closed' ? (item.account ? '结案：' + clip(item.account, 300) : '')
        : (item.status === 'failed' || item.status === 'deferred') && item.reason ? '缘由：' + clip(item.reason, 300) : '';
      return '- ' + id + '「' + item.title + '」〔' + STATUS[item.status] + '〕' + why;
    }
    var done = stop.reason === 'done';
    var lines = ['子裁判 ' + job.name + (done ? ' 办完了' : ' 停在半路（' + str(stop.message || stop.reason) + '）') +
      '，' + (parts.length ? '落账：' + parts.join('、') : '没有写账') + (done ? '：' : '；没结的照旧没结：')];
    job.ids.forEach(function(id) { lines.push(line(id)); });
    if (missed.length) lines.push('没落的：', missed.join('\n'));
    if (added.length) {
      lines.push('它增补的（没结的交回你，办或留案由你定）：');
      added.forEach(function(id) { lines.push(line(id)); });
    }
    var said = run ? lastWords(run.conversation()) : '';
    if (said) lines.push('它末了的话：' + clip(said, LAST_WORDS));
    var wrote = rows.some(function(r) { return r.write && r.ok && r.changed; });
    var meter = run ? run.meter() : { calls: 0, tokens: 0 };
    return { ok: done, text: lines.join('\n'), matters: ids, wrote: wrote, stop: stop, calls: meter.calls, tokens: meter.tokens };
  }
  function lastWords(conversation) {
    var ms = (conversation && conversation.messages) || [];
    for (var i = ms.length - 1; i >= 0; i--) if (ms[i].role === 'assistant' && str(ms[i].text).trim()) return str(ms[i].text);
    return '';
  }

  // 并着办几位：次序同过回合子调用的并发护栏（tm-endturn-ai.js 的 _runSubcallBatch）——玩家在设置里调了「回合并发档位」
  // 照它；没调，安卓 1 位（几份大回答同时压在小堆上会闪退），别处照调用方给的（delegate.limit），没给 3 位〔初值〕
  function concurrency(o) {
    var conf = parseInt(global.P && global.P.conf && global.P.conf.aiSubcallConcurrency, 10);
    if (conf > 0) return conf;
    if (nativeApp()) return 1;
    var own = Number(o && o.delegate && o.delegate.limit);
    return own > 0 ? Math.floor(own) : 3;
  }
  // 安卓 App（Capacitor 原生壳）：判法同过回合子调用的并发护栏（tm-endturn-ai.js 的 _runSubcallBatch）
  function nativeApp() {
    try {
      if (TM.platform && TM.platform.kind) return TM.platform.kind === 'capacitor';
      var C = global.Capacitor;
      return !!(C && C.isNativePlatform && C.isNativePlatform());
    } catch (_) { return false; }
  }

  // 轮次：并着办的几位，同一时刻只有拿着轮次的那位动手（查上限、落账、动案单、开后面的），只在等模型回答时让出。
  // 让出后按入列的先后轮下一位；轮到的那位回答还没到就等它，不跳过。先后只看轮次、不看谁的回答先到：
  // 同一份回答重放（录制、推演日志），落账的先后、掷骰的先后都照旧。
  // join 给每位一个 turn：take() 等轮到（已在手上就直接过），pass() 让给下一位，exit() 办完了在自己的轮次里退。
  function turnstile() {
    var order = [], cursor = 0, waiting = Object.create(null), holder = null;
    function grant() {
      if (holder || !order.length) return;
      if (cursor >= order.length) cursor = 0;
      var name = order[cursor], go = waiting[name];
      if (!go) return; // 轮到的这位回答还没到：等它
      delete waiting[name];
      holder = name;
      go();
    }
    function join(name) {
      order.push(name);
      return {
        take: function() {
          if (holder === name) return Promise.resolve();
          return new Promise(function(resolve) { waiting[name] = resolve; grant(); });
        },
        pass: function() { // 只在拿着轮次时调（子裁判一直拿着，只在等模型回答时让）
          holder = null;
          cursor = order.indexOf(name) + 1;
          grant();
        },
        exit: function() { // 办完了在自己的轮次里退（runOne 交回前先 take）：后面那位挪到这个位置上，接着轮它
          var at = order.indexOf(name);
          order.splice(at, 1);
          holder = null;
          cursor = at;
          grant();
        }
      };
    }
    return { join: join };
  }

  // 两位要动同一样东西（件的 keys 相交）不许同时办
  function keysOf(docket, ids) {
    var out = Object.create(null);
    ids.forEach(function(id) { ((docket.get(id) || {}).keys || []).forEach(function(k) { out[k] = true; }); });
    return out;
  }
  function clash(a, b) { return Object.keys(a.keys).some(function(k) { return b.keys[k]; }); }

  /**
   * 办一位子裁判。host 是主裁判交出来的：docket（主案单）、keep（玩家的令原文）、opts（主裁判开时的那份）、
   * callOptions、limits（主裁判现在的上限：玩家调高了再接着办，之后开的照新的）、used(kind)（这次推演的总用量）、
   * track(run)（记下子裁判，总用量算它）、save()（写推演日志）、emit。
   * job：{ name, ids, brief, receipt, resume }；resume 是续办时日志里它那份；办完 job.outcome 是交回的那份。turn 是它在这一批里的轮次。
   */
  async function runOne(host, job, signal, turn) {
    var o = host.opts, run = null, out = null;
    try {
      var rules = o.delegate && typeof o.delegate.rules === 'function' ? o.delegate.rules(job.rules) : '';
      run = Referee.createRun({
        system: o.system, keep: host.keep, tools: o.tools,
        firstMessage: firstMessage(host.docket, job.ids, job.brief, host.keep, job.name, rules),
        docket: Referee.Docket.view(host.docket, job.ids, { name: job.name }),
        call: o.call, callOptions: Object.assign({}, host.callOptions, { id: 'referee.' + job.name }),
        limits: host.limits, rules: o.rules, context: o.context, compact: o.compact, gate: o.gate, sleep: o.sleep, now: o.now,
        meta: Object.assign({}, o.meta || {}, { sub: job.name }), resume: job.resume || null,
        onEvent: function(e) { host.emit('sub', { sub: job.name, type: e.type, data: e.data }); },
        sub: { name: job.name, used: host.used, turn: turn, save: host.save }
      });
      host.track(run);
      host.emit('delegate', { sub: job.name, items: job.ids.slice(), receipt: job.receipt });
      out = await run.go({ signal: signal });
    } catch (e) {
      out = { stop: { reason: 'failed', message: '子裁判没开成：' + str(e && e.message || e).slice(0, 200) } };
    }
    // 交回在它自己的轮次里（办完的那轮还拿着）：交回时案单上各件的着落是哪一刻的、后面开哪几位，重放时都一样
    await turn.take();
    job.outcome = outcome(job, out, run, host.docket);
    host.emit('delegated', { sub: job.name, stop: job.outcome.stop, items: job.outcome.matters });
  }

  // 一批分办：按调用先后，能开就开，同时至多 concurrency 位；和正在办的、或排在前面还没开的碰同一样东西，就等前面那位办完。
  // 玩家喊停后还没开的不开（paused）：回执照样写「未办」，继续时模型看得见
  function runAll(host, jobs, signal) {
    var limit = concurrency(host.opts), ts = turnstile(), pending = jobs.slice(), running = [];
    jobs.forEach(function(job) { job.keys = keysOf(host.docket, job.ids); });
    host.emit('delegate-batch', { subs: jobs.map(function(j) { return j.name; }), limit: limit });
    return new Promise(function(resolve, reject) {
      function pump() {
        if (signal && signal.aborted) { pending.forEach(function(job) { job.paused = true; }); pending = []; }
        for (var i = 0; i < pending.length && running.length < limit; i++) {
          var job = pending[i], ahead = pending.slice(0, i);
          if (running.some(function(r) { return clash(r, job); }) || ahead.some(function(p) { return clash(p, job); })) continue;
          pending.splice(i--, 1);
          start(job);
        }
        if (!running.length && !pending.length) resolve();
      }
      function start(job) {
        running.push(job);
        var turn = ts.join(job.name);
        runOne(host, job, signal, turn).then(function() {
          running.splice(running.indexOf(job), 1);
          pump();       // 还在它的轮次里开后面的：开的时刻是定的
          turn.exit();
        }).catch(reject);
      }
      pump();
    });
  }

  Referee.Delegate = { NAME: NAME, SPEC: SPEC, check: check, firstMessage: firstMessage, concurrency: concurrency, runAll: runAll };
})(typeof window !== 'undefined' ? window : globalThis);
