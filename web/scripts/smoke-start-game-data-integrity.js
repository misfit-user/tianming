#!/usr/bin/env node
/* eslint-env node */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const HEADLESS = path.join(__dirname, 'headless-smoke.js');
const SID = 'sc-tianqi7-1627';
const START_VM_TIMEOUT_MS = 30000;

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function loadHeadlessHelpers() {
  const source = fs.readFileSync(HEADLESS, 'utf8')
    .replace(/^#![^\n]*\n/, '')
    .replace(/\nmain\(\);\s*$/, '\nreturn { makeStubs, parseIndexHtmlScripts };');
  const factory = new Function('require', 'process', '__dirname', '__filename', 'module', 'exports', source);
  return factory(require, process, __dirname, HEADLESS, { exports: {} }, {});
}

const helpers = loadHeadlessHelpers();

function installNodeExtras(win) {
  // Match Electron native encoding/checksum APIs; legacy fallbacks have their own canonical-UTF8 smoke.
  win.TextEncoder = TextEncoder;
  win.TextDecoder = TextDecoder;
  win.crypto = require('crypto').webcrypto;
  // The Electron codec uses these native Web APIs as a group. Keep legacy
  // no-compression behavior in the dedicated storage fallback tests.
  Object.assign(win, { Blob, Response, CompressionStream, DecompressionStream });
  assert(win.Blob === Blob && win.Response === Response
    && win.CompressionStream === CompressionStream && win.DecompressionStream === DecompressionStream
    && [win.Blob, win.Response, win.CompressionStream, win.DecompressionStream].every(api => typeof api === 'function'),
    'integration fixture requires the actual native save codec APIs');
  assert(typeof win.TextEncoder === 'function' && typeof win.TextDecoder === 'function'
    && win.crypto && win.crypto.subtle && typeof win.crypto.subtle.digest === 'function',
    'integration fixture requires native UTF-8 and Web Crypto APIs');
  win.location.href = 'http://localhost/index.html';
  win.location.search = '';
  win.document.body.insertAdjacentHTML = function () {};
  win.document.head.insertAdjacentHTML = function () {};
  win.document.documentElement.insertAdjacentHTML = function () {};
  win.AbortController = class {
    constructor() {
      this.signal = { aborted: false, addEventListener() {}, removeEventListener() {} };
    }
    abort() { this.signal.aborted = true; }
  };
  win.fetch = function () {
    return Promise.resolve({
      ok: true,
      status: 200,
      headers: { get() { return ''; } },
      text() { return Promise.resolve('{"ok":true}'); },
      json() {
        return Promise.resolve({
          choices: [{ message: { content: '{"ok":true,"summary":"mock start prewarm"}' } }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }
        });
      }
    });
  };
}

async function verifyNativeSaveCodec(sandbox) {
  assert(sandbox.SaveCompression.supported && sandbox.SaveCompression.decompressionSupported,
    'the production save codec must detect native compression and decompression');
  const text = JSON.stringify({ text: '完整保存与🙂\n'.repeat(512), zero: 0, empty: '', array: [1, null, false] });
  const compressed = await sandbox.SaveCompression.compress(text);
  assert(compressed instanceof Blob && compressed instanceof sandbox.Blob, 'production compression must return a real native Blob, never its string fallback');
  assert(compressed.size > 0 && compressed.size < new TextEncoder().encode(text).byteLength, 'real gzip must reduce this repeated fixture');
  const bytes = new Uint8Array(await new sandbox.Response(compressed).arrayBuffer());
  assert(bytes.byteLength === compressed.size && bytes[0] === 0x1f && bytes[1] === 0x8b, 'native Response must expose the actual gzip bytes');
  assert(await sandbox.SaveCompression.decompress(compressed) === text, 'the production native codec must restore the entire exact JSON');
  console.log('[native-save-codec] PASS gzip Blob and exact production roundtrip');
}

function ownGameTimers(win) {
  let disposed = false;
  const timeouts = new Set(), intervals = new Set(), immediates = new Set(), frames = new Set();
  function clearTimer(id) { if (timeouts.delete(id) || intervals.delete(id) || frames.delete(id)) clearTimeout(id); }
  win.setTimeout = function(fn, ms, ...args) {
    if (disposed) return null;
    if (typeof fn !== 'function') return setTimeout(fn, ms, ...args);
    const id = setTimeout(function() { timeouts.delete(id); if (!disposed) fn(...args); }, ms);
    timeouts.add(id); return id;
  };
  win.clearTimeout = clearTimer;
  win.setInterval = function(fn, ms, ...args) {
    if (disposed) return null;
    if (typeof fn !== 'function') return setInterval(fn, ms, ...args);
    const id = setInterval(function() { if (!disposed) fn.apply(this, args); }, ms);
    intervals.add(id); return id;
  };
  win.clearInterval = clearTimer;
  win.setImmediate = function(fn, ...args) {
    if (disposed) return null;
    if (typeof fn !== 'function') return setImmediate(fn, ...args);
    const id = setImmediate(function() { immediates.delete(id); if (!disposed) fn.apply(this, args); });
    immediates.add(id); return id;
  };
  win.clearImmediate = function(id) { if (immediates.delete(id)) clearImmediate(id); };
  // Preserve makeStubs' host timeout-backed frame semantics (16ms, no timestamp).
  win.requestAnimationFrame = function(fn) {
    if (disposed) return null;
    if (typeof fn !== 'function') return setTimeout(fn, 16);
    const id = setTimeout(function() { frames.delete(id); if (!disposed) fn.call(this); }, 16);
    frames.add(id); return id;
  };
  win.cancelAnimationFrame = clearTimer;
  win = null;
  return function dispose() {
    const remaining = { timeouts: timeouts.size, intervals: intervals.size, immediates: immediates.size, frames: frames.size };
    disposed = true;
    timeouts.forEach(clearTimeout); intervals.forEach(clearInterval); immediates.forEach(clearImmediate); frames.forEach(clearTimeout);
    timeouts.clear(); intervals.clear(); immediates.clear(); frames.clear();
    return remaining;
  };
}

const compiledScripts = new Map(); // Reuse parsed code only; every case still owns a fresh world and VM.
// The files are immutable during this process; only parsed code is shared, never VM state.
const bootScripts = new Map();
function getBootScripts(selectedSid) {
  if (bootScripts.has(selectedSid)) return bootScripts.get(selectedSid);
  const scripts = helpers.parseIndexHtmlScripts({ includeLazyScenarios: false });
  const cutoff = scripts.findIndex((src) => path.basename(src) === 'tm-test-harness.js');
  const loadScripts = cutoff >= 0 ? scripts.slice(0, cutoff) : scripts;
  if (selectedSid !== null) {
  // A browser lazy-loads the complete selected world, not every unrelated official scenario.
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'bundled-scenarios/manifest.json'), 'utf8'));
  const selected = catalog.entries.find(entry => entry.id === selectedSid);
  assert(selected && selected.scriptUrl, 'selected official scenario is required');
  const data = fs.readFileSync(path.join(ROOT, selected.scriptUrl));
  assert(data.length === selected.bytes && require('crypto').createHash('sha256').update(data).digest('hex') === selected.sha256, 'entire selected scenario must match its pinned source');
  if (!loadScripts.includes(selected.scriptUrl)) loadScripts.push(selected.scriptUrl);
  }

  bootScripts.set(selectedSid, Object.freeze(loadScripts));
  return bootScripts.get(selectedSid);
}
let disposeGame = function() {};
function loadGame(selectedSid = SID, storage, isolatedBoot) {
  // Each case owns a VM. Release its timers before the next complete game boots.
  disposeGame();
  const env = helpers.makeStubs();
  disposeGame = ownGameTimers(env.win);
  installNodeExtras(env.win);
  if (storage) { env.win.indexedDB=storage.indexedDB; env.win.localStorage=storage.localStorage; }
  if (isolatedBoot) {
    env.win.location=isolatedBoot.location;
    env.win.__tmRefereeOfflineShelf=isolatedBoot.shelf;
  }
  const sandbox = vm.createContext(env.win);
  const loadScripts = getBootScripts(selectedSid);

  loadScripts.forEach((src) => {
    const abs = path.join(ROOT, src);
    assert(fs.existsSync(abs), 'script missing: ' + src);
    let compiled = compiledScripts.get(src);
    if (!compiled) {
      const code = fs.readFileSync(abs, 'utf8');
      compiled = new vm.Script(code, { filename: src, displayErrors: true });
      compiledScripts.set(src, compiled);
    }
    const scriptNode = sandbox.document.createElement('script');
    scriptNode.src = new URL(src, 'http://localhost/index.html').href;
    sandbox.document.currentScript = scriptNode;
    try { compiled.runInContext(sandbox, { displayErrors: true, timeout: 10000 }); } finally { sandbox.document.currentScript = null; }
  });

  vm.runInContext(`
    showLoading = function(){};
    hideLoading = function(){};
    toast = function(){};
    generateMemorials = function(){};
    var __smokeRealEnterGame = typeof enterGame === 'function' ? enterGame : null;
    enterGame = function(){
      window.__entered = true;
      if (__smokeRealEnterGame) return __smokeRealEnterGame.apply(this, arguments);
    };
    window.__smokeRealAiDeepReadScenario = typeof aiDeepReadScenario === 'function' ? aiDeepReadScenario : null;
    aiDeepReadScenario = async function(){ window.__aiDeepRead = true; };
    aiPlanScenarioForInference = async function(){ window.__aiPlan = true; };
    aiPlanFactionMatrix = async function(){ window.__aiMatrix = true; };
    aiPlanFirstTurnEvents = async function(){ window.__aiFirstTurn = true; };
    if (!P.ai) P.ai = {};
    P.ai.key = 'mock-key';
    P.ai.url = 'http://mock.local/v1/chat/completions';
    P.ai.model = 'mock-model';
  `, sandbox);

  return sandbox;
}

