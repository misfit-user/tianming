#!/usr/bin/env node
// smoke-personnel-death-pipeline-routing.js
// A-G：人事校验器(_validatePersonnelConsistency)认出「经过里写了、账里没有」的死亡、下狱，怎么办。
//   2026-11-17 起（行1·推演稿 5.2 节）：不补录，记回执交还 AI——世上照没发生算：不死、不进死亡管线、不起级联、
//   不触玩家之死裁决器、不下狱；回执经真写主（tm-endturn-apply-stages.js recordUnappliedChange）进 GM._unappliedChanges，
//   本回合史官按账成文照没发生写，下回合 AI 在【上次写回没落成的账】里看到，属实就补写 character_deaths / personnel_changes，
//   补写的死讯照常经死亡管线与裁决器（H-M 验那一路）。
//   来历：2026-07-16 刀①把校验器补录的死亡从 onDismissal 直写改投死亡管线（免得绕过裁决器与级联）；
//   如今校验器不再补录，那一刀的顾虑随之没了，死亡只从结构化写口进管线。
//   端到端：真 applyAITurnChanges → 真 _validatePersonnelConsistency → 真 recordUnappliedChange。
// H-M：onDismissal 自身的死亡分支经死亡管线（结构化 personnel_changes 赐死等），未变。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.resolve(__dirname, '..');
let passed = 0, failed = 0;
function assert(cond, msg) { if (cond) { passed++; console.log('  ok - ' + msg); } else { failed++; console.error('  ✗ ' + msg); } }

function makeCtx() {
  const ctx = {
    console: { log() {}, warn() {}, info() {}, error() {} },
    Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp,
    isFinite, isNaN, parseInt, parseFloat, Promise, Symbol, Map, Set,
    setTimeout: () => 0, clearTimeout: () => {}, Error, TypeError, RangeError
  };
  ctx.window = ctx; ctx.global = ctx; ctx.globalThis = ctx;
  ctx.TM = { errors: { capture() {}, captureSilent() {} } };
  ctx.GameEventBus = { emit() {}, on() {} };
  ctx._dbg = () => {};
  ctx.getTSText = () => '';
  ctx._eb = [];
  ctx.addEB = (cat, msg) => { ctx._eb.push({ cat, msg }); };
  // applyOneDeath 的实体解析依赖
  ctx.findCharByName = (name) => (ctx.GM.chars || []).find(c => c && c.name === name);
  ctx._fuzzyFindChar = (name) => (ctx.GM.chars || []).find(c => c && c.name === name);
  vm.createContext(ctx);
  ['tm-ai-change-pathutils.js', 'tm-ai-change-army.js', 'tm-ai-change-narrative.js',
   'generated/tm-ai-change-applier.bundle.js',
   'tm-ai-apply-deaths.js', 'tm-endturn-apply-stages.js']
    .forEach(f => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f }));
  // 玩家之死裁决器·faithful 记录 stub（真件在 tm-endturn-helpers.js·含顶层副作用不便单独装载·
  //   本刀未改它·此 stub 复刻其继统/终局契约并记录「死亡管线确经此路由」）
  ctx._pdCalls = [];
  ctx.adjudicatePlayerDeath = function (ch, cause, opts) {
    opts = opts || {};
    ctx._pdCalls.push({ name: ch && ch.name, cause: cause, kind: opts.kind });
    var heir = (ctx.GM.chars || []).find(h => h && h.alive !== false && !h.dead && h.name === (ch && ch._heirName));
    if (heir) { ch.isPlayer = false; heir.isPlayer = true; ctx.GM._successionEvent = { from: ch.name, to: heir.name }; return { outcome: 'succession' }; }
    ctx.GM._playerDead = true; ctx.GM._playerDeathReason = cause || ''; ctx.GM._playerDeathKind = opts.kind || '';
    return { outcome: 'gameover' };
  };
  // 包裹真 applyOneDeath·记录调用(死亡管线入口·验证 validator 确实走它而非 onDismissal 直写)
  const realAOD = ctx.applyOneDeath;
  ctx._deathCalls = [];
  ctx.applyOneDeath = function (cd) { ctx._deathCalls.push(cd && cd.name); return realAOD(cd); };
  return ctx;
}

function baseGM(chars, extra) {
  return Object.assign({
    turn: 5, facs: [{ name: '明朝廷', leader: '' }], officeTree: [], _turnReport: [], armies: [],
    publicTreasury: {}, guoku: { money: 100000 }, neitang: { money: 50000 }, chars: chars
  }, extra || {});
}

