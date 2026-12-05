#!/usr/bin/env node
'use strict';
// B1 + B2+ 行为冒烟：
//   ① B1：saveP({ light: true }) 只落 tm_P_lite + IDB project_prefs，不写整份 current_project；
//         _tmSavePIfDirty() 在 P 未变动时零写入，只改 conf 时走 light，增删自建剧本才写精简 current_project；
//   ② B2：官方剧本（未修改）进 saveP / _buildSaveState 时化作轻量 _officialRef 存根、剔除其顶层行与官方 P.map 模板；
//         自建剧本与标了 _officialModified 的官方副本完整保留；
//   ③ B2+：GM.mapData 静态地理几何未改时按 _officialMapGeoRef 省略（体积大幅缩小、动态归属/兵力/开发度全保留），
//          读档经 hydrateLoadedWorld 一次性还原出完整几何 + 完整官方剧本 + 与 GM.mapData 独立分离的 P.map；
//   ④ 防呆：只要顶点/底图被改过，slimMapForSave 返回 null 照旧整份存；老档无引用标记原样放行。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { functionSource } = require('./lib-perf-round1');

const ROOT = path.resolve(__dirname, '..');
const loaderSrc = fs.readFileSync(path.join(ROOT, 'tm-official-scenario-loader.js'), 'utf8');
const storageSrc = fs.readFileSync(path.join(ROOT, 'tm-storage.js'), 'utf8').replace(/\nTM_SaveDB\.open\(\)\.then[\s\S]*$/, '');
const utilsSrc = fs.readFileSync(path.join(ROOT, 'tm-utils.js'), 'utf8');
const lifecycleSrc = fs.readFileSync(path.join(ROOT, 'tm-save-lifecycle.js'), 'utf8');

function makeOfficialMap() {
  const mkPts = (ox, oy) => Array.from({ length: 400 }, (_, i) => [+(ox + Math.cos(i * 0.05) * 10).toFixed(3), +(oy + Math.sin(i * 0.05) * 10).toFixed(3)]);
  const regs = [
    { id: 'r-yingtian', name: '应天府', owner: 'fac_song', factionId: 'fac_song', development: 72, troops: 12000, data: { prosperity: 74 } },
    { id: 'r-bianliang', name: '开封府', owner: 'fac_jin', factionId: 'fac_jin', development: 68, troops: 24000, data: { prosperity: 65 } }
  ].map((base, idx) => {
    const pts = mkPts(100 + idx * 50, 200 + idx * 30);
    return Object.assign({}, base, {
      points: pts,
      coords: pts.flat(),
      polygon: pts.map(([x, y]) => ({ x, y })),
      path: 'M' + pts.map(([x, y]) => `${x} ${y}`).join(' L') + ' Z',
      geometry: { type: 'Polygon', coordinates: [pts] },
      extraPolygons: [pts.slice(0, 20)],
      holes: [pts.slice(20, 35)]
    });
  });
  return {
    id: 'shaosong-official-map',
    width: 1200,
    height: 800,
    basemap: { coastline: 'X'.repeat(50000), lakes: [1, 2, 3] },
    roads: [{ from: 'r-yingtian', to: 'r-bianliang', path: 'M0 0 L10 10' }],
    edges: [{ a: 'r-yingtian', b: 'r-bianliang' }],
    rivers: [{ name: '汴河', pts: [[1, 2], [3, 4]] }],
    regions: regs
  };
}