// 天启官方地图(43 陆地块)在独立 scenario JSON 内·官方 bundle 为省体积剥离了地图·真游戏运行时另行 fetch 加载。
//   headless 测试 fetch 被桩(不真拉)·故须显式从磁盘读入地图并挂到已注册剧本上——否则地图数据根本不在 sandbox·
//   doActualStart 无图可绑·mapRegions 必 0(那是 harness 缺数据·非开局绑图逻辑之过)。读入后即可真正验证"开局是否正确绑图"。
const TIANQI_MAP_SOURCE = (function () {
  try {
    const p = path.join(ROOT, '..', 'scenarios', '天启七年·九月（官方）.json');
    if (!fs.existsSync(p)) return null;
    const sc = JSON.parse(fs.readFileSync(p, 'utf8'));
    const hasRegions = (m) => m && Array.isArray(m.regions) && m.regions.length >= 40;
    return { mapJSON: hasRegions(sc.map) ? JSON.stringify(sc.map) : null, mapDataJSON: hasRegions(sc.mapData) ? JSON.stringify(sc.mapData) : null };
  } catch (e) { return null; }
})();

function attachTianqiMap(sandbox) {
  if (!TIANQI_MAP_SOURCE || !TIANQI_MAP_SOURCE.mapJSON) return false;
  sandbox.__tianqiMapJSON = TIANQI_MAP_SOURCE.mapJSON;
  sandbox.__tianqiMapDataJSON = TIANQI_MAP_SOURCE.mapDataJSON || sandbox.__tianqiMapJSON;
  return vm.runInContext(`(function(){
    if (typeof findScenarioById !== 'function') return false;
    var sc = findScenarioById('${SID}');
    if (!sc) return false;
    var need = function(m){ return !m || !Array.isArray(m.regions) || m.regions.length < 40; };
    if (need(sc.map)) sc.map = JSON.parse(__tianqiMapJSON);
    if (need(sc.mapData)) sc.mapData = JSON.parse(__tianqiMapDataJSON);
    return Array.isArray(sc.map.regions) && sc.map.regions.length >= 40;
  })()`, sandbox);
}

