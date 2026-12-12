// tm-official-scenario-loader.js
// 官方剧本首屏只注册轻量元数据；玩家真正开卷时再加载完整脚本。
(function(global){
  'use strict';

  var manifest = global.TMOfficialScenarioManifest || null;
  var byId = Object.create(null);
  var readyPromise = null;
  var loadPromises = Object.create(null);
  var loadedScenarios = Object.create(null);
  var officialMaps = Object.create(null);
  var officialGeoSigs = Object.create(null);
  var deferredReconcile = Object.create(null);
  var metadataReady = false;
  var DEFAULT_MANIFEST_TIMEOUT_MS = 20000;
  var DEFAULT_SCRIPT_TIMEOUT_MS = 60000;
  var DEFAULT_LOAD_RETRIES = 2;
  var OFFICIAL_ROW_KEYS = ['characters', 'factions', 'parties', 'classes', 'variables', 'events', 'relations', 'items', 'rigidHistoryEvents'];
  var MAP_STATIC_TOP_KEYS = ['basemap', 'oceans', 'roads', 'edges', 'rivers', 'items'];
  var REGION_STATIC_GEO_KEYS = ['polygon', 'path', 'd', 'geometry', 'points', 'coords', 'extraPolygons', 'holes', 'extraPolygonHoles'];

  function _fnvStep(h, str) {
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function _regionCanonicalPts(r) {
    if (!r || typeof r !== 'object') return null;
    if (Array.isArray(r.points) && r.points.length) return r.points;
    if (r.geometry && Array.isArray(r.geometry.coordinates)) {
      var ring = r.geometry.type === 'MultiPolygon'
        ? (r.geometry.coordinates[0] && r.geometry.coordinates[0][0])
        : r.geometry.coordinates[0];
      if (Array.isArray(ring) && ring.length) return ring;
    }
    if (Array.isArray(r.polygon) && r.polygon.length) return r.polygon;
    if (Array.isArray(r.coords) && r.coords.length) return r.coords;
    return null;
  }

  function _ptPair(pts, idx) {
    if (!pts || !pts.length) return '';
    if (typeof pts[0] === 'number') {
      var pairs = Math.floor(pts.length / 2);
      if (!pairs) return '';
      var pi = Math.max(0, Math.min(pairs - 1, idx));
      return Number(pts[pi * 2]).toFixed(2) + ',' + Number(pts[pi * 2 + 1]).toFixed(2);
    }
    var p = pts[Math.max(0, Math.min(pts.length - 1, idx))];
    if (!p) return '';
    if (Array.isArray(p)) return Number(p[0]).toFixed(2) + ',' + Number(p[1]).toFixed(2);
    if (typeof p === 'object') return Number(p.x).toFixed(2) + ',' + Number(p.y).toFixed(2);
    return '';
  }

  function _ptsCount(pts) {
    if (!pts || !pts.length) return 0;
    return typeof pts[0] === 'number' ? Math.floor(pts.length / 2) : pts.length;
  }

  function mapGeoSignature(map) {
    if (!map || typeof map !== 'object' || !Array.isArray(map.regions) || !map.regions.length) return '';
    var h = 2166136261;
    h = _fnvStep(h, String(map.id || '') + '|' + String(map.width || 0) + 'x' + String(map.height || 0) + '|' + map.regions.length);
    for (var i = 0; i < map.regions.length; i++) {
      var r = map.regions[i];
      if (!r) { h = _fnvStep(h, '|null'); continue; }
      var pts = _regionCanonicalPts(r);
      var n = _ptsCount(pts);
      var pathLen = typeof r.path === 'string' ? r.path.length : 0;
      var dLen = typeof r.d === 'string' ? r.d.length : 0;
      var exLen = Array.isArray(r.extraPolygons) ? r.extraPolygons.length : 0;
      var holeLen = Array.isArray(r.holes) ? r.holes.length : 0;
      var exHoleLen = Array.isArray(r.extraPolygonHoles) ? r.extraPolygonHoles.length : 0;
      h = _fnvStep(
        h,
        '|' + String(r.id || '') + ':' + n + ':' + _ptPair(pts, 0) + ':' + _ptPair(pts, n >> 1) + ':' + _ptPair(pts, n - 1)
          + ':' + pathLen + ':' + dLen + ':' + exLen + ':' + holeLen + ':' + exHoleLen
      );
    }
    var bm = map.basemap;
    var bmSig = !bm ? '0' : (typeof bm === 'string' ? 's' + bm.length : 'o' + Object.keys(bm).sort().join(','));
    var ocSig = Array.isArray(map.oceans) ? String(map.oceans.length) : '0';
    var rdSig = Array.isArray(map.roads) ? String(map.roads.length) : '0';
    var edSig = Array.isArray(map.edges) ? String(map.edges.length) : '0';
    var rvSig = Array.isArray(map.rivers) ? String(map.rivers.length) : '0';
    h = _fnvStep(h, '|top:' + bmSig + ':' + ocSig + ':' + rdSig + ':' + edSig + ':' + rvSig);
    return 'geo1:' + map.regions.length + ':' + h.toString(16);
  }

  function _recordOfficialRef(id, full) {
    if (!id || !isFullScenario(full)) return;
    loadedScenarios[id] = full;
    var m = full.map || full.mapData || null;
    if (m && typeof m === 'object' && Array.isArray(m.regions) && m.regions.length) {
      officialMaps[id] = m;
      officialGeoSigs[id] = mapGeoSignature(m);
    }
  }

  function _cloneVal(v) {
    if (v === null || typeof v !== 'object') return v;
    if (typeof global.deepClone === 'function') return global.deepClone(v);
    if (typeof structuredClone === 'function') {
      try { return structuredClone(v); } catch (_e) { /* 非结构化对象退回 JSON 克隆 */ }
    }
    return JSON.parse(JSON.stringify(v));
  }

  function positiveSetting(name, fallback){
    var configured = Number(global[name]);
    return isFinite(configured) && configured > 0 ? configured : fallback;
  }

  function retrySetting(){
    var configured = Number(global.TM_OFFICIAL_SCENARIO_LOAD_RETRIES);
    if (!isFinite(configured) || configured < 0) return DEFAULT_LOAD_RETRIES;
    return Math.min(3, Math.floor(configured));
  }

  function timeoutError(label, timeoutMs){
    var error = new Error(label + ' timed out after ' + timeoutMs + 'ms');
    error.code = 'TM_OFFICIAL_SCENARIO_TIMEOUT';
    return error;
  }

  function scriptTimeoutFor(entry){
    var configured = Number(global.TM_OFFICIAL_SCENARIO_SCRIPT_TIMEOUT_MS);
    if (isFinite(configured) && configured > 0) return configured;
    var bytes = Number(entry && entry.bytes || 0);
    if (isFinite(bytes) && bytes > 0) {
      return Math.max(DEFAULT_SCRIPT_TIMEOUT_MS, Math.min(300000, Math.ceil(bytes / (350 * 1024)) * 1000));
    }
    return DEFAULT_SCRIPT_TIMEOUT_MS;
  }

  function retry(operation, retries, delayBaseMs){
    var attempt = 0;
    function run(){
      return Promise.resolve().then(function(){ return operation(attempt); }).catch(function(error){
        if (attempt >= retries) throw error;
        attempt += 1;
        var wait = delayBaseMs > 0 ? delayBaseMs * attempt : 0;
        if (wait > 0) {
          return new Promise(function(resolve){ setTimeout(resolve, wait); }).then(run);
        }
        return run();
      });
    }
    return run();
  }

  function fetchManifestOnce(){
    var timeoutMs = positiveSetting('TM_OFFICIAL_SCENARIO_MANIFEST_TIMEOUT_MS', DEFAULT_MANIFEST_TIMEOUT_MS);
    return new Promise(function(resolve, reject){
      var settled = false;
      var controller = (typeof global.AbortController === 'function') ? new global.AbortController() : null;
      var timer = setTimeout(function(){
        if (settled) return;
        settled = true;
        try { if (controller) controller.abort(); } catch(_) {}
        reject(timeoutError('official scenario manifest', timeoutMs));
      }, timeoutMs);
      function finish(callback, value){
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        callback(value);
      }
      try {
        Promise.resolve(fetch('bundled-scenarios/manifest.json', {
          cache: 'no-cache',
          signal: controller ? controller.signal : undefined
        })).then(function(resp){
          if (!resp.ok) throw new Error('official scenario manifest HTTP ' + resp.status);
          return resp.json();
        }).then(function(data){ finish(resolve, data); }, function(error){ finish(reject, error); });
      } catch(error) {
        finish(reject, error);
      }
    });
  }

  function entries(){ return manifest && Array.isArray(manifest.entries) ? manifest.entries : []; }

  function indexManifest(){
    byId = Object.create(null);
    entries().forEach(function(entry){ if (entry && entry.id) byId[entry.id] = entry; });
  }

  function currentScenario(id){
    if (!global.P || !Array.isArray(global.P.scenarios)) return null;
    for (var i = 0; i < global.P.scenarios.length; i++) {
      var sc = global.P.scenarios[i];
      if (sc && sc.id === id) return sc;
    }
    return null;
  }

  function removeScenario(id){
    if (!global.P || !Array.isArray(global.P.scenarios)) return;
    global.P.scenarios = global.P.scenarios.filter(function(sc){ return !sc || sc.id !== id; });
  }

  function removePersistedOfficialRows(id){
    if (!global.P || (global.GM && global.GM.running)) return;
    OFFICIAL_ROW_KEYS.forEach(function(key){
      if (!Array.isArray(global.P[key])) return;
      global.P[key] = global.P[key].filter(function(row){ return !row || row.sid !== id; });
    });
  }

  function makePlaceholder(entry){
    return {
      id: entry.id,
      name: entry.name || entry.id,
      era: entry.era || '',
      role: entry.role || '',
      background: entry.background || '',
      active: entry.active !== false,
      _lazyOfficial: true,
      _officialManifest: {
        key: entry.key || '',
        scriptUrl: entry.scriptUrl || entry.builtinScript || '',
        sha256: entry.sha256 || '',
        bytes: Number(entry.bytes || 0),
        hasMap: entry.hasMap === true,
        counts: entry.counts || {}
      }
    };
  }

  function isActiveScenario(id){
    return !!(global.GM && global.GM.running && global.GM.sid === id);
  }

  function registerMetadata(){
    if (!manifest || !Array.isArray(manifest.entries) || !global.P || !Array.isArray(global.P.scenarios)) return false;
    indexManifest();
    entries().forEach(function(entry){
      if (!entry || !entry.id) return;
      var existing = currentScenario(entry.id);
      if (isActiveScenario(entry.id)) {
        var loadedActive = loadedScenarios[entry.id];
        if (isFullScenario(loadedActive)) {
          if (existing !== loadedActive) {
            removeScenario(entry.id);
            global.P.scenarios.push(loadedActive);
          }
          return;
        }
        if (isFullScenario(existing)) {
          // 启动后的 IDB/desktop 恢复可能晚到。进行中的 GM 必须继续看到完整剧本；
          // 等离开本局后再把这个持久化副本降回 manifest 占位。
          loadedScenarios[entry.id] = existing;
          _recordOfficialRef(entry.id, existing);
          deferredReconcile[entry.id] = true;
          delete loadPromises[entry.id];
          return;
        }
      }
      if (existing && (existing._lazyOfficial === true || loadedScenarios[entry.id] === existing)) return;
      // P 的异步恢复可能把存档里的旧官方全量数据重新盖回来。官方内容以随包脚本为准：
      // 未开局时丢弃持久化副本和全局行，只保留 manifest 占位，避免旧数据漂移与启动内存回涨。
      removeScenario(entry.id);
      removePersistedOfficialRows(entry.id);
      global.P.scenarios.push(makePlaceholder(entry));
    });
    metadataReady = true;
    return true;
  }

  function waitForP(){
    return new Promise(function(resolve, reject){
      var tries = 0;
      (function poll(){
        if (registerMetadata()) { resolve(manifest); return; }
        if (tries++ > 200) { reject(new Error('P.scenarios unavailable')); return; }
        setTimeout(poll, 25);
      })();
    });
  }

  function ready(){
    if (metadataReady) return Promise.resolve(manifest);
    if (readyPromise) return readyPromise;
    readyPromise = Promise.resolve().then(function(){
      if (manifest) return manifest;
      if (typeof fetch !== 'function') throw new Error('official scenario manifest unavailable');
      return retry(fetchManifestOnce, retrySetting())
        .then(function(data){ manifest = data; global.TMOfficialScenarioManifest = data; return data; });
    }).then(function(){ return waitForP(); }).catch(function(error){
      readyPromise = null;
      console.warn('[official-scenario-loader] metadata unavailable:', error && error.message || error);
      throw error;
    });
    return readyPromise;
  }

  function isFullScenario(sc){ return !!(sc && sc._lazyOfficial !== true); }

  function reconcile(){
    entries().forEach(function(entry){
      if (!entry || !entry.id || !deferredReconcile[entry.id] || isActiveScenario(entry.id)) return;
      delete deferredReconcile[entry.id];
      delete loadedScenarios[entry.id];
      delete loadPromises[entry.id];
      removeScenario(entry.id);
    });
    metadataReady = false;
    // manifest.js 缺失时 ready() 可能正在走 JSON fetch；不可在此清掉它并制造双请求。
    if (!manifest || !Array.isArray(manifest.entries)) return false;
    readyPromise = null;
    return registerMetadata();
  }

  function ensure(id){
    var existing = currentScenario(id);
    if (isFullScenario(existing)) {
      _recordOfficialRef(id, existing);
      return Promise.resolve(existing);
    }
    if (loadPromises[id]) return loadPromises[id];
    loadPromises[id] = ready().then(function(){
      var entry = byId[id];
      if (!entry) throw new Error('unknown official scenario: ' + id);
      var loaded = currentScenario(id);
      if (isFullScenario(loaded)) {
        _recordOfficialRef(id, loaded);
        return loaded;
      }
      var url = entry.scriptUrl || entry.builtinScript;
      if (!url) throw new Error('official scenario script missing: ' + id);
      return retry(function(attempt){
        var fullBeforeRetry = currentScenario(id);
        if (isFullScenario(fullBeforeRetry)) {
          _recordOfficialRef(id, fullBeforeRetry);
          return fullBeforeRetry;
        }
        var timeoutMs = scriptTimeoutFor(entry);
        return new Promise(function(resolve, reject){
          var settled = false;
          var script = document.createElement('script');
          var timer = null;
          function cleanup(remove){
            if (timer) clearTimeout(timer);
            script.onload = null;
            script.onerror = null;
            if (!remove) return;
            try {
              if (typeof script.remove === 'function') script.remove();
              else if (script.parentNode) script.parentNode.removeChild(script);
            } catch(_) {}
          }
          function fail(error){
            if (settled) return;
            settled = true;
            cleanup(true);
            reject(error);
          }
          var baseSrc = url + (entry.sha256 ? '?v=' + entry.sha256.slice(0, 16) : '');
          script.src = attempt > 0 ? (baseSrc + (baseSrc.indexOf('?') >= 0 ? '&' : '?') + 'r=' + attempt + '-' + Date.now()) : baseSrc;
          script.async = true;
          script.onload = function(){
            if (settled) return;
            var full = currentScenario(id);
            if (isFullScenario(full)) {
              settled = true;
              cleanup(false);
              _recordOfficialRef(id, full);
              resolve(full);
            }
            else fail(new Error('official scenario did not register: ' + id));
          };
          script.onerror = function(){ fail(new Error('failed to load official scenario: ' + id)); };
          timer = setTimeout(function(){ fail(timeoutError('official scenario script ' + id, timeoutMs)); }, timeoutMs);
          try { (document.head || document.documentElement).appendChild(script); }
          catch(error) { fail(error); }
        });
      }, retrySetting(), scriptTimeoutFor(entry) >= 1000 ? 1000 : 0);
    }).catch(function(error){ delete loadPromises[id]; throw error; });
    return loadPromises[id];
  }

  function manifestEntry(id){ return byId[id] || null; }
  function isLazy(id){ var sc = currentScenario(id); return !!(sc && sc._lazyOfficial === true); }
  function hasMap(id){ var entry = manifestEntry(id); return !!(entry && entry.hasMap); }
  function counts(id){ var entry = manifestEntry(id); return (entry && entry.counts) || {}; }
  function getOfficialMap(id){ return officialMaps[id] || null; }

  function isUnmodifiedOfficial(sc) {
    if (!sc || !sc.id || !byId[sc.id]) return false;
    if (sc._officialModified === true || sc._userEdited === true || sc._custom === true) return false;
    if (sc._lazyOfficial === true || sc._officialRef === true) return true;
    return loadedScenarios[sc.id] === sc;
  }

  function _matchOfficialMapId(mapObj, preferredSid) {
    if (!mapObj || typeof mapObj !== 'object' || !Array.isArray(mapObj.regions) || !mapObj.regions.length) return '';
    if (mapObj._customGeometry === true || mapObj._userEditedGeometry === true) return '';
    if (preferredSid && officialMaps[preferredSid]) {
      if (mapObj === officialMaps[preferredSid]) return preferredSid;
      var refSig0 = officialGeoSigs[preferredSid];
      if (refSig0 && mapGeoSignature(mapObj) === refSig0) return preferredSid;
    }
    var ids = Object.keys(officialMaps);
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      if (mapObj === officialMaps[id]) return id;
    }
    var sig = mapGeoSignature(mapObj);
    if (!sig) return '';
    for (var j = 0; j < ids.length; j++) {
      var id2 = ids[j];
      if (officialGeoSigs[id2] && officialGeoSigs[id2] === sig) return id2;
    }
    return '';
  }

  // B2：持久化 P 前返回浅拷视图——未改动的官方剧本改写为轻量 _officialRef 存根、剔除其顶层官方行与未改官方地图模板；
  // 玩家自建/编辑/工坊剧本原样完整保留；无官方可省时返回原对象。
  function slimProjectForPersistence(pSource, preferredSid) {
    if (!pSource || typeof pSource !== 'object') return pSource;
    if (!Object.keys(byId).length) indexManifest();
    var scenarios = Array.isArray(pSource.scenarios) ? pSource.scenarios : null;
    var strippedIds = Object.create(null);
    var strippedCount = 0;
    var nextScenarios = null;
    if (scenarios) {
      for (var i = 0; i < scenarios.length; i++) {
        if (isUnmodifiedOfficial(scenarios[i])) {
          strippedIds[scenarios[i].id] = true;
          strippedCount++;
        }
      }
      if (strippedCount > 0) {
        nextScenarios = scenarios.map(function (sc) {
          if (!sc || !strippedIds[sc.id]) return sc;
          var entry = byId[sc.id] || {};
          return {
            id: sc.id,
            name: sc.name || entry.name || sc.id,
            era: sc.era || entry.era || '',
            role: sc.role || entry.role || '',
            _officialRef: true,
            _officialSha256: entry.sha256 || ''
          };
        });
      }
    }
    var mapRefId = _matchOfficialMapId(pSource.map, preferredSid);
    var mapDataRefId = _matchOfficialMapId(pSource.mapData, preferredSid);
    var hasIndices = Object.prototype.hasOwnProperty.call(pSource, '_indices');
    if (!strippedCount && !mapRefId && !mapDataRefId && !hasIndices) return pSource;

    var view = Object.assign({}, pSource);
    if (hasIndices) delete view._indices;
    if (nextScenarios) {
      view.scenarios = nextScenarios;
      view._officialRefsStripped = true;
      for (var r = 0; r < OFFICIAL_ROW_KEYS.length; r++) {
        var rowKey = OFFICIAL_ROW_KEYS[r];
        if (!Array.isArray(pSource[rowKey]) || !pSource[rowKey].length) continue;
        var hasOfficialRow = false;
        for (var j = 0; j < pSource[rowKey].length; j++) {
          var row = pSource[rowKey][j];
          if (row && row.sid && strippedIds[row.sid]) { hasOfficialRow = true; break; }
        }
        if (hasOfficialRow) {
          view[rowKey] = pSource[rowKey].filter(function (row) { return !row || !row.sid || !strippedIds[row.sid]; });
        }
      }
    }
    if (mapRefId) {
      delete view.map;
      view._officialPMapRef = mapRefId;
    }
    if (mapDataRefId) {
      delete view.mapData;
      view._officialPMapDataRef = mapDataRefId;
    }
    return view;
  }

  // B2+：存档时若 GM.mapData 的静态地理几何与随包官方剧本逐区一致（仅动态治理/归属/兵力/民生在变），
  // 则省略 49MB 静态坐标与底图，只存动态状态 + _officialMapGeoRef；读档时一次性从官方剧本还原。
  function slimMapForSave(gmMap, sid) {
    if (!gmMap || typeof gmMap !== 'object' || !Array.isArray(gmMap.regions) || !gmMap.regions.length) return null;
    if (!sid || !byId[sid] || !officialMaps[sid]) return null;
    if (gmMap._customGeometry === true || gmMap._userEditedGeometry === true) return null;
    var refMap = officialMaps[sid];
    if (!Array.isArray(refMap.regions) || refMap.regions.length !== gmMap.regions.length) return null;
    for (var i = 0; i < gmMap.regions.length; i++) {
      var gr = gmMap.regions[i], rr = refMap.regions[i];
      if (!gr || !rr || String(gr.id) !== String(rr.id)) return null;
    }
    var refSig = officialGeoSigs[sid] || mapGeoSignature(refMap);
    if (!refSig || mapGeoSignature(gmMap) !== refSig) return null;

    var omittedTopKeys = [];
    var skipTop = Object.create(null);
    for (var t = 0; t < MAP_STATIC_TOP_KEYS.length; t++) {
      var tk = MAP_STATIC_TOP_KEYS[t];
      if (!Object.prototype.hasOwnProperty.call(gmMap, tk)) continue;
      if (tk === 'items' || Object.prototype.hasOwnProperty.call(refMap, tk)) {
        skipTop[tk] = 1;
        omittedTopKeys.push(tk);
      }
    }
    var skipReg = Object.create(null);
    for (var g = 0; g < REGION_STATIC_GEO_KEYS.length; g++) skipReg[REGION_STATIC_GEO_KEYS[g]] = 1;

    var omittedRegSet = Object.create(null);
    var slimRegions = new Array(gmMap.regions.length);
    for (var idx = 0; idx < gmMap.regions.length; idx++) {
      var srcReg = gmMap.regions[idx];
      var refReg = refMap.regions[idx];
      var dstReg = {};
      var rKeys = Object.keys(srcReg);
      for (var rk = 0; rk < rKeys.length; rk++) {
        var key = rKeys[rk];
        if (skipReg[key] && (Object.prototype.hasOwnProperty.call(refReg, key) || key === 'points' || key === 'coords' || key === 'polygon')) {
          omittedRegSet[key] = 1;
          continue;
        }
        var rv = srcReg[key];
        if (typeof rv === 'function') continue;
        dstReg[key] = _cloneVal(rv);
      }
      slimRegions[idx] = dstReg;
    }

    var slim = {};
    var mKeys = Object.keys(gmMap);
    for (var mk = 0; mk < mKeys.length; mk++) {
      var mKey = mKeys[mk];
      if (mKey === 'regions' || skipTop[mKey]) continue;
      var mv = gmMap[mKey];
      if (typeof mv === 'function') continue;
      slim[mKey] = _cloneVal(mv);
    }
    slim.regions = slimRegions;
    slim._officialMapGeoRef = {
      v: 1,
      sid: sid,
      sha256: (byId[sid] && byId[sid].sha256) || '',
      regionCount: refMap.regions.length,
      sig: refSig,
      omittedTopKeys: omittedTopKeys,
      omittedRegionKeys: Object.keys(omittedRegSet)
    };
    return slim;
  }

  // 读档一次性还原：载入所需官方剧本，补全被省略的 GM.mapData 静态几何、P.scenarios 完整剧本与 P.map/P.mapData 模板。
  async function hydrateLoadedWorld(targetP, targetGM) {
    if (!targetP || !targetGM) return false;
    var geoRef = targetGM.mapData && targetGM.mapData._officialMapGeoRef;
    var activeSid = String(targetGM.sid || '');
    var needIds = Object.create(null);
    if (geoRef && geoRef.sid) needIds[geoRef.sid] = true;
    if (targetP._officialPMapRef) needIds[targetP._officialPMapRef] = true;
    if (targetP._officialPMapDataRef) needIds[targetP._officialPMapDataRef] = true;
    if (activeSid) {
      if (!Object.keys(byId).length) indexManifest();
      if (byId[activeSid]) {
        var existingSc = Array.isArray(targetP.scenarios)
          ? targetP.scenarios.find(function (s) { return s && s.id === activeSid; })
          : null;
        if (!existingSc || existingSc._officialRef === true || existingSc._lazyOfficial === true) {
          needIds[activeSid] = true;
        }
      }
    }
    var idsToLoad = Object.keys(needIds);
    var hasStrippedScenarios = !!(targetP._officialRefsStripped || (Array.isArray(targetP.scenarios) && targetP.scenarios.some(function (s) { return s && s._officialRef === true; })));
    if (!idsToLoad.length && !hasStrippedScenarios) return false;

    if (!Object.keys(byId).length) {
      try { await ready(); } catch (_e) { /* 无 manifest 时尽量用内存已载公式 */ }
    }
    for (var i = 0; i < idsToLoad.length; i++) {
      var sid = idsToLoad[i];
      if (byId[sid]) await ensure(sid);
    }

    // 1. 还原 GM.mapData 静态地理几何（保留全部存档动态治理/归属/人口/兵力字段）
    if (geoRef && geoRef.sid) {
      var refMap = officialMaps[geoRef.sid];
      if (!refMap || !Array.isArray(refMap.regions)) {
        throw new Error('官方地图模板不可用，无法还原存档几何：' + geoRef.sid);
      }
      var refById = Object.create(null);
      for (var r = 0; r < refMap.regions.length; r++) {
        if (refMap.regions[r] && refMap.regions[r].id != null) refById[String(refMap.regions[r].id)] = refMap.regions[r];
      }
      var topKeys = Array.isArray(geoRef.omittedTopKeys) ? geoRef.omittedTopKeys : MAP_STATIC_TOP_KEYS;
      for (var t = 0; t < topKeys.length; t++) {
        var tk = topKeys[t];
        if (tk === 'items') continue;
        if (!Object.prototype.hasOwnProperty.call(targetGM.mapData, tk) && Object.prototype.hasOwnProperty.call(refMap, tk)) {
          targetGM.mapData[tk] = _cloneVal(refMap[tk]);
        }
      }
      var regKeys = Array.isArray(geoRef.omittedRegionKeys) ? geoRef.omittedRegionKeys : REGION_STATIC_GEO_KEYS;
      var gmRegions = Array.isArray(targetGM.mapData.regions) ? targetGM.mapData.regions : [];
      for (var ri = 0; ri < gmRegions.length; ri++) {
        var gr = gmRegions[ri];
        if (!gr) continue;
        var rr = (gr.id != null && refById[String(gr.id)]) || refMap.regions[ri];
        if (!rr) continue;
        for (var gk = 0; gk < regKeys.length; gk++) {
          var key = regKeys[gk];
          if (!Object.prototype.hasOwnProperty.call(gr, key) && Object.prototype.hasOwnProperty.call(rr, key)) {
            gr[key] = _cloneVal(rr[key]);
          }
        }
      }
      delete targetGM.mapData._officialMapGeoRef;
    }

    // 2. 还原 P.scenarios 中的官方剧本（当前局用完整对象，其余官方剧本保留轻量占位）
    if (Array.isArray(targetP.scenarios)) {
      var seenIds = Object.create(null);
      targetP.scenarios = targetP.scenarios.map(function (sc) {
        if (!sc || !sc.id) return sc;
        seenIds[sc.id] = true;
        if (sc._officialRef === true) {
          if (sc.id === activeSid && loadedScenarios[activeSid]) return loadedScenarios[activeSid];
          var entry = byId[sc.id];
          return entry ? makePlaceholder(entry) : sc;
        }
        return sc;
      });
      if (activeSid && loadedScenarios[activeSid] && !seenIds[activeSid]) {
        targetP.scenarios.push(loadedScenarios[activeSid]);
      }
    } else if (activeSid && loadedScenarios[activeSid]) {
      targetP.scenarios = [loadedScenarios[activeSid]];
    }
    delete targetP._officialRefsStripped;

    // 3. 还原被省略的 P.map / P.mapData 模板引用（独立副本，绝不与 GM.mapData 共享）
    var restoredMapSid = targetP._officialPMapRef || '';
    if (restoredMapSid) {
      var pm = officialMaps[restoredMapSid];
      if (pm && !targetP.map) targetP.map = _cloneVal(pm);
      delete targetP._officialPMapRef;
    }
    if (targetP._officialPMapDataRef) {
      var mapDataSid = targetP._officialPMapDataRef;
      var pmd = officialMaps[mapDataSid];
      if (pmd && !targetP.mapData) targetP.mapData = (targetP.map && restoredMapSid === mapDataSid) ? targetP.map : _cloneVal(pmd);
      delete targetP._officialPMapDataRef;
    }
    return true;
  }

  global.TMOfficialScenarioLoader = {
    ready: ready,
    ensure: ensure,
    isLazy: isLazy,
    hasMap: hasMap,
    counts: counts,
    entry: manifestEntry,
    reconcile: reconcile,
    isMetadataReady: function(){ return metadataReady; },
    mapGeoSignature: mapGeoSignature,
    isUnmodifiedOfficial: isUnmodifiedOfficial,
    getOfficialMap: getOfficialMap,
    slimProjectForPersistence: slimProjectForPersistence,
    slimMapForSave: slimMapForSave,
    hydrateLoadedWorld: hydrateLoadedWorld
  };

  if (typeof global.addEventListener === 'function') {
    global.addEventListener('tm:p-restored', function(){
      entries().forEach(function(entry){
        if (!entry || !entry.id) return;
        var current = currentScenario(entry.id);
        if (isActiveScenario(entry.id)) {
          var loadedActive = loadedScenarios[entry.id];
          if (isFullScenario(loadedActive)) {
            if (current !== loadedActive) {
              removeScenario(entry.id);
              global.P.scenarios.push(loadedActive);
            }
            return;
          }
          if (isFullScenario(current)) {
            loadedScenarios[entry.id] = current;
            deferredReconcile[entry.id] = true;
            delete loadPromises[entry.id];
            return;
          }
        }
        if (loadedScenarios[entry.id] && current !== loadedScenarios[entry.id]) {
          delete loadedScenarios[entry.id];
          delete loadPromises[entry.id];
        }
      });
      // 同步复位，保证恢复事件后的下一次剧本列表渲染不会看到旧官方副本。
      reconcile();
      var activeId = global.GM && global.GM.running && global.GM.sid;
      if (activeId && byId[activeId] && isLazy(activeId)) ensure(activeId).catch(function(){});
    });
  }

  ready().catch(function(){});
})(typeof window !== 'undefined' ? window : globalThis);
