#!/usr/bin/env node
// smoke-turn-recording-export.js — 回合录制：存下最近一盘、从「过回合前快照」导出录制包（2026-12-01）
//
// 背景：tm-turn-recorder.js 录下这一回合 AI 每次回了什么、随机数掷出了什么；玩家报问题时要能把
//   「点过回合那一刻的存档 + 这一回合的录制 + 提交时的存档」打成一个文件发给开发者，开发侧用 replay-turn.js 重放。
//
// 本测：vm 装真的 tm-turn-recorder.js（IndexedDB 用内存桩），从 tm-save-manager.js 装真的拼包、导出函数，
//   从 tm-utils.js 装真的剥密钥函数；存档库、导出口、toast 是桩。
//   ① 存：收尾时存进本机；另起一个「关了再开」的环境照样读得出；格式不对的旧行不认。
//   ② 导：录制与过回合前快照快照号对上才导；提交时的自动存档对得上（回合、本局、写入时刻）才带回合后存档，且只带 GM；
//      存档里残留的密钥剥掉，本机配置过的密钥串（P.ai、次模型、P.conf、tm_api、tm_api_image）在全文里遮成 ***，
//      游戏里正在用的密钥不动；导出的文件 replay-turn.js 认得，比得了世界。
//   ③ 导不出时说为什么、不调导出口：没录到、快照不是同一回合、没有过回合前快照；当时没提交、自动存档是后来的或更早的，不带回合后存档；
//      玩家取消导出照实说。
// 运行：node web/scripts/smoke-turn-recording-export.js
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { database } = require('./lib-recovery-vault-fixture');
const { loadFunctions } = require('./lib-save-commit-boundary');
const replay = require('./replay-turn');

const WEB = path.resolve(__dirname, '..');
const RECORDER = fs.readFileSync(path.join(WEB, 'tm-turn-recorder.js'), 'utf8');
const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const tick = () => new Promise((resolve) => setImmediate(resolve));

let checks = 0;
function ok(cond, msg) { assert(cond, msg); checks++; }
function eq(actual, expected, msg) { assert.deepStrictEqual(clone(actual), clone(expected), msg); checks++; }

const SECRETS = { primary: 'sk-live-primary-0123456789', second: 'sk-live-second-9876543210', conf: 'conf-key-abcdefghij', image: 'img-key-klmnopqrstu' };

function client(db, saves) {
  const out = { toasts: [], exports: [], cancel: false };
  const store = new Map(Object.entries({
    tm_api: JSON.stringify({ key: SECRETS.primary, url: 'https://api.example.invalid/v1', model: 'm', secondary: { key: SECRETS.second } }),
    tm_api_image: JSON.stringify({ key: SECRETS.image, url: 'https://img.example.invalid', model: 'dall-e-3' })
  }));
  const c = {
    console: { log() {}, warn() {}, error() {} },
    JSON, Object, Array, Number, String, Boolean, RegExp, Error, Promise, Map, Set, Date, Math,
    setTimeout, clearTimeout,
    indexedDB: db.api,
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) },
    GM: { turn: 5, sid: 'sc-smoke', _campaignId: 'tmc_1', _timelineId: 'tml_1' },
    P: { ai: { key: SECRETS.primary, url: 'https://api.example.invalid/v1', model: 'm', secondary: { key: SECRETS.second } }, conf: { apiKey: SECRETS.conf } },
    TM: { errors: { captureSilent() {}, capture() {} } },
    TMWorldIdentity: { runningAppVersion: () => '1.3.5.3' },
    toast: (msg) => out.toasts.push(String(msg)),
    TM_SaveDB: { load: async (id) => clone(saves[id] || null) }
  };
  c.window = c;
  vm.createContext(c);
  vm.runInContext(RECORDER, c, { filename: 'tm-turn-recorder.js' });
  c.TM.fileExport = {
    saveJsonParts: async (parts, fileName) => {
      if (out.cancel) return { mode: 'canceled' };
      out.exports.push({ text: parts.join(''), fileName });
      return { mode: 'download', fileName };
    }
  };
  loadFunctions(c, 'tm-utils.js', ['_tmStripAiKeyInPlace']);
  loadFunctions(c, 'tm-save-manager.js', ['_tmSerializeExportParts', '_tmTurnPackageSecrets', '_tmBuildTurnPackage', 'exportTurnRecording']);
  return { c, out, R: c.TM.TurnRecorder };
}