function countState(sandbox) {
  const gm = sandbox.GM || {};
  const vars = gm.vars && typeof gm.vars === 'object' ? Object.keys(gm.vars).length : 0;
  const mapRegions = gm.mapData && Array.isArray(gm.mapData.regions) ? gm.mapData.regions.length : 0;
  const guoku = gm.guoku || {};
  const neitang = gm.neitang || {};
  const pop = gm.population || {};
  const national = pop.national || {};
  const hukou = gm.hukou || {};
  const corruption = gm.corruption || {};
  const minxin = gm.minxin || {};
  const huangquan = gm.huangquan || {};
  const huangwei = gm.huangwei || {};

  function firstNumber() {
    for (let i = 0; i < arguments.length; i++) {
      const v = arguments[i];
      if (typeof v === 'number' && Number.isFinite(v)) return v;
    }
    return 0;
  }

  return {
    chars: Array.isArray(gm.chars) ? gm.chars.length : 0,
    facs: Array.isArray(gm.facs) ? gm.facs.length : 0,
    vars,
    mapRegions,
    guokuMoney: firstNumber(
      guoku.ledgers && guoku.ledgers.money && guoku.ledgers.money.stock,
      guoku.stockMoney,
      guoku.money,
      guoku.balance
    ),
    neitangMoney: firstNumber(
      neitang.ledgers && neitang.ledgers.money && neitang.ledgers.money.stock,
      neitang.stockMoney,
      neitang.money,
      neitang.balance
    ),
    populationMouths: firstNumber(
      national.mouths,
      national.total,
      hukou.registeredTotal
    ),
    corruptionIndex: firstNumber(corruption.trueIndex, corruption.perceivedIndex, corruption.index, corruption.value),
    minxinIndex: firstNumber(minxin.trueIndex, minxin.perceivedIndex, minxin.index, minxin.value),
    huangquanIndex: firstNumber(huangquan.index, huangquan.trueIndex, huangquan.value),
    huangweiIndex: firstNumber(huangwei.index, huangwei.trueIndex, huangwei.value),
    useAIGeo: !!gm._useAIGeo,
    entered: !!sandbox.__entered,
    aiDeepRead: !!sandbox.__aiDeepRead,
    aiPlan: !!sandbox.__aiPlan,
    aiMatrix: !!sandbox.__aiMatrix,
    aiFirstTurn: !!sandbox.__aiFirstTurn
  };
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runCase(label, setup, expect) {
  const sandbox = loadGame();
  setup(sandbox);
  attachTianqiMap(sandbox);   // 显式挂入天启地图(bundle 剥离·真游戏 fetch·headless 须补)·方能验开局绑图
  vm.runInContext(`doActualStart('${SID}')`, sandbox, { timeout: START_VM_TIMEOUT_MS });
  await delay(120);
  await verifyNativeSaveCodec(sandbox);
  const state = countState(sandbox);
  expect(state);
  console.log('[smoke-start-game-data-integrity] ' + label + ' PASS ' + JSON.stringify(state));
}

async function runBackgroundPrewarmCase() {
  const sandbox = loadGame();
  attachTianqiMap(sandbox);
  vm.runInContext(`(function(){
    var sc = findScenarioById('${SID}');
    sc.isFullyDetailed = false;
    sc.aiAutoEnrich = true;
    var target = sc.characters && sc.characters[0];
    window.__staleTargetName = target && target.name;
    if (target) { target.location = '旧地'; target._locationNeedAI = true; }
    window.__resolveStartAudit = null;
    window.__startAuditCalled = false;
    window.__lateDeepReadCalled = false;
    callAISmart = function(){
      window.__startAuditCalled = true;
      return new Promise(function(resolve){ window.__resolveStartAudit = resolve; });
    };
    aiDeepReadScenario = async function(){ window.__lateDeepReadCalled = true; };
    aiPlanScenarioForInference = async function(){};
    aiPlanFactionMatrix = async function(){};
    aiPlanFirstTurnEvents = async function(){};
  })()`, sandbox);

  vm.runInContext(`doActualStart('${SID}')`, sandbox, { timeout: START_VM_TIMEOUT_MS });
  assert(sandbox.__entered === true, 'background prewarm blocked enterGame');
  assert(sandbox.GM && sandbox.GM._aiScenarioDigest && sandbox.GM._aiScenarioDigest._fromScenarioText === true,
    'background prewarm did not seed local digest before enterGame');
  await delay(30);
  assert(sandbox.__startAuditCalled === true && typeof sandbox.__resolveStartAudit === 'function',
    'background logic audit did not start asynchronously');

  const targetBefore = sandbox.GM.chars.find((c) => c && c.name === sandbox.__staleTargetName);
  assert(targetBefore && targetBefore.location === '旧地', 'background test target was not initialized');
  sandbox.GM.turn = 2; // 玩家已推进；晚到 T1 结果必须作废
  sandbox.__resolveStartAudit(JSON.stringify({
    locations: [{ name: sandbox.__staleTargetName, location: '晚到新地', reason: 'smoke' }],
    fixes: [], notes: []
  }));
  await delay(30);
  const targetAfter = sandbox.GM.chars.find((c) => c && c.name === sandbox.__staleTargetName);
  assert(targetAfter.location === '旧地', 'stale background audit mutated a later turn');
  assert(sandbox.__lateDeepReadCalled === false, 'stale background pipeline continued after turn changed');
  console.log('[smoke-start-game-data-integrity] background-prewarm-nonblocking-and-stale-safe PASS');
}

async function runDeepReadImmutableConfigCase() {
  const sandbox = loadGame();
  attachTianqiMap(sandbox);
  vm.runInContext(`doActualStart('${SID}')`, sandbox, { timeout: START_VM_TIMEOUT_MS });
  await delay(40);
  vm.runInContext(`(function(){
    var sc = findScenarioById('${SID}');
    sc.isFullyDetailed = false;
    sc.aiAutoEnrich = true;
    GM.turn = 1;
    GM._aiScenarioDigest = { _fromScenarioText: true };
    P.conf.aiDeepReadConcurrency = 1;
    P.ai.key = 'immutable-key';
    P.ai.url = 'http://immutable.local/v1';
    P.ai.model = 'immutable-model';
    window.__immutableDeepReadRequests = [];
    fetch = function(url, opts){
      if (String(url || '').indexOf('/chat/completions') < 0) {
        return Promise.resolve({
          ok: false,
          status: 404,
          headers: { get: function(){ return ''; } },
          text: function(){ return Promise.resolve(''); },
          json: function(){ return Promise.resolve({}); }
        });
      }
      var body = JSON.parse(opts.body);
      window.__immutableDeepReadRequests.push({
        url: String(url),
        authorization: opts.headers.Authorization,
        model: body.model
      });
      if (window.__immutableDeepReadRequests.length === 1) {
        P.ai.key = 'rotated-key';
        P.ai.url = 'http://rotated.local/v1';
        P.ai.model = 'rotated-model';
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: function(){ return Promise.resolve({ choices: [{ message: { content: '{}' } }] }); }
      });
    };
  })()`, sandbox);
  const result = await Promise.race([
    vm.runInContext(`window.__smokeRealAiDeepReadScenario({ background: true, requestTimeoutMs: 2000 })`, sandbox)
      .then(function(){ return 'settled'; }),
    delay(5000).then(function(){ return 'hung'; })
  ]);
  assert(result === 'settled', 'deep-read immutable-config smoke did not settle');
  const requests = sandbox.__immutableDeepReadRequests;
  assert(Array.isArray(requests) && requests.length === 27, 'deep read did not issue the expected 27 requests: ' + (requests && requests.length));
  assert(requests.every((request) => request.authorization === 'Bearer immutable-key'), 'deep read mixed a rotated API key into the same session');
  assert(requests.every((request) => request.url === 'http://immutable.local/v1/chat/completions'), 'deep read mixed a rotated endpoint into the same session');
  assert(requests.every((request) => request.model === 'immutable-model'), 'deep read mixed a rotated model into the same session');
  console.log('[smoke-start-game-data-integrity] deepread-config-is-immutable PASS');
}

async function runDeepReadStaleCallCase() {
  const sandbox = loadGame();
  attachTianqiMap(sandbox);
  vm.runInContext(`doActualStart('${SID}')`, sandbox, { timeout: START_VM_TIMEOUT_MS });
  await delay(40);
  vm.runInContext(`(function(){
    var sc = findScenarioById('${SID}');
    sc.isFullyDetailed = false;
    sc.aiAutoEnrich = true;
    GM.turn = 1;
    GM._aiScenarioDigest = { _fromScenarioText: true };
    P.conf.aiDeepReadConcurrency = 1;
    P.ai.key = 'stale-key';
    P.ai.url = 'http://stale.local/v1';
    P.ai.model = 'stale-model';
    window.__staleDeepReadFetchCalls = 0;
    window.__staleDeepReadSignals = [];
    AbortController = function(){
      var listeners = [];
      this.signal = {
        aborted: false,
        addEventListener: function(type, listener){ if (type === 'abort') listeners.push(listener); },
        removeEventListener: function(type, listener){
          if (type !== 'abort') return;
          listeners = listeners.filter(function(candidate){ return candidate !== listener; });
        }
      };
      this.abort = function(){
        if (this.signal.aborted) return;
        this.signal.aborted = true;
        listeners.slice().forEach(function(listener){ listener(); });
      };
    };
    fetch = function(url, opts){
      if (String(url || '').indexOf('/chat/completions') < 0) {
        return Promise.resolve({
          ok: false,
          status: 404,
          headers: { get: function(){ return ''; } },
          text: function(){ return Promise.resolve(''); },
          json: function(){ return Promise.resolve({}); }
        });
      }
      window.__staleDeepReadFetchCalls += 1;
      window.__staleDeepReadSignals.push(opts.signal);
      return new Promise(function(resolve, reject){
        function abort(){ var error = new Error('aborted'); error.name = 'AbortError'; reject(error); }
        if (opts.signal && opts.signal.aborted) abort();
        else if (opts.signal) opts.signal.addEventListener('abort', abort);
      });
    };
  })()`, sandbox);

  const pending = vm.runInContext(
    `window.__smokeRealAiDeepReadScenario({ background: true, requestTimeoutMs: 5000 })`,
    sandbox
  );
  for (let i = 0; i < 20 && sandbox.__staleDeepReadFetchCalls === 0; i++) await delay(20);
  assert(sandbox.__staleDeepReadFetchCalls === 1, 'deep-read stale-call smoke did not start exactly one queued request');
  sandbox.P.ai.key = 'replacement-key';
  sandbox.GM.turn = 2;
  const result = await Promise.race([
    pending.then(function(){ return 'settled'; }),
    delay(1500).then(function(){ return 'hung'; })
  ]);
  assert(result === 'settled', 'stale deep-read request was not aborted promptly');
  assert(sandbox.__staleDeepReadSignals[0] && sandbox.__staleDeepReadSignals[0].aborted === true,
    'stale deep-read fetch did not receive an abort signal');
  assert(sandbox.__staleDeepReadFetchCalls === 1, 'stale deep-read worker continued queueing requests or retried after abort');
  console.log('[smoke-start-game-data-integrity] deepread-stale-call-aborts-and-stops-queue PASS');
}

async function runFastStartGateCase() {
  const sandbox = loadGame();
  attachTianqiMap(sandbox);
  vm.runInContext(`
    P.conf.gameMode = 'yanyi';
    // This case isolates the fast-start gate; lazy-loader behavior has its own VM smoke.
    window.TMOfficialScenarioLoader = null;
    window.__openingCeremonyShown = false;
    window.__modelDetectStarted = false;
    _tmShowOpeningCeremony = function(){ window.__openingCeremonyShown = true; };
    detectModelContextSize = function(){
      window.__modelDetectStarted = true;
      return new Promise(function(){});
    };
  `, sandbox);
  const result = await Promise.race([
    sandbox.startGame(SID).then(() => 'returned'),
    delay(100).then(() => 'blocked')
  ]);
  assert(result === 'returned', 'startGame waited for model detection/artificial loading stages');
  assert(sandbox.__modelDetectStarted === true, 'model detection was not launched in background');
  assert(sandbox.__openingCeremonyShown === true, 'fast start did not continue to opening ceremony');
  console.log('[smoke-start-game-data-integrity] fast-start-skips-artificial-and-model-waits PASS');
}

async function runStartRequestRaceCase() {
  const sandbox = loadGame();
  attachTianqiMap(sandbox);
  vm.runInContext(`
    window.__ensureResolvers = [];
    window.__ceremonyTokens = [];
    window.__raceToasts = [];
    window.TMOfficialScenarioLoader = {
      ready: function(){ return Promise.resolve(); },
      isLazy: function(){ return true; },
      ensure: function(){ return new Promise(function(resolve){ window.__ensureResolvers.push(resolve); }); },
      entry: function(){ return { id: '${SID}' }; }
    };
    _tmShowOpeningCeremony = function(sc, sid, token){ window.__ceremonyTokens.push({ sid: sid, token: token }); };
    toast = function(message){ window.__raceToasts.push(String(message)); };
  `, sandbox);

  const first = sandbox.startGame(SID);
  await delay(5);
  assert(sandbox.__ensureResolvers.length === 1, 'first start did not enter lazy load');
  const second = sandbox.startGame(SID);
  await delay(5);
  assert(sandbox.__ensureResolvers.length === 2, 'double start did not reach two independent lazy loads');
  sandbox.__ensureResolvers[1]();
  await second;
  assert(sandbox.__ceremonyTokens.length === 1, 'latest start request did not reach ceremony exactly once');
  sandbox.__ensureResolvers[0]();
  await first;
  assert(sandbox.__ceremonyTokens.length === 1, 'stale start request reached ceremony after a newer request');
  const startErrors = sandbox.__raceToasts.filter((message) => /剧本加载失败|未找到|史实检查失败/.test(message));
  assert(startErrors.length === 0, 'stale start request emitted a user-visible start error: ' + JSON.stringify(startErrors));
  console.log('[smoke-start-game-data-integrity] latest-start-request-wins PASS');
}

async function runLazyLoadFailureUnlockCase() {
  const sandbox = loadGame();
  attachTianqiMap(sandbox);
  vm.runInContext(`
    window.__unlockEnsureCalls = 0;
    window.__unlockHideCalls = 0;
    window.__unlockCeremonies = 0;
    window.__unlockToasts = [];
    var __unlockPage = _$('scn-page');
    __unlockPage.classList = (function(){
      var classes = Object.create(null);
      return {
        add: function(name){ classes[name] = true; },
        remove: function(name){ delete classes[name]; },
        toggle: function(name){ if (classes[name]) delete classes[name]; else classes[name] = true; },
        contains: function(name){ return classes[name] === true; }
      };
    })();
    window.TMOfficialScenarioLoader = {
      ready: function(){ return Promise.resolve(); },
      isLazy: function(){ return true; },
      ensure: function(){
        window.__unlockEnsureCalls += 1;
        return window.__unlockEnsureCalls === 1
          ? Promise.reject(new Error('simulated official scenario timeout'))
          : Promise.resolve(findScenarioById('${SID}'));
      },
      entry: function(){ return { id: '${SID}' }; }
    };
    hideLoading = function(){ window.__unlockHideCalls += 1; };
    toast = function(message){ window.__unlockToasts.push(String(message)); };
    _tmShowOpeningCeremony = function(){ window.__unlockCeremonies += 1; };
  `, sandbox);

  await sandbox.startGame(SID);
  const page = sandbox.document.getElementById('scn-page');
  assert(page && page.classList.contains('show'), 'failed lazy load did not restore the scenario selection page');
  assert(page.style.pointerEvents === '', 'failed lazy load left the scenario page interaction-locked');
  assert(sandbox.__unlockHideCalls >= 1, 'failed lazy load did not hide the loading overlay');
  assert(sandbox.__unlockCeremonies === 0, 'failed lazy load continued into the opening ceremony');
  assert(sandbox.__unlockToasts.some((message) => message.includes('simulated official scenario timeout')),
    'failed lazy load did not explain the timeout');

  await sandbox.startGame(SID);
  assert(sandbox.__unlockEnsureCalls === 2, 'retry did not re-enter official scenario loading');
  assert(sandbox.__unlockCeremonies === 1, 'a retry after load failure remained locked out');
  console.log('[smoke-start-game-data-integrity] lazy-load-failure-unlocks-and-retries PASS');
}

async function runStrictHistoryFastPathCase() {
  const sandbox = loadGame();
  vm.runInContext(`
    P.conf.gameMode = 'strict_hist';
    P.scenarios.push({
      id: 'smoke-custom-history',
      name: 'Custom history smoke',
      era: 'Test era',
      role: 'Test role',
      background: 'Custom scenario',
      opening: 'This deliberately long opening text exceeds fifty characters so strict history mode must audit it before the ceremony is shown to the player.',
      overview: 'Custom scenario overview'
    });
    validateScenario = function(){ return { valid: true, warnings: [] }; };
    window.__historyCalls = 0;
    window.__historyOpeningAtCeremony = '';
    window.__historyToasts = [];
    callAISmart = async function(){
      window.__historyCalls += 1;
      return JSON.stringify({ hasErrors: true, errorCount: 1, errors: ['smoke'], correctedText: 'Corrected historical opening text that remains long enough for the ceremony.' });
    };
    toast = function(message){ window.__historyToasts.push(String(message)); };
    _tmShowOpeningCeremony = function(sc){ window.__historyOpeningAtCeremony = sc.opening; };
  `, sandbox);
  await sandbox.startGame('smoke-custom-history');
  assert(sandbox.__historyCalls === 1, 'strict history fast path skipped the historical audit');
  assert(sandbox.__historyOpeningAtCeremony.startsWith('Corrected historical opening'), 'ceremony used the unreviewed opening text');
  console.log('[smoke-start-game-data-integrity] strict-history-fast-path-preserved PASS');
}

async function runMemorialCandidateOrderingCase() {
  const sandbox = loadGame();
  attachTianqiMap(sandbox);
  vm.runInContext(`(function(){
    var sc = findScenarioById('${SID}');
    (P.scenarios || []).forEach(function(candidate){ if (candidate && candidate.id === '${SID}') candidate.memorials = []; });
    sc.memorials = [];
    window.__scenarioMemorialLengths = (P.scenarios || []).filter(function(candidate){ return candidate && candidate.id === '${SID}'; }).map(function(candidate){ return Array.isArray(candidate.memorials) ? candidate.memorials.length : -1; });
    window.__memorialGenerateCalls = 0;
    window.__candidateSeenByMemorials = false;
    window.__candidatePlanCalls = 0;
    generateMemorials = function(){
      window.__memorialGenerateCalls += 1;
      window.__candidateSeenByMemorials = Array.isArray(GM._candidateEvents) && GM._candidateEvents.length > 0;
    };
    renderMemorials = function(){};
    aiPlanFirstTurnEvents = async function(){
      window.__candidatePlanCalls += 1;
      await Promise.resolve();
      GM._candidateEvents = [{ id: 'opening-smoke', type: 'memorial', presenter: 'Tester', payload: 'Opening event' }];
    };
    aiDeepReadScenario = async function(){};
    aiPlanScenarioForInference = async function(){};
    aiPlanFactionMatrix = async function(){};
  })()`, sandbox);
  vm.runInContext(`doActualStart('${SID}')`, sandbox, { timeout: START_VM_TIMEOUT_MS });
  assert(sandbox.__entered === true, 'candidate planning blocked enterGame');
  assert(sandbox.__memorialGenerateCalls === 0, 'AI memorial generation ran before candidate planning settled');
  sandbox.__memorialsImmediatelyAfterStart = sandbox.GM && sandbox.GM.memorials && sandbox.GM.memorials.length;
  for (let i = 0; i < 10 && sandbox.__memorialGenerateCalls === 0; i++) await delay(50);
  assert(sandbox.__memorialGenerateCalls === 1, 'candidate planning did not trigger exactly one initial memorial generation: ' + JSON.stringify({
    generated: sandbox.__memorialGenerateCalls,
    planned: sandbox.__candidatePlanCalls,
    turn: sandbox.GM && sandbox.GM.turn,
    memorials: sandbox.GM && sandbox.GM.memorials && sandbox.GM.memorials.length,
    firstMemorial: sandbox.GM && sandbox.GM.memorials && sandbox.GM.memorials[0] && {
      from: sandbox.GM.memorials[0].from,
      title: sandbox.GM.memorials[0].title,
      sid: sandbox.GM.memorials[0]._sid
    },
    immediateMemorials: sandbox.__memorialsImmediatelyAfterStart,
    scenarioMemorials: sandbox.__scenarioMemorialLengths,
    prewarm: sandbox.TM && sandbox.TM.startPrewarm
  }));
  assert(sandbox.__candidateSeenByMemorials === true, 'initial memorial generation did not see the candidate event pool');
  console.log('[smoke-start-game-data-integrity] first-turn-candidates-before-memorials PASS');
}

async function runMemorialInteractionGuardCase() {
  const sandbox = loadGame();
  attachTianqiMap(sandbox);
  vm.runInContext(`(function(){
    var sc = findScenarioById('${SID}');
    (P.scenarios || []).forEach(function(candidate){ if (candidate && candidate.id === '${SID}') candidate.memorials = []; });
    sc.memorials = [];
    window.__guardedMemorialGenerateCalls = 0;
    window.__resolveGuardedCandidates = null;
    window.__guardedStartSession = null;
    // The normal opening hook runs before the prewarm memorial fingerprint is captured.
    // Keep this a system memorial (no _sid), so late AI generation is still eligible before interaction.
    GameHooks.on('startGame:after', function(){
      GM.memorials.push({ id: 'guard-system-opening', turn: GM.turn, from: 'System Reporter',
        title: 'Opening system report', content: 'Known opening facts awaiting review.',
        type: 'report', category: '政务', status: 'pending', read: false });
    }, 1000);
    generateMemorials = function(){ window.__guardedMemorialGenerateCalls += 1; };
    renderMemorials = function(){};
    aiPlanFirstTurnEvents = function(opts){
      window.__guardedStartSession = opts && opts.session;
      return new Promise(function(resolve){
        window.__resolveGuardedCandidates = function(){
          GM._candidateEvents = [{ id: 'late-opening-smoke', type: 'memorial', presenter: 'Tester', payload: 'Late opening event' }];
          resolve();
        };
      });
    };
    aiDeepReadScenario = async function(){};
    aiPlanScenarioForInference = async function(){};
    aiPlanFactionMatrix = async function(){};
  })()`, sandbox);
  vm.runInContext(`doActualStart('${SID}')`, sandbox, { timeout: START_VM_TIMEOUT_MS });
  for (let i = 0; i < 10 && typeof sandbox.__resolveGuardedCandidates !== 'function'; i++) await delay(20);
  assert(typeof sandbox.__resolveGuardedCandidates === 'function', 'guarded candidate planner did not start');
  assert(sandbox.GM.memorials.length > 0, 'interaction guard needs the opening system memorial set');
  const initialCount = sandbox.GM.memorials.length;
  const memorial = sandbox.GM.memorials.find(row => row && row.id === 'guard-system-opening');
  const session = sandbox.__guardedStartSession;
  assert(memorial && !memorial._sid, 'fixture must be a system opening report, not a preset memorial');
  assert(session && !session.hasPresetMemorials, 'preset memorials must not bypass the interaction guard');
  assert(session.initialMemorialFingerprint === sandbox._tmStartMemorialFingerprint(sandbox.GM.memorials), 'system memorial must exist before the exact prewarm baseline is captured');
  memorial.content = String(memorial.content || '') + ' [player body edit]';
  assert(sandbox.GM.memorials.length === initialCount, 'body-only fixture must not change memorial count');
  sandbox.__resolveGuardedCandidates();
  await delay(80);
  assert(sandbox.__guardedMemorialGenerateCalls === 0, 'late candidates overwrote memorials after a body-only edit');
  console.log('[smoke-start-game-data-integrity] player-body-edit-blocks-late-initial-memorials PASS');
}

async function runScenarioSourceIsolationCase() {
  const sandbox = loadGame();
  attachTianqiMap(sandbox);
  vm.runInContext(`(function(){
    var sc = findScenarioById('${SID}');
    var fields = ['characters', 'factions', 'parties', 'classes', 'items', 'relations', 'events'];
    fields.forEach(function(field){
      if (!Array.isArray(sc[field]) || !sc[field].length) throw new Error('scenario isolation fixture missing ' + field);
      sc[field][0].__scenarioAliasKey = field;
      sc[field][0].__scenarioAliasNested = { value: 'source-' + field };
    });
    sc.rigidHistoryEvents = [{
      id: 'scenario-alias-rigid',
      name: '隔离烟测史事',
      triggerTurn: 999999,
      __scenarioAliasKey: 'rigidHistoryEvents',
      __scenarioAliasNested: { value: 'source-rigidHistoryEvents' }
    }];
    sc.globalRules = [{
      id: 'scenario-alias-rule',
      nested: { value: 'source-globalRules' }
    }];
    window.__scenarioAliasFields = fields.concat(['rigidHistoryEvents']);
    window.__scenarioAliasSource = sc;
    window.__scenarioAliasSnapshot = JSON.stringify({
      characters: sc.characters,
      factions: sc.factions,
      parties: sc.parties,
      classes: sc.classes,
      items: sc.items,
      relations: sc.relations,
      events: sc.events,
      rigidHistoryEvents: sc.rigidHistoryEvents,
      globalRules: sc.globalRules
    });
  })()`, sandbox);

  vm.runInContext(`doActualStart('${SID}')`, sandbox, { timeout: START_VM_TIMEOUT_MS });
  await delay(30);
  const firstLoad = vm.runInContext(`(function(){
    var sc = window.__scenarioAliasSource;
    var refsDistinct = true;
    var nestedDistinct = true;
    window.__scenarioAliasFields.forEach(function(field){
      var sourceRow = sc[field].filter(function(row){ return row && row.__scenarioAliasKey === field; })[0];
      var runtimeRow = (P[field] || []).filter(function(row){ return row && row.sid === '${SID}' && row.__scenarioAliasKey === field; })[0];
      if (!sourceRow || !runtimeRow || sourceRow === runtimeRow) refsDistinct = false;
      if (!sourceRow || !runtimeRow || sourceRow.__scenarioAliasNested === runtimeRow.__scenarioAliasNested) nestedDistinct = false;
      if (runtimeRow && runtimeRow.__scenarioAliasNested) runtimeRow.__scenarioAliasNested.value = 'runtime-' + field;
    });
    var rulesDistinct = P.globalRules !== sc.globalRules
      && P.globalRules[0] !== sc.globalRules[0]
      && P.globalRules[0].nested !== sc.globalRules[0].nested;
    P.globalRules[0].nested.value = 'runtime-globalRules';
    return {
      refsDistinct: refsDistinct,
      nestedDistinct: nestedDistinct,
      rulesDistinct: rulesDistinct,
      sourceUnchanged: JSON.stringify({
        characters: sc.characters,
        factions: sc.factions,
        parties: sc.parties,
        classes: sc.classes,
        items: sc.items,
        relations: sc.relations,
        events: sc.events,
        rigidHistoryEvents: sc.rigidHistoryEvents,
        globalRules: sc.globalRules
      }) === window.__scenarioAliasSnapshot
    };
  })()`, sandbox);
  assert(firstLoad.refsDistinct && firstLoad.nestedDistinct && firstLoad.rulesDistinct,
    'scenario rows and globalRules must cross sc-to-P through deep clones');
  assert(firstLoad.sourceUnchanged,
    'mutating P after start must not mutate the registered scenario source');

  vm.runInContext(`doActualStart('${SID}')`, sandbox, { timeout: START_VM_TIMEOUT_MS });
  await delay(30);
  const secondLoad = vm.runInContext(`(function(){
    var cleanRows = window.__scenarioAliasFields.every(function(field){
      var row = (P[field] || []).filter(function(item){ return item && item.sid === '${SID}' && item.__scenarioAliasKey === field; })[0];
      return row && row.__scenarioAliasNested && row.__scenarioAliasNested.value === 'source-' + field;
    });
    return cleanRows
      && P.globalRules[0].nested.value === 'source-globalRules'
      && JSON.stringify({
        characters: window.__scenarioAliasSource.characters,
        factions: window.__scenarioAliasSource.factions,
        parties: window.__scenarioAliasSource.parties,
        classes: window.__scenarioAliasSource.classes,
        items: window.__scenarioAliasSource.items,
        relations: window.__scenarioAliasSource.relations,
        events: window.__scenarioAliasSource.events,
        rigidHistoryEvents: window.__scenarioAliasSource.rigidHistoryEvents,
        globalRules: window.__scenarioAliasSource.globalRules
      }) === window.__scenarioAliasSnapshot;
  })()`, sandbox);
  assert(secondLoad, 'restarting the same scenario must hydrate clean rows from an unchanged source');
  console.log('[smoke-start-game-data-integrity] scenario-source-isolation PASS');
}

async function withGameScope(fn, ...args) {
  let completed = false;
  try { const result = await fn(...args); completed = true; return result; }
  finally {
    const dispose = disposeGame; disposeGame = function() {};
    const remaining = dispose();
    console.log('[startup-timer-scope] ' + JSON.stringify({ case: fn === runCase ? args[0] : fn.name, assertionsCompleted: completed, remaining }));
  }
}

(async function main() {
  if (require.main !== module) return;
  await withGameScope(runCase, 'stale-map-choice-is-ignored', function (sandbox) {
    sandbox._pendingUseMap = false;
  }, function (state) {
    assert(state.chars >= 100, 'stale choice lost characters: ' + state.chars);
    assert(state.facs >= 10, 'stale choice lost factions: ' + state.facs);
    assert(state.vars >= 20, 'stale choice lost variables: ' + state.vars);
    assert(state.mapRegions >= 40, 'stale choice lost map regions: ' + state.mapRegions);
    assert(state.guokuMoney > 0, 'stale choice did not prime guoku money: ' + state.guokuMoney);
    assert(state.neitangMoney > 0, 'stale choice did not prime neitang money: ' + state.neitangMoney);
    assert(state.populationMouths > 1000000, 'stale choice did not prime population: ' + state.populationMouths);
    assert(state.corruptionIndex > 0, 'stale choice did not prime corruption: ' + state.corruptionIndex);
    assert(state.minxinIndex > 0, 'stale choice did not prime minxin: ' + state.minxinIndex);
    assert(state.huangquanIndex > 0, 'stale choice did not prime huangquan: ' + state.huangquanIndex);
    assert(state.huangweiIndex > 0, 'stale choice did not prime huangwei: ' + state.huangweiIndex);
    assert(state.useAIGeo === false, 'stale choice incorrectly enabled AI geography');
    assert(state.entered, 'stale choice did not enter game');
    assert(state.aiDeepRead && state.aiPlan && state.aiMatrix && state.aiFirstTurn, 'API prewarm branch did not run');
  });

  await withGameScope(runCase, 'fresh-ai-geography-choice-is-honored', function (sandbox) {
    sandbox._pendingUseMap = false;
    sandbox._pendingMapModeSid = SID;
    sandbox._pendingMapModeAt = Date.now();
  }, function (state) {
    assert(state.chars >= 100, 'AI geography lost characters: ' + state.chars);
    assert(state.facs >= 10, 'AI geography lost factions: ' + state.facs);
    assert(state.vars >= 20, 'AI geography lost variables: ' + state.vars);
    assert(state.guokuMoney > 0, 'AI geography did not prime guoku money: ' + state.guokuMoney);
    assert(state.neitangMoney > 0, 'AI geography did not prime neitang money: ' + state.neitangMoney);
    assert(state.populationMouths > 1000000, 'AI geography did not prime population: ' + state.populationMouths);
    assert(state.corruptionIndex > 0, 'AI geography did not prime corruption: ' + state.corruptionIndex);
    assert(state.minxinIndex > 0, 'AI geography did not prime minxin: ' + state.minxinIndex);
    assert(state.huangquanIndex > 0, 'AI geography did not prime huangquan: ' + state.huangquanIndex);
    assert(state.huangweiIndex > 0, 'AI geography did not prime huangwei: ' + state.huangweiIndex);
    assert(state.useAIGeo === true, 'fresh AI geography choice was not honored');
    assert(state.entered, 'AI geography did not enter game');
    assert(state.aiDeepRead && state.aiPlan && state.aiMatrix && state.aiFirstTurn, 'API prewarm branch did not run');
  });
  await withGameScope(runFastStartGateCase);
  await withGameScope(runStartRequestRaceCase);
  await withGameScope(runLazyLoadFailureUnlockCase);
  await withGameScope(runStrictHistoryFastPathCase);
  await withGameScope(runMemorialCandidateOrderingCase);
  await withGameScope(runMemorialInteractionGuardCase);
  await withGameScope(runScenarioSourceIsolationCase);
  await withGameScope(runBackgroundPrewarmCase);
  await withGameScope(runDeepReadImmutableConfigCase);
  await withGameScope(runDeepReadStaleCallCase);
  process.exit(0);
})().catch((e) => {
  console.error('[smoke-start-game-data-integrity] FAIL ' + (e && e.message || e));
  if (e && e.stack) console.error(e.stack.split('\n').slice(1, 8).join('\n'));
  process.exit(1);
});

module.exports = { loadGame, attachTianqiMap, stop: () => disposeGame() };
