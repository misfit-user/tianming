// tm-referee-loop.js — 裁判的循环（推演两分·推1b）
//
// 裁判是一条持续的对话（tuiyan-liangfen.md 3.3）。每一轮：
//   发：系统词 + 工具清单 + 整条对话（callAIConversation，推1a）
//   收：模型的话 + 若干工具调用
//   办：每个调用先查参数、过闸，再执行，出回执（TM.AgentKernel）；这一轮的回执合成一条消息接回对话
//   记：案单动没动、写落没落；该提醒的提醒（案单几轮没动、用量过七成九成）
//   这一轮没调工具就是想收工：案单的必办件全结了才收；没结完，收工闸把没结的列回去接着办
// 3.12 的停法都在这里：空回答、截断、超时断流、连不上、429/5xx、上下文超长、拒答、401～404、
// 无进展、玩家喊停、设置里的上限。
//
// 一定会停：花钱的每一轮，要么案单动了（结、未成、留案、增补、退回、拦、拒答，每件各有上限），
// 要么无进展加一（只查不写不结，到 8 轮留当前件），要么案单不动加一（写了但没结，到 24 轮留当前件）。
// 不花钱的等待（连不上、限流）可以很长，玩家随时能停。
//
// 推1b 全用桩模型测，不接管线：游戏里还没有地方调它。压前情（推1c）由 opts.compact 接；
// 推演日志、续办、录制 v3（推1d）和子裁判（推1e）都在后面几刀。
(function(global) {
  'use strict';
  global.TM = global.TM || {};
  var TM = global.TM;
  var Referee = TM.Referee = TM.Referee || {};

  // 〔初值〕无进展 8 轮留当前件；案单 3 轮没动提醒一次；案单不动（写了没结）到无进展的 3 倍留当前件；上下文超长连压 2 次不成就停
  var RULES = { noProgress: 8, idleRemind: 3, idleFactor: 3, compactTries: 2 };
  // 等网络、等限流：逐次拉长，封顶一分钟〔初值〕；对方给了 Retry-After 照它等
  var WAITS = [2000, 5000, 10000, 20000, 30000, 60000];
  var WRITE_EFFECTS = { 'runtime-write': 1, 'draft-write': 1, 'memory-write': 1, 'project-stage': 1 };
  var USAGE_MARKS = [[0.9, '九成'], [0.7, '七成']];
  var LIMIT_NAMES = { calls: '调用', tokens: '用字', ms: '时长' };
  var TYPE_NAMES = { string: '文字', number: '数', integer: '整数', boolean: '是非', object: '对象', array: '列表', null: '空', undefined: '空' };

  function str(v) { return v == null ? '' : String(v); }
  function copy(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function typeOf(v) { return Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v; }
  function fits(type, v) {
    if (Array.isArray(type)) return type.some(function(t) { return fits(t, v); });
    if (type === 'integer') return typeof v === 'number' && Number.isInteger(v);
    if (type === 'number') return typeof v === 'number' && isFinite(v);
    if (type === 'object') return typeOf(v) === 'object';
    return typeOf(v) === type;
  }
  // 参数只查顶层：必填、类型、枚举、不许多出来的（additionalProperties:false）。写错当场回，不执行（3.6）
  function checkInput(schema, input) {
    if (!schema || schema.type !== 'object') return '';
    var props = schema.properties || {}, required = schema.required || [];
    for (var i = 0; i < required.length; i++) {
      var need = input[required[i]];
      if (need === undefined || need === null || need === '') return '缺「' + required[i] + '」';
    }
    var keys = Object.keys(input);
    for (var j = 0; j < keys.length; j++) {
      var k = keys[j], p = props[k], v = input[k];
      if (!p) { if (schema.additionalProperties === false) return '多了「' + k + '」，这个工具没有这个参数'; continue; }
      if (p.type && !fits(p.type, v)) return '「' + k + '」应为' + (Array.isArray(p.type) ? p.type.map(function(t) { return TYPE_NAMES[t] || t; }).join('或') : (TYPE_NAMES[p.type] || p.type)) + '，收到的是' + (TYPE_NAMES[typeOf(v)] || typeOf(v));
      if (Array.isArray(p.enum) && p.enum.indexOf(v) < 0) return '「' + k + '」只能是：' + p.enum.join('、');
    }
    return '';
  }

  function defaultSleep(ms, signal) {
    return new Promise(function(resolve) {
      if (signal && signal.aborted) { resolve(); return; }
      var done = function() { clearTimeout(timer); if (signal) signal.removeEventListener('abort', done); resolve(); };
      var timer = setTimeout(done, Math.max(0, ms));
      if (signal) signal.addEventListener('abort', done, { once: true });
    });
  }

  /**
   * 开一次裁判。go() 办到停为止；停下后再 go() 就是「继续」，从停的地方接着办。
   * @param {{system:string, firstMessage:string, tools:Array<object>, docket?:object, items?:Array<object>,
   *          call?:Function, callOptions?:object, limits?:{calls?:number,tokens?:number,ms?:number}, rules?:object,
   *          compact?:Function, gate?:Function, sleep?:Function, now?:Function, onEvent?:Function, meta?:object}} opts
   */
  function createRun(opts) {
    opts = opts || {};
    var kernel = TM.AgentKernel;
    if (!kernel || typeof kernel.createRegistry !== 'function') throw new Error('TM.AgentKernel 未加载');
    if (!str(opts.firstMessage).trim()) throw new Error('裁判缺第一条消息');
    var rules = Object.assign({}, RULES, opts.rules || {});
    var limits = Object.assign({ calls: Infinity, tokens: Infinity, ms: Infinity }, opts.limits || {});
    var docket = opts.docket || (Referee.Docket && Referee.Docket.create(opts.items || []));
    if (!docket || typeof docket.remaining !== 'function') throw new Error('裁判缺案单');
    var handlers = Object.create(null);
    var specs = (opts.tools || []).map(function(t) {
      if (!t || typeof t.handler !== 'function') throw new Error('工具缺 handler：' + str(t && t.name));
      handlers[t.name] = t.handler;
      var spec = {};
      Object.keys(t).forEach(function(k) { if (k !== 'handler') spec[k] = t[k]; });
      return spec;
    });
    var registry = kernel.createRegistry(specs, { defaults: { pack: 'referee' } });
    var trace = kernel.createTrace(Object.assign({ surface: 'referee' }, opts.meta || {}));
    var sleep = typeof opts.sleep === 'function' ? opts.sleep : defaultSleep;
    var now = typeof opts.now === 'function' ? opts.now : function() { return Date.now(); };
    var conversation = { system: str(opts.system), tools: registry.defs(), transport: 'native', messages: [{ role: 'user', text: str(opts.firstMessage) }] };
    var receipts = [];
    var state = {
      rounds: 0, requests: 0, receiptSeq: 0, noProgress: 0, idle: 0, empties: 0, truncations: 0,
      compactions: 0, waitStep: 0, waits: 0, elapsed: 0, notes: [], marks: {}, stopped: null,
      usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, context: 0
    };
    var running = false, ctrl = null;

    function emit(type, data) {
      var e = trace.add(type, data || {});
      if (typeof opts.onEvent === 'function') { try { opts.onEvent({ type: type, data: copy(data || {}), seq: e.seq }); } catch (_) { /* 进度回调出错不碍推演 */ } }
    }
    function note(kind, text) { state.notes.push(text); emit('note', { kind: kind }); }
    // 攒下的提醒附在这次要发的最后一条消息后面（工具回执那条或玩家那条），不另起一条同角色的消息
    function flushNotes() {
      if (!state.notes.length) return;
      var text = state.notes.join('\n\n');
      state.notes = [];
      var last = conversation.messages[conversation.messages.length - 1];
      if (last && (last.role === 'tool' || last.role === 'user')) last.text = str(last.text).trim() ? last.text + '\n\n' + text : text;
      else conversation.messages.push({ role: 'user', text: text });
    }
    function tokensUsed() { var u = state.usage; return u.input + u.output + u.cacheRead + u.cacheWrite; }
    function activeMs() { return state.elapsed + (state.goStart != null ? now() - state.goStart : 0); }
    function used(kind) { return kind === 'calls' ? state.rounds : kind === 'tokens' ? tokensUsed() : activeMs(); }
    function overLimit() {
      var kinds = ['calls', 'tokens', 'ms'];
      for (var i = 0; i < kinds.length; i++) {
        var k = kinds[i], cap = Number(limits[k]);
        if (isFinite(cap) && cap >= 0 && used(k) >= cap) return { kind: k, used: used(k), limit: cap };
      }
      return null;
    }
    function usageNotes() {
      Object.keys(LIMIT_NAMES).forEach(function(k) {
        var cap = Number(limits[k]);
        if (!isFinite(cap) || cap <= 0) return;
        var frac = used(k) / cap;
        for (var i = 0; i < USAGE_MARKS.length; i++) {
          var mark = USAGE_MARKS[i];
          if (frac >= mark[0] && frac < 1 && !state.marks[k + mark[0]]) {
            USAGE_MARKS.forEach(function(m) { if (m[0] <= mark[0]) state.marks[k + m[0]] = true; });
            note('usage', '【用量】' + LIMIT_NAMES[k] + '已过' + mark[1] + '（' + Math.round(used(k)) + '/' + cap + '），到了上限这一轮办完就停。先办要紧的件；办不完的留案并写明缘由。');
            break;
          }
        }
      });
    }
    function addUsage(u) {
      if (!u) return;
      ['input', 'output', 'cacheRead', 'cacheWrite'].forEach(function(k) { state.usage[k] += Number(u[k]) || 0; });
      if (u.context) state.context = u.context;
    }

    function finish(reason, extra) {
      extra = extra || {};
      if (reason === 'done') docket.finishOptional();
      var stop = { reason: reason, message: str(extra.message) || STOP_TEXT[reason] || '已停', round: state.rounds };
      if (extra.status) stop.status = extra.status;
      if (extra.limit) stop.limit = extra.limit;
      state.stopped = stop;
      emit('stop', stop);
      return { stop: copy(stop), rounds: state.rounds, requests: state.requests, usage: copy(state.usage), docket: docket.summary(), receipts: receipts.length };
    }

    // ─── 办：一个调用 → 一条回执 ───
    function receiptText(rec, raw, tag) {
      var body = str(raw && (raw.text != null ? raw.text : raw.content));
      if (!rec.ok && rec.reason && body.indexOf(rec.reason) < 0) body = rec.reason + (body ? '\n' + body : '');
      return '【回执 ' + rec.id + (tag ? '·' + tag : '') + '】' + body;
    }
    function keep(rec, call, content) {
      var row = Object.assign({}, rec, { round: state.rounds, call: { id: call.id, name: call.name, input: copy(call.input) }, content: content });
      receipts.push(row);
      emit('receipt', { id: rec.id, tool: rec.tool, ok: rec.ok, changed: rec.changed, attempted: rec.attempted });
      return { id: call.id, name: call.name, content: content, isError: !rec.ok };
    }
    function notRun(call, reason) {
      var spec = registry.get(call.name);
      var rec = kernel.makeReceipt(spec || { name: call.name }, { ok: false, reason: reason }, { id: 'r' + (++state.receiptSeq), attempted: false, provenance: 'referee' });
      return { result: keep(rec, call, receiptText(rec, null, '未办')), wrote: false };
    }
    async function execute(call, signal) {
      var spec = registry.get(call.name);
      if (call.invalid === 'unknown-tool' || !spec || !handlers[call.name]) return notRun(call, '没有这个工具「' + call.name + '」。可用的工具：' + registry.names().join('、'));
      if (call.invalid === 'bad-input') return notRun(call, '参数不是 JSON 对象，没有执行');
      var bad = checkInput(spec.parameters, call.input || {});
      if (bad) return notRun(call, '参数不对：' + bad + '，没有执行');
      var rid = 'r' + (state.receiptSeq + 1);
      var ctx = { docket: docket, round: state.rounds, callId: call.id, receiptId: rid, signal: signal };
      if (typeof opts.gate === 'function') {
        var blocked = opts.gate(copy(call), spec, ctx); // 给副本：闸只看不改，对话里的调用原样留着
        if (blocked) return notRun(call, typeof blocked === 'string' ? blocked : str(blocked.reason) || '闸没让过');
      }
      state.receiptSeq++;
      var raw;
      try { raw = await handlers[call.name](copy(call.input || {}), ctx); }
      catch (e) { raw = { ok: false, reason: '执行出错：' + str(e && e.message || e).slice(0, 200) }; }
      if (!raw || typeof raw !== 'object') raw = { ok: raw !== false, text: raw == null ? '' : str(raw) };
      if (raw.ok === undefined) raw.ok = !raw.error && !raw.reason;
      var meta = { id: rid, provenance: 'referee' };
      if (raw.paths) meta.paths = raw.paths;
      var rec = kernel.makeReceipt(spec, raw, meta);
      var write = !!WRITE_EFFECTS[spec.effect];
      var tag = !rec.ok ? '未落' : write ? (rec.changed ? '已落' : '未变') : '';
      return { result: keep(rec, call, receiptText(rec, raw, tag)), wrote: write && rec.ok && rec.changed };
    }

    // ─── 记：案单动没动、写落没落；提醒；无进展到上限留当前件 ───
    function account(before, wrote) {
      var moved = docket.moves() !== before;
      state.idle = moved ? 0 : state.idle + 1;
      state.noProgress = (moved || wrote) ? 0 : state.noProgress + 1;
      if (!moved && state.idle === rules.idleRemind) {
        var left = docket.unfinished();
        if (left.length) note('idle', '【提醒】案单已经 ' + state.idle + ' 轮没动了。没结的：\n' + docket.render(left) + '\n办完的就结案；这次办不了的留案并写明缘由。连着 ' + rules.noProgress + ' 轮只查不写不结，当前这件会被留案。');
      }
      var idleCap = rules.noProgress * rules.idleFactor;
      if (state.noProgress >= rules.noProgress || state.idle >= idleCap) {
        var why = state.noProgress >= rules.noProgress ? '连着 ' + state.noProgress + ' 轮只查不写不结' : '案单连着 ' + state.idle + ' 轮没动';
        var cur = docket.current();
        state.noProgress = 0; state.idle = 0;
        if (!cur) return finish('done', { message: '案单已办完（' + why + '，收工）' });
        docket.defer(cur.id, why, 'idle');
        emit('defer', { id: cur.id, by: 'idle' });
        var rest = docket.remaining();
        note('defer', '【留案】' + cur.id + '「' + cur.title + '」' + why + '，已留案，下次推演再办。' + (rest.length ? '接着办别的：\n' + docket.render(rest) : '必办的件都有了着落，可以收工。'));
      }
      usageNotes();
      return null;
    }

    // ─── 收工闸：模型想收工 ───
    function gateFinish(before) {
      if (!docket.remaining().length) return finish('done');
      var held = [], deferred = [];
      docket.remaining().forEach(function(item) {
        var r = docket.block(item.id);
        (r.deferred ? deferred : held).push(r.item);
      });
      emit('gate', { held: held.map(function(i) { return i.id; }), deferred: deferred.map(function(i) { return i.id; }) });
      if (!docket.remaining().length) return finish('done', { message: '案单已办完；' + deferred.map(function(i) { return i.id; }).join('、') + ' 收工闸拦满 ' + docket.limits.blocks + ' 次，已留案' });
      var text = '【收工闸】案单还有 ' + held.length + ' 件没结，还不能收工：\n' + docket.render(held) +
        '\n办完的就结案；这次办不了的留案并写明缘由。同一件拦到 ' + docket.limits.blocks + ' 次仍没结，就替你留案。';
      if (deferred.length) text += '\n已替你留案（拦满 ' + docket.limits.blocks + ' 次）：\n' + docket.render(deferred);
      conversation.messages.push({ role: 'user', text: text });
      return account(before, false);
    }

    // ─── 一轮拿到了回答 ───
    async function onAnswer(res, signal) {
      state.rounds++; state.waitStep = 0; state.empties = 0; state.truncations = 0; state.compactions = 0;
      addUsage(res.usage);
      var a = res.assistant;
      if (!Array.isArray(a.toolCalls)) a.toolCalls = [];
      conversation.messages.push(a);
      var before = docket.moves(), wrote = false;
      emit('answer', { round: state.rounds, calls: a.toolCalls.length, stop: res.stop });
      if (a.toolCalls.length) {
        var results = [];
        for (var i = 0; i < a.toolCalls.length; i++) {
          var call = a.toolCalls[i];
          // 玩家喊停：没办的这几条照样回一条，对话里的调用和回执才配得上，继续时模型看得见
          var r = signal.aborted ? notRun(call, '推演中途暂停，这一条没有执行；如仍需要，请重新调用') : await execute(call, signal);
          results.push(r.result);
          if (r.wrote) wrote = true;
        }
        conversation.messages.push({ role: 'tool', results: results });
        var stop = account(before, wrote);
        if (stop) return stop;
        return signal.aborted ? finish('aborted') : null;
      }
      if (res.protocolError) {
        // 文字协议的 <tool_calls> 块写坏了：不算想收工，回去让它重写
        conversation.messages.push({ role: 'user', text: '【调用的写法不对】' + res.protocolError + '，这一轮一个工具也没执行。请照系统词里的写法重写调用；不调工具就不要写这个块。' });
        return account(before, false);
      }
      return gateFinish(before);
    }

    // ─── 一轮没拿到能接进对话的回答（3.12） ───
    function paid(res) { state.rounds++; addUsage(res.usage); }
    async function wait(reason, ms, signal) {
      var delay = ms != null && Number(ms) > 0 ? Number(ms) : WAITS[Math.min(state.waitStep, WAITS.length - 1)];
      state.waitStep++; state.waits++;
      emit('wait', { reason: reason, ms: delay });
      await sleep(delay, signal);
      return null;
    }
    async function compactAndRetry(why) {
      if (typeof opts.compact !== 'function') return finish('context-full', { message: '上下文装不下了；压前情还没接上（推1c）' });
      if (state.compactions >= rules.compactTries) return finish('context-full', { message: '上下文装不下，压了 ' + state.compactions + ' 次还是装不下' });
      state.compactions++;
      var messages = null;
      try { messages = await opts.compact(copy(conversation), { reason: why, context: state.context }); }
      catch (e) { messages = null; }
      if (!Array.isArray(messages) || !messages.length) return finish('context-full', { message: '上下文装不下，压不下去' });
      conversation.messages = messages;
      emit('compact', { reason: why, messages: messages.length });
      return null;
    }
    async function onFailure(res, signal) {
      var e = res.error || {}, code = e.code, before = docket.moves();
      if (code === 'aborted' || signal.aborted) return finish('aborted');
      if (code === 'ai-text-truncated') {
        paid(res);
        if (e.contextFull) return compactAndRetry('truncated-context-full');
        // 半截的调用一个也没执行；已执行的回执照旧算数，这一轮重发（计）
        if (++state.truncations === 1) note('truncated', '【截断】上一轮的回答超出输出上限被截断，里面的工具调用一个也没执行。请少写些：一轮少调几个工具，话写短些。');
        return account(before, false);
      }
      if (code === 'ai-text-empty' || code === 'ai-text-reasoning-only') {
        paid(res);
        if (!docket.remaining().length) return finish('done');
        if (++state.empties === 1) note('empty', '【空回答】上一轮没说话也没调工具。案单还有没结的件，请接着办：调工具，或者说明为什么办不了。');
        return account(before, false);
      }
      if (code === 'ai-text-refused') {
        paid(res);
        var cur = docket.current();
        if (!cur) return finish('done');
        var r = docket.refuse(cur.id);
        emit('refused', { id: cur.id, count: r.count, deferred: r.deferred });
        if (r.deferred) note('refused', '【拒答】' + cur.id + '「' + cur.title + '」拒答 ' + r.count + ' 次，已留案，下次推演再办。接着办别的。');
        else note('refused', '【拒答】上一轮的回答被拒了。先把 ' + cur.id + '「' + cur.title + '」单独拿出来办：这一轮只办这一件，别的放后面。');
        return account(before, false);
      }
      if (code === 'tool-call-malformed') {
        paid(res);
        note('malformed', '【写法不对】上一轮的工具调用接口没认出来，一个也没执行。请照工具清单重写调用。');
        return account(before, false);
      }
      if (code === 'timeout' || code === 'broken' || code === 'response-invalid') {
        // 请求发出去了，可能已花了钱：计；等一等再发这一轮
        paid(res);
        var stop = account(before, false);
        return stop || wait(code, null, signal);
      }
      if (code === 'network' || code === 'queue-timeout' || code === 'retry-budget') return wait(code, null, signal); // 一个字没收到：不计，定时再探
      if (code === 'http') {
        var status = Number(e.status) || 0;
        if (status === 408 || status === 425 || status === 429 || status >= 500) return wait('http-' + status, e.retryAfterMs, signal); // 限流、对方出错：按对方给的时间等，不计
        return finish('http', { status: status, message: (str(e.message) || 'HTTP ' + status) + '。已办的保留，修好后可以继续。' });
      }
      if (code === 'context-length') return compactAndRetry('context-length');
      if (code === 'stale-world') return finish('stale-world', { message: '存档已换，这次推演停下' });
      if (code === 'config') return finish('config', { message: str(e.message) || 'API 未配置' });
      return finish('failed', { message: str(e.message) || '调用失败（' + str(code) + '）' });
    }

    async function go(goOpts) {
      if (running) throw new Error('裁判已在办');
      running = true;
      ctrl = new AbortController();
      var signal = ctrl.signal, parent = (goOpts && goOpts.signal) || opts.signal || null;
      var onParent = function() { if (!signal.aborted) ctrl.abort(parent.reason || 'parent-aborted'); };
      if (parent) { if (parent.aborted) onParent(); else parent.addEventListener('abort', onParent, { once: true }); }
      state.goStart = now();
      state.stopped = null;
      var call = typeof opts.call === 'function' ? opts.call : global.callAIConversation;
      try {
        if (typeof call !== 'function') return finish('config', { message: '多轮调法 callAIConversation 未加载' });
        while (true) {
          if (signal.aborted) return finish('aborted');
          var over = overLimit();
          if (over) return finish('limit', { limit: over, message: '到了设置里的上限（' + LIMIT_NAMES[over.kind] + ' ' + Math.round(over.used) + '/' + over.limit + '），这一轮已办完' });
          flushNotes();
          emit('request', { round: state.rounds + 1, messages: conversation.messages.length });
          var res;
          try { res = await call(conversation, Object.assign({ id: 'referee' }, opts.callOptions || {}, { signal: signal })); }
          catch (e) { res = { ok: false, error: { code: 'failed', message: str(e && e.message || e).slice(0, 200) } }; } // 多轮调法自己不抛；换进来的调法抛了就按调用失败停
          state.requests++;
          if (res && res.switched && res.transport === 'text') conversation.transport = 'text'; // 改走文字协议的，之后一直走文字（推1a）
          var stop = res && res.ok ? await onAnswer(res, signal) : await onFailure(res || { error: { code: 'failed' } }, signal);
          if (stop) return stop;
        }
      } finally {
        state.elapsed += now() - state.goStart;
        state.goStart = null;
        if (parent) parent.removeEventListener('abort', onParent);
        running = false;
        ctrl = null;
      }
    }

    return {
      go: go,
      stop: function(reason) { if (ctrl && !ctrl.signal.aborted) ctrl.abort(reason || 'player-stop'); },
      get running() { return running; },
      docket: docket,
      registry: registry,
      limits: limits,
      conversation: function() { return copy(conversation); },
      receipts: function() { return copy(receipts); },
      trace: function() { return trace.list(); },
      status: function() {
        return { rounds: state.rounds, requests: state.requests, noProgress: state.noProgress, idle: state.idle, waits: state.waits,
          usage: copy(state.usage), context: state.context, stopped: copy(state.stopped), docket: docket.summary(), transport: conversation.transport };
      }
    };
  }

  var STOP_TEXT = {
    done: '案单已办完',
    aborted: '已叫停；已办的保留，可以继续',
    limit: '到了设置里的上限，这一轮已办完',
    'context-full': '上下文装不下了',
    'stale-world': '存档已换，这次推演停下',
    config: 'API 未配置',
    http: '接口出错',
    failed: '调用失败'
  };

  Referee.RULES = Object.assign({}, RULES);
  Referee.WAITS = WAITS.slice();
  Referee.checkInput = checkInput;
  Referee.createRun = createRun;
})(typeof window !== 'undefined' ? window : globalThis);
