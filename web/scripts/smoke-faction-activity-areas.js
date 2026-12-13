#!/usr/bin/env node
// smoke-faction-activity-areas.js — 势力「活动范围」验收（2026-12-02）
//
// 验收覆盖（见 docs/faction-activity-areas-plan-20261201.md）：
//   ① 数据与读档迁移：天启四家迁入 activityAreas 且 territories/provinceIds 清空，读两次世界不变（幂等）
//   ② 绍宋四家：新开局 initProvinceEconomy 不再造地、不再造随机人口账；旧档兜底账留着不用
//   ③ 读端三处：鸿雁/奏疏敌占区识别活动范围、AI 简报标「流动 · 活动于」、势力卡标「流动」并另列「活动范围」
//   ④ 经济口径：活动势力只取兵源不取正税（income === 0, militaryForce > 0）；有格子势力照旧税兵双取
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const WEB = path.resolve(__dirname, '..');
const REPO = path.resolve(WEB, '..');

let checks = 0;
function ok(cond, msg) { assert(cond, msg); checks++; }

function loadVm(gm, extra) {
  const ctx = Object.assign({
    console: { log() {}, warn() {}, error() {} },
    Math, JSON, Object, Array, Number, String, Boolean, Set, Map, Date, RegExp, Error,
    GM: gm,
    P: { conf: { gameMode: 'strict_hist' } },
    TM: {},
    clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)),
    random: () => 0.5
  }, extra || {});
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  ['tm-faction-paradigm.js', 'tm-faction-membership.js', 'tm-endturn-province.js'].forEach((f) => {
    vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), ctx, { filename: f });
  });
  return ctx;
}

