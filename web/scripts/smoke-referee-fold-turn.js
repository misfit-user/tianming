#!/usr/bin/env node
// scripts/smoke-referee-fold-turn.js — 并掉窄工具以后真过一回合：改过的留得住，结了的案落回原来那本账（推演两分·推2b 做减法）
//
// 官方剧本真开局 → 真的过一回合（_endTurnInternal，裁判模式），只有模型是桩。
//   天启：削一党之势、换它的主张、报一处大旱、改取士名额，回合末都还在；面谕徐光启的交办结了案，承办人自己来复命；要务结了案就销，要玩家选的那件不替他销。
//   晚唐（smoke-referee-fold-turn-tang.js）：一样的改法照样留得住；交办没办成，不冒称完成。
'use strict';
const assert = require('assert/strict');
const T = require('./lib-referee-turn');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}
const CASES = {
  天启: { party: '阉党', place: '顺天府', man: '徐光启', result: '已办', report: '臣遍历诸仓，实存较册短二成，已具簿呈览。' },
  晚唐: { party: '旧朝政务同僚', place: '京兆府·长安', man: '李珏', result: '未办成', report: '仓官托故不出册籍，尚未能核。' }
};

async function play(scenario) {
  const k = CASES[scenario], want = {};
  const EDITS = [['奉诏', [{ path: 'parties.' + k.party + '.influence', op: 'add', value: -20 }, { path: 'parties.' + k.party + '.currentAgenda', op: 'set', value: '自保待时' }]],
    ['府报大旱', [{ path: 'place.' + k.place + '.statusEffects', op: 'push', value: { name: '大旱', kind: 'disaster', econPct: -0.3, minxinPerTurn: -1, durationDays: 180 } }]],
    ['奉诏增科额', [{ path: 'keju.quotaPerExam', op: 'set', value: 400 }]]];
  const run = await T.turn((n, api) => {
    if (n === 1) return [['inspect_politics', { kind: 'party', ref: k.party }], ['inspect_place', { place: k.place }], ['inspect_path', { path: 'keju' }]];
    if (n === 2) return EDITS.map(([reason, edits]) => ['edit', { matter: api.order, reason, edits }]);
    if (n === 3) { // 没看过现值被拦下的，照回执再写一次
      const last = api.said.filter((r) => r[0] === 'edit').slice(-3), again = EDITS.filter((x, i) => /写前先看/.test(last[i][1]));
      if (again.length) return again.map(([reason, edits]) => ['edit', { matter: api.order, reason, edits }]);
    }
    if (!api.said.some((r) => r[0] === 'closeMatter')) return [['closeMatter', { matter: api.of('核仓廪'), account: k.man + '核仓廪：' + k.report, result: k.result, report: k.report }],
      ['closeMatter', { matter: api.of('漕船失期'), account: '漕船已到，迟误者罚俸，此事了结。', result: '已办' }],
      ['closeMatter', { matter: api.of('两策待择'), account: '两策各有利弊，等圣裁。', result: '已办' }]];
    return null;
  }, { scenario, order: '抑' + k.party.split(' ')[0] + '之势，增科额以广取士。', before: (c) => {
    const G = c.GM, made = c.TM.ImperialOrders.create(G, k.man, '核仓廪实存，具簿复命。', { deadline: 1 });
    assert(made, '交办没立下');
    G.currentIssues = (G.currentIssues || []).concat([{ id: 'iss-boat', title: '漕船失期', description: '漕船迟误二十日，仓储告急。', status: 'pending', raisedTurn: G.turn },
      { id: 'iss-pick', title: '两策待择', description: '剿与抚，请圣裁。', status: 'pending', raisedTurn: G.turn, choices: [{ text: '剿' }, { text: '抚' }] }]);
    want.influence = G.parties.find((p) => p.name === k.party).influence - 20;
  } });
  return { run, k, want };
}
const commission = (run, man) => run.c.TM.ImperialOrders.all(run.G).filter((x) => x.name === man || x.c.npcName === man).map((x) => x.c).find((x) => /核仓廪/.test(JSON.stringify(x)));

async function main(scenario) {
  const { run, k, want } = await play(scenario), G = run.G;
  await test(scenario + '·改过的过了一回合还在：党的势力和主张、一处的大旱、取士名额', async () => {
    assert.deepEqual(T.results(run, 'edit').map((x) => (/【回执 r\d+·(已落|未落)】/.exec(x) || [])[1]), ['已落', '已落', '已落'], '查过的一次就落：' + T.results(run, 'edit').join('\n'));
    const p = G.parties.find((x) => x.name === k.party);
    assert.deepEqual([p.influence, G.partyState[k.party].influence, p.currentAgenda], [want.influence, want.influence, '自保待时']);
    const div = run.c.TM.Referee.Paths.find(G, 'place.' + k.place).hits[0].value;
    assert.equal(run.c.TM.RegionStatus.list(div).filter((x) => x.name === '大旱').length, 1, '大旱没留住');
    assert.equal(run.c.P.keju.quotaPerExam, 400);
  });
  await test(scenario + (k.result === '已办' ? '·面谕交办结了案：承办人来复命，写着他奏的话，这件不再冒出来' : '·面谕交办没办成：不冒称完成，奏的话留在交办上') , async () => {
    const x = commission(run, k.man);
    assert(x, '交办不见了');
    if (k.result === '已办') {
      assert.deepEqual([x.progress, x.reportedComplete, x.verificationStatus], [100, true, 'pending_review'], '自报办完，等皇帝验收');
      const back = G._imperialReports.filter((r) => r.taskId === x.id);
      assert.deepEqual([...back].map((r) => r.reason), ['completion'], '该只有一份复命，期限当天办完的不再催逾期');
      assert.match(back[0].content, /实存较册短二成/);
      const next = run.c.TM.Matters.collect(G, {});
      assert(!(next.items || next).some((y) => String(y.key || '') === 'npcCommitment:' + x.id && y.status !== 'settled'), '结了的交办又冒出来了');
    } else {
      assert.notEqual(x.status, 'completed');
      assert(JSON.stringify(x).includes('未能核'), '没留下奏的话：' + JSON.stringify(x).slice(0, 400));
    }
  });
  await test(scenario + '·要务结了案就销；要玩家拿主意的，裁判结了也不替他销', async () => {
    const of = (id) => G.currentIssues.find((x) => x.id === id);
    assert.deepEqual([of('iss-boat').status, of('iss-pick').status], ['resolved', 'pending']);
  });
  console.log('[smoke-referee-fold-turn] ' + pass + ' pass / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
}
// 一部剧本一支，免得一支跑两个整回合跑太久
if (require.main === module) main('天启').catch((e) => { console.error('FAIL ' + (e && e.stack || e)); process.exit(1); });
module.exports = { main };
