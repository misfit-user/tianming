#!/usr/bin/env node
/* eslint-env node */
'use strict';
// replay-turn.js — 照「回合录制」把玩家那一回合在本机原样再跑一遍（开发侧，2026-12-01）
//
// 录制包（tm-turn-package v1，游戏里「过回合前快照」那张卡上导出）里有三样：
//   before     点「过回合」那一刻的存档（过回合前快照，IDB 'pre_endturn' 那份 gameState）
//   recording  这一回合 AI 每次回了什么、每次随机数掷出了什么（tm-turn-recorder.js 录的那一盘）
//   after      （可缺）玩家那边这一回合提交时写下的自动存档
// 本脚本在 node 里起游戏、读 before、照 recording 过这一回合，然后报：
//   · AI：几次照录下的回了；几次录里没有（未录到——重放不联网，按 AI 不通处理）；
//         几次提示词与当时不同（回答仍照录下的给）；录了没用上的几次。
//   · 随机数：录了几个、照放了几个、几次没对上（没对上的用真随机）。
//   · 世界：重放这边提交时写下的存档与 after 比，哪些地方不同。时间戳、按时间生成的编号每跑一次都变，不算差异。
// 不连外网：游戏要读的本地文件照常从 web/ 读，外网一律拦下；不需要也不读任何 API 密钥。
// 已知对不齐的：读档本身会改世界（如阶层起事计数加一、官职补人），重放从读过一次档的世界起跑，
// 与玩家那边差的这一点会传到提示词与结果里；朔朝里玩家说的话不在录制里，重放时朔朝开了即散；
// 语义记忆模型在 node 里起不来，记忆检索退回关键词，提示词会因此与当时不同（回答照给）。
//
// 用法：node scripts/replay-turn.js <录制包.json 或 .json.gz> [选项]
//   --dice auto|site|seq|off  默认 auto：源码盘按调用处，Pages 盘对源码只按顺序（不保证同一动作）；off 不照放
//   --report <文件>      完整报告另存一份 JSON
//   --limit <n>          世界差异最多列几处（默认 40）
//   --timeout <秒>       等这一回合跑完最多几秒（默认 900）
// 退出码：0 跑完（不论有无差异）；1 没跑完（报错或超时）；2 包不对或参数不对。

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const HEADLESS = path.join(__dirname, 'headless-smoke.js');
const PACKAGE_FORMAT = 'tm-turn-package';
const PACKAGE_VERSION = 1;
const RECORDING_FORMAT = 'tm-turn-recording';
const RECORDING_VERSION = 3; // 与 tm-turn-recorder.js 的 VERSION 相同：只认同一版本的录制
// 过回合时从这几个输入框读诏令与行录；存档把没写完的草稿记在 GM._savedEdictDrafts
const DRAFT_INPUTS = ['edict-pol', 'edict-mil', 'edict-dip', 'edict-eco', 'edict-oth', 'xinglu-pub'];
// 只是耗时、性能计数、AI 诊断（延迟、调度统计），比了也白比
const SKIP_KEYS = /^(_perf\w*|_aiDispatchStats|_savedAiDispatchStats|_subcallTimings|_endturnTiming\w*|_lastEndturnTiming\w*|_lastEndturnSystemsTimings|_lastAIDiagnostics|latencyMs|durationMs|elapsedMs)$/;
const NO_KEY = 'replay-no-network';

function delay(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function waitFor(label, test, timeoutMs) {
  const started = Date.now();
  let last = null;
  while (Date.now() - started < timeoutMs) {
    try { const value = test(); if (value) return value; } catch (error) { last = error; }
    await delay(40);
  }
  throw new Error('等「' + label + '」超时（' + Math.round(timeoutMs / 1000) + ' 秒）' + (last ? '：' + last.message : ''));
}

// ── 读包 ─────────────────────────────────────────

function readPackage(file) {
  const raw = fs.readFileSync(file);
  const gzipped = raw.length > 2 && raw[0] === 0x1f && raw[1] === 0x8b;
  let text = (gzipped ? zlib.gunzipSync(raw) : raw).toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return JSON.parse(text);
}

function localAppVersion() {
  try {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const match = /<meta\s+name="tm-version"\s+content="([^"]*)"/.exec(html);
    return match ? match[1] : '';
  } catch (_) { return ''; }
}

// CLI 跑源码；提前用与游戏相同的策略判断，别起整轮才发现工件不相配。
let sourceDicePolicy;
function resolveDicePolicy(recording, requested) {
  if (!sourceDicePolicy) {
    const context = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'tm-turn-recorder.js'), 'utf8'), context, {filename:'tm-turn-recorder.js'});
    sourceDicePolicy = context.window.TM.TurnRecorder.resolveDicePolicy;
  }
  return sourceDicePolicy(recording,requested);
}

