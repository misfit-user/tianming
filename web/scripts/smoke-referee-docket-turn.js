#!/usr/bin/env node
// scripts/smoke-referee-docket-turn.js — 玩家的令立案以后，真过一回合（推演两分·推2b 案单）
//
// 官方剧本真开局、真过回合，只有模型是桩。游戏开卷前已经照办的不叫裁判再办一遍、不再付第二回钱；
// 着落写回诏令簿，办结的不再冒出来，立了规矩的往后仍然作数；攒着的题目归成一件，看不见半截英文。
'use strict';
const assert = require('assert/strict');
const T = require('./lib-referee-turn');

let pass = 0, fail = 0;
async function test(name, fn) {
  if (process.argv[2] && !name.includes(process.argv[2])) return;
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}
const results = T.results;
const docketOf = (text) => [...text.matchAll(/^- ([A-Za-z0-9_-]+)「([^」]*)」/gm)].map((m) => [m[1], m[2]]);
const build = (c, edicts, more) => { const b = c.TM.Referee.Casebook.buildDocket(c.GM, c.P, Object.assign({ edicts }, more)); return { items: b.docket.items(), dossiers: b.dossiers, docket: b.docket }; };

(async () => {
  await test('真过一回合：游戏开卷前照办了的写明，据此报已办收得下；只记了册子的募兵不算办；着落写回诏令簿，下回只留没办完的和立了规矩的', async () => {
    const act = (n, api) => {
      const of = api.of;
      if (n === 1) return [['closeMatter', { matter: of('起用韩爌'), account: '起用之议阻于会推。', result: '未办成', report: '吏部奏：会推未协。' }],
        ['closeMatter', { matter: of('考成法'), account: '考成之法已下六科，按月稽查。', result: '已办', report: '六科奏：遵旨立簿。', lasting: '常制' }],
        ['closeMatter', { matter: of('募兵五千'), account: '兵已募足五千，发往关宁。', result: '已办' }], ['deferMatter', { matter: of('清丈'), reason: '各府册籍未齐，下期再核' }]];
      return n === 2 ? [['closeMatter', { matter: of('募兵五千'), account: '募兵之令，各处应者寥寥，军未成列。', result: '未办成', report: '兵部奏：应募者寡。' }]] : null;
    };
    const r = await T.turn(act, { order: '起用韩爌为内阁首辅；立考成法，六科按月稽查；募兵五千充关宁；清丈天下田亩' });
    assert.match(r.first, /开卷以前，游戏已经照这些令动过的账[\s\S]*清丈：.*共 \d+ 处/);
    assert.match(r.first, /兵籍·只在户口册上记了应募的人数/);
    assert.deepEqual(docketOf(r.first).slice(0, 4).map((x) => x[1].slice(0, 7)), ['政令：起用韩爌', '政令：立考成法', '政令：募兵五千', '政令：清丈天下']);
    const shut = results(r, 'closeMatter');
    assert.match(shut[0], /记作未办成/); assert.match(shut[1], /已结/); assert.match(shut[2], /募兵五千.*还没落账/); assert.match(shut[3], /记作未办成/);
    const t = r.G._edictTracker.find((e) => /考成法/.test(e.content)), row = t.outcomes[t.outcomes.length - 1];
    assert.equal(t.status, 'executing');
    assert.deepEqual([...row.clauses].map((x) => x.status), ['failed', 'completed', 'failed', 'executing']);
    assert.match(row.clauses[2].feedback, /应募者寡.*没有落实的/);
    // 下一回合的案单：办结的、没办成的不再立，留案的接着办，考成法仍列在作数的令里
    const built = build(r.c, {}), next = built.items.map((i) => i.title), pile = built.items.find((i) => /^待议的题目/.test(i.title)), listed = pile && built.dossiers[pile.id].materials.join('\n');
    assert.match(listed, /党议：推动整饬吏治[^\n]*（[^）]*、[^）]*）/, '同一样诉求的各党各阶层没归到一行：' + listed);
    assert.doesNotMatch(next.join('\n') + listed, /[A-Za-z]{4,}/, '还有英文：' + (/.{0,30}[A-Za-z]{4,}.{0,20}/.exec(next.join('\n') + listed) || [''])[0]);
    const laws = r.c.TM.Referee.Orders.standing(r.G);
    assert(next.some((x) => /续办留案.*清丈/.test(x)), '留案的没接上：' + next.slice(0, 5));
    assert(!next.some((x) => /起用韩爌|考成法|募兵五千/.test(x)), '办结的又冒出来了：' + next.filter((x) => /起用韩爌|考成法|募兵五千/.test(x)));
    assert.match(laws, /立考成法/);
  });

  await test('真过一回合：发钞、赈银游戏开卷前已经照办，据此报已办收得下，不再付第二回', async () => {
    const coin = await T.turn((n, api) => (n === 1 ? [['closeMatter', { matter: api.order, account: '宝钞一百万贯已由宝钞司发行，市面惊疑。', result: '已办', report: '户部奏：钞已颁行，商民观望。', lasting: '一次性' }]] : null), { order: '发行宝钞一百万贯' });
    assert.match(coin.first, /动过的账[\s\S]*新发 宝钞/);
    assert.match(results(coin, 'closeMatter')[0], /已结/);
    assert.doesNotMatch(coin.text, /发行宝钞[^\n]*(?:没有动|未办成)/);
    assert.equal(coin.G._edictTracker.find((e) => /宝钞/.test(e.content)).status, 'completed');

    const relief = await T.turn((n, api) => (n === 1 ? [['closeMatter', { matter: api.order, account: '内帑银十万两已解往陕西赈济，尚在途中。', result: '已办', report: '户部奏：赈银在途。' }]] : null), { order: '发内帑银十万两赈济陕西', warm: true });
    assert.match(relief.first, /动过的账[\s\S]*内帑已支银 100000 两，解往陕西/);
    assert.match(results(relief, 'closeMatter')[0], /已结/);
    assert.equal(relief.G.transferOrders.length, 1, '赈银只该解一回');
  });

  console.log('\nsmoke-referee-docket-turn: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
