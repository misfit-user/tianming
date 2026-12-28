#!/usr/bin/env node
// scripts/smoke-actor-letters-by-day.js — 演0 按日投信：信在到的那天送到；信归本人，换个场合扮他也记得（推演两分·人物线）
//
// 三部官方剧本真开局，日拍、月结、存读档都真走；只有模型的回答是桩。
// 运行：node web/scripts/smoke-actor-letters-by-day.js
'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const A = require('./lib-actor-opening');

let passed = 0;
const failures = [];
async function test(name, fn) {
  const began = Date.now();
  try { await fn(); passed++; console.log('PASS ' + name + '（' + ((Date.now() - began) / 1000).toFixed(1) + 's）'); }
  catch (e) { failures.push(name); console.log('FAIL ' + name + '\n  ' + String((e && e.stack) || e).split('\n').slice(0, 6).join('\n  ')); }
}
const alive = (c) => c.GM.chars.filter((x) => x && x.alive !== false && x.dead !== true && x.id != null && x.location);
const said = (x, words) => (x._memory || []).filter((m) => String(m.event).includes(words)).length;

const opened = {};
async function everyLetterOnItsDay(name) {
  const c = opened[name] = await A.open(name, { mode: 'strict_hist' });
  const G = c.GM, me = A.player(c);
  // 截获照现有规矩由引擎掷：数每封掷几次，一律掷成没截
  const rolls = {};
  c._ltCalcInterceptRate = (l) => { rolls[l.id] = (rolls[l.id] || 0) + 1; return 0; };
  // 远近不同的收信人，各方都有；另让两位 NPC 互相写信，和玩家的信同一套日子
  const byDays = new Map();
  alive(c).filter((x) => x !== me && !c._isSameLocation(x.location, me.location) && !x._imprisoned && !x._missing).forEach((x) => {
    const d = c.calcLetterDays(me.location, x.location, 'urgent');
    if (d <= 40 && !byDays.has(d)) byDays.set(d, x);
  });
  const to = [...byDays.values()];
  assert.ok(to.length >= 8, name + '：远近不同的收信人要够多，只有 ' + to.length);
  await A.walk(c, 25, { settle: false });              // 从月中寄起，路上要跨月结
  const sentOn = A.day(c), words = '各处近况如何，据实回我。';
  const letters = A.letter(c, to, words);
  assert.equal(letters.length, to.length);
  const npc = c.TM.CourierLetters.dispatch(G, { fromChar: to[0], toChar: to[to.length - 1], content: '前番所托之事，已有眉目。', urgency: 'urgent' }).letter;
  const due = {}, got = {};
  letters.concat(npc).forEach((l) => {
    due[l.id] = sentOn + c.calcLetterDays(l.fromLocation, l.toLocation, 'urgent');
    assert.equal(l._deliveryDay, due[l.id], '到日照舆图路程算');
  });
  await A.walk(c, 45, { settle: false, each: (d) => letters.concat(npc).forEach((l) => { if (l.status !== 'traveling' && got[l.id] == null) got[l.id] = d; }) });
  letters.concat(npc).forEach((l) => {
    assert.equal(got[l.id], due[l.id], name + '：' + l.from + '致' + l.to + '的信当日到（应 ' + due[l.id] + '，实 ' + got[l.id] + '）');
    assert.equal(rolls[l.id], 1, name + '：截获只掷一次');
  });
  to.forEach((x) => assert.equal(said(x, words), 1, name + '：' + x.name + '收信只记一次，月结不重投'));
}

/** 替这位写回信、把给他的提示词留下来 */
function pen(answers) {
  const prompts = [];
  return { prompts, call: async (p) => { prompts.push(p); return answers[Math.min(prompts.length, answers.length) - 1]; } };
}
const reply = (content) => JSON.stringify({ action: 'reply', content, urgency: 'extreme' });
const faces = (c, x, topic) => {
  const P = c.TM.Person, M = c.NpcMemorySystem;
  return {
    问对: c._wdBuildPrompt(x, x.name),
    廷议: P.brief(x, { occasion: 'tinyi', detail: 'brief', topic }),
    常朝: P.brief(x, { occasion: 'changchao', detail: 'brief', topic }),
    御前: P.brief(x, { occasion: 'yuqian', detail: 'full', topic }),
    书信: P.brief(x, { occasion: 'letter', detail: 'full', topic }),
    旧拼法: M.getMemoryContext(x.name)          // 「人物统一底子」关着时常朝、廷议、御前、独对都读这一份
  };
};

