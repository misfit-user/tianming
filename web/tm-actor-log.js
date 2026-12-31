// tm-actor-log.js — 演员日志的本机存处（推演两分·演2，tuiyan-liangfen.md 5.12「存处」）
//
// 存档里只留最近 30 日的整份日志；更早的搬到这里，按局分开，不删。写法照 tm-referee-journal.js。
// 打不开、写不进都不碍游戏：只在 status 里说一声。换一台机器读档，这里的不跟过去。
(function (root) {
  'use strict';
  var TM = root.TM = root.TM || {};
  if (TM.ActorLog) return;

  var DB = 'tianming-actor-log-v1', STORE = 'rows', WAIT = 3000, state = 'idle', error = '', chain = Promise.resolve();
  function str(v) { return v == null ? '' : String(v); }
  function game(G) { return str(G && (G._campaignId || G.sid)) || 'local'; }

  function run(mode, action) {
    return new Promise(function (resolve, reject) {
      var idb, db = null, done = false, value = null, timer = null;
      try { idb = root.indexedDB; } catch (_) { idb = null; }   // 有的窗口连读这个属性都拒绝：当作没有
      if (!idb) { reject(new Error('本机存储不可用')); return; }
      function end(err) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try { if (db) db.close(); } catch (_) { /* 关不上也不碍事 */ }
        if (err) reject(err); else resolve(value);
      }
      timer = setTimeout(function () { end(new Error('演员日志存储没有及时回应')); }, WAIT);
      try {
        var req = idb.open(DB, 1);
        req.onupgradeneeded = function () { req.result.createObjectStore(STORE, { keyPath: 'key' }).createIndex('game', 'game'); };
        req.onerror = function () { end(req.error || new Error('演员日志存储打不开')); };
        req.onblocked = function () { end(new Error('演员日志存储被占着')); };
        req.onsuccess = function () {
          db = req.result;
          if (done) { db.close(); return; }
          try {
            var tx = db.transaction(STORE, mode);
            tx.oncomplete = function () { end(null); };
            tx.onabort = function () { end(tx.error || new Error('演员日志存储事务中止')); };
            action(tx.objectStore(STORE), function (v) { value = v; });
          } catch (e) { end(e); }
        };
      } catch (e2) { end(e2); }
    });
  }

  /** 搬进来：同一条再搬一次只是盖掉自己 */
  function keep(G, rows) {
    var id = game(G), copy;
    if (!rows || !rows.length) return chain;
    copy = JSON.parse(JSON.stringify(rows));
    chain = chain.then(function () {
      return run('readwrite', function (s) { copy.forEach(function (r) { s.put({ key: id + '|' + r.id, game: id, who: r.who, day: r.day, row: r }); }); });
    }).then(function () { state = 'saved'; error = ''; }, function (e) { state = 'unavailable'; error = str(e && e.message || e).slice(0, 200); });
    return chain;
  }
  /** 翻旧日志：这一局的，或只要某一个人的，由旧到新 */
  function read(G, who) {
    return chain.then(function () { return run('readonly', function (s, set) { var q = s.index('game').getAll(game(G)); q.onsuccess = function () { set(q.result || []); }; }); })
      .then(function (list) { return list.filter(function (x) { return !who || x.who === str(who); }).sort(function (a, b) { return a.day - b.day; }).map(function (x) { return x.row; }); });
  }

  TM.ActorLog = { keep: keep, read: read, idle: function () { return chain; }, status: function () { return { state: state, error: error }; } };
})(typeof window !== 'undefined' ? window : globalThis);
