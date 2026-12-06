#!/usr/bin/env node
// smoke-turn-recorder.js — 回合录制：录下 AI 回答与随机数，开发侧照着放（2026-12-01）
//
// 背景：玩家碰到怪事时，开发这边要能把那一回合原样再跑一遍。过回合前快照已有世界；
//   tm-turn-recorder.js 补上这一回合里 AI 每次回了什么、每次随机数掷出了什么。
//
// 本测：vm 装真的 tm-turn-recorder.js，再从 tm-ai-infra-retry.js / tm-ai-infra.js 装真的四个 AI 口子
//   （_aiFetchWithRetry、callAIWithTools、callAIMessagesStream、callAIBodyStream），底下的联网换成计数桩。
//   ① 录：开录前、收尾后都不录；录的时候回答与随机数原样交给调用方；按「种类·子调用·第几次」编号；
//      报错也录下；随机数按调用处分开记。
//   ② 放：另起一个环境照着放——AI 不联网、照录下的回；随机数换了先后次序也按调用处对上；
//      报错照原样抛；录里没有的照常联网、记作未录到；提示词变了的记下来。
//   ③ 收尾对不上本回合的不认；新回合开录时上一盘作「被顶替」收尾；超大的回答不录但照常交给调用方。
//   ④ 录制格式金样：同一个请求、同一处掷骰，录下的指纹与调用处写法要与本版本的金样一致。12-02 改了这两样的算法却没升版本，
//      12-01 录的盘照新代码放，随机数全对不上、每次请求都报提示词有变，也没有任何提示（12-05 升到 v2）。
//      再改算法就升 VERSION、在这里补一份新版本的金样；拿旧版本的录制来放，重放不认并说清两边各是第几版。
//      v3（12-06）多录一种「多轮调法」，指纹与调用处的写法没变，金样与 v2 相同。
//   ⑤ 调用处上限（12-02 从 50000 降到 4000）：掷得多时，后面的只记先后，录制上标明；照放时放过记了调用处的那一段，
//      就按先后给。原先这一段只给没见过的调用处，见过的几处用完自己那串就给真随机，后半段几乎全对不上（12-05）。
//   ⑥ 从哪起录：过回合前快照提交之后、过回合前校准之前。12-02 把开录挪到校准之后，党派阶层的 AI 校准
//      （party-class-llm-calibrator，会改世界）没录进去，重放时它要走网络、按 AI 不通处理，世界就和玩家那边不同（12-05）。
// 运行：node web/scripts/smoke-turn-recorder.js
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { loadFunctions } = require('./lib-save-commit-boundary');

const WEB = path.resolve(__dirname, '..');
const RECORDER = fs.readFileSync(path.join(WEB, 'tm-turn-recorder.js'), 'utf8');
const plain = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

let checks = 0;
function ok(cond, msg) { assert(cond, msg); checks++; }
function eq(actual, expected, msg) { assert.deepStrictEqual(plain(actual), plain(expected), msg); checks++; }

