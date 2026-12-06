// tm-referee-delegate.js — 分办与子裁判（推演两分·推1e）
//
// 主裁判把大件（一场仗、一省的灾荒、一桩大案），或几件互不相干、可以并着办的，分给子裁判（tuiyan-liangfen.md 3.10）。
// 子裁判是同一个循环（Referee.createRun）、同一份系统词和工具清单（前缀一字不差，缓存吃得上），各开一条对话，
// 案单只有分给它的那几件（Docket.view，件的状态都记在主案单上）。它不能再分，只有一层。
// 办完交回一张回执：每件的着落和结案摘要、各件落账几条、它增补的件、它末了的话。主裁判看不到它的全部过程，只看结果。
//   · 上限、用量和主裁判共用：子裁判的调用、用字算进这次推演的总数，到了设置里的上限一样停。
//   · 玩家喊停，子裁判跟着停；子裁判停在半路（出错、上限、喊停），没结的件照旧没结，主裁判接着办。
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
        brief: { type: 'string', description: '交代：要它怎么办、留意什么（可不写）' }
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

  // 子裁判的第一条消息：分给它的件、交代、规矩包（调用方给）、玩家的令原文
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

  /**
   * 办一位子裁判。host 是主裁判交出来的：docket（主案单）、keep（玩家的令原文）、opts（主裁判开时的那份）、
   * callOptions、used(kind)（这次推演的总用量）、track(run)（记下子裁判，总用量算它）、emit。
   * job：{ name, ids, brief, receipt }；办完 job.outcome 是交回的那份。
   */
  async function runOne(host, job, signal) {
    var o = host.opts, run = null, out = null;
    try {
      var rules = o.delegate && typeof o.delegate.rules === 'function' ? o.delegate.rules(job.ids.map(function(id) { return host.docket.get(id); })) : '';
      run = Referee.createRun({
        system: o.system, keep: host.keep, tools: o.tools,
        firstMessage: firstMessage(host.docket, job.ids, job.brief, host.keep, job.name, rules),
        docket: Referee.Docket.view(host.docket, job.ids, { name: job.name }),
        call: o.call, callOptions: Object.assign({}, host.callOptions, { id: 'referee.' + job.name }),
        limits: o.limits, rules: o.rules, context: o.context, compact: o.compact, gate: o.gate, sleep: o.sleep, now: o.now,
        meta: Object.assign({}, o.meta || {}, { sub: job.name }),
        onEvent: function(e) { host.emit('sub', { sub: job.name, type: e.type, data: e.data }); },
        sub: { name: job.name, used: host.used }
      });
      host.track(run);
      host.emit('delegate', { sub: job.name, items: job.ids.slice(), receipt: job.receipt });
      out = await run.go({ signal: signal });
    } catch (e) {
      out = { stop: { reason: 'failed', message: '子裁判没开成：' + str(e && e.message || e).slice(0, 200) } };
    }
    job.outcome = outcome(job, out, run, host.docket);
    host.emit('delegated', { sub: job.name, stop: job.outcome.stop, items: job.outcome.matters });
    return job.outcome;
  }

  // 一批分办：推1e 第一步先一位一位办（并着办、碰同一样东西的排先后在下一步）。
  // 玩家喊停时还没开的不开（paused）：回执照样写「未办」，继续时模型看得见
  async function runAll(host, jobs, signal) {
    for (var i = 0; i < jobs.length; i++) {
      if (signal && signal.aborted) { jobs[i].paused = true; continue; }
      await runOne(host, jobs[i], signal);
    }
  }

  Referee.Delegate = { NAME: NAME, SPEC: SPEC, check: check, firstMessage: firstMessage, runAll: runAll };
})(typeof window !== 'undefined' ? window : globalThis);
