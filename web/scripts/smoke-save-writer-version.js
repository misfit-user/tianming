#!/usr/bin/env node
// smoke-save-writer-version.js — 存档出自较新的版本时，从不拦档（2026-12-01）
//
// 背景：旧版本读到新版本的存档时一声不吭——新版加入的内容在旧版上不推演，玩家只当存档坏了；
//   新版若改了核心结构，旧版报的是「存档核心集合 GM.facs 应为数组」这类技术话，看不出是版本原因。
//   同志 12-01 定：不许因为版本拦档（拦了就是把能玩的档变成不能玩）。改为：照常读、照常玩，
//   提示一次；旧版推演的回合记进存档，回到新版时再提示一次；读不出来时才说「请先更新」。
//
// 本测：vm 装 tm-world-identity.js 真跑；再用 lib-save-commit-boundary 的 loadFunctions 装
//   tm-save-lifecycle.js 里真正的 _buildSaveState / _fullLoadGameImpl，走一遍
//   「1.3.5.5 存 → 1.3.5.4 读、玩、存 → 1.3.5.5 再读、再存」，断言算出来的结果。
// 运行：node web/scripts/smoke-save-writer-version.js
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { loadFunctions } = require('./lib-save-commit-boundary');

const WEB = path.resolve(__dirname, '..');
const IDENTITY = fs.readFileSync(path.join(WEB, 'tm-world-identity.js'), 'utf8');
const clone = (x) => JSON.parse(JSON.stringify(x));

let checks = 0;
function ok(cond, msg) { assert(cond, msg); checks++; }
// 沙箱里造的对象原型不同于本进程，先转成本进程的普通值再比
const plain = (x) => (x === undefined ? undefined : clone(x));
function eq(actual, expected, msg) { assert.deepStrictEqual(plain(actual), plain(expected), msg); checks++; }

// 一个「本机」：运行版本 version（null = 页面上没有版本号），装好真代码与最少的桩
function client(version) {
  const notices = [];
  const c = {
    console: { log() {}, warn() {}, error() {} },
    JSON, Object, Array, Math, Date, Number, String, Boolean, RegExp, Error, Promise, WeakMap,
    document: { querySelector: (sel) => (sel === 'meta[name="tm-version"]' && version ? { content: version } : null) },
    NotificationSystem: {
      urgent(title, detail) { notices.push({ kind: 'urgent', text: title + '：' + detail }); },
      persist(msg) { notices.push({ kind: 'persist', text: String(msg) }); }
    },
    TM: { errors: { captureSilent() {}, capture() {} } },
    GM: { turn: 1, sid: 'sc-before-load' },
    P: { conf: {} },
    applyFails: false,
    // _buildSaveState 的依赖：快照照深拷贝做，不走 prepare 分支
    _autoSaveSnapshotGM: (gm) => clone(gm),
    deepClone: clone,
    _tmStripAiKeyInPlace: (p) => p,
    // _fullLoadGameImpl 的依赖：读档本体只做「换世界」，失败时回滚到读档前那一局
    _tmCaptureLoadTransaction: () => ({ id: 'load-txn', prevGM: c.GM, prevP: c.P }),
    _tmRestoreLoadTransaction: (txn) => { c.GM = txn.prevGM; c.P = txn.prevP; },
    _tmCaptureLoadStepError: () => {},
    _fullLoadGameApplyImpl: async (data) => {
      if (c.applyFails) throw new Error('存档核心集合 GM.facs 应为数组，且含有无法安全迁移的数据');
      const pair = data.gameState && data.gameState.GM ? data.gameState : { GM: data.gameState, P: data };
      c.GM = clone(pair.GM);
      c.P = clone(pair.P || {});
    }
  };
  c.window = c;
  vm.createContext(c);
  vm.runInContext(IDENTITY, c, { filename: 'tm-world-identity.js' });
  loadFunctions(c, 'tm-save-lifecycle.js', ['_buildSaveState', '_fullLoadGameImpl']);
  return {
    c,
    notices,
    save: (gm) => c._buildSaveState({ format: 'idb', detach: true, gm: gm || c.GM, p: c.P }),
    load: (state) => c._fullLoadGameImpl({ gameState: state }, { source: 'smoke' })
  };
}

