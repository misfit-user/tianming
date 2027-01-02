// scripts/lib-referee-turn.js — 裁判整回合测试共用：官方剧本真开局（缺省天启，opts.scenario 换），真的过一回合（_endTurnInternal，裁判模式），只有模型是桩
//
// turn(act, opts)：opts.order 是这回合的诏令，opts.historian(conv, 第几次) 是史官的桩（不给就是调不通、照账直书），opts.movers(conv, 第几次) 是问各方动议的桩（不给就是没问到），opts.looks 是调卷那一轮并着查的，opts.before(c) 开局后、过回合前再摆一下局面，opts.warm 先空过一回合再下令（有些账第一回合过完才立起来），opts.still 钟和随机数都定死（两局要逐项比）。
//   act(round, { said, order, of }) 是裁判在诏令上要做的调用，回 [[工具, 参数]…]，回 null 就是令都办完了；别的件桩一律照旧结掉，收工写记要。
//   诏令一栏立一件，不拆：order 是它的件号；of('陕西') 核一下令里有这几个字，回的也是它（批答的奏疏照题名找）。act 没结的令也照旧结掉。
'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const B = require('./smoke-start-game-data-integrity');
const { fixture } = require('./lib-storage-read-deadlines');

const OPENINGS = { 天启: 'sc-tianqi7-1627', 绍宋: 'sc-jianyan1-1127-shaosong', 晚唐: 'sc-tang840-840' };
const SCENARIOS = path.resolve(__dirname, '../../scenarios');

async function start(name, still) {
  name = name || '天启';
  const SID = OPENINGS[name], book = fixture(), c = B.loadGame(SID, book.c);
  c.fetch = async () => { throw Error('no network'); };
  await c.TM_SaveDB.open();
  const file = fs.readdirSync(SCENARIOS).find((x) => x.startsWith(name) && x.endsWith('（官方）.json'));
  const sc = JSON.parse(fs.readFileSync(path.join(SCENARIOS, file), 'utf8'));
  const slot = c.findScenarioById(SID);
  Object.assign(slot, sc, { map: sc.map || sc.mapData, mapData: sc.mapData || sc.map });
  delete slot._lazyOfficial; delete slot._officialRef;
  await c.TMOfficialScenarioLoader.ensure(SID);
  c.P.ai.key = '';
  let entered = false;
  c.GameHooks.on('enterGame:after', () => { entered = true; });
  vm.runInContext('(function(){var s=20261228;Math.random=function(){s=(s*1664525+1013904223)%4294967296;return s/4294967296;};})()', c);
  if (still) vm.runInContext('(function(){var t=1800000000000;Date.now=function(){return t+=1;};})()', c); // 两局要逐项比的：随机种子、时戳都不跟着真钟走
  c._tmStartRequestEpoch = (c._tmStartRequestEpoch || 0) + 1;
  c.doActualStart(SID, c._tmStartRequestEpoch);
  for (let i = 0; i < 600 && !entered; i++) await new Promise((r) => setTimeout(r, 30));
  assert(entered, '没开成局');
  return c;
}