// 回执：经真写主进 GM._unappliedChanges 的那一条
function receiptOf(ctx, field, name) {
  return (ctx.GM._unappliedChanges || []).find(u => u && u.field === field && u.item && u.item.name === name && u.source === 'narrative-check');
}

// ── A·非玩家：经过里赐死、账里没有 → 不死、不进死亡管线、不起级联，记回执 ──
console.log('===== A·经过里赐死、账里没有：照没发生算，记回执 =====');
(function () {
  const ctx = makeCtx();
  ctx.GM = baseGM(
    [{ name: '孙传庭', alive: true, faction: '明朝廷', resources: {} },
     { name: '胡廷晏', officialTitle: '巡抚', position: '巡抚', alive: true, faction: '明朝廷', resources: {} }],
    { armies: [{ name: '秦军', commander: '胡廷晏', morale: 80 }] });
  ctx.P = { playerInfo: { characterName: '孙传庭' }, adminHierarchy: {} };
  ctx.applyAITurnChanges({ shizhengji: '帝震怒，赐死胡廷晏。' });
  const hu = ctx.GM.chars.find(c => c.name === '胡廷晏');
  assert(hu.alive !== false, 'A1 世上胡廷晏仍在（原先校验器照字眼补成身死）');
  assert(ctx._deathCalls.length === 0, 'A2 不进死亡管线');
  assert(ctx.GM.armies[0].commander === '胡廷晏', 'A3 不起死亡级联·秦军主帅照旧');
  assert(ctx._pdCalls.length === 0, 'A4 不触玩家之死裁决器');
  const rc = receiptOf(ctx, 'character_deaths', '胡廷晏');
  assert(rc && /^经过写了「赐死胡廷晏/.test(rc.reason) && /账里没有这条死讯，世上胡廷晏仍在$/.test(rc.reason), 'A5 ★回执经真写主进 GM._unappliedChanges：经过原句、账里没有、世上仍在（实为 ' + (rc && rc.reason) + '）');
})();

// ── B·玩家本人：经过里自缢、账里没有 → 不终局，记回执；AI 补写死讯后才经裁决器 ──
console.log('===== B·经过里玩家本人身死、账里没有：不终局，记回执 =====');
(function () {
  const ctx = makeCtx();
  ctx.GM = baseGM([{ name: '崇祯', isPlayer: true, alive: true, faction: '明朝廷', resources: {} }]);
  ctx.P = { playerInfo: { characterName: '崇祯' }, adminHierarchy: {} };
  ctx.applyAITurnChanges({ shizhengji: '城破，崇祯自缢于煤山。' });
  assert(ctx._deathCalls.length === 0 && ctx._pdCalls.length === 0, 'B1 不进死亡管线、不触裁决器');
  assert(!ctx.GM._playerDead && ctx.GM.chars[0].alive !== false, 'B2 不终局（照没发生算）');
  assert(receiptOf(ctx, 'character_deaths', '崇祯'), 'B3 记回执，下回合交还 AI（玩家角色算有源，不当幻觉只留纸条）');
})();

// ── C·玩家本人有嗣：经过里遇害、账里没有 → 不继统，记回执 ──
console.log('===== C·经过里玩家本人遇害、账里没有：不继统，记回执 =====');
(function () {
  const ctx = makeCtx();
  ctx.GM = baseGM(
    [{ name: '崇祯', isPlayer: true, alive: true, faction: '明朝廷', resources: {}, _heirName: '朱慈烺' },
     { name: '朱慈烺', alive: true, faction: '明朝廷', resources: {} }]);
  ctx.P = { playerInfo: { characterName: '崇祯' }, adminHierarchy: {} };
  ctx.applyAITurnChanges({ shizhengji: '崇祯遇害身亡。' });
  assert(ctx._pdCalls.length === 0 && !ctx.GM._successionEvent, 'C1 不触裁决器、不继统');
  const cz = ctx.GM.chars.find(c => c.name === '崇祯'); const heir = ctx.GM.chars.find(c => c.name === '朱慈烺');
  assert(cz.isPlayer === true && heir.isPlayer !== true, 'C2 玩家身份不动');
  assert(receiptOf(ctx, 'character_deaths', '崇祯'), 'C3 记回执');
})();

