#!/usr/bin/env node
// smoke-replay-turn.js — 回合重放脚本：认包、比世界（2026-12-01）
//
// 背景：replay-turn.js 照「回合录制包」把玩家那一回合在本机再跑一遍，跑完拿重放这边提交时的存档
//   与玩家那边的比。起一整局游戏、过一整回合要好几分钟，这里不跑；这里跑它自己的几样：
//   ① 读包：.json、.json.gz、带 BOM 的都认得。
//   ② 认包：格式不对、录制的版本与本机代码不同、过回合前存档与录制不是同一回合（快照号、回合数）就不放；
//      带着密钥、当时没提交、没录全、版本不同、回合后存档不是这一回合的结果，照放但要说，后两样不比世界。
//   ③ 比世界：每跑一次都变的不算——时间段里的毫秒数、字符串里的毫秒、ISO 时间、按时间生成的 36 进制编号、UUID、
//      耗时统计；时间段外的同样的值照算；真不同的列出路径与两边的值，按顶层键计数，公开的键排在内部账前面，
//      列满上限只计数；以按时间生成的编号作键的，去掉时刻后一对一配上再比里面。
//   ④ 命令行参数：默认值、不认识的选项、--dice 取值。
// 运行：node web/scripts/smoke-replay-turn.js
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const assert = require('assert');
const replay = require('./replay-turn');

let checks = 0;
function ok(cond, msg) { assert(cond, msg); checks++; }
function eq(actual, expected, msg) { assert.deepStrictEqual(actual, expected, msg); checks++; }

const T0 = Date.UTC(2026, 11, 1, 6, 0, 0); // 玩家那边录制开始
const T1 = T0 + 86400000;                  // 重放这一天
const windows = [[T0 - 600000, T0 + 7200000], [T1 - 60000, T1 + 7200000]];

function pkg(over) {
  const recording = Object.assign({
    format: 'tm-turn-recording', version: replay.RECORDING_VERSION, app: '1.3.5.3', turn: 5, endTurn: 6, outcome: 'committed',
    snapshotId: 'snap-1', startedAt: T0, endedAt: T0 + 90000, calls: [], sites: [], dice: [], truncated: {}
  }, over && over.recording);
  const before = Object.assign({ GM: { turn: 5, sid: 'sc-x' }, P: { ai: { url: 'https://example.invalid', model: 'm' } }, _preEndturn: { snapshotId: 'snap-1', turn: 5 } }, over && over.before);
  const after = over && 'after' in over ? over.after : { GM: { turn: 6 }, P: {} };
  return { format: 'tm-turn-package', version: 1, app: '1.3.5.3', exportedAt: T0 + 100000, recording, before, after };
}

// ① 读包
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-replay-'));
  const body = pkg();
  const plain = path.join(dir, 'a.json'), gz = path.join(dir, 'a.json.gz'), bom = path.join(dir, 'b.json');
  fs.writeFileSync(plain, JSON.stringify(body));
  fs.writeFileSync(gz, zlib.gzipSync(JSON.stringify(body)));
  fs.writeFileSync(bom, '﻿' + JSON.stringify(body));
  eq(replay.readPackage(plain), body, '读 .json');
  eq(replay.readPackage(gz), body, '读 .json.gz（认 gzip 头，不看扩展名）');
  eq(replay.readPackage(bom), body, '读带 BOM 的 .json');
  fs.rmSync(dir, { recursive: true, force: true });
}

