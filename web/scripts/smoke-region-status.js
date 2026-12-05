#!/usr/bin/env node
/* eslint-env node */
// smoke-region-status.js — 地块状态系统实跑断言（2026-06-12）
// 验：normalize 只拦物理上不可能的（岁入至多减尽）、期限按日（2026-11-17）→ add 同源替换、每地不封顶 →
//     econMult（每条至多减尽，连乘不封顶）→
//     tick（过期按日钟/回合；民心摊叶只拦出 0～100、0 与 100 只拦往那一头走；繁荣缓变；只扫游戏里那份、同一州只结一次）→
//     建筑钩子（工成投利/失修撤/拆毁撤）→
//     cascade 乘子 vm 实跑 → 五处接线源码契约。
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const WEB = path.join(__dirname, '..');
require(path.join(WEB, 'tm-field-pipelines.js')); // 注册 globalThis.TM.FieldPipes（近账 ledger 依赖）
require(path.join(WEB, 'tm-sim-time.js'));        // 注册 globalThis.TM.SimTime（累计日钟：按日记的状态对着它判到期）
const RS = require(path.join(WEB, 'tm-region-status.js'));

let passed = 0, failed = 0;
function ok(cond, msg) {
  if (cond) { passed += 1; console.log('  PASS', msg); }
  else { failed += 1; console.error('  FAIL', msg); }
}

// ── 1. normalize：只拦物理上不可能的（2026-11-17·行动结算稿 3.2、3.4 节：征收乘子不为负、民心不出 0～100；期限按日、不设上限）──
const n1 = RS.normalize({ kind: 'disaster', name: '蝗灾', econPct: -0.9, minxinPerTurn: -9, durationTurns: 99 }, { turn: 5 });
ok(n1.econPct === -0.9, 'econPct -90% 照写（原先夹到 -25%）');
ok(n1.minxinPerTurn === -9, '民心 -9/回合照写（原先夹到 -2）');
ok(n1.expiresTurn === 104, '按回合记的（引擎每回合续期那几种）工期 99 照写：5+99=104（原先夹到 24）');
ok(RS.normalize({ name: '赤地', kind: 'disaster', econPct: -1.5 }, { turn: 5 }) === null, '岁入减过十成（econPct -1.5）：整条不立');
ok(/至多减尽/.test(RS.invalidReason({ name: '赤地', econPct: -1.5 })), '不立的原因写明「岁入至多减尽」，调用方拿去记未落地');
ok(RS.normalize({ name: '赤地千里', kind: 'disaster', econPct: -1 }, { turn: 5 }).econPct === -1, 'econPct -1（减尽）立得起来');
ok(RS.normalize({ name: '开埠', kind: 'event', econPct: 0.3, durationDays: 0 }, { turn: 5 }) === null && RS.invalidReason({ name: '开埠', econPct: 0.3, durationDays: 0 }) !== '', 'durationDays 写 0：不立（长存就不写）');
const n3 = RS.normalize({ name: '开埠', kind: 'event', econPct: 0.3, durationDays: 365 }, { turn: 5 });
ok(n3.startDay === 120 && n3.expiresDay === 485 && n3.expiresTurn === null, '按日记：没日钟记录时今天按（回合−1）×30＝第 120 日，到期第 485 日');
ok(RS.normalize({ kind: 'wonder' }, { turn: 1 }) === null, '无名状态不立账');
ok(RS.normalize({ name: '空效', kind: 'event' }, { turn: 1 }) === null, '全空效果且无叙述不立账');
const n2 = RS.normalize({ name: '永续观', kind: 'wonder', econPct: 0.1 }, { turn: 3 });
ok(n2.expiresTurn === null && n2.kind === 'wonder', '缺省工期 = 永续');
ok(RS.normalize({ name: 'X', kind: '邪门类', econPct: 0.1 }, { turn: 1 }).kind === 'event', '未知 kind 归风云');

