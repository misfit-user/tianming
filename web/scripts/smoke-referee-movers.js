#!/usr/bin/env node
// scripts/smoke-referee-movers.js — 各方的动议（推演两分·推2b：人物和势力的主动举动接回来）
//
// 天启真开局。裁判开卷前先问各方势力、各人这一段自己要做什么：看问的时候给了什么（别的势力一家不漏、远处听不见刚下的令）、
// 回来的怎么核、怎么立案、写给玩家的信怎么寄、没问到怎么办、断了续办不再问。末了真过一回合：动议进案单、裁判判了落账、别的势力每月照收照支。
'use strict';
const assert = require('assert/strict');
const { open } = require('./lib-referee-opening');
const T = require('./lib-referee-turn');

let pass = 0, fail = 0;
const only = process.argv[2];
async function test(name, fn) {
  if (only && !name.includes(only)) return;
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}
const said = (rows) => ({ ok: true, usage: { input: 5, output: 5 }, text: '```json\n' + JSON.stringify(rows) + '\n```' });
const isSides = (conv) => /各方势力的主事人/.test(conv.system);
const SIDES = [
  { who: '后金', do: '遣阿敏率两千骑到义州催朝鲜输米', aim: '补冬粮', why: '江都盟后米未到', to: '朝鲜', open: true },
  { who: '皇太极', do: '密令范文程写信招降祖大寿部将', aim: '乱关宁', why: '关宁欠饷', to: '明朝廷', open: false },
  { who: '察哈尔', do: '遣使到宣府向明朝廷求互市', aim: '换茶布', why: '缺冬储', to: '明朝廷', open: true },
  { who: '不存在的国', do: '起兵', open: true }, { who: '明朝廷', do: '替玩家拿主意', open: true }
];
const PEOPLE = [
  { who: '魏忠贤', do: '夜里让人把东厂旧档搬出宫', aim: '灭迹', why: '新帝召见杨涟旧属', open: false },
  { who: '韩爌', do: '在蒲州家中写信约旧僚一同复出', aim: '等起复', open: true },
  { who: '朱由检', do: '替玩家拿主意', open: true }, { who: '张三丰', do: '云游', open: true },
  { who: '胡廷宴', do: '上疏报陕西饥荒', to: '玩家', words: '臣陕西巡抚胡廷宴谨奏：延安、庆阳连岁大旱，民掘草根而食，恳请陛下发帑赈济，迟则恐生他变。', open: true }
];
const answer = (conv) => said(isSides(conv) ? SIDES : PEOPLE);