// 包能不能重放：errors 非空就不放；warnings 照放但要说
function checkPackage(pkg, localVersion, dice) {
  const errors = [], warnings = [];
  if (!pkg || pkg.format !== PACKAGE_FORMAT || pkg.version !== PACKAGE_VERSION) {
    errors.push('不是回合录制包（要 ' + PACKAGE_FORMAT + ' v' + PACKAGE_VERSION + '）');
    return { errors, warnings, compareAfter: false };
  }
  const rec = pkg.recording, before = pkg.before, after = pkg.after;
  if (!rec || rec.format !== RECORDING_FORMAT) errors.push('包里的回合录制格式不对（要 ' + RECORDING_FORMAT + ' v' + RECORDING_VERSION + '）');
  else if (rec.version !== RECORDING_VERSION) errors.push('包里的回合录制是 v' + rec.version + '，本机代码只认 v' + RECORDING_VERSION + '（各版录下的种类、记调用处和算提示词指纹的写法不同，照放对不上）：要用录这一盘时的代码来放');
  if (!before || !before.GM || !before.P) errors.push('包里缺过回合前存档');
  if (errors.length) return { errors, warnings, compareAfter: false };

  const dicePolicy = resolveDicePolicy(rec,dice);
  if (dicePolicy.error) errors.push(dicePolicy.error);
  if (dicePolicy.warning) warnings.push(dicePolicy.warning);
  const snap = before._preEndturn && before._preEndturn.snapshotId || '';
  if (rec.snapshotId && snap && rec.snapshotId !== snap) errors.push('过回合前存档与录制不是同一回合（快照 ' + snap.slice(0, 8) + ' ≠ ' + rec.snapshotId.slice(0, 8) + '）');
  else if (!rec.snapshotId || !snap) warnings.push('录制或存档上没有快照号，认不出两者是否同一回合');
  if (Number(before.GM.turn) !== Number(rec.turn)) errors.push('过回合前存档是第 ' + before.GM.turn + ' 回合，录制是第 ' + rec.turn + ' 回合');
  if (before.P.ai && (before.P.ai.key || (before.P.ai.secondary && before.P.ai.secondary.key))) warnings.push('包里带着 API 密钥（不该有）：重放前已去掉，不会用它');

  if (rec.outcome !== 'committed') warnings.push('这一回合当时没有提交（结局：' + (rec.outcome || '未收尾') + (rec.error ? '，' + rec.error.message : '') + '）');
  const truncated = Object.keys(rec.truncated || {}).filter((k) => k !== 'diceSites');
  if (truncated.length) warnings.push('录制没录全（' + truncated.join('、') + ' 超了上限），超出的部分重放时走原路');
  if (rec.truncated && rec.truncated.diceSites && dicePolicy.mode === 'site') {
    const from = (rec.dice || []).findIndex((d) => Array.isArray(d) && d[0] < 0) + 1;
    warnings.push('随机数掷得多，从第 ' + from + ' 个起只记了先后、没记调用处：重放时这一段按先后照放，先后变了就对不上');
  }
  if (rec.late) warnings.push('有 ' + rec.late + ' 个回答在这一回合收尾之后才到，没录');
  if (rec.app && localVersion && rec.app !== localVersion) warnings.push('录制出自 ' + rec.app + '，本机代码是 ' + localVersion + '：结果不同可能是代码改了');

  let compareAfter = false;
  if (!after) warnings.push('包里没有回合后的存档，只重放、不比世界');
  else if (!after.GM) warnings.push('回合后的存档缺 GM，不比世界');
  else if (rec.outcome !== 'committed') warnings.push('当时这一回合没提交，回合后的存档不是它的结果，不比世界');
  else if (Number(after.GM.turn) !== Number(rec.endTurn)) warnings.push('回合后的存档是第 ' + after.GM.turn + ' 回合，不是这一回合提交后的第 ' + rec.endTurn + ' 回合，不比世界');
  else compareAfter = true;
  return { errors, warnings, compareAfter, dicePolicy };
}

// ── 比世界 ───────────────────────────────────────