// ── 2. add：同源同名替换；每地不封顶 ──
const div = { name: '河南', minxin: 60, prosperity: 50 };
RS.add(div, { kind: 'event', name: '丰年', econPct: 0.1 }, { turn: 1 });
RS.add(div, { kind: 'event', name: '丰年', econPct: 0.05 }, { turn: 2 });
ok(div.statusEffects.length === 1 && div.statusEffects[0].econPct === 0.05, '同源同名替换不重复立账');
for (let i = 0; i < 15; i++) RS.add(div, { kind: 'event', name: '杂事' + i, econPct: 0.01 }, { turn: 3 });
ok(div.statusEffects.length === 16 && div.statusEffects[0].name === '丰年', '每地不再封顶：丰年和十五条杂事都在（原先封顶 12 条，先挂的被挤掉）');
ok(Array.isArray(div._fieldLedger.status), 'S7 近账：状态立账入环账');

// ── 3. econMult：每条至多把岁入减到零，连乘不封顶 ──
const d2 = { statusEffects: [{ econPct: 0.1 }, { econPct: -0.05 }] };
ok(RS.econMult(d2) === 1.045, '乘子 1.1×0.95 = 1.045（4 位精度）');
ok(RS.econMult({}) === 1, '零状态乘子 = 1（行为不变）');
const d3 = { statusEffects: [{ econPct: 0.25 }, { econPct: 0.25 }, { econPct: 0.25 }, { econPct: 0.25 }] };
ok(RS.econMult(d3) === 2.4414, '乘子不再封顶 1.6：1.25 连乘四次＝2.4414');
ok(RS.econMult({ statusEffects: [{ econPct: -1 }, { econPct: 0.5 }] }) === 0, '一条减尽（-1）：本地岁入归零，别的增益乘不回来');
ok(RS.econMult({ statusEffects: [{ econPct: -1.5 }] }) === 0, '旧档里减过十成的状态：乘子不为负，按零算');

// ── 4. tick：过期 / 民心摊叶 / 繁荣缓变 ──
const td = {
  name: '山东', minxin: 60, prosperity: 50,
  statusEffects: [
    { id: 'a', kind: 'disaster', name: '水患', econPct: -0.2, minxinPerTurn: -1, expiresTurn: 11 },
    { id: 'b', kind: 'event', name: '将过期', econPct: 0.1, minxinPerTurn: 0, expiresTurn: 10 }
  ]
};
// 区划只留游戏里那份（GM·2026-11-15）：区划挂在 GM 上，P 只给开局与编辑器
const tP = { adminHierarchy: { player: { divisions: [td] } } };
let st = RS.tick({ turn: 10, adminHierarchy: tP.adminHierarchy }, {});
ok(td.statusEffects.length === 1 && td.statusEffects[0].id === 'a', '到期状态清除（expiresTurn=10·turn=10）');
ok(st.expired === 1, 'tick 统计 expired');
ok(td.minxin === 59, '状态民心 -1 摊叶 60→59');
// 繁荣缓变：minxin 59 → +0.08；econMult 0.8 → -0.8；净 -0.72 → 50-0.72=49.28
ok(td.prosperity === 49.28, '繁荣缓变：灾异之地 50→49.28（民心+状态乘子合算）');
ok(Array.isArray(td._fieldLedger.prosperity), 'S7 近账：繁荣缓变入环账');
// 无 prosperity 字段不凭空造
const td2 = { name: '无繁荣', minxin: 80, statusEffects: [{ kind: 'event', name: '祥瑞', econPct: 0.2, minxinPerTurn: 0, expiresTurn: null }] };
tP.adminHierarchy.player.divisions.push(td2);
RS.tick({ turn: 11, adminHierarchy: tP.adminHierarchy }, {});
ok(td2.prosperity === undefined, '无 prosperity 字段不凭空造字段');

