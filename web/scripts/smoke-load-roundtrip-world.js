#!/usr/bin/env node
// smoke-load-roundtrip-world.js — 读档不改世界（2026-12-01）
//
// 背景：读档走 fullLoadGame → enterGame。enterGame 里一路初始化原是给新开局写的，读档、桌面版存档对话框存完或取消
//   也都走它，于是读一次档世界就被改一点：起事钟走一格、当回合的税先收了、俸饷先付了……
// 本测：node 里装 index.html 的全部脚本与完整官方剧本（天启七年），开局后摆成「第 2 回合、第 1 回合已结算」，
//   同一局里存 → 读 → 存 → 读 → 存，比读档前后：
//   ① 财政：读档不征当回合的税、不付当回合的俸饷——征税与固定开支的回合记号不动，太仓、内帑、各地库银分文不动
//   ② 官职：读档不把官制树的座位名反写成人物官衔——官衔不长，谁坐哪一座不变（原先第二次读档首辅多坐翰林院学士）
//   ③ 门生：读档不把门生名单再追加一遍——每人门生数不变、没有重复（原先每读一次档名单长一截）
//   ④ 族群与信仰：读档不拿朝代预设盖掉剧本写的（或回合里演变出的）各地构成
//   ⑤ 势力领土：领土是对地图上实际占有格子的统计——占几格就几项、一项对一格；读档不把账目子区划的名字、编号追加进去
// 运行：node web/scripts/smoke-load-roundtrip-world.js
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const HEADLESS = path.join(__dirname, 'headless-smoke.js');
const SID = 'sc-tianqi7-1627';

let checks = 0;
function ok(cond, msg) { if (!cond) throw new Error(msg); checks++; }
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function loadHeadlessHelpers() {
  const source = fs.readFileSync(HEADLESS, 'utf8')
    .replace(/^#![^\n]*\n/, '')
    .replace(/\nmain\(\);\s*$/, '\nreturn { makeStubs, parseIndexHtmlScripts };');
  const factory = new Function('require', 'process', '__dirname', '__filename', 'module', 'exports', source);
  return factory(require, process, __dirname, HEADLESS, { exports: {} }, {});
}

// 浏览器的计时器句柄是数字；Node 的是对象，被存进世界后存档深拷贝会撞循环引用
function installBrowserTimers(win) {
  const handles = new Map();
  let next = 1;
  const make = (repeat) => (fn, ms, ...args) => {
    const id = next++;
    const run = () => {
      if (!repeat) handles.delete(id);
      try { if (typeof fn === 'function') fn(...args); } catch (_) { /* 游戏里的计时任务出错不拦本测；本测只比存档 */ }
    };
    handles.set(id, repeat ? setInterval(run, ms) : setTimeout(run, ms));
    return id;
  };
  const clear = (id) => { const h = handles.get(id); if (h) { clearTimeout(h); clearInterval(h); handles.delete(id); } };
  Object.assign(win, { setTimeout: make(false), setInterval: make(true), clearTimeout: clear, clearInterval: clear });
  win.requestAnimationFrame = (cb) => win.setTimeout(() => cb(Date.now()), 16);
  win.cancelAnimationFrame = clear;
}

function bootGame() {
  const helpers = loadHeadlessHelpers();
  const env = helpers.makeStubs();
  const win = env.win;
  win.console = { log() {}, info() {}, debug() {}, warn() {}, error() {} };
  installBrowserTimers(win);
  Object.assign(win, { TextEncoder, TextDecoder, Blob, Response, CompressionStream, DecompressionStream });
  win.crypto = require('crypto').webcrypto;
  win.location.href = 'http://localhost/index.html';
  win.location.search = '';
  win.document.body.insertAdjacentHTML = function () {};
  win.document.head.insertAdjacentHTML = function () {};
  win.document.documentElement.insertAdjacentHTML = function () {};
  win.AbortController = class { constructor() { this.signal = { aborted: false, addEventListener() {}, removeEventListener() {} }; } abort() { this.signal.aborted = true; } };
  win.fetch = () => Promise.reject(new Error('读档往返测试不联网'));
  win.tianming = { writeTurnData: async () => ({ ok: true }), autoSave: async () => ({ ok: true }), saveGame: async () => ({ ok: true }) };
  const sandbox = vm.createContext(win);
  const scripts = helpers.parseIndexHtmlScripts({ includeLazyScenarios: false });
  const cutoff = scripts.findIndex((src) => path.basename(src) === 'tm-test-harness.js');
  const loadScripts = cutoff >= 0 ? scripts.slice(0, cutoff) : scripts;
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'bundled-scenarios/manifest.json'), 'utf8'));
  const selected = catalog.entries.find((entry) => entry.id === SID);
  ok(selected && selected.scriptUrl, '官方剧本目录里要有天启七年');
  if (!loadScripts.includes(selected.scriptUrl)) loadScripts.push(selected.scriptUrl);
  loadScripts.forEach((src) => {
    const node = sandbox.document.createElement('script');
    node.src = new URL(src, 'http://localhost/index.html').href;
    sandbox.document.currentScript = node;
    try { vm.runInContext(fs.readFileSync(path.join(ROOT, src), 'utf8'), sandbox, { filename: src, timeout: 30000 }); }
    finally { sandbox.document.currentScript = null; }
  });
  vm.runInContext(`
    showLoading = function(){}; hideLoading = function(){}; toast = function(){}; showTurnResult = function(){};
    ['renderGameState','renderMemorials','renderQiju','renderJishi','renderBiannian','renderShijiList','renderRenwuList','renderMap'].forEach(function(n){ window[n] = function(){}; });
    aiDeepReadScenario = async function(){}; aiPlanScenarioForInference = async function(){};
    aiPlanFactionMatrix = async function(){}; aiPlanFirstTurnEvents = async function(){};
    if (typeof TM_SaveDB !== 'undefined' && TM_SaveDB) TM_SaveDB.save = async function(){ return true; };
    if (!P.ai) P.ai = {};
    P.ai.key = 'roundtrip-key'; P.ai.url = 'http://roundtrip.invalid/v1/chat/completions'; P.ai.model = 'roundtrip-model';
  `, sandbox, { timeout: 30000 });
  return sandbox;
}