function makeFakeIDB() {
  const stores = new Map([['saves', new Map()], ['saveMetadata', new Map()], ['projects', new Map()], ['chronicleRecords', new Map()], ['turnPublishReceipts', new Map()]]);
  const counts = { current_project: 0, project_prefs: 0 };
  const db = {
    objectStoreNames: { contains: (n) => stores.has(n) },
    close() {},
    transaction() {
      const pending = [];
      const tx = { error: null, oncomplete: null, onerror: null, onabort: null, aborted: false };
      tx.abort = () => { tx.aborted = true; };
      tx.objectStore = (name) => ({
        put(val) {
          if (name === 'projects' && val && val.id in counts) counts[val.id]++;
          pending.push({ name, val: structuredClone(val) });
        },
        get(key) {
          const req = { result: stores.get(name).get(key), onsuccess: null, onerror: null };
          setTimeout(() => req.onsuccess && req.onsuccess({ target: req }), 0);
          return req;
        }
      });
      setTimeout(() => {
        if (tx.aborted) return;
        for (const op of pending) stores.get(op.name).set(String(op.val.id), op.val);
        if (tx.oncomplete) tx.oncomplete({ target: tx });
      }, 0);
      return tx;
    }
  };
  return { stores, counts, open() { const req = {}; setTimeout(() => req.onsuccess && req.onsuccess({ target: { result: db } }), 0); return req; } };
}

function makeLS() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

function buildContext(officialMap) {
  const idb = makeFakeIDB();
  const ls = makeLS();
  const officialScn = {
    id: 'sc-jianyan1-1127-shaosong',
    name: '绍宋·建炎元年八月',
    era: '南宋',
    role: '赵构',
    map: officialMap,
    mapData: officialMap,
    characters: [{ id: 'c-zhao', name: '赵构' }]
  };
  const customScn = { id: 'u-custom-1', name: '自建剧本甲', era: '架空', role: '太祖', customData: { tag: 'keep-me' } };
  const c = {
    console: { log() {}, warn() {}, error() {}, info() {} },
    Promise, Math, Date, JSON, Object, Array, Number, String, Boolean, Error, Map, Set,
    Blob, Response, CompressionStream: undefined, DecompressionStream: undefined, TextDecoder,
    setTimeout, clearTimeout, structuredClone, localStorage: ls, indexedDB: idb, navigator: { storage: null },
    TM: { perf: { count() {}, withSpan(_n, fn) { return fn(); } } },
    TMOfficialScenarioManifest: {
      schemaVersion: 1,
      entries: [
        { id: officialScn.id, name: officialScn.name, era: officialScn.era, role: officialScn.role, scriptUrl: 'scenarios/shaosong-jianyan-1127.js', sha256: 'abc123shaosong', hasMap: true },
        { id: 'sc-tianqi7-1627', name: '天启七年', era: '明末', role: '朱由检', scriptUrl: 'scenarios/tianqi7-1627.js', sha256: 'def456tianqi', hasMap: true }
      ]
    },
    P: {
      ai: { key: 'sk-SECRET', url: 'https://api.invalid/v1', model: 'm1' },
      conf: { memorialMin: 3, wenfeng: { level: 'keep' } },
      scenarios: [officialScn, customScn],
      characters: [{ id: 'c1', sid: officialScn.id, name: '官方人物' }, { id: 'uc1', sid: customScn.id, name: '自建人物' }],
      factions: [{ id: 'f1', sid: officialScn.id, name: '大宋' }, { id: 'uf1', sid: customScn.id, name: '自建朝廷' }],
      map: officialMap,
      mapData: officialMap,
      _indices: { scenarioById: new Map([[officialScn.id, officialScn]]) }
    },
    GM: {
      sid: officialScn.id,
      turn: 4,
      running: true,
      mapData: structuredClone(officialMap),
      chars: [{ id: 'c1', name: '赵构' }]
    }
  };
  c.window = c;
  c.globalThis = c;
  vm.createContext(c);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'tm-endturn-reliability.js'), 'utf8'), c);
  vm.runInContext(storageSrc, c);
  vm.runInContext(loaderSrc, c);
  const utilFns = ['deepClone', '_tmStripAiKeyInPlace', '_tmStripAiKeyView', '_tmLiteSafeConf', '_tmPersistLiteSkeleton', '_tmProjectPersistSignatures', '_tmSavePIfDirty', 'saveP']
    .map((n) => functionSource(utilsSrc, n)).join('\n');
  vm.runInContext('var _tmLastSavePPrefsSig = ""; var _tmLastSavePLibSig = "";\n' + utilFns, c);
  const saveFns = ['_safeClone', '_tmSaveSnapshotSkipKeys', '_autoSaveSnapshotGM', '_tmMapAliasesOfGM', '_tmRestoreMapAliases', '_tmSeparateMapTemplate', '_buildSaveState']
    .map((n) => functionSource(lifecycleSrc, n)).join('\n');
  vm.runInContext(saveFns, c);
  return { c, idb, ls, officialScn, customScn };
}