// ① 天启四家真源声明 + 迁移 + 读两次档幂等 + 经济只取兵源不取正税
{
  const tianqi = JSON.parse(fs.readFileSync(path.join(REPO, 'scenarios/天启七年·九月（官方）.json'), 'utf8'));
  const targetNames = ['陕北饥民(将起)', '郑氏海商', '播州土司·杨氏(余裔)', '奢安之乱联军'];
  const expectedNativeAreas = {
    '陕北饥民(将起)': { name: '陕北饥民流动区', accounts: ['米脂', '延安', '绥德', '清涧', '安塞', '府谷'], kind: '起事', since: 1 },
    '郑氏海商': { name: '郑氏台海商路', accounts: ['厦门', '金门', '澎湖', '月港', '海澄', '安平海道'], kind: '商路', since: 1 },
    '播州土司·杨氏(余裔)': { name: '播州余裔山寨', accounts: ['海龙屯故地', '娄山关', '遵义旧治', '草塘寨', '真安州旧地'], kind: '残部', since: 1 },
    '奢安之乱联军': { name: '奢安水西永宁山地', accounts: ['永宁宣抚司', '水西四十八目', '乌撒', '赤水', '毕节', '叙永山道'], kind: '起事', since: 1 }
  };
  targetNames.forEach((n) => {
    const rawF = (tianqi.factions || []).find((x) => x && x.name === n);
    const exp = expectedNativeAreas[n];
    ok(rawF && Array.isArray(rawF.activityAreas) && rawF.activityAreas.length === 1, '天启官方剧本真源 ' + n + ' 已原生声明 1 条 activityAreas');
    const area = rawF.activityAreas[0];
    ok(area && area.name === exp.name && area.kind === exp.kind && area.since === exp.since, '天启官方剧本真源 ' + n + ' activityAreas 名称/类别/起始回合匹配: ' + JSON.stringify(area));
    ok(area && JSON.stringify(area.accounts) === JSON.stringify(exp.accounts), '天启官方剧本真源 ' + n + ' activityAreas.accounts 完整匹配');
  });
  const facs = (tianqi.factions || []).map((f) => ({
    id: f.id,
    name: f.name,
    type: f.type,
    territories: [],
    provinceIds: []
  }));
  const gm = {
    turn: 1,
    sid: 'sc-tianqi7-1627',
    facs,
    mapData: tianqi.map,
    adminHierarchy: tianqi.adminHierarchy,
    provinceStats: {},
    _provinceToFaction: {},
    vars: {}
  };
  const ctx = loadVm(gm);
  vm.runInContext('initProvinceEconomy()', ctx);
  ctx.TM.FactionMembership.migrateProvinceOwnership();
  const snap1 = JSON.stringify(targetNames.map((n) => {
    const f = gm.facs.find((x) => x.name === n);
    return { name: f.name, territories: f.territories, provinceIds: f.provinceIds, activityAreas: f.activityAreas };
  }));
  // 读第二次档（幂等）
  ctx.TM.FactionMembership.migrateProvinceOwnership();
  const snap2 = JSON.stringify(targetNames.map((n) => {
    const f = gm.facs.find((x) => x.name === n);
    return { name: f.name, territories: f.territories, provinceIds: f.provinceIds, activityAreas: f.activityAreas };
  }));
  ok(snap1 === snap2, '天启四家读两次档 territories/provinceIds/activityAreas 完全不变');

  const expectedAreas = {
    '陕北饥民(将起)': { name: '陕北饥民流动区', kind: '起事', sample: '米脂' },
    '郑氏海商': { name: '郑氏台海商路', kind: '商路', sample: '金门' },
    '播州土司·杨氏(余裔)': { name: '播州余裔山寨', kind: '残部', sample: '海龙屯故地' },
    '奢安之乱联军': { name: '奢安水西永宁山地', kind: '起事', sample: '永宁宣抚司' }
  };
  vm.runInContext('updateProvinceEconomy()', ctx);
  targetNames.forEach((n) => {
    const f = gm.facs.find((x) => x.name === n);
    const exp = expectedAreas[n];
    ok(Array.isArray(f.territories) && f.territories.length === 0, n + ' 领土为空数组');
    ok(Array.isArray(f.provinceIds) && f.provinceIds.length === 0, n + ' provinceIds 为空数组');
    ok(Array.isArray(f.activityAreas) && f.activityAreas.length === 1, n + ' 迁入 1 条 activityAreas');
    ok(f.activityAreas[0].name === exp.name && f.activityAreas[0].kind === exp.kind, n + ' 活动范围总名与类别匹配: ' + JSON.stringify(f.activityAreas[0]));
    ok(f.activityAreas[0].accounts.includes(exp.sample), n + ' 活动范围包含 ' + exp.sample);
    ok(f.income === 0, n + ' 活动势力不取正税 (income=' + f.income + ')');
    ok(f.militaryForce > 0, n + ' 活动势力可取兵源 (militaryForce=' + f.militaryForce + ')');
  });
}