function save(sandbox) {
  return JSON.parse(vm.runInContext(`JSON.stringify(_buildSaveState({ format: 'idb', detach: true }))`, sandbox, { timeout: 60000 }));
}
async function load(sandbox, state) {
  await vm.runInContext(`fullLoadGame(${JSON.stringify({ gameState: state })}, { source: 'roundtrip-smoke' })`, sandbox, { timeout: 60000 });
  await delay(800);
}

function leafStock(G) {
  let sum = 0;
  (function walk(divs) {
    (divs || []).forEach((d) => {
      if (d && Array.isArray(d.children) && d.children.length) walk(d.children);
      else if (d && d.publicTreasury && d.publicTreasury.money) sum += Number(d.publicTreasury.money.stock) || 0;
    });
  })(G.adminHierarchy && G.adminHierarchy.player && G.adminHierarchy.player.divisions);
  return Math.round(sum);
}
// 官制树上谁坐哪一座（只数有名有姓的在任者）；人物身上的官衔
function seats(G) {
  const out = [];
  (function walk(nodes, chain) {
    (nodes || []).forEach((n) => {
      if (!n) return;
      (n.positions || []).forEach((p) => {
        const names = (p && Array.isArray(p.actualHolders) ? p.actualHolders : []).filter((h) => h && h.generated !== false && h.name).map((h) => h.name);
        if (names.length) out.push(chain + (n.name || '') + '/' + (p.name || '') + '=' + names.join('、'));
      });
      walk(n.subs, chain + (n.name || '') + '>');
    });
  })(G.officeTree, '');
  return out;
}
function titles(G) {
  return (G.chars || []).filter((c) => c && (c.officialTitle || c.concurrentTitle)).map((c) => (c.id || c.name) + ':' + (c.officialTitle || '') + '|' + (c.concurrentTitle || ''));
}
function sameList(a, b, label) {
  const extra = b.filter((x) => !a.includes(x)), gone = a.filter((x) => !b.includes(x));
  ok(!extra.length && !gone.length && a.length === b.length, label + ' ' + JSON.stringify({ 多了: extra.slice(0, 4), 少了: gone.slice(0, 4) }));
}
// 每人的门生名单（读档时编号迁移会把人名换成编号，所以只比人数与重复，不比写法）
function students(G) {
  const out = {};
  (G.chars || []).forEach((c) => { if (c && Array.isArray(c.studentsIds) && c.studentsIds.length) out[c.id || c.name] = c.studentsIds.map(String); });
  return out;
}
// 每家势力在地图上实际占有的格子（按格子上记的归属认势力，编号或名字都认）
function cellsByFaction(G) {
  const map = G.mapData || G.map, out = {};
  ((map && map.regions) || []).forEach((r) => {
    const owner = r.currentOwner || r.owner || r.factionId;
    const f = (G.facs || []).find((x) => x && (x.id === owner || x.name === owner));
    if (f) (out[f.name] = out[f.name] || []).push(r);
  });
  return out;
}
// 领土清单与实际格子对不上的势力：项数要等于格数，且每项各对一格自己占的格子
function territoryMismatch(G) {
  const cells = cellsByFaction(G), bad = [];
  (G.facs || []).forEach((f) => {
    const mine = cells[f && f.name];
    if (!mine) return;
    ['territories', 'provinceIds'].forEach((key) => {
      const list = Array.isArray(f[key]) ? f[key] : [], hit = new Set();
      list.forEach((v) => { const r = mine.find((c) => c.id === v || c.name === v); if (r) hit.add(r.id); });
      if (list.length !== mine.length || hit.size !== mine.length) bad.push(f.name + '.' + key + ' 占' + mine.length + '格、清单' + list.length + '项');
    });
  });
  return bad;
}
function purse(G) {
  return {
    taxTurn: G._lastCascadeTaxTurn, expenseTurn: G._lastFixedExpenseTurn,
    guoku: Math.round(Number(G.guoku && G.guoku.money) || 0),
    neitang: Math.round(Number(G.neitang && G.neitang.money) || 0),
    regions: leafStock(G)
  };
}