// 时间段里的「时刻」：数字毫秒、字符串里的 13 位毫秒、ISO 时间、按时间生成的 36 进制编号段
function timeMasker(windows) {
  const spans = (windows || []).filter((w) => w && w[0] > 0 && w[1] >= w[0]);
  const within = (ms) => spans.some((w) => ms >= w[0] && ms <= w[1]);
  const prefixes = new Set();
  const STEP = Math.pow(36, 3); // 36 进制的末三位约 47 秒翻一轮，前五位在这段时间里只有这几种
  spans.forEach((w) => {
    for (let t = w[0]; t <= w[1] + STEP; t += STEP) prefixes.add(Math.min(t, w[1]).toString(36).slice(0, 5));
  });
  const base36 = prefixes.size ? new RegExp('(?:' + Array.from(prefixes).join('|') + ')[0-9a-z]{3}', 'g') : null;
  const uuid = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
  function maskText(text) {
    let out = text.replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z/g, (iso) => within(Date.parse(iso)) ? '<时刻>' : iso)
      .replace(/\d{13}/g, (digits) => within(Number(digits)) ? '<时刻>' : digits)
      .replace(uuid, '<编号>');
    if (base36) out = out.replace(base36, '<时刻>');
    return out;
  }
  return function mask(value) {
    if (typeof value === 'number') return within(value) ? '<时刻>' : value;
    if (typeof value === 'string') return maskText(value);
    return value;
  };
}

function shortValue(value) {
  if (value === undefined) return '（无）';
  const text = JSON.stringify(value);
  return text.length > 120 ? text.slice(0, 117) + '…' : text;
}

// a = 玩家那边，b = 重放这边。返回 { total, byKey: {顶层键: 处数}, items: [{path, was, now}] }
function diffWorld(a, b, options) {
  options = options || {};
  const limit = Number.isFinite(options.limit) ? options.limit : 40;
  const mask = timeMasker(options.windows);
  const result = { total: 0, byKey: {}, items: [] };
  function note(top, at, was, now) {
    result.total++;
    result.byKey[top] = (result.byKey[top] || 0) + 1;
    if (result.items.length < limit) result.items.push({ path: at, was: shortValue(was), now: shortValue(now) });
  }
  function walk(x, y, at, top) {
    if (x === y) return;
    const xo = x !== null && typeof x === 'object', yo = y !== null && typeof y === 'object';
    if (!xo && !yo) { if (mask(x) !== mask(y)) note(top, at, x, y); return; }
    if (!xo || !yo || Array.isArray(x) !== Array.isArray(y)) { note(top, at, x, y); return; }
    if (Array.isArray(x)) {
      for (let i = 0; i < Math.max(x.length, y.length); i++) walk(x[i], y[i], at + '.' + i, top);
      return;
    }
    // 同名的键直接配；只在一边的键（多是按时间生成的编号作键），去掉时刻后一对一的才配上
    const xs = new Set(Object.keys(x)), ys = new Set(Object.keys(y));
    const pairs = [], onlyX = [], onlyY = [];
    xs.forEach((k) => { if (ys.has(k)) pairs.push([k, k]); else onlyX.push(k); });
    ys.forEach((k) => { if (!xs.has(k)) onlyY.push(k); });
    const byMask = new Map(), taken = new Set();
    onlyY.forEach((k) => { const m = mask(k); byMask.set(m, byMask.has(m) ? null : k); });
    onlyX.forEach((k) => {
      const partner = byMask.get(mask(k));
      if (partner && !taken.has(partner)) { taken.add(partner); pairs.push([k, partner]); } else pairs.push([k, undefined]);
    });
    onlyY.forEach((k) => { if (!taken.has(k)) pairs.push([undefined, k]); });
    pairs.forEach((pair) => {
      const name = pair[0] !== undefined ? pair[0] : pair[1];
      if (SKIP_KEYS.test(name)) return;
      walk(pair[0] === undefined ? undefined : x[pair[0]], pair[1] === undefined ? undefined : y[pair[1]], at + '.' + mask(name), top);
    });
  }
  const keys = new Set(Object.keys(a || {}).concat(Object.keys(b || {})));
  // 公开的键排前面，「_」开头的内部账放后面
  Array.from(keys).sort((p, q) => (p[0] === '_') - (q[0] === '_') || (p < q ? -1 : p > q ? 1 : 0)).forEach((key) => {
    if (SKIP_KEYS.test(key)) return;
    walk(a ? a[key] : undefined, b ? b[key] : undefined, 'GM.' + key, key);
  });
  return result;
}

// ── 起游戏 ───────────────────────────────────────