// ② 认包
{
  const good = replay.checkPackage(pkg(), '1.3.5.3');
  eq(good.errors, [], '好包不报错');
  eq(good.warnings, [], '好包不提示');
  ok(good.compareAfter === true, '好包比世界');

  ok(replay.checkPackage({ format: 'tm-turn-recording', version: 1 }, '').errors.length === 1, '拿录制本身当包：不认');
  ok(replay.checkPackage(pkg({ recording: { format: 'x' } }), '').errors.length === 1, '包里录制格式不对：不放');
  const older = replay.checkPackage(pkg({ recording: { version: replay.RECORDING_VERSION - 1 } }), '1.3.5.3');
  ok(older.errors.length === 1 && older.errors[0].includes('是 v' + (replay.RECORDING_VERSION - 1) + '，本机代码只认 v' + replay.RECORDING_VERSION),
    '录制的版本与本机代码不同：不放，说清两边各是第几版 ' + JSON.stringify(older.errors));
  ok(replay.checkPackage(Object.assign(pkg(), { before: null }), '').errors.length === 1, '缺过回合前存档：不放');

  const otherSnap = replay.checkPackage(pkg({ before: { _preEndturn: { snapshotId: 'snap-2', turn: 5 } } }), '');
  ok(otherSnap.errors.some((e) => /不是同一回合/.test(e)), '快照号对不上：不放');
  const otherTurn = replay.checkPackage(pkg({ before: { GM: { turn: 4, sid: 'sc-x' } } }), '');
  ok(otherTurn.errors.some((e) => /第 4 回合/.test(e)), '回合数对不上：不放');

  const keyed = replay.checkPackage(pkg({ before: { P: { ai: { key: 'sk-should-not-be-here' } } } }), '1.3.5.3');
  eq(keyed.errors, [], '带着密钥照放');
  ok(keyed.warnings.some((w) => /密钥/.test(w)) && !keyed.warnings.join('').includes('sk-should'), '带着密钥要说，且不把密钥写出来');

  const failed = replay.checkPackage(pkg({ recording: { outcome: 'failed', error: { message: '回合最终存档失败' } } }), '1.3.5.3');
  eq(failed.errors, [], '当时没提交的回合照放（重放出同样的错正是要的）');
  ok(failed.compareAfter === false && failed.warnings.some((w) => /没有提交.*回合最终存档失败/.test(w)), '当时没提交：说结局与原因，不比世界');

  const partial = replay.checkPackage(pkg({ recording: { truncated: { ai: true, dice: true }, late: 2 } }), '1.3.5.3');
  ok(partial.warnings.some((w) => /没录全（ai、dice/.test(w)) && partial.warnings.some((w) => /2 个回答/.test(w)), '没录全、晚到的回答要说');
  const pagesTape = pkg({ recording: {
    sites: ['rollDie (tm-pages-bundle-2.0123abcd.js:1:92) <- turn (tm-pages-bundle-2.0123abcd.js:1:419)'],
    dice: [[0, 0.1]]
  } });
  const automatic = replay.checkPackage(pagesTape, '1.3.5.3');
  eq(automatic.errors, [], 'An existing v3 Pages tape is still supported');
  eq(automatic.dicePolicy.mode, 'seq', 'The source replay runner must not default to incompatible Pages site keys');
  ok(automatic.warnings.some(w => /不能按调用点匹配.*不能保证/.test(w)), 'Fallback is explicit and never claimed precise');
  ok(replay.checkPackage(pagesTape, '', 'site').errors.some(e => /--dice seq/.test(e)), 'An explicitly incompatible site replay fails before boot');
  eq(replay.checkPackage(pagesTape, '', 'off').dicePolicy.mode, 'off', 'Intentional no-dice option is preserved');
  const report = {
    recording:{turn:5,calls:0,dice:3},
    replay:{app:'',scenario:'fixture',dice:'seq',dicePolicy:automatic.dicePolicy,loadErrors:[],errors:[],ai:{
      hits:0,miss:[],changed:[],unused:[],dice:{mode:'seq',recorded:3,used:4,miss:1}
    }}
  };
  const printed=replay.printReport(report,{warnings:[]});
  ok(/实际取自录制 3 个 · 未命中后用现场随机 1 次/.test(printed),'A native random fallback must not be counted as a reproduced draw');
  ok(/不能保证/.test(printed),'Standalone reports still show the fallback limitation');

  const manyDice = replay.checkPackage(pkg({ recording: { truncated: { diceSites: true }, dice: [[0, 0.1], [0, 0.2], [-1, 0.3]] } }), '1.3.5.3');
  ok(manyDice.errors.length === 0 && manyDice.warnings.some((w) => /从第 3 个起只记了先后/.test(w)) && !manyDice.warnings.some((w) => /没录全/.test(w)),
    '随机数超了调用处上限：照放，说从第几个起按先后放 ' + JSON.stringify(manyDice.warnings));
  ok(partial.compareAfter === true, '没录全照比世界');

  ok(replay.checkPackage(pkg(), '1.3.6.0').warnings.some((w) => /出自 1\.3\.5\.3，本机代码是 1\.3\.6\.0/.test(w)), '版本不同要说');

  const stale = replay.checkPackage(pkg({ after: { GM: { turn: 9 }, P: {} } }), '1.3.5.3');
  ok(stale.compareAfter === false && stale.warnings.some((w) => /第 9 回合/.test(w)), '回合后存档不是这一回合的结果：不比世界');
  const bare = replay.checkPackage(pkg({ after: null }), '1.3.5.3');
  ok(bare.compareAfter === false && bare.errors.length === 0, '没有回合后存档：只重放');
}

