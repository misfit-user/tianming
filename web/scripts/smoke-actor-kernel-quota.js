#!/usr/bin/env node
// scripts/smoke-actor-kernel-quota.js — 演2 演员内核：名额、来处、保底、赋予人格、附身、存读档（推演两分·人物线）
//
// 官方剧本真开局，钟照真的走；信、行动单、时间线、关系账、存读档都是游戏自己的，只有想事情的那一步是桩。
// 运行：node web/scripts/smoke-actor-kernel-quota.js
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
const P = (c, ch) => (c.GM.actors && c.GM.actors.people[ch.id]) || {};
const rows = (c, ch, kind) => (c.GM.acts ? c.GM.acts.rows : []).filter((r) => r.who.id === ch.id && (!kind || r.kind === kind));
const kinds = (f) => Array.from(f.items, (i) => i.kind).join('、');
const gate = () => { let open; const p = new Promise((r) => { open = r; }); return { p, open }; };
/** 把例行、保底都关掉，只看冲着人来的 */
const quietDown = (c) => { c.P.conf.actorFloors = { 奏疏: 0, 文事: 0, 来信: 0, 求见: 0 }; c.TM.Actors.LIMITS.turnDays = 9999; c.GM.actors = undefined; delete c.GM.actors; };

(async () => {
  await test('名额：30 日 24 次封顶；同一对人三轮后转本地；一人一日至多想一回', async () => {
    const d = await A.open('天启'), D = d.GM, seen = [];
    A.actors(d, async (g, ch, f) => { seen.push([A.day(d), ch.name, f.items.length]); return A.plain(); });
    quietDown(d);
    const pool = D.chars.filter((x) => x.alive !== false && !x.isPlayer && x.officialTitle && x.id && D.chars.filter((y) => y.name === x.name).length === 1).slice(0, 40);
    pool.filter((x) => x.name !== '杨鹤').forEach((x) => d.TM.CourierLetters.dispatch(D, { fromChar: A.who(d, '杨鹤'), toChar: x, content: '各陈所见。', letterType: 'personal', urgency: 'extreme' }));
    await A.go(d, 25);
    assert.equal(d.TM.Actors.usage(D).used, 24); assert.equal(seen.length, 24);
    const by = {};
    seen.forEach(([day, who]) => { const k = day + who; assert.ok(!by[k], who + '一日想了两回'); by[k] = 1; });
    const landed = D.letters.filter((l) => l.content === '各陈所见。' && l.status === 'delivered');
    assert.ok(landed.length > 24 && landed.every((l) => l._replyLetterId || l._replyDeclined || l._heldUntilDay != null), '没排上名额的也都有应法');
    // 同一对人
    const e = await A.open('天启'), hits = [], zhou = A.who(e, '胡廷宴');
    A.actors(e, async (g, ch) => { hits.push([A.day(e), ch.name]); return A.plain(); });
    quietDown(e);
    const hong = A.who(e, '洪承畴'), ask = (text) => e.TM.CourierLetters.dispatch(e.GM, { fromChar: hong, toChar: zhou, content: text, letterType: 'personal', urgency: 'extreme' }).letter;
    for (let i = 0; i < 5; i++) { const l = ask('第' + i + '问。'); await A.go(e, l._deliveryDay - A.day(e) + 1); }
    assert.equal(hits.filter((h) => h[1] === '胡廷宴').length, 3);
    // 玩家写来的不算在这三轮里：写几封，他想几回。末一封不等它上路就想，也一样
    hits.length = 0;
    for (let i = 0; i < 4; i++) { const l = A.letter(e, zhou, '朕第' + i + '问。', { urgency: 'extreme' })[0]; await A.go(e, l._deliveryDay - A.day(e) + 1); }
    assert.equal(hits.filter((h) => h[1] === '胡廷宴').length, 4);
    e.TM.Actors.LIMITS.early = -1; const late = A.letter(e, zhou, '朕再问。', { urgency: 'extreme' })[0]; await A.go(e, late._deliveryDay - A.day(e) + 1);
    assert.equal(hits.filter((h) => h[1] === '胡廷宴').length, 5);
  });

  await test('别的来处：送来的礼、当面派的差事、来见、升贬迁地、落到他身上的账，各收一次；说好几日后办的到那天才办', async () => {
    const d = await A.open('天启'), D = d.GM, got = [], Acts = d.TM.Acts;
    A.actors(d, async (g, ch, f) => { got.push([ch.name, kinds(f), Array.from(f.items, (i) => i.text).join('／')]); return A.plain(ch.name === '魏忠贤' ? { acts: [{ kind: '自由', text: '清查厂库', after: 6 }] } : {}); });
    quietDown(d);
    const wei = A.who(d, '魏忠贤'), cui = A.who(d, '崔呈秀'), wang = A.who(d, '王承恩');
    await A.go(d, 1);
    const near = D.chars.filter((x) => x.location === cui.location && x !== cui && x.alive !== false && !x.isPlayer && x.resources && x.resources.privateWealth && x.resources.privateWealth.money > 100)[0];
    const gift = Acts.submit(D, { who: near, kind: '动', sub: 'gift_present', to: cui, amounts: { money: 50 }, text: '薄礼' });
    assert.equal(gift.ok, true, gift.whyNot);
    assert.equal(d.TM.ImperialOrders.create(D, wei.id, '查清内库积欠，限十日回报', { deadline: '十日' }).ok, true);
    Acts.submit(D, { who: cui, kind: '见', to: wang, text: '崔呈秀说内廷要变天' });
    d.TM.Timeline.schedule(D, { kind: 'due', afterDays: 1, title: '王承恩调守陵寝', basis: [{ type: 'char_alive', charId: wang.id }], visibility: 'public' });
    await A.go(d, 1);
    const of = (n) => got.filter((g) => g[0] === n).map((g) => g[1]).join('；');
    assert.equal(of('崔呈秀'), '馈赠'); assert.match(of('魏忠贤'), /^奉命$/); assert.match(of('王承恩'), /来见/); assert.match(of('王承恩'), /眼前/);
    cui.officialTitle = '南京守备'; cui.location = '南京';
    await A.go(d, 1);
    assert.match(got.filter((g) => g[0] === '崔呈秀').slice(-1)[0][2], /改任南京守备.*到了南京/);
    assert.equal(rows(d, wei, '自由').length, 0, '说好六日后，眼下还没办');
    await A.go(d, 5);
    assert.equal(rows(d, wei, '自由').length, 1); assert.equal(rows(d, wei, '自由')[0].day, 8);
    const before = got.length;
    await A.go(d, 3); assert.equal(got.length, before, '同一条账只收一次');
    await A.go(d, 40); assert.ok(got.some((g) => g[0] === '魏忠贤' && g[1] === '到期'), '差事到限再提一次');
    // 问不成他的时候，礼收不收不替他定；他留了常例的照常例
    d.TM.Actors.setThinker(null); near.location = wei.location;
    const g2 = Acts.submit(D, { who: near, kind: '动', sub: 'gift_present', to: wei, amounts: { money: 20 }, text: '再敬' }), state = () => Acts.get(D, g2.id).receipt.give.state;
    await A.go(d, 1); assert.equal(state(), '待收');
    d.TM.ActorMind.addStanding(D, wei, { on: '馈赠', do: '收', why: '来者不拒' }); await A.go(d, 1); assert.equal(state(), '愿收');
  });

  await test('保底：过了三分之二还不够才叫，至多叫玩家设的那几次；设成零不叫；名额满了也叫，记超出', async () => {
    const run = async (floors, fill) => {
      const d = await A.open('天启'), seen = [];
      A.actors(d, async (g, ch, f) => { seen.push([A.day(d), ch.name, kinds(f), f.items[0].want]); return A.plain({ acts: f.items[0].want ? [{ kind: '文', sub: '奏疏', title: '陈时政', to: A.player(d).name, text: '臣谨题：……' }] : [] }); });
      quietDown(d);
      d.P.conf.actorFloors = floors;
      if (fill) await A.go(d, 1), d.GM.actors.quota = Array.from({ length: 24 }, () => ({ day: 10, who: 'x', from: [], ring: '远' }));
      await A.go(d, 29);
      return { d, seen };
    };
    const two = await run({ 奏疏: 2, 文事: 0, 来信: 0, 求见: 0 });
    two.seen = two.seen.filter((s) => !/拟议/.test(s[2]));       // 疏到御前，首席要拟一句（演5a），那是另一件事
    assert.deepEqual(two.seen.map((s) => s[2]), ['保底', '保底']); assert.ok(two.seen.every((s) => s[0] >= 20 && s[3] === '奏疏'));
    assert.notEqual(two.seen[0][1], two.seen[1][1]); assert.equal(two.d.TM.Actors.usage(two.d.GM).over, 0);
    assert.equal(two.d.GM.memorials.filter((m) => m.title === '陈时政').length + (two.d.GM._pendingMemorialDeliveries || []).filter((m) => m.title === '陈时政').length, 2, '真递上来了');
    assert.equal((await run({ 奏疏: 0, 文事: 0, 来信: 0, 求见: 0 })).seen.length, 0);
    const full = await run({ 奏疏: 1, 文事: 0, 来信: 0, 求见: 0 }, true);
    assert.equal(full.seen.length, 1); assert.equal(full.d.TM.Actors.usage(full.d.GM).over, 1);
  });

  await test('赋予人格：至多六人，每十日想一次，不占名额；附身时停，死了了结', async () => {
    const d = await A.open('天启'), D = d.GM, seen = [], X = d.TM.Actors, who = A.who(d, '徐光启');
    A.actors(d, async (g, ch, f) => { seen.push([A.day(d), ch.name, kinds(f)]); return A.plain(); });
    quietDown(d);
    assert.equal(X.ensoul(D, who).ok, true); assert.match(X.ensoul(D, who).why, /已经赋予/);
    await A.go(d, 21);
    assert.deepEqual(seen.map((s) => s[1] + s[2]), ['徐光启例行', '徐光启例行', '徐光启例行']); assert.equal(seen[1][0] - seen[0][0], 10);
    assert.equal(X.usage(D).used, 0); assert.equal(X.usage(D).souls, 3);
    d.TM.Clock.pause();
    assert.equal(d.TM.Player.possess(who.id).ok, true);
    await A.go(d, 12); assert.equal(seen.length, 3, '附身时由玩家拿主意');
    d.TM.Player.possess(A.who(d, '朱由检').id);
    await A.go(d, 1); assert.equal(seen.length, 4);
    who.alive = false; await A.go(d, 1); assert.equal(D.ensouled.length, 0);
    const five = D.chars.filter((x) => x.alive !== false && !x.isPlayer && x.id && x !== who).slice(0, 7);
    assert.deepEqual(Array.from(five, (x) => X.ensoul(D, x).ok), [true, true, true, true, true, true, false]);
  });

  await test('附身离开：代码照玩家办过的事写一份交接，不调模型；手上正想着的作废；开关关着一处不写', async () => {
    const d = await A.open('天启'), D = d.GM, who = A.who(d, '胡廷宴'), g = gate(), origin = A.player(d);
    let calls = 0;
    A.actors(d, async (x, ch) => { if (ch === who) calls++; await g.p; return A.plain({ handoff: '不该落' }); });
    quietDown(d);
    const l = A.letter(d, who, '延安饥否？')[0];
    while (!calls) await A.go(d, 1, { wait: false });
    d.TM.Clock.pause();
    d.TM.Player.possess(who.id);
    assert.equal(D.actors.flights.filter((f) => f.who === who.id).length, 0);
    await A.go(d, l._deliveryDay - A.day(d) + 4, { wait: false });
    A.letter(d, A.who(d, '杨鹤'), '秦中饥，兄速助我粮三千石。');
    d.TM.Clock.pause(); d.TM.Player.possess(origin.id);
    const h = P(d, who).handoff;
    assert.equal(h.by, '附身'); assert.match(h.text, /致杨鹤书「秦中饥/); assert.ok(h.text.length <= 400);
    g.open(); await d.TM.Actors.whenIdle(D); await A.go(d, 1);
    assert.notEqual(P(d, who).handoff.text, '不该落'); assert.equal(calls, 1);
    d.P.conf.actorsEnabled = false; delete D.actors;
    d.TM.Player.possess(who.id); d.TM.Player.possess(origin.id); assert.equal(D.actors, undefined);
  });

  await test('存读档：在途的重发，落的日子和账都和不存一样；月结回滚也不丢', async () => {
    const play = async (cut) => {
      const d = await A.open('天启'), D = () => d.GM;
      const good = async (g, ch, f) => A.plain({ acts: [{ kind: '书', to: A.player(d).name, text: ch.name + '答：' + f.items.length }], handoff: ch.name + f.day }), hang = gate();
      A.actors(d, cut ? async () => { await hang.p; return A.plain({ handoff: '旧局的回答，不该落' }); } : good);
      quietDown(d);
      const names = ['胡廷宴', '毕自严', '孙承宗'];
      names.forEach((n) => A.letter(d, A.who(d, n), '问' + n));
      for (let i = 0; i < 20; i++) {
        await A.go(d, 1, { wait: !cut });
        if (cut && D().actors && D().actors.flights.length) {
          d.TM.Actors.setThinker(good);
          await A.reload(d);
          assert.ok(D().actors.flights.length, '在途的跟着存档走');
          d.TM.Actors.launch(D(), { call: async () => '' });     // 真的局里读了档进来就重发
          hang.open(); await d.TM.Actors.whenIdle(D());
          cut = false;
        }
      }
      assert.equal(cut, false);
      return names.map((n) => { const ch = A.who(d, n); return [n, P(d, ch).landed, P(d, ch).handoff && P(d, ch).handoff.text, rows(d, ch, '书').map((r) => r.day + r.text).join()]; });
    };
    const straight = await play(false), cut = await play(true);
    assert.deepEqual(cut, straight); assert.ok(straight.every((r) => r[1] != null), JSON.stringify(straight));
    const d = await A.open('天启'), g = gate(), who = A.who(d, '徐光启');
    A.actors(d, async (x, ch) => { await g.p; return A.plain({ handoff: '还在' }); });
    quietDown(d);
    d.GM.actors = undefined; delete d.GM.actors; d.TM.Actors.ensoul(d.GM, who);
    await A.go(d, 1, { wait: false });
    assert.equal(d.GM.actors.flights.length, 1);
    await assert.rejects(d.TM.Clock.runMonthlySettlement(d.GM, { silent: true, _faultInjector: (at) => { if (at === 'after-head') { g.open(); throw new Error('月结炸了'); } } }), /月结炸了/);
    await d.TM.Actors.whenIdle(d.GM); await A.go(d, 5);
    assert.equal(P(d, A.who(d, '徐光启')).handoff.text, '还在');
  });

  await test('别处不再替他拿主意：单封回信、每回合批量决策、各方主事人回合间的决策、替人编的心路都让开；裁判开卷前少问谁，照账说得出', async () => {
    const d = await A.open('天启'), D = d.GM, X = d.TM.Actors, hou = A.who(d, '皇太极');
    let single = 0, batch = 0;
    const slow = gate();                                   // 毕自严想得慢：信到了他手里、主意还没落，正是旧路会插手的时候
    A.actors(d, async (g, ch) => { if (ch.name === '毕自严') await slow.p; return A.plain(); });
    d.P.ai.key = 'k'; d.callAI = async () => { batch++; return '[]'; };
    hou._npcMajorDecisionPending = true;
    const r = await d.executeNpcBehaviors({ idle: true });
    assert.equal(r.skipped, 'actors'); assert.equal(batch, 0);
    A.letter(d, A.who(d, '毕自严'), '辽饷几何？');
    const call = async () => { single++; return '{"action":"decline","reason":"x"}'; };
    await A.go(d, 8, { wait: false, call });
    assert.ok(D.letters.some((l) => l.to === '毕自严' && l.status === 'delivered' && l._courierPhase === 'delivered_awaiting_decision' && l._heldUntilDay == null), '信到了，还没应');
    assert.equal(single, 0);
    slow.open(); await A.go(d, 6, { call });
    assert.equal(single, 0);
    const t = X.taken(D);
    assert.equal(t.people, true); assert.equal(t.sides['后金'], true, '皇太极自己动过了'); assert.ok(!t.sides['葡萄牙·澳门']);
    // 裁判开卷前替各方和各人想的那一次：动过的势力、玩家这一方的人都不再问；关了照旧两次都问
    const asked = async () => { const got = []; await d.TM.Referee.Movers.ask(D, { orders: '', call: async (q) => { got.push(q.messages[0].text); return { ok: true, text: '[]' }; } }); return got; };
    const lean = await asked(); assert.equal(lean.length, 1); assert.ok(!lean[0].includes('■ 后金')); assert.match(lean[0], /■ 朝鲜/);
    d.P.conf.actorsEnabled = false; const full = await asked(); d.P.conf.actorsEnabled = true;
    assert.equal(full.length, 2); assert.ok(full.some((t) => t.includes('■ 后金'))); assert.ok(full.some((t) => t.includes('■ 魏忠贤')));
    // 月结里替敌国决断边事的那一次：自己动过的那一国不再替他决
    const border = async () => { const got = [], was = d.callAI; d.P.ai.url = 'https://smoke.invalid/v1'; d.callAI = async (q) => { got.push(q); return '{"moves":[]}'; }; await d.TM.BorderInvasion.tickAI(D); d.callAI = was; return got.join(''); };
    assert.ok(!(await border()).includes('【后金】')); d.P.conf.actorsEnabled = false; assert.ok((await border()).includes('【后金】')); d.P.conf.actorsEnabled = true;
    // 回合之间替各方主事人拿主意的、替十几个人编心路的（还改人的心思），也让开；关了照旧。约书也由他自己答（演5c）
    const pol = d.TM.PoliticalActions, jin = D.facs.find((f) => f.name === '后金');
    const asks = () => [pol.askable(jin).length > 0, d.CharArcs.shouldAdvance()];
    assert.deepEqual(asks(), [false, false]); d.P.conf.actorsEnabled = false; assert.deepEqual(asks(), [true, true]); d.P.conf.actorsEnabled = true;
    assert.equal((await d.TM.FactionNpcLlmDecision.decideFor({ id: jin.id }, { source: 'in-turn', turn: D.turn })).reason, 'representative_unresolved');
    const han = D.facs.find((f) => f.name === '朝鲜'), king = pol.principals(han)[0], bind = pol.bind(han, king.actor.id, { actingPositionId: king.assignment.pos.id });
    const sent = d.TM.FactionDiplomacy.recordProposals(han, [{ toFactionId: jin.id, type: 'deal', terms: '互市马匹，各守边界', actingPositionId: king.assignment.pos.id }], D.turn, { binding: bind });
    assert.equal(sent.recorded, 1, JSON.stringify(sent)); D.turn += 2; d.TM.FactionDiplomacy.advance();
    assert.equal(pol.askable(jin).length, 0, '约书送到了，也不另请'); assert.equal(d.TM.FactionDiplomacy.awaiting().length, 1); D.turn -= 2;
    D.clock.lastInferenceDay = A.day(d) + 1; assert.equal(X.taken(D).sides['后金'], undefined, '上次推演以前动的不算');
  });

  console.log('\n[smoke-actor-kernel-quota] ' + passed + ' 过' + (failures.length ? '，' + failures.length + ' 没过：' + failures.join('；') : ''));
  process.exit(failures.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