// ── 4b. tick 只扫游戏里那份区划（11-15·区划只留一份；11-14 两份都扫的补丁撤去）：游戏里那份（GM.adminHierarchy）上挂的状态
//   过期、摊民心、繁荣缓变；剧本库那份（P.adminHierarchy）不再扫；同一州只结一次 ──
const gLeaf = { name: '延安府', minxin: 30, prosperity: 40, statusEffects: [
  { id: 'r', kind: 'disaster', name: '民变扰攘', econPct: -0.04, minxinPerTurn: -0.4, expiresTurn: 12, source: 'revolt' },
  { id: 'q', kind: 'disaster', name: '流寇劫掠', econPct: -0.1, minxinPerTurn: -1, expiresTurn: 11, source: 'roving' }
] };
const pLeaf = { name: '延安府', minxin: 15, prosperity: 40 };   // 剧本库那份：同名、另一个对象、没挂状态
const gGM = { turn: 11, adminHierarchy: { player: { divisions: [{ name: '陕西', children: [gLeaf] }] } } };
const gP = { adminHierarchy: { player: { divisions: [{ name: '陕西', children: [pLeaf] }] } } };
const st4b = RS.tick(gGM, gP);
ok(gLeaf.statusEffects.length === 1 && gLeaf.statusEffects[0].id === 'r' && st4b.expired === 1, '游戏里那份：到期的「流寇劫掠」撤掉（原先只扫剧本库那份，挂上就永远压征收）');
ok(gLeaf.minxin === 29.6, '游戏里那份：状态民心 −0.4 落到州上 30→29.6（实得 ' + gLeaf.minxin + '）');
// 繁荣：民心 29.6 → (29.6−55)×0.02＝−0.508；乘子 0.96 → −0.16；净 −0.668 → 39.33
ok(gLeaf.prosperity === 39.33, '游戏里那份：繁荣缓变 40→39.33（实得 ' + gLeaf.prosperity + '）');
ok(pLeaf.minxin === 15 && pLeaf.prosperity === 40, '剧本库那份不再扫（区划只留游戏里那份）：同名州民心、繁荣都不动（实得 ' + pLeaf.minxin + '/' + pLeaf.prosperity + '）');
const shared = { name: '开封府', minxin: 50, statusEffects: [{ id: 's', kind: 'disaster', name: '水患', econPct: 0, minxinPerTurn: -1, expiresTurn: null }] };
const sharedAH = { player: { divisions: [shared] } };
RS.tick({ turn: 5, adminHierarchy: sharedAH }, { adminHierarchy: sharedAH });
ok(shared.minxin === 49, '两份是同一对象：同一州只结一次 50→49（实得 ' + shared.minxin + '）');
const shared2 = { name: '归德府', minxin: 50, statusEffects: [{ id: 's2', kind: 'disaster', name: '水患', econPct: 0, minxinPerTurn: -1, expiresTurn: null }] };
const P2 = { adminHierarchy: { player: { divisions: [shared2] } } };
RS.tick({ turn: 5, adminHierarchy: { player: P2.adminHierarchy.player } }, P2);
ok(shared2.minxin === 49, '两份共用同一州对象：也只结一次 50→49（实得 ' + shared2.minxin + '）');

// ── 4c. 民心只拦出 0～100（11-17 起不设地板 20、不夹每回合 ±2）；0、100 只拦往那一头走，本就越界的旧数据不被往回拽 ──
const mkMx = (mx) => ({ name: 'd' + mx, minxin: mx });
const low = mkMx(11), mid = mkMx(25), nearZero = mkMx(0.3), upLow = mkMx(11), stack = mkMx(50), under = mkMx(-3);
[low, mid, nearZero, under].forEach((d) => RS.add(d, { name: '民变扰攘', kind: 'disaster', minxinPerTurn: -0.4, durationTurns: 2, source: 'revolt' }, { turn: 3 }));
RS.add(upLow, { name: '赈济', kind: 'player', minxinPerTurn: 0.5, durationTurns: 2, source: 'relief' }, { turn: 3 });
RS.add(stack, { name: '流寇劫掠', kind: 'disaster', minxinPerTurn: -1.5, durationTurns: 2, source: 'roving' }, { turn: 3 });
RS.add(stack, { name: '民变扰攘', kind: 'disaster', minxinPerTurn: -1, durationTurns: 2, source: 'revolt' }, { turn: 3 });
RS.add(stack, { name: '豪强坐大', kind: 'event', minxinPerTurn: -1.2, durationTurns: 4, source: 'magnate' }, { turn: 3 });
RS.tick({ turn: 3, adminHierarchy: { player: { divisions: [low, mid, nearZero, upLow, stack, under] } } }, {});
ok(low.minxin === 10.6, '民心 11 遇 −0.4 → 10.6（原先地板 20 之下纹丝不动；实得 ' + low.minxin + '）');
ok(mid.minxin === 24.6, '民心 25 遇 −0.4 → 24.6');
ok(nearZero.minxin === 0, '民心 0.3 遇 −0.4：停在 0（民心不出 0～100；实得 ' + nearZero.minxin + '）');
ok(upLow.minxin === 11.5, '民心 11 遇 +0.5 → 11.5');
ok(stack.minxin === 46.3, '流寇、民变、豪强三条叠起来每回合 −3.7 照落：50→46.3（原先合计夹到 −2；实得 ' + stack.minxin + '）');
ok(under.minxin === -3, '本就越界的旧数据（−3）不被往回拽（实得 ' + under.minxin + '）');