// ── D·已死者不再投喂死亡管线(charNameSet 仅收 alive·已死早退) ──
console.log('===== D·已死者早退 =====');
(function () {
  const ctx = makeCtx();
  ctx.GM = baseGM([{ name: '胡廷晏', alive: false, dead: true, faction: '明朝廷', resources: {} }]);
  ctx.P = { playerInfo: {}, adminHierarchy: {} };
  ctx.applyAITurnChanges({ shizhengji: '追述：胡廷晏已于去岁被斩于市。' });
  assert(ctx._deathCalls.length === 0, 'D1 已死者不重复投喂死亡管线');
})();

// ── E·查无此人不落账(narrative 处决库外之人·真人无恙·无凭空造人) ──
console.log('===== E·查无此人不落账 =====');
(function () {
  const ctx = makeCtx();
  ctx.GM = baseGM([{ name: '孙传庭', alive: true, faction: '明朝廷', resources: {} }]);
  ctx.P = { playerInfo: {}, adminHierarchy: {} };
  ctx.applyAITurnChanges({ shizhengji: '帝命斩杀逆首王二麻子于西市。' });
  assert(ctx._deathCalls.indexOf('王二麻子') < 0, 'E1 库外之人不投喂死亡管线');
  assert(!ctx.GM.chars.some(c => c.name === '王二麻子'), 'E2 不凭空造人');
  assert(ctx.GM.chars[0].alive === true, 'E3 在册真人不误伤');
})();

// ── F·干净路径(AI 已填 character_deaths)·校验器不再记疑 ──
console.log('===== F·干净路径不再记疑 =====');
(function () {
  const ctx = makeCtx();
  ctx.GM = baseGM([{ name: '胡廷晏', officialTitle: '巡抚', alive: true, faction: '明朝廷', resources: {} }]);
  ctx.P = { playerInfo: {}, adminHierarchy: {} };
  // applyAITurnChanges 本身不处理 character_deaths(那是 endturn 死亡管线)·此处只验 validator 的 handled 拦截
  ctx.applyAITurnChanges({ shizhengji: '把胡廷晏砍了。', character_deaths: [{ name: '胡廷晏', reason: '处决' }] });
  assert(ctx._deathCalls.length === 0, 'F1 已填 character_deaths → 校验器不重复投喂管线(handled 生效)');
  const log = ctx.GM._personnelValidatorLog || [];
  const listedMissing = log.some(L => (L.missing || []).some(m => m.name === '胡廷晏'));
  assert(!listedMissing && !receiptOf(ctx, 'character_deaths', '胡廷晏'), 'F2 胡廷晏不入 missing、不记回执');
})();

// ── G·非致死类：经过里下狱、账里没有 → 不下狱，记回执；留痕通道已接线 ──
console.log('===== G·经过里下狱、账里没有：不下狱，记回执 =====');
(function () {
  const ctx = makeCtx();
  ctx.GM = baseGM([{ name: '钱谦益', officialTitle: '礼部尚书', position: '礼部尚书', alive: true, faction: '明朝廷', resources: {} }]);
  ctx.P = { playerInfo: {}, adminHierarchy: {} };
  ctx.applyAITurnChanges({ shizhengji: '钱谦益下诏狱，待勘。' });
  const qian = ctx.GM.chars.find(c => c.name === '钱谦益');
  assert(qian._imprisoned !== true, 'G1 世上钱谦益没有下狱（原先校验器照字眼经 onDismissal 直写 _imprisoned）');
  const rc = receiptOf(ctx, 'personnel_changes', '钱谦益');
  assert(rc && /账里没有这一条，世上钱谦益没有下狱$/.test(rc.reason), 'G2 记回执：世上钱谦益没有下狱（实为 ' + (rc && rc.reason) + '）');
  assert(ctx._deathCalls.length === 0, 'G3 非致死类不走死亡管线');
  const log = ctx.GM._personnelValidatorLog || [];
  assert(log.length > 0 && Array.isArray(log[log.length - 1].skipped), 'G4 ★留痕通道已接线(_personnelValidatorLog.skipped 为数组)');
  const tr = (ctx.GM._turnReport || []).filter(e => e.type === 'personnel_validation');
  assert(tr.length > 0 && Array.isArray(tr[tr.length - 1].skipped), 'G5 _turnReport.personnel_validation 亦携 skipped 留痕字段');
})();