// ② 绍宋四家：新开局不再造随机账；旧档兜底账留着不用
{
  const shaosong = JSON.parse(fs.readFileSync(path.join(REPO, 'scenarios/绍宋·建炎元年八月（官方）.json'), 'utf8'));
  const landlessNames = ['西军（关陕）', '太行八字军', '契丹反金 (耶律余睹部)', '群盗'];
  const gmFresh = {
    turn: 1,
    sid: 'sc-jianyan1-1127-shaosong',
    facs: (shaosong.factions || []).map((f) => ({ id: f.id, name: f.name, territories: [], provinceIds: [] })),
    mapData: shaosong.map,
    provinceStats: {},
    _provinceToFaction: {},
    vars: {}
  };
  const ctxFresh = loadVm(gmFresh);
  vm.runInContext('initProvinceEconomy()', ctxFresh);
  ctxFresh.TM.FactionMembership.migrateProvinceOwnership();
  landlessNames.forEach((n) => {
    const f = gmFresh.facs.find((x) => x.name === n);
    ok(!gmFresh.provinceStats[n], '绍宋新开局不再给 ' + n + ' 造随机人口账');
    ok(f && f.territories.length === 0 && (!f.activityAreas || f.activityAreas.length === 0), '绍宋 ' + n + ' 领土与活动范围均为空');
  });

  // 模拟旧档：已有兜底造出来的随机账
  const gmLegacy = {
    turn: 5,
    sid: 'sc-jianyan1-1127-shaosong',
    facs: [{ id: 'fac_xijun', name: '西军（关陕）', territories: ['西军（关陕）'], provinceIds: ['西军（关陕）'] }],
    mapData: { regions: [{ id: 'r1', name: '临安', owner: '南宋' }] },
    provinceStats: {
      '西军（关陕）': {
        name: '西军（关陕）', owner: '西军（关陕）', population: 58216, wealth: 60, stability: 70, development: 50,
        unrest: 10, corruption: 20, taxRevenue: 0, militaryRecruits: 582,
        militaryDetail: { recruitmentSource: 'fallback.population' }
      }
    },
    _provinceToFaction: { '西军（关陕）': '西军（关陕）' },
    vars: {}
  };
  const ctxLegacy = loadVm(gmLegacy);
  ctxLegacy.TM.FactionMembership.migrateProvinceOwnership();
  vm.runInContext('updateProvinceEconomy()', ctxLegacy);
  const xj = gmLegacy.facs[0];
  ok(xj.territories.length === 0 && (!xj.activityAreas || xj.activityAreas.length === 0), '旧档绍宋兜底项不搬进活动范围且清空领土');
  ok(!!gmLegacy.provinceStats['西军（关陕）'], '旧档随机人口账留着不删');
  ok(xj.income === 0 && xj.militaryForce === 0, '旧档随机人口账留着但不用（税入与兵源均为 0）');
}