(async () => {
  for (const name of ['天启', '绍宋', '晚唐']) await test(name + '：远近各方的信都在到的那天送到，跨月结不重投，截获只掷一次', () => everyLetterOnItsDay(name));

  await test('天启：回信里许下的事，再写信、问对、上朝、读档以后，他都记得自己许过', async () => {
    const c = await A.open('天启'), x = A.who(c, '杨鹤');
    const promise = '明年三月以前，必先解银五万两赴部', opening = '臣叩首。秦地连年亢旱，仓储十不存三，民有菜色，臣日夜忧惧，不敢稍懈，已檄各府清点存粮、暂缓催科，以安人心。';
    const p = pen([reply(opening + '至于兵饷，臣可担保：' + promise + '，决不食言。'), JSON.stringify({ action: 'decline', reason: '前信已经说明' })]);
    A.letter(c, x, '卿处兵饷如何，何时可以解银？', { urgency: 'extreme' });
    await A.walk(c, 12, { call: p.call });
    assert.equal(p.prompts.length, 1);
    const own = (t) => (t.split('【本人言行】')[1] || '').split('\n\n')[0];
    assert.ok(!own(p.prompts[0]).includes('卿处兵饷如何'), '眼前这封不再当成旧信抄一遍');
    A.letter(c, x, '前信所言，卿可还记得？', { urgency: 'extreme' });
    await A.walk(c, 8, { call: p.call });
    assert.equal(p.prompts.length, 2);
    assert.ok(p.prompts[1].includes(promise), '第二封信来时，他看得见自己上一封怎么答的');
    const check = (when) => {
      const y = A.who(c, '杨鹤');
      Object.entries(faces(c, y, '兵饷')).forEach(([k, t]) => {
        assert.ok(t.includes(promise), when + '·' + k + '：记得自己许过的事');
        assert.ok(t.includes('决意不复，缘由：前信已经说明'), when + '·' + k + '：记得自己为什么没回');
        assert.ok(!/上次你说过：收/.test(t), when + '·' + k + '：别人写来的话不算他说过的');
      });
    };
    check('当时');
    await A.walk(c, 35);
    check('过了一个月结');
    await A.reload(c);
    check('读档以后');
    // 言行只归本人：同名的另一位读不到，旁人读不到
    const twin = Object.assign(JSON.parse(JSON.stringify(A.who(c, '杨鹤'))), { id: 'twin-of-yang', _memory: [], _memArchive: [], _scars: [] });
    c.GM.chars.push(twin);
    assert.equal(c.TM.OwnRecord.text(c.GM, twin), '');
    assert.ok(!c.NpcMemorySystem.getMemoryContext('崔呈秀').includes(promise));
    const mine = c.TM.OwnRecord.of(c.GM, c.GM.chars.find((q) => q.name === '杨鹤' && q.id !== 'twin-of-yang')).find((e) => e.text.includes(promise));
    assert.equal(mine.layer, 'lived');
    assert.equal(Array.from(mine.knowers, (k) => k.name).join('、'), A.player(c).name, '收信的人也知道这件事');
  });

  // 以下几条各管各的人，共用一局
  const both = await A.open('天启');
  await test('天启：同一个人同时只在想一封信，后一封等前一封想完再读，读得到前一封的答复', async () => {
    const c = both, x = A.who(c, '毛文龙');
    let release; const gate = new Promise((r) => { release = r; }), prompts = [];
    const call = async (p) => { prompts.push(p); if (prompts.length === 1) await gate; return reply(prompts.length === 1 ? '东江缺饷八月，已许诸将月内分发。' : '仍照前信所许。'); };
    A.letter(c, x, '东江军心如何？', { urgency: 'extreme' });
    A.letter(c, x, '诸将可曾领饷？', { urgency: 'urgent' });
    await A.walk(c, 20, { call, settle: false });
    assert.equal(prompts.length, 1, '头一封还没想完，不另开一个他来想第二封');
    release();
    await c.TM.CourierLetters.whenDecisionsIdle(c.GM);
    await A.walk(c, 3, { call });
    assert.equal(prompts.length, 2);
    assert.ok(prompts[1].includes('已许诸将月内分发'), '想第二封的时候，知道自己刚许了什么');
  });

  await test('天启：别人假冒他写的回信不算他说过的话', async () => {
    const c = both, x = A.who(c, '袁崇焕');
    const [l] = A.letter(c, x, '宁远守备如何？');
    await A.walk(c, 20);
    Object.assign(l, { _courierMode: 'legacy', status: 'returned', _isForged: true, reply: '臣谨奉诏，愿献宁远。' });
    assert.ok(!c.TM.OwnRecord.text(c.GM, x).includes('愿献宁远'));
    l._isForged = false; l.reply = '宁远城坚，可守。';
    assert.ok(c.TM.OwnRecord.text(c.GM, x).includes('宁远城坚，可守。'), '旧式回信写在原信上，也是他亲笔');
  });

  await test('晚唐：月结当口排进来的 NPC 互寄信，照收信人自己的所在算到日', async () => {
    const c = opened.晚唐, G = c.GM, me = A.player(c);
    const far = alive(c).filter((x) => x !== me && !c._isSameLocation(x.location, me.location));
    const pair = far.flatMap((a) => far.slice(0, 40).map((b) => [a, b])).find(([a, b]) => a !== b && a.name !== b.name &&
      Math.abs(c.calcLetterDays(a.location, b.location, 'normal') - c.calcLetterDays(a.location, me.location, 'normal')) >= 5);
    assert.ok(pair, '要有一对到彼此与到玩家处路程不同的人');
    const [a, b] = pair, before = new Set(G.letters.map((l) => l.id));
    G._pendingNpcLetters.push({ from: a.name, fromId: a.id, to: b.name, toId: b.id, content: '两镇当互为声援。', type: 'personal', urgency: 'normal' });
    c._settleLettersAndTravel();
    const l = G.letters.find((q) => !before.has(q.id));
    assert.equal(l.toId, b.id);
    assert.equal(l._travelDays, c.calcLetterDays(a.location, b.location, 'normal'));
  });

  await test('天启：远臣的奏疏按路程到，不等月结', async () => {
    const c = both, G = c.GM, x = A.who(c, '胡廷宴');
    Object.assign(c.P.ai, { key: 'stub', url: 'http://stub.invalid', model: 'stub' });
    c.callAISmart = async () => JSON.stringify([
      { from: x.name, title: '陕西巡抚', type: '民生', subtype: '题本', content: '臣谨题：陕西岁歉。' + '延安以北仓廪空虚，乞敕部议蠲。'.repeat(40) },
      { from: x.name, title: '陕西巡抚', type: '民生', subtype: '题本', content: '臣再题：陕西兵饷。' + '三边欠饷日久，乞敕部速发。'.repeat(40) }]);
    await c.genMemorialsAI(2);
    Object.assign(c.P.ai, { key: '', url: '', model: '' });
    const road = G._pendingMemorialDeliveries.filter((m) => m.from === x.name && m.status === 'in_transit');
    assert.ok(road.length >= 1, '远臣奏疏进了驿路');
    const days = c.calcLetterDays(x.location, c._ltHerePlace(), 'urgent'), wrote = A.day(c), at = {};
    assert.ok(days < 30);
    await A.walk(c, 29, { each: (d) => road.forEach((m) => { if (G.memorials.includes(m) && at[m.id] == null) at[m.id] = d; }) });
    road.forEach((m) => assert.equal(at[m.id] - wrote, days));
    // 奏疏那份名单里，他近来亲笔写过的话写在他名下
    let prompt = '';
    const wei = A.who(c, '魏忠贤');
    G.letters.push({ id: 'own-1', from: wei.name, fromId: wei.id, to: A.player(c).name, toId: A.player(c).id, content: '奴婢已许各镇秋后补发，断不拖欠。', sentTurn: 1, _sentDay: 1, _deliveryDay: 5, status: 'returned', _npcInitiated: true });
    Object.assign(c.P.ai, { key: 'stub', url: 'http://stub.invalid', model: 'stub' });
    c.callAISmart = async (p) => { prompt = p; return '[]'; };
    await c.genMemorialsAI(2);
    assert.ok(prompt.includes('断不拖欠'), '上疏的他和写信的他是同一个人');
  });

  await test('天启：推演里远方人物附书吊唁，即时制下照路程到，不当场出现', async () => {
    const c = both, G = c.GM, x = A.who(c, '毛文龙'), before = new Set(G.letters.map((l) => l.id));
    await c.TM.Endturn.AI.apply.writeBack({ input: {}, prompt: { sc: {} }, subcalls: {}, results: { sc1: {
      npc_interactions: [{ actor: x.name, target: A.player(c).name, type: 'condole', description: '东江将士闻讣举哀。' }] } },
      apply: {}, followup: {}, record: {}, meta: { errors: [], warnings: [], timing: {}, retries: {} } });
    const l = G.letters.find((q) => !before.has(q.id) && /闻讣举哀/.test(q.content));
    assert.ok(l, '来信落了');
    assert.equal(l.status, 'traveling');
    assert.equal(l.fromId, x.id);
    const due = A.day(c) + c.calcLetterDays(x.location, l.toLocation, 'normal');
    let got = null;
    await A.walk(c, due - A.day(c), { each: (d) => { if (got == null && l.status !== 'traveling') got = d; } });
    assert.equal(got, due);
  });

  await test('天启：追回的胜算按日子算，临到门口就难追', async () => {
    const c = both, here = A.player(c).location;
    while (A.day(c) % 30 > 4) await A.walk(c, 1);        // 从月初寄，寄出到追回不跨月结
    const x = alive(c).find((q) => { const d = c.calcLetterDays(here, q.location, 'normal'); return d >= 6 && d <= 20 && !q._imprisoned; });
    const [l] = A.letter(c, x, '暂缓渡海。', { urgency: 'normal' });
    const days = l._deliveryDay - A.day(c);
    await A.walk(c, days - 1);
    c._ltRecall(l.id);
    assert.ok(l._recallChance < 0.5, '只差一日，胜算 ' + l._recallChance);
    vm.runInContext('Math.random = () => 0.99', c);      // 追不上
    await A.walk(c, 3);
    assert.equal(l.status, 'delivered');
    assert.equal(c.GM.evtLog.filter((e) => /追回信使失败/.test(e.text || '')).length, 1, '只掷一次');
  });

  await test('天启：信多了收卷，刚寄出、还在路上的一封不丢', async () => {
    const c = both, G = c.GM, x = A.who(c, '祖大寿'), me = A.player(c);
    for (let i = 0; i < 205; i++) G.letters.push({ id: 'old-' + i, from: x.name, fromId: x.id, to: me.name, toId: me.id, content: '旧事 ' + i, sentTurn: 1, _sentDay: 0, _deliveryDay: 1, status: 'returned', _npcInitiated: true, _playerRead: true });
    const [fresh] = A.letter(c, x, '务必亲启。');
    const seeds = c.TM.Renli.leaves(c.P, G).filter((l) => l && l.renliSeed);
    assert.ok(seeds.length, '天启有丁役试点');
    seeds.forEach((l) => { const r = c.TM.Renli.ensureRegion ? c.TM.Renli.getRegion(G, l.regionId || l.id) || c.TM.Renli.ensureRegion(G, l) : null; if (r) { r.corveeRate = 0.9; r.fallowLand = 9e5; r.foodNeed = 100; } });
    c.TM.Renli.spawnReportedChannels(G, c.P);
    assert.ok(G.letters.some((l) => String(l.id).startsWith('renli-mi-')), '密启真来了，走到了收卷那一步');
    assert.equal(G.letters.length, 200);
    assert.ok(G.letters.includes(fresh));
  });

  console.log('\n[smoke-actor-letters-by-day] ' + passed + ' 过' + (failures.length ? '，' + failures.length + ' 败：' + failures.join('；') : ''));
  process.exit(failures.length ? 1 : 0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