(async () => {
  const c = await open('天启'), M = c.TM.Referee.Movers, G = c.GM;
  let got;

  await test('问的时候：别的势力一家不漏、各写各的处境；玩家刚下的令只给各人、标着驿程，不给各方势力', async () => {
    const asked = [];
    got = await M.ask(G, { orders: '着胡廷宴开仓赈饥；传谕韩爌入京', call: async (conv, opt) => { assert.equal(opt.id, 'referee-movers'); asked.push(conv); return answer(conv); } });
    assert.equal(asked.length, 2);
    const sides = asked.find(isSides).messages[0].text, people = asked.find((x) => !isSides(x)).messages[0].text;
    const others = G.facs.filter((f) => f.name !== '明朝廷');
    others.forEach((f) => assert(sides.includes('■ ' + f.name), f.name + ' 没问到'));
    assert(!sides.includes('■ 明朝廷')); assert.doesNotMatch(sides, /开仓赈饥/);
    assert.match(sides, /■ 后金（沈阳）｜主事 皇太极.*｜兵 .*｜图谋 .*｜眼下要紧 .*｜往来 .*对明朝廷：/);
    assert.match(people, /开仓赈饥/); assert.match(people, /■ 胡廷宴.*离玩家 \d+ 日驿程/); assert.match(people, /■ 韩爌/); assert.match(people, /■ 魏忠贤/); assert.match(people, /【别的在世的人，也可以动】.*钱谦益/);
    assert.doesNotMatch(people, /■ 朱由检/);
  });

  await test('回来的核过再收：写主事人的名字也认；没有的人和方、玩家自己、替玩家拿的主意都不收', async () => {
    assert.deepEqual([...got.rows].map((r) => r.who), ['后金', '后金', '察哈尔', '魏忠贤', '韩爌', '胡廷宴']);
    assert.equal(got.rows[1].by, '皇太极'); assert.equal(got.rows[1].open, false); assert.equal(got.error, '');
  });

  await test('立案：一方一人一件，碰着玩家又是明面上的才算玩家知道；写给玩家的寄出去、不立案；多的并成一件不丢', async () => {
    const rows = JSON.parse(JSON.stringify(got.rows)), before = JSON.stringify([G._pendingNpcLetters || [], G.letters || [], (G._npcActionLedger || []).length]);
    assert.equal(M.post(G, rows), 1); assert.match(rows[5].posted, /上路|递上/);
    assert.notEqual(JSON.stringify([G._pendingNpcLetters || [], G.letters || [], (G._npcActionLedger || []).length]), before);
    const items = [...M.items(G, rows)];
    assert.deepEqual(items.map((x) => [x.title.split('：')[0], x.known]), [['后金', false], ['察哈尔', true], ['魏忠贤', false], ['韩爌', true]]);
    assert.equal(items[0].materials.length, 2); assert.match(items[0].materials[1], /【后金·皇太极·暗】密令范文程/);
    const many = G.facs.filter((f) => f.name !== '明朝廷').slice(0, 12).map((f) => ({ kind: 'sides', who: f.name, faction: f.name, what: '练兵', open: true, to: '' }));
    const filed = [...M.items(G, many)];
    assert.equal(filed.length, 9); assert.match(filed[8].title, /其余几方的举动（4 方）/); assert.equal(filed.reduce((n, x) => n + x.materials.length, 0), 12);
  });

  await test('记下着落，下回接着给他看：成了没成照案单，没了的先问', async () => {
    const rows = JSON.parse(JSON.stringify(got.rows.slice(0, 4))), items = [...M.items(G, rows)], d = c.TM.Referee.Docket.create(items.map((x, i) => Object.assign({ id: 'm' + (i + 1) }, x)));
    d.activate('m1'); d.close('m1', { account: '朝鲜只输米三千石', report: '' }); d.activate('m2'); d.fail('m2', '宣府不纳其使', {});
    M.remember(G, rows, d); G.turn++;
    const asked = []; await M.ask(G, { orders: '', call: async (conv) => { asked.push(conv.messages[0].text); return said([]); } });
    const all = asked.join('\n');
    assert.match(all, /■ 后金.*上回（第 1 期）密令范文程写信招降祖大寿部将，了了：朝鲜只输米三千石/); assert.match(all, /■ 察哈尔.*没成：宣府不纳其使/); assert.match(all, /■ 魏忠贤.*还没有了/);
    G.turn--; delete G._refereeMoves;
  });

  await test('断了续办：动议跟着推演日志存，续的时候不再问，案单和先前一模一样', async () => {
    const R = c.TM.Referee, store = R.Journal.memoryStore(), mark = { fingerprint: 'f'.repeat(64), world: 'w' }, first = []; let asked = 0, round = 0;
    const call = (die) => async (conv, opt) => {
      if (opt.id === 'referee-movers') { asked++; return answer(conv); }
      first.push(conv.messages[0].text); if (++round > 1 || die) return { ok: false, error: { message: '断线', status: 401 } };
      return { ok: true, stop: 'tool_use', usage: { input: 10, output: 5, context: 10 }, assistant: { role: 'assistant', text: '查。', toolCalls: [{ id: 't1', name: 'openMatter', input: { matter: 'm1' } }] } };
    };
    const go = (more, die) => R.Harness.run({ input: { edicts: { 政: '谕各边谨守汛地' } }, results: {}, meta: {} }, Object.assign({ call: call(die), skipPoliticalAdvance: true, onPause: async () => 'keep-journal' }, more));
    await assert.rejects(go({ journal: Object.assign({ store }, mark) }));
    const row = await R.Journal.find(store, mark);
    assert.equal(asked, 2); assert(row, '日志没存下'); assert.equal(row.given.moves.length, 6);
    await assert.rejects(go({ journal: Object.assign({ store }, mark), resume: row }, true));
    assert.equal(asked, 2, '续办又问了一遍');
    const docket = (t) => t.slice(t.indexOf('【玩家本期所下之令')); // 这里没有退回开局前的世界，大势里会多一条寄信的近闻，只比令和案单
    assert.equal(docket(first[first.length - 1]), docket(first[0]));
  });

  await test('真过一回合：动议进案单，裁判判了落账；别的势力每月照收照支，两回合之间各人的行动照排；着落进了存档', async () => {
    let opened = false, money0, queued;
    const run = await T.turn((n, { said: s }) => n === 1 ? [['closeMatter', { matter: ids(s).order, account: '已谕各边谨守。', result: '已办' }]] : null, { order: '谕各边谨守汛地',
      movers: answer, before: (g) => { money0 = Object.fromEntries(g.GM.facs.map((f) => [f.name, f.treasury && f.treasury.money])); const old = g._enqueuePostTurnJob; g._enqueuePostTurnJob = function(k) { if (k === 'npc_behavior') queued = true; return old.apply(this, arguments); }; } });
    function ids(s) { opened = opened || s.length > 0; return { order: 'm1' }; }
    assert.equal(run.movers.length, 2);
    assert.match(run.first, /动 .*后金：遣阿敏率两千骑|后金：遣阿敏率两千骑/); assert.match(run.first, /魏忠贤：夜里让人/); assert.doesNotMatch(run.first, /【各方动议】/);
    const kept = run.G._refereeMoves; assert.equal(kept.length, 6); assert(kept.every((r) => r.turn === 1 && r.outcome));
    const moved = run.G.facs.filter((f) => f.name !== '明朝廷' && f.treasury && f.treasury.money !== money0[f.name]);
    assert(moved.length >= 10, '别的势力的库一动不动：' + moved.length); assert(queued, '各人两回合之间的行动没排');
    assert(run.G.facs.every((f) => !(f.npcEdicts || []).some((e) => e.turn >= 2)), '按模板掷骰子的诏令还在下');
  });

  await test('没问到：照常开卷，请裁判代各方拟，不挡推演', async () => {
    const run = await T.turn(() => null, { order: '谕各边谨守汛地' });
    assert.match(run.first, /【各方动议】这回各方势力没有回音；各人没有回音.*由你照他们各自的处境代拟/); assert.deepEqual([...run.G._refereeMoves], []);
  });

  console.log('\nsmoke-referee-movers: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
