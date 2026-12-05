#!/usr/bin/env node
// smoke-faction-land-accounts.js — 势力地上的账，按它占的格子底下记着的账算（2026-12-01）
//
// 背景：地图上一格底下可以记好几笔账（格子上的 accountingLeafNames；天启七年科尔沁一格底下记着科尔沁左翼、右翼……6 笔）。
//   每回合给势力算税入、兵源，原先拿领土里的格子名直接去 GM.provinceStats 找账。格子名下没有账，
//   草原诸部七家每回合都算成 0。
// 本测：vm 装 tm-faction-membership.js 与 tm-endturn-province.js，摆一个小世界：
//   草原部占「北原」一格，这一格底下记着左翼、中翼、右翼三笔账；中原国占「东州」一格，账就记在格子名下；
//   起事者地图上一格都没有，账上占着「山寨」。
//   ① 真跑一遍 updateProvinceEconomy：每家的税入、兵源等于它名下这些账在这一回合算出来的数之和，草原部不再是 0
//   ② getProvinceAccounts：草原部是那三笔子区划的账，中原国是格子自己那笔，起事者仍是它领土清单上的地名
//   ③ 派生经济的治理系数（NPC 年税入乘它）看这一格底下各笔账：草原部的账安稳富庶时高于 1、民乱四起时低于 1，
//     年税入跟着变（原先格子名下找不到账，一律按 1）；账就记在格子名下的中原国，算法与原先一样
//   ④ 每回合三系统那一步（tm-three-systems-ext.js 的 updateFactionState）：安定按名下的账汇总，领土清单仍是格子。
//     原先这一步末尾拿汇总用的账名覆盖领土：草原部的领土每回合变成左翼、中翼、右翼，读档又被改回「北原」；
//     起事者活动范围里的账「山寨」被写进领土，AI 简报里的「流动」标记随之消失（12-05）。
//     剧本给的结构化人口（registered、actual……）原样留着，相对分另记在 populationScore（原先被改写成一个数，12-02 修，12-05 补测）
// 运行：node web/scripts/smoke-faction-land-accounts.js
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
let checks = 0;
function ok(cond, msg) { if (!cond) throw new Error(msg); checks++; }

function world() {
  const acct = (owner, population) => ({ owner, population, wealth: 62, stability: 66, development: 58, corruption: 30, unrest: 10, taxLevel: '中', terrain: '平原' });
  const GM = {
    turn: 3, vars: {}, playerInfo: {},
    facs: [
      { id: 'fa', name: '草原部', territories: ['北原'], provinceIds: ['北原'] },
      { id: 'fb', name: '中原国', territories: ['东州'], provinceIds: ['东州'] },
      { id: 'fc', name: '起事者', territories: ['山寨'], provinceIds: ['山寨'] }
    ],
    mapData: { provinceMigration: [], regions: [
      { id: 'r1', name: '北原', owner: 'fa', currentOwner: 'fa', accountingLeafNames: ['左翼', '中翼', '右翼'] },
      { id: 'r2', name: '东州', owner: 'fb', currentOwner: 'fb', accountingLeafNames: ['东州'] }
    ] },
    _provinceToFaction: {},
    provinceStats: {
      '左翼': acct('草原部', 60000), '中翼': acct('草原部', 40000), '右翼': acct('草原部', 30000),
      '东州': acct('中原国', 200000), '山寨': acct('起事者', 20000)
    }
  };
  const ctx = {
    console: { log() {}, info() {}, warn() {}, error() {} }, GM, P: { conf: {} },
    Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp, Set, Map, isFinite, parseInt, parseFloat, isNaN,
    clamp: (v, lo, hi) => Math.min(hi, Math.max(lo, v)), getTimeRatio: () => 1 / 12
  };
  ctx.window = ctx; ctx.global = ctx; ctx.globalThis = ctx; ctx.TM = {};
  vm.createContext(ctx);
  ['tm-faction-paradigm.js', 'tm-faction-membership.js', 'tm-endturn-province.js', 'tm-faction-derived-economy.js', 'tm-three-systems-ext.js'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f }));
  return ctx;
}

const ctx = world();
const FM = ctx.TM.FactionMembership;

// ① 每回合的税入、兵源（先跑：原先的毛病就出在这里）
FM.migrateActivityAreas();
vm.runInContext('updateProvinceEconomy()', ctx);
const G = ctx.GM, total = (keys, field) => keys.reduce((s, k) => s + (Number(G.provinceStats[k][field]) || 0), 0);
const [steppe, central, rebels] = G.facs;
const steppeTax = total(['左翼', '中翼', '右翼'], 'taxRevenue'), steppeRecruits = total(['左翼', '中翼', '右翼'], 'militaryRecruits');
ok(steppeTax > 0 && steppeRecruits > 0, '这一回合三笔账都算出了税与兵源 ' + JSON.stringify({ steppeTax, steppeRecruits }));
ok(steppe.income === steppeTax, '草原部税入 = 三笔账的税之和（原先拿格子名找账，算成 0）' + JSON.stringify({ income: steppe.income, steppeTax }));
ok(steppe.militaryForce === steppeRecruits, '草原部兵源 = 三笔账的兵源之和 ' + JSON.stringify({ militaryForce: steppe.militaryForce, steppeRecruits }));
ok(central.income === G.provinceStats['东州'].taxRevenue && central.militaryForce === G.provinceStats['东州'].militaryRecruits, '中原国照旧是东州那一笔');
ok(rebels.income === 0 && rebels.militaryForce === G.provinceStats['山寨'].militaryRecruits && rebels.militaryForce > 0, '无格子起事者迁入活动范围后只取兵源不取正税 ' + JSON.stringify({ income: rebels.income, militaryForce: rebels.militaryForce }));