function loadHeadlessHelpers() {
  const source = fs.readFileSync(HEADLESS, 'utf8')
    .replace(/^#![^\n]*\n/, '')
    .replace(/\nmain\(\);\s*$/, '\nreturn { makeStubs, parseIndexHtmlScripts };');
  const factory = new Function('require', 'process', '__dirname', '__filename', 'module', 'exports', source);
  return factory(require, process, __dirname, HEADLESS, { exports: {} }, {});
}

// 浏览器的计时器句柄是数字、回调里抛错只记一笔；Node 的句柄是对象（存进世界后深拷贝会撞循环引用）、抛错会打死进程
function installBrowserTimers(win, flow) {
  const handles = new Map();
  let next = 1;
  const make = (repeat) => (fn, ms, ...args) => {
    const id = next++;
    const run = () => {
      if (!repeat) handles.delete(id);
      try { if (typeof fn === 'function') fn(...args); } catch (error) { flow.errors.push('计时器回调报错：' + (error && error.stack || error)); }
    };
    handles.set(id, repeat ? setInterval(run, ms) : setTimeout(run, ms));
    return id;
  };
  const clear = (id) => { const h = handles.get(id); if (h) { clearTimeout(h); clearInterval(h); handles.delete(id); } };
  win.setTimeout = make(false);
  win.setInterval = make(true);
  win.clearTimeout = clear;
  win.clearInterval = clear;
  win.requestAnimationFrame = (cb) => win.setTimeout(() => cb(Date.now()), 16);
  win.cancelAnimationFrame = clear;
  return () => { handles.forEach((h) => { clearTimeout(h); clearInterval(h); }); handles.clear(); };
}

function loadGame(flow, sid) {
  const helpers = loadHeadlessHelpers();
  const env = helpers.makeStubs();
  const text = (args) => args.map((x) => (x && x.stack) ? x.stack : String(x)).join(' ');
  env.win.console = { log() {}, info() {}, debug() {}, warn: (...a) => flow.warns.push(text(a)), error: (...a) => flow.errors.push(text(a)) };
  const stopTimers = installBrowserTimers(env.win, flow);
  Object.assign(env.win, { TextEncoder, TextDecoder, Blob, Response, CompressionStream, DecompressionStream, AbortController });
  env.win.crypto = require('crypto').webcrypto;
  env.win.location.href = 'http://localhost/index.html';
  env.win.location.search = '';
  ['body', 'head', 'documentElement'].forEach((name) => { env.win.document[name].insertAdjacentHTML = function () {}; });
  // 游戏里的本地文件（相对路径）照游戏那样从 web/ 读，没有的回 404；外网一律拦下——录里没有的 AI 调用走到这里就当断网。
  // 拦下的记下去哪（只留主机名）、谁调的（游戏里最近三层）
  env.win.fetch = (input, init) => {
    const url = String(input && input.url || input);
    const local = /^https?:\/\/localhost(?::\d+)?\//i.test(url) || !/^[a-z][a-z0-9+.-]*:/i.test(url);
    if (local) {
      let rel = url.replace(/^https?:\/\/localhost(?::\d+)?\//i, '').replace(/[?#].*$/, '').replace(/^\.?\//, '');
      try { rel = decodeURIComponent(rel); } catch (_) { /* 编码坏了就按原样找，找不到回 404 */ }
      const file = path.resolve(ROOT, rel);
      const found = file.startsWith(ROOT + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile();
      flow.local.push({ at: Date.now(), path: rel.slice(0, 120), found });
      const head = String(init && init.method || 'GET').toUpperCase() === 'HEAD';
      return Promise.resolve(found ? new Response(head ? null : fs.readFileSync(file), { status: 200 }) : new Response(null, { status: 404 }));
    }
    const frames = String(new Error().stack || '').split('\n').slice(2)
      .filter((line) => /\.js:\d+/.test(line) && line.indexOf('replay-turn.js') < 0).slice(0, 3)
      .map((line) => line.trim().replace(/^at\s+/, '').replace(/\(?(?:[^()\s]*\/)?([^/()\s]+\.js):(\d+):\d+\)?/, '($1:$2)'));
    flow.blocked.push({ at: Date.now(), host: (/^[a-z][a-z0-9+.-]*:\/\/[^/?#]+/i.exec(url) || [url])[0].slice(0, 120), from: frames.join(' <- ') });
    return Promise.reject(new TypeError('replay-turn: 重放不联网'));
  };
  env.win.tianming = { writeTurnData() { return Promise.resolve({ ok: true }); }, autoSave() { return Promise.resolve({ ok: true }); }, saveGame() { return Promise.resolve({ ok: true }); } };
  const sandbox = vm.createContext(env.win);
  const scripts = helpers.parseIndexHtmlScripts({ includeLazyScenarios: false });
  const cutoff = scripts.findIndex((src) => path.basename(src) === 'tm-test-harness.js');
  const list = cutoff >= 0 ? scripts.slice(0, cutoff) : scripts.slice();
  // 官方剧本按需加载：照存档里的剧本号把那一部装上（自制剧本随存档走）
  let scenario = null;
  try {
    const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'bundled-scenarios/manifest.json'), 'utf8'));
    scenario = (catalog.entries || []).find((entry) => entry && entry.id === sid) || null;
  } catch (error) { flow.loadErrors.push('读官方剧本目录失败：' + error.message); }
  if (scenario && scenario.scriptUrl && list.indexOf(scenario.scriptUrl) < 0) list.push(scenario.scriptUrl);
  list.forEach((src) => {
    const node = sandbox.document.createElement('script');
    node.src = new URL(src, 'http://localhost/index.html').href;
    sandbox.document.currentScript = node;
    try { vm.runInContext(fs.readFileSync(path.join(ROOT, src), 'utf8'), sandbox, { filename: src, timeout: 30000 }); }
    catch (error) { flow.loadErrors.push(src + '：' + (error && error.message || error)); }
    finally { sandbox.document.currentScript = null; }
  });
  vm.runInContext(`
    showLoading = function(){}; hideLoading = function(){}; toast = function(){}; showTurnResult = function(){};
    ['renderGameState','renderMemorials','renderQiju','renderJishi','renderBiannian','renderShijiList','renderRenwuList','renderMap'].forEach(function(n){ window[n] = function(){}; });
    (function(){
      var nodes = {};
      ${JSON.stringify(DRAFT_INPUTS)}.forEach(function(id){
        nodes[id] = { id: id, value: '', textContent: '', innerHTML: '', style: {}, dataset: {},
          classList: { add(){}, remove(){}, toggle(){ return false; }, contains(){ return false; } },
          addEventListener(){}, removeEventListener(){}, remove(){}, focus(){}, blur(){},
          querySelector(){ return null; }, querySelectorAll(){ return []; }, getAttribute(){ return null; }, setAttribute(){}, appendChild(c){ return c; } };
      });
      var byId = document.getElementById ? document.getElementById.bind(document) : function(){ return null; };
      document.getElementById = function(id){ return nodes[id] || byId(id); };
    })();
  `, sandbox, { timeout: 30000 });
  return { sandbox, scenario: scenario ? scenario.id : '', stopTimers };
}

// ── 重放 ─────────────────────────────────────────

async function replayTurn(pkg, options) {
  const opts = Object.assign({ dice: 'auto', timeoutMs: 900000 }, options || {});
  const rec = pkg.recording, before = JSON.parse(JSON.stringify(pkg.before));
  const dicePolicy = resolveDicePolicy(rec,opts.dice);
  if (dicePolicy.error) throw new Error(dicePolicy.error);
  if (before.P && before.P.ai) { delete before.P.ai.key; if (before.P.ai.secondary && typeof before.P.ai.secondary === 'object') delete before.P.ai.secondary.key; }
  const flow = { warns: [], errors: [], loadErrors: [], blocked: [], local: [], unhandled: [] };
  const onUnhandled = (reason) => flow.unhandled.push(String(reason && reason.stack || reason));
  process.on('unhandledRejection', onUnhandled);
  const started = Date.now();
  const sid = String(before.GM.sid || rec.sid || '');
  const { sandbox: S, scenario, stopTimers } = loadGame(flow, sid);
  const report = {
    recording: { app: rec.app || '', turn: rec.turn, endTurn: rec.endTurn, outcome: rec.outcome || '', court: !!rec.court, calls: (rec.calls || []).length, dice: (rec.dice || []).length, truncated: rec.truncated || {}, late: rec.late || 0 },
    // error：重放本身没跑完（超时、起不来）；turnError：游戏这一回合自己报的错（当时也失败的回合，重放出同样的错正是要的）
    replay: { app: localAppVersion(), dice: dicePolicy.mode, dicePolicy, scenario: scenario || '（不在官方剧本目录里，随存档）', outcome: '', turn: 0, error: '', turnError: '', ai: null, network: null, errors: [], loadErrors: flow.loadErrors, seconds: 0 },
    world: null
  };
  let commitSave = null;
  try {
    S.__replayBefore = JSON.stringify(before);
    await vm.runInContext(`fullLoadGame({ gameState: JSON.parse(__replayBefore) }, { source: 'replay-turn' })`, S, { timeout: 120000 });
    delete S.__replayBefore;
    // 读档会把诏令草稿 500ms 后填回输入框；等它填完，再照存档里的草稿亲手填一遍，不靠时机
    await delay(700);
    S.__replayDrafts = JSON.stringify(before.GM._savedEdictDrafts || {});
    S.__replayRecording = JSON.stringify(rec);
    S.__replayDice = dicePolicy.mode;
    S.__replayCourt = !!rec.court;
    S.__replayNoKey = NO_KEY;
    vm.runInContext(`
      (function(){
        var drafts = JSON.parse(__replayDrafts);
        Object.keys(drafts).forEach(function(id){ var el = document.getElementById(id); if (el) el.value = drafts[id]; });
        // 存档不带密钥；补一个占位，过回合才会走 AI（照录下的回，不联网）
        if (!P.ai) P.ai = {};
        if (!P.ai.key) P.ai.key = __replayNoKey;
        if (P.ai.secondary && typeof P.ai.secondary === 'object' && !P.ai.secondary.key) P.ai.secondary.key = __replayNoKey;
        if (!P.ai.url) P.ai.url = 'http://replay.invalid/v1/chat/completions';
        if (!P.ai.model) P.ai.model = 'replay-model';
        // 过回合前快照只写进内存；回合提交时那份自动存档原样抄一份下来，拿去与玩家那边比
        window.__replayCommitSave = null;
        TM_SaveDB.save = async function(){ return true; };
        var atomic = TM_SaveDB.saveManyAtomic;
        TM_SaveDB.saveManyAtomic = function(entries, options){
          try {
            var auto = (entries || []).filter(function(e){ return e && e.id === 'autosave'; })[0];
            if (auto && auto.gameState) window.__replayCommitSave = { transactionId: String(options && options.transactionId || ''), json: JSON.stringify(auto.gameState) };
          } catch (e) { console.warn('[replay-turn] 抄回合存档失败', e); }
          return atomic.apply(this, arguments);
        };
        // 同点「过回合」：先停回合内的势力 NPC 计时器
        if (window.TM && TM.FactionNpcInTurnDriver && typeof TM.FactionNpcInTurnDriver.cancelInTurnTimers === 'function') TM.FactionNpcInTurnDriver.cancelInTurnTimers();
        // 记下录制窗口的起止：窗口里还走到联网的，就是没经过录制的调用
        var R = TM.TurnRecorder, begin = R.begin, finish = R.finish;
        window.__replayWindow = { begun: 0, finished: 0 };
        R.begin = function(){ window.__replayWindow.begun = Date.now(); return begin.apply(R, arguments); };
        R.finish = function(){ if (!window.__replayWindow.finished) window.__replayWindow.finished = Date.now(); return finish.apply(R, arguments); };
        R.replay(JSON.parse(__replayRecording), { dice: __replayDice });
        window.__replayTurnError = '';
        Promise.resolve(_endTurnInternal({ postTurnCourt: __replayCourt })).catch(function(e){ window.__replayTurnError = String(e && (e.stack || e.message) || e); });
      })();
    `, S, { timeout: 120000 });
    const outcome = () => { const r = S.TM.TurnRecorder.replayReport(); return r && r.outcome; };
    if (rec.court) {
      // 朔朝：等推演出结果，再退朝（玩家在朝上说的话不在录制里）
      await waitFor('推演出结果', () => S.__replayTurnError || outcome() || (S.GM._pendingShijiModal && S.GM._pendingShijiModal.aiReady && S.GM._pendingShijiModal.payload), opts.timeoutMs);
      if (!S.__replayTurnError && !outcome()) await vm.runInContext('_onPostTurnCourtEnd()', S, { timeout: 60000 });
    }
    await waitFor('这一回合收尾', () => S.__replayTurnError || outcome(), opts.timeoutMs);
    await waitFor('回合后的后台活', () => { const jobs = S.GM && S.GM._postTurnJobs; return !jobs || !Array.isArray(jobs.pending) || jobs.pending.length === 0; }, 60000).catch(() => {});
    await delay(300);
    commitSave = S.__replayCommitSave;
  } catch (error) {
    report.replay.error = String(error && error.message || error);
  }
  const ai = S.TM && S.TM.TurnRecorder && S.TM.TurnRecorder.replayReport();
  report.replay.ai = ai ? JSON.parse(JSON.stringify(ai)) : null;
  report.replay.outcome = ai && ai.outcome || '';
  report.replay.turn = Number(S.GM && S.GM.turn) || 0;
  if (S.__replayTurnError) report.replay.turnError = S.__replayTurnError.split('\n')[0].slice(0, 300);
  // 拦下的外网按录制窗口分三段：开录前、窗口里、回合收尾之后（后台活一类，本就不录）。
  // 窗口里去 AI 地址的，就是没经过录制的 AI 调用——录不到、也放不了，要查
  const win = S.__replayWindow || { begun: 0, finished: 0 };
  const phase = (at) => (!win.begun || at < win.begun ? 'before' : !win.finished || at <= win.finished ? 'during' : 'after');
  let aiHosts = [];
  try { aiHosts = JSON.parse(vm.runInContext('JSON.stringify([P.ai && P.ai.url, P.ai && P.ai.secondary && P.ai.secondary.url])', S)); } catch (_) { /* 取不到就不分 AI 与别的外网 */ }
  aiHosts = aiHosts.map((u) => (/^[a-z][a-z0-9+.-]*:\/\/[^/?#]+/i.exec(String(u || '')) || [''])[0]).filter(Boolean);
  const net = { blocked: flow.blocked.length, before: 0, during: 0, after: 0, hosts: {}, duringAi: [], duringOther: [], localFiles: flow.local.length, localMissing: [] };
  flow.blocked.forEach((b) => {
    const at = phase(b.at);
    net[at]++;
    net.hosts[b.host] = (net.hosts[b.host] || 0) + 1;
    if (at === 'during') (aiHosts.indexOf(b.host) >= 0 ? net.duringAi : net.duringOther).push(b.host + (b.from ? ' ← ' + b.from : ''));
  });
  flow.local.forEach((f) => { if (!f.found && net.localMissing.indexOf(f.path) < 0) net.localMissing.push(f.path); });
  net.duringAi = net.duringAi.slice(0, 10); net.duringOther = net.duringOther.slice(0, 10); net.localMissing = net.localMissing.slice(0, 10);
  report.replay.network = net;
  report.replay.errors = flow.errors.concat(flow.unhandled).slice(0, 20).map((line) => line.split('\n')[0].slice(0, 300));

  if (opts.compareAfter && pkg.after && report.replay.outcome === 'committed') {
    let end = null;
    try { end = commitSave ? JSON.parse(commitSave.json) : JSON.parse(vm.runInContext('JSON.stringify(_buildSaveState({ format: "idb", detach: true }))', S, { timeout: 60000 })); }
    catch (error) { report.world = { compared: false, reason: '取重放后的存档失败：' + error.message }; }
    if (end) {
      const windows = [
        [Number(rec.startedAt) - 600000, Number(rec.endedAt || rec.startedAt) + 7200000],
        [started - 60000, Date.now() + 7200000]
      ];
      const diff = diffWorld(pkg.after.GM, end.GM, { limit: opts.limit, windows });
      report.world = Object.assign({ compared: true, source: commitSave ? '回合提交时的自动存档' : '重放跑完后现存一份' }, diff);
    }
  } else if (!report.world) {
    report.world = { compared: false, reason: opts.compareAfter ? '重放没有提交这一回合' : '不比（见上面的提示）' };
  }
  report.replay.seconds = Math.round((Date.now() - started) / 100) / 10;
  stopTimers();
  process.removeListener('unhandledRejection', onUnhandled);
  return report;
}

// ── 报告 ─────────────────────────────────────────

function printReport(report, check) {
  const out = [];
  const r = report.recording, p = report.replay, ai = p.ai || {};
  out.push('══ 回合重放 ══');
  out.push('录制：第 ' + r.turn + ' 回合 → ' + (r.endTurn || '?') + ' · 当时结局 ' + (r.outcome || '未收尾') + (r.court ? ' · 开了朔朝' : '') + ' · AI ' + r.calls + ' 次 · 随机数 ' + r.dice + ' 个 · 出自 ' + (r.app || '未知版本'));
  const warnings = check.warnings || [];
  warnings.forEach((w) => out.push('  ! ' + w));
  if (p.dicePolicy?.warning && !warnings.includes(p.dicePolicy.warning)) out.push('  ! ' + p.dicePolicy.warning);
  out.push('重放：本机 ' + (p.app || '未知版本') + ' · 剧本 ' + p.scenario + ' · 随机数照放 ' + p.dice + ' · 用时 ' + p.seconds + ' 秒');
  if (p.loadErrors.length) out.push('  ! 起游戏时 ' + p.loadErrors.length + ' 个脚本报错：' + p.loadErrors.slice(0, 3).join('；'));
  out.push('  结局：' + (p.outcome || '没收尾') + (p.outcome && r.outcome && p.outcome !== r.outcome ? '（当时是 ' + r.outcome + '）' : '') + ' · 现在第 ' + p.turn + ' 回合'
    + (p.turnError ? ' · 这一回合报错：' + p.turnError : '') + (p.error ? ' · 重放没跑完：' + p.error : ''));
  if (p.ai) {
    out.push('  AI：照录下的回 ' + ai.hits + ' 次 · 录里没有 ' + ai.miss.length + ' 次' + (ai.miss.length ? ' ' + JSON.stringify(ai.miss.slice(0, 8)) : '')
      + ' · 提示词与当时不同 ' + ai.changed.length + ' 次' + (ai.changed.length ? ' ' + JSON.stringify(ai.changed.slice(0, 8)) : '')
      + ' · 录了没用上 ' + ai.unused.length + ' 次' + (ai.unused.length ? ' ' + JSON.stringify(ai.unused.slice(0, 8)) : ''));
    out.push('  随机数：录 ' + ai.dice.recorded + ' 个 · 实际取自录制 ' + (ai.dice.used - ai.dice.miss) +
      ' 个 · 未命中后用现场随机 ' + ai.dice.miss + ' 次（' + ai.dice.mode + '）');
  }
  const n = p.network;
  if (n) {
    out.push('  外网：拦下 ' + n.blocked + ' 次——开录前 ' + n.before + ' · 录制窗口里 ' + n.during + ' · 回合收尾之后 ' + n.after
      + (n.blocked ? '（' + Object.keys(n.hosts).map((h) => h + ' ×' + n.hosts[h]).join('，') + '）' : ''));
    if (n.duringAi.length) {
      out.push('  ! 录制窗口里有 ' + n.duringAi.length + ' 次 AI 调用没经过录制（录不到、也放不了），调用处：');
      n.duringAi.forEach((c) => out.push('    ' + c));
    }
    if (n.duringOther.length) out.push('  录制窗口里拦下的别的外网：' + n.duringOther.join('；'));
    out.push('  本地文件：读 ' + n.localFiles + ' 次' + (n.localMissing.length ? '，web/ 里没有的：' + n.localMissing.join('、') : ''));
  }
  if (p.errors.length) out.push('  游戏报错 ' + p.errors.length + ' 条，头一条：' + p.errors[0]);
  const w = report.world;
  if (!w || !w.compared) out.push('世界：' + (w ? w.reason : '没比'));
  else if (!w.total) out.push('世界：与玩家那边提交时的存档一致（' + w.source + '；时间戳、按时间生成的编号、耗时统计不算）');
  else {
    const keys = Object.keys(w.byKey).sort((a, b) => w.byKey[b] - w.byKey[a]);
    const pub = keys.filter((k) => k[0] !== '_'), inner = keys.filter((k) => k[0] === '_');
    const sum = (list) => list.reduce((n, k) => n + w.byKey[k], 0);
    const line = (list) => list.slice(0, 12).map((k) => k + ' ' + w.byKey[k]).join(' · ') + (list.length > 12 ? ' …共 ' + list.length + ' 项' : '');
    out.push('世界：与玩家那边提交时的存档有 ' + w.total + ' 处不同（' + w.source + '；时间戳、按时间生成的编号、耗时统计不算）');
    if (pub.length) out.push('  世界本身 ' + sum(pub) + ' 处：' + line(pub));
    if (inner.length) out.push('  内部账（「_」开头）' + sum(inner) + ' 处：' + line(inner));
    w.items.forEach((item) => out.push('  ' + item.path + '：' + item.was + ' → ' + item.now));
    if (w.total > w.items.length) out.push('  ……另有 ' + (w.total - w.items.length) + ' 处没列（--limit 可多列）');
  }
  return out.join('\n');
}

// ── 命令行 ───────────────────────────────────────

function parseArgs(argv) {
  const args = { file: '', dice: 'auto', report: '', limit: 40, timeoutMs: 900000 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dice') args.dice = argv[++i];
    else if (a === '--report') args.report = argv[++i];
    else if (a === '--limit') args.limit = Number(argv[++i]);
    else if (a === '--timeout') args.timeoutMs = Number(argv[++i]) * 1000;
    else if (a.startsWith('--')) throw new Error('不认识的选项 ' + a);
    else if (!args.file) args.file = a;
    else throw new Error('多给了一个文件：' + a);
  }
  if (!args.file) throw new Error('要给录制包文件');
  if (['auto', 'site', 'seq', 'off'].indexOf(args.dice) < 0) throw new Error('--dice 只能是 auto、site、seq、off');
  if (!(args.limit >= 0)) throw new Error('--limit 要是不小于 0 的数');
  if (!(args.timeoutMs > 0)) throw new Error('--timeout 要是正数（秒）');
  return args;
}

async function main() {
  let args, pkg;
  try {
    args = parseArgs(process.argv.slice(2));
    pkg = readPackage(args.file);
  } catch (error) {
    console.error('[replay-turn] ' + error.message);
    console.error('用法：node scripts/replay-turn.js <录制包.json 或 .json.gz> [--dice auto|site|seq|off] [--report 报告.json] [--limit 40] [--timeout 900]');
    process.exit(2);
  }
  const check = checkPackage(pkg, localAppVersion(), args.dice);
  if (check.errors.length) {
    check.errors.forEach((e) => console.error('[replay-turn] ' + e));
    process.exit(2);
  }
  console.log('[replay-turn] 起游戏、读过回合前存档、照录制过第 ' + pkg.recording.turn + ' 回合……');
  const report = await replayTurn(pkg, { dice: args.dice, limit: args.limit, timeoutMs: args.timeoutMs, compareAfter: check.compareAfter });
  report.warnings = check.warnings;
  console.log(printReport(report, check));
  if (args.report) {
    fs.writeFileSync(args.report, JSON.stringify(report, null, 2));
    console.log('完整报告：' + args.report);
  }
  process.exit(report.replay.outcome ? 0 : 1);
}

module.exports = { PACKAGE_FORMAT, PACKAGE_VERSION, RECORDING_FORMAT, RECORDING_VERSION, readPackage, checkPackage, diffWorld, timeMasker, replayTurn, printReport, parseArgs };

if (require.main === module) {
  main().catch((error) => { console.error('[replay-turn] 没跑完：' + (error && error.stack || error)); process.exit(1); });
}