// ── 4d. 期限按日：对着累计日钟（TM.SimTime）判到期，回合被约见截短也不走样 ──
const dd = { name: '登州府', minxin: 50, statusEffects: [] };
const dGM = { turn: 5, _tmTime: { version: 1, currentDay: 90, segments: [] }, adminHierarchy: { player: { divisions: [dd] } } };
RS.add(dd, { kind: 'event', name: '开埠', econPct: 0.3, durationDays: 20 }, dGM);
ok(dd.statusEffects[0].startDay === 90 && dd.statusEffects[0].expiresDay === 110, '按日钟记：第 90 日立，第 110 日到期');
ok(RS.remainingText(dd.statusEffects[0], dGM) === '余20日', '余期写「余20日」');
dGM.turn = 6; dGM._tmTime.currentDay = 100;   // 这回合被约见截成 10 日：按回合折该是第 150 日，日钟实到第 100 日
RS.tick(dGM, {});
ok(dd.statusEffects.length === 1 && RS.remainingText(dd.statusEffects[0], dGM) === '余10日', '回合被截短：日钟才到第 100 日，状态还在、余 10 日（按回合折就提前撤了）');
dGM.turn = 7; dGM._tmTime.currentDay = 110;
const st4d = RS.tick(dGM, {});
ok(dd.statusEffects.length === 0 && st4d.expired === 1, '日钟到第 110 日：到期撤掉');
ok(RS.remainingText({ name: '长存', econPct: 0.1, expiresTurn: null }, dGM) === '长存' && RS.remainingText({ name: '流寇劫掠', expiresTurn: 9 }, dGM) === '余2回合', '没有到期的写「长存」；引擎每回合续期的仍按回合写');

// ── 5. 建筑钩子（require building-works·statusApi 经 globalThis.TM 找到本模块）──
const BW = require(path.join(WEB, 'tm-building-works.js'));
const bd = {
  name: '湖北', minxin: 60,
  economyBase: { commerceVolume: 10000 },
  publicTreasury: { money: { stock: 99999, available: 99999 } },
  buildings: [{ name: '织造大坊', level: 1, status: 'building', remainingTurns: 1, costActual: 30000 }]
};
const bP = { buildingSystem: { enabled: true, buildingTypes: [] }, adminHierarchy: { player: { divisions: [bd] } } };
BW.tick({ turn: 20, adminHierarchy: bP.adminHierarchy }, bP);   // 营造只扫游戏里那份（GM）；P 只供建筑类型表
const grant = (bd.statusEffects || []).find(e => e.name.indexOf('织造大坊') >= 0);
ok(!!grant && grant.kind === 'building', '完工投「工成之利」状态');
ok(grant.econPct === 0.015, '之利幅度 = cost/200万 = 1.5%');
// 失修撤
bd.publicTreasury.money.stock = 0; bd.publicTreasury.money.available = 0;
BW.tick({ turn: 21, adminHierarchy: bP.adminHierarchy }, bP); BW.tick({ turn: 22, adminHierarchy: bP.adminHierarchy }, bP); BW.tick({ turn: 23, adminHierarchy: bP.adminHierarchy }, bP);
ok(bd.buildings[0].status === 'neglected', '连欠失修（前置）');
ok(!(bd.statusEffects || []).some(e => e.name.indexOf('织造大坊') >= 0), '失修 → 之利撤');
// 修缮复用复挂
bd.publicTreasury.money.stock = 99999;
BW.tick({ turn: 24, adminHierarchy: bP.adminHierarchy }, bP);
ok((bd.statusEffects || []).some(e => e.name.indexOf('织造大坊') >= 0), '修缮复用 → 之利复挂');
// 拆毁撤
BW.revertBuilding(bd, bd.buildings[0]);
ok(!(bd.statusEffects || []).some(e => e.name.indexOf('织造大坊') >= 0), '拆毁 → 之利撤');

