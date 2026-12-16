// Work-session archive. UI history is append-only and never fed to a provider.
// IndexedDB atomically records an immutable event batch + a replaceable checkpoint
// + metadata; an optimistic revision prevents a second tab overwriting the archive.
(function (global) {
  'use strict';
  var TM = global.TM = global.TM || {}, DB = 'tm-authoring-work-sessions', opening;
  function err(code, message) { var e = new Error(message); e.code = code; return e; }
  function open() {
    if (opening) return opening;
    opening = new Promise(function (resolve, reject) {
      if (!global.indexedDB) { reject(err('archive-unavailable', '浏览器未开放本地会话存储')); return; }
      var request = global.indexedDB.open(DB, 1);
      request.onupgradeneeded = function () {
        var db = request.result;
        db.createObjectStore('sessions', { keyPath: 'id' });
        db.createObjectStore('state', { keyPath: 'id' });
        db.createObjectStore('events', { keyPath: ['id', 'seq'] }).createIndex('session', 'id', { unique: false });
        db.createObjectStore('active', { keyPath: 'projectKey' });
      };
      request.onerror = function () { reject(request.error); };
      request.onblocked = function () { reject(err('archive-unavailable', '本地会话存储被另一个页面阻塞')); };
      request.onsuccess = function () {
        var db = request.result;
        db.onversionchange = function () { db.close(); opening = null; };
        db.onclose = function () { opening = null; };
        resolve(db);
      };
    }).catch(function (e) { opening = null; throw e; });
    return opening;
  }
  function txn(names, mode, work) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx, custom, value;
        try {
          // strict asks browsers supporting this option not to report completion
          // before the write has been flushed. Older browsers may ignore it.
          try { tx = mode === 'readwrite' ? db.transaction(names, mode, { durability: 'strict' }) : db.transaction(names, mode); }
          catch (_) { tx = db.transaction(names, mode); }
          tx.oncomplete = function () { resolve(value); };
          tx.onabort = function () { reject(custom || tx.error || err('archive-unavailable', '会话事务未提交')); };
          var finish = function (v) { value = v; };
          var fail = function (e) { custom = e; try { tx.abort(); } catch (_) { reject(e); } };
          work(tx, finish, fail);
        } catch (e) { if (tx) { try { tx.abort(); } catch (_) {} } reject(e); }
      });
    });
  }
  function readOne(tx, store, key, done) {
    var request = tx.objectStore(store).get(key);
    request.onsuccess = function () { done(request.result || null); };
  }
  function readAll(tx, source, key, done) {
    var request = key == null ? source.getAll() : source.getAll(key);
    request.onsuccess = function () { done(request.result || []); };
  }
  var BRIEF_DRAFT_PREFIX = '未发送 · ';
  function stagedBrief(row) {
    return row && row.kind === '交办' && (!row.titleKind || row.titleKind === 'auto') &&
      typeof row.title === 'string' && (row.title.startsWith(BRIEF_DRAFT_PREFIX) || row.title === BRIEF_DRAFT_PREFIX.trim());
  }
  function requestBoundary(event) { return !!event && event.type === 'request'; }
  function neutralBrief(row) {
    return stagedBrief(row) ? Object.assign({}, row, {
      title: row.title.slice(BRIEF_DRAFT_PREFIX.length).trim() || '工坊交办',
      hasRequestCheckpoint: true
    }) : row;
  }
  function read(id) {
    return txn(['sessions', 'state', 'events'], 'readonly', function (tx, done) {
      var record = { meta: null, state: null, events: [] };
      readOne(tx, 'sessions', id, function (v) { record.meta = v; });
      readOne(tx, 'state', id, function (v) { record.state = v && v.snapshot; record.stateSeq = v ? v.seq || 0 : 0; });
      readAll(tx, tx.objectStore('events').index('session'), id, function (v) {
        record.events = v.sort(function (a, b) { return a.seq - b.seq; }).map(function (entry) { return entry.event; });
      });
      done(record);
    }).then(function (record) {
      if (stagedBrief(record.meta) && (record.meta.hasRequestCheckpoint || record.events.some(requestBoundary)))
        record.meta = neutralBrief(record.meta);
      return record;
    });
  }
  function list() {
    return txn(['sessions', 'events'], 'readonly', function (tx, done) {
      readAll(tx, tx.objectStore('sessions'), null, function (rows) {
        // Only old provisional titles need a cursor; stop at the first real
        // request checkpoint. Opening the drawer never rewrites old sessions.
        var i = 0;
        function next() {
          while (i < rows.length) {
            var at = i++, row = rows[at];
            if (!stagedBrief(row)) continue;
            if (row.hasRequestCheckpoint) { rows[at] = neutralBrief(row); continue; }
            if (!row.seq) continue;
            var scan = tx.objectStore('events').index('session').openCursor(row.id);
            scan.onsuccess = function () {
              var c = scan.result;
              if (!c) return next();
              if (!requestBoundary(c.value.event)) { c.continue(); return; }
              rows[at] = neutralBrief(row);
              next();
            };
            return;
          }
          done(rows);
        }
        next();
      });
    });
  }
  function active(projectKey) {
    return txn(['active'], 'readonly', function (tx, done) { readOne(tx, 'active', projectKey, done); });
  }
  function setActive(projectKey, id) {
    return txn(['active', 'sessions'], 'readwrite', function (tx, done, fail) {
      function put() { tx.objectStore('active').put({ projectKey: projectKey, id: id }); }
      if (!id) return put();
      readOne(tx,'sessions',id,function (row) {
        if (!row || row.fileKey!==projectKey) return fail(err('archive-conflict', '会话已删除或案卷身份不符，未设为当前会话'));
        put();
      });
    });
  }
  function put(meta, expected, events, snapshot, activate) {
    return txn(['sessions', 'state', 'events', 'active'], 'readwrite', function (tx, done, fail) {
      readOne(tx, 'sessions', meta.id, function (prev) {
        var revision = prev ? prev.rev : 0;
        if (expected !== revision || (prev && prev.fileKey !== meta.fileKey)) {
          fail(err('archive-conflict', '会话已在另一个页面更新或删除；这页没有覆盖已保存进度')); return;
        }
        try {
          var seq = prev ? prev.seq : 0;
          events.forEach(function (event) { tx.objectStore('events').add({ id: meta.id, seq: ++seq, event: event }); });
          var row = Object.assign({}, meta, { rev: revision + 1, seq: seq, format: 1 });
          if (prev && prev.titleKind === 'custom') { row.title = prev.title; row.titleKind = 'custom'; }
          // A durable request means this is no longer just a staged brief, but
          // it does not prove a response or even actual network transmission.
          // Preserve this fact even when a queued write carries an old title.
          if (row.hasRequestCheckpoint || prev && prev.hasRequestCheckpoint || stagedBrief(row) && events.some(requestBoundary)) {
            row.hasRequestCheckpoint = true;
            row = neutralBrief(row);
          }
          tx.objectStore('sessions').put(row);
          if (snapshot !== undefined) tx.objectStore('state').put({ id: meta.id, snapshot: snapshot, seq: seq });
          if (activate) tx.objectStore('active').put({ projectKey: meta.fileKey, id: meta.id });
          done(row);
        } catch (e) { fail(e); }
      });
    });
  }
  // In one transaction verify the source has not changed and create an
  // inactive, independently owned fork. Only archival-visible events are copied.
  function fork(sourceId, expected, info, snapshot) {
    return txn(['sessions','events','state'], 'readwrite', function (tx, done, fail) {
      readOne(tx,'sessions',sourceId,function (source) {
        if (!source || source.rev!==expected || source.fileKey!==snapshot.scope.key) {
          fail(err('archive-conflict','原会话已有变化，未建立分支')); return;
        }
        readAll(tx, tx.objectStore('events').index('session'),sourceId,function (all) {
          try {
            var seq=0, events=[];
            all.sort(function(a,b){return a.seq-b.seq;}).forEach(function(entry) {
              var ev=entry.event;
              if (!/^(user|stream|text|run-start|result|tool|tool-start|draft-diff|task-progress)$/.test(ev.type)) return;
              if (ev.type==='result' && ev.value && ev.value.data) {
                var values=Object.assign({},ev.value.data); delete values.goalApproved;
                ev=Object.assign({},ev,{value:Object.assign({},ev.value,{data:values})});
              }
              events.push(ev);
              tx.objectStore('events').add({id:info.id,seq:++seq,event:ev});
            });
            var titled = source.hasRequestCheckpoint || all.some(function (entry) { return requestBoundary(entry.event); }) ? neutralBrief(source) : source;
            var row={id:info.id,fileKey:source.fileKey,projectId:info.projectId,fileLabel:info.fileLabel,
              title:String(titled.title || '会话').slice(0,52)+' · 分支',titleKind:'custom',kind:'分支',
              ts:info.ts,created:info.ts,format:1,rev:1,seq:seq,msgs:source.msgs};
            tx.objectStore('sessions').add(row);
            tx.objectStore('state').add({id:row.id,snapshot:snapshot,seq:seq});
            done({meta:row,state:snapshot,stateSeq:seq,events:events});
          } catch (e) { fail(e); }
        });
      });
    });
  }
  function rename(id, title) {
    return txn(['sessions'], 'readwrite', function (tx, done) {
      readOne(tx, 'sessions', id, function (row) {
        if (!row) { done(null); return; }
        row.title = title; row.titleKind = 'custom';
        tx.objectStore('sessions').put(row); done(row);
      });
    });
  }
  function remove(id, expected) {
    return txn(['sessions', 'state', 'events', 'active'], 'readwrite', function (tx, done, fail) {
      readOne(tx, 'sessions', id, function (row) {
        if (!row) { done(false); return; }
        if (row.rev !== expected) { fail(err('archive-conflict', '会话已在另一页变化，未删除')); return; }
        tx.objectStore('sessions').delete(id); tx.objectStore('state').delete(id);
        var cursor = tx.objectStore('events').index('session').openCursor(id);
        cursor.onsuccess = function () { var c = cursor.result; if (c) { c.delete(); c.continue(); } };
        readOne(tx, 'active', row.fileKey, function (ptr) {
          if (ptr && ptr.id === id) tx.objectStore('active').put({ projectKey: row.fileKey, id: null });
        });
        done(true);
      });
    });
  }
  function newId() {
    if (global.crypto && global.crypto.randomUUID) return global.crypto.randomUUID();
    return 'ws-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  }
  TM.AuthoringWorkSessions = { list: list, read: read, put: put, active: active, setActive: setActive, fork: fork, rename: rename, remove: remove, newId: newId };
})(typeof window !== 'undefined' ? window : this);