// ═══════════════════════════════════════════════════════════════════════
//  刀①·批二(2026-07-16)：onDismissal 死亡分支并轨死亡管线
//    上方 A-G 验校验器(叙事→_validatePersonnelConsistency)路径；下方 H-M 验 onDismissal 自身
//    死亡分支——结构化 personnel_changes(change='赐死'·经 applier 1601 行 reason='execute')/appointments/
//    office_assignments 的死因 reason 都经 onDismissal·此前死亡分支裸写 ch.alive=false 绕过裁决器+级联。
// ═══════════════════════════════════════════════════════════════════════

// ── H·结构化 personnel_changes(change='赐死')·非玩家 → onDismissal 死亡分支经死亡管线 + 级联(刀①核心) ──
console.log('===== H·结构化赐死(personnel_changes)经 onDismissal→死亡管线 =====');
(function () {
  const ctx = makeCtx();
  // 刀C·C2(2026-07-19)后：司法类(斩/赐死)personnel_changes 无源会被拦(见 smoke-write-gate-expansion)。本例校验的是死亡分支
  //   路由/级联机制(与 sourcing 正交)·故给玩家诏令点名胡廷晏(有源)令 C2 放行·机制照测。
  ctx.GM = baseGM(
    [{ name: '孙传庭', isPlayer: true, alive: true, faction: '明朝廷', resources: {} },
     { name: '胡廷晏', officialTitle: '巡抚', position: '巡抚', alive: true, faction: '明朝廷', resources: {} }],
    { armies: [{ name: '秦军', commander: '胡廷晏', morale: 80 }], _playerDirectives: [{ id: 'd1', content: '胡廷晏通敌事发，着即赐死正法' }] });
  ctx.P = { playerInfo: { characterName: '孙传庭' }, adminHierarchy: {} };
  const res = ctx.applyAITurnChanges({ personnel_changes: [{ name: '胡廷晏', change: '赐死', reason: '通敌' }] });
  const hu = ctx.GM.chars.find(c => c.name === '胡廷晏');
  assert(hu.alive === false, 'H1 结构化赐死·受刑者 alive=false');
  assert(ctx._deathCalls.indexOf('胡廷晏') >= 0, 'H2 ★onDismissal 死亡分支经 applyOneDeath 死亡管线(非旧裸写)');
  assert(ctx.GM.armies[0].commander === '', 'H3 死亡级联生效·军队摘帅(旧直写分支不会做此级联)');
  assert(ctx._pdCalls.length === 0, 'H4 非玩家不触发玩家之死裁决器');
  assert(res.applied && res.applied.semantic && res.applied.semantic.personnel_changes_fallback >= 1,
    'H5 ★返回契约不变·onDismissal 返 {ok:true}·personnel 兜底计数照常(调用方无感)');
})();

// ── I·结构化 personnel_changes(change='赐死')·玩家角色 → 玩家之死裁决器(刀①核心补漏) ──
console.log('===== I·结构化赐死玩家角色→裁决器(★旧路径静默置死不裁决) =====');
(function () {
  const ctx = makeCtx();
  ctx.GM = baseGM([{ name: '崇祯', isPlayer: true, officialTitle: '皇帝', alive: true, faction: '明朝廷', resources: {} }]);
  ctx.P = { playerInfo: { characterName: '崇祯' }, adminHierarchy: {} };
  ctx.applyAITurnChanges({ personnel_changes: [{ name: '崇祯', change: '赐死', reason: '权臣逼宫' }] });
  assert(ctx._deathCalls.indexOf('崇祯') >= 0, 'I1 玩家角色结构化赐死走死亡管线');
  assert(ctx._pdCalls.length === 1 && ctx._pdCalls[0].name === '崇祯',
    'I2 ★经玩家之死裁决器(旧 onDismissal 直写路径绝不触发)');
  assert(ctx.GM._playerDead === true, 'I3 ★无嗣→终局信号 _playerDead(旧路径静默置死·不终局也不继统)');
})();

// ── J·已死者 onDismissal 死因·前置已死闸不重投管线(applyOneDeath 无已死早退·防级联双落账) ──
console.log('===== J·已死者不重投死亡管线(防双落账) =====');
(function () {
  const ctx = makeCtx();
  ctx.GM = baseGM([{ name: '胡廷晏', alive: false, dead: true, faction: '明朝廷', resources: {} }]);
  ctx.P = { playerInfo: {}, adminHierarchy: {} };
  const r = ctx.onDismissal('胡廷晏', '赐死');
  assert(ctx._deathCalls.length === 0, 'J1 ★已死者不再投喂 applyOneDeath(onDismissal 前置已死闸·防级联双落账)');
  assert(r && r.ok === true, 'J2 返回契约不变({ok:true})');
})();

