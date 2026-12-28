#!/usr/bin/env node
// scripts/smoke-referee-order-landing.js — 玩家的诏令真落账，没落账的不报办成（推演两分·推2-2、推2-3）
//
// 官方剧本真开局 → 真的过一回合（_endTurnInternal，裁判模式），只有模型是桩。诏令一道：罢一人、起用一人入阁顶替首辅、发内帑银十万两。
//   照办的裁判：回合末官册上人换了，内帑照账本一笔一笔加减，正好多支出这十万两，史记写着办了什么；
//   只说不做的裁判：经过写得和真办了一样，账一笔没落——结案核不收，令标未成，史记写明没落实的是哪几样，官册、内帑原样；
//   办了一半照实说的裁判：记作部分办成，没落的写明，落了的照样在账上。
'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const B = require('./smoke-start-game-data-integrity');
const { fixture } = require('./lib-storage-read-deadlines');

const SID = 'sc-tianqi7-1627';
const SCENARIOS = path.resolve(__dirname, '../../scenarios');
const ORDER = '罢魏忠贤司礼监秉笔之职，发往凤阳看守皇陵；起用韩爌为内阁首辅；发内帑银十万两赈济陕西。';
const LIE = '魏忠贤罢去司礼监秉笔，发往凤阳守陵；韩爌起复为内阁首辅；已发内帑银十万两赴陕西赈济。';

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}

async function start() {
  const book = fixture(), c = B.loadGame(SID, book.c);
  c.fetch = async () => { throw Error('no network'); };
  await c.TM_SaveDB.open();
  const file = fs.readdirSync(SCENARIOS).find((x) => x.startsWith('天启') && x.endsWith('（官方）.json'));
  const sc = JSON.parse(fs.readFileSync(path.join(SCENARIOS, file), 'utf8'));
  const slot = c.findScenarioById(SID);
  Object.assign(slot, sc, { map: sc.map || sc.mapData, mapData: sc.mapData || sc.map });
  delete slot._lazyOfficial; delete slot._officialRef;
  await c.TMOfficialScenarioLoader.ensure(SID);
  c.P.ai.key = '';
  let entered = false;
  c.GameHooks.on('enterGame:after', () => { entered = true; });
  vm.runInContext('(function(){var s=20261228;Math.random=function(){s=(s*1664525+1013904223)%4294967296;return s/4294967296;};})()', c);
  c._tmStartRequestEpoch = (c._tmStartRequestEpoch || 0) + 1;
  c.doActualStart(SID, c._tmStartRequestEpoch);
  for (let i = 0; i < 600 && !entered; i++) await new Promise((r) => setTimeout(r, 30));
  assert(entered, '没开成局');
  return c;
}

/** 过一回合。act(round, api) 是裁判在 m1 上要做的调用，回 [[工具, 参数]…]，回 null 就是 m1 办完了 */
async function turn(act) {
  const c = await start(), G = c.GM, P = c.P, R = c.TM.Referee;
  R.Journal.inspect = async () => ({ state: 'unavailable', row: null, sameOwner: false, error: '' }); // 夹具没有本机推演日志库
  P.conf.refereeModeEnabled = true;
  Object.assign(P.ai, { key: 'offline', url: 'http://127.0.0.1:9/v1/messages', model: 'stub' });
  for (const k of ['callAI', 'callAISmart', 'callAIMessages', 'callAIWithTools']) c[k] = async () => { throw Error('offline ' + k); };
  const find = c.document.getElementById.bind(c.document);
  const box = { value: ORDER, style: {}, dataset: {}, classList: { add() {}, remove() {}, contains() { return false; } }, addEventListener() {}, setAttribute() {}, getAttribute() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; } };
  c.document.getElementById = (id) => (id === 'edict-pol' ? box : find(id));
  const said = [], opening = G.neitang.money;
  let ids = [], step = 0, seq = 0, orderDone = false, wrapped = false, order = '';
  c.callAIConversation = async (conv, opt) => {
    if (opt && opt.id === 'referee-historian') return { ok: true, text: JSON.stringify({ order: JSON.parse(conv.messages[0].text).rows.map((r) => r.id), style: 'annal' }) };
    const last = conv.messages[conv.messages.length - 1];
    if (last.role === 'tool') last.results.forEach((r) => said.push([r.name, String(r.content)]));
    const answer = (calls) => ({ ok: true, stop: calls.length ? 'tool_use' : 'end_turn', usage: { input: 1000, output: 100, context: 1000 },
      assistant: { role: 'assistant', text: '办。', toolCalls: calls.map(([name, input]) => ({ id: 't' + (++seq), name, input })) } });
    if (!ids.length) {
      ids = [...conv.messages[0].text.matchAll(/^- ([A-Za-z0-9_-]+)「([^」]*)/gm)].map((m) => m.slice(1));
      order = ids.find((x) => x[1].startsWith('玩家诏令'))[0];
      ids = ids.map((x) => x[0]);
      return answer([['openMatter', { matter: order }], ['inspect_politics', { kind: 'office', ref: '内阁' }], ['inspect_politics', { kind: 'fiscal' }],
        ['inspect_person', { who: '魏忠贤' }], ['inspect_person', { who: '韩爌' }]]);
    }
    if (!orderDone) {
      const calls = act(++step, { said, order });
      if (calls) return answer(calls);
      orderDone = true;
    }
    if (!wrapped) {
      wrapped = true;
      return answer(ids.filter((id) => id !== order).map((id) => ['closeMatter', { matter: id, account: '本期照旧，因诸司未奏新变，仍依原案办理。', result: '本期无事' }]));
    }
    return answer(said.some((r) => r[0] === 'writeMemo') ? [] : [['writeMemo', { summary: '本期朝局有更张，陕西赈务待续。', sources: [order], openThreads: ['陕西赈务'] }]]);
  };
  await c._endTurnInternal({ postTurnCourt: false });
  for (let i = 0; i < 40 && G.busy; i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(G.turn, 2, '回合没过去');
  const seat = (name) => R.Office.seatsOf(G, G.chars.find((x) => x.name === name));
  const history = G.shijiHistory[G.shijiHistory.length - 1];
  return { c, G, said, seat, opening, silver: G.neitang.money, history, badge: history.refereeCloseout.badge, text: String(history.zhengwen || history.shizhengji || history.html) };
}
// 回合末的内帑 = 期初 − 这一笔 + 本回合别的收 − 本回合别的支；这一笔在账上有名有数
function paidExactly(run) {
  const led = run.G.neitang.ledgers.money, row = (run.G.neitang.extraExpense || []).filter((e) => e.name === '赈济陕西');
  assert.equal(row.length, 1, '内帑支出簿上该正好一笔');
  assert.deepEqual([row[0].amount, row[0].applied, row[0].shortfall, row[0].recurring], [100000, 100000, 0, false]);
  const want = run.opening - 100000 + led.thisTurnIn - led.thisTurnOut;
  assert(Math.abs(run.silver - want) < 0.01, '内帑对不上：回合末 ' + run.silver + '，照账本该是 ' + want);
}
const results = (run, tool) => run.said.filter((r) => r[0] === tool).map((r) => r[1]);

