#!/usr/bin/env node
// scripts/smoke-referee-docket-orders.js — 玩家的令怎么立案（推演两分·推2b 案单）
//
// 官方剧本真开局。一栏里写几道令立几件；说反话的并成一件标撞车、不相干的不并；攒着的题目和没批的奏疏不挤占案单；
// 批了的奏疏是令。真过一回合的那几样（游戏已经照办的、着落写回诏令簿）在 smoke-referee-docket-turn.js。
'use strict';
const assert = require('assert/strict');
const O = require('./lib-referee-opening');

let pass = 0, fail = 0;
async function test(name, fn) {
  if (process.argv[2] && !name.includes(process.argv[2])) return;
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}
const orderRows = (c, edicts) => { const S = c.TM.Referee.Orders; return S.clash(c.GM, S.rows(c.GM, edicts, {})); };
const build = (c, edicts, more) => { const b = c.TM.Referee.Casebook.buildDocket(c.GM, c.P, Object.assign({ edicts }, more)); return { items: b.docket.items(), dossiers: b.dossiers, docket: b.docket }; };

(async () => {
  const c = await O.open('天启'), g = c.GM, split = (t) => [...c.TM.Referee.Orders.split(g, t)];

  await test('拆令：分号、分行、编号、整句各起一道；接着说的、列几条的、引着的、说理的都跟着原来那道', async () => {
    const same = [
      ['罢魏忠贤东厂之任；起用韩爌为内阁首辅；发内帑银十万两赈济陕西', ['罢魏忠贤东厂之任', '起用韩爌为内阁首辅', '发内帑银十万两赈济陕西']],
      ['罢魏忠贤东厂之任，起用韩爌为内阁首辅，发内帑银十万两赈济陕西', ['罢魏忠贤东厂之任', '起用韩爌为内阁首辅', '发内帑银十万两赈济陕西']],
      ['一、罢矿税。\n二、起用韩爌。', ['罢矿税。', '起用韩爌。']],
      ['今颁诸事如下：1. 罢矿税 2. 起用韩爌', ['罢矿税', '起用韩爌']],
      ['把魏忠贤的东厂职务免了。让韩爌回来当首辅。另外给关宁军补发饷银20万两', ['把魏忠贤的东厂职务免了。', '让韩爌回来当首辅。', '另外给关宁军补发饷银20万两']],
      ['韩爌为内阁首辅。兵部调延绥兵三千赴陕西。', ['韩爌为内阁首辅。', '兵部调延绥兵三千赴陕西。']]
    ];
    same.forEach(([text, want]) => assert.deepEqual(split(text), want, text));
    ['着户部发太仓银二十万两，遣御史一员往陕西赈济，务使实惠及民。毋得克扣，违者论斩。钦此。', '命孙承宗督师蓟辽，调川兵五千随行。其粮饷由户部支给。', '停辽饷，发内帑银五十万两补之。',
      '整顿京营：一、汰老弱；二、补军饷；三、练火器。', '宣旨：“罢矿税；开海禁。”着内阁拟旨。', '发银100,000两赈陕西，毋得侵吞', '严禁私铸；违者论斩；所获钱料解京', '谕各边谨守汛地'].forEach((t) => assert.equal(split(t).length, 1, '拆碎了：' + JSON.stringify(split(t))));
    const decree = split('奉天承运皇帝诏曰：朕嗣位以来，夙夜忧勤。陕西大旱，民不聊生。着户部发内帑银十万两赈济陕西，务须实惠。又命孙承宗督师蓟辽，整饬边备。魏忠贤罪恶昭彰，着革去东厂提督，发凤阳安置。布告天下，咸使闻知。');
    assert.equal(decree.length, 3, JSON.stringify(decree));
    assert.match(decree[0], /^奉天承运.*务须实惠/); assert.match(decree[2], /^魏忠贤罪恶昭彰.*咸使闻知/);
  });

  await test('撞车：一用一罢、一座给两人、一加一减、一和一打、一禁一开，并成一件写明顶在哪；不相干的各是各的', async () => {
    const clash = [['起用韩爌为内阁首辅；罢韩爌，令其归乡', '韩爌'], ['起用韩爌为内阁首辅；起用孙承宗为内阁首辅', '内阁首辅'], ['加派辽饷三厘；停征辽饷', '辽饷'], ['停三大殿工程；加紧修建三大殿', '大殿'],
      ['与后金议和；命孙承宗出兵征讨后金', '后金'], ['募兵五千；裁兵三千', '兵额'], ['诛魏忠贤；赦免魏忠贤，发凤阳安置', '魏忠贤'], ['严禁商民出海；开海通商，准商民出海', '出海']];
    clash.forEach(([text, on]) => {
      const { items, dossiers } = build(c, { political: text }), hit = items.filter((i) => /^【撞车】/.test(i.title));
      assert.equal(hit.length, 1, text); assert.equal(hit[0].orders.length, 2, text); assert.match(hit[0].title, / ↔ /);
      assert.match(dossiers[hit[0].id].materials.join('\n'), new RegExp('两道令顶着.*' + on), text);
    });
    ['罢魏忠贤东厂之任；发内帑银十万两赈济陕西', '罢韩爌礼部之任；起用韩爌为内阁首辅', '减免陕西田赋；加征江南商税', '发内帑银十万两赈济陕西；发太仓银二十万两补关宁欠饷', '罢矿税；立考成法，按月稽查'].forEach((text) => {
      const rows = orderRows(c, { political: text });
      assert.equal(rows.length, 2, text); assert(!rows.some((r) => r.collision), '不该算撞车：' + text);
    });
    // 分在两栏里写的也认；同一道令写在两栏里只立一件
    assert.equal(build(c, { political: '停征辽饷', economic: '加派辽饷三厘' }).items.filter((i) => /撞车/.test(i.title)).length, 1);
    assert.equal(orderRows(c, { political: '罢矿税', decree: '罢矿税。' }).length, 1);
  });

  await test('上回没办完的旧令：新令跟它顶着，并到一件、照新令办；同一栏里另下的新令不跟它混作一件', async () => {
    const old = [{ id: 'm1', title: '经济：加派辽饷三厘', publicTitle: '经济：加派辽饷三厘', known: true, hasHiddenSource: false, reason: '各省未回奏', keys: ['order:economic'], orders: ['加派辽饷三厘'], materials: ['【诏令原文·经济】加派辽饷三厘'], publicMaterials: ['【诏令原文·经济】加派辽饷三厘'], secretClassified: true }];
    const hit = build(c, { economic: '停征辽饷' }, { previousDeferred: old }), one = hit.items.filter((i) => /辽饷/.test(i.title));
    assert.equal(one.length, 1); assert.match(one[0].title, /^【撞车】.*加派辽饷.* ↔ .*停征辽饷|^【撞车】.*停征辽饷.* ↔ .*加派辽饷/);
    assert.match(hit.dossiers[one[0].id].materials.join('\n'), /照这回的新令办，旧令就此停下/);
    const apart = build(c, { economic: '开仓赈济陕西' }, { previousDeferred: old }).items.filter((i) => i.kind === 'order' || i.kind === 'carry');
    assert.equal(apart.length, 2, '同一栏的新令被并进了上回的旧令');
  });

  await test('几道令合起来要的钱比库里多：各件里都提醒一句；够的不提', async () => {
    const said = (text) => { const { items, dossiers } = build(c, { political: text }); return items.filter((i) => i.orders.length).map((i) => /【钱粮不够】/.test(dossiers[i.id].materials.join('\n'))); };
    assert.deepEqual([...said('发内帑银八百万两补九边欠饷；发太仓银九百万两修河')], [true, true]);
    assert.deepEqual([...said('发内帑银十万两赈济陕西；发太仓银二十万两修河')], [false, false]);
  });

  await test('批了的奏疏是令：准的、批示的各一件，批语里写明的拨款没落不许报已办；驳回、留中的归一件', async () => {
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
      assert.match(d.close('已照批发银。', '已办').said, /拨银 50000 两/);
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