async function turn(act, opts) {
  const { order: ORDER, looks, before } = opts;
  const c = await start(opts.scenario, opts.still), G = c.GM, P = c.P, R = c.TM.Referee;
  R.Journal.inspect = async () => ({ state: 'unavailable', row: null, sameOwner: false, error: '' }); // 夹具没有本机推演日志库
  P.conf.refereeModeEnabled = true;
  Object.assign(P.ai, { key: 'offline', url: 'http://127.0.0.1:9/v1/messages', model: 'stub' });
  for (const k of ['callAI', 'callAISmart', 'callAIMessages', 'callAIWithTools']) c[k] = async () => { throw Error('offline ' + k); };
  const find = c.document.getElementById.bind(c.document);
  const box = { value: ORDER, style: {}, dataset: {}, classList: { add() {}, remove() {}, contains() { return false; } }, addEventListener() {}, setAttribute() {}, getAttribute() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; } };
  c.document.getElementById = (id) => (id === 'edict-pol' ? box : find(id));
  const said = [], asked = [], movers = [], nudges = []; // nudges：收工前程序提过的话
  let opening = G.neitang.money;
  let first = '', ids = [], step = 0, seq = 0, orderDone = false, wrapped = false, order = '', titles = [];
  const of = (word) => { const hit = ORDER.includes(word) ? titles.filter((x) => x[0] === order) : titles.filter((x) => x[1].includes(word)); assert.equal(hit.length, 1, '案单上带「' + word + '」的有 ' + hit.length + ' 件'); return hit[0][0]; };
  c.callAIConversation = async (conv, opt) => {
    if (opt && opt.id === 'referee-movers') { movers.push(conv); return opts.movers ? opts.movers(conv, movers.length) : { ok: false, error: { message: '桩：没人答动议' } }; }
    if (opt && opt.id === 'referee-historian') { asked.push(conv); return opts.historian ? opts.historian(conv, asked.length) : { ok: false, error: { message: '桩：没有史官' } }; }
    const last = conv.messages[conv.messages.length - 1];
    if (last.role === 'tool') last.results.forEach((r) => said.push([r.name, String(r.content)])); else if (/^【收工前看一眼】/.test(last.text)) nudges.push(last.text);
    const answer = (calls) => ({ ok: true, stop: calls.length ? 'tool_use' : 'end_turn', usage: { input: 1000, output: 100, context: 1000 },
      assistant: { role: 'assistant', text: '办。', toolCalls: calls.map(([name, input]) => ({ id: 't' + (++seq), name, input })) } });
    if (!ids.length) {
      first = conv.messages[0].text;
      ids = [...conv.messages[0].text.matchAll(/^- ([A-Za-z0-9_-]+)「([^」]*)/gm)].map((m) => m.slice(1));
      titles = ids;
      const orders = ids.filter((x) => /^(?:政令|批答·)/.test(x[1])).map((x) => x[0]);
      order = orders[0];
      ids = ids.map((x) => x[0]);
      if (orders.length) return answer(orders.map((id) => ['openMatter', { matter: id }]).concat(looks || []));
      orderDone = true;
    }
    if (!orderDone) {
      const calls = act(++step, { said, order, of });
      if (calls) return answer(calls);
      orderDone = true;
    }
    if (!wrapped) {
      wrapped = true;
      const shut = new Set(said.filter((r) => r[0] === 'closeMatter').map((r) => (/(?:^|】)(\S+?)「.*?」(?:已结|照这回说的改记)/.exec(r[1]) || [])[1]));
      return answer(ids.filter((id) => id !== order && !shut.has(id)).map((id) => ['closeMatter', { matter: id, account: '本期照旧，因诸司未奏新变，仍依原案办理。', result: '本期无事' }]));
    }
    return answer(said.some((r) => r[0] === 'writeMemo') ? [] : [['writeMemo', { summary: '本期朝局有更张，陕西赈务待续。', sources: [order], openThreads: ['陕西赈务'] }]]);
  };
  const pass = async () => { const n = G.turn; await c._endTurnInternal({ postTurnCourt: false }); for (let i = 0; i < 40 && G.busy; i++) await new Promise((r) => setTimeout(r, 100)); assert.equal(G.turn, n + 1, '回合没过去'); };
  if (opts.warm) {
    box.value = ''; await pass(); box.value = ORDER; opening = G.neitang.money;
    said.length = asked.length = movers.length = 0; first = ''; ids = []; step = 0; orderDone = wrapped = false;
  }
  if (before) before(c);
  await pass();
  const seat = (name) => R.Office.seatsOf(G, G.chars.find((x) => x.name === name));
  const history = G.shijiHistory[G.shijiHistory.length - 1];
  return { c, G, said, asked, movers, nudges, first, seat, opening, silver: G.neitang.money, history, badge: history.refereeCloseout.badge, text: String(history.zhengwen || history.shizhengji || history.html) };
}
const results = (run, tool) => run.said.filter((r) => r[0] === tool).map((r) => r[1]);

module.exports = { start, turn, results };