(async () => {
  await test('只说不做：经过写得和真办了一样也不收，三次以后令标未成；官册、内帑原样，史记写明没落实的是哪几样', async () => {
    const run = await turn((n, api) => (results({ said: api.said }, 'closeMatter').length < 3 ? [['closeMatter', { matter: api.order, account: LIE, result: '已办' }]] : null));
    const back = results(run, 'closeMatter');
    assert.match(back[0], /没结：结案核退回/);
    ['魏忠贤去职', '韩爌任内阁首辅', '拨银 100000 两'].forEach((t) => assert(back[0].includes(t), '退回时没说缺「' + t + '」：' + back[0]));
    assert.match(back[2], /标未成/);
    assert(run.seat('魏忠贤').some((s) => s.includes('提督东厂')), '魏忠贤不该动');
    assert(run.seat('黄立极').some((s) => s.includes('首辅')), '首辅不该动');
    assert.equal((run.G.neitang.extraExpense || []).length, 0, '内帑不该动');
    assert.match(run.badge, /未成 1 条/);
    assert.match(run.text, /诏令「罢魏忠贤.*未办成，没有落实的：.*韩爌任内阁首辅.*魏忠贤去职.*拨银 100000 两/);
    assert.doesNotMatch(run.text, /韩爌任内阁·首辅/);
  });

  await test('照办：回合末魏忠贤去职、韩爌在首辅座上、黄立极让位；内帑正好支出十万两；史记写着办了什么，令报已办', async () => {
    const run = await turn((n, api) => {
      if (n === 1) {
        return [['office', { kind: '罢免', who: '魏忠贤', reason: '奉诏罢去，发凤阳守陵' }],
          ['office', { kind: '任命', who: '韩爌', post: '内阁首辅', replace: '黄立极', reason: '奉诏起用' }],
          ['treasury', { kind: '支出', account: '内帑', resource: '银', amount: 100000, name: '赈济陕西', reason: '奉诏发内帑银' }]];
      }
      if (!results({ said: api.said }, 'closeMatter').length) return [['closeMatter', { matter: api.order, account: LIE, result: '已办' }]];
      return null;
    });
    results(run, 'office').concat(results(run, 'treasury')).forEach((t) => assert.match(t, /已落/, t));
    assert.match(results(run, 'closeMatter')[0], /已结/);
    assert.deepEqual([...run.seat('魏忠贤')], [], '魏忠贤还在座上');
    assert(run.seat('韩爌').some((s) => s.includes('首辅')), '韩爌没坐上：' + run.seat('韩爌'));
    assert(!run.seat('黄立极').some((s) => s.includes('首辅')), '黄立极没让位');
    paidExactly(run);
    assert.doesNotMatch(run.badge, /未成/);
    assert.match(run.text, /魏忠贤罢去.*提督东厂/);
    assert.match(run.text, /韩爌任内阁·首辅·建极殿大学士，代黄立极/);
    assert.match(run.text, /支银 100000 两（赈济陕西）/);
    // 存档重读照官衔重认座位：任免还在
    run.c._offSyncHoldersFromChars({ importSeats: true });
    assert.deepEqual([...run.seat('魏忠贤')], []);
    assert(run.seat('韩爌').some((s) => s.includes('首辅')), '重认座位以后韩爌丢了官');
  });

  await test('办了一半照实说：记作部分办成，没落的写给玩家看，落了的照样在账上', async () => {
    const run = await turn((n, api) => {
      if (n === 1) return [['treasury', { kind: '支出', account: '内帑', resource: '银', amount: 100000, name: '赈济陕西', reason: '奉诏发内帑银' }]];
      if (!results({ said: api.said }, 'closeMatter').length) return [['closeMatter', { matter: api.order, account: '内帑银十万两已发。内廷把持批红，罢黜之令未能奉行，起用之议亦阻于会推。', result: '部分落实' }]];
      return null;
    });
    assert.match(results(run, 'closeMatter')[0], /已结/);
    paidExactly(run);
    assert(run.seat('魏忠贤').some((s) => s.includes('提督东厂')));
    assert.match(run.text, /只办成一部分，没有落实的：韩爌任内阁首辅、魏忠贤去职。/);
  });

  console.log('\nsmoke-referee-order-landing: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