(async () => {
  // ① 新版 1.3.5.5 开局存档：快照上记下版本，正在玩的世界不动
  const v5 = client('1.3.5.5');
  const world = { turn: 9, sid: 'sc-test', chars: [{ name: '甲' }] };
  const fromNew = v5.save(world);
  eq(fromNew.GM._saveWriter, { last: '1.3.5.5', max: '1.3.5.5', olderRuns: [] }, '新版存档记下写它的版本');
  ok(!('_saveWriter' in world), '存档只写快照，不碰正在玩的世界');

  // ② 旧版 1.3.5.4 读新版存档：照常读进来、能玩；只提示一次，提示里不带「失败」（新前端靠这类字判读档出错）
  const v4 = client('1.3.5.4');
  await v4.load(clone(fromNew));
  eq(v4.c.GM.turn, 9, '旧版照常读进新版存档');
  eq(v4.notices.length, 1, '读档后只提示一次');
  ok(v4.notices[0].kind === 'urgent' && /1\.3\.5\.5/.test(v4.notices[0].text) && /1\.3\.5\.4/.test(v4.notices[0].text), '提示写明存档版本与本机版本');
  ok(/可以接着玩/.test(v4.notices[0].text), '提示说明可以接着玩');
  ok(!/失败|损坏/.test(v4.notices[0].text), '提示里没有「失败」「损坏」一类字');
  await v4.load(clone(fromNew));
  eq([v4.c.GM.turn, v4.notices.length], [9, 1], '同一局再读一次（如重推本回合）照常读进来，不再重复提示');

  // ③ 旧版接着玩三回合、存两次：记下「第 9–12 回合在 1.3.5.4 上推演」，存多次不重复记
  v4.c.GM.turn = 11;
  v4.save();
  v4.c.GM.turn = 12;
  const fromOld = v4.save();
  eq(fromOld.GM._saveWriter, {
    last: '1.3.5.4', max: '1.3.5.5',
    olderRuns: [{ version: '1.3.5.4', fromTurn: 9, toTurn: 12, seen: false }]
  }, '旧版存档：最高版本保持 1.3.5.5，记下旧版推演的回合');

  // ④ 回到新版读这份存档：提示一次是哪几回合；新版存过以后不再提示
  const back = client('1.3.5.5');
  await back.load(clone(fromOld));
  eq(back.notices.length, 1, '新版读回时提示一次');
  ok(back.notices[0].kind === 'persist' && /第 9–12 回合（1\.3\.5\.4）/.test(back.notices[0].text), '提示写明旧版推演的回合与版本');
  const resaved = back.save();
  eq(resaved.GM._saveWriter.last, '1.3.5.5', '新版再存：最近写它的版本回到 1.3.5.5');
  eq(resaved.GM._saveWriter.olderRuns, [{ version: '1.3.5.4', fromTurn: 9, toTurn: 12, seen: true }], '旧版回合留作记录，标为已告知');
  const again = client('1.3.5.5');
  await again.load(clone(resaved));
  eq(again.notices.length, 0, '已告知过的回合不再重复提示');

  // ⑤ 旧版读不出新版存档：报错说清是版本原因、请先更新，原因附后；照常回滚到读档前那一局，不弹「可以接着玩」
  const broken = client('1.3.5.4');
  const before = broken.c.GM;
  broken.c.applyFails = true;
  let failure = null;
  try { await broken.load(clone(fromNew)); } catch (error) { failure = error; }
  ok(failure, '读不出时照常报错');
  ok(failure.message.indexOf('此卷出自较新的版本 1.3.5.5（本机 1.3.5.4），本机读不出来，请先更新游戏再读') === 0, '报错先说是版本原因：' + failure.message);
  ok(/GM\.facs 应为数组/.test(failure.message), '原来的原因附在后面');
  ok(failure._tmLoadRollbackComplete === true && broken.c.GM === before, '照常回滚到读档前那一局');
  eq(broken.notices.length, 0, '读不出时不弹「可以接着玩」');

  // ⑥ 同版本读不出：报错原样，不往版本上扯
  const same = client('1.3.5.5');
  same.c.applyFails = true;
  let sameFailure = null;
  try { await same.load(clone(fromNew)); } catch (error) { sameFailure = error; }
  ok(sameFailure && sameFailure.message === '存档核心集合 GM.facs 应为数组，且含有无法安全迁移的数据', '同版本读不出时报错不改');

  // ⑦ 旧档（没有版本记录）：不提示；再存时补上记录
  const legacy = client('1.3.5.4');
  await legacy.load({ GM: { turn: 3, sid: 'sc-old' }, P: { conf: {} } });
  eq(legacy.notices.length, 0, '旧档没有版本记录时不提示');
  eq(legacy.save().GM._saveWriter, { last: '1.3.5.4', max: '1.3.5.4', olderRuns: [] }, '旧档再存时补上版本记录');

  // ⑧ 页面上没有版本号时不编造：不提示，原有记录原样带上
  const unknown = client(null);
  await unknown.load(clone(fromOld));
  eq(unknown.notices.length, 0, '不知道本机版本时不提示');
  eq(unknown.save().GM._saveWriter, fromOld.GM._saveWriter, '不知道本机版本时原样带上已有记录');

  // ⑨ 另一种存档格式（P 外壳、gameState 即 GM）同样认得；版本按数字比，不按字面比
  const id = v4.c.TMWorldIdentity;
  ok(id.saveWriter.inspect({ conf: {}, gameState: clone(fromNew.GM) }).newer === true, '格式 A 的存档也认得出版本');
  eq([id.compareAppVersions('1.3.10', '1.3.9'), id.compareAppVersions('1.3.5', '1.3.5.0'), id.compareAppVersions('测试版', '1.3.5')], [1, 0, null], '版本按数字逐段比，认不出的不比');

  console.log('[smoke-save-writer-version] PASS ' + checks + ' 项：新版存档在旧版上照常能玩、只提示不拦档，旧版回合记档，读不出时说明是版本原因');
})().catch((error) => {
  console.error('[smoke-save-writer-version] FAIL', error);
  process.exitCode = 1;
});
