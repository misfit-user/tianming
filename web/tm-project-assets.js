// Project persistence owner. Uses the editor's existing database/store and canonical project body.
// Blob preparation/readback precedes one IDB transaction for root + operation + journal.
(function (root) {
  'use strict';
  var DB = 'tm-scenario-editor-reset-projects',
    STORE = 'projectBodies',
    MAX = 96 * 1024 * 1024,
    COMPACT_MIN = 20 * 1024 * 1024,
    BODY_FORMAT = 'json-blob-v1';
  var enc = new TextEncoder(),
    dec = new TextDecoder('utf-8', { fatal: true });
  function fail(code, message) {
    var e = new Error(message);
    e.code = code;
    throw e;
  }
  function id(v) {
    if (
      typeof v !== 'string' ||
      !v ||
      v.length > 160 ||
      !/^[-a-zA-Z0-9_:.]+$/.test(v) ||
      v.indexOf('..') >= 0 ||
      ['__proto__', 'prototype', 'constructor'].indexOf(v) >= 0 ||
      /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(v)
    )
      fail('project-id', '需要有效的项目内 ID，不能是文件路径');
    return v;
  }
  function uid(prefix) {
    return prefix + '-' + root.crypto.randomUUID();
  }
  function pure(v) {
    if (!root.TM || !root.TM.StartCompiler) fail('project-contract-missing', '缺少纯数据校验器');
    root.TM.StartCompiler.assertData(v);
    return v;
  }
  function clone(v) {
    return JSON.parse(JSON.stringify(pure(v)));
  }
  // Call only after assertData. Detach synchronously, before the first await; JSON round-tripping
  // the entire double map duplicates every immutable string and temporarily widens it to UTF-16.
  function detach(v) {
    if (v === null || typeof v !== 'object') return v === 0 ? 0 : v;
    if (Array.isArray(v)) {
      if (v.length === 2 && typeof v[0] === 'number' && typeof v[1] === 'number')
        return [v[0] === 0 ? 0 : v[0], v[1] === 0 ? 0 : v[1]];
      return v.map(detach);
    }
    var keys = Object.keys(v);
    // Fast paths apply only to exact pairs. Keep unknown point fields and key order intact.
    if (keys.length === 2 && keys[0] === 'x' && keys[1] === 'y' &&
        typeof v.x === 'number' && typeof v.y === 'number')
      return { x: v.x === 0 ? 0 : v.x, y: v.y === 0 ? 0 : v.y };
    var result = {};
    for (var i = 0; i < keys.length; i++) result[keys[i]] = detach(v[keys[i]]);
    return result;
  }
  function sameData(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a)) {
      if (a.length !== b.length) return false;
      for (var j = 0; j < a.length; j++) if (!sameData(a[j], b[j])) return false;
      return true;
    }
    var keys = Object.keys(a), other = Object.keys(b);
    if (keys.length !== other.length) return false;
    for (var i = 0; i < keys.length; i++) {
      if (keys[i] !== other[i] || !sameData(a[keys[i]], b[keys[i]])) return false;
    }
    return true;
  }
  // Serialize whole JSON tokens, never slice a UTF-16 pair. Framing follows JSON.stringify's
  // exact key order and escaping, so saved hashes and pre-upgrade operation receipts still replay.
  // 唯一所有权的临时编码缓冲不必占到下一次整堆 GC。只在操作已读完后回收，
  // 不触碰外部输入、公开 API 返回值、累计操作或仍在事务中的数组。
  function releaseTemporary(bytes) {
    var b = bytes && bytes.buffer;
    if (!b || b.byteLength < 65536 || typeof b.transfer !== 'function') return;
    try { b.transfer(0); } catch (_) {} // 旧版或不可转移时交由原生 GC
  }
  async function hashTemporary(bytes) {
    try { return await hash(bytes); }
    finally { releaseTemporary(bytes); }
  }
  function join(parts, size) {
    var result = new Uint8Array(size), offset = 0;
    parts.forEach(function (part) { result.set(part, offset); offset += part.byteLength; });
    return result;
  }
  function scenarioBytes(scenario, frame) {
    var parts = [], size = 0, pending = '';
    function flush() {
      if (!pending) return;
      var part = enc.encode(pending);
      size += part.byteLength;
      if (size > MAX) fail('asset-size', '剧本超过 96 MiB 上限');
      parts.push(part);
      pending = '';
    }
    function emit(text) {
      pending += text;
      if (pending.length >= 65536) flush();
    }
    function write(value, depth) {
      if (!value || typeof value !== 'object' || depth > 2) return emit(JSON.stringify(value));
      var array = Array.isArray(value);
      emit(array ? '[' : '{');
      Object.keys(value).forEach(function (key, i) {
        if (i) emit(',');
        if (!array) emit(JSON.stringify(key) + ':');
        var child = value[key];
        if ((!depth && (key === 'map' || key === 'mapData')) || (Array.isArray(child) && child.length > 100))
          write(child, depth + 1);
        else emit(JSON.stringify(child));
      });
      emit(array ? ']' : '}');
    }
    write(scenario, 0);
    flush();
    if (frame && canStoreCompact(size)) {
      // One backing buffer for both hashes. The body view excludes private project metadata;
      // only that view is copied into the persisted Blob, never this framed byte buffer.
      var offset=frame.head.byteLength;
      var framed=join([frame.head].concat(parts,[frame.tail]),offset+size+frame.tail.byteLength);
      parts.forEach(releaseTemporary);
      return framed.subarray(offset,offset+size);
    }
    if (parts.length === 1) return parts[0];
    var result = join(parts, size);
    parts.forEach(releaseTemporary);
    return result;
  }
  function saveFrame(input, expected) {
    var head, text = '{"snapshot":{';
    Object.keys(input).forEach(function (key, i) {
      text += (i ? ',' : '') + JSON.stringify(key) + ':';
      if (key === 'scenario') { head = enc.encode(text); text = ''; }
      else text += JSON.stringify(input[key]);
    });
    return {head:head,tail:enc.encode(text + '},"expected":' + JSON.stringify(expected) + '}')};
  }
  function saveFingerprint(frame, data) {
    var total=frame.head.byteLength+data.byteLength+frame.tail.byteLength;
    if (data.byteOffset===frame.head.byteLength && data.buffer.byteLength===total)
      return hash(new Uint8Array(data.buffer));
    return hashTemporary(join([frame.head,data,frame.tail],total));
  }
  async function hash(bytes) {
    return root.TM.StartCompiler.sha256(bytes);
  }
  function bytes(value) {
    var b =
      typeof value === 'string'
        ? enc.encode(value)
        : value instanceof Uint8Array
          ? value
          : value instanceof ArrayBuffer
            ? new Uint8Array(value)
            : null;
    if (!b || !b.length || b.length > MAX) fail('asset-size', '资产字节为空或超出 96 MiB 上限');
    return b.slice();
  }
  function check(options) {
    if (options && options.signal && options.signal.aborted) fail('project-cancelled', '任务已取消');
    if (options && options.guard && options.guard() !== true) fail('project-conflict', '案卷或加载实例已变化，未覆盖');
  }
  // Only interactive callers opt in. Never yield inside an IDB transaction or before
  // detaching the input. Cancellation after commit is resolved by the actual receipt.
  async function progress(options, phase) {
    check(options);
    if (!options || typeof options.onProgress !== 'function') return;
    options.onProgress(phase);
    await new Promise(function (resolve) { setTimeout(resolve, 0); });
    check(options);
  }
  function open(existingOnly) {
    return new Promise(function (resolve, reject) {
      if (!root.indexedDB) return reject(new Error('本地 IndexedDB 不可用'));
      var absent = false, blocked = false;
      var r = existingOnly === true ? root.indexedDB.open(DB) : root.indexedDB.open(DB, 1);
      r.onupgradeneeded = function () {
        if (existingOnly === true) { absent = true; r.transaction.abort(); return; }
        if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'id' });
      };
      r.onerror = function () {
        if (absent) return resolve(null);
        reject(r.error);
      };
      r.onblocked = function () {
        blocked = true;
        reject(new Error('案卷数据库被其他窗口占用'));
      };
      r.onsuccess = function () {
        if (blocked) { r.result.close(); return; }
        if (existingOnly === true && !r.result.objectStoreNames.contains(STORE)) {
          r.result.close(); reject(new Error('没有可识别的案卷表。')); return;
        }
        r.result.onversionchange = function () {
          r.result.close();
        };
        resolve(r.result);
      };
    });
  }
  async function read(key,existingOnly) {
    var db = await open(existingOnly);
    if (!db) return null;
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE, 'readonly'),
        r = tx.objectStore(STORE).get(key),
        value;
      r.onsuccess = function () {
        value = r.result || null;
      };
      tx.oncomplete = function () {
        db.close();
        resolve(value);
      };
      tx.onabort = tx.onerror = function () {
        db.close();
        reject(tx.error || r.error || new Error('读取案卷失败'));
      };
    });
  }
  async function scan(prefix) {
    var db = await open();
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE, 'readonly'),
        out = [],
        r = tx.objectStore(STORE).openCursor(root.IDBKeyRange.bound(prefix, prefix + '\uffff'));
      r.onsuccess = function () {
        var c = r.result;
        if (c) {
          out.push(c.value);
          c.continue();
        }
      };
      tx.oncomplete = function () {
        db.close();
        resolve(out);
      };
      tx.onabort = tx.onerror = function () {
        db.close();
        reject(tx.error || new Error('读取项目索引失败'));
      };
    });
  }
  // No await in mutate: the CAS read and all pointer changes are in the same live IDB transaction.
  async function atomic(keys, mutate, options, keyOnly) {
    check(options);
    var db = await open();
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE, 'readwrite'),
        st = tx.objectStore(STORE),
        values = {},
        pending = keys.length,
        result,
        exception;
      var onAbort = function () {
        exception = new Error('任务已取消，未提交案卷事务');
        exception.code = 'project-cancelled';
        try {
          tx.abort();
        } catch (_) {}
      };
      if (options && options.signal) options.signal.addEventListener('abort', onAbort, { once: true });
      tx.oncomplete = function () {
        if (options && options.signal) options.signal.removeEventListener('abort', onAbort);
        db.close();
        resolve(result);
      };
      tx.onabort = tx.onerror = function () {
        if (options && options.signal) options.signal.removeEventListener('abort', onAbort);
        db.close();
        reject(exception || tx.error || new Error('案卷事务未提交'));
      };
      function ready() {
        if (--pending) return;
        try {
          check(options);
          var decision = mutate(values);
          result = decision.result;
          (decision.put || []).forEach(function (v) {
            st.put(v);
          });
          (decision.remove || []).forEach(function (k) {
            st.delete(k);
          });
          if (options && options.fault === 'before-commit') fail('project-injected-abort', '注入事务中断');
        } catch (e) {
          exception = e;
          tx.abort();
        }
      }
      keys.forEach(function (k) {
        var r = keyOnly === k && st.getKey ? st.getKey(k) : st.get(k);
        r.onsuccess = function () {
          values[k] = r.result || null;
          ready();
        };
      });
    });
  }
  function assetKey(project, asset) {
    return 'wb:asset:' + id(project) + ':' + id(asset);
  }
  function opKey(project, operation) {
    return 'wb:op:' + id(project) + ':' + id(operation);
  }
  function authoringVolumeKey(workId) {
    return typeof workId === 'string' && /^work-[A-Za-z0-9_-]{7,115}$/.test(workId)
      ? 'wb:authoring-volume:' + workId : null;
  }
  function rootMeta(snapshot) {
    return (snapshot && snapshot.workbenchRoot) || { schemaVersion: 1, revision: 0, worldHash: null, assets: [] };
  }
  function expect(snapshot, expected) {
    var m = rootMeta(snapshot);
    if (expected && (m.revision !== expected.revision || m.worldHash !== expected.worldHash))
      fail('project-conflict', '项目版本已变化，请重基或保留候选，不能覆盖');
    return m;
  }
  function operation(prior, fingerprint) {
    if (!prior) return null;
    if (prior.fingerprint !== fingerprint) fail('operation-id-reused', '同一操作 ID 对应不同输入，拒绝重放');
    return Object.assign({}, prior.receipt, { replayed: true });
  }
  function receipt(tool, project, operationId, meta, extra) {
    return Object.assign(
      {
        tool: tool,
        operationId: operationId,
        projectId: project,
        inputRevision: meta.revision,
        inputSnapshotHash: meta.worldHash,
        status: 'ok',
        changedTargets: [],
        artifacts: [],
        diagnostics: [],
        unresolved: [],
        approvalRequired: false,
      },
      extra || {},
    );
  }
  async function prepareBlob(project, value, options) {
    id(project);
    check(options);
    var data = bytes(value);
    return prepareOwnedBlob(project, data, await hash(data), options);
  }
  function hasFile(record) {
    return !!(record && typeof root.Blob === 'function' && record.file instanceof root.Blob);
  }
  function storedBytes(record) {
    return hasFile(record) ? record.file.arrayBuffer().then(function (buffer) {
      return new Uint8Array(buffer);
    }) : Promise.resolve(record && record.bytes);
  }
  function compactRoot(snapshot) {
    return !!(snapshot && snapshot.workbenchRoot && snapshot.workbenchRoot.bodyFormat === BODY_FORMAT);
  }
  function hasProject(snapshot) {
    return !!(snapshot && (snapshot.scenario || compactRoot(snapshot)));
  }
  function canStoreCompact(size) {
    return size >= COMPACT_MIN && typeof root.Blob === 'function' &&
      typeof root.IDBObjectStore?.prototype.getKey === 'function';
  }
  // Private path: never accept a hash, bytes or old readback supplied by the caller as proof.
  // For large roots use an IDB Blob descriptor, not another full IDB structured clone.
  async function prepareOwnedBlob(project, data, sha, options, useFile) {
    var key = 'wb:blob:' + sha,
      prepareId = 'wb:prepare:' + project + ':' + uid('blob');
    check(options);
    await atomic(
      [key],
      function (v) {
        if (v[key] && v[key] !== key && v[key].byteLength !== data.length) fail('blob-collision', '同摘要资产大小不符');
        var records = [];
        if (!v[key]) {
          var record = { id:key, hash:sha, byteLength:data.length };
          if (useFile) record.file = new root.Blob([data], {type:'application/json'});
          else record.bytes = data;
          records.push(record);
        }
        records.push({ id:prepareId, projectId:project, hash:sha, status:'prepared', createdAt:new Date().toISOString() });
        return {put:records,result:null};
      },
      Object.assign({}, options, { fault: options && options.fault === 'blob-before-commit' ? 'before-commit' : null }),
      useFile ? key : null,
    );
    if (options && options.fault === 'after-blob') fail('project-injected-prepare', '注入资产写后中断');
    var back = await read(key);
    // IDB 的私有回读副本不会复用。若模拟宿主返回输入本身，输入仍由调用栈持有。
    if (!back || back.id !== key || back.hash !== sha || back.byteLength !== data.length)
      fail('asset-readback', '资产写后回读摘要不符');
    var actual=await storedBytes(back);
    if (!actual || actual.byteLength !== data.length ||
        (await (actual.buffer !== data.buffer ? hashTemporary(actual) : hash(actual))) !== sha)
      fail('asset-readback', '资产写后回读摘要不符');
    check(options);
    return { hash: sha, byteLength: data.length, blobKey: key, prepareId: prepareId };
  }

  // 仅浏览器中刚提交的大卷使用此路径。票据按对象身份匹配；伪造同内容的回执、
  // 非同页重试、普通库读取，仍需走下方完整存储读取。写入和 CAS 均在原事务。
  var heldInputs = new WeakMap(), confirmedExports = new WeakMap(), proofURL;
  function rememberConfirmedExport(scenario, info) {
    // Retain only the newest verified export descriptor, not one large Blob per undo revision.
    confirmedExports = new WeakMap([[scenario,info]]);
  }
  try {
    var script = root.document && root.document.currentScript;
    if (script && script.src && /^https?:$/.test(root.location.protocol) && typeof root.Worker === 'function' &&
        new URL(script.src).origin === root.location.origin)
      proofURL = new URL('preview/scroll-proof-worker.js?v=2', script.src).href;
  } catch (_) { /* 不支持临时线程的宿主沿用原路径。 */ }

  function readWritten(packet) {
    return new Promise(function(resolve,reject) {
      var worker;
      try { worker = new root.Worker(proofURL); }
      catch (_) { resolve(null); return; }
      var timer=setTimeout(function () { finish({error:'大卷回读超时，请复核保存结果。'}); },90000);
      function finish(result) {
        if (!worker) return;
        worker.terminate();
        worker=null;
        clearTimeout(timer);
        if (result && result.error) {
          var error = new Error(result.error);
          error.code = result.code || 'project-readback';
          reject(error);
        } else resolve(result);
      }
      worker.onmessage=function (e) { finish(e.data); };
      worker.onerror=function () { finish(null); };
      worker.onmessageerror=function () { finish({error:'未收到大卷回读结果。'}); };
      try { worker.postMessage({id:packet.id,revision:packet.revision,worldHash:packet.worldHash}); }
      catch (_) { finish(null); }
    });
  }

  async function readCommitted(project,options) {
    var held=heldInputs.get(options.justWritten), expected=options.expected;
    if (!held || !expected || !options.matchScenario || held.id!==project ||
        held.worldHash!==expected.worldHash || held.revision!==expected.revision) return null;
    heldInputs.delete(options.justWritten);
    var proof=await readWritten(held);
    if (!proof) return null;
    check(options);
    var shell=proof.shell;
    if (!shell || shell.id!==held.id || !shell.workbenchRoot || shell.workbenchRoot.revision!==held.revision ||
        shell.workbenchRoot.worldHash!==held.worldHash || !(proof.file instanceof Blob) ||
        proof.file.size!==held.size || !sameData(options.matchScenario,held.scenario))
      fail('project-readback','案卷回读的正文与提交内容不符');
    // 写前已经同步复制的输入，既不等于活动正文，也未暴露给调用者。
    // 线程重读了真实根并重算了同一摘要；不再向页面堆中带回第三份几何结构。
    shell.scenario=held.scenario;
    rememberConfirmedExport(shell.scenario,{file:proof.file,id:held.id,worldHash:held.worldHash,revision:held.revision});
    return shell;
  }

  function verifiedFile(project,expected,original,scenario) {
    var held=confirmedExports.get(original);
    if (!held || !expected || project!==held.id || expected.worldHash!==held.worldHash ||
        expected.revision!==held.revision || original===scenario || !sameData(scenario,original)) return null;
    return held.file;
  }

  function archiveShell(snapshot, title) {
    var meta=rootMeta(snapshot);
    return {id:snapshot.id,name:typeof snapshot.name==='string' ? snapshot.name : title,scenarioName:title,
      updatedAt:snapshot.updatedAt,workbenchRoot:{worldHash:meta.worldHash,revision:meta.revision}};
  }

  async function readCompactProject(snapshot, project, options) {
    var meta = rootMeta(snapshot);
    if (snapshot.id !== project || snapshot.scenario || !Number.isSafeInteger(meta.revision) || meta.revision < 1 ||
        !/^[a-f0-9]{64}$/.test(meta.worldHash) || meta.worldHash !== meta.worldBlob ||
        !Number.isSafeInteger(meta.worldBytes) || meta.worldBytes < 1 || meta.worldBytes > MAX)
      fail('project-corrupt', '案卷正文引用不完整，未切换');
    if (options && options.expected) expect(snapshot, options.expected);
    await progress(options, '核对案卷与修订…');
    var key = 'wb:blob:' + meta.worldBlob, record = await read(key,!!(options && options.asVerifiedFile));
    if (!record || record.id !== key || record.hash !== meta.worldHash || record.byteLength !== meta.worldBytes)
      fail('project-corrupt', '案卷正文缺失或与记录不符，未切换');
    var data=await storedBytes(record);
    try {
      if (!data || data.byteLength!==meta.worldBytes || (await hash(data))!==meta.worldHash)
        fail('project-corrupt', '案卷正文与记录的摘要不符，未切换');
      check(options);
      // 备份/确认保存不需要在第二个 JS 堆解包几百万地图节点，只核对真实落盘的字节。
      if (options && options.asVerifiedFile) {
        var title=typeof meta.worldTitle==='string' ? meta.worldTitle : '未命名剧本';
        return {shell:options.archiveSummary ? archiveShell(snapshot,title) : snapshot,
          file:hasFile(record) ? record.file : new root.Blob([data],{type:'application/json'})};
      }
      var parsed;
      try { parsed=JSON.parse(dec.decode(data)); }
      catch (_) { fail('project-corrupt', '案卷正文无法解码或不是完整的 JSON，未切换'); }
      if (!parsed || typeof parsed!=='object' || Array.isArray(parsed))
        fail('project-corrupt', '案卷正文不是有效剧本，未切换');
      pure(parsed);
      if (options && options.matchScenario && !sameData(parsed, options.matchScenario))
        fail('project-readback', '案卷回读的正文与提交内容不符');
      snapshot.scenario=parsed;
      if (hasFile(record)) rememberConfirmedExport(parsed,{file:record.file,id:project,worldHash:meta.worldHash,revision:meta.revision});
      return snapshot;
    } finally { releaseTemporary(data); }
  }

  function reuseHistoryCheckpoint(persisted, checkpoint) {
    if (!checkpoint || checkpoint === persisted || !sameData(persisted,checkpoint)) return persisted;
    var verified=confirmedExports.get(persisted);
    if (verified) rememberConfirmedExport(checkpoint,verified);
    return checkpoint;
  }

  async function getProject(project, options) {
    id(project);
    check(options);
    if (options && options.asVerifiedFile && (!options.verify || options.matchScenario || options.justWritten))
      fail('project-archive-proof','只读备份必须从真实案卷重新核验。');
    if (options && options.justWritten && proofURL) {
      var ordinary=await readCommitted(project,options);
      if (ordinary) return ordinary;
    }
    var s = await read(project, !!(options && options.asVerifiedFile));
    check(options);
    if (compactRoot(s)) return readCompactProject(s,project,options);
    if (!s || !s.scenario) fail('project-missing', '请先把当前案卷存入案卷库');
    if (options && (options.verify || options.matchScenario)) {
      if (s.id !== project) fail('project-identity', '取回的案卷编号不一致，未切换');
      var meta = rootMeta(s);
      if (options.expected) expect(s, options.expected);
      if (options.matchScenario) {
        // The host still owns the exact input of a just-committed operation. Comparing the
        // detached readback avoids encoding both complete maps again for a fourth hash.
        if (!sameData(s.scenario, options.matchScenario))
          fail('project-readback', '案卷回读的正文与提交内容不符');
      } else {
        await progress(options, '核对案卷与修订…');
        pure(s.scenario);
        if (meta.revision && (!Number.isSafeInteger(meta.revision) || meta.revision < 1 || !meta.worldHash))
          fail('project-corrupt', '案卷修订信息不完整，未切换');
        if (options.asVerifiedFile && (!meta.worldHash || !meta.revision))
          fail('project-archive-legacy','此旧卷没有完整的修订与摘要。可在工坊打开、核对后另存为新案卷。');
        if (meta.worldHash) {
          var encoded=scenarioBytes(s.scenario);
          try {
            if (await hash(encoded)!==meta.worldHash)
              fail('project-corrupt', '案卷正文与记录的摘要不符，未切换');
            if (options.asVerifiedFile) {
              check(options);
              var shell;
              if (options.archiveSummary) {
                // 只读备份页不需要作者的拟文、批注、任务或历史。
                var title=typeof s.scenario.name==='string' ? s.scenario.name : '未命名剧本';
                shell=archiveShell(s,title);
              } else {
                shell=Object.assign({},s);delete shell.scenario;
              }
              return {shell:shell,file:new Blob([encoded],{type:'application/json'})};
            }
          } finally { releaseTemporary(encoded); }
        }
      }
      check(options);
    }
    return s;
  }
  // 只枚举工坊的案卷键和小索引，不用 getAll 读出每一个完整项目。
  // 新数据库时中止升级，不为一个空备份页创建数据库或改变已有格式。
  async function archiveIndex() {
    var db=await open(true);
    if (!db) return {keys:[],metas:[]};
    return new Promise(function (resolve,reject) {
      try {
        var tx=db.transaction(STORE,'readonly'),store=tx.objectStore(STORE);
        var meta=store.get('__projectLibraryMeta__'), all=store.getAllKeys();
        tx.oncomplete=function () {
          db.close();
          var items=meta.result && meta.result.metas;
          var keys=all.result.filter(function (key) {
            return typeof key==='string' && key.indexOf('project_')===0 &&
              /^project_[-A-Za-z0-9_:.]{1,152}$/.test(key) && key.indexOf('..')<0;
          });
          resolve({keys:keys,metas:Array.isArray(items)?items:[]});
        };
        tx.onabort=tx.onerror=function () { db.close();reject(new Error('不能读取案卷索引，请重试。')); };
      } catch (_) { db.close();reject(new Error('此浏览器缺少只读案卷索引支持。')); }
    });
  }

  async function saveProject(snapshot, options) {
    options = options || {};
    check(options);
    pure(snapshot);
    id(snapshot.id);
    if (!snapshot.scenario) fail('project-body', '案卷缺少剧本');
    var project = snapshot.id,
      op = options.operationId || uid('save'),
      key = opKey(project, op),
      input = detach(snapshot),
      expected = clone(options.expected || null);
    delete input.workbenchRoot;
    await progress(options, '核对正文与地图…');
    var frame=saveFrame(input,expected), data=scenarioBytes(input.scenario,frame);
    var encodedSize=data.byteLength, useFile=canStoreCompact(encodedSize), worldHash, fingerprint, blob;
    try {
      worldHash = await hash(data);
      check(options);
      fingerprint = await saveFingerprint(frame,data);
      await progress(options, '写入并回读本地副本…');
      blob = await prepareOwnedBlob(project,data,worldHash,options,useFile);
    } finally {
      releaseTemporary(data);
      data=null; // keep no encoding buffer while IDB commits the root
    }
    var taskKey = options.taskId ? 'wb:task:' + project + ':' + id(options.taskId) : null;
    var workKey = authoringVolumeKey(input.authoringWork && input.authoringWork.id);
    await progress(options, '核对版本并提交案卷…');
    var committed=await atomic(
      [project, key].concat(taskKey ? [taskKey] : [], workKey ? [workKey] : []),
      function (v) {
        var replay = operation(v[key], fingerprint);
        if (replay) return { result: replay };
        if (taskKey) {
          var task = v[taskKey];
          if (
            !task ||
            task.generation !== options.taskGeneration ||
            ['cancelled', 'failed', 'completed'].indexOf(task.status) >= 0
          )
            fail('task-not-running', '取消、失败或换代的任务不能提交旧候选');
        }
        if (workKey && v[workKey] && v[workKey].projectId !== project)
          fail('project-identity', '工作案卷已绑定其他案卷编号，未覆盖');
        var meta = expect(v[project], expected),
          unchanged = meta.worldHash === worldHash && (compactRoot(v[project])
            ? meta.worldBlob === worldHash && meta.worldBytes === encodedSize
            : sameData(v[project] && v[project].scenario, input.scenario));
        if (v[project] && meta.revision && expected == null)
          fail('project-expected-required', '已入库案卷写入必须带原版本');
        var next = Object.assign({}, input, {
          workbenchRoot: {
            schemaVersion: 1,
            revision: meta.revision + (unchanged ? 0 : 1),
            worldHash: worldHash,
            worldBlob: blob.hash,
            assets: meta.assets || [],
          },
        });
        if (useFile) {
          next.workbenchRoot.bodyFormat=BODY_FORMAT;
          next.workbenchRoot.worldBytes=encodedSize;
          next.workbenchRoot.worldTitle=typeof next.scenario.name==='string' ? next.scenario.name : '未命名剧本';
          delete next.scenario;
        }
        var r = receipt('saveProject', project, op, meta, {
          status: unchanged ? 'no_change' : 'ok',
          outputRevision: next.workbenchRoot.revision,
          outputSnapshotHash: worldHash,
          changedTargets: unchanged ? [] : ['scenario'],
        });
        return {
          put: [
            next,
            { id: key, fingerprint: fingerprint, receipt: r },
            { id: blob.prepareId, projectId: project, hash: blob.hash, status: 'committed' },
          ].concat(workKey ? [{ id: workKey, projectId: project }] : []),
          result: r,
        };
      },
      options,
    );
    if (proofURL && options.scrollReceipt && encodedSize>=COMPACT_MIN && committed &&
        committed.projectId===project && committed.outputSnapshotHash===worldHash) {
      heldInputs.set(committed,{id:project,revision:committed.outputRevision,worldHash:worldHash,
        size:encodedSize,scenario:input.scenario});
    }
    return committed;
  }
  async function putAsset(project, value, meta, options) {
    options = options || {};
    id(project);
    meta = clone(meta || {});
    if (!meta.kind || !meta.mediaType) fail('asset-metadata', '资产须声明类型与媒体类型');
    var aid = options.assetId || uid('asset'),
      key = assetKey(project, aid),
      op = options.operationId || uid('asset-write'),
      okey = opKey(project, op),
      blob = await prepareBlob(project, value, options);
    if (!options.assetId) {
      aid = 'asset-' + (await hash(enc.encode(project + ':' + op))).slice(0, 32);
      key = assetKey(project, aid);
    }
    var fingerprint = await hash(
        enc.encode(JSON.stringify({ hash: blob.hash, meta: meta, assetId: aid, expected: options.expected || null })),
      ),
      taskKey = options.taskId ? 'wb:task:' + project + ':' + id(options.taskId) : null;
    return atomic(
      [project, key, okey].concat(taskKey ? [taskKey] : []),
      function (v) {
        var replay = operation(v[okey], fingerprint);
        if (replay) return { result: replay };
        if (!hasProject(v[project])) fail('project-missing', '项目未入库');
        var m = expect(v[project], options.expected);
        if (v[key]) fail('asset-immutable', '资产 ID 已存在，不覆盖原件');
        var task = taskKey && v[taskKey];
        if (taskKey && (!task || task.status !== 'running' || task.generation !== options.taskGeneration))
          fail('task-not-running', '任务已取消、暂停或换代，迟到结果未提交');
        if (task && task.used.artifactBytes + blob.byteLength > task.budget.artifactBytes)
          fail('task-budget', '制品预算不足，候选字节保留');
        var asset = Object.assign({}, meta, {
          id: key,
          assetId: aid,
          projectId: project,
          hash: blob.hash,
          byteLength: blob.byteLength,
          createdAt: new Date().toISOString(),
          inputRevision: m.revision,
          inputSnapshotHash: m.worldHash,
        });
        var r = receipt('putAsset', project, op, m, {
          changedTargets: ['assets:' + aid],
          artifacts: [{ assetId: aid, contentHash: blob.hash, byteLength: blob.byteLength, mediaType: meta.mediaType }],
        });
        var puts = [
          asset,
          { id: okey, fingerprint: fingerprint, receipt: r },
          { id: blob.prepareId, projectId: project, hash: blob.hash, status: 'committed' },
        ];
        if (task) {
          task.used.artifactBytes += blob.byteLength;
          task.artifacts.push(aid);
          puts.push(task);
        }
        return { put: puts, result: r };
      },
      options,
    );
  }
  async function getAsset(project, aid) {
    var a = await read(assetKey(project, aid));
    if (!a) fail('asset-missing', '本项目不存在该资产');
    var b = await read('wb:blob:' + a.hash), data=await storedBytes(b);
    if (!b || b.byteLength !== a.byteLength || !data || data.byteLength !== a.byteLength ||
        (await hash(data)) !== a.hash)
      fail('asset-readback', '资产原始字节缺失或损坏');
    return { meta: a, bytes: data };
  }
  async function requireProjectRecord(project) {
    if (!hasProject(await read(id(project)))) fail('project-missing', '请先把当前案卷存入案卷库');
  }
  async function listAssets(project) {
    await requireProjectRecord(project);
    return scan('wb:asset:' + id(project) + ':');
  }
  async function journal(project) {
    await requireProjectRecord(project);
    var records = await scan('wb:prepare:' + id(project) + ':');
    return {
      prepared: records.filter(function (r) {
        return r.status === 'prepared';
      }),
      committed: records.filter(function (r) {
        return r.status === 'committed';
      }).length,
      note: '未完成准备记录保留；不自动删除任何候选或已引用资产',
    };
  }
  async function createTask(project, options) {
    options = options || {};
    var s = await getProject(project),
      m = rootMeta(s),
      tid = uid('task'),
      budget = Object.assign(
        { calls: 0, inputBytes: MAX, artifactBytes: 128 * 1024 * 1024, concurrency: 1 },
        options.budget || {},
      );
    Object.keys(budget).forEach(function (k) {
      if (
        ['calls', 'inputBytes', 'artifactBytes', 'concurrency'].indexOf(k) < 0 ||
        !Number.isSafeInteger(budget[k]) ||
        budget[k] < 0
      )
        fail('task-budget', '预算无效');
    });
    if (
      budget.concurrency !== 1 ||
      budget.calls > 100 ||
      budget.inputBytes > MAX ||
      budget.artifactBytes > 512 * 1024 * 1024
    )
      fail('task-budget', '任务预算超出实现上限');
    var regionScope = options.allowedRegionIds == null ? null : clone(options.allowedRegionIds);
    if (
      regionScope !== null &&
      (!Array.isArray(regionScope) ||
        regionScope.length > 20000 ||
        regionScope.some(function (r) {
          return typeof r !== 'string' || !r || r.length > 256;
        }))
    )
      fail('task-scope', '地块范围必须是明确的 ID 数组');
    if (regionScope) regionScope = Array.from(new Set(regionScope));
    var t = {
      id: 'wb:task:' + project + ':' + tid,
      taskId: tid,
      projectId: project,
      sourceRevision: m.revision,
      sourceHash: m.worldHash,
      status: 'queued',
      generation: 0,
      budget: budget,
      allowedRegionIds: regionScope,
      used: { calls: 0, inputBytes: 0, artifactBytes: 0 },
      artifacts: [],
      steps: [],
      request: String(options.request || '').slice(0, 4000),
      createdAt: new Date().toISOString(),
    };
    await atomic(
      [project, t.id],
      function (v) {
        expect(v[project], m);
        return { put: [t], result: null };
      },
      options,
    );
    return t;
  }
  async function taskChange(project, tid, action, options) {
    options = options || {};
    var key = 'wb:task:' + id(project) + ':' + id(tid);
    return atomic(
      [project, key],
      function (v) {
        var t = v[key];
        if (!t) fail('task-missing', '项目内没有此任务');
        if (options.taskGeneration != null && t.generation !== options.taskGeneration)
          fail('task-generation-changed', '任务已有新租约，旧运行不能改状态');
        var m = rootMeta(v[project]);
        if (action === 'resume') {
          if (!options.authorized) fail('task-approval', '重新加载后须由玩家明确恢复');
          if (t.sourceRevision !== m.revision || t.sourceHash !== m.worldHash)
            fail('task-rebase-required', '案卷已变化，需要明确重基，未覆盖');
          if (['cancelled', 'completed', 'failed'].indexOf(t.status) >= 0) fail('task-terminal', '终态任务不能重放');
          t.status = 'running';
          t.generation++;
        } else if (action === 'cancel') {
          if (t.status !== 'completed') t.status = 'cancelled';
          t.generation++;
        } else if (['paused', 'partial', 'blocked', 'completed', 'failed', 'awaitingApproval'].indexOf(action) >= 0) {
          if (
            t.status !== 'running' &&
            !(action === 'completed' && t.status === 'awaitingApproval' && options.userApproved === true)
          )
            fail('task-not-running', '任务不在运行中');
          t.status = action;
          t.generation++;
        } else fail('task-action', '不支持的任务操作');
        t.updatedAt = new Date().toISOString();
        return { put: [t], result: t };
      },
      options,
    );
  }
  async function reserveCall(project, tid, operationId, inputBytes, options) {
    options = options || {};
    var key = 'wb:task:' + id(project) + ':' + id(tid),
      ck = 'wb:call:' + project + ':' + id(operationId);
    return atomic(
      [key, ck, project],
      function (v) {
        var t = v[key];
        if (v[ck]) fail('call-already-dispatched', '此调用已登记；未知外部结果不可自动重放');
        if (!t || t.status !== 'running' || t.generation !== options.taskGeneration)
          fail('task-not-running', '任务已停止');
        expect(v[project], { revision: t.sourceRevision, worldHash: t.sourceHash });
        if (
          !Number.isSafeInteger(inputBytes) ||
          inputBytes < 0 ||
          t.used.calls >= t.budget.calls ||
          t.used.inputBytes + inputBytes > t.budget.inputBytes
        )
          fail('task-budget', '调用或输入预算已用尽');
        t.used.calls++;
        t.used.inputBytes += inputBytes;
        var record = {
          id: ck,
          taskId: tid,
          operationId: operationId,
          status: 'reserved-result-unknown',
          inputBytes: inputBytes,
        };
        return { put: [t, record], result: record };
      },
      options,
    );
  }
  async function listTasks(project) {
    await getProject(project);
    return scan('wb:task:' + id(project) + ':');
  }
  async function getTask(project, tid) {
    var t = await read('wb:task:' + id(project) + ':' + id(tid));
    if (!t) fail('task-missing', '本案卷没有该任务');
    return t;
  }
  async function checkpoint(project, tid, generation, value, options) {
    options = options || {};
    pure(value);
    var key = 'wb:task:' + id(project) + ':' + id(tid),
      prior = await read(key),
      draftText = JSON.stringify(value.draft),
      draftHash = await hash(enc.encode(draftText));
    if (!prior || prior.status !== 'running' || prior.generation !== generation)
      fail('task-not-running', '任务已经停止，未保存新检查点');
    var draftAssetId = prior.draftHash === draftHash ? prior.draftAssetId : null;
    if (!draftAssetId) {
      var draftReceipt = await putAsset(
        project,
        draftText,
        { kind: 'task-draft', mediaType: 'application/json' },
        Object.assign({}, options, { taskId: tid, taskGeneration: generation }),
      );
      draftAssetId = draftReceipt.artifacts[0].assetId;
    }
    var state = Object.assign({}, value, { draftAssetId: draftAssetId, draftHash: draftHash });
    delete state.draft;
    var saved = await putAsset(
      project,
      JSON.stringify(state),
      { kind: 'task-checkpoint', mediaType: 'application/json' },
      Object.assign({}, options, { taskId: tid, taskGeneration: generation }),
    );
    return atomic(
      [key],
      function (v) {
        var t = v[key];
        if (!t || t.status !== 'running' || t.generation !== generation)
          fail('task-not-running', '取消后的检查点不能成为恢复指针');
        t.lastCheckpoint = saved.artifacts[0].assetId;
        t.draftHash = draftHash;
        t.draftAssetId = draftAssetId;
        t.steps.push({ checkpoint: t.lastCheckpoint, at: new Date().toISOString(), receipts: value.receipts || [] });
        t.steps = t.steps.slice(-40);
        return { put: [t], result: t };
      },
      options,
    );
  }
  root.TM = root.TM || {};
  root.TM.ProjectAssets = {
    open: open,
    id: id,
    uid: uid,
    clone: clone,
    hash: hash,
    bytes: bytes,
    decode: function (b) {
      return dec.decode(b);
    },
    maxBytes: MAX,
    read: read,
    atomic: atomic,
    getProject: getProject,
    verifiedFile: verifiedFile,
    reuseHistoryCheckpoint: reuseHistoryCheckpoint,
    archiveIndex: archiveIndex,
    isProjectRecord: hasProject,
    saveProject: saveProject,
    rootMeta: rootMeta,
    authoringVolumeKey: authoringVolumeKey,
    putAsset: putAsset,
    getAsset: getAsset,
    listAssets: listAssets,
    journal: journal,
    createTask: createTask,
    taskChange: taskChange,
    reserveCall: reserveCall,
    listTasks: listTasks,
  };
  root.TM.ProjectAssets.checkpoint = checkpoint;
  root.TM.ProjectAssets.getTask = getTask;
  if (typeof module !== 'undefined' && module.exports) module.exports = root.TM.ProjectAssets;
})(typeof window !== 'undefined' ? window : globalThis);