// 录一回合：一次 AI、两次随机数，提交到第 6 回合
async function recordTurn(R, c, outcome) {
  R.begin({ transactionId: 'txn-1' });
  await R.call('json', { messages: ['问政'] }, { id: 'sc1' }, async () => ({ choices: [{ message: { content: '答' } }] }));
  vm.runInContext('Math.random(); Math.random();', c);
  c.GM.turn = 6;
  R.finish(outcome || 'committed', { transactionId: 'txn-1', snapshotId: 'snap-A', error: outcome === 'failed' ? new Error('回合最终存档失败') : null });
  for (let i = 0; i < 20; i++) await tick();
  return clone(R.last());
}

function savesFor(tape, over) {
  over = over || {};
  return {
    pre_endturn: over.pre === null ? null : {
      id: 'pre_endturn', turn: 5, scenarioName: '烟测剧本', snapshotId: over.snap || 'snap-A',
      gameState: { GM: { turn: 5, sid: 'sc-smoke', note: '前' }, P: { ai: { url: 'https://api.example.invalid/v1', key: SECRETS.primary, secondary: { key: SECRETS.second } }, conf: { apiKey: SECRETS.conf } }, _preEndturn: { snapshotId: over.snap || 'snap-A', turn: 5 } }
    },
    autosave: over.auto === null ? null : Object.assign({
      id: 'autosave', turn: 6, campaignId: 'tmc_1', timestamp: tape ? tape.endedAt : 0, // 提交时写下：落在这一回合里
      gameState: { GM: { turn: 6, sid: 'sc-smoke', lastError: '请求失败：Bearer ' + SECRETS.primary + ' 无效' }, P: { big: 'P 与过回合前那份相同，包里不带' } }
    }, over.auto)
  };
}