// ── K·极端沙箱(死亡管线缺位)·拒绝裸写并留下可观测失败 ──
console.log('===== K·死亡管线缺位·拒绝裸写 =====');
(function () {
  const ctx = makeCtx();
  ctx.GM = baseGM([{ name: '胡廷晏', officialTitle: '巡抚', alive: true, faction: '明朝廷', resources: {} }]);
  ctx.P = { playerInfo: {}, adminHierarchy: {} };
  // 模拟极端沙箱·死亡管线双缺(置 undefined 而非 delete：delete 只除全局属性·applyCharacterDeaths 内的
  //   bare applyOneDeath 词法绑定仍存活会绕过沙箱·置 undefined 令 onDismissal 的 typeof 闸真正落空)
  ctx.applyOneDeath = undefined; ctx.applyCharacterDeaths = undefined;
  const r = ctx.onDismissal('胡廷晏', '处决');
  const hu = ctx.GM.chars.find(c => c.name === '胡廷晏');
  assert(hu.alive === true && hu.dead !== true, 'K1 管线缺位→保持存活·绝不裸写死亡字段');
  assert(!hu._deathCause && (ctx.GM._unappliedChanges || []).some(x => x.character_death === '胡廷晏' && /pipeline unavailable/.test(x.reason || '')), 'K2 管线缺位须写 _unappliedChanges 留痕');
  assert(r && r.ok === false && /pipeline unavailable/.test(r.reason || ''), 'K3 调用方收到明确失败契约');
})();

// ── L·死亡管线缺位(沙箱)·validator 也不写死亡，只记回执(原先这里回落 onDismissal) ──
console.log('===== L·死亡管线缺位·validator 不写死亡，只记回执 =====');
(function () {
  const ctx = makeCtx();
  ctx.GM = baseGM([{ name: '胡廷晏', officialTitle: '巡抚', alive: true, faction: '明朝廷', resources: {} }]);
  ctx.P = { playerInfo: {}, adminHierarchy: {} };
  //   (置 undefined 而非 delete·理由同 K：确保 typeof 闸真正落空)
  ctx.applyOneDeath = undefined; ctx.applyCharacterDeaths = undefined;
  ctx.applyAITurnChanges({ shizhengji: '帝震怒，赐死胡廷晏。' });   // 能返回=不死循环(无递归)
  const hu = ctx.GM.chars.find(c => c.name === '胡廷晏');
  assert(hu.alive === true && hu.dead !== true, 'L1 沙箱下不写死亡(能返回即证无递归死循环)');
  assert(ctx._deathCalls.length === 0, 'L2 沙箱下无 applyOneDeath 调用且无死亡落账');
  const log = ctx.GM._personnelValidatorLog || [];
  const last = log[log.length - 1] || {};
  assert(last.patched === 0 && last.asked === 1 && receiptOf(ctx, 'character_deaths', '胡廷晏'), 'L3 validator 不补录(patched 0)·记一条回执');
})();

// ── M·结构化赐死 + 叙事复述同一人·死亡管线只跑一次(validator handled 拦截·无双落账) ──
console.log('===== M·结构化+叙事双提同一死者·管线只跑一次 =====');
(function () {
  const ctx = makeCtx();
  // 刀C·C2(2026-07-19)：给玩家诏令点名胡廷晏(有源)令司法类 personnel_changes 放行·此例校验双提去重机制(与 sourcing 正交)。
  ctx.GM = baseGM([{ name: '孙传庭', isPlayer: true, alive: true, faction: '明朝廷', resources: {} },
                   { name: '胡廷晏', officialTitle: '巡抚', alive: true, faction: '明朝廷', resources: {} }],
                  { _playerDirectives: [{ id: 'd1', content: '胡廷晏通敌事发，着即赐死正法' }] });
  ctx.P = { playerInfo: { characterName: '孙传庭' }, adminHierarchy: {} };
  ctx.applyAITurnChanges({ personnel_changes: [{ name: '胡廷晏', change: '赐死', reason: '通敌' }], shizhengji: '帝赐死胡廷晏。' });
  const calls = ctx._deathCalls.filter(n => n === '胡廷晏');
  assert(calls.length === 1, 'M1 ★同一死者结构化+叙事双提·applyOneDeath 只跑一次(validator handled 拦截·无双落账)');
})();

console.log('');
console.log('[smoke-personnel-death-pipeline-routing] ' + passed + ' passed / ' + failed + ' failed');
if (failed > 0) process.exit(1);