// ── 6. cascade 乘子 vm 实跑 ──
const fiscalSrc = fs.readFileSync(path.join(WEB, 'tm-fiscal-engine.js'), 'utf8').replace(/\r\n/g, '\n');
const i0 = fiscalSrc.indexOf('function taxBase(div, tax)');
const i1 = fiscalSrc.indexOf('function splitCascadeAmount');
const ctx = {
  safeNumber: function (v, d) { var n = Number(v); return isFinite(n) ? n : (d || 0); },
  _ensureEconomyBase: function (d) { return (d && d.economyBase) || {}; },
  TM: { RegionStatus: RS },
  window: undefined, console: console
};
ctx.global = ctx; // Preserve the real fiscal IIFE closure while testing the extracted function.
vm.createContext(ctx);
vm.runInContext(fiscalSrc.slice(i0, i1) + '\nthis.__cta = computeTaxAmount;', ctx);
const landTax = { base: 'land', rate: 0.1 };
ok(ctx.__cta({ economyBase: { farmland: 100000 } }, landTax, {}) === 10000, '零状态：田 10 万×10% = 10000（行为不变）');
ok(ctx.__cta({ economyBase: { farmland: 100000 }, statusEffects: [{ econPct: -0.2 }] }, landTax, {}) === 8000, '灾异 -20% → 8000（状态→经济闭环）');
ok(ctx.__cta({ economyBase: { farmland: 100000 }, statusEffects: [{ econPct: 0.1 }] }, landTax, {}) === 11000, '奇观 +10% → 11000');
const zeroTax = ctx.__cta({ economyBase: { farmland: 100000 }, statusEffects: [{ econPct: -1 }] }, landTax, {});
ok(zeroTax === 0, '状态把岁入减尽（-1）→ 一文不收（原先「|| 1」把乘子 0 当成没状态、照收 10000；实得 ' + zeroTax + '）');

// ── 7. cascade 归零病修 vm 实跑：claimedTotal=0 不抹账 ──
const j0 = fiscalSrc.indexOf('function cascadeDivision(div, taxes, ctx, ledgers, totals, G)');
const j1 = fiscalSrc.indexOf('function aggregateParentFiscal');
ok(j0 > 0 && j1 > j0, 'cascadeDivision 源码段可抽出');
const idleGuard = fiscalSrc.slice(j0, j1).includes('claimedTotal <= 0 && actualTotal <= 0');
ok(idleGuard, 'cascade 一文未征不抹账守卫在位');

// ── 8. 接线源码契约 ──
function srcHas(file, re, msg) {
  const s = fs.readFileSync(path.join(WEB, file), 'utf8');
  ok(re.test(s), msg);
}
srcHas('tm-endturn-core.js', /TM\.RegionStatus\.tick/, 'endturn-core：RegionStatus.tick 挂载');
srcHas('index.html', /tm-region-status\.js/, 'index.html：模块已挂载');
srcHas('tm-endturn-apply.js', /region_status_changes/, 'apply：AI 状态通道处理器');
srcHas('tm-endturn-prompt.js', /region_status_changes/, 'prompt：状态通道教学');
srcHas('tm-ai-schema.js', /region_status_changes/, 'schema：状态通道声明');
srcHas('tm-ai-output-validator.js', /region_status_changes/, 'validator：状态通道白名单');
srcHas('phase8-formal-map-dossier.js', /bk-zhuangkuang/, '方志：状态卷接线（第二十五拆迁至 dossier sibling）');
srcHas('phase8-formal-map-dossier.js', /armyRegionIndex/, '方志：军地绑定索引接线（第二十五拆迁至 dossier sibling）');
srcHas('phase8-formal-bridge-styles.js', /bk-zt-list/, 'CSS：状态卡样式注入'); // 第二十七拆·CSS迁出至 -styles 片
srcHas('phase8-formal-bridge-styles.js', /bk-jun-list/, 'CSS：活军卡样式注入'); // 第二十七拆·CSS迁出至 -styles 片

console.log('\n[smoke-region-status] ' + (failed === 0 ? 'PASS' : 'FAIL') + ' — ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed === 0 ? 0 : 1);