// ③ 读端：鸿雁敌占区 + AI 简报 + 势力卡 realm.js
{
  const gm = {
    turn: 3,
    facs: [
      { id: 'f_player', name: '明朝廷', isPlayer: true, territories: ['京师'], provinceIds: ['京师'] },
      {
        id: 'f_rebel', name: '陕北饥民(将起)', isPlayer: false, playerRelation: -60,
        territories: [], provinceIds: [],
        activityAreas: [{ name: '陕北饥民流动区', accounts: ['米脂', '延安'], kind: '起事', since: 1 }],
        aiStrategy: '流动作战'
      }
    ],
    _sieges: [],
    mapData: { regions: [{ id: 'r_bj', name: '京师', owner: '明朝廷' }] }
  };
  const ctx = loadVm(gm, { _ltIsRouteBlocked: () => false });
  require('./lib-faction-views-runtime').install(ctx);
  ctx.TM.Factions.migratePerspective(gm,ctx.P);
  vm.runInContext(fs.readFileSync(path.join(WEB, 'tm-hongyan-office.js'), 'utf8'), ctx, { filename: 'tm-hongyan-office.js' });
  const safeMizhi = vm.runInContext('_ltIsSafePath({ fromLocation: "京师", toLocation: "米脂" })', ctx);
  const safeNanjing = vm.runInContext('_ltIsSafePath({ fromLocation: "京师", toLocation: "南京" })', ctx);
  ok(safeMizhi === false, '鸿雁敌占区检查：敌对活动势力的活动地点「米脂」判为不安全路径');
  ok(safeNanjing === true, '鸿雁敌占区检查：非敌占区「南京」判为安全路径');

  // AI 简报（tm-endturn-core.js FactionAIBridge.formatForPrompt）
  const coreCtx = loadVm(gm, { EndTurnHooks: { register() {}, registerFragment() {} }, GameHooks: { on() {} }, _$: () => ({ style: {}, classList: { add(){}, remove(){} } }) });
  require('./lib-faction-views-runtime').install(coreCtx);
  vm.runInContext(fs.readFileSync(path.join(WEB, 'tm-endturn-core.js'), 'utf8'), coreCtx, { filename: 'tm-endturn-core.js' });
  const promptOut = coreCtx.TM.FactionAiMainloopBridge.formatForPrompt(gm, { playerInfo: { factionName: '明朝廷' } });
  ok(typeof promptOut === 'string' && promptOut.includes('[流动 · 活动于：陕北饥民流动区（米脂、延安）]'), 'AI 势力简报标为「流动」并列出活动范围: ' + promptOut);

  // 势力卡适配器（用 esbuild 编译 web/ui/adapter/realm.js 为 CJS 在 vm 中真跑 faction()）
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'));
  const bundled = esbuild.buildSync({
    entryPoints: [path.join(WEB, 'ui/adapter/realm.js')],
    bundle: true,
    format: 'cjs',
    write: false
  }).outputFiles[0].text;
  const realmMod = { exports: {} };
  const realmCtx = {
    module: realmMod, exports: realmMod.exports, console, Object, Array, Number, String, Boolean, Math, Set, Map, Date, RegExp, JSON,
    window: {
      GM: Object.assign({}, gm, { _facIndex: { byName: { '陕北饥民(将起)': { provinces: [], chars: [], metrics: {} } } } }),
      P: { playerInfo: { factionName: '明朝廷' } },
      TM: {}
    }
  };
  ctx.SettlementPipeline={register(){}};
  vm.runInContext(fs.readFileSync(path.join(WEB, 'tm-feudal-warfare.js'),'utf8'),ctx,{filename:'tm-feudal-warfare.js'});
  Object.assign(realmCtx.window,{TM:ctx.TM,_tmIsPlayerFaction:ctx._tmIsPlayerFaction});
  realmCtx.globalThis = realmCtx;
  vm.createContext(realmCtx);
  vm.runInContext(bundled, realmCtx, { filename: 'realm.bundle.cjs' });
  const card = realmMod.exports.faction('f_rebel');
  const terrStat = (card.stats || []).find((r) => r[0] === '领地');
  const bantu = (card.juan || []).find((j) => j[0] === '版图')[2];
  const actRow = (bantu.rows || []).find((r) => r.k === '活动范围');
  const statusRow = (bantu.rows || []).find((r) => r.k === '状态');
  ok(terrStat && terrStat[1] === '流动', '势力卡领地统计栏对无格子活动势力标「流动」: ' + JSON.stringify(card.stats));
  ok(statusRow && statusRow.v === '流动', '势力卡版图卷标明「状态：流动」');
  ok(actRow && actRow.v.includes('陕北饥民流动区') && actRow.v.includes('米脂'), '势力卡版图卷另列活动范围与地点: ' + JSON.stringify(actRow));
  // ④ 起事占城后活动范围相应减项（闭环验证）
  const capGm = {
    turn: 4,
    facs: [
      { id: 'f_m', name: '明朝廷', territories: ['延安'], provinceIds: ['延安'] },
      { id: 'f_r', name: '陕北饥民(将起)', territories: [], provinceIds: [], activityAreas: [{ name: '陕北饥民流动区', accounts: ['米脂', '延安'], kind: '起事', since: 1 }] }
    ],
    mapData: { regions: [{ id: 'r_ya', name: '延安', owner: '明朝廷', accountingLeafNames: ['延安', '米脂'] }] },
    _provinceToFaction: { 'r_ya': '明朝廷', '延安': '明朝廷' },
    provinceStats: { '延安': { owner: '明朝廷', population: 100000, stability: 50, unrest: 20 } }
  };
  const capCtx = loadVm(capGm);
  capCtx.TM.FactionMembership.applyProvinceTransfers([{ regionRef: 'r_ya', newOwner: '陕北饥民(将起)', reason: '起事破城' }], { silent: true });
  capCtx.TM.FactionMembership.migrateProvinceOwnership();
  const rebelAfter = capGm.facs[1];
  ok(rebelAfter.territories.includes('延安'), '起事占城后延安进入领土清单');
  ok(Array.isArray(rebelAfter.activityAreas) && rebelAfter.activityAreas.length === 0, '活动范围中已占领的地点自动减项并在清空后移除条目: ' + JSON.stringify(rebelAfter.activityAreas));

  console.log('[smoke-faction-activity-areas] PASS ' + checks + ' 项：活动范围数据迁移幂等、绍宋不再造账、读端三处识别流动与活动范围、经济只取兵源不取正税');
}
