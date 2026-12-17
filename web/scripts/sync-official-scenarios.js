#!/usr/bin/env node
// 官方剧本唯一生成入口。
//
// 数据真源只有仓根 scenarios/*（官方）.json；本脚本只从真源向下生成：
//   - web/scenarios/*.js                         网页/安卓/桌面内置注册脚本（也是桌面 seeder 与剧本工坊预览的数据来源）
//   - web/preview/official-scenarios-bundle.js   剧本编辑器适配器（读三个内建脚本的注册表，按 id 换 key）
//   - web/preview/scenario-editor-reset-data.js  剧本编辑器 reset 基线
//   - web/preview/scenario-editor-startup-data.js 剧本工坊首屏元数据（本实验尚未接入口）
//   - web/bundled-scenarios/*.json + manifest.json（Pages/热更按需加载素材）
//
// 用法：
//   node web/scripts/sync-official-scenarios.js          # 写入全部派生物
//   node web/scripts/sync-official-scenarios.js --check  # 只比较，不写文件
//
// 禁止反向从任何 bundle/内置 JS “导出”覆盖根 JSON。
//
// 真源里地图只存 map 一份，不写 mapData；派生物一律是 map、mapData 俱全的运行时形态，
// 由 official-scenario-source.js 在读真源时补回。真源若又带上与 map 相同的 mapData，这里直接报错。
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { serializeScenarioExpression } = require('./official-scenario-expression.js');
const officialSource = require('./official-scenario-source.js');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const WEB_ROOT = path.join(REPO_ROOT, 'web');
const SOURCE_DIR = path.join(REPO_ROOT, 'scenarios');
const ENTRIES = [
  {
    key: 'tianqi7',
    filename: '天启七年·九月（官方）.json',
    id: 'sc-tianqi7-1627',
    builtin: 'scenarios/tianqi7-1627.js'
  },
  {
    key: 'shaosong',
    filename: '绍宋·建炎元年八月（官方）.json',
    id: 'sc-jianyan1-1127-shaosong',
    builtin: 'scenarios/shaosong-jianyan-1127.js'
  },
  {
    key: 'tang840',
    filename: '晚唐·开成五年（官方）.json',
    id: 'sc-tang840-840',
    builtin: 'scenarios/tang840-840.js'
  }
];

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function readSources() {
  return ENTRIES.map((entry) => {
    const sourcePath = path.join(SOURCE_DIR, entry.filename);
    const source = officialSource.readOfficialScenario(sourcePath);
    if (officialSource.hasRedundantMapData(source.stored)) {
      throw new Error(officialSource.redundantMessage(sourcePath));
    }
    // raw 是真源原文（哈希、字节数认它）；data 是补回 mapData 后的运行时形态，派生物都从它生成。
    const raw = source.raw;
    const data = source.data;
    if (!data || data.id !== entry.id) {
      throw new Error(entry.filename + ' id 应为 ' + entry.id + '，实为 ' + (data && data.id));
    }
    return Object.assign({}, entry, {
      sourcePath,
      sourceRel: path.relative(REPO_ROOT, sourcePath).replace(/\\/g, '/'),
      raw,
      data,
      hash: sha256(Buffer.from(raw, 'utf8')),
      bytes: Buffer.byteLength(raw, 'utf8')
    });
  });
}

// 内建脚本有两种落点：
//   - 游戏页（有 P）：像从前一样注册进 P.scenarios，不另留引用，loader 复位时才能把整份数据放掉；
//   - 没有 P 的独立页面（剧本工坊预览、node 测试）：只登进 TMOfficialScenarioBuiltins 注册表，不轮询。
// 桌面 seeder 走 loader 装载后从 P.scenarios 取数据，所以不再需要第二份 seeder 主包。
function serializeBuiltin(entry) {
  return [
    '/* GENERATED FILE. Source: ' + entry.sourceRel + '. Run `node web/scripts/sync-official-scenarios.js`. */',
    '(function(global) {',
    '  "use strict";',
    '  var scenario = ' + serializeScenarioExpression(entry.data) + ';',
    '  function register() {',
    '    if (!global.P) { global.TMOfficialScenarioBuiltins = global.TMOfficialScenarioBuiltins || {}; global.TMOfficialScenarioBuiltins[scenario.id] = scenario; return; }',
    '    if (!Array.isArray(global.P.scenarios)) { setTimeout(register, 200); return; }',
    '    var i = global.P.scenarios.findIndex(function(s) { return s && s.id === scenario.id; });',
    '    if (i >= 0) global.P.scenarios.splice(i, 1);',
    '    global.P.scenarios.push(scenario);',
    '    try { console.log("[scenario] " + scenario.name + " 已注册 (id=" + scenario.id + ")"); } catch (_) {}',
    '  }',
    '  register();',
    '})(typeof window !== "undefined" ? window : globalThis);',
    ''
  ].join('\n');
}

