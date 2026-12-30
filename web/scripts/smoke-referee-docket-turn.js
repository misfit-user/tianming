#!/usr/bin/env node
// scripts/smoke-referee-docket-turn.js — 玩家的令立案以后，真过一回合（推演两分·推2b 案单）
//
// 官方剧本真开局、真过回合，只有模型是桩。令是一件，裁判逐项交代；说办了没落账的程序照记、照实告诉它，收工前再提一回；
// 着落写回诏令簿，办结的不再冒出来，立了规矩的往后仍然作数，还在办的下回接着问；攒着的题目归成一件，看不见半截英文。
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
  const ORDER2 = '起复孙承宗，赴关整饬边备';
  const ORDER = '起用韩爌为内阁首辅；立考成法，六科按月稽查；募兵五千充关宁；清丈天下田亩';
  await test('真过一回合：一道令四样事，裁判逐项交代；说办了没落账的照实告诉它，改口照后一次的记；着落写回诏令簿，下回只留还在办的和立了规矩的', async () => {
    const terms = (levy) => [{ order: '起用韩爌为内阁首辅', result: '未办成', report: '吏部奏：会推未协。' }, { order: '立考成法，六科按月稽查', result: '已办', report: '六科奏：遵旨立簿。', lasting: '常制' },
      { order: '募兵五千充关宁', result: levy, report: levy === '已办' ? '' : '兵部奏：应募者寡。' }, { order: '清丈天下田亩', result: '还在办', report: '各府册籍未齐。' }];
    const act = (n, api) => (n <= 2 ? [['closeMatter', { matter: api.order, account: '四样各有着落。', result: '部分落实', terms: terms(n === 1 ? '已办' : '未办成'), lasting: '一次性' }]] : null);
    const r = await T.turn(act, { order: ORDER });
    assert.deepEqual(docketOf(r.first).filter((x) => /^政令/.test(x[1])).map((x) => x[1]), ['政令：' + ORDER.slice(0, 36) + (ORDER.length > 36 ? '…' : '')]);
    assert.doesNotMatch(r.first, /动过的账|钱粮不够|撞车/);
    const shut = results(r, 'closeMatter');
    assert.match(shut[0], /已结，记「部分落实」/); assert.match(shut[0], /3\. 〔已办〕募兵五千充关宁 —— 名下没有回执/); assert.match(shut[0], /这件名下一笔账都没有落/); assert.match(shut[1], /照这回说的改记/);
    const t = r.G._edictTracker.find((e) => /考成法/.test(e.content)), row = t.outcomes[t.outcomes.length - 1];
    assert.equal(t.status, 'executing');
    assert.deepEqual([...row.clauses].map((x) => [x.content, x.status]), [['起用韩爌为内阁首辅', 'failed'], ['立考成法，六科按月稽查', 'completed'], ['募兵五千充关宁', 'failed'], ['清丈天下田亩', 'executing']]);
    assert.match(r.text, /只办成一部分，没有落实的：起用韩爌为内阁首辅、募兵五千充关宁，还在办的：清丈天下田亩/);
    // 下一回合的案单：这道令还有没办完的，接着立，上回各项的着落都带着；考成法列在作数的令里
    const built = build(r.c, {}), next = built.items.map((i) => i.title), pile = built.items.find((i) => /^待议的题目/.test(i.title)), listed = pile ? built.dossiers[pile.id].materials.join('\n') : '';
    assert.doesNotMatch(next.join('\n') + listed, /[A-Za-z]{4,}/, '还有英文：' + (/.{0,30}[A-Za-z]{4,}.{0,20}/.exec(next.join('\n') + listed) || [''])[0]);
    const again = built.items.filter((i) => i.orders.length); assert.equal(again.length, 1, next.join('|')); assert.match(again[0].title, /^旧令未了：/);
    assert.match(built.dossiers[again[0].id].materials.join('\n'), /上回各项：[\s\S]*未办成[\s\S]*起用韩爌[\s\S]*还在办[\s\S]*清丈天下田亩/);
    assert.match(r.c.TM.Referee.Orders.standing(r.G), /立考成法/);
    if (process.env.SHOW) console.log(listed, r.c.TM.Referee.Orders.standing(r.G));
  });

  await test('真过一回合：记了已办、名下没有一笔账，收工前提一回；裁判说就是这样，照它的结论收工，不替它改', async () => {
    const r = await T.turn((n, api) => (n === 1 ? [['closeMatter', { matter: api.order, account: '宝钞一百万贯已由宝钞司发行，市面惊疑。', result: '已办', report: '户部奏：钞已颁行，商民观望。', lasting: '一次性' }]] : null), { order: '发行宝钞一百万贯' });
    assert.equal(r.nudges.length, 1); assert.match(r.nudges[0], /名下却一笔账都没有落：\n· m\d+「政令：发行宝钞一百万贯」〔已办〕/);
    assert.equal(r.G._edictTracker.find((e) => /宝钞/.test(e.content)).status, 'completed');
    assert.doesNotMatch(r.text, /未办成|没有办全/);
  });

  await test('旨发给外地的人：发给谁由裁判定，走驿信、到了才知道；字句只能是玩家的原文；身边的人不发信，同一道不发两回', async () => {
    const r = await T.turn((n, api) => (n === 1 ? [['message', { layer: 'edict', seeds: ['孙承宗', '黄立极'], matter: api.order }], ['message', { layer: 'edict', seeds: ['孙承宗'], text: '着即斩袁崇焕', matter: api.order }], ['message', { layer: 'edict', seeds: ['查无此人'], matter: api.order }]]
      : n === 2 ? [['message', { layer: 'edict', seeds: ['孙承宗'], text: '赴关整饬边备', matter: api.order }], ['closeMatter', { matter: api.order, account: '旨已发往高阳，人未到任。', result: '部分落实', terms: [{ order: ORDER2, result: '还在办' }] }]] : null), { order: ORDER2 });
    const said = results(r, 'message'), mine = r.G.letters.filter((l) => l.to === '孙承宗' && l._autoFromEdict), et = r.G._edictTracker.find((e) => e.content === ORDER2);
    assert.match(said[0], /已落.*旨已发出，送往 孙承宗（.+，路上约 \d+ 日）。黄立极就在身边，当面领旨/); assert.match(said[1], /未落.*只能照抄这道令的原文/); assert.match(said[2], /未落.*发给谁认不出/); assert.match(said[3], /未变.*早先已发过：孙承宗/);
    assert.equal(mine.length, 1); assert.deepEqual([mine[0]._edictId, [...et._letterIds]], [et.id, [mine[0].id]]); assert.match(mine[0].content, /起复孙承宗/); assert(mine[0]._deliveryDay > mine[0]._sentDay);
  });

  console.log('\nsmoke-referee-docket-turn: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