(async () => {
  // ① 存
  const db = database();
  const A = client(db, {});
  const tape = await recordTurn(A.R, A.c);
  ok(tape && tape.outcome === 'committed' && tape.snapshotId === 'snap-A' && tape.calls.length === 1 && tape.dice.length === 2, '录下一回合');
  ok(db.disk.has('last'), '收尾时存进本机');
  const B = client(db, {});
  ok(B.R.last() === null, '另起的环境内存里没有');
  eq(await B.R.loadLast(), tape, '关了再开，读出的是同一盘');
  const junk = database();
  junk.disk.set('last', { format: 'other', version: 1 });
  ok(await client(junk, {}).R.loadLast() === null, '格式不对的旧行不认');
  ok(await client(database(), {}).R.loadLast() === null, '没存过就是没有');

  // ② 导（在「关了再开」的环境里导，录制从本机读）
  const C = client(db, savesFor(tape));
  const result = await C.c.exportTurnRecording();
  ok(result.ok === true && result.after === true, '导出成功，带回合后存档');
  ok(C.out.exports.length === 1 && /第5回合_烟测剧本\.json$/.test(C.out.exports[0].fileName), '文件名写回合与剧本');
  const text = C.out.exports[0].text;
  Object.keys(SECRETS).forEach((k) => ok(text.indexOf(SECRETS[k]) < 0, '全文不含本机密钥：' + k));
  ok(result.masked >= 1 && text.indexOf('Bearer *** 无效') >= 0, '藏在世界里的密钥串遮成 ***');
  const pkg = JSON.parse(text);
  eq([pkg.format, pkg.version, pkg.app], ['tm-turn-package', 1, '1.3.5.3'], '包的格式与版本');
  eq(pkg.recording, tape, '录制原样在包里');
  ok(!('key' in pkg.before.P.ai) && !('key' in pkg.before.P.ai.secondary) && pkg.before.P.conf.apiKey === '', '存档里残留的密钥剥掉');
  eq(Object.keys(pkg.after), ['GM'], '回合后存档只带 GM');
  ok(pkg.after.GM.turn === 6 && pkg.before._preEndturn.snapshotId === 'snap-A', '前后两份都在');
  ok(C.c.P.ai.key === SECRETS.primary && C.c.P.conf.apiKey === SECRETS.conf, '游戏里正在用的密钥不动');
  const check = replay.checkPackage(pkg, '1.3.5.3');
  eq(check.errors, [], 'replay-turn.js 认这个包');
  ok(check.compareAfter === true, 'replay-turn.js 拿它比世界');
  ok(/录制已导出/.test(C.out.toasts.join('|')), '告诉玩家导出了');

  // ③ 导不出，或不带回合后存档
  async function attempt(env, label) {
    const r = await env.c.exportTurnRecording();
    return { r, label, toast: env.out.toasts.join('|'), exported: env.out.exports.length };
  }
  const none = await attempt(client(database(), savesFor(tape)), '没录到');
  ok(none.r.ok === false && /没有录到/.test(none.toast) && none.exported === 0, '没录到：说明原因，不导');
  const other = await attempt(client(db, savesFor(tape, { snap: 'snap-B' })), '快照不同');
  ok(other.r.ok === false && /不是同一回合/.test(other.toast) && other.exported === 0, '快照不是同一回合：不导');
  const nopre = await attempt(client(db, savesFor(tape, { pre: null })), '无快照');
  ok(nopre.r.ok === false && /没有过回合前快照/.test(nopre.toast) && nopre.exported === 0, '没有过回合前快照：不导');

  const later = await attempt(client(db, savesFor(tape, { auto: { turn: 7 } })), '后来的自动存档');
  ok(later.r.ok === true && later.r.after === false && /未带回合后存档/.test(later.toast), '自动存档是后来回合的：照导，不带回合后存档');
  const older = await attempt(client(db, savesFor(tape, { auto: { timestamp: tape.startedAt - 1000 } })), '更早写的自动存档');
  ok(older.r.ok === true && older.r.after === false, '自动存档不是这一回合里写的：不带');
  const noauto = await attempt(client(db, savesFor(tape, { auto: null })), '没有自动存档');
  ok(noauto.r.ok === true && noauto.r.after === false, '没有自动存档：照导');

  const fdb = database();
  const F = client(fdb, {});
  const failedTape = await recordTurn(F.R, F.c, 'failed');
  const failedEnv = client(fdb, savesFor(failedTape));
  const failed = await failedEnv.c.exportTurnRecording();
  ok(failed.ok === true && failed.after === false, '当时没提交：照导（重放出同样的错正是要的），不带回合后存档');
  const failedPkg = JSON.parse(failedEnv.out.exports[0].text);
  ok(failedPkg.after === null && failedPkg.recording.outcome === 'failed' && replay.checkPackage(failedPkg, '1.3.5.3').errors.length === 0, '没提交的包 replay-turn.js 也认');

  const cancelEnv = client(db, savesFor(tape));
  cancelEnv.out.cancel = true;
  const canceled = await cancelEnv.c.exportTurnRecording();
  ok(canceled.ok === false && canceled.reason === 'canceled' && /已取消导出/.test(cancelEnv.out.toasts.join('|')), '玩家取消导出：照实说');

  console.log('[smoke-turn-recording-export] PASS ' + checks + ' 项：录制存在本机、关了再开读得出；导出的包剥净密钥、配对对得上才带回合后存档，replay-turn.js 认得');
})().catch((error) => { console.error('[smoke-turn-recording-export] FAIL', error && error.stack || error); process.exit(1); });