// 一个「客户端」：真录制模块 + 真四个 AI 口子；联网换成计数桩
function client() {
  const net = { calls: [] };
  const c = {
    console: { log() {}, warn() {}, error() {} },
    JSON, Object, Array, Number, String, Boolean, RegExp, Error, Promise, Map, Set, Date,
    GM: { turn: 7, sid: 'sc-smoke', _campaignId: 'tmc_smoke', _timelineId: 'tml_smoke' },
    TM: { errors: { captureSilent() {} } },
    _aiFetchWithRetryUncached: async (url, body, signal, opts) => {
      net.calls.push('json|' + (opts && opts.id));
      if (opts && opts.id === 'boom') { const e = new Error('中转超时'); e.code = 'AI_TIMEOUT'; e.status = 504; throw e; }
      if (opts && opts.id === 'huge') return { choices: [{ message: { content: 'x'.repeat(2100000) } }] };
      return { choices: [{ message: { content: '回答·' + (opts && opts.id) + '·第' + net.calls.length + '次' } }], usage: { prompt_tokens: 3 } };
    },
    _callAIWithToolsUncached: async (prompt, tools, opts) => {
      net.calls.push('tools|' + (opts && opts.id));
      return { text: '', toolCalls: [{ name: 'recall', input: { n: net.calls.length } }] };
    },
    _aiWithStreamScope: (opts, fn) => fn(opts || {}),
    _callAIMessagesStreamQueued: async (messages, maxTok, opts) => {
      net.calls.push('stream|' + (opts && opts.id));
      const text = '流式·' + net.calls.length;
      if (opts.onChunk) opts.onChunk(text.slice(0, 2));
      if (opts.onDone) opts.onDone(text);
      return text;
    },
    _callAIBodyStreamQueued: async (body, opts) => {
      net.calls.push('stream|' + (opts && opts.id));
      return '正文流·' + net.calls.length;
    }
  };
  c.window = c;
  vm.createContext(c);
  vm.runInContext(RECORDER, c, { filename: 'tm-turn-recorder.js' });
  loadFunctions(c, 'tm-ai-infra-retry.js', ['_aiFetchWithRetry']);
  loadFunctions(c, 'tm-ai-infra.js', ['callAIWithTools', 'callAIMessagesStream', 'callAIBodyStream']);
  // 游戏里两处掷骰的代码（各在自己的函数里）
  vm.runInContext([
    'function rollCourtesy(){ return Math.random(); }',
    'function rollRaid(){ return Math.random(); }',
    'function playDice(order){ return order.map(function(k){ return k === "courtesy" ? rollCourtesy() : rollRaid(); }); }'
  ].join('\n'), c, { filename: 'game-dice.js' });
  return { c, net, rec: c.TM.TurnRecorder };
}

