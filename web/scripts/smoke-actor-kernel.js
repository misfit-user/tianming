#!/usr/bin/env node
// scripts/smoke-actor-kernel.js — 演2 演员内核：东西到了谁手里，那几天谁自己拿主意（推演两分·人物线）
//
// 官方剧本真开局，钟照真的走；信、行动单、时间线、关系账、存读档都是游戏自己的，只有想事情的那一步是桩。
// 运行：node web/scripts/smoke-actor-kernel.js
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
  await test('开关关着：日拍、存档、回信、批量决策都照旧，一处不碰', async () => {
    const c = await A.open('天启'), G = c.GM, seen = [];
    c.TM.Actors.setThinker(async () => { seen.push(1); return A.plain(); });
    c.P.conf.refereeModeEnabled = true;
    A.letter(c, A.who(c, '毕自严'), '辽饷几何，据实以闻。');
    let asked = 0;
    await A.walk(c, 12, { call: async () => { asked++; return '{"action":"decline","reason":"事忙"}'; } });
    assert.equal(seen.length, 0); assert.equal(G.actors, undefined); assert.equal(asked, 1, '回信还走原来那一次');
    c.P.conf.actorsEnabled = true; c.P.conf.refereeModeEnabled = false;
    assert.equal(c.TM.Actors.on(G), false, '不在裁判模式也不跑');
    assert.deepEqual(JSON.parse(JSON.stringify(c.TM.Actors.taken(G))), { people: false, sides: {} });
  });

  const c = await A.open('天启'), G = c.GM, hu = A.who(c, '胡廷宴'), me = A.player(c), yang = A.who(c, '杨鹤');
  let think = async () => A.plain();
  const asked = [];
  A.actors(c, (g, ch, f) => { asked.push({ day: A.day(c), who: ch.name, f }); return think(ch, f); });
  quietDown(c);

  await test('一封信当日到、趁路上先想，到的那天就落：回信寄出、有悬念的进案、心里的都记下', async () => {
    const [l] = A.letter(c, hu, '延安饥，着开西安仓赈之。');
    const due = l._deliveryDay, id = l.id;
    think = async (ch, f) => A.plain({
      acts: [{ kind: '书', to: me.name, text: '臣遵旨，已檄延安府开仓。' }, { kind: '自由', text: '檄延安府开仓赈饥，先济老弱' }],
      toward: [{ who: '杨鹤', dir: 1, deg: '中', why: '荐过我' }], standing: [{ on: '信', from: '杨鹤', do: '不回', days: 30, why: '避嫌' }],
      note: '奉旨赈延安', inner: '怕担干系', handoff: '等延安府回文，十日后再催', thought: '他胆怯，凡事先求无过'
    });
    let landed = null;
    await A.go(c, due + 1, { each: (d) => { if (landed == null && P(c, hu).landed != null) landed = d; } });
    assert.equal(asked.length, 1); assert.equal(asked[0].who, '胡廷宴');
    assert.ok(asked[0].day < due && asked[0].day >= due - 3, '没到就先想：第 ' + asked[0].day + ' 日起算，第 ' + due + ' 日到');
    assert.equal(P(c, hu).landed, due, '到的那天落');
    const reply = rows(c, hu, '书')[0], free = rows(c, hu, '自由')[0];
    assert.equal(reply.cause, 'letter:' + id); assert.equal(G.letters.find((x) => x.id === id)._replyLetterId, reply.receipt.did[0].ref.slice(7));
    assert.equal(reply.by, '模型'); assert.equal(c.TM.Acts.pending(G).filter((p) => p.act.id === free.id).length, 1, '办成怎样留给裁判');
    assert.equal(P(c, hu).handoff.text, '等延安府回文，十日后再催'); assert.equal(P(c, hu).standing.length, 1);
    assert.ok(hu._eventOpinions.some((o) => o.fromId === yang.id && o.value > 0 && o.reason === '荐过我'));
    const row = G.actors.log[0];
    assert.equal(row.inner, '怕担干系'); assert.ok(Array.from(row.rows).every((r) => r.ok), JSON.stringify(row.rows));
    assert.equal(G.actors.flights.length, 0);
  });

  await test('换个场合扮他，心里的打算也在；别人的提示词、替几个人执笔的名单里查不到', async () => {
    const own = c.TM.OwnRecord.text(G, hu), brief = c.TM.Person.brief(hu, { occasion: 'wendui', detail: 'full' });
    for (const t of [own, brief]) { assert.ok(t.includes('等延安府回文'), t.slice(0, 200)); assert.ok(t.includes('杨鹤的信一概不回')); assert.ok(t.includes('怕担干系')); }
    assert.ok(!c.TM.OwnRecord.line(G, hu, { said: 9 }).includes('等延安府回文'));
    assert.ok(!c.TM.OwnRecord.line(G, hu, { said: 9 }).includes('怕担干系'));
    for (const other of [yang, A.who(c, '魏忠贤'), A.who(c, '杨所修')]) assert.ok(!/等延安府回文|怕担干系|他胆怯/.test(c.TM.Person.brief(other, { occasion: 'wendui', detail: 'full' })));
    assert.ok(!own.includes('他胆怯'), '扮演想法是扮他的人的，不当成他自己的念头');
    // 后来又说过写过几十件，旧念头挤出去了，打算还带着
    c.TM.OwnRecord.register('smoke-later', (g, ch) => ch !== hu ? [] : Array.from({ length: 60 }, (_, i) => ({ ref: 'later' + i, day: A.day(c), mine: true, head: '说', text: '闲话' + i })));
    const later = c.TM.OwnRecord.text(G, hu);
    c.TM.OwnRecord.register('smoke-later', () => []);
    assert.ok(!later.includes('怕担干系')); assert.ok(later.includes('等延安府回文'), later.slice(0, 300));
  });

  await test('留了常例的照常例应，不占名额；过了期的不用', async () => {
    const n = c.TM.Actors.usage(G).used;
    c.TM.Actors.setThinker(null);
    const r = c.TM.CourierLetters.dispatch(G, { fromChar: yang, toChar: hu, content: '秦中事如何，望示一二。', letterType: 'personal', urgency: 'urgent' });
    await A.go(c, r.letter._deliveryDay - A.day(c));
    assert.equal(r.letter._replyDeclined, true); assert.equal(r.letter._replyDeclinedReason, '避嫌');
    assert.equal(c.TM.Actors.usage(G).used, n);
    P(c, hu).standing[0].until = A.day(c);
    assert.equal(c.TM.ActorMind.standing(G, hu, { kind: '信', from: { name: '杨鹤' } }), null);
    assert.match(c.TM.ActorMind.addStanding(G, hu, { on: '信', from: '杨鹤', do: '骂', why: '烦' }).why, /应法只有/);
    assert.equal(c.TM.ActorMind.addStanding(G, hu, { on: '信', from: '杨鹤', do: '不回' }).why, '缺缘由');
  });

  await test('没密钥、没名额的本地判断：当场照例应，同一件事重放一样；交情变了应法跟着变', async () => {
    const L = c.TM.NPC.LocalAI, item = (ref, kind) => ({ kind: kind || '信', ref, day: 5, from: { id: yang.id, name: yang.name } });
    const run = () => Array.from({ length: 40 }, (_, i) => L.respond(hu, item('letter:x' + i), { from: yang }).how).join();
    const before = run();
    assert.equal(run(), before, '不掷骰');
    const was = hu._eventOpinions.slice();
    const refused = (s) => s.split(',').filter((x) => x === '不回').length;
    for (let i = 0; i < 9; i++) c.TM.ActorMind.toward(G, hu, { who: '杨鹤', dir: -1, deg: '极', why: '他参我' }, 'bad' + i);
    assert.ok(refused(run()) > refused(before) + 10, refused(before) + ' → ' + refused(run()));
    hu._eventOpinions = was;
    // 上官交办：照办的留给裁判判成不成，回一道呈文
    const boss = A.letter(c, hu, '着速报延安灾情。', { letterType: 'formal_edict' })[0];
    await A.go(c, boss._deliveryDay - A.day(c));
    const did = rows(c, hu).filter((x) => x.by === '本地判断' && x.cause === 'letter:' + boss.id);
    assert.ok(did.length || boss._heldUntilDay > 0, '有着落');
    if (did.length) assert.ok(boss._replyLetterId, '回了呈文');
  });

  await test('同时只有一个他在想：第二件等他想完；想的当口同一个人又来信，回去连新的一起想', async () => {
    const bi = A.who(c, '毕自严'), wei = A.who(c, '魏忠贤'), g1 = gate(), g2 = gate(), seen = [];
    let n = 0;
    c.TM.Actors.setThinker(async (g, ch, f) => { if (ch !== bi) return A.plain(); seen.push(f); n++; await (n === 1 ? g1.p : n === 2 ? g2.p : null); return A.plain({ acts: [{ kind: '书', to: '崔呈秀', text: '来书俱悉。' }], handoff: '第' + n + '回' }); });
    const send = (from, text) => c.TM.CourierLetters.dispatch(G, { fromChar: from, toChar: bi, content: text, letterType: 'personal', urgency: 'extreme' }).letter;
    const cui = A.who(c, '崔呈秀'), first = send(cui, '借一步说话');
    while (!seen.length) await A.go(c, 1, { wait: false });
    const second = send(wei, '厂里有件事托你'), third = send(cui, '前书所言作罢');
    await A.go(c, 1, { wait: false });
    assert.equal(seen.length, 1, '他还在想第一封，别的都等着');
    assert.equal(P(c, bi).flight, seen[0].id);
    while (second.status !== 'delivered' || third.status !== 'delivered') if (await A.go(c, 1, { wait: false }) === 0) break;
    g1.open(); await c.TM.Actors.whenIdle(G);
    g2.open();
    await A.go(c, 6);
    assert.ok(seen.length >= 2);
    const again = seen[1];
    assert.ok(Array.from(again.items).some((i) => i.ref === 'letter:' + first.id && i.again), '头一封还回来重想：' + kinds(again));
    assert.ok(Array.from(again.items).some((i) => i.ref === 'letter:' + third.id));
    assert.equal(rows(c, bi, '书').filter((r) => r.by === '模型').length, seen.length - 1, '作废的那一份一样也没落');
    assert.equal(P(c, bi).handoff.text, '第' + seen.length + '回');
  });

  await test('钟等他：回答没来，最晚收到后三日停在那天；来了接着走', async () => {
    const wu = A.who(c, '孙承宗'), g = gate(), seen = [];
    c.TM.Actors.setThinker(async (x, ch, f) => { if (ch !== wu) return A.plain(); seen.push(f); await g.p; return A.plain({ handoff: '想好了' }); });
    A.letter(c, wu, '辽事如何，先生为我言之。');
    while (!seen.length) await A.go(c, 1, { wait: false });
    const f = G.actors.flights.find((y) => y.who === wu.id), stop = f.from + 3;
    let walked = 0;
    while (await A.go(c, 1, { wait: false })) assert.ok(++walked < 12, '钟没停下来等他');
    assert.equal(A.day(c), stop, '停在收到后第三日');
    assert.equal(c.TM.Clock.getState(G).waitingForDecision !== undefined, true);
    g.open(); await c.TM.Actors.whenIdle(G);
    await A.go(c, 1);
    assert.equal(P(c, wu).landed, stop); assert.equal(P(c, wu).handoff.text, '想好了');
  });

  await test('想的当口丢了官、信被截走、调用失败：该重想的重想，该算了的算了，不进裁判的回案', async () => {
    const sun = A.who(c, '毛文龙'), seen = [], review = () => Array.from(c.TM.Timeline.listPendingReview(G)).filter((r) => /拿主意/.test(r.title)).length;
    let hang = gate();
    c.TM.Actors.setThinker(async (x, ch, f) => { seen.push([ch.name, f]); await hang.p; return A.plain({ handoff: '再想过了' }); });
    const l = A.letter(c, sun, '着速报海防。', { letterType: 'formal_edict' })[0];
    while (!seen.length) await A.go(c, 1, { wait: false });
    await A.go(c, l._deliveryDay - A.day(c), { wait: false });
    const title = sun.officialTitle;
    if (title) {
      sun.officialTitle = ''; sun.position = '';
      hang.open(); await c.TM.Actors.whenIdle(G);
      await A.go(c, 5);
      assert.ok(seen.filter((s) => s[0] === sun.name).length >= 2, '丢了官，回去重想');
      sun.officialTitle = title;
    }
    assert.equal(P(c, sun).handoff.text, '再想过了');
    assert.equal(review(), 0);
    // 信在路上没了：想好的也不落
    hang = gate(); seen.length = 0;
    const gone = A.letter(c, hu, '密询王二事。')[0], was = P(c, hu).landed;
    while (!seen.some((s) => s[0] === hu.name)) await A.go(c, 1, { wait: false });
    gone.status = 'intercepted';
    hang.open(); await A.go(c, 5);
    assert.equal(P(c, hu).landed, was, '没收到的信，什么也没落');
    // 调用失败：照例应，日志记着为什么
    c.TM.Actors.setThinker(async () => { throw new Error('断线'); });
    const m = A.letter(c, hu, '近来可好。')[0];
    await A.go(c, m._deliveryDay - A.day(c) + 4);
    assert.match(G.actors.log.slice(-1)[0].failed, /断线/);
    assert.ok(m._replyLetterId || m._replyDeclined || m._heldUntilDay, '还是有个应法');
  });

  console.log('\n[smoke-actor-kernel] ' + passed + ' 过' + (failures.length ? '，' + failures.length + ' 没过：' + failures.join('；') : ''));
  process.exit(failures.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