// ② 名下的账
ok(JSON.stringify(FM.getProvinceAccounts('草原部')) === JSON.stringify(['左翼', '中翼', '右翼']), '草原部名下是「北原」一格底下记着的三笔账 ' + JSON.stringify(FM.getProvinceAccounts('草原部')));
ok(JSON.stringify(FM.getProvinceAccounts('fa')) === JSON.stringify(['左翼', '中翼', '右翼']), '按势力编号问也一样');
ok(JSON.stringify(FM.getProvinceAccounts('中原国')) === JSON.stringify(['东州']), '中原国的账就记在格子名下');
ok(JSON.stringify(FM.getProvinceAccounts('起事者')) === JSON.stringify([]) && JSON.stringify(FM.getActivityAccounts('起事者')) === JSON.stringify(['山寨']), '地图上一格都没有的起事者，领土账为空、活动范围账为山寨');

// ③ 派生经济的治理系数
const FDE = ctx.TM.FactionDerivedEconomy, entry = { provinces: ['北原'], metrics: { totalSoldiers: 0, armyCount: 0, arrearsArmies: 0 }, armies: [] };
const setSteppe = (fields) => ['左翼', '中翼', '右翼'].forEach((k) => Object.assign(G.provinceStats[k], fields));
setSteppe({ stability: 80, wealth: 75, corruption: 20, unrest: 5 });
const calm = FDE._computeOne(steppe, entry);
setSteppe({ stability: 20, wealth: 30, corruption: 70, unrest: 90 });
const troubled = FDE._computeOne(steppe, entry);
ok(calm.governanceFactor > 1, '草原部那一格底下的账安稳富庶，治理系数高于 1（原先格子名下找不到账，一律按 1）' + JSON.stringify({ calm: calm.governanceFactor }));
ok(troubled.governanceFactor < 1, '三笔账民乱四起、吏治败坏，治理系数低于 1 ' + JSON.stringify({ troubled: troubled.governanceFactor }));
ok(troubled.annualTaxIncome < calm.annualTaxIncome, '年税入跟着治理系数变 ' + JSON.stringify({ calm: calm.annualTaxIncome, troubled: troubled.annualTaxIncome }));
const centralEntry = { provinces: ['东州'], metrics: entry.metrics, armies: [] };
const withLeaves = FDE._computeOne(central, centralEntry).governanceFactor;
delete G.mapData.regions[1].accountingLeafNames;
const plain = FDE._computeOne(central, centralEntry).governanceFactor;
ok(withLeaves === plain && withLeaves !== 1, '账就记在格子名下的中原国：记不记子区划，治理系数一样（与原先算法相同）' + JSON.stringify({ withLeaves, plain }));

// ④ 每回合三系统那一步
const rebelAreas = JSON.stringify(rebels.activityAreas);
central.population = { registered: 180000, actual: 200000, ethnicities: { '汉': 1 } };
const centralPop = JSON.stringify(central.population);
ctx.ThreeSystemsExt.updateFactionState();
ok(JSON.stringify(central.population) === centralPop && central.populationScore > 0, '中原国剧本给的结构化人口原样留着，相对分另记在 populationScore（原先被改写成一个数）' + JSON.stringify({ population: central.population, populationScore: central.populationScore }));
ok(steppe.stability === 20, '草原部的安定按「北原」底下三笔账汇总（③ 末尾三笔账的安定都是 20）' + JSON.stringify({ stability: steppe.stability }));
ok(JSON.stringify(steppe.territories) === '["北原"]' && JSON.stringify(steppe.provinceIds) === '["北原"]', '过完这一步，草原部的领土仍是「北原」一格（原先被写成汇总用的账名）' + JSON.stringify({ territories: steppe.territories, provinceIds: steppe.provinceIds }));
ok(JSON.stringify(rebels.territories) === '[]' && JSON.stringify(rebels.provinceIds) === '[]' && JSON.stringify(rebels.activityAreas) === rebelAreas, '地图上一格都没有的起事者，领土仍为空、活动范围不动（原先活动范围的账被写进领土）' + JSON.stringify({ territories: rebels.territories, provinceIds: rebels.provinceIds, activityAreas: rebels.activityAreas }));

console.log('[smoke-faction-land-accounts] PASS ' + checks + ' 项：势力名下的账按它占的格子底下记着的账算，每回合税入、兵源是这些账之和，NPC 治理系数看格子底下各笔账，三系统那一步按账汇总、领土仍是格子');