const settle = () => new Promise((r) => setTimeout(r, 30));
let passed = 0;
function ok(cond, msg) { assert(cond, msg); passed++; console.log('PASS ' + msg); }

(async function main() {
  const officialMap = makeOfficialMap();
  const { c, idb, officialScn, customScn } = buildContext(officialMap);
  await c.TM_SaveDB.open();
  await c.TMOfficialScenarioLoader.ready();
  await c.TMOfficialScenarioLoader.ensure(officialScn.id);

  // ① B1：saveP({ light: true }) 与 _tmSavePIfDirty()
  c.saveP();
  await settle();
  ok(idb.counts.current_project === 1, '首次 saveP 写入一次精简 current_project');
  const projRec = idb.stores.get('projects').get('current_project').data;
  ok(projRec._officialRefsStripped === true, 'saveP 写出的项目带 _officialRefsStripped 标记');
  const savedOffScn = projRec.scenarios.find((s) => s.id === officialScn.id);
  const savedCustomScn = projRec.scenarios.find((s) => s.id === customScn.id);
  ok(savedOffScn && savedOffScn._officialRef === true && !savedOffScn.map && !savedOffScn.characters, 'saveP 不存官方剧本本体');
  ok(savedCustomScn && savedCustomScn.customData && savedCustomScn.customData.tag === 'keep-me', 'saveP 完整保留自建剧本');
  ok(projRec.characters.length === 1 && projRec.characters[0].sid === customScn.id, 'saveP 剔除官方顶层行、保留自建行');
  ok(!('map' in projRec) && !('mapData' in projRec) && projRec._officialPMapRef === officialScn.id, 'saveP 剔除官方 P.map/P.mapData 模板');
  ok(!('_indices' in projRec), 'saveP 剔除派生 P._indices（免 structuredClone 顺 Map 拖回整本官方剧本）');

  // 未改动时 _tmSavePIfDirty 零写入
  const dirty0 = c._tmSavePIfDirty();
  await settle();
  ok(dirty0 === false && idb.counts.current_project === 1 && idb.counts.project_prefs === 0, '游玩期 P 未改动时 120s 定时零写入');

  // 仅改 conf 时走轻量 project_prefs，不写 current_project
  c.P.conf.memorialMin = 9;
  c.saveP({ light: true });
  await settle();
  ok(idb.counts.current_project === 1 && idb.counts.project_prefs === 1, 'saveP({ light: true }) 只写 project_prefs 不重写 current_project');
  const prefsData = idb.stores.get('projects').get('project_prefs').data;
  ok(prefsData.conf.memorialMin === 9 && !('key' in prefsData.ai) && c.P.ai.key === 'sk-SECRET', 'project_prefs 含新 conf 且剥 key 不动活 P');

  // ② B2+：_buildSaveState 省略官方剧本 + 未改官方地图几何，动态状态完整保留
  c.GM.mapData.regions[0].owner = 'fac_jin';
  c.GM.mapData.regions[0].development = 99;
  c.GM.mapData.regions[0].data.prosperity = 88;
  c.GM.mapData.items = [{ id: 'r-yingtian', coords: [{ x: 1, y: 2 }] }];
  const savedState = c._buildSaveState({ format: 'idb', detach: true, prepare: false, gm: c.GM, p: c.P });
  const rawFullSize = JSON.stringify({ GM: c.GM, P: c.P }).length;
  const slimSize = JSON.stringify(savedState).length;
  ok(slimSize < rawFullSize * 0.15, `B2+ 存档体积骤降（${rawFullSize} -> ${slimSize} bytes）`);
  ok(!('_indices' in savedState.P), '_buildSaveState 剔除派生 P._indices');
  ok(savedState.GM.mapData._officialMapGeoRef && savedState.GM.mapData._officialMapGeoRef.sid === officialScn.id, 'GM.mapData 带 _officialMapGeoRef 引用');
  ok(!('basemap' in savedState.GM.mapData) && !('items' in savedState.GM.mapData), '静态 basemap 与派生 items 已省略');
  ok(!('polygon' in savedState.GM.mapData.regions[0]) && !('geometry' in savedState.GM.mapData.regions[0]) && !('path' in savedState.GM.mapData.regions[0]), '静态多边形几何已省略');
  ok(savedState.GM.mapData.regions[0].owner === 'fac_jin' && savedState.GM.mapData.regions[0].development === 99 && savedState.GM.mapData.regions[0].data.prosperity === 88, '动态归属与治理字段完整留在档里');

  // ③ B2+ 读档一次性还原：模拟 JSON 落盘再读回
  const reloaded = JSON.parse(JSON.stringify(savedState));
  const hydrated = await c.TMOfficialScenarioLoader.hydrateLoadedWorld(reloaded.P, reloaded.GM);
  ok(hydrated === true, 'hydrateLoadedWorld 成功识别并还原精简档');
  ok(!('_officialMapGeoRef' in reloaded.GM.mapData) && !('_officialRefsStripped' in reloaded.P) && !('_officialPMapRef' in reloaded.P), '还原后清除全部内部引用传输标记');
  ok(reloaded.GM.mapData.basemap.coastline === officialMap.basemap.coastline, '还原后 basemap 逐字节一致');
  ok(reloaded.GM.mapData.regions[0].points.length === officialMap.regions[0].points.length && reloaded.GM.mapData.regions[0].path === officialMap.regions[0].path, '还原后多边形顶点与 path 完整一致');
  ok(reloaded.GM.mapData.regions[0].owner === 'fac_jin' && reloaded.GM.mapData.regions[0].development === 99 && reloaded.GM.mapData.regions[0].data.prosperity === 88, '还原后动态归属与治理字段未被模板冲掉');
  ok(reloaded.P.map && reloaded.P.map !== reloaded.GM.mapData && reloaded.P.map !== officialMap, '还原后 P.map 与 GM.mapData 及模板互不共享引用');
  const hydratedOffScn = reloaded.P.scenarios.find((s) => s.id === officialScn.id);
  ok(hydratedOffScn && !hydratedOffScn._officialRef && hydratedOffScn.characters && hydratedOffScn.characters.length === 1, '还原后当前局官方剧本完整就位');

  // ④ 几何被改过时必须整份保存（绝不丢失用户改图）
  const editedMap = structuredClone(officialMap);
  editedMap.regions[0].points[0][0] += 12.5;
  ok(c.TMOfficialScenarioLoader.slimMapForSave(editedMap, officialScn.id) === null, '顶点被改过的地图拒绝走引用、照旧整份存');

  // ⑤ 标了 _officialModified 的官方剧本照旧整份保存
  officialScn._officialModified = true;
  const modView = c.TMOfficialScenarioLoader.slimProjectForPersistence(c.P, officialScn.id);
  const modScn = modView.scenarios.find((s) => s.id === officialScn.id);
  ok(modScn === officialScn && !modScn._officialRef, '用户改过的官方剧本照旧整份存');
  delete officialScn._officialModified;

  // ⑥ 老档（无任何 _official*Ref 标记）原样放行
  const legacyP = { scenarios: [{ id: 'custom-legacy', name: '老档' }] };
  const legacyGM = { sid: 'custom-legacy', turn: 1, mapData: { regions: [{ id: 'x', points: [[0, 0]] }] } };
  const legacyHydrated = await c.TMOfficialScenarioLoader.hydrateLoadedWorld(legacyP, legacyGM);
  ok(legacyHydrated === false && legacyGM.mapData.regions[0].points[0][0] === 0, '老档无引用标记原样放行');

  console.log(JSON.stringify({ suite: 'save-official-slim-roundtrip', passed }));
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