function serializePreview(entries) {
  // 预览页不自带数据副本：先装 ../scenarios/*.js 三个内建（页面没有 P，它们只进注册表），这里按 id 换成编辑器用的 key。
  const keyById = {};
  entries.forEach((entry) => { keyById[entry.id] = entry.key; });
  return '/* GENERATED FILE. Source: ../scenarios/*.js（须先装载）. Run `node web/scripts/sync-official-scenarios.js`. */\n'
    + '(function(global){\n'
    + '  var KEY_BY_ID = ' + JSON.stringify(keyById) + ';\n'
    + '  var registry = global.TMOfficialScenarioBuiltins;\n'
    + '  var out = {};\n'
    + '  Object.keys(KEY_BY_ID).forEach(function(id){\n'
    + '    if (!registry || !registry[id]) throw new Error("official-scenarios-bundle.js: 须先装载 ../scenarios/*.js（缺 " + id + "）");\n'
    + '    out[KEY_BY_ID[id]] = registry[id];\n'
    + '  });\n'
    + '  global.TM_OFFICIAL_SCENARIOS = out;\n'
    + '})(typeof window !== "undefined" ? window : globalThis);\n';
}

function serializeEditorResetData(payload) {
  return [
    '/* GENERATED FILE. Run `node web/scripts/sync-official-scenarios.js`. */',
    '(function(global){',
    // Share the canonical runtime serializer so the same map isn't embedded twice.
    '  var data = ' + JSON.stringify(Object.fromEntries(Object.entries(payload).filter(([key]) => key !== 'scenario'))) + ';',
    '  data.scenario = ' + serializeScenarioExpression(payload.scenario) + ';',
    '  global.TM_SCENARIO_EDITOR_RESET_DATA = data;',
    '})(typeof window !== "undefined" ? window : globalThis);',
    ''
  ].join('\n');
}

function serializeEditorStartupData(payload) {
  // Fixed projection: adding a property to the full reset seed must not make
  // maps, people, or draft data silently return to the startup asset.
  const { sourceSha256, source, summary, blueprint } = payload;
  const metadata = { sourceSha256, source, summary, blueprint };
  return [
    '/* GENERATED FILE. Run `node web/scripts/sync-official-scenarios.js`. */',
    '(function(global){',
    '  global.TM_SCENARIO_EDITOR_STARTUP_DATA = ' + JSON.stringify(metadata) + ';',
    '})(typeof window !== "undefined" ? window : globalThis);',
    ''
  ].join('\n');
}

// 外藩职任：非玩家势力的 officeTree 与议事规程（politicalRules），按势力 id 存。
// 剧本给外藩新补职任后，此前开局的存档里没有这些职任，读档与过回合时由 TM.PoliticalActions 照此补回（tm-political-actions.js）。
// 存成 JSON 字串：只有补旧档时才解析，开局不必把几十万字的对象建出来；manifest.json 缩进时也不会把它摊成上千行。
function factionOffices(data) {
  const player = data.playerInfo && data.playerInfo.factionName;
  const out = {};
  (Array.isArray(data.factions) ? data.factions : []).forEach((fac) => {
    if (!fac || !fac.id || fac.isPlayer || (player && fac.name === player)) return;
    if (!fac.officeTree && !fac.politicalRules) return;
    const row = { name: fac.name };
    if (fac.officeTree) row.officeTree = fac.officeTree;
    if (fac.politicalRules) row.politicalRules = fac.politicalRules;
    out[fac.id] = row;
  });
  return JSON.stringify(out);
}