(async () => {
  const sandbox = bootGame();
  vm.runInContext(`_pendingUseMap = true; _pendingMapModeSid = '${SID}'; _pendingMapModeAt = Date.now(); doActualStart('${SID}');`, sandbox, { timeout: 60000 });
  await delay(1500);
  ok(sandbox.GM && sandbox.GM.running && sandbox.GM.chars.length >= 100, '天启七年开局');

  // 摆成「第 2 回合、第 1 回合已结算」：两种回合记号都停在第 1 回合（过完第 1 回合、还没读过档的存档就是这样）
  vm.runInContext(`GM.turn = 2; GM._lastCascadeTaxTurn = 1; GM._lastFixedExpenseTurn = 1;`, sandbox);
  // 过完第 1 回合时，户口账里各地的族群、信仰构成已是剧本写的那份：取三处有剧本构成的地区照样摆上
  const authored = vm.runInContext(`(function(){
    var out = {}, byRegion = GM.population && GM.population.byRegion || {};
    (function walk(divs){ (divs || []).forEach(function(d){
      if (!d) return;
      if (Object.keys(out).length < 3 && byRegion[d.id] && d.byEthnicity && Object.keys(d.byEthnicity).length && d.byFaith && Object.keys(d.byFaith).length) {
        out[d.id] = { byEthnicity: JSON.parse(JSON.stringify(d.byEthnicity)), byFaith: JSON.parse(JSON.stringify(d.byFaith)) };
        byRegion[d.id].byEthnicity = JSON.parse(JSON.stringify(d.byEthnicity));
        byRegion[d.id].byFaith = JSON.parse(JSON.stringify(d.byFaith));
      }
      walk(d.children);
    }); })(GM.adminHierarchy && GM.adminHierarchy.player && GM.adminHierarchy.player.divisions);
    return JSON.stringify(out);
  })()`, sandbox);
  // 第 1 回合里打过一仗：明朝廷的一格易主给后金（走回合里真实的易主函数），再存档。挑地图上最后一格名字不重的明朝廷格子，
  //   避开上面测族群信仰的三处
  const taken = JSON.parse(vm.runInContext(`(function(){
    var map = GM.mapData || GM.map, n = {};
    map.regions.forEach(function(r){ n[r.name] = (n[r.name] || 0) + 1; });
    var ming = GM.facs.find(function(f){ return f.name === '明朝廷'; });
    var cell = map.regions.slice().reverse().find(function(r){ var o = r.currentOwner || r.owner; return (o === ming.id || o === ming.name) && n[r.name] === 1; });
    TM.FactionMembership.applyProvinceTransfers([{ regionRef: cell.id, newOwner: '后金', reason: '往返测试：战后易主' }]);
    return JSON.stringify({ id: cell.id, name: cell.name });
  })()`, sandbox));
  const S0 = save(sandbox);
  await load(sandbox, S0);
  const S1 = save(sandbox);
  await load(sandbox, S1);
  const S2 = save(sandbox);

  // ① 财政
  const p0 = purse(S0.GM), p1 = purse(S1.GM), p2 = purse(S2.GM);
  ok(p0.taxTurn === 1 && p0.expenseTurn === 1 && p0.guoku > 0 && p0.neitang > 0, '读档前：第 2 回合，征税与固定开支都停在第 1 回合，太仓内帑有钱 ' + JSON.stringify(p0));
  ok(p1.taxTurn === 1 && p1.expenseTurn === 1, '读档不征当回合的税、不付当回合的俸饷：回合记号仍停在第 1 回合 ' + JSON.stringify(p1));
  ok(JSON.stringify(p1) === JSON.stringify(p0), '读一次档，太仓、内帑、各地库银分文不动 ' + JSON.stringify({ before: p0, after: p1 }));
  ok(JSON.stringify(p2) === JSON.stringify(p1), '再读一次，照样不动 ' + JSON.stringify({ before: p1, after: p2 }));

  // ② 官职：读档不把座位名反写成官衔，官衔不长、空缺不被模糊补人
  ok(seats(S0.GM).length > 50 && titles(S0.GM).length > 50, '开局官制树与人物官衔都在');
  sameList(titles(S0.GM), titles(S1.GM), '读一次档，人物官衔不变');
  sameList(seats(S0.GM), seats(S1.GM), '读一次档，谁坐哪一座不变');
  sameList(titles(S1.GM), titles(S2.GM), '再读一次，人物官衔不变');
  sameList(seats(S1.GM), seats(S2.GM), '再读一次，谁坐哪一座不变');

  // ③ 门生
  const st0 = students(S0.GM), st1 = students(S1.GM), st2 = students(S2.GM);
  const counts = (st) => Object.keys(st).sort().map((k) => k + ':' + st[k].length);
  const dupes = (st) => Object.keys(st).filter((k) => new Set(st[k]).size !== st[k].length);
  ok(Object.keys(st0).length >= 3, '开局有人收了门生');
  sameList(counts(st0), counts(st1), '读一次档，每人门生数不变');
  ok(!dupes(st1).length && !dupes(st2).length, '门生名单没有重复 ' + JSON.stringify(dupes(st1).concat(dupes(st2)).slice(0, 3)));
  ok(JSON.stringify(st2) === JSON.stringify(st1), '再读一次，门生名单一字不变');

  // ④ 族群与信仰
  const expected = JSON.parse(authored);
  const mix = (S) => JSON.stringify(Object.keys(expected).map((id) => { const r = S.GM.population.byRegion[id] || {}; return [id, r.byEthnicity, r.byFaith]; }));
  ok(Object.keys(expected).length === 3, '找到三处剧本写了族群信仰构成的地区');
  const want = JSON.stringify(Object.keys(expected).map((id) => [id, expected[id].byEthnicity, expected[id].byFaith]));
  ok(mix(S0) === want, '读档前：这三处是剧本写的构成');
  ok(mix(S1) === want, '读一次档，剧本写的族群信仰构成不被朝代预设盖掉 ' + mix(S1).slice(0, 200));
  ok(mix(S2) === want, '再读一次，照样不变');

  // ⑤ 势力领土
  const holders = cellsByFaction(S0.GM);
  ok(Object.keys(holders).length >= 10 && (holders['科尔沁蒙古'] || []).length === 1, '天启七年地图上十几家势力占着格子，科尔沁蒙古占一格');
  ok(!territoryMismatch(S0.GM).length, '开局：每家的领土就是它占的格子 ' + JSON.stringify(territoryMismatch(S0.GM).slice(0, 4)));
  ok(!territoryMismatch(S1.GM).length, '读一次档，领土仍是它占的格子（原先科尔沁蒙古一格地读一次长成 7 项）' + JSON.stringify(territoryMismatch(S1.GM).slice(0, 4)));
  ok(!territoryMismatch(S2.GM).length, '再读一次，照样 ' + JSON.stringify(territoryMismatch(S2.GM).slice(0, 4)));
  const owns = (S, fac) => (cellsByFaction(S.GM)[fac] || []).some((r) => r.id === taken.id);
  ok(owns(S0, '后金') && owns(S1, '后金') && owns(S2, '后金'), '战后易主的「' + taken.name + '」存档前、读一次、读两次都归后金');
  const lists = (S) => JSON.stringify((S.GM.facs || []).map((f) => [f.name, f.territories, f.provinceIds]));
  const houjin = (S) => { const f = S.GM.facs.find((x) => x.name === '后金'); return JSON.stringify([f.territories.slice(-2), f.provinceIds.slice(-2)]); };
  ok(lists(S1) === lists(S0) && lists(S2) === lists(S1), '读档前后各家领土清单一字不变（地图上没有格子的势力也不动；打过仗易主的那一格也不被改写）'
    + JSON.stringify({ 读前: houjin(S0), 读后: houjin(S1) }));

  console.log('[smoke-load-roundtrip-world] PASS ' + checks + ' 项：天启七年第 2 回合的存档读两次，财政分文不动，官职与官衔不变，门生名单不长，族群信仰构成不被盖掉，势力领土就是实际占的格子');
  process.exit(0);
})().catch((error) => { console.error('[smoke-load-roundtrip-world] FAIL', error && error.stack || error); process.exit(1); });
