#!/usr/bin/env node
// scripts/smoke-actor-meet.js — NPC 之间的见：登门、见不见、当面的话、纪要、应承（推演两分·演4）
//
// 官方剧本真开局，钟照真的走；请求、多轮调法、解析、行动单、案单都是游戏自己的，只有接口那头的回答是夹具。
// 运行：node web/scripts/smoke-actor-meet.js
'use strict';
const assert = require('node:assert/strict');
const A = require('./lib-actor-opening');

let passed = 0;
const failures = [];
async function test(name, fn) {
  const began = Date.now();
  try { await fn(); passed++; console.log('PASS ' + name + '（' + ((Date.now() - began) / 1000).toFixed(1) + 's）'); }
  catch (e) { failures.push(name); console.log('FAIL ' + name + '\n  ' + String((e && e.stack) || e).split('\n').slice(0, 7).join('\n  ')); }
}
const quietDown = (c) => { c.P.conf.actorFloors = { 奏疏: 0, 文事: 0, 来信: 0, 求见: 0 }; c.TM.Actors.LIMITS.turnDays = 9999; delete c.GM.actors; };

(async () => {
  const c = await A.open('天启'), cui = A.who(c, '崔呈秀'), wei = A.who(c, '魏忠贤'), bi = A.who(c, '毕自严'), me = A.player(c);
  let say = {}, note = async () => '';
  const seen = A.model(c, (name, row, n) => A.block(name, say[name] ? say[name](row, n) : {}), (all) => note(all));
  quietDown(c);
  // 读档以后 GM 换了对象，人也重新找
  const G = () => c.GM, P = (x) => G().chars.find((y) => y.id === x.id), book = (x) => c.TM.OwnRecord.text(G(), P(x), { said: 12, heard: 12 }), rows = () => G().acts.rows, last = () => rows().filter((r) => r.receipt.meet).slice(-1)[0];
  const order = (x, text) => assert.equal(c.TM.ImperialOrders.create(G(), x.id, text).ok, true), run = (n) => A.go(c, n, { call: null }), cases = () => Array.from(c.TM.Matters.inspect(G(), {}).candidates.filter((x) => /^act/.test(x.key) || x.source === 'act'));
  [cui, wei, bi].forEach((x) => { x.location = me.location; delete x._travelTo; });

  await test('崔呈秀登门，魏忠贤自己定见了；纪要那一次只看得到说出口的话，写回两个人名下，应承的事进账', async () => {
    say = {
      崔呈秀: (row) => (/查内库/.test(row.user) ? { thought: '扮演想法甲', handoff: '交接甲', inner: '心里甲', acts: [{ kind: '见', to: ['魏忠贤'], said: [{ who: '魏忠贤', text: '咱家挪了三十万两' }], text: '内库的账，烦公公先让司礼监把旧册送来。', probe: '他挪没挪过内库', hide: '圣上已经起疑' }] } : {}),
      魏忠贤: (row) => (/门上报他来求见/.test(row.user) ? { thought: '扮演想法乙', handoff: '交接乙', inner: '心里乙', acts: [{ kind: '见', sub: '应见', cause: '件1', text: '旧册我叫人十日内送到部里。', probe: '是谁指使他查的', hide: '册子缺了两本' }] } : {})
    };
    note = async () => '<<<纪要\n经过：崔呈秀请司礼监送内库旧册，魏忠贤应下，说十日内送到。\n应承：\n{"who":"魏忠贤","to":"崔呈秀","what":"十日内把内库旧册送到部里","days":10,"said":"旧册我叫人十日内送到部里"}\n{"who":"路人","to":"崔呈秀","what":"不在场的不算"}\n纪要毕>>>';
    order(cui, '查内库积欠');
    await run(6);
    const row = last();
    assert.equal(row.who.name, '崔呈秀'); assert.ok(!JSON.stringify(row.said).includes('挪了三十万两'), '别人说了什么由别人自己说'); assert.equal(row.receipt.meet[0].state, '见了'); assert.deepEqual(Array.from(row.said, (s) => s.name), ['崔呈秀', '魏忠贤']);
    assert.equal(seen.minutes.length, 1);
    const all = seen.minutes[0];
    assert.match(all, /烦公公先让司礼监/); assert.match(all, /十日内送到部里/);
    ['他挪没挪过内库', '圣上已经起疑', '是谁指使他查的', '册子缺了两本', '扮演想法甲', '扮演想法乙', '交接甲', '交接乙', '心里甲', '心里乙'].forEach((x) => assert.ok(!all.includes(x), '纪要的请求里有「' + x + '」'));
    assert.match(row.minutes.text, /魏忠贤应下/); assert.equal(row.vows.length, 1); assert.equal(row.vows[0].due, row.vows[0].day + 10);
    [cui, wei].forEach((x) => { assert.match(book(x), /相见：「崔呈秀请司礼监送内库旧册/); assert.match(book(x), /十日内把内库旧册送到部里」（说好第/); });
    assert.match(book(cui), /想探：他挪没挪过内库；瞒着：圣上已经起疑/); assert.doesNotMatch(book(cui), /册子缺了两本|是谁指使/);
    assert.match(book(wei), /瞒着：册子缺了两本/); assert.doesNotMatch(book(wei), /圣上已经起疑|挪没挪过/);
    assert.doesNotMatch(book(bi), /旧册/);
  });

  await test('名额：两个人各算各的一次，整理的那一次另记；钟不为它停', async () => {
    const q = G().actors.quota;
    assert.deepEqual(Array.from(q.filter((x) => !x.scribe), (x) => x.who).sort(), [cui.id, wei.id].map(String).sort()); assert.equal(q.filter((x) => x.scribe).length, 1);
    assert.equal(c.TM.Actors.usage(G()).used, 2); assert.equal(c.TM.Actors.usage(G()).minutes, 1);
  });

  await test('裁判看得到全部，只有他一处：纪要、应承、各人心里的都在案单上，玩家不知道的标着不给玩家看', async () => {
    const it = cases().find((x) => /见魏忠贤/.test(x.title));
    assert.ok(it); it.text = JSON.stringify(it); assert.match(it.text, /纪要：崔呈秀请司礼监/); assert.match(it.text, /魏忠贤当面答应崔呈秀/); assert.match(it.text, /崔呈秀心里想探他挪没挪过内库、瞒着圣上已经起疑（只他自己知道）/); assert.equal(it.secret, true);
    assert.ok(!Object.keys(G()._npcCommitments || {}).some((n) => G()._npcCommitments[n].some((x) => /旧册/.test(x.task))), '人家之间的应承不进玩家的交办账');
  });

  await test('应承到了日子，两边各提一次；存档读回还在', async () => {
    await back();
    const due = last().vows[0].due, before = seen.length;
    say = {};
    await run(due - A.day(c)); G().actors.quota = []; await run(2);
    const got = seen.slice(before).filter((x) => /答应人的事到日子了|人家答应你的事到日子了/.test(x.user));
    assert.deepEqual(got.map((x) => x.who).sort(), ['崔呈秀', '魏忠贤'].sort());
    assert.match(got.find((x) => x.who === '魏忠贤').user, /你当面答应过崔呈秀：十日内把内库旧册送到部里/); assert.match(got.find((x) => x.who === '崔呈秀').user, /魏忠贤当面答应过你/);
    G().actors.quota = []; await run(3); assert.equal(seen.slice(before).filter((x) => /到日子了/.test(x.user)).length, 2, '只提一次');
  });
  // 真存档、真读档；接口的钥匙不进存档，读回来重新配上
  async function back() { await A.reload(c); Object.assign(c.P.ai, { key: 'smoke', url: 'https://smoke.invalid/v1', model: 'smoke-model' }); Object.assign(c.P.conf, { refereeModeEnabled: true, actorsEnabled: true, actorFloors: { 奏疏: 0, 文事: 0, 来信: 0, 求见: 0 } }); }

  const visit = (from, to, text, more) => c.TM.Acts.submit(G(), Object.assign({ who: P(from), kind: '见', to: [].concat(to).map(P), text }, more));
  const local = (x) => Array.from(c.TM.ActorModel.heard(G(), P(x), A.day(c)).local).join('\n');

  await test('明的见面当地听得到，密会听不到；不见的，来客要说的话他没听见，也没有结果可判', async () => {
    say = { 魏忠贤: () => ({ acts: [{ kind: '见', sub: '不见', cause: '件1', text: '今日身上不爽利' }] }) }; note = async () => '';
    const a = visit(bi, wei, '辽饷缺口三十万，求公公在御前说句话。', { hide: '部里其实还有存银' });
    assert.equal(a.ok, true); assert.equal(a.suspense.length, 1);
    await run(4);
    const row = rows().find((r) => r.id === a.id);
    assert.equal(row.receipt.meet[0].state, '没见'); assert.equal(row.receipt.suspense[0].state, '没见成');
    assert.match(local(cui), /毕自严过访魏忠贤/); assert.match(local(cui), /魏忠贤没有见毕自严/);
    assert.match(book(bi), /魏忠贤没有见，说：今日身上不爽利/); assert.match(book(wei), /毕自严来求见，没有见他/); assert.doesNotMatch(book(wei), /辽饷缺口三十万/);
    assert.ok(!cases().some((x) => /毕自严/.test(x.title) && /见魏忠贤/.test(x.title)));
    say = { 魏忠贤: () => ({ acts: [{ kind: '见', to: ['毕自严'], text: '这话出去不要提。' }] }) };
    const b = visit(bi, wei, '内库私底下能不能借一笔。', { secret: true }), was = seen.minutes.length;
    await run(6);
    const two = rows().find((r) => r.id === b.id);
    assert.equal(two.receipt.meet[0].state, '见了', '写「见」来客那位，就是见门上这一位'); assert.equal(two.said[1].text, '这话出去不要提。');
    assert.doesNotMatch(local(cui), /借一笔|密会/); assert.equal(two.receipt.news.length, 0);
    assert.equal(seen.minutes.length, was + 1); assert.ok(!two.minutes, '没照格式交回的不写'); assert.match(book(bi), /魏忠贤说：这话出去不要提/, '纪要没整理成，原话还在');
    await run(3); assert.equal(seen.minutes.length, was + 1, '一场见面只整理一回');
    assert.match(cases().find((x) => /密会魏忠贤/.test(x.title)).title, /有没有人察觉/);
  });

  await test('一回请了两位：等两位都答了再整理；存档时还在整理的，读回来接着整理', async () => {
    let stop = true, free = () => {}; const was = seen.minutes.length, held = new Promise((r) => { free = r; });
    say = { 魏忠贤: () => ({ acts: [{ kind: '见', sub: '应见', text: '我没有话说。' }] }), 崔呈秀: () => ({ acts: [{ kind: '见', sub: '应见', text: '我听毕尚书的。' }] }) };
    note = async () => { if (stop) await held; return '<<<纪要\n经过：三人议辽饷，没有说定。\n应承：\n无\n纪要毕>>>'; };
    G().actors.quota = []; const a = visit(bi, [wei, cui], '今日只议辽饷一件。');
    for (let i = 0; i < 12 && seen.minutes.length === was; i++) { const r = await c.TM.Clock.stepDay(c.GM, { silent: true, enforceMaxInterval: false }); if (r.reason === 'decision-pending') i--; await A.delay(40); }
    assert.equal(seen.minutes.length, was + 1); assert.match(seen.minutes[was], /我没有话说/); assert.match(seen.minutes[was], /我听毕尚书的/);
    const day = A.day(c); await c.TM.Clock.stepDay(c.GM, { silent: true, enforceMaxInterval: false }); assert.equal(A.day(c), day + 1, '整理着的时候钟照走');
    stop = false; free(); await back();
    await run(2);
    assert.match(rows().find((r) => r.id === a.id).minutes.text, /三人议辽饷/); [bi, wei, cui].forEach((x) => assert.match(book(x), /三人议辽饷，没有说定/));
  });

  await test('两位里只答了一位：先不整理，等满十日照答了的整理；整理那一次一直不回来，钟照走，原话还在', async () => {
    G().actors.quota = []; G().actors.people[cui.id].inbox = []; const was = seen.minutes.length;
    say = { 魏忠贤: () => ({ acts: [{ kind: '见', sub: '应见', text: '这事我只听着。' }] }) }; note = () => new Promise(() => {});
    const a = visit(bi, [wei, cui], '再议辽饷。'), step = async (n) => { for (let i = 0; i < n; i++) { const r = await c.TM.Clock.stepDay(c.GM, { silent: true, enforceMaxInterval: false }); if (r.reason === 'decision-pending' && !c.GM.actors.flights.some((f) => f.scribe && !f.reply && c.TM.Actors.LIMITS.easy + f.day <= A.day(c))) i--; else assert.equal(r.ok, true, '钟停住了：' + r.reason); await A.delay(30); } };
    for (let i = 0; i < 9 && rows().find((r) => r.id === a.id).receipt.meet[0].state !== '见了'; i++) await step(1);
    assert.equal(rows().find((r) => r.id === a.id).receipt.meet[0].state, '见了'); await step(4); await A.delay(800); assert.equal(seen.minutes.length, was, '还有一位没答'); await step(8); assert.equal(seen.minutes.length, was + 1);
    assert.doesNotMatch(seen.minutes[was], /崔呈秀/); await step(10);
    const row = rows().find((r) => r.id === a.id);
    assert.ok(!row.minutes); assert.match(book(bi), /魏忠贤说：这事我只听着/); assert.ok(!G().actors.flights.some((f) => f.scribe));
  });

  await test('正想着的时候过了月结：他的主意、整理中的纪要都不作废，回来照样算数', async () => {
    say = {}; note = async () => ''; G().actors.quota = []; G().actors.people = {};
    while (Math.floor(A.day(c)) % 30 !== 23) await run(1);
    let free = () => {}, sent = 0; const held = new Promise((r) => { free = r; }), was = seen.minutes.length;
    say = { 魏忠贤: () => ({ acts: [{ kind: '见', sub: '应见', text: '月底再算。' }] }) };
    note = async () => { sent = G().turn; await held; return '<<<纪要\n经过：说好月底再算。\n应承：\n纪要毕>>>'; };
    const a = visit(bi, wei, '账几时算？'), at = G().turn;
    for (let i = 0; i < 20 && (G().turn === at || seen.minutes.length === was); i++) { await c.TM.Clock.stepDay(c.GM, { silent: true, enforceMaxInterval: false }); await A.delay(30); }
    assert.equal(G().turn, at + 1); assert.equal(seen.minutes.length, was + 1); assert.equal(sent, at, '月结以前发出去的'); free(); await c.TM.Actors.whenIdle(G()); await run(1);
    assert.match(rows().find((r) => r.id === a.id).minutes.text, /月底再算/);
  });

  await test('裁判先判了的，门上那位就不等了；应承没到日子的单子不收走', async () => {
    say = {}; note = async () => ''; G().actors.quota = [];
    const a = visit(bi, wei, '明日再来。'), row = () => rows().find((r) => r.id === a.id);
    assert.ok(c.TM.Acts.atDoor(G(), a.id, wei)); c.TM.Acts.judged(G(), [{ status: 'closed', keys: ['act:' + a.id + '#1'], account: '没有谈成' }]);
    assert.equal(c.TM.Acts.atDoor(G(), a.id, wei), null); assert.match(c.TM.Acts.submit(G(), { who: P(wei), kind: '见', sub: '应见', cause: a.id, text: '请进' }).whyNot, /没有等他见/);
    row().day -= 80; row().vows = [{ who: { id: bi.id, name: bi.name }, to: { id: wei.id, name: wei.name }, what: '明年送来', day: A.day(c) - 80, due: A.day(c) + 2 }];
    c.TM.Acts.tidy(G()); assert.ok(row(), '日子还没到'); row().vows[0].due = A.day(c) - 1; c.TM.Acts.tidy(G()); assert.ok(!row());
  });

  await test('求见玩家的进「待见」名单，不归裁判判；玩家召见了就算见着，没召见的他自己知道', async () => {
    say = {};
    const q = () => Array.from(G()._pendingAudiences || []).filter((x) => x.name === '毕自严');
    G()._pendingAudiences = [];
    const a = visit(bi, me, '臣有辽饷一事面陈。');
    assert.equal(a.ok, true); assert.equal(a.suspense.length, 0); assert.equal(q().length, 1); assert.match(q()[0].reason, /辽饷一事面陈/); assert.match(book(bi), /还没说见不见/);
    G()._pendingAudiences = []; assert.match(book(bi), /没有召见/);
    const b = visit(bi, me, '臣再请面陈。');
    c.TM.Acts.byPlayer(G(), { kind: '见', sub: '问对', to: [{ id: bi.id, name: bi.name }] }, { call: 'wendui:smoke', did: [{ what: '见了面' }], filed: '问对' });
    assert.equal(rows().find((r) => r.id === b.id).receipt.meet[0].state, '见了'); await run(1); assert.ok(!seen.minutes.some((x) => /臣再请面陈/.test(x)), '玩家当面的话在纪事里，不另整理');
  });

  await test('留了「来见：不见」的常例，没模型时照它办；没留的不替他定', async () => {
    c.P.ai.key = ''; G().actors.quota = [];
    assert.equal(c.TM.ActorMind.addStanding(G(), P(cui), { on: '来见', do: '不见', why: '风声紧' }).ok, true); assert.equal(c.TM.ActorMind.addStanding(G(), P(cui), { on: '来见', do: '见', why: '好客' }).ok, false);
    const a = visit(bi, cui, '来坐坐。'), b = visit(bi, wei, '来坐坐。');
    await run(2);
    assert.equal(rows().find((r) => r.id === a.id).receipt.meet[0].state, '没见'); assert.equal(rows().find((r) => r.id === b.id).receipt.meet[0].state, '候见');
  });

  console.log('\n[smoke-actor-meet] ' + passed + ' 过' + (failures.length ? '，没过：' + failures.join('、') : ''));
  process.exit(failures.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
