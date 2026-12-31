// tm-turn-recorder.js — 回合录制（2026-12-01）
//
// 玩家碰到怪事时，开发这边要能把那一回合原样再跑一遍。点「过回合」那一刻的世界已有「过回合前快照」；
// 本模块补上另外两样：这一回合里 AI 每次回了什么、每次随机数掷出了什么。
//   · 录：从点「过回合」冻结世界之后，到这一回合提交（或回滚）为止。只留最近一回合。
//   · AI：四个口子（_aiFetchWithRetry / callAIWithTools / callAIMessagesStream·callAIBodyStream / 多轮调法 callAIConversation）
//     拿到的回答或报错，按「种类·子调用 id·第几次」编号。请求只留一个指纹，用来认出重放时提示词变没变；不留提示词原文，不碰 API 密钥。
//   · 随机数：按调用处（哪个函数、哪一行）记下掷出的值。重放时同一调用处按原顺序取回，别处先后颠倒也对得上。
//   · 只读：录的时候回答与随机数原样交出，不改任何推演。录制出错只记诊断，不影响回合。
//   · 放（开发侧重放脚本用）：replay(录制) 之后再过回合，AI 按编号照录下的回、随机数按调用处照录下的给；
//     录里没有的照常走原路，记作「未录到」；提示词指纹对不上的记作「提示词有变」。
//   · 钟走着的那一段（12-29，演3）：人物自己动开着时，日拍里掷的骰、演员的回答、每份主意哪天哪个时辰落，另录一盘，
//     到下次点「过回合」收口，挂在那一回合的录制上（tape.lead）。放的时候从那一段开头的世界起，照 replay(录制.lead) 再走钟。
//   · 存：收尾时把这一盘另存进本机（IndexedDB，只留一盘），关了游戏再开，「过回合前快照」卡上照样导得出；存不下、读不出都不碍回合。
(function(root) {
  'use strict';
  var TM = root.TM = root.TM || {};
  if (TM.TurnRecorder) return;

  var FORMAT = 'tm-turn-recording';
  // v2（12-02）：请求指纹改为流式遍历，调用处改取结构化栈帧（只记函数名，不带接收者类型名），同一个请求、同一处掷骰算出的都与 v1 不同。
  //   重放只认同一版本：拿 v1 的录制照 v2 放，随机数全对不上，每次请求都报「提示词有变」。v1（12-01）没有发布过。
  // v3（12-06）：推演两分的多轮调法（callAIConversation）每一轮也进录制，种类 conversation。v2 的录制里没有这一种，
  //   照 v3 放时裁判那几轮会走真模型、对不上；推1 就升，旧录制明确拒绝（同志 12-06 定）。指纹与调用处的写法没变。
  //   改指纹或源码调用处的写法、或录下的种类变了，就升这个号，并在 smoke-turn-recorder.js 补一份新版本的金样。
  // Pages 可选标记只说明合包调用点的命名空间；v3 源码金样不变，旧 Pages 盘仍能按先后放。
  var VERSION = 3;
  // 上限：一回合常见几十次 AI、几百上千次随机数；超出的部分不录，并在录制上标明
  var LIMITS = Object.freeze({ calls: 400, callChars: 2000000, totalChars: 24000000, dice: 300000, diceSites: 4000 });
  var KINDS = { json: true, tools: true, stream: true, conversation: true };

  var offline=!!TM.RefereeRehearsalStorage?.name;
  var mode = 'off';   // off：不录；record：正在录；replay：正在照着放
  var tape = null;    // 正在录的这一盘
  var work = null;    // 这一盘的计数（不进录制）
  var last = null;    // 最近录完的一盘
  var play = null;    // 照着放的那一盘及其进度
  var lead = null;    // 钟走着的那一段：{tape, work, play}；日拍里才换到台上
  var nativeRandom = null;

  function report(error, label) {
    try {
      if (TM.errors && typeof TM.errors.captureSilent === 'function') TM.errors.captureSilent(error, 'turn-recorder] ' + label);
      else if (root.console && root.console.warn) root.console.warn('[turn-recorder] ' + label, error);
    } catch (_) { /* 诊断本身失败时不再上报，录制从不打断回合 */ }
  }

  function appVersion() {
    try {
      var identity = root.TMWorldIdentity;
      if (identity && typeof identity.runningAppVersion === 'function') return identity.runningAppVersion() || '';
    } catch (_) { /* 取不到版本号时留空，不编造 */ }
    return '';
  }

  // 请求指纹（cyrb53 的 64 位流式变体）：直接遍历值更新哈希，避免对大提示词整包 JSON.stringify 制造临时大字符串
  function fingerprint(value) {
    var s = { h1: 0xdeadbeef, h2: 0x41c6ce57, len: 0 };
    function mixStr(str) {
      s.len += str.length;
      for (var i = 0; i < str.length; i++) {
        var ch = str.charCodeAt(i);
        s.h1 = Math.imul(s.h1 ^ ch, 2654435761);
        s.h2 = Math.imul(s.h2 ^ ch, 1597334677);
      }
    }
    function mixChar(ch) {
      s.len++;
      s.h1 = Math.imul(s.h1 ^ ch, 2654435761);
      s.h2 = Math.imul(s.h2 ^ ch, 1597334677);
    }
    function walk(v, depth) {
      if (depth > 32) { mixChar(126); return; }
      if (v === null) { mixStr('null'); return; }
      var t = typeof v;
      if (t === 'string') { mixChar(34); mixStr(v); mixChar(34); return; }
      if (t === 'number') { mixStr(Number.isFinite(v) ? String(v) : 'null'); return; }
      if (t === 'boolean') { mixStr(v ? 'true' : 'false'); return; }
      if (t !== 'object') { mixStr('undefined'); return; }
      if (typeof v.toJSON === 'function') { walk(v.toJSON(), depth + 1); return; }
      if (Array.isArray(v)) {
        mixChar(91);
        for (var i = 0; i < v.length; i++) {
          if (i) mixChar(44);
          walk(v[i] === undefined ? null : v[i], depth + 1);
        }
        mixChar(93);
        return;
      }
      mixChar(123);
      var keys = Object.keys(v), first = true;
      for (var j = 0; j < keys.length; j++) {
        var k = keys[j], kv = v[k];
        if (kv === undefined || typeof kv === 'function' || typeof kv === 'symbol') continue;
        if (!first) mixChar(44);
        first = false;
        mixChar(34); mixStr(k); mixChar(34); mixChar(58);
        walk(kv, depth + 1);
      }
      mixChar(125);
    }
    try { walk(value, 0); } catch (_) { return ''; }
    var h1 = s.h1 ^ s.len, h2 = s.h2 ^ s.len;
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return ('0000000' + (h2 >>> 0).toString(16)).slice(-8) + ('0000000' + (h1 >>> 0).toString(16)).slice(-8);
  }

  // 调用处：去掉网址目录与 ?v= 戳，只留「函数 (文件:行:列)」，桌面、手机与开发侧脚本写法一致
  function frameName(line) {
    return String(line || '').trim().replace(/^at\s+/, '').replace(/([^\s()]+):(\d+):(\d+)/g, function(_, where, row, col) {
      var file = String(where).split('?')[0].split('#')[0].split(/[\/\\]/).pop();
      return file + ':' + row + ':' + col;
    });
  }
  var PAGES_ASSET = /^tm-pages-bundle-\d+\.[0-9a-f]{8}\.js$/;
  function basename(src) { return String(src || '').split(/[?#]/)[0].split(/[\/\\]/).pop(); }
  var recorderFile = basename(root.document?.currentScript?.src);
  function pagesLayout() {
    if (!PAGES_ASSET.test(recorderFile)) return null;
    var assets = new Set([recorderFile]);
    Array.from(root.document?.scripts || []).forEach(function(tag) {
      var file=basename(tag.src);
      if (PAGES_ASSET.test(file)) assets.add(file);
    });
    return {kind:'pages-callers-v1',assets:Array.from(assets).sort()};
  }
  function resolveDicePolicy(recording, requested) {
    requested = requested || 'auto';
    var current = pagesLayout(), layout = recording?.diceSiteLayout;
    var recordedPages = !!layout || (Array.isArray(recording?.sites) && recording.sites.some(function(site) {
      return /\btm-pages-bundle-\d+\.[0-9a-f]{8}\.js:\d+:\d+\b/.test(site);
    }));
    var samePages = current && layout?.kind==='pages-callers-v1' && Array.isArray(layout.assets) &&
      current.assets.length===layout.assets.length && current.assets.every(function(asset,i){return asset===layout.assets[i];});
    var different = (recordedPages || current) && !samePages;
    if (requested==='off') return {mode:'off',precision:'none',warning:''};
    if (different && requested==='site') return {error:'Pages 合包与本机调用点不能直接匹配；请使用 --dice seq（仅按先后）或 off'};
    if (different || requested==='seq') return {
      mode:'seq',precision:'order-only',
      warning:(different?'Pages 旧录或不同运行工件不能按调用点匹配；':'')+
        '随机数只按录制先后重放，掷骰顺序改变时不能保证同一动作或整轮结果一致。'
    };
    return {mode:'site',precision:'site',warning:''};
  }
  function formatV8Site(cs) {
    if (!cs) return '';
    var fn = '';
    try { fn = cs.getFunctionName() || ''; } catch (_) {}
    var raw = '';
    try { raw = String(cs.getFileName() || ''); } catch (_) {}
    var file = basename(raw);
    var loc = file + ':' + (cs.getLineNumber() || 0) + ':' + (cs.getColumnNumber() || 0);
    return fn ? fn + ' (' + loc + ')' : loc;
  }
  function callSite() {
    var limit = Error.stackTraceLimit;
    if (typeof Error.captureStackTrace === 'function') {
      var prevPrepare = Error.prepareStackTrace, sites = null;
      try {
        Error.stackTraceLimit = 5;
        Error.prepareStackTrace = function(_, structured) { return structured; };
        var holder = {};
        // V8 removes frames through this exact function, even if all of
        // them were minified into the same file as the game caller.
        Error.captureStackTrace(holder, recordedRandom);
        sites = holder.stack;
      } catch (_) { sites = null; }
      finally {
        Error.prepareStackTrace = prevPrepare;
        Error.stackTraceLimit = limit;
      }
      if (Array.isArray(sites)) return formatV8Site(sites[0]) + ' <- ' + formatV8Site(sites[1]);
    }
    var stack = '';
    try { Error.stackTraceLimit = 6; stack = String(new Error().stack || ''); }
    catch (_) { stack = ''; /* 取不到调用处时各掷都记在同一处，退化为按总顺序 */ }
    finally { Error.stackTraceLimit = limit; }
    // stack 文本可能从 Error 标题开始，也可能首行就是帧。先取帧，再跳过
    // callSite、recordDie/replayDie、recordedRandom；不能按合包文件名筛。
    var frames = stack.split('\n').filter(function(line) {
      return /^\s*at\s/.test(line) || /@.+:\d+:\d+\s*$/.test(line);
    });
    return frameName(frames[3]) + ' <- ' + frameName(frames[4]);
  }

  function recordedRandom() {
    if (mode === 'record' && work && !work.diceFull) return recordDie();
    if (mode === 'replay' && work && play && play.dice !== 'off') return replayDie();
    return nativeRandom();
  }
  function installDice() {
    if (nativeRandom) return;
    nativeRandom = Math.random;
    Math.random = recordedRandom;
  }

  function recordDie() {
    var value = nativeRandom();
    try {
      if (tape.dice.length >= LIMITS.dice) { work.diceFull = true; tape.truncated.dice = true; return value; }
      var index = -1;
      if (tape.dice.length < LIMITS.diceSites) {
        var site = callSite();
        index = work.siteIndex.get(site);
        if (index === undefined) { index = tape.sites.length; tape.sites.push(site); work.siteIndex.set(site, index); }
      } else {
        tape.truncated.diceSites = true; // 掷得多：从这一个起只记先后、不记调用处（取调用处要抓栈，太费）
      }
      tape.dice.push([index, value]);
    } catch (error) { report(error, 'dice'); }
    return value;
  }

  function replayDie() {
    play.diceUsed++;
    if (play.dice === 'seq') {
      if (play.seqCursor < play.seq.length) return play.seq[play.seqCursor++];
    } else {
      var index = play.siteIndex.get(callSite());
      if (index !== undefined) {
        var queue = play.bySite[index] || [], at = play.siteCursor[index] || 0;
        if (at < queue.length) { play.siteCursor[index] = at + 1; return queue[at]; }
      }
      // 录到调用处上限之后的只记了先后：放过了记调用处的那一段，就按先后给。原先只给没见过的调用处，
      //   见过的那几处（一回合里大多数掷骰出自寥寥几处）用完自己那串就改给真随机，后半段几乎全对不上
      if (play.diceUsed > play.sited && play.unsitedCursor < play.unsited.length) return play.unsited[play.unsitedCursor++];
    }
    play.diceMiss++;
    return nativeRandom();
  }

  // 报错只留名字、消息与简单字段；形似密钥的串一律隐去
  function scrub(text) {
    return String(text).replace(/\b(sk|ak|rk|key|token)[-_][A-Za-z0-9_\-]{6,}/gi, '$1-[已隐去]');
  }
  function describeError(error) {
    var out = { name: String(error && error.name || 'Error').slice(0, 80), message: scrub(String(error && error.message || error || '')).slice(0, 2000) };
    if (error && typeof error === 'object') {
      Object.keys(error).forEach(function(key) {
        var value = error[key];
        if (key === 'stack' || !(typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')) return;
        out.fields = out.fields || {};
        out.fields[key] = typeof value === 'string' ? scrub(value).slice(0, 500) : value;
      });
    }
    return out;
  }
  function rebuildError(info) {
    var error = new Error(info && info.message || '');
    error.name = info && info.name || 'Error';
    if (info && info.fields) Object.keys(info.fields).forEach(function(key) { error[key] = info.fields[key]; });
    error._tmReplayed = true;
    return error;
  }

  function modelOf(request) {
    var body = Array.isArray(request) ? request[0] : request;
    return body && typeof body === 'object' && !Array.isArray(body) && typeof body.model === 'string' ? body.model.slice(0, 80) : '';
  }

  function remember(t, w, kind, id, n, fp, model, started, ok, value) {
    try {
      if ((w !== work || t !== tape) && !(lead && lead.work === w)) { w.late++; return; } // 这一盘已收尾：晚到的回答不算本回合
      if (t.calls.length >= LIMITS.calls) { t.truncated.ai = true; return; }
      var entry = { kind: kind, id: id, n: n, fp: fp, seq: ++w.seq, ms: Math.max(0, Date.now() - started) };
      if (model) entry.model = model;
      if (ok) {
        var encoded = JSON.stringify(value);
        if (typeof encoded !== 'string') entry.skipped = 'unencodable';
        else if (encoded.length > LIMITS.callChars || w.chars + encoded.length > LIMITS.totalChars) { entry.skipped = 'size'; t.truncated.ai = true; }
        else { entry.value = encoded; w.chars += encoded.length; }
      } else {
        entry.error = describeError(value);
      }
      t.calls.push(entry);
    } catch (error) { report(error, 'remember ' + kind + '|' + id); }
  }

  function replayCall(kind, id, n, fp, opts, run) {
    var key = kind + '|' + id + '#' + n, entry = play.index.get(key);
    if (!entry || entry.skipped) { play.miss.push(entry ? key + '（' + entry.skipped + '）' : key); return run(); }
    var value;
    if (!entry.error) {
      try { value = JSON.parse(entry.value); }
      catch (_) { play.miss.push(key + '（录制损坏）'); return run(); }
    }
    play.used.add(key);
    play.hits++;
    if (entry.fp && fp && entry.fp !== fp) play.changed.push(key);
    if (entry.error) return Promise.reject(rebuildError(entry.error));
    if (kind === 'stream' && opts) {
      if (typeof opts.onChunk === 'function') opts.onChunk(value);
      if (typeof opts.onDone === 'function') opts.onDone(value);
    }
    return Promise.resolve(value);
  }

  // AI 口子：kind = json | tools | stream | conversation；request 只取指纹与模型名；run 是原来的调用
  function call(kind, request, opts, run) {
    if (kind === 'conversation' && opts && /^actor:/.test(opts.id)) return clockCall(kind, request, String(opts.id), run); // 演员想事情不赶日拍，跟着钟那一段录
    if (!work || !KINDS[kind] || (mode !== 'record' && mode !== 'replay')) return run();
    var t = tape, w = work;
    var id = String(opts && (opts.id || opts.label) || '').slice(0, 120);
    var key = kind + '|' + id;
    var n = (w.ordinals.get(key) || 0) + 1;
    w.ordinals.set(key, n);
    var fp = fingerprint(request);
    if (mode === 'replay') return replayCall(kind, id, n, fp, opts, run);
    var model = modelOf(request), started = Date.now(), pending;
    try { pending = run(); }
    catch (error) { remember(t, w, kind, id, n, fp, model, started, false, error); throw error; }
    return Promise.resolve(pending).then(function(value) {
      remember(t, w, kind, id, n, fp, model, started, true, value);
      return value;
    }, function(error) {
      remember(t, w, kind, id, n, fp, model, started, false, error);
      throw error;
    });
  }

  function freshWork() {
    return { ordinals: new Map(), siteIndex: new Map(), seq: 0, chars: 0, late: 0, diceFull: false };
  }

  // 点「过回合」冻结世界之后调用：开始录（重放时则从头照着放）
  function begin(meta) {
    if(offline)return false;
    try {
      meta = meta || {};
      if (mode === 'record' && tape) finish('superseded');
      installDice();
      var walked = lead && !lead.play && lead.tape; // 点「过回合」以前钟走着的那一段，到这里收口
      if (walked) { walked.endedAt = Date.now(); walked.toDay = dayNow(); lead = null; }
      work = freshWork();
      if (play) {
        play.siteCursor = []; play.unsitedCursor = 0; play.seqCursor = 0;
        mode = 'replay';
        return true;
      }
      var gm = root.GM || {};
      tape = {
        format: FORMAT, version: VERSION, app: appVersion(),
        turn: Number(gm.turn) || 0, sid: String(gm.sid || ''),
        campaignId: String(gm._campaignId || ''), timelineId: String(gm._timelineId || ''),
        transactionId: String(meta.transactionId || ''), court: !!meta.court,
        startedAt: Date.now(), endedAt: 0, outcome: '', endTurn: 0, snapshotId: '',
        calls: [], sites: [], dice: [], truncated: {}
      };
      var layout=pagesLayout();
      if (layout) tape.diceSiteLayout=layout;
      if (walked && (walked.calls.length || walked.dice.length)) tape.lead = walked;
      work.refereeDeveloper = meta.refereeDeveloper === true;
      mode = 'record';
      return true;
    } catch (error) {
      report(error, 'begin');
      mode = 'off'; work = null;
      return false;
    }
  }

  // 这一回合提交、回滚或存档待核对时调用：收尾，留作「最近一回合」
  function finish(outcome, info) {
    try {
      info = info || {};
      if (mode === 'replay') { if (play) play.outcome = String(outcome || ''); mode = 'off'; work = null; return true; }
      if (mode !== 'record' || !tape) return false;
      if (info.transactionId && tape.transactionId && String(info.transactionId) !== tape.transactionId) return false;
      tape.outcome = String(outcome || '');
      tape.endedAt = Date.now();
      tape.endTurn = Number(root.GM && root.GM.turn) || 0;
      if (info.snapshotId) tape.snapshotId = String(info.snapshotId);
      if (info.error) tape.error = describeError(info.error);
      if (work && work.late) tape.late = work.late;
      last = tape;
      tape = null; work = null; mode = 'off';
      persist(last);
      return true;
    } catch (error) {
      report(error, 'finish');
      tape = null; work = null; mode = 'off';
      return false;
    }
  }

  // ── 钟走着的那一段（推演两分·演3）。只在人物自己动开着时录；钟不走、界面上掷的骰不录 ──
  function dayNow() { return TM.SimTime && typeof TM.SimTime.now === 'function' ? Number(TM.SimTime.now(root.GM)) || 0 : 0; }
  function leading() {
    if (offline) return null;
    var gen = Number(root._tmLoadGen) || 0;
    if (lead && (lead.play || lead.gen === gen)) return lead; // 换了局、读了档，世界从头算起，另录一盘
    var gm = root.GM || {}, layout = pagesLayout();
    installDice();
    lead = { gen: gen, work: freshWork(), play: null, tape: {
      format: FORMAT, version: VERSION, clock: true, app: appVersion(), turn: Number(gm.turn) || 0, sid: String(gm.sid || ''),
      campaignId: String(gm._campaignId || ''), timelineId: String(gm._timelineId || ''), fromDay: dayNow(), toDay: null,
      startedAt: Date.now(), endedAt: 0, calls: [], launches: {}, landings: {}, sites: [], dice: [], truncated: {}
    } };
    if (layout) lead.tape.diceSiteLayout = layout;
    return lead;
  }
  // 日拍起头换上台，收尾换下来；回合正录着、正放着的时候不插手
  var _beat = null;
  function beat(on) {
    try {
      if (on) {
        if (mode !== 'off' || work || _beat || !leading()) return false;
        _beat = lead; work = lead.work; tape = lead.tape;
        if (lead.play) { play = lead.play; mode = 'replay'; } else mode = 'record';
        return true;
      }
      if (!_beat) return false;
      if (work === _beat.work) { mode = 'off'; work = null; tape = null; if (_beat.play) play = null; }
      _beat = null;
      return true;
    } catch (error) { report(error, 'beat'); mode = 'off'; work = null; tape = null; _beat = null; return false; }
  }
  // 演员的一次回答：哪一刻回来算哪一段的（可能跨过月结、存读档），一份主意只有一个编号，重发的盖掉先前的
  function clockCall(kind, request, id, run) {
    var fp = fingerprint(request), started = Date.now(), now = leading();
    if (!now) return run();
    if (now.play) { var was = play; play = now.play; try { return replayCall(kind, id, 1, fp, null, run); } finally { play = was; } }
    function keep(ok, value) { var L = leading(); if (L && !L.play) { L.tape.calls = L.tape.calls.filter(function(c) { return c.id !== id; }); remember(L.tape, L.work, kind, id, 1, fp, '', started, ok, value); } }
    return Promise.resolve().then(run).then(function(value) { keep(true, value); return value; }, function(error) { keep(false, error); throw error; });
  }
  /** 这份主意该不该现在去问：放的时候等到录下的那一日再问，他看到的才是同一天的事 */
  function launching(id, day) {
    var now = leading();
    if (!now) return true;
    if (now.play) return !(now.play.launches[id] > day);
    now.tape.launches[id] = day;
    return true;
  }
  /** 这份主意落在哪一刻：录的时候记下，放的时候照录下的给 */
  function landing(id, at) {
    var now = leading();
    if (!now) return at;
    if (now.play) return now.play.landings[id] || at;
    now.tape.landings[id] = at;
    return at;
  }

  // 开发侧：默认按可比较的调用处放；不同 Pages 工件只按先后，并报告限制。
  function replay(recording, options) {
    if(offline)throw new Error('离线预演不读取或重放普通回合录制');
    if (!recording || recording.format !== FORMAT || recording.version !== VERSION) throw new Error('不是可重放的回合录制（要 ' + FORMAT + ' v' + VERSION + (recording && recording.format === FORMAT ? '，这一盘是 v' + recording.version : '') + '）');
    options = options || {};
    var policy = resolveDicePolicy(recording,options.dice);
    if (policy.error) throw new Error(policy.error);
    var index = new Map(), siteIndex = new Map(), bySite = [], unsited = [], seq = [];
    (recording.calls || []).forEach(function(entry) {
      if (entry && KINDS[entry.kind]) index.set(entry.kind + '|' + entry.id + '#' + entry.n, entry);
    });
    (recording.sites || []).forEach(function(site, i) { siteIndex.set(site, i); });
    (recording.dice || []).forEach(function(pair) {
      var at = pair[0], value = pair[1];
      seq.push(value);
      if (at >= 0) (bySite[at] = bySite[at] || []).push(value);
      else unsited.push(value);
    });
    var ready = {
      index: index, siteIndex: siteIndex, bySite: bySite, unsited: unsited, seq: seq, sited: seq.length - unsited.length,
      dice: policy.mode, dicePolicy: policy,
      hits: 0, miss: [], changed: [], used: new Set(), outcome: '',
      diceUsed: 0, diceMiss: 0, siteCursor: [], unsitedCursor: 0, seqCursor: 0
    };
    if (recording.clock) { ready.launches = recording.launches || {}; ready.landings = recording.landings || {}; installDice(); lead = { work: freshWork(), play: ready, tape: null }; } else play = ready;
    return true;
  }
  function replayReport() {
    var p = play || (lead && lead.play);
    if (!p) return null;
    var unused = [];
    p.index.forEach(function(entry, key) { if (!p.used.has(key)) unused.push(key); });
    return {
      outcome: p.outcome, hits: p.hits, miss: p.miss.slice(), changed: p.changed.slice(), unused: unused,
      dicePolicy: p.dicePolicy,
      dice: { mode: p.dice, recorded: p.seq.length, used: p.diceUsed, miss: p.diceMiss }
    };
  }
  function stopReplay() {
    play = null;
    if (lead && lead.play) lead = null;
    if (mode === 'replay') { mode = 'off'; work = null; }
  }

  // ── 存下最近一盘（本机 IndexedDB，只留一盘）。打不开、写不进、读不出都只记诊断，不碍回合 ──
  var STORE_DB = 'tianming-turn-recording-v1', STORE = 'recording', STORE_KEY = 'last', OPEN_WAIT = 15000, TRANSACTION_WAIT = 30000;
  function storeDo(mode, action) {
    return new Promise(function(resolve, reject) {
      var idb = root.indexedDB, db = null, tx = null, done = false, value = null, timer = null;
      function end(error) {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        try { if (db) db.close(); } catch (_) { /* 关不上也不碍事 */ }
        if (error) reject(error); else resolve(value);
      }
      if (!idb) { end(new Error('本机存储不可用')); return; }
      // 开库可能排在主档写入之后。分别给连接和事务有界的等待时间，不阻塞过回合。
      function arm(wait) {
        if (timer !== null) clearTimeout(timer);
        timer = setTimeout(function() {
          if (done) return;
          try { if (tx) tx.abort(); } catch (_) { /* 已提交的事务不可撤回 */ }
          end(new Error('回合录制存储没有及时回应'));
        }, wait);
      }
      arm(OPEN_WAIT);
      try {
        var request = idb.open(STORE_DB, 1);
        request.onupgradeneeded = function() { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE); };
        request.onerror = function() { end(request.error || new Error('回合录制存储打不开')); };
        request.onblocked = function() { end(new Error('回合录制存储被占着')); };
        request.onsuccess = function() {
          db = request.result;
          if (done) { try { db.close(); } catch (_) { /* 已超时收尾 */ } return; }
          try {
            arm(TRANSACTION_WAIT);
            tx = db.transaction(STORE, mode);
            tx.oncomplete = function() { end(null); };
            tx.onabort = function() { end(tx.error || new Error('回合录制存储事务中止')); };
            action(tx.objectStore(STORE), function(v) { value = v; });
          } catch (error) { end(error); }
        };
      } catch (error) { end(error); }
    });
  }
  function persist(t) {
    storeDo('readwrite', function(store) { if (t === last) store.put(t, STORE_KEY); }).catch(function(error) { report(error, 'persist'); });
  }
  // 最近一盘：这次开游戏以来录过的；没有就读上次存下的
  function loadLast() {
    if(offline)return Promise.resolve(null);
    if (last) return Promise.resolve(last);
    return storeDo('readonly', function(store, set) { var request = store.get(STORE_KEY); request.onsuccess = function() { set(request.result || null); }; })
      .then(function(row) { return row && row.format === FORMAT && row.version === VERSION ? row : null; },
        function(error) { report(error, 'load'); return null; });
  }

  // 只给显式开启的开发录制。仅记案号、回执和固定词表，不含当事人、正文和汇总实值。
  function refereeGap(reply) {
    if (mode !== 'record' || !work || !work.refereeDeveloper || !tape) return false;
    var gm=root.GM, api=TM.Referee && TM.Referee.Intake, row=api && api.gap(reply);
    if (!row || !gm || tape.turn !== gm.turn || tape.sid !== String(gm.sid || '') ||
        tape.campaignId !== String(gm._campaignId || '') || tape.timelineId !== String(gm._timelineId || '')) return false;
    var rows=tape.refereeGaps || [];
    if (rows.length>=80 || rows.some(function(r) { return r.receipt===row.receipt; })) return false;
    rows.push(row); tape.refereeGaps=rows;
    return true;
  }

  TM.TurnRecorder = {
    format: FORMAT, version: VERSION, limits: LIMITS,
    begin: begin, finish: finish, call: call, refereeGap: refereeGap,
    active: function() { return !!work; },
    beat: beat, launching: launching, landing: landing, lead: function() { return lead && lead.tape; },
    last: function() { return last; }, loadLast: loadLast,
    replay: replay, resolveDicePolicy: resolveDicePolicy, replayReport: replayReport, stopReplay: stopReplay
  };
})(typeof window !== 'undefined' ? window : globalThis);