(async () => {
  // ① 录
  const A = client();
  const { c } = A;
  await c._aiFetchWithRetry('u', { model: 'm1', messages: [{ role: 'user', content: '开录前' }] }, null, { id: 'pre' });
  c.rollCourtesy();
  ok(A.rec.begin({ transactionId: 'txn-7', court: false }) === true, '点过回合后开录');
  ok(A.rec.active(), '开录后处于录制中');
  const got = {};
  got.sc1a = await c._aiFetchWithRetry('u', { model: 'm1', messages: [{ role: 'user', content: '推演一' }] }, null, { id: 'sc1' });
  got.sc1b = await c._aiFetchWithRetry('u', { model: 'm1', messages: [{ role: 'user', content: '推演二' }] }, null, { id: 'sc1' });
  got.tools = await c.callAIWithTools('查官职', [{ name: 'recall' }], { id: 'sc_office_recall' });
  const chunks = [];
  got.stream = await c.callAIMessagesStream([{ role: 'user', content: '流式' }], 500, { id: 'sc2', onChunk: (x) => chunks.push('chunk:' + x), onDone: (x) => chunks.push('done:' + x) });
  got.body = await c.callAIBodyStream({ model: 'm2', messages: [] }, { id: 'sc2_prose' });
  let boom = null;
  try { await c._aiFetchWithRetry('u', { model: 'm1', messages: [] }, null, { id: 'boom' }); } catch (e) { boom = e; }
  ok(boom && boom.code === 'AI_TIMEOUT', '录的时候报错照常抛给调用方');
  got.huge = await c._aiFetchWithRetry('u', { model: 'm1', messages: [] }, null, { id: 'huge' });
  ok(got.huge.choices[0].message.content.length === 2100000, '超大的回答不录，但照常交给调用方');
  const orderA = ['courtesy', 'raid', 'courtesy', 'raid', 'courtesy'];
  const rolledA = c.playDice(orderA);
  const dice = { courtesy: rolledA.filter((_, i) => orderA[i] === 'courtesy'), raid: rolledA.filter((_, i) => orderA[i] === 'raid') };
  ok(A.rec.finish('failed', { transactionId: 'txn-别的回合' }) === false && A.rec.active(), '别的回合的收尾不认，照旧在录');
  ok(A.rec.finish('committed', { transactionId: 'txn-7', snapshotId: 'pre-7' }) === true && !A.rec.active(), '本回合提交时收尾');
  await c._aiFetchWithRetry('u', { model: 'm1', messages: [] }, null, { id: 'after' });
  c.rollRaid();

  const tape = A.rec.last();
  eq([tape.format, tape.version, tape.turn, tape.sid, tape.campaignId, tape.timelineId, tape.transactionId, tape.snapshotId, tape.outcome, tape.court],
    ['tm-turn-recording', A.rec.version, 7, 'sc-smoke', 'tmc_smoke', 'tml_smoke', 'txn-7', 'pre-7', 'committed', false], '录制记下回合、剧本、世界身份、过回合前快照与结局');
  eq(tape.calls.map((x) => x.kind + '|' + x.id + '#' + x.n), ['json|sc1#1', 'json|sc1#2', 'tools|sc_office_recall#1', 'stream|sc2#1', 'stream|sc2_prose#1', 'json|boom#1', 'json|huge#1'],
    '只录开录到收尾之间的调用，按种类·子调用·第几次编号');
  eq(JSON.parse(tape.calls[0].value), got.sc1a, '录下的回答与调用方拿到的一致');
  eq(JSON.parse(tape.calls[3].value), got.stream, '流式回答录下完整正文');
  ok(tape.calls.every((x) => /^[0-9a-f]{16}$/.test(x.fp)), '每次请求留一个指纹');
  ok(!JSON.stringify(tape).includes('推演一'), '不留提示词原文');
  eq([tape.calls[0].model, tape.calls[4].model], ['m1', 'm2'], '记下用的模型名');
  eq([tape.calls[5].error.message, tape.calls[5].error.fields.code, tape.calls[5].error.fields.status], ['中转超时', 'AI_TIMEOUT', 504], '报错录下消息与代码');
  ok(tape.calls[6].skipped === 'size' && tape.calls[6].value === undefined && tape.truncated.ai === true, '超大的回答标明未录');
  eq(tape.dice.map((x) => x[1]), rolledA, '随机数原样交出并按顺序录下');
  ok(tape.sites.length === 2 && tape.sites.every((s) => /game-dice\.js:\d+:\d+/.test(s)) && tape.sites[0] !== tape.sites[1], '随机数按调用处分开记');
  ok(dice.courtesy.concat(dice.raid).every((v) => typeof v === 'number' && v >= 0 && v < 1), '录的时候随机数照常是 0～1 的真随机');

  // ② 放：另起环境照着放（经 JSON 往返，模拟导出成文件再读回）
  const B = client();
  B.rec.replay(JSON.parse(JSON.stringify(tape)));
  ok(B.rec.begin({ transactionId: '重放' }) === true, '重放时照常开录口子');
  const orderB = ['raid', 'raid', 'courtesy', 'courtesy', 'courtesy'];
  const rolledB = B.c.playDice(orderB);
  const replayDice = { courtesy: rolledB.filter((_, i) => orderB[i] === 'courtesy'), raid: rolledB.filter((_, i) => orderB[i] === 'raid') };
  eq(replayDice, dice, '随机数换了先后次序，也按调用处取回原值');
  const back = {};
  back.sc1a = await B.c._aiFetchWithRetry('u', { model: 'm1', messages: [{ role: 'user', content: '推演一' }] }, null, { id: 'sc1' });
  back.sc1b = await B.c._aiFetchWithRetry('u', { model: 'm1', messages: [{ role: 'user', content: '推演二·改过' }] }, null, { id: 'sc1' });
  back.tools = await B.c.callAIWithTools('查官职', [{ name: 'recall' }], { id: 'sc_office_recall' });
  const replayChunks = [];
  back.stream = await B.c.callAIMessagesStream([{ role: 'user', content: '流式' }], 500, { id: 'sc2', onChunk: (x) => replayChunks.push('chunk:' + x), onDone: (x) => replayChunks.push('done:' + x) });
  back.body = await B.c.callAIBodyStream({ model: 'm2', messages: [] }, { id: 'sc2_prose' });
  eq([back.sc1a, back.sc1b, back.tools, back.stream, back.body], [got.sc1a, got.sc1b, got.tools, got.stream, got.body], '照录下的回答回，不联网');
  eq(replayChunks, ['chunk:' + got.stream, 'done:' + got.stream], '流式重放照样交出正文并收尾');
  let replayBoom = null;
  try { await B.c._aiFetchWithRetry('u', { model: 'm1', messages: [] }, null, { id: 'boom' }); } catch (e) { replayBoom = e; }
  eq([replayBoom && replayBoom.message, replayBoom && replayBoom.code, replayBoom && replayBoom.status, replayBoom && replayBoom._tmReplayed], ['中转超时', 'AI_TIMEOUT', 504, true], '录下的报错照原样抛');
  eq(B.net.calls, [], '录里有的一次都不联网');
  const extra = await B.c._aiFetchWithRetry('u', { model: 'm1', messages: [] }, null, { id: 'extra' });
  ok(/回答·extra/.test(extra.choices[0].message.content) && B.net.calls.length === 1, '录里没有的照常联网');
  const more = B.c.playDice(['raid'])[0];
  ok(typeof more === 'number' && more >= 0 && more < 1, '录下的随机数用完后照常给真随机');
  ok(B.rec.finish('committed') === true && !B.rec.active(), '重放收尾');
  const report = B.rec.replayReport();
  eq([report.hits, report.miss, report.changed, report.unused, report.outcome], [6, ['json|extra#1'], ['json|sc1#2'], ['json|huge#1'], 'committed'],
    '重放报告：命中、未录到、提示词有变、录了没用上');
  eq(report.dice, { mode: 'site', recorded: 5, used: 6, miss: 1 }, '重放报告：随机数用了几次、几次没录到');

  // ③ 新回合开录时，上一盘作「被顶替」收尾
  const D = client();
  D.rec.begin({ transactionId: 'txn-1' });
  await D.c._aiFetchWithRetry('u', { model: 'm1', messages: [] }, null, { id: 'sc0' });
  D.rec.begin({ transactionId: 'txn-2' });
  eq([D.rec.last().transactionId, D.rec.last().outcome, D.rec.last().calls.length], ['txn-1', 'superseded', 1], '上一盘没收尾就开新的：上一盘作被顶替收尾');

  // ④ 录制格式金样（v1 = 12-01 那版，没有发布过；只留作对照）
  const GOLDEN = {
    1: { fp: '3d0827198cf084db', site: 'Object.roll (golden-dice.js:1:36) <- Object.audience (golden-dice.js:2:36)' },
    2: { fp: '634bab0787b9c257', site: 'roll (golden-dice.js:1:36) <- audience (golden-dice.js:2:36)' },
    3: { fp: '634bab0787b9c257', site: 'roll (golden-dice.js:1:36) <- audience (golden-dice.js:2:36)' }
  };
  const G = client();
  vm.runInContext('var court = { roll() { return Math.random(); } };\nfunction audience() { return court.roll(); }', G.c, { filename: 'golden-dice.js' });
  G.rec.begin({ transactionId: 'golden' });
  await G.rec.call('json', { model: 'm1', messages: [{ role: 'user', content: '金样' }] }, { id: 'golden' }, () => Promise.resolve({ ok: 1 }));
  G.c.audience();
  G.rec.finish('committed', { transactionId: 'golden' });
  const version = G.rec.version, golden = GOLDEN[version], gTape = G.rec.last();
  ok(golden, '录制模块是 v' + version + '：在 GOLDEN 里补一份这个版本的金样');
  eq({ fp: gTape.calls[0].fp, site: gTape.sites[0] }, golden,
    '同一个请求、同一处掷骰，指纹与调用处写法要与 v' + version + ' 的金样一致；改了算法就升 VERSION 并补新金样，不然旧录制会被当成同一格式照放');
  let stale = null;
  try { client().rec.replay(Object.assign({}, gTape, { version: version - 1 })); } catch (e) { stale = e; }
  ok(stale && stale.message.includes('这一盘是 v' + (version - 1)), '拿上一版本的录制来放：不认，说清这一盘是第几版 ' + (stale && stale.message));

  // ⑤ 调用处上限：掷得多时，后面的只记先后；照放时放过记了调用处的那一段，就按先后给
  const MANY = 'function rollA(){ return Math.random(); }\nfunction rollB(){ return Math.random(); }\n'
    + 'function many(n){ var out = []; for (var i = 0; i < n; i++) out.push(i % 2 ? rollB() : rollA()); return out; }';
  const L = client();
  vm.runInContext(MANY, L.c, { filename: 'many-dice.js' });
  const limit = L.rec.limits.diceSites, total = limit + 1000;
  L.rec.begin({ transactionId: 'many' });
  const rolledMany = L.c.many(total);
  L.rec.finish('committed', { transactionId: 'many' });
  const lt = L.rec.last();
  ok(lt.dice.length === total && lt.dice[limit - 1][0] >= 0 && lt.dice[limit][0] === -1 && lt.truncated.diceSites === true,
    '第 ' + (limit + 1) + ' 个起只记先后、不记调用处，录制上标明 ' + JSON.stringify(lt.truncated));
  const R = client();
  vm.runInContext(MANY, R.c, { filename: 'many-dice.js' });
  R.rec.replay(JSON.parse(JSON.stringify(lt)));
  R.rec.begin({ transactionId: '重放' });
  const replayedMany = R.c.many(total);
  R.rec.finish('committed');
  const manyReport = R.rec.replayReport().dice;
  ok(replayedMany.every((v, i) => v === rolledMany[i]) && manyReport.miss === 0,
    '照放：前一段按调用处、后一段按先后，' + total + ' 个随机数全对上（原先后一段出自见过的调用处，用完那串就给真随机）' + JSON.stringify(manyReport));

  // ⑥ 从哪起录：装真的 _tmPrepareEndTurnBoundary（过回合前存档、过回合前校准两步），两步换成会掷骰、会问 AI 的桩
  const E = client();
  loadFunctions(E.c, 'tm-endturn-core.js', ['_tmPrepareEndTurnBoundary']);
  E.c._tmCommitPreEndTurnRecoveryPoint = async (txn) => { E.c.rollRaid(); txn.preEndTurnSnapshotId = 'pre-9'; return true; };
  E.c._runPreSubmitPartyClassCalibration = async () => {
    await E.c._aiFetchWithRetry('u', { model: 'm1', messages: [{ role: 'user', content: '校准' }] }, null, { id: 'party-class-llm-calibrator' });
    E.c.rollCourtesy();
  };
  await E.c._tmPrepareEndTurnBoundary({ transactionId: 'txn-9', postTurnCourt: true }, {});
  E.rec.finish('committed', { transactionId: 'txn-9', snapshotId: 'pre-9' });
  const prep = E.rec.last();
  eq(prep && [prep.transactionId, prep.court, prep.calls.map((x) => x.id), prep.dice.length, prep.sites.length === 1 && /rollCourtesy/.test(prep.sites[0])],
    ['txn-9', true, ['party-class-llm-calibrator'], 1, true],
    '过回合前校准里的 AI 回答与随机数录进本回合（重放时才照录下的回答走），过回合前存档里的不录');

  console.log('[smoke-turn-recorder] PASS ' + checks + ' 项：录下回合内 AI 回答与随机数，照着放能原样回出，未录到与提示词变化都记得下');
})().catch((error) => {
  console.error('[smoke-turn-recorder] FAIL', error);
  process.exitCode = 1;
});
