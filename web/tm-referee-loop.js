// tm-referee-loop.js — 裁判的循环（推演两分·推1b）
//
// 裁判是一条持续的对话（tuiyan-liangfen.md 3.3）。每一轮：
//   发：系统词 + 工具清单 + 整条对话（callAIConversation，推1a）
//   收：模型的话 + 若干工具调用
//   办：每个调用先查参数、过闸，再执行，出回执（TM.AgentKernel）；这一轮的回执合成一条消息接回对话。
//       工具拿到的 ctx.seen 是这条对话看过的：查的、调卷的记下给模型看了什么，写口照它先看后写（推2-4，3.7）
//   记：案单动没动、写落没落；该提醒的提醒（案单几轮没动、用量过七成九成）
//   这一轮没调工具就是想收工：案单的必办件全结了才收；没结完，收工闸把没结的列回去接着办
// 3.12 的停法都在这里：空回答、截断、超时断流、连不上、429/5xx、上下文超长、拒答、401～404、
// 无进展、玩家喊停、设置里的上限。
//
// 一定会停：花钱的每一轮，要么案单动了（结、未成、留案、增补、退回、拦、拒答，每件各有上限），
// 要么无进展加一（只查不写不结，到 8 轮留当前件），要么案单不动加一（写了但没结，到 24 轮留当前件），
// 要么回答没收全（超时、断流）加一：那不是模型没进展，不留案，原样重发；连着 8 次收不全就停下问玩家。
// 不花钱的等待（连不上、限流）可以很长，玩家随时能停。
//
// 用字怎么算：每一轮都把整段对话再发一遍。走了缓存的那部分接口只收约一成的钱，也只按一成算，不然办到十来轮就「用」掉几十万。
//
// 上下文（推1c，3.9）：发出去的话一字不改，后补的提醒记在 notes 里；每轮发之前估一估，到水位先折了结的件、
// 再压前情（tm-referee-context.js）；撞了「上下文超长」直接拼前情重发。
//
// 撤（推1d，3.12）：停下后玩家三选——继续是再 go()；就此收束是 wrapUp()，没结的留案；撤回整次是 undo()，照调用方给的
// 开工前快照（rollback）回到按键之前。办完、收束、撤回以后这次推演就了了，再 go() 不再调模型。
//
// 续（推1d，3.12）：给了 journal 就每一轮把模型的回答和回执写进推演日志（tm-referee-journal.js）。中途关了游戏，调用方读回
// 按键前的存档、照原样再开一次，带上 Journal.find 找回的那份（resume）：日志里的回答按原顺序再交给循环，不调模型，
// 工具照样重办（账照重办的落，不重复）；原来那次停过、又接着办了的，放的时候不停；放完了接着真办。重办的回执和上次
// 不一样的，以现在的为准，记一笔，接着办时告诉模型。压前情的时机跟着变了、对不上日志的，从那里起就真办。
// 子裁判的回答、回执由主裁判一并写进日志（回答标 sub），子裁判停下记一笔停在哪（end）。续办时主裁判只放自己的，
// 放到分办那一轮，开哪位就把它那份交给它照放；原来停在半路的（喊停、上限……不是哪次回答停的）照原样停（推1e）。
//
// 分办（推1e，3.10）：给了 delegate 就多一个分办工具，模型把几件交给子裁判（同一个循环，tm-referee-delegate.js）；
// 一轮里连着的几次分办算一批。子裁判也有这个工具（工具清单和主裁判一字不差），调了只回「不能再分」。
// 子裁判（sub）的回执编号带它的名字（s1.r3），用量算进这次推演的总数，上限照总数拦；几位并着办时一直拿着轮次
// （sub.turn），只在等模型回答时让出，动手的先后只看轮次。许了分办的主裁判拒答时，拒的那件交一位子裁判（j1……）
// 另开一条只有这一件的对话再办一次（3.12「拒答」）；没许分办的、子裁判自己拒答的，提示这一轮只办这一件。
//
// 进度（推1e，3.15）：progress() 报已结几件、共几件、正在办的；玩家本来不知道的件不露标题，写「诸方动向」。
// 主裁判每有一件事（子裁判的也算）就看一眼，变了才发 'progress'。
//
// 推1b～推1e 全用桩模型测，不接管线：游戏里还没有地方调它。
(function(global) {
  'use strict';
  global.TM = global.TM || {};
  var TM = global.TM;
  var Referee = TM.Referee = TM.Referee || {};

  // 〔初值〕无进展 8 轮留当前件；案单 3 轮没动提醒一次；案单不动（写了没结）到无进展的 3 倍留当前件；上下文超长连压 2 次不成就停；收工前置条件最多拦 2 次；连着 8 次没把回答收全就停
  var RULES = { noProgress: 8, idleRemind: 3, idleFactor: 3, compactTries: 2, finishBlocks: 2, drops: 8 };
  var CACHED = 0.1; // 走缓存的字按一成算
  // 等网络、等限流：逐次拉长，封顶一分钟〔初值〕；对方给了 Retry-After 照它等
  var WAITS = [2000, 5000, 10000, 20000, 30000, 60000];
  var WRITE_EFFECTS = { 'runtime-write': 1, 'draft-write': 1, 'memory-write': 1, 'project-stage': 1 };
  var USAGE_MARKS = [[0.9, '九成'], [0.7, '七成']];
  var LIMIT_NAMES = { calls: '调用', tokens: '用字', ms: '时长' };
  function amount(kind, n) { return kind === 'ms' ? Math.round(n / 6000) / 10 + ' 分钟' : kind === 'tokens' ? n >= 10000 ? Math.round(n / 1000) / 10 + ' 万字' : Math.round(n) + ' 字' : Math.round(n) + ' 次'; }
  function weighUsage(u) { return Math.round(u.input + u.output + u.cacheWrite + u.cacheRead * CACHED); }
  var GATEWAY_LATE = { 408: 1, 504: 1, 522: 1, 524: 1 };
  var PAUSED_TEXT = '推演中途暂停，这一条没有执行；如仍需要，请重新调用';
  var OTHERS = '诸方动向'; // 进度里玩家不知道的件都写这个
  var TYPE_NAMES = { string: '文字', number: '数', integer: '整数', boolean: '是非', object: '对象', array: '列表', null: '空', undefined: '空' };

  function str(v) { return v == null ? '' : String(v); }
  function copy(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function indexById(list) { var out = Object.create(null); (list || []).forEach(function(r) { if (r && r.id) out[r.id] = r; }); return out; }
  // 推演日志里子裁判的那几条，按名分开（去掉 sub 标记，交给那位照放）
  function bySub(list) {
    var out = Object.create(null);
    (list || []).forEach(function(e) { if (!e || !e.sub) return; var c = Object.assign({}, e); delete c.sub; (out[e.sub] = out[e.sub] || []).push(c); });
    return out;
  }
  function brief(t) { t = str(t).replace(/\s+/g, ' ').trim(); return t.length > 120 ? t.slice(0, 120) + '…' : t; }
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
      if (typeof v === 'number' && !isFinite(v)) return '「' + k + '」不是有限数'; // 模型写 1e999，解出来是 Infinity（3.7「数得是有限数」）
      if (p.type && !fits(p.type, v)) return '「' + k + '」应为' + (Array.isArray(p.type) ? p.type.map(function(t) { return TYPE_NAMES[t] || t; }).join('或') : (TYPE_NAMES[p.type] || p.type)) + '，收到的是' + (TYPE_NAMES[typeOf(v)] || typeOf(v));
      if (Array.isArray(p.enum) && p.enum.indexOf(v) < 0) return '「' + k + '」只能是：' + p.enum.join('、');
    }
    return '';
  }

  /**
   * 看过的（推2-4，3.7「先看后写」）：一条对话里，哪张回执给模型看过哪样东西的现值；每样只记最近一次。
   * 算看过要两条都占：是前几轮看到的（同一轮的调用是一起发出来的，发的时候还没看到这一轮的回执）；那张回执还在
   * 模型眼前（没折起、没压掉）。看到的和现值对不对得上，由写口比（tm-referee-writes.js）。
   * @param {function(string, number):boolean} visible  回执（编号、出在第几轮）还在不在模型眼前
   */
  function seenBook(visible) {
    var looked = Object.create(null);
    return {
      // 第 round 轮、回执 rid 的那次调用用的
      bind: function(rid, round) {
        return {
          // 回执给模型的现值 text；fact 可另带不可见实值签名。写口自己落了，从原先那一轮 since 算看过。
          saw: function(key, text, since, fact) {
            looked[str(key)] = { text: str(text), at: str(rid), atRound: round, round: since == null ? round : since };
            if (fact !== undefined) looked[str(key)].fact = fact;
          },
          // 没看过回 null；看过回那次看到的现值、回执、轮次，valid 是这次调用算不算看过
          get: function(key) {
            var e = looked[str(key)];
            if (!e) return null;
            var out = { text:e.text, at:e.at, round:e.round, valid:e.round < round && !!visible(e.at,e.atRound) };
            if (e.fact !== undefined) Object.defineProperty(out,'fact',{ value:e.fact });
            return out;
          }
        };
      }
    };
  }

  function defaultSleep(ms, signal) {
    return new Promise(function(resolve) {
      if (signal && signal.aborted) { resolve(); return; }
      var done = function() { clearTimeout(timer); if (signal) signal.removeEventListener('abort', done); resolve(); };
      var timer = setTimeout(done, Math.max(0, ms));
      if (signal) signal.addEventListener('abort', done, { once: true });
    });
  }

  // 只问一次的几处（各方动议、史官）：断流、超时、连不上、限流、对方出错，等一等再问，至多 tries 次；别的错照原样交回
  var SHAKY = { timeout: 1, broken: 1, network: 1, 'queue-timeout': 1, 'retry-budget': 1, 'response-invalid': 1 };
  async function steady(call, conv, options, o) {
    o = o || {};
    var signal = options && options.signal || null, sleep = typeof o.sleep === 'function' ? o.sleep : defaultSleep;
    for (var i = 0; ; i++) {
      var got = await call(conv, options), e = got && !got.ok && got.error || {}, status = Number(e.status) || 0;
      var again = SHAKY[e.code] || (e.code === 'http' && !e.quotaExhausted && (status === 408 || status === 425 || status === 429 || status >= 500));
      if (!again || i + 1 >= (o.tries || 3) || (signal && signal.aborted)) return got;
      await sleep(Number(e.retryAfterMs) > 0 ? Math.min(60000, Number(e.retryAfterMs)) : WAITS[Math.min(i, WAITS.length - 1)], signal);
      if (signal && signal.aborted) return got;
    }
  }

  // 压前情时逐字带上的原文：调用方给（玩家这段时日的令等）；没给就整条第一条消息逐字带上
  function keepSections(keep, first) {
    if (keep == null) return [{ title: '第一条消息（原文）', text: str(first) }];
    return (Array.isArray(keep) ? keep : [keep]).map(function(k) {
      return typeof k === 'string' ? { title: '玩家的令（原文）', text: k } : { title: str(k && k.title) || '原文', text: str(k && k.text) };
    }).filter(function(k) { return k.text.trim(); });
  }

  /**
   * 开一次裁判。go() 办到停为止；停下后再 go() 就是「继续」，从停的地方接着办。
   * @param {{system:string, firstMessage:string, keep?:string|Array<{title:string,text:string}>, tools:Array<object>,
   *          docket?:object, items?:Array<object>, call?:Function, callOptions?:object,
   *          limits?:{calls?:number,tokens?:number,ms?:number}, rules?:object,
   *          context?:{window?:number, reserve?:number, compactAt?:number, foldTarget?:number, keepRounds?:number, summaryChars?:number},
   *          compact?:false, gate?:Function, sleep?:Function, now?:Function, onEvent?:Function, meta?:object,
   *          rollback?:Function, journal?:{store?:object, fingerprint:string, world:string}, resume?:object,
   *          delegate?:true|{rules?:Function, limit?:number}, sub?:object}} opts
   *   keep：压前情时逐字留着的原文（玩家的令）；context.window 是上下文窗口（token），缺省照设置里的模型窗口；
   *   context.reserve 是留给回答的（缺省照这次调用的输出上限）；compact:false 关掉压前情（装不下就停）。
   *   rollback：撤回整次用，回到按键之前（开工前快照由调用方拍，现有回合事务、Agent 模式的快照回滚照用）；回 false 或抛错算没撤成。
   *   journal：写推演日志（世界指纹、世界由调用方算）；resume：续办，Journal.find 找回的那份，其余照原来那次原样给。
   *   delegate：许分办（3.10）；rules(件) 回这几件要用的规矩包，接在子裁判的第一条消息里；limit 是并着办至多几位
   *   （玩家的「回合并发档位」、安卓护栏在先，tm-referee-delegate.js 的 concurrency）。sub 是分办开子裁判时内部用的。
   */
  function createRun(opts) {
    opts = opts || {};
    var kernel = TM.AgentKernel;
    if (!kernel || typeof kernel.createRegistry !== 'function') throw new Error('TM.AgentKernel 未加载');
    var Context = Referee.Context;
    if (!Context || typeof Context.compact !== 'function') throw new Error('TM.Referee.Context 未加载');
    if (!str(opts.firstMessage).trim()) throw new Error('裁判缺第一条消息');
    var rules = Object.assign({}, RULES, opts.rules || {});
    var ctxRules = Object.assign({}, Context.RULES, opts.context || {});
    var keep = keepSections(opts.keep, opts.firstMessage);
    // 输入预算 = 窗口 − 留给回答的；窗口缺省照设置里的模型窗口（K 按 1024 算），认不出就不主动压，只靠「上下文超长」兜底
    var callOpts = opts.callOptions || {};
    var ctxWindow = ctxRules.window != null ? Number(ctxRules.window) : 0;
    if (ctxRules.window == null && typeof global.getModelContextSizeK === 'function') {
      try { ctxWindow = Number(global.getModelContextSizeK(callOpts.tier || 'primary')) * 1024; } catch (_) { ctxWindow = 0; }
    }
    var reserve = ctxRules.reserve != null ? Number(ctxRules.reserve) : (Number(callOpts.maxTokens) || (TM.AIConversation && TM.AIConversation.DEFAULT_MAX_TOKENS) || 8192);
    var budget = ctxWindow > 0 ? Math.max(Math.floor(ctxWindow / 2), ctxWindow - Math.max(0, reserve || 0)) : 0;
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
    // 分办（推1e）：主裁判许了才有；子裁判的工具清单和主裁判一字不差（前缀缓存吃得上），调了只回「不能再分」
    var sub = opts.sub || null, Delegate = Referee.Delegate, turn = sub && sub.turn || null;
    var delegation = !sub && opts.delegate ? true : false;
    if (delegation || sub) {
      if (!Delegate || typeof Delegate.runAll !== 'function') throw new Error('TM.Referee.Delegate 未加载');
      if (handlers[Delegate.NAME]) throw new Error('工具名和分办重了：' + Delegate.NAME);
      specs.push(Object.assign({}, Delegate.SPEC));
      handlers[Delegate.NAME] = function() { return { ok: false, reason: sub ? '子裁判不能再分：分给你的件你自己办' : '分办没有办成' }; };
    }
    var rPrefix = sub ? str(sub.name) + '.r' : 'r'; // 回执编号：子裁判的带它的名字，同一次推演里不重名
    var subs = []; // 这次推演开过的子裁判（总用量算它们）
    var registry = kernel.createRegistry(specs, { defaults: { pack: 'referee' } });
    var trace = kernel.createTrace(Object.assign({ surface: 'referee' }, opts.meta || {}));
    var sleep = typeof opts.sleep === 'function' ? opts.sleep : defaultSleep;
    var now = typeof opts.now === 'function' ? opts.now : function() { return Date.now(); };
    var conversation = { system: str(opts.system), tools: registry.defs(), transport: 'native', messages: [{ role: 'user', text: str(opts.firstMessage) }] };
    var receipts = [];
    // 推演日志与续办（3.12「续」）：entries 是这次推演模型的每次回答（照日志放的、真调的），按先后；replay 是还没放完的日志
    var Journal = Referee.Journal;
    if ((opts.journal || opts.resume) && !(Journal && typeof Journal.writer === 'function')) throw new Error('TM.Referee.Journal 未加载');
    if (opts.resume && !Array.isArray(opts.resume.entries)) throw new Error('续办的日志不对');
    var journal = opts.journal ? Journal.writer(opts.journal) : null;
    var intakeGuard = Referee.Intake && Referee.Intake.replayGuard(docket);
    if (intakeGuard && (delegation || sub)) throw new Error('本次试验案单不支持分办');
    var entries = [];
    // 主裁判的日志里也有子裁判的（标了 sub）：主裁判只放自己的；子裁判的按名留着（subs），放到分办那一轮交给开的那位
    var mine = opts.resume ? opts.resume.entries.filter(function(e) { return !e.sub; }) : [];
    var replay = opts.resume ? {
      queue: mine, total: mine.length, used: 0, ended: false, diverged: false, diffs: [],
      was: indexById(opts.resume.receipts), clock: null, liveAt: null, elapsed: Number(opts.resume.elapsed) || 0,
      subs: bySub(opts.resume.entries),
      wrappedStop: (!sub && opts.resume.stop && opts.resume.stop.reason === 'wrapped') ? copy(opts.resume.stop) : null
    } : null;
    var startedAt = (opts.resume && Number(opts.resume.at)) || Date.now();
    var state = {
      rounds: 0, requests: 0, receiptSeq: 0, noProgress: 0, idle: 0, empties: 0, truncations: 0, drops: 0,
      compactions: 0, waitStep: 0, waits: 0, finishBlocks: 0, elapsed: 0, notes: [], marks: {}, stopped: null,
      usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, context: 0,
      // 上下文（推1c）：calib 把估的分量折成接口报的 token；budget 撞过「上下文超长」会往下降；
      // summaries 是压前情时请模型写摘要的次数（花钱，算进调用上限）；recaps 是压过几次
      budget: budget, calib: 0, summaries: 0, recaps: 0, lastCompact: null,
      fromLog: false, // 这一轮的回答是照推演日志放的（续办），不是真调的
      // 拒答单办（推1e）：retry 是拒了、还没开的那位（{ name, id }），下一轮开头开；retrySeq 给它们编号（j1、j2……）
      retry: null, retrySeq: 0,
      progress: '' // 上回报的进度（推1e）：变了才再报
    };
    // 先看后写（推2-4）：这条对话看过的。这一轮出的回执还没接进对话，算在眼前；之前的要还在对话里、没折起（压掉的不在了）
    var seen = seenBook(function(rid, round) {
      if (round === state.rounds) return true;
      return conversation.messages.some(function(m) {
        return m && m.role === 'tool' && (m.results || []).some(function(r) { return r && r.receipt === rid && !r.folded; });
      });
    });
    var running = false, ctrl = null, closed = null; // closed：办完、就此收束、撤回了的那次停（这次推演已了）

    function emit(type, data) {
      var e = trace.add(type, data || {});
      if (typeof opts.onEvent === 'function') { try { opts.onEvent({ type: type, data: copy(data || {}), seq: e.seq }); } catch (_) { /* 进度回调出错不碍推演 */ } }
      // 案单一动总跟着一件事（回执、收工闸、拒答、留案、停；子裁判的也转到主裁判这里）：主裁判每件事后看一眼进度，变了才报
      if (!sub && type !== 'progress') {
        var p = progress();
        if (p.text !== state.progress) { state.progress = p.text; emit('progress', p); }
      }
    }
    // 进度（3.15）：已结几件（有了着落的都算：已结、未成、留案）、共几件，正在办的（调卷开着、还没结的）。只露玩家本来就知道的件的
    // 标题，别的合成一条「诸方动向」，免得剧透别人的暗事。子裁判动的件记在主案单上，一并算
    function progress() {
      var items = docket.items(), settled = 0, doing = [], others = false;
      items.forEach(function(i) {
        if (i.status === 'active') {
          if (i.known) {
            var pubTitle = str(i.publicTitle) || '前期留案';
            doing.push(pubTitle);
          } else {
            others = true;
          }
        } else if (i.status !== 'open') {
          settled++;
        }
      });
      if (others) doing.push(OTHERS);
      return { settled: settled, total: items.length, doing: doing, text: '已结 ' + settled + '/' + items.length + ' 件' + (doing.length ? '；正在办：' + doing.join('、') : '') };
    }
    function note(kind, text) { state.notes.push(text); emit('note', { kind: kind }); }
    // 攒下的提醒附在这次要发的最后一条消息后面（工具回执那条或玩家那条），不另起一条同角色的消息。
    // 记在 notes 里不拼进原话：那条可能已经发过（上一轮空回答、截断），发过的一字不改，前缀缓存才吃得上（3.9）
    function flushNotes() {
      if (!state.notes.length) return;
      var text = state.notes.join('\n\n');
      state.notes = [];
      var last = conversation.messages[conversation.messages.length - 1];
      if (last && (last.role === 'tool' || last.role === 'user')) (last.notes = Array.isArray(last.notes) ? last.notes : []).push(text);
      else conversation.messages.push({ role: 'user', text: text });
    }
    // 这回真走的钟（连同这回前几次 go 的）
    function sessionMs() { return state.elapsed + (state.goStart != null ? now() - state.goStart : 0); }
    // 续办：放日志时按那一轮当时的时长算（用量提醒落在同一轮）。日志里最后一条放完了（liveAt：那一刻这回的钟），往后的是真办
    // （主裁判最后放的那轮开的子裁判接着真办，或者主裁判自己接着发）：接着上次存下的时长、加上那以后真走的。收了日志照真走的钟接着算
    function activeMs() {
      if (replay && replay.liveAt != null) return replay.elapsed + (sessionMs() - replay.liveAt);
      return replay && replay.clock != null ? replay.clock : sessionMs();
    }
    function ownUsed(kind) { return kind === 'calls' ? state.rounds + state.summaries : kind === 'tokens' ? weighUsage(state.usage) : activeMs(); }
    // 这次推演的总用量：子裁判照主裁判的总数拦；主裁判的总数算上开过的子裁判（时长照主裁判的钟）。
    // 子裁判放日志时，时长照它那一轮记下的（用量提醒落在同一轮）
    function used(kind) {
      if (sub) return kind === 'ms' && replay && replay.clock != null ? replay.clock : sub.used(kind);
      if (kind === 'ms') return activeMs();
      return subs.reduce(function(n, r) { return n + r.meter()[kind]; }, ownUsed(kind));
    }
    function overLimit() {
      var kinds = ['calls', 'tokens', 'ms'];
      for (var i = 0; i < kinds.length; i++) {
        var k = kinds[i], cap = Number(limits[k]);
        if (isFinite(cap) && cap >= 0 && used(k) >= cap) return { kind: k, used: used(k), limit: cap };
      }
      return null;
    }
    function limitStop(over) { return finish('limit', { limit: over, message: '到了设置里的上限（' + LIMIT_NAMES[over.kind] + ' ' + amount(over.kind, over.used) + '，上限 ' + amount(over.kind, over.limit) + '），这一轮已办完' }); }
    function usageNotes() {
      Object.keys(LIMIT_NAMES).forEach(function(k) {
        var cap = Number(limits[k]);
        if (!isFinite(cap) || cap <= 0) return;
        var frac = used(k) / cap;
        for (var i = 0; i < USAGE_MARKS.length; i++) {
          var mark = USAGE_MARKS[i];
          if (frac >= mark[0] && frac < 1 && !state.marks[k + mark[0]]) {
            USAGE_MARKS.forEach(function(m) { if (m[0] <= mark[0]) state.marks[k + m[0]] = true; });
            note('usage', '【用量】' + LIMIT_NAMES[k] + '已过' + mark[1] + '（' + amount(k, used(k)) + '，上限 ' + amount(k, cap) + '），到了上限这一轮办完就停。先办要紧的件；办不完的留案并写明缘由。');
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

    function report(stop) {
      return { stop: copy(stop), rounds: state.rounds, requests: state.requests, usage: copy(state.usage), docket: docket.summary(), receipts: receipts.length,
        total: { calls: used('calls'), tokens: used('tokens') }, subs: subs.length };
    }
    function finish(reason, extra) {
      extra = extra || {};
      if (reason === 'done') docket.finishOptional();
      var stop = { reason: reason, message: str(extra.message) || STOP_TEXT[reason] || '已停', round: state.rounds };
      if (extra.status) stop.status = extra.status;
      if (extra.limit) stop.limit = extra.limit;
      state.stopped = stop;
      if (FINAL[reason]) closed = stop;
      emit('stop', stop);
      // 了了的清掉日志（没有可续的了）；若调用方要求等成史落盘后再清（deferJournalClear），
      // 仅 undone 立刻清，done/wrapped 保留到正式提交后再由外层清；别的停法留着，关了游戏重开还能续
      if (journal) {
        var clearNow = FINAL[reason] && (reason === 'undone' || opts.deferJournalClear !== true);
        if (clearNow) journal.clear();
        else if (!(state.fromLog && !FINAL[reason] && !sub)) jsave();
      }
      // 子裁判停了就不再办：日志里记一笔停在哪，续办时照原样停；没放完的日志不放了
      if (sub) {
        entries.push({ end: { reason: reason, message: stop.message } });
        if (replay) replay.queue = [];
        jsave();
      }
      return report(stop);
    }

    // ─── 办：一个调用 → 一条回执 ───
    function receiptText(rec, raw, tag) {
      var body = str(raw && (raw.text != null ? raw.text : raw.content));
      if (!rec.ok && rec.reason && body.indexOf(rec.reason) < 0) body = rec.reason + (body ? '\n' + body : '');
      return '【回执 ' + rec.id + (tag ? '·' + tag : '') + '】' + body;
    }
    // 记一张回执。extra：tag（已落/未变/未落/未办）、write（是不是写口）、matters（办的是哪几件，折叠和前情按它归）
    function keepReceipt(rec, call, content, extra) {
      var row = Object.assign({}, rec, { round: state.rounds, call: { id: call.id, name: call.name, input: copy(call.input) }, content: content }, extra);
      receipts.push(row);
      if (state.fromLog) compareReceipt(row);
      emit('receipt', { id: rec.id, tool: rec.tool, ok: rec.ok, changed: rec.changed, attempted: rec.attempted });
      // receipt：对话里这条结果是哪张回执（压前情以后轮次重排，调用编号可能重名，按回执编号找才稳）
      return { id: call.id, name: call.name, content: content, isError: !rec.ok, receipt: rec.id };
    }
    // 这张回执办的是哪件：工具自己说了（raw.matter / raw.matters）就照它；没说就看这次动了案单上哪几件；
    // 都没有就算调卷开着的那件；再没有就不归哪件（通盘查的），折叠不动它，压前情时随旧对话压掉
    function mattersOf(raw, movesBefore) {
      var ids = [];
      function add(id) { id = str(id); if (id && docket.get(id) && ids.indexOf(id) < 0) ids.push(id); }
      var named = raw && (raw.matters != null ? raw.matters : raw.matter);
      if (named != null) (Array.isArray(named) ? named : [named]).forEach(add);
      else {
        docket.log().slice(movesBefore).forEach(function(e) { add(e.id); });
        if (!ids.length) { var open = docket.active(); if (open) add(open.id); }
      }
      return ids;
    }
    function notRun(call, reason, paused, rid) {
      var spec = registry.get(call.name);
      var rec = kernel.makeReceipt(spec || { name: call.name }, { ok: false, reason: reason }, { id: rid || rPrefix + (++state.receiptSeq), attempted: false, provenance: 'referee' });
      var extra = { tag: '未办', write: !!(spec && WRITE_EFFECTS[spec.effect]), matters: mattersOf(null, docket.moves()) };
      if (paused) extra.paused = true; // 玩家喊停没办的：续办放到这里照样不办
      return { result: keepReceipt(rec, call, receiptText(rec, null, '未办'), extra), wrote: false };
    }
    async function execute(call, signal) {
      var spec = registry.get(call.name);
      if (call.invalid === 'unknown-tool' || !spec || !handlers[call.name]) return notRun(call, '没有这个工具「' + call.name + '」。可用的工具：' + registry.names().join('、'));
      if (call.invalid === 'bad-input') return notRun(call, '参数不是 JSON 对象，没有执行');
      var bad = checkInput(spec.parameters, call.input || {});
      if (bad) return notRun(call, '参数不对：' + bad + '，没有执行');
      var rid = rPrefix + (state.receiptSeq + 1);
      var ctx = {
        docket: docket,
        round: state.rounds,
        callId: call.id,
        receiptId: rid,
        signal: signal,
        seen: seen.bind(rid, state.rounds),
        sub: sub ? str(sub.name) : '',
        isReplay: !!state.fromLog,
        replayWas: state.fromLog && replay && replay.was ? copy(replay.was[rid] || null) : null,
        receipts: function() { return copy(receipts); }
      };
      if (typeof opts.gate === 'function') {
        var blocked = opts.gate(copy(call), spec, ctx); // 给副本：闸只看不改，对话里的调用原样留着
        if (blocked) return notRun(call, typeof blocked === 'string' ? blocked : str(blocked.reason) || '闸没让过');
      }
      state.receiptSeq++;
      var movesBefore = docket.moves(), raw;
      try { raw = await handlers[call.name](copy(call.input || {}), ctx); }
      catch (e) { raw = { ok: false, reason: '执行出错：' + str(e && e.message || e).slice(0, 200) }; }
      if (!raw || typeof raw !== 'object') raw = { ok: raw !== false, text: raw == null ? '' : str(raw) };
      if (raw.ok === undefined) raw.ok = !raw.error && !raw.reason;
      var meta = { id: rid, provenance: 'referee' };
      if (raw.paths) meta.paths = raw.paths;
      var rec = kernel.makeReceipt(spec, raw, meta);
      var write = !!WRITE_EFFECTS[spec.effect];
      var tag = !rec.ok ? '未落' : write ? (rec.changed ? '已落' : '未变') : '';
      var extra = { tag: tag, write: write, matters: mattersOf(raw, movesBefore) };
      // 只接专用工具实际签出的缺口单，不照抄工具或模型自称的元数据。
      if (!rec.ok && spec.name === 'reportGap' && Referee.Intake) {
        var gap = Referee.Intake.gap(raw);
        if (gap && gap.receipt === rid) extra.gap = gap;
      }
      // 仅允许内置控制工具附带紧凑平面重放元数据（供日志续办核对稳定目标版本，不依赖回执文本正则解析）
      if (rec.ok && spec.effect === 'control' && raw.replayMeta && typeof raw.replayMeta === 'object' && !Array.isArray(raw.replayMeta)) {
        var cleanMeta = Object.create(null);
        var mKeys = Object.keys(raw.replayMeta).slice(0, 16);
        var mCount = 0;
        for (var mk = 0; mk < mKeys.length; mk++) {
          var keyName = str(mKeys[mk]);
          var val = raw.replayMeta[mKeys[mk]];
          if (!keyName || keyName === '__proto__' || keyName === 'constructor' || keyName === 'prototype') continue;
          if (typeof val === 'string') { cleanMeta[keyName] = val.slice(0, 200); mCount++; }
          else if (typeof val === 'number' && isFinite(val)) { cleanMeta[keyName] = val; mCount++; }
          else if (typeof val === 'boolean') { cleanMeta[keyName] = val; mCount++; }
        }
        if (mCount > 0) extra.replayMeta = cleanMeta;
      }
      return { result: keepReceipt(rec, call, receiptText(rec, raw, tag), extra), wrote: write && rec.ok && rec.changed };
    }

    // 玩家喊停没办的；续办放到原来喊停没办的那几条，照样不办
    function pausedAt(rid, signal) { return signal.aborted || !!(state.fromLog && (replay.was[rid] || {}).paused); }
    // ─── 分办（推1e，3.10）：一批先按调用先后排好回执编号、查参数，能分的交给子裁判，回执照调用先后记 ───
    async function delegateBatch(calls, signal) {
      var spec = registry.get(Delegate.NAME), taken = Object.create(null), jobs = [];
      var plan = calls.map(function(call) {
        var seq = ++state.receiptSeq, rid = rPrefix + seq;
        if (pausedAt(rid, signal)) return { call: call, rid: rid, bad: PAUSED_TEXT, paused: true };
        var bad = call.invalid === 'bad-input' ? '参数不是 JSON 对象，没有执行' : checkInput(spec.parameters, call.input || {});
        if (bad) bad = '参数不对：' + bad + '，没有执行';
        if (!bad && typeof opts.gate === 'function') {
          var blocked = opts.gate(copy(call), spec, { docket: docket, round: state.rounds, callId: call.id, receiptId: rid, signal: signal });
          if (blocked) bad = typeof blocked === 'string' ? blocked : str(blocked.reason) || '闸没让过';
        }
        if (!bad) bad = Delegate.check(call.input, docket, taken);
        if (bad) return { call: call, rid: rid, bad: bad };
        // 子裁判照分办那张回执的编号起名（r7 分出去的叫 s7）：续办时喊停没开的照样不开，后面几位的名字也对得上日志
        var job = { call: call, rid: rid, receipt: rid, name: 's' + seq, ids: call.input.items.map(function(id) { return str(id).trim(); }), brief: str(call.input.brief), rules: (Array.isArray(call.input.rules) ? call.input.rules : []).map(str) };
        job.resume = resumeFor(job.name);
        job.ids.forEach(function(id) { taken[id] = job.name; });
        jobs.push(job);
        return job;
      });
      if (jobs.length) await Delegate.runAll(delegateHost, jobs, signal);
      return plan.map(function(p) {
        if (p.bad || p.paused) return notRun(p.call, p.bad || PAUSED_TEXT, p.paused, p.rid);
        var o = p.outcome;
        var rec = kernel.makeReceipt(spec, { ok: o.ok, changed: o.wrote, text: o.text }, { id: p.rid, provenance: 'referee', calls: o.calls, tokens: o.tokens });
        return { result: keepReceipt(rec, p.call, receiptText(rec, { text: o.text }, ''), { tag: '', write: false, matters: o.matters, sub: p.name }), wrote: o.wrote };
      });
    }
    // 拒答单办（3.12「拒答」）：主裁判的回答被拒了，拒的那件另开一条只有这一件的对话，交给一位子裁判再办一次，名字照拒的先后
    // （j1、j2……，不占回执编号）；它交回的接在下一轮发的最后一条后面。喊停在开它之前的（每轮开头先查喊停），它留着，
    // 接着办时再开；新开的要花钱，到了上限就停着，调高了再开。日志里有它那份的（续办）是旧账，照放，不按上限拦（日志里没它那份的，
    // 主裁判的日志也已放完：原来那次开过它才会有主裁判后面的日志）
    async function retryAlone(signal) {
      var r = state.retry, item = docket.get(r.id);
      var job = { name: r.name, ids: [r.id], receipt: null, resume: resumeFor(r.name),
        brief: '这件在主裁判那里办的时候回答被拒了，单独交给你另起一条对话再办一次。' };
      if (!job.resume) { var over = overLimit(); if (over) return limitStop(over); }
      await Delegate.runAll(delegateHost, [job], signal);
      state.retry = null;
      note('refused', '【拒答】上一轮的回答被拒了，没办成。已把 ' + r.id + '「' + item.title + '」单独拿出来，另开一条只有这一件的对话，交给子裁判 ' +
        r.name + ' 办；它交回的：\n' + job.outcome.text);
      return null;
    }
    // 续办：日志里有这位的（主裁判照日志放到分办这一轮开的），交给它照放它自己的那份；放完了的日志开的都是新编号，对不上名。
    // 真开了（track）才从 replay.subs 拿走：排着没开的那位的那份还算没放，这时不写日志（一位一位办时，前一位放完了、
    // 后一位还排着，写了就缺后一位那份）
    function resumeFor(name) {
      if (!replay || !replay.subs[name]) return null;
      return { entries: replay.subs[name], receipts: opts.resume.receipts };
    }
    var delegateHost = delegation ? {
      docket: docket, keep: keep, opts: opts, callOptions: callOpts, limits: limits, used: used, emit: emit, save: jsave,
      track: function(run) { subs.push(run); if (replay) delete replay.subs[run.name]; }
    } : null;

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
      if (!docket.remaining().length) {
        if (!sub && typeof opts.beforeFinish === 'function') {
          var check = opts.beforeFinish({ docket: docket, round: state.rounds, receipts: copy(receipts), blocks: state.finishBlocks });
          if (check && check.ok === false) {
            var maxBlocks = Number.isInteger(rules.finishBlocks) && rules.finishBlocks >= 0 ? rules.finishBlocks : 2;
            if (state.finishBlocks < maxBlocks) {
              state.finishBlocks++;
              emit('finish-gate', { blocks: state.finishBlocks, reason: str(check.reason || 'closing-required') });
              conversation.messages.push({ role: 'user', text: str(check.message) || '【收工闸】尚未满足收工条件，请补齐后再收工。' });
              usageNotes();
              return null;
            }
            emit('finish-gate-bypass', { blocks: state.finishBlocks, reason: str(check.reason || 'closing-required') });
            return finish('done', { message: str(check.bypassMessage || '案单已办完；收工前置提醒已达上限，按兜底收工') });
          }
        }
        return finish('done');
      }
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
      state.rounds++; state.waitStep = 0; state.empties = 0; state.truncations = 0; state.compactions = 0; state.drops = 0;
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
          // 玩家喊停：没办的这几条照样回一条，对话里的调用和回执才配得上，继续时模型看得见。续办放到原来喊停没办的那几条，照样不办
          if (delegation && call.name === Delegate.NAME) {
            // 连着的几次分办算一批（推1e）：回执照调用先后记
            var batch = [call];
            while (i + 1 < a.toolCalls.length && a.toolCalls[i + 1].name === Delegate.NAME) batch.push(a.toolCalls[++i]);
            (await delegateBatch(batch, signal)).forEach(function(r) { results.push(r.result); if (r.wrote) wrote = true; });
            continue;
          }
          var paused = pausedAt(rPrefix + (state.receiptSeq + 1), signal);
          var r = paused ? notRun(call, PAUSED_TEXT, true) : await execute(call, signal);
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
      if (!state.fromLog) await sleep(delay, signal); // 放日志时不等：那次已经等过了
      return null;
    }
    // ─── 上下文（3.9）：估、折、压 ───
    function callFn() { return typeof opts.call === 'function' ? opts.call : global.callAIConversation; }
    // 轮次给调法一个一直往上数的：压过前情以后对话里模型的话变少，按条数数会编出重复的调用编号
    // purpose：round 是办案的一轮，summary 是压前情写摘要。续办时先照日志放，用途对不上就不放了，从这里接着真办；
    // 日志放完了还没收的（末一条是写摘要，这一轮接着真办）也先收了再发
    async function callModel(conv, signal, purpose) {
      var req = state.requests + 1, res, how = Object.assign({ id: 'referee' }, callOpts);
      state.fromLog = false;
      var intakeProof = intakeGuard && (journal || replay) ? await intakeGuard() : '';
      // 现场新轮、压前情的摘要、接续三条路同闸。守住下一次发送，不声称可以撤回已发内容。
      if (intakeGuard && !intakeGuard.visible()) throw new Error('原始案单或可见证据已变，不能续办；请从原快照重新核案');
      if (replay && !replay.ended) {
        var first = replay.queue[0];
        // 先核对再取日志中的回答。原案改密、撤权、已办或案单更换时，不放旧正文也不另调模型。
        if (first && (intakeGuard || first.intakeProof != null) && (!intakeProof || first.intakeProof !== intakeProof))
          throw new Error('原始案单或可见证据已变，不能续办；请从原快照重新核案');
        var next = replay.queue[0];
        if (next && next.purpose === purpose) {
          replay.queue.shift(); replay.used++;
          state.fromLog = true;
          state.requests = Math.max(state.requests, Number(next.req) - 1); // 编号接着原来的：接着真办时，没有原生编号的调用编号不重名
          if (next.ms != null) replay.clock = Number(next.ms) || 0;
          if (!replay.queue.length) replay.liveAt = sessionMs();
          entries.push(copy(next));
          var answer = copy(next.res), AC = TM.AIConversation;
          // 放的这一轮也进回合录制：续办的那一回合照录制重放，没有日志也原样复现。子裁判放的也照样让轮次，轮次和原来一样
          return away(function() { return AC && typeof AC.recorded === 'function' ? AC.recorded(conv, how, function() { return Promise.resolve(answer); }) : answer; });
        }
        endReplay(!!next);
        if (conv === conversation) flushNotes(); // 这次发的就是对话本身：续办的提醒接在最后一条后面（写摘要发的是副本，提醒等下一轮）
      }
      try { res = await away(function() { return callFn()(conv, Object.assign(how, { signal: signal, round: req })); }); }
      catch (e) { res = { ok: false, error: { code: 'failed', message: str(e && e.message || e).slice(0, 200) } }; } // 多轮调法自己不抛；换进来的调法抛了就按调用失败停
      // 玩家喊停、没回来的那次不进日志：续办时不再停在那儿。回来了的照记（回答先到、喊停在后，也是花了钱的一轮；
      // 喊停时没办的那几条，续办时照回执的「未办」不办）
      if (!(res && res.error && res.error.code === 'aborted')) {
        var entry = { req: req, purpose: purpose, ms: Math.round(used('ms')), res: copy(res) };
        if (intakeGuard) entry.intakeProof = intakeProof;
        entries.push(entry); // 时长记这次推演的总数，子裁判的也是
        await jsave();
      }
      return res;
    }
    // 子裁判并着办（3.10「并行」）：等模型回答时让出轮次，回答到了等轮到再往下办；主裁判不排轮次
    function away(wait) { return turn ? awayTurn(wait) : wait(); }
    async function awayTurn(wait) {
      turn.pass();
      try { return await wait(); } finally { await turn.take(); }
    }
    function replaying() { return !!(replay && replay.queue.length); }
    // 日志放完了（或对不上了）：往后真办。时长接着上次的算；重办的回执和上次不一样的，接着办时告诉模型以现在的为准
    function endReplay(diverged) {
      // 放日志那段是旧账，时长不再算一遍：接着上次存下的；日志放完以后真办过的（子裁判、写摘要后的一轮）照真走的加上
      var dropped = replay.queue.length, at = replay.liveAt != null ? activeMs() : replay.elapsed;
      replay.queue = []; replay.ended = true; replay.diverged = !!diverged; replay.clock = null; replay.liveAt = null;
      replay.subs = Object.create(null); // 日志里没开到的子裁判那份不放了：往后开的都真办
      state.elapsed = at;
      if (state.goStart != null) state.goStart = now();
      emit('resume', { used: replay.used, total: replay.total, dropped: dropped, diverged: !!diverged, diffs: replay.diffs.map(function(d) { return d.id; }) });
      if (replay.diffs.length) {
        note('resume', '【续办】这次推演中途断过，已照日志把办过的重办了一遍。下面这几张回执和上次不一样，以现在的为准：\n' +
          replay.diffs.map(function(d) { return '- ' + d.id + '（' + d.tool + '）上次：' + d.was + '；这次：' + d.now; }).join('\n'));
      }
    }
    // 照日志重办出的回执和上次记下的比：不一样的记一笔。上次办到一半断了、没来得及记的不算
    function compareReceipt(row) {
      var was = replay.was[row.id];
      if (!was || (was.tool === row.tool && was.ok === row.ok && was.changed === row.changed && was.attempted === row.attempted && was.content === row.content)) return;
      var body = function(t) { return brief(str(t).replace(/^【回执[^】]*】/, '')); }; // 只留正文：抬头的编号两边一样
      replay.diffs.push({ id: row.id, tool: row.tool, was: intakeGuard ? '旧回执不再展示' : body(was.content), now: body(row.content) });
      emit('resume-diff', { id: row.id, tool: row.tool });
    }
    // 写日志：只存回答和回执（不存系统词、玩家的令、工具清单）。子裁判的由主裁判一并写：回答标 sub，回执编号本就带它的名字。
    // 主裁判或哪位子裁判还在放日志、日志里还有没开到的子裁判时不写，免得拿半截盖了存着的整份
    function jsave() {
      if (sub) return typeof sub.save === 'function' ? sub.save() : Promise.resolve();
      if (!journal || replaying() || subsReplaying()) return Promise.resolve();
      var all = entries.slice(), rows = receipts.map(slim);
      subs.forEach(function(r) {
        var log = r.logged();
        log.entries.forEach(function(e) { all.push(Object.assign({ sub: r.name }, e)); });
        log.receipts.forEach(function(x) { rows.push(slim(x)); });
      });
      return journal.save({ at: startedAt, entries: all, elapsed: Math.round(activeMs()), docket: docket.summary(), stop: state.stopped, receipts: rows });
    }
    function slim(r) {
      var row = { id: r.id, tool: r.tool, ok: r.ok, changed: r.changed, attempted: r.attempted, paused: !!r.paused, content: r.content };
      if (r.gap) row.gap = copy(r.gap);
      if (r.replayMeta) row.replayMeta = copy(r.replayMeta);
      return row;
    }
    function subsReplaying() {
      return !!(replay && Object.keys(replay.subs).length) || subs.some(function(r) { return r.logged().pending > 0; });
    }
    // 子裁判续办：日志里它原来停在这儿（喊停、上限这些不是哪次回答停的），照原样停
    function loggedEnd() {
      var next = replaying() ? replay.queue[0] : null;
      if (!next || !next.end) return null;
      replay.queue.shift(); replay.used++;
      return finish(str(next.end.reason), { message: next.end.message });
    }
    function weighOf(messages) { return Context.weigh({ system: conversation.system, tools: conversation.tools, messages: messages }) * (state.calib || 1); }
    function estimate() { return weighOf(conversation.messages); }
    // 接口报了这次请求实占多少（usage.context），就拿它校准：估的分量 × calib ≈ 实数
    function calibrate(res, sent) {
      var real = res && res.usage ? Number(res.usage.context) : 0;
      if (real > 0 && sent > 0) state.calib = real / sent;
    }
    function rowsIndex() { var rows = {}; receipts.forEach(function(r) { rows[r.id] = r; }); return rows; }
    function recapOptions(summary) { return { count: state.recaps + 1, keep: keep, docket: docket, rows: rowsIndex(), summary: summary }; }
    function foldNow(why) {
      var before = estimate();
      var f = Context.fold(conversation.messages, rowsIndex(), docket);
      if (!f.count) return false;
      conversation.messages = f.messages;
      emit('compact', { kind: 'fold', reason: why, items: f.items, results: f.count, before: Math.round(before), after: Math.round(estimate()) });
      return true;
    }
    function commitRecap(pick, why, before, summarized) {
      state.recaps++;
      conversation.messages = pick.messages;
      var after = estimate();
      state.lastCompact = { round: state.rounds, effective: !(state.budget > 0) || after < state.budget * ctxRules.compactAt };
      emit('compact', { kind: 'recap', reason: why, rounds: pick.rounds, summary: summarized, before: Math.round(before), after: Math.round(after) });
    }
    // 设置里的调用上限还够写摘要这一次加接着办的这一轮，才另花一次
    function spareCall() { var cap = Number(limits.calls); return !(isFinite(cap) && cap >= 0) || used('calls') + 2 <= cap; }
    // 请模型写办案摘要：整条对话原样发，只在最后一条后面补一句，前缀吃得上缓存。回 null 是玩家喊停了
    async function summarize(signal) {
      if (!spareCall()) return '';
      var conv = copy(conversation), last = conv.messages[conv.messages.length - 1];
      (last.notes = Array.isArray(last.notes) ? last.notes : []).push(Context.summaryAsk(ctxRules.summaryChars));
      emit('summary', { round: state.rounds });
      var sent = Context.weigh(conv);
      var res = await callModel(conv, signal, 'summary');
      state.requests++; state.summaries++;
      calibrate(res, sent);
      if (res && res.usage) addUsage(res.usage);
      if (signal.aborted || (res && res.error && res.error.code === 'aborted')) return null;
      if (res && res.switched && res.transport === 'text') conversation.transport = 'text';
      // 没写成（拒答、空、出错）就不带摘要，前情照拼；写长了只留两倍
      return res && res.ok ? str(res.text).trim().slice(0, ctxRules.summaryChars * 2) : '';
    }
    // 每轮发之前：到水位（预算的八成五）先折了结的件；折完还在七成以上就压前情
    async function manageContext(signal) {
      var cap = state.budget;
      if (!(cap > 0) || opts.compact === false) return null;
      if (!conversation.messages.some(function(m) { return m && m.role === 'assistant'; })) return null; // 才开卷，没有前情可压：窗口小的照发，真装不下走「上下文超长」
      var est = estimate();
      if (est < cap * ctxRules.compactAt) return null;
      if (foldNow('water')) est = estimate();
      if (est < cap * ctxRules.foldTarget) return null;
      // 上次压完仍在水位上（剩下的本来就大），或压完还没办过一轮，就不再主动压；真装不下了走「上下文超长」那条路
      if (state.lastCompact && (!state.lastCompact.effective || state.lastCompact.round === state.rounds)) return null;
      var summary = await summarize(signal);
      if (summary === null) return finish('aborted');
      var pick = null, least = Math.min(1, ctxRules.keepRounds);
      for (var n = ctxRules.keepRounds; n >= least; n--) {
        pick = Context.compact(conversation.messages, n, recapOptions(summary));
        if (weighOf(pick.messages) < cap * ctxRules.foldTarget) break; // 近尾留得多压不到七成，就少留一轮
      }
      commitRecap(pick, 'water', est, !!summary);
      return null;
    }
    // 撞了「上下文超长」：装不下了，写摘要那一次也发不出去，不另调模型，代码直接拼前情；先留近尾一轮，再不行一轮也不留
    async function compactAndRetry(why) {
      if (opts.compact === false) return finish('context-full', { message: '上下文装不下了（压前情关着）' });
      if (state.compactions >= rules.compactTries) return finish('context-full', { message: '上下文装不下，压了 ' + state.compactions + ' 次还是装不下。这个模型的窗口太小（光规矩、工具和案单就约 ' + Math.max(1, Math.round(estimate() / 1000)) + ' 千字），请换窗口大些的模型再接着办' });
      state.compactions++;
      // 撞了才知道窗口比估的小：预算降到这次分量的九成，往后到水位就主动压（有摘要、吃得上缓存）
      var before = estimate();
      if (before > 0) state.budget = Math.min(state.budget > 0 ? state.budget : Infinity, Math.floor(before * 0.9));
      foldNow(why);
      commitRecap(Context.compact(conversation.messages, state.compactions === 1 ? 1 : 0, recapOptions('')), why, before, false);
      return null;
    }
    // 请求发出去了、回答没收全：可能已花了钱，计一轮调用；不是模型没进展，不算无进展，等一等把这一轮原样重发（对话都在，等于从断处接着办）。
    // 多半是一轮写得太久、中转等不及：连着两次就请模型一轮少写些。连着好几次都收不全，停下问玩家，不闷头花钱
    function dropped(res, code, signal) {
      paid(res);
      if (++state.drops === 2) note('dropped', '【断流】上两轮的回答都没收全，里面的调用一个也没执行。这一轮少办几件、话写短些，分几轮办。');
      if (state.drops >= rules.drops) { var n = state.drops; state.drops = 0; return finish('dropped', { message: '接口连着 ' + n + ' 次没把回答收全（超时或断流）。已办的保留，网络好了可以从这里接着办' }); }
      usageNotes();
      return wait(code, res.error && res.error.retryAfterMs, signal);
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
        if (!docket.remaining().length) return gateFinish(before);
        if (++state.empties === 1) note('empty', '【空回答】上一轮没说话也没调工具。案单还有没结的件，请接着办：调工具，或者说明为什么办不了。');
        return account(before, false);
      }
      if (code === 'ai-text-refused') {
        paid(res);
        var cur = docket.current();
        if (!cur) return finish('done');
        var r = docket.refuse(cur.id);
        // 「单独拿出来再试一次」（3.12）：许分办的主裁判把这一件交给一位子裁判，另开一条只有这一件的对话（下一轮开头开）；
        // 没许分办的、子裁判自己拒答的（不能再分），提示这一轮只办这一件。再拒就留案
        var alone = !r.deferred && delegation ? { name: 'j' + (++state.retrySeq), id: cur.id } : null;
        emit('refused', { id: cur.id, count: r.count, deferred: r.deferred, sub: alone ? alone.name : null });
        if (r.deferred) note('refused', '【拒答】' + cur.id + '「' + cur.title + '」拒答 ' + r.count + ' 次，已留案，下次推演再办。接着办别的。');
        else if (alone) state.retry = alone;
        else note('refused', '【拒答】上一轮的回答被拒了。先把 ' + cur.id + '「' + cur.title + '」单独拿出来办：这一轮只办这一件，别的放后面。');
        return account(before, false);
      }
      if (code === 'tool-call-malformed') {
        paid(res);
        note('malformed', '【写法不对】上一轮的工具调用接口没认出来，一个也没执行。请照工具清单重写调用。');
        return account(before, false);
      }
      if (code === 'timeout' || code === 'broken' || code === 'response-invalid') {
        return dropped(res, code, signal);
      }
      if (code === 'network' || code === 'queue-timeout' || code === 'retry-budget') return wait(code, null, signal); // 一个字没收到：不计，定时再探
      if (code === 'http') {
        var status = Number(e.status) || 0;
        if (GATEWAY_LATE[status]) return dropped(res, 'http-' + status, signal); // 中转等上游等过了时：和超时一样
        if (!e.quotaExhausted && (status === 425 || status === 429 || status >= 500)) return wait('http-' + status, e.retryAfterMs, signal); // 限流、对方出错：按对方给的时间等，不计
        return finish('http', { status: status, message: (str(e.message) || 'HTTP ' + status) + '。已办的保留，修好后可以继续。' });
      }
      if (code === 'context-length') return compactAndRetry('context-length');
      if (code === 'stale-world') return finish('stale-world', { message: '存档已换，这次推演停下' });
      if (code === 'config') return finish('config', { message: str(e.message) || 'API 未配置' });
      return finish('failed', { message: str(e.message) || '调用失败（' + str(code) + '）' });
    }

    function applyWrapUp() {
      var left = docket.unfinished();
      left.forEach(function(item) { docket.defer(item.id, '玩家就此收束', 'player'); });
      emit('wrap', { deferred: left.map(function(i) { return i.id; }) });
      return finish('wrapped', { message: left.length ? '就此收束，没结的 ' + left.length + ' 件已留案' : '' });
    }
    function finishReplayIfDone() {
      if (!replay || replay.ended || replay.queue.length) return null;
      var resumeWrapped = !replay.diverged && replay.wrappedStop;
      endReplay(false);
      if (resumeWrapped) {
        state.retry = null;
        return applyWrapUp();
      }
      return null;
    }

    // 办到停为止；交回之前等日志写完
    async function go(goOpts) {
      var out = await drive(goOpts);
      if (journal) await journal.idle();
      return out;
    }
    async function drive(goOpts) {
      if (running) throw new Error('裁判已在办');
      if (closed) return report(closed); // 这次推演已了：再 go 不再调模型
      running = true;
      ctrl = new AbortController();
      var signal = ctrl.signal, parent = (goOpts && goOpts.signal) || opts.signal || null;
      var onParent = function() { if (!signal.aborted) ctrl.abort(parent.reason || 'parent-aborted'); };
      if (parent) { if (parent.aborted) onParent(); else parent.addEventListener('abort', onParent, { once: true }); }
      state.goStart = now();
      state.stopped = null;
      try {
        if (turn) await turn.take(); // 子裁判：轮到了才动手，办完了拿着轮次交回
        if (typeof callFn() !== 'function') return finish('config', { message: '多轮调法 callAIConversation 未加载' });
        while (true) {
          if (signal.aborted) return finish('aborted');
          var ended = loggedEnd();
          if (ended) return ended;
          // 拒答单办：放日志时也照样开（日志里有它那份就交给它照放），所以排在「日志放完」前头，它那份才不被丢开；
          // 若日志已记录主裁判就此收束且该单办在原日志里并未开过，不新调模型，直接落到收束恢复
          if (state.retry && !(replay && !replay.ended && replay.wrappedStop && !resumeFor(state.retry.name))) {
            var alone = await retryAlone(signal);
            if (alone) return alone;
            continue;
          }
          var replayDone = finishReplayIfDone();
          if (replayDone) return replayDone;
          // 放日志的那几轮是旧账，不花钱，不按上限拦；放完了再按设置里的上限算
          var over = replaying() ? null : overLimit();
          if (over) return limitStop(over);
          flushNotes();
          var held = await manageContext(signal);
          if (held) return held;
          flushNotes(); // 压前情当中新添的提醒（续办写摘要那一次对不上日志）接在这次要发的最后一条后面
          ended = loggedEnd(); // 子裁判原来写完摘要就停了
          if (ended) return ended;
          if (replay && !replay.ended && !replay.queue.length && !replay.diverged && replay.wrappedStop) {
            replayDone = finishReplayIfDone();
            if (replayDone) return replayDone;
          }
          over = replaying() ? null : overLimit(); // 压前情写摘要那一次也花钱；花过了线就不再发这一轮
          if (over) return limitStop(over);
          var sent = Context.weigh(conversation);
          emit('request', { round: state.rounds + 1, messages: conversation.messages.length, estimate: Math.round(sent * (state.calib || 1)), budget: state.budget, replay: replaying() });
          var res = await callModel(conversation, signal, 'round');
          state.requests++;
          calibrate(res, sent);
          if (res && res.switched && res.transport === 'text') conversation.transport = 'text'; // 改走文字协议的，之后一直走文字（推1a）
          var stop = res && res.ok ? await onAnswer(res, signal) : await onFailure(res || { error: { code: 'failed' } }, signal);
          // 续办：原来那次在这里停过（接口出错、装不下……），玩家又接着办了或者这回续办了，放的时候不停；了了的照样了。
          // 子裁判停了不会再接着办，照样停
          if (stop && state.fromLog && !closed && !signal.aborted && !sub) { state.stopped = null; continue; }
          if (stop) return stop;
          await jsave();
        }
      } finally {
        if (journal) await journal.idle();
        state.elapsed += now() - state.goStart;
        state.goStart = null;
        if (parent) parent.removeEventListener('abort', onParent);
        running = false;
        ctrl = null;
      }
    }

    // ─── 停下后玩家三选（3.12「撤」）：继续是再 go；就此收束；撤回整次 ───
    // 就此收束：没结的全替它留案（增补的也一样），已结的照旧，成史用；这次推演就此了结
    async function wrapUp() {
      if (running) throw new Error('裁判还在办，先停下');
      if (closed) return report(closed);
      var out = applyWrapUp();
      if (journal) await journal.idle();
      return out;
    }
    // 撤回整次：照调用方给的开工前快照回到按键之前，这次推演作废。存档已换的不撤：回去会盖掉现在的存档
    async function undo() {
      if (running) throw new Error('裁判还在办，先停下');
      if (closed && closed.reason === 'undone') return report(closed);
      if (typeof opts.rollback !== 'function') throw new Error('没有开工前快照，撤回不了');
      if (state.stopped && state.stopped.reason === 'stale-world') throw new Error('存档已换，撤回不了：回到按键之前会盖掉现在的存档');
      running = true; // 回滚当中不许再 go、再收束
      try {
        var back;
        try { back = await opts.rollback(); } catch (e) { throw new Error('撤回没成：' + str(e && e.message || e).slice(0, 200)); }
        if (back === false) throw new Error('撤回没成：开工前快照回不去');
      } finally { running = false; }
      emit('undo', {});
      var out = finish('undone');
      if (journal) await journal.idle();
      return out;
    }

    return {
      go: go,
      stop: function(reason) { if (ctrl && !ctrl.signal.aborted) ctrl.abort(reason || 'player-stop'); },
      wrapUp: wrapUp,
      undo: undo,
      name: sub ? str(sub.name) : '',
      get running() { return running; },
      get closed() { return !!closed; },
      docket: docket,
      registry: registry,
      limits: limits,
      conversation: function() { return copy(conversation); },
      receipts: function() { return copy(receipts); },
      // 这一位自己的用量（不算它开的子裁判）：主裁判算总数用
      meter: function() { return { calls: ownUsed('calls'), tokens: ownUsed('tokens') }; },
      // 推演日志：子裁判的回答、回执交主裁判一并写；pending 是它还没放完的日志
      logged: function() { return { entries: entries, receipts: receipts, pending: replay ? replay.queue.length : 0 }; },
      journalSaved: function() { return !!(journal && typeof journal.hasSavedResumable === 'function' && journal.hasSavedResumable()); },
      trace: function() { return trace.list(); },
      // 给玩家看的进度：{ settled, total, doing, text }，如「已结 7/12 件；正在办：赈济河南、诸方动向」
      progress: progress,
      // 到这会儿用了多少（连子裁判的）：玩家看进度用
      spent: function() { return { calls: used('calls'), tokens: used('tokens'), ms: Math.round(used('ms')) }; },
      status: function() {
        return { rounds: state.rounds, requests: state.requests, noProgress: state.noProgress, idle: state.idle, waits: state.waits,
          usage: copy(state.usage), context: state.context, stopped: copy(state.stopped), docket: docket.summary(), transport: conversation.transport,
          estimate: Math.round(estimate()), budget: state.budget, recaps: state.recaps, summaries: state.summaries,
          journal: journal ? journal.status() : null, total: { calls: used('calls'), tokens: used('tokens') },
          subs: subs.map(function(r) { var st = r.status(); return { name: r.name, rounds: st.rounds, stopped: st.stopped, docket: st.docket }; }),
          resume: replay ? { total: replay.total, used: replay.used, pending: replay.queue.length, ended: replay.ended, diverged: replay.diverged, diffs: copy(replay.diffs) } : null };
      }
    };
  }

  // 这几种停了就了了：再 go 不再调模型
  var FINAL = { done: 1, wrapped: 1, undone: 1 };
  var STOP_TEXT = {
    done: '案单已办完',
    wrapped: '就此收束',
    undone: '已撤回整次推演，回到按键之前',
    aborted: '已叫停；已办的保留，可以继续',
    limit: '到了设置里的上限，这一轮已办完',
    'context-full': '上下文装不下了',
    'stale-world': '存档已换，这次推演停下',
    config: 'API 未配置',
    http: '接口出错',
    dropped: '接口几次没把回答收全',
    failed: '调用失败'
  };

  Referee.RULES = Object.assign({}, RULES);
  Referee.WAITS = WAITS.slice();
  Referee.checkInput = checkInput;
  Referee.amount = amount;
  Referee.steady = steady;
  Referee.seenBook = seenBook; // 不走循环直接调写口时（测试）自备一本
  Referee.createRun = createRun;
})(typeof window !== 'undefined' ? window : globalThis);
