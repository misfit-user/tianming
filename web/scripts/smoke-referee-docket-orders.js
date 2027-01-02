#!/usr/bin/env node
// scripts/smoke-referee-docket-orders.js — 玩家的令怎么立案（推演两分·推2b 案单）
//
// 官方剧本真开局。一道来源立一件，原文原样交给裁判：不拆、不认、不标撞车、不算钱够不够；攒着的题目和没批的奏疏不挤占案单；
// 批了的奏疏是令。真过一回合的那几样（着落写回诏令簿）在 smoke-referee-docket-turn.js。
'use strict';
const assert = require('assert/strict');
const O = require('./lib-referee-opening');

let pass = 0, fail = 0;
async function test(name, fn) {
  if (process.argv[2] && !name.includes(process.argv[2])) return;
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}
const orderRows = (c, edicts) => { return c.TM.Referee.Orders.rows(c.GM, edicts, {}); };
const build = (c, edicts, more) => { const b = c.TM.Referee.Casebook.buildDocket(c.GM, c.P, Object.assign({ edicts }, more)); return { items: b.docket.items(), dossiers: b.dossiers, docket: b.docket }; };

(async () => {
  const c = await O.open('天启'), g = c.GM;

  await test('一栏一件：分号、分行、编号、互相顶着的都原样留在一件里，程序不拆、不标、不提醒；同一道写在两栏里各有来处，字一样的只立一件', async () => {
    ['罢魏忠贤东厂之任；起用韩爌为内阁首辅；发内帑银十万两赈济陕西', '一、罢矿税。\n二、起用韩爌。', '起用韩爌为内阁首辅；罢韩爌，令其归乡', '加派辽饷三厘；停征辽饷', '发内帑银八百万两补九边欠饷；发太仓银九百万两修河',
      '奉天承运皇帝诏曰：陕西大旱，着户部发内帑银十万两赈济。又命孙承宗督师蓟辽。魏忠贤着革去东厂提督。布告天下，咸使闻知。'].forEach((text) => {
      const { items, dossiers } = build(c, { political: text }), mine = items.filter((i) => i.orders.length);
      assert.equal(mine.length, 1, text); assert.deepEqual([...mine[0].orders], [text]); assert.match(mine[0].title, /^政令：/);
      assert.deepEqual([...dossiers[mine[0].id].materials], ['【诏令原文·政令】' + text]);
      assert(!items.some((i) => /撞车/.test(i.title + i.from)));
    });
    assert.equal(orderRows(c, { political: '停征辽饷', economic: '加派辽饷三厘' }).length, 2);
    assert.equal(orderRows(c, { political: '罢矿税', decree: '罢矿税' }).length, 1);
  });

  await test('一栏里拼着几道颁行的诏书：照诏令簿的编号各立一件；编号记在件上，信走到哪了照编号查', async () => {
    const book = g._edictTracker, letters = g.letters, a = '发内帑银十万两赈济陕西', b = '命孙承宗督师蓟辽；整饬边备';
    try {
      g._edictTracker = [{ id: 'e1', content: a, turn: g.turn, category: '诏书' }, { id: 'e2', content: b, turn: g.turn, category: '诏书', _letterIds: ['lt1'] }, { id: 'e0', content: '旧诏', turn: g.turn - 1, status: 'completed' }];
      g.letters = [{ id: 'lt1', to: '孙承宗', toLocation: '高阳', status: 'traveling', _deliveryDay: 9 }];
      const { items, dossiers } = build(c, { decree: a + '\n' + b }), mine = items.filter((i) => i.orders.length);
      assert.deepEqual([...mine].map((i) => [i.orders[0], i.edicts[0]]), [[a, 'e1'], [b, 'e2']]);
      assert.match(dossiers[mine[1].id].materials.join('\n'), /【还在路上】给孙承宗（高阳）/);
      // 拼不严的不硬拆：整栏一件
      assert.equal(build(c, { decree: a + '\n' + b + '\n另谕各边' }).items.filter((i) => i.orders.length && i.id === 'm1').length, 1);
      assert.equal(orderRows(c, { decree: a + '\n' + b + '\n另谕各边' }).length, 1);
    } finally { g._edictTracker = book; g.letters = letters; }
  });

  await test('上回没办完的旧令：同一栏里另下的新令不跟它混作一件；顶不顶由裁判看两件的原文', async () => {
    const old = [{ id: 'm1', title: '经济：加派辽饷三厘', publicTitle: '经济：加派辽饷三厘', known: true, hasHiddenSource: false, reason: '各省未回奏', keys: ['order:economic'], orders: ['加派辽饷三厘'], materials: ['【诏令原文·经济】加派辽饷三厘'], publicMaterials: ['【诏令原文·经济】加派辽饷三厘'], landed: ['辽饷加派·税率由 0.009 改为 0.012'], secretClassified: true }];
    const { items, dossiers } = build(c, { economic: '停征辽饷' }, { previousDeferred: old }), mine = items.filter((i) => i.orders.length);
    assert.deepEqual([...mine].map((i) => i.title), ['经济：停征辽饷', '续办留案：经济：加派辽饷三厘']);
    assert.match(dossiers[mine[1].id].materials.join('\n'), /上回已经落了的账，别再落一遍[\s\S]*0\.009 改为 0\.012/);
  });

  await test('批了的奏疏是令：准的、批示的各一件，原文和批语都在卷里；驳回、留中的归一件', async () => {
    const mems = g.memorials.slice(), kept = g._approvedMemorials;
    try {
      const paper = (n, status, reply) => ({ id: 'pz' + n, from: '崔呈秀', title: '请发赈款疏' + n, content: '陕西饥民嗷嗷，乞发帑金。' + n, status: 'pending', turn: g.turn, _want: [status, reply] });
      g.memorials = [paper(1, 'annotated', '着户部发内帑银五万两赈济陕西'), paper(2, 'approved', ''), paper(3, 'rejected', '不准'), paper(4, 'pending_review', '再议'), paper(5, '', '')];
      g.memorials.forEach((m) => { if (m._want[0] && m._want[0] !== 'pending_review') c._stageMemorialDecision(m, m._want[0], m._want[1]); else if (m._want[0]) Object.assign(m, { status: 'pending_review', reply: m._want[1] }); });
      const { items, dossiers } = build(c, {}), mine = items.filter((i) => /^批答/.test(i.title));
      assert.deepEqual([...mine].map((i) => i.title.slice(0, 5)), ['批答·批示', '批答·准奏', '批答·驳回']);
      assert.equal(mine[0].orders[0], '着户部发内帑银五万两赈济陕西');
      assert.match(dossiers[mine[0].id].materials.join('\n'), /陕西饥民嗷嗷/);
      assert.match(dossiers[mine[2].id].materials.join('\n'), /驳回 .*不准[\s\S]*留中 .*再议/);
      assert.equal(items.filter((i) => /请发赈款疏5/.test(i.title)).length, 1, '没批的那道还在案头');
      const d = O.desk(c, mine[0].orders);
      assert.match(d.close('已照批发银。', '已办').said, /记「已办」。\n令的原文：着户部发内帑银五万两赈济陕西\n这件名下一笔账都没有落/);
    } finally { g.memorials = mems; g._approvedMemorials = kept; }
  });

  for (const [name, order] of [['天启', '罢魏忠贤东厂之任'], ['绍宋', '命各路整军'], ['晚唐', '谕诸道各守疆界']]) await test('案单干净：' + name + '开局，栏名是中文，没有半截英文，攒着的题目和奏疏各归一件', async () => {
    const w = name === '天启' ? c : await O.open(name), { items, dossiers } = build(w, { political: order }), text = items.map((i) => i.title + '\n' + dossiers[i.id].materials.join('\n')).join('\n');
    assert.equal(items.find((i) => i.kind === 'order').title, '政令：' + order);
    assert.doesNotMatch(items.map((i) => i.title).join('\n'), /[A-Za-z]{3,}/);
    assert.doesNotMatch(text, /clean administ|relieve local|military wage/);
    for (const word of ['党议', '民情·', '清议']) assert(items.filter((i) => i.title.startsWith(word)).length <= 1, word + '还一道一件');
    assert(items.length <= 24, name + '案单还有 ' + items.length + ' 件');
  });

  console.log('\nsmoke-referee-docket-orders: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