// ③ 比世界
{
  const same = replay.diffWorld({ a: 1, b: [1, { c: 'x' }] }, { a: 1, b: [1, { c: 'x' }] }, { windows });
  eq(same.total, 0, '一样的世界没有差异');

  const timeA = T0 + 5000, timeB = T1 + 7000;
  const masked = replay.diffWorld(
    { evt: { at: timeA, note: '于 ' + timeA + ' 记', iso: new Date(timeA).toISOString(), id: 'char_' + timeA.toString(36) + 'k3x9q', uid: '7a2572fe-0b51-4c2e-9d1a-0123456789ab' } },
    { evt: { at: timeB, note: '于 ' + timeB + ' 记', iso: new Date(timeB).toISOString(), id: 'char_' + timeB.toString(36) + 'k3x9q', uid: '1b2c3d4e-0b51-4c2e-9d1a-ba9876543210' } },
    { windows });
  eq(masked.total, 0, '两边时间段里的毫秒、字符串里的毫秒、ISO 时间、36 进制编号段、UUID 都不算差异');

  const randomPart = replay.diffWorld({ id: 'char_' + timeA.toString(36) + 'k3x9q' }, { id: 'char_' + timeB.toString(36) + 'zzzzz' }, { windows });
  eq(randomPart.total, 1, '编号里随机的那段不同照算（随机数照放时应当相同）');

  const outside = replay.diffWorld({ born: 1500000000000 }, { born: 1500000000001 }, { windows });
  eq(outside.total, 1, '时间段外的毫秒数照算');

  const real = replay.diffWorld(
    { parties: [{ name: '甲党', influence: 92 }], _perfMarks: [1], _cache: { n: 1 }, classes: [{ revoltState: { turns: 12 } }] },
    { parties: [{ name: '甲党', influence: 98 }], _perfMarks: [2, 3], _cache: { n: 2 }, classes: [{ revoltState: { turns: 13 } }] },
    { windows, limit: 2 });
  eq(real.total, 3, '真不同的三处都计数，耗时统计不算');
  eq(real.byKey, { parties: 1, classes: 1, _cache: 1 }, '按顶层键计数');
  eq(real.items.map((i) => i.path), ['GM.classes.0.revoltState.turns', 'GM.parties.0.influence'], '公开的键先列，列满上限就只计数');
  eq(real.items[1], { path: 'GM.parties.0.influence', was: '92', now: '98' }, '列出两边的值');

  const keyed = replay.diffWorld(
    { letters: { ['l_' + timeA.toString(36) + 'q1']: { to: '某甲', sent: true } } },
    { letters: { ['l_' + timeB.toString(36) + 'q1']: { to: '某乙', sent: true } } },
    { windows });
  eq(keyed.total, 1, '以按时间生成的编号作键：配上了再比里面');
  ok(keyed.items[0].path === 'GM.letters.l_<时刻>q1.to' && keyed.items[0].now === '"某乙"', '差异落在配上的那一条里');

  const extra = replay.diffWorld({ list: [1] }, { list: [1, 2] }, { windows });
  ok(extra.total === 1 && extra.items[0].was === '（无）', '多出来的一条照算，原先那边写「无」');
}

// ④ 命令行参数
{
  eq(replay.parseArgs(['a.json.gz']), { file: 'a.json.gz', dice: 'auto', report: '', limit: 40, timeoutMs: 900000 }, '默认值');
  eq(replay.parseArgs(['a.json', '--dice', 'seq', '--limit', '5', '--timeout', '30', '--report', 'r.json']),
    { file: 'a.json', dice: 'seq', report: 'r.json', limit: 5, timeoutMs: 30000 }, '各个选项');
  assert.throws(() => replay.parseArgs(['a.json', '--dice', 'all']), /--dice/); checks++;
  assert.throws(() => replay.parseArgs(['a.json', '--fast']), /不认识/); checks++;
  assert.throws(() => replay.parseArgs([]), /录制包/); checks++;
}

console.log('[smoke-replay-turn] PASS ' + checks + ' 项：认得包、说得出不能放与要留意的，比世界时去掉每次都变的、真不同的列出来');
