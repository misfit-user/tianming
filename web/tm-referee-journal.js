// tm-referee-journal.js — 推演日志（推演两分·推1d）
//
// 裁判每一轮把模型的回答（话、工具调用、思考）和回执写进推演日志（tuiyan-liangfen.md 3.12「续」）。中途关了游戏，
// 重开时日志和存档对得上（世界指纹、世界都相同）就能续办：读回按键前的存档，照日志按原顺序把回答再交给循环
// （不调模型），工具照样重办一遍，账照重办的落、不重复；日志放完了接着真办（tm-referee-loop.js 的 resume）。
//   · 只存回答和回执：不存系统词、玩家的令、工具清单，不碰 API 密钥。续办时这些由调用方照原样再给。
//   · 本机 IndexedDB 只留一份（最近一次推演），写法照 web/tm-turn-recorder.js、web/tm-endturn-recovery-vault.js；
//     打不开、写不进、读不出都不碍推演，只记在状态上。写不进一次，这次推演就不再写（已写下的那份照样能续）。
//   · 日志的任一前缀都能续：放到哪儿，世界、案单、对话就到哪儿，后面接着真办。
//   · 世界指纹由调用方算（同回合恢复那套：过回合前存档的指纹；世界是剧本·时间线），这里只比相等。
//   · v2（推1e）：子裁判的回答也在里面，标 sub（它的名字）；子裁判停下记一条 { sub, end: { reason, message } }。
//     升版本是让旧的读不了新的（旧的会把子裁判的回答当主裁判的放）；v1 不认（推1d 的日志没接进游戏，外面没有）。
(function(global) {
  'use strict';
  global.TM = global.TM || {};
  var Referee = global.TM.Referee = global.TM.Referee || {};

  var FORMAT = 'tm-referee-journal', VERSION = 2;
  // 〔初值〕整份日志至多 1600 万字；超了这次推演不再往里写。等本机存储回应至多 3 秒
  var LIMIT = 16000000, WAIT = 3000;
  var DB = 'tianming-referee-journal-v1', STORE = 'journal', KEY = 'latest';

  function str(v) { return v == null ? '' : String(v); }
  function said(e) { return str(e && e.message || e).slice(0, 200); }
  function late(promise, what) {
    var timer;
    return Promise.race([Promise.resolve(promise), new Promise(function(_, reject) {
      timer = setTimeout(function() { reject(new Error(what + '没有及时回应')); }, WAIT);
    })]).then(function(v) { clearTimeout(timer); return v; }, function(e) { clearTimeout(timer); throw e; });
  }

  // ── 存处：load / save / clear，都回 Promise，出错就 reject（写的人兜着）──
  // 内存里的一份：测试用，也给没有 IndexedDB 的环境
  function memoryStore() {
    var text = null;
    return {
      load: function() { return Promise.resolve(text == null ? null : JSON.parse(text)); },
      save: function(row) { text = JSON.stringify(row); return Promise.resolve(); },
      clear: function(fingerprint) {
        if (text != null && (!fingerprint || JSON.parse(text).fingerprint === fingerprint)) text = null;
        return Promise.resolve();
      }
    };
  }
  // 本机 IndexedDB：只留一份；没有 IndexedDB 回 null
  function browserStore() {
    if(global.TM.RefereeRehearsalStorage?.name)return null;
    var idb;
    // 某些窗口会在读取 IndexedDB 属性本身时拒绝访问；按无存储降级。
    try { idb = global.indexedDB; } catch (_) { return null; }
    if (!idb) return null;
    function run(mode, action) {
      return new Promise(function(resolve, reject) {
        var db = null, done = false, value = null, timer = null;
        function end(error) {
          if (done) return;
          done = true;
          if (timer) clearTimeout(timer);
          try { if (db) db.close(); } catch (_) { /* 关不上也不碍事 */ }
          if (error) reject(error); else resolve(value);
        }
        timer = setTimeout(function() { end(new Error('推演日志存储没有及时回应')); }, WAIT);
        try {
          var request = idb.open(DB, 1);
          request.onupgradeneeded = function() { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE); };
          request.onerror = function() { end(request.error || new Error('推演日志存储打不开')); };
          request.onblocked = function() { end(new Error('推演日志存储被占着')); };
          request.onsuccess = function() {
            db = request.result;
            if (done) { try { db.close(); } catch (_) { /* 已超时收尾 */ } return; }
            try {
              var tx = db.transaction(STORE, mode);
              tx.oncomplete = function() { end(null); };
              tx.onabort = function() { end(tx.error || new Error('推演日志存储事务中止')); };
              action(tx.objectStore(STORE), function(v) { value = v; });
            } catch (error) { end(error); }
          };
        } catch (error) { end(error); }
      });
    }
    return {
      load: function() { return run('readonly', function(s, set) { var r = s.get(KEY); r.onsuccess = function() { set(r.result || null); }; }); },
      save: function(row) { return run('readwrite', function(s) { s.put(row, KEY); }); },
      // 只清这次推演的那份：别的推演后来写的不动
      clear: function(fingerprint) {
        return run('readwrite', function(s) {
          var r = s.get(KEY);
          r.onsuccess = function() { if (r.result && (!fingerprint || r.result.fingerprint === fingerprint)) s.delete(KEY); };
        });
      }
    };
  }

  function isResumable(row) {
    if (!row || typeof row !== 'object') return false;
    var list = Array.isArray(row.entries) ? row.entries : [];
    if (list.some(function(e) { return !!(e && e.res && e.res.ok === true); })) return true;
    return !!(row.stop && row.stop.reason === 'wrapped');
  }

  /**
   * 一次推演的日志。save 每次存整份（只留一份，覆盖上一份），按先后排队写；clear 了结时清掉。
   * @param {{store?:object, fingerprint:string, world:string, given?:object}} cfg  store 缺省用本机 IndexedDB；given 是开卷以前就定下的（各方动议），原样跟着存，续办时照用
   */
  function writer(cfg) {
    cfg = cfg || {};
    var store = cfg.store || browserStore();
    var fingerprint = str(cfg.fingerprint), world = str(cfg.world);
    var chain = Promise.resolve(), state = store ? 'idle' : 'unavailable', error = store ? '' : '本机存储不可用';
    var stopped = !store;   // 写不进、超了上限、了结了：不再写
    var savedResumable = false;
    function queue(step, after) {
      chain = chain.then(function() { return late(step(), '推演日志存储'); }).then(after, function(e) { stopped = true; state = 'unavailable'; error = said(e); });
      return chain;
    }
    return {
      // log：{at, entries, receipts, elapsed, docket, stop}；当场序列化，之后再改不影响这一份
      save: function(log) {
        if (stopped) return chain;
        var row;
        var resumable = false;
        try {
          var entriesList = Array.isArray(log.entries) ? log.entries : [];
          resumable = isResumable({ entries: entriesList, stop: log.stop });
          var data = JSON.stringify({ entries: entriesList, receipts: log.receipts || [], elapsed: Number(log.elapsed) || 0, given: cfg.given || null });
          if (data.length > LIMIT) { stopped = true; state = 'too-large'; error = '日志超过 ' + LIMIT + ' 字，这次推演不再往里写'; return chain; }
          row = { format: FORMAT, version: VERSION, fingerprint: fingerprint, world: world, at: Number(log.at) || Date.now(), updated: Date.now(),
            docket: log.docket || null, stop: log.stop || null, data: data };
        } catch (e) { stopped = true; state = 'unavailable'; error = said(e); return chain; }
        return queue(function() { return store.save(row); }, function() { state = 'saved'; if (resumable) savedResumable = true; });
      },
      // 了结（办完、收束、撤回）：清掉，往后不再写
      clear: function() {
        stopped = true;
        if (!store) return chain;
        return queue(function() { return store.clear(fingerprint); }, function() { state = 'cleared'; error = ''; savedResumable = false; });
      },
      idle: function() { return chain; },
      hasSavedResumable: function() { return savedResumable; },
      status: function() { return { state: state, error: error }; }
    };
  }

  // 拆开存下的那份：格式、版本、世界指纹、世界都对得上才认；拆不开、缺东西的不认
  function parse(row, match) {
    match = match || {};
    if (!row || row.format !== FORMAT || row.version !== VERSION) return null;
    if (!str(match.fingerprint) || row.fingerprint !== str(match.fingerprint) || row.world !== str(match.world)) return null;
    if (typeof row.data !== 'string' || row.data.length > LIMIT) return null;
    var data;
    try { data = JSON.parse(row.data); } catch (_) { return null; }
    if (!data || !Array.isArray(data.entries) || !Array.isArray(data.receipts)) return null;
    var fine = data.entries.every(function(e) {
      if (!e || (e.sub != null && (typeof e.sub !== 'string' || !e.sub))) return false;
      if (e.end != null) return !!e.sub && typeof e.end === 'object' && !!str(e.end.reason); // 子裁判停在这儿
      return (e.purpose === 'round' || e.purpose === 'summary') && Number(e.req) >= 1 && e.res && typeof e.res === 'object';
    });
    if (!fine) return null;
    return { fingerprint: row.fingerprint, world: row.world, at: Number(row.at) || 0, updated: Number(row.updated) || 0,
      docket: row.docket || null, stop: row.stop || null, entries: data.entries, receipts: data.receipts, elapsed: Number(data.elapsed) || 0, given: data.given || null };
  }
  // 读取并区分「确认有可续记录 / 确认无匹配记录 / 存储不可用 / 暂时读取失败」
  function inspect(store, match) {
    store = store || browserStore();
    if (!store) return Promise.resolve({ state: 'unavailable', row: null, sameOwner: false, error: '本机存储不可用' });
    return Promise.resolve().then(function() {
      return late(store.load(), '推演日志存储');
    }).then(function(raw) {
      var parsed = parse(raw, match);
      if (parsed) return { state: 'found', row: parsed, sameOwner: true, error: '' };
      var fp = str(match && match.fingerprint);
      var world = str(match && match.world);
      var sameOwner = !!(raw && typeof raw === 'object' && fp && raw.fingerprint === fp && raw.world === world);
      return { state: 'missing', row: null, sameOwner: sameOwner, error: '' };
    }, function(e) {
      return { state: 'unreadable', row: null, sameOwner: false, error: said(e) };
    });
  }
  // 重开时找能续办的那份：对不上、读不出都回 null。docket 是存下时案单各状态的件数（「已结 7/12 件」用）
  function find(store, match) {
    return inspect(store, match).then(function(res) { return res.state === 'found' ? res.row : null; });
  }
  // 调用方清（玩家不续了）：只清这个世界指纹的那份
  function clear(store, fingerprint) {
    store = store || browserStore();
    if (!store) return Promise.resolve(false);
    return Promise.resolve().then(function() { return late(store.clear(str(fingerprint)), '推演日志存储'); }).then(function() { return true; }, function() { return false; });
  }

  Referee.Journal = { FORMAT: FORMAT, VERSION: VERSION, LIMIT: LIMIT, memoryStore: memoryStore, store: browserStore, writer: writer, isResumable: isResumable, inspect: inspect, find: find, clear: clear };
})(typeof window !== 'undefined' ? window : globalThis);