function buildArtifacts() {
  const entries = readSources();
  const tianqi = entries.find((entry) => entry.key === 'tianqi7');
  const files = new Map();

  entries.forEach((entry) => {
    entry.builtinContent = serializeBuiltin(entry);
    entry.builtinBytes = Buffer.byteLength(entry.builtinContent, 'utf8');
    entry.builtinHash = sha256(Buffer.from(entry.builtinContent, 'utf8'));
    files.set(path.join(WEB_ROOT, entry.builtin), entry.builtinContent);
    // 内置 JSON 副本给 Pages/安卓/热更在运行时取用，装的是运行时形态，不是真源原文。
    entry.runtimeJson = officialSource.runtimeText(entry.data);
    files.set(path.join(WEB_ROOT, 'bundled-scenarios', entry.filename), entry.runtimeJson);
  });
  files.set(path.join(WEB_ROOT, 'preview', 'official-scenarios-bundle.js'), serializePreview(entries));
  const builder = require('./build-scenario-editor-reset-data.js');
  const resetPayload = builder.buildPayload({ sourceSha256: tianqi.hash });
  files.set(path.join(WEB_ROOT, 'preview', 'scenario-editor-reset-data.js'), serializeEditorResetData(resetPayload));
  files.set(path.join(WEB_ROOT, 'preview', 'scenario-editor-startup-data.js'), serializeEditorStartupData(resetPayload));

  const manifest = {
    schemaVersion: 1,
    generatedFrom: 'scenarios/*（官方）.json',
    entries: entries.map((entry) => ({
      key: entry.key,
      id: entry.id,
      name: entry.data.name,
      era: entry.data.era || '',
      role: entry.data.role || '',
      background: entry.data.background || entry.data.overview || '',
      filename: entry.filename,
      source: entry.sourceRel,
      builtinScript: entry.builtin,
      scriptUrl: entry.builtin,
      active: entry.data.active !== false,
      hasMap: !!(entry.data.map && Array.isArray(entry.data.map.regions) && entry.data.map.regions.length),
      counts: {
        characters: Array.isArray(entry.data.characters) ? entry.data.characters.length : 0,
        factions: Array.isArray(entry.data.factions) ? entry.data.factions.length : 0,
        regions: entry.data.map && Array.isArray(entry.data.map.regions) ? entry.data.map.regions.length : 0
      },
      bytes: entry.builtinBytes,
      sha256: entry.builtinHash,
      sourceBytes: entry.bytes,
      sourceSha256: entry.hash,
      factionOffices: factionOffices(entry.data),
      // 旧档没有变量的账目映射。只给同剧本、同 ID、同单位的官方变量补充元数据，不覆盖自定义变量。
      armyArrearsVars: (Array.isArray(entry.data.variables) ? entry.data.variables : [])
        .filter(v => v && v.armyArrears)
        .map(v => ({ id:v.id, name:v.name, unit:v.unit, armyArrears:v.armyArrears }))
    }))
  };
  const manifestJson = JSON.stringify(manifest, null, 2);
  files.set(path.join(WEB_ROOT, 'bundled-scenarios', 'manifest.json'), manifestJson + '\n');
  files.set(
    path.join(WEB_ROOT, 'bundled-scenarios', 'manifest.js'),
    '/* GENERATED FILE. Run `node web/scripts/sync-official-scenarios.js`. */\n'
      + '(function(global){ global.TMOfficialScenarioManifest = ' + JSON.stringify(manifest) + '; })'
      + '(typeof window !== "undefined" ? window : globalThis);\n'
  );
  return { entries, files };
}

function sync(options) {
  const check = !!(options && options.check);
  const built = buildArtifacts();
  const mismatches = [];
  for (const [file, expected] of built.files) {
    const actual = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    if (actual === expected) continue;
    // Per-scenario JSON copies are intentionally gitignored inputs for
    // Pages/mobile staging. A fresh checkout may omit them until staging runs
    // sync; if present, however, they must still be byte-current.
    const rel = path.relative(REPO_ROOT, file).replace(/\\/g, '/');
    const optionalBundledJson = /^web\/bundled-scenarios\/.*（官方）\.json$/.test(rel);
    if (check && actual === null && optionalBundledJson) continue;
    if (check) {
      mismatches.push(rel);
      continue;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, expected, 'utf8');
    console.log('[official-sync] wrote ' + path.relative(REPO_ROOT, file));
  }
  if (check && mismatches.length) {
    throw new Error('官方剧本派生物过期或缺失：\n  - ' + mismatches.join('\n  - ') + '\n运行 node web/scripts/sync-official-scenarios.js 后提交 tracked 产物。');
  }
  console.log('[official-sync] ' + (check ? 'parity PASS' : 'sync PASS') + ' · sources=' + built.entries.length + ' artifacts=' + built.files.size);
  return built;
}

function main(argv) {
  const args = argv || process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log('Usage: node web/scripts/sync-official-scenarios.js [--check]');
    return;
  }
  sync({ check: args.includes('--check') });
}

if (require.main === module) {
  try { main(); }
  catch (err) { console.error('[official-sync] FAIL\n' + (err && err.stack || err)); process.exit(1); }
}

module.exports = { ENTRIES, REPO_ROOT, WEB_ROOT, SOURCE_DIR, buildArtifacts, serializeEditorResetData, serializeEditorStartupData, sync, main };
