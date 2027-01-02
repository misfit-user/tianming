#!/usr/bin/env node
// scripts/smoke-actor-acts.js — 演1 行动单：所有人做事用同一张单子，没悬念的当场办、有悬念的进案（推演两分·人物线）
//
// 三部官方剧本真开局；库、兵、信、奏疏、案单、存读档都是游戏自己的，只有模型的回答是桩。
// 运行：node web/scripts/smoke-actor-acts.js
'use strict';
const assert = require('node:assert/strict');
const A = require('./lib-actor-opening');

let passed = 0;
const failures = [];
async function test(name, fn) {
  const began = Date.now();
  try { await fn(); passed++; console.log('PASS ' + name + '（' + ((Date.now() - began) / 1000).toFixed(1) + 's）'); }
  catch (e) { failures.push(name); console.log('FAIL ' + name + '\n  ' + String((e && e.stack) || e).split('\n').slice(0, 6).join('\n  ')); }
}
const from = (r) => Array.from(r.suspense, (s) => s.from).join('、');
const did = (r) => Array.from(r.did, (d) => d.what).join('、');
const own = (c, x) => c.TM.OwnRecord.text(c.GM, x);
const letterOf = (c, ref) => c.GM.letters.find((l) => 'letter:' + l.id === ref);
/** 案单上看得见的件：裁判的案卷真拼一遍 */
const docket = (c) => c.TM.Referee.Casebook.assemble(c.GM, c.P, {}).docket.items();
/** 案单上这张单子写给裁判看的那一段 */
const textOf = (c, id) => c.TM.Matters.inspect(c.GM, {}).candidates.filter((x) => x.key.includes(id + '#')).map((x) => JSON.stringify(x)).join('\n');
const onDocket = (c, id) => docket(c).filter((it) => Array.from(it.keys).some((k) => k.startsWith('act:' + id + '#')));

/** 管着一处有粮的仓的人 */
function keeper(c, need, more) {
  const B = c.TM.FactionBooks, G = c.GM;
  for (const s of c.TM.Seat.all(G)) {
    const r = !s.isPlayer && !s.ruler && s.charges.regions[0];
    const v = r && B.account(G, { id: s.faction && s.faction.id }, 'province:' + r.id);
    if (!v || !v.ok) continue;
    const stock = () => Number(B.statement(G, { id: v.faction }, v.target, 'grain').stock) || 0;
    const ch = G.chars.find((q) => q.id === s.character.id);
    if (stock() >= need && (!more || more(ch))) return { ch, store: r.id, stock };
  }
  throw new Error('没有管着 ' + need + ' 石粮的人');
}
const place = (name) => ({ type: 'region', id: 'r-' + name, name });

(async () => {
  const tq = await A.open('天启'), G = tq.GM, Acts = tq.TM.Acts, me = A.player(tq);
  const go = (raw, opts) => Acts.submit(G, raw, opts);
  const hu = A.who(tq, '胡廷宴'), yang = A.who(tq, '杨鹤'), wei = A.who(tq, '魏忠贤'), cui = A.who(tq, '崔呈秀'), wang = A.who(tq, '王承恩'), mao = A.who(tq, '毛文龙');

  await test('书：当场寄出、照路程到，不进案；截获归驿路，寄信的人和收信的人往后都记得', async () => {
    const r = go({ who: hu, kind: '书', to: yang, text: '秦中岁歉，望兄助我。' });
    assert.equal(r.ok, true); assert.equal(from(r), '');
    const l = letterOf(tq, r.did[0].ref);
    assert.equal(l.status, 'traveling');
    assert.equal(r.arrivals[0].day, A.day(tq) + tq.calcLetterDays(hu.location, yang.location, 'normal'));
    assert.ok(own(tq, hu).includes('秦中岁歉'));
    assert.equal(own(tq, hu).split('秦中岁歉').length, 2, '信和单子各记一份，读回来只算一件');
    assert.ok(!own(tq, yang).includes('秦中岁歉'), '还没到，收信人不知道');
    assert.equal(onDocket(tq, r.id).length, 0);
    assert.match(go({ who: hu, kind: '书', to: hu, text: '自语' }).whyNot, /不能寄给自己/);
  });

  await test('文：递给人的照路程到，不进案；贴给众人看的当场贴出，效果进案', async () => {
    const here = go({ who: wei, kind: '文', sub: '题本', title: '请查盐引', to: me, text: '奴婢谨题：两淮盐引壅滞。' });
    assert.equal(from(here), ''); assert.equal(here.arrivals[0].day, A.day(tq));
    assert.ok(G.memorials.some((m) => m.title === '请查盐引' && m.from === wei.name), '在京的当日到案头');
    const far = go({ who: hu, kind: '文', sub: '题本', title: '请蠲延安', to: me, text: '臣谨题：延安岁歉，乞蠲。' });
    assert.equal(far.arrivals[0].day, A.day(tq) + tq.calcLetterDays(hu.location, me.location, 'urgent'));
    assert.ok(!G.memorials.some((m) => m.title === '请蠲延安'));
    const wall = go({ who: hu, kind: '文', sub: '告示', to: place('西安府'), text: '严查本府胥吏。' });
    assert.equal(did(wall), '贴出'); assert.equal(from(wall), '自由');
    assert.equal(onDocket(tq, wall.id).length, 1);
    assert.equal(wall.news[0].layer, '地方');
  });

  await test('批：准、驳、转呈、压下当天定；准了的落到实处怎样进案，别的不进；压下的到日他自己再拿起来', async () => {
    const send = (text) => { const r = tq.TM.CourierLetters.dispatch(G, { fromChar: hu, toChar: yang, content: text, letterType: 'report', urgency: 'extreme' }); return r.letter; };
    const texts = ['请发种粮', '请调驿马', '请留秋粮', '请缓征'], ls = texts.map(send);
    await A.walk(tq, ls[0]._deliveryDay - A.day(tq) + 1);
    const on = (i) => 'letter:' + ls[i].id;
    const ok = go({ who: yang, kind: '批', on: on(0), verdict: '准', text: '着速办。' });
    assert.equal(from(ok), '令下'); assert.match(textOf(tq, ok.id), /所准的是胡廷宴来文「请发种粮」/); assert.match(letterOf(tq, ok.arrivals[0].ref).content, /^准。着速办/);
    assert.equal(ls[0]._replyLetterId, letterOf(tq, ok.arrivals[0].ref).id, '来文算复了');
    assert.match(go({ who: yang, kind: '批', on: on(0), verdict: '驳', text: '前批作废。' }).whyNot, /已经批过/);
    assert.equal(from(go({ who: yang, kind: '批', on: on(1), verdict: '驳', text: '驿马不敷。' })), '');
    const up = go({ who: yang, kind: '批', on: on(2), verdict: '转呈', to: cui, text: '乞部议。' });
    assert.match(letterOf(tq, up.did[0].ref).content, /请留秋粮/);
    const wait = go({ who: yang, kind: '批', on: on(3), verdict: '压下', after: 10, text: '十日后再说' });
    assert.equal(from(wait), ''); assert.equal(wait.wake, A.day(tq) + 10);
    assert.ok(own(tq, yang).includes('压着没批，十日后再说'));
    const due = [];
    const call = async (p) => { if (p.includes('请缓征')) due.push(A.day(tq)); return JSON.stringify({ action: 'reply', content: '准缓一月。', urgency: 'urgent' }); };
    await A.walk(tq, 12, { call });
    assert.equal(due[0], wait.wake, '到了那天才再想起');
    assert.equal(due.length, 1);
    assert.match(go({ who: cui, kind: '批', on: on(3), verdict: '准' }).whyNot, /不在他案头/);
  });

  await test('见：同在一地才见得成，说的话成了两人共知；谈出什么结果进案，密会连有没有人察觉一起判', () => {
    const open = go({ who: wei, kind: '见', to: cui, text: '议边饷', said: [{ who: wei, text: '崔公且压着蓟镇的册子' }, { who: cui, text: '下官明白，三日内压下' }] });
    assert.equal(from(open), '会面'); assert.match(open.suspense[0].title, /谈出什么结果$/);
    assert.ok(own(tq, cui).includes('三日内压下') && own(tq, cui).includes('且压着蓟镇的册子') && own(tq, wei).includes('且压着蓟镇的册子'));
    assert.ok(!own(tq, wang).includes('蓟镇的册子'));
    const dark = go({ who: wei, kind: '见', to: cui, secret: true, text: '议废立' });
    assert.equal(from(dark), '会面'); assert.match(dark.suspense[0].title, /^密会.*有没有人察觉$/); assert.equal(dark.news.length, 0);
    assert.match(go({ who: wei, kind: '见', to: mao, text: '议边饷' }).whyNot, /不在一地/);
  });

  await test('行：当场上路，照日子走；写明路上不太平的，出不出事进案', async () => {
    const x = A.who(tq, '孙承宗');
    const r = go({ who: x, kind: '行', to: { type: 'place', name: '宁远城' }, text: '往勘边务' });
    assert.equal(r.ok, true, r.whyNot); assert.equal(from(r), '');
    assert.ok(r.arrivals[0].day > A.day(tq));
    await A.walk(tq, r.arrivals[0].day - A.day(tq) - 1); assert.equal(x._travelTo, '宁远城', '差一日，还在路上');
    await A.walk(tq, 1); assert.ok(!x._travelTo && tq._isSameLocation(x.location, '宁远城'), '到日到：' + x.location);
    assert.equal(from(Acts.get(G, r.id).receipt), '');
    assert.equal(Array.from(Acts.split({ who: { id: 'a', name: '甲' }, kind: '行', to: [{ type: 'place', name: '辽阳' }], args: { risky: true } }), (s) => s.from).join(), '天运');
  });

  await test('动：发兵当天只写军令，兵不动，成行没有、打成怎样都进案；不归他带的不拦，写明越权交裁判', () => {
    const army = tq.TM.Seat.of(mao.id, G).charges.armies[0], real = G.armies.find((a) => a.id === army.id), was = [real.location, real.garrison, G.marchOrders.length];
    const raw = { kind: '动', sub: '发兵', to: { type: 'place', name: '宁远城' }, amounts: { soldiers: army.soldiers }, args: { army: army.id } };
    const r = go(Object.assign({ who: mao }, raw)), it = onDocket(tq, r.id)[0];
    assert.equal(from(r), '令下'); assert.equal(did(r), '军令已写下'); assert.deepEqual([real.location, real.garrison, G.marchOrders.length], was, '兵没动');
    assert.match(textOf(tq, r.id), /单子 act-.*一样没动.*soldiers.*army .*眼下在/); assert.match(textOf(tq, r.id), /行动·发兵/); assert.ok(it);
    const over = go(Object.assign({ who: hu }, raw));
    assert.equal(over.ok, true); assert.match(over.over, /不归他带/); assert.match(textOf(tq, over.id), /越权：这支兵不归他带/);
    assert.match(go(Object.assign({}, raw, { who: mao, args: { army: '没有这支' } })).whyNot, /查无此军/);
    // 下了狱还下令：听不听归裁判，程序不替人否掉
    mao._imprisoned = true;
    const jailed = go(Object.assign({ who: mao }, raw)), bill = go({ who: mao, kind: '文', sub: '告示', to: { type: 'place', name: '皮岛' }, text: '岛中诸营各安其位' });
    delete mao._imprisoned;
    [jailed, bill].forEach((r) => { assert.equal(r.ok, true, r.whyNot); assert.match(textOf(tq, r.id), /越权：身陷囹圄/); });
  });

  await test('动：数目空着的改按「自由」，不动库，效果全进案', () => {
    const r = go({ who: hu, kind: '动', sub: '开仓', text: '大发仓廪', args: { store: 'x' } });
    assert.equal(Acts.get(G, r.id).kind, '自由'); assert.equal(from(r), '自由'); assert.equal(did(r), '');
  });

  await test('动：礼送到门上，银钱不动；收不收是对方自己那句话，过账归裁判，一份礼只立一件', () => {
    const w = () => [cui.resources.privateWealth.money, wei.resources.privateWealth.money], was = w();
    const gift = go({ who: cui, kind: '动', sub: 'gift_present', to: wei, amounts: { money: 500 }, text: '寿礼', secret: true });
    assert.equal(gift.give.state, '待收'); assert.equal(from(gift), '令下'); assert.match(own(tq, cui), /对方还没说收不收，还没见分晓/);
    assert.match(go({ who: wang, kind: '动', sub: '签收', to: cui, cause: gift.id }).whyNot, /没有等他收/);
    const yes = go({ who: wei, kind: '动', sub: '签收', to: cui, cause: gift.id });
    assert.equal(yes.ok, true); assert.equal(from(yes), '', '收不收记在送礼那张单子上，不另立一件');
    assert.deepEqual(w(), was, '说了收下，银钱也还没动'); assert.equal(Acts.get(G, gift.id).receipt.give.state, '愿收');
    assert.match(textOf(tq, gift.id), /500.*对方说收/);
    assert.match(go({ who: wei, kind: '动', sub: '签收', to: cui, cause: gift.id }).whyNot, /没有等他收/, '同一样东西只答一次');
    Acts.judged(G, [Object.assign({}, onDocket(tq, gift.id)[0], { status: 'closed', account: '银五百两过了账，东厂番子已经知道。', result: '已办' })]);
    assert.match(own(tq, cui), /结果：已办/); assert.ok(!own(tq, cui).includes('番子'), '经过里他不知道的暗事不给他看'); assert.equal(onDocket(tq, gift.id).length, 0);
    const second = go({ who: cui, kind: '动', sub: 'gift_present', to: wang, amounts: { money: 300 }, text: '节敬' });
    assert.equal(go({ who: wang, kind: '动', sub: '拒收', to: cui, cause: second.id }).ok, true); assert.ok(own(tq, cui).includes('对方说不收'));
    // 旧档里送出去、没立过案的礼：对方答了才补一件；当场过过账的不再立
    const old = Acts.get(G, second.id), row = G.acts.rows.find((r) => r.id === second.id); row.receipt.suspense = []; delete row.receipt.open; row.receipt.give.state = '待收';
    assert.equal(go({ who: wang, kind: '动', sub: '签收', to: cui, cause: old.id }).ok, true); assert.equal(onDocket(tq, second.id).length, 1);
  });

  await test('作：存进文苑、赠人的照信送去；标了刺的才进案', () => {
    const n = G.culturalWorks.length;
    const r = go({ who: yang, kind: '作', title: '秋夜', text: '霜重五更寒，边声入梦难。', to: hu });
    assert.equal(from(r), ''); assert.equal(G.culturalWorks.length, n + 1); assert.equal(G.culturalWorks.at(-1).author, yang.name);
    assert.match(letterOf(tq, r.arrivals[0].ref).content, /《秋夜》/);
    assert.match(go({ who: yang, kind: '作', title: '又一首', text: '续前韵。' }).whyNot, /一人一篇/);
    assert.equal(from(go({ who: hu, kind: '作', title: '硕鼠', text: '仓中有鼠大如斗。', thorn: '仓吏' })), '众人');
  });

  await test('自由：当场不改账，人先动身，效果进案', () => {
    const r = go({ who: hu, kind: '自由', text: '劝富户出粮', agent: '书吏' });
    assert.equal(did(r), '书吏动身'); assert.equal(from(r), '自由');
  });

  await test('例四：崔呈秀夜遣心腹烧册子，碰上王承恩封存同一批册子，案单上并成一件撞车，玩家看不见', () => {
    const seal = go({ who: wang, kind: '自由', text: '封存辽饷旧册', keys: ['doc:辽饷旧册'], secret: true });
    const burn = go({ who: cui, kind: '自由', text: '遣人烧掉辽饷旧册', secret: true, with: ['崔府心腹'], agent: '心腹', keys: ['doc:辽饷旧册'] });
    assert.equal(did(burn), '心腹动身'); assert.equal(from(burn), '自由'); assert.match(burn.suspense[0].title, /有没有人察觉$/);
    const hit = onDocket(tq, burn.id);
    assert.equal(hit.length, 1, '和封存那条并成一件');
    assert.ok(Array.from(hit[0].keys).some((k) => k.startsWith('act:' + seal.id + '#')));
    assert.equal(hit[0].known, false); assert.equal(hit[0].publicTitle || '', '');
    assert.match(hit[0].note + JSON.stringify(tq.TM.Matters.inspect(G, {}).candidates.filter((x) => x.key.includes(burn.id))), /撞上了：王承恩/);
    assert.ok(!own(tq, wang).includes('烧掉') && !own(tq, cui).includes('封存'), '两人各不知道对方做了什么');
  });

  await test('裁判判完的记回单子上，下回不再立案', () => {
    const r = go({ who: hu, kind: '文', sub: '告示', to: place('凤翔府'), text: '严禁囤积。' }), it = onDocket(tq, r.id)[0];
    const n = Acts.judged(G, [Object.assign({}, it, { status: 'closed', account: '米价稍平，富户观望。' }), Object.assign({}, it, { status: 'deferred' })]);
    assert.equal(n, 1);
    const s = Acts.get(G, r.id).receipt.suspense[0];
    assert.equal(s.state, '判了'); assert.match(s.how, /米价稍平/);
    assert.equal(onDocket(tq, r.id).length, 0);
  });

  await test('同一行重交回原回执、不再办；内容换了报冲突，不改写已办的', () => {
    const raw = { who: hu, kind: '书', to: yang, text: '再乞援手。' }, n = G.letters.length;
    const a = go(raw, { call: 'c1', line: 0 }), b = go(raw, { call: 'c1', line: 0 });
    assert.equal(G.letters.length, n + 1); assert.equal(b.id, a.id); assert.equal(b.duplicate, true);
    assert.match(go(Object.assign({}, raw, { text: '改了主意。' }), { call: 'c1', line: 0 }).whyNot, /不改写已经办了的/);
    assert.equal(go(raw, { call: 'c1', line: 1 }).duplicate, undefined, '另一行是另一件');
    assert.equal(G.letters.length, n + 2);
  });

  await test('说谎只他自己记着实情，旁人和案外都读不到；被拦下的他也记得缺什么', () => {
    const r = go({ who: wei, kind: '见', to: cui, text: '册子已进呈', lie: { truth: '册子还在厂里', to: cui.name, claim: '已进呈' } });
    assert.ok(!own(tq, cui).includes('册子已进呈'), '还没见着，话没听见'); go({ who: cui, kind: '见', sub: '应见', cause: r.id, text: '那便好' });
    assert.ok(own(tq, wei).includes('册子还在厂里')); assert.ok(!own(tq, cui).includes('还在厂里')); assert.ok(own(tq, cui).includes('册子已进呈'));
    const lie = tq.TM.OwnRecord.of(G, wei).find((e) => e.ref === r.id + ':lie');
    assert.equal(lie.layer, 'mind'); assert.equal(Array.from(lie.knowers || []).length, 0, '心思一格没有知情人');
    assert.ok(!tq.TM.Person.brief(cui, { occasion: 'letter', detail: 'full', topic: '册子' }).includes('还在厂里'));
    go({ who: wei, kind: '见', to: mao, text: '议饷' });
    assert.ok(/此事未成：毛文龙在/.test(own(tq, wei)));
  });

  await test('亲历的事记着还有谁知道、怎么知道的；告诉了别人，那人从这天起也知道，记得听谁说的', () => {
    const r = go({ who: wei, kind: '见', to: cui, secret: true, text: '密议撤换宣大总督' });
    const entry = () => tq.TM.OwnRecord.of(G, wei).find((e) => e.ref === r.id);
    assert.equal(Array.from(entry().knowers, (k) => k.name + k.how).join(), '崔呈秀门上报');
    assert.equal(Acts.tell(G, r.id, { to: yang, from: wei }).ok, true); assert.match(own(tq, yang), /魏忠贤密会崔呈秀/); assert.ok(!own(tq, yang).includes('宣大总督'), '还没见着，话没说出口'); assert.equal(go({ who: cui, kind: '见', sub: '应见', cause: r.id, text: '公公所虑极是' }).whyNot, undefined);
    assert.equal(Array.from(entry().knowers, (k) => k.name + k.how).join(), '崔呈秀当面,杨鹤听说');
    assert.equal(Acts.tell(G, r.id, { to: hu, from: wang }).ok, false, '自己不知道的告诉不了人');
    assert.equal(Acts.tell(G, r.id, { to: hu, from: cui }).ok, true);
    assert.match(own(tq, hu), /听崔呈秀说，魏忠贤密会崔呈秀/);
    assert.equal(Array.from(entry().knowers, (k) => k.name).join(), '崔呈秀,杨鹤,胡廷宴');
    assert.ok(!own(tq, wang).includes('宣大总督'));
  });

  await test('玩家走原来的路办事，单子照补：寄信、下诏、批奏疏', () => {
    const n = G.acts.rows.length, last = () => G.acts.rows.at(-1);
    const [l] = A.letter(tq, hu, '秦地灾情如何？');
    assert.equal(last().kind, '书'); assert.equal(last().receipt.did[0].ref, 'letter:' + l.id); assert.equal(last().by, '玩家');
    tq.TM.EdictOutcomes.begin ? tq.TM.EdictOutcomes.begin(G, [{ content: '着户部发帑赈陕', category: '民生' }], G.turn) : tq.TM.EdictOutcomes.collect(G, [{ content: '着户部发帑赈陕', category: '民生' }], G.turn);
    const two = G.acts.rows.slice(-2);
    assert.equal(two.map((r) => r.kind).join(), '文,自由'); assert.equal(two[1].receipt.suspense[0].state, '旧路管着', '效果由诏令追踪进案，不另立一件');
    const m = G.memorials.find((x) => x.title === '请查盐引');
    m.status = 'rejected'; m.reply = '盐务另议。'; m._draft = true;
    tq._commitMemorialDecisions();
    assert.equal(last().kind, '批'); assert.equal(last().verdict, '驳');
    assert.ok(own(tq, wei).includes('盐务另议'), '在京的当日知道怎么批的');
    assert.equal(G.acts.rows.length, n + 4);
  });

  await test('一个人只有一份言行：问对里许的、朝议上说的，写信时都记得；玩家问对、移防也各补一张单子', async () => {
    const vow = '奴婢愿保辽饷本月解足', prompts = [];
    go({ who: wei, kind: '见', to: cui, text: '问册子', said: [{ who: wei, text: '册子还压在厂里' }] });
    await A.walk(tq, 1);
    Object.assign(tq.P.ai, { key: 'stub', url: 'http://stub.invalid', model: 'stub' });
    tq.callAIMessagesStream = async (m, t, o) => { if (o && o.onChunk) o.onChunk(vow + '。'); return vow + '。'; };
    tq.openWenduiModal(wei.name, 'formal');
    tq.document.getElementById('wd-input').value = '辽饷何时解足？';
    await tq.sendWendui();
    assert.ok(!tq._wdBuildPrompt(wei, wei.name).split('【本人言行】')[1].split('\n\n')[0].includes(vow), '正说着的这场，原话已在眼前，不抄第二遍');
    tq.closeWenduiModal();
    Object.assign(tq.P.ai, { key: '', url: '', model: '' });
    const met = G.acts.rows.at(-1);
    assert.equal(met.kind + met.sub, '见问对'); assert.equal(met.receipt.suspense.length, 0);
    tq._cy_jishiAdd('tinyi', '议撤东厂缉事', wei.name, '厂卫不可轻撤，请先裁冗役。', {});
    tq.TM.CourierLetters.dispatch(G, { fromChar: hu, toChar: wei, content: '前日所言，可还算数？', urgency: 'extreme' });
    for (let i = 0; i < 12 && !prompts.length; i++) await A.walk(tq, 1, { call: async (p) => { if (p.includes('前日所言，可还算数')) prompts.push(p); return JSON.stringify({ action: 'decline', reason: '当面再奏' }); } });
    assert.equal(prompts.length, 1);
    [vow, '厂卫不可轻撤，请先裁冗役', '册子还压在厂里'].forEach((w) => assert.ok(prompts[0].includes(w), '写信的他记得：' + w));
    const cz = tq.TM.Person.brief(wei, { occasion: 'changchao', detail: 'brief', topic: '辽饷' });
    assert.ok(cz.includes(vow) && cz.includes('当面再奏'), '上朝的他记得问对里许的，也记得为什么没回信');
    const army = G.armies.find((a) => a.factionId === me.factionId && a.soldiers > 0 && !G.marchOrders.some((o) => o.armyId === a.id) && tq.MarchSystem.orderMarch(a.id, '宁远城').ok);
    const mv = G.acts.rows.at(-1);
    assert.equal(mv.kind + mv.sub, '动发兵'); assert.equal(mv.args.army, army.id); assert.equal(from(mv.receipt), '令下', '打成怎样进案'); assert.match(textOf(tq, mv.id), /不要再落：.*开拔/, '玩家的移防已经上路，写明不要再办');
  });

  await test('存读档、过月结，单子和悬念都在，本人照样记得', async () => {
    const before = Array.from(Acts.pending(G), (p) => p.key).sort().join();
    await A.reload(tq);
    assert.equal(Array.from(tq.TM.Acts.pending(tq.GM), (p) => p.key).sort().join(), before);
    await A.walk(tq, 30);
    assert.ok(tq.TM.OwnRecord.text(tq.GM, A.who(tq, '崔呈秀'), { topic: '压下册子' }).includes('三日内压下'));
    assert.ok(tq.TM.OwnRecord.text(tq.GM, A.who(tq, '魏忠贤'), { topic: '册子' }).includes('册子还在厂里'), '隔了一个月，说起册子还记得自己瞒了什么');
  });

  await test('收拾：没人判的到日依例了结，已结的过期收走，总数封顶，挂着悬念的不收', () => {
    const T = tq.TM.Acts, g = { chars: tq.GM.chars, simDay: 1000, simCalendarEpoch: tq.GM.simCalendarEpoch, acts: { v: 1, seq: 0, rows: [] } };
    const day = tq.TM.SimTime.now(g), row = (id, ago, state) => ({ id, who: { id: 'x', name: 'x' }, kind: '自由', to: [], day: day - ago, receipt: { ok: true, did: [], suspense: state ? [{ id: '#1', state, lapse: '没有下文', keys: [] }] : [] } });
    g.acts.rows = [row('old-open', 80, '待判'), row('lapse', 95, '待判'), row('done', 61), row('fresh', 5)];
    T.tidy(g);
    assert.equal(g.acts.rows.map((r) => r.id).join(), 'old-open,fresh');
    g.acts.rows = [row('keep-me', 50, '待判')].concat(Array.from({ length: 700 }, (_, i) => row('r' + i, 1)));
    T.tidy(g);
    assert.equal(g.acts.rows.length, T.LIMITS.rows - 1); assert.equal(g.acts.rows[0].id, 'keep-me'); assert.equal(g.acts.rows.at(-1).id, 'r699');
  });

  await test('旧行为一样不漏都归了类，对不上的归自由', () => {
    const K = tq.TM.ActKinds, all = Array.from(tq.NpcBehaviorRegistry.list());
    const of = K.census().of, left = all.filter((t) => !of[t] && !K.census().notActs[t]);
    assert.ok(all.length >= 33, '登记的旧行为 ' + all.length); assert.equal(left.join(), '');
    const at = { 书: 'send_letter private_correspondence', 文: 'petition impeach recommend request_funds', 见: 'seek_audience ordinary_interaction', 动: 'appoint dismiss transfer reward punish train_troops fortify develop_local relief patrol declare_war gift_present office_duty', 自由: 'conspire obstruct slander build_network court_politics palace_intrigue reform request_loyalty' };
    Object.entries(at).forEach(([k, ts]) => ts.split(' ').forEach((t) => assert.equal(K.classify(t), k, t)));
    assert.equal(K.classify('private_life'), null); assert.equal(K.classify('从没见过的'), '自由');
  });

  await test('同一张单子分两次一模一样，和当下的世界无关', () => {
    const T = tq.TM.Acts, rows = tq.GM.acts.rows.filter((r) => r.receipt.ok && r.receipt.suspense.length);
    assert.ok(rows.length > 5);
    const cut = (r) => JSON.stringify(T.split(r)), first = rows.map(cut);
    const money = tq.GM.guoku.money; tq.GM.guoku.money = 1; tq.GM.turn += 5;
    assert.deepEqual(rows.map(cut), first);
    tq.GM.guoku.money = money; tq.GM.turn -= 5;
  });

  const song = await A.open('绍宋');
  await A.walk(song, 30);
  await test('例一、三：开仓三千石，当天仓里一石不动，札付照发，粮动不动、百姓怎么应都进案；暗中克扣三成写成两份数，只裁判看得到', () => {
    const c = song, k = keeper(c, 7000), T = c.TM.Acts, was = k.stock(), to = [place('安塞'), place('保安')], priv = () => JSON.stringify(k.ch.resources && k.ch.resources.privateWealth), purse = priv();
    const raw = { who: k.ch, kind: '动', sub: '开仓', amounts: { grain: 3000 }, args: { store: k.store }, to }, r = T.submit(c.GM, raw, { call: 'cang', line: 0 });
    assert.equal(r.ok, true, r.whyNot); assert.equal(k.stock(), was); assert.equal(did(r), '令已写下、札付发往安塞、保安'); assert.equal(from(r), '令下');
    assert.match(textOf(c, r.id), new RegExp('单子 act:cang:0 .*只落这一回.*grain 3000.*store ' + k.store + '.*账上眼下有' + was + '石粮'));
    assert.equal(T.submit(c.GM, raw, { call: 'cang', line: 0 }).duplicate, true); assert.equal(onDocket(c, r.id).length, 1, '重交一遍还是一件');
    const s = T.submit(c.GM, { who: k.ch, kind: '动', sub: '开仓', amounts: { grain: 3000 }, real: { grain: 2100 }, secret: true, with: ['户书'], args: { store: k.store }, to: [place('保安')] });
    assert.equal(k.stock(), was); assert.equal(priv(), purse); assert.equal(s.suspense.length, 1); assert.match(s.suspense[0].title, /有没有人察觉/);
    assert.match(textOf(c, s.id), /打算实发2100石粮，余下的归自己/); assert.equal(Array.from(T.get(c.GM, s.id).knowers, (x) => x.name).join(), '户书');
    const big = T.submit(c.GM, { who: k.ch, kind: '动', sub: '开仓', amounts: { grain: 9e8 }, args: { store: k.store }, to });
    assert.equal(big.ok, true, '够不够不由程序拦'); assert.match(textOf(c, big.id), /账上眼下有/);
    const other = keeper(c, 1000, (ch) => ch !== k.ch), over = T.submit(c.GM, { who: other.ch, kind: '动', sub: '开仓', amounts: { grain: 100 }, args: { store: k.store }, to });
    assert.equal(over.ok, true); assert.match(textOf(c, over.id), /越权：这处的仓不归他管/);
    // 旧档：当场办过的那张（没有 open 记号）只写明已经落了账
    const row = c.GM.acts.rows.find((x) => x.id === r.id); delete row.receipt.open; row.receipt.did = [{ what: '出仓3000石粮' }];
    assert.match(textOf(c, r.id), /账已落定，不要再落：出仓3000石粮/); assert.ok(!/一样没动/.test(textOf(c, r.id)));
    // 裁判判完，下回不再立，本人看得见结果
    T.judged(c.GM, [Object.assign({}, onDocket(c, big.id)[0], { status: 'failed', reason: '仓里没有这么多粮' })]);
    assert.equal(onDocket(c, big.id).length, 0); assert.match(own(c, k.ch), /结果：没办成/);
  });

  const tang = await A.open('晚唐');
  await test('晚唐：藩镇、朝臣同一张单子，开仓、寄信、递文、密会、出告示都走得通', () => {
    const c = tang, T = c.TM.Acts, k = keeper(c, 3000), was = k.stock();
    const chars = c.GM.chars.filter((x) => x && x.alive !== false && x.location && x !== A.player(c));
    assert.equal(T.submit(c.GM, { who: k.ch, kind: '动', sub: '开仓', amounts: { grain: 1000 }, args: { store: k.store }, to: place('本镇') }).ok, true);
    assert.equal(k.stock(), was);
    const far = chars.find((x) => !c._isSameLocation(x.location, k.ch.location));
    assert.equal(T.submit(c.GM, { who: k.ch, kind: '书', to: far, text: '两镇当互为声援。' }).ok, true);
    assert.equal(from(T.submit(c.GM, { who: k.ch, kind: '文', sub: '告示', to: place('本镇'), text: '禁私铸。' })), '自由');
    const up = T.submit(c.GM, { who: k.ch, kind: '文', sub: '表', title: '贺冬', to: A.player(c), text: '臣谨奉表称贺。' });
    assert.equal(up.ok, true, up.whyNot);
    const pair = chars.flatMap((a) => chars.map((b) => [a, b])).find(([a, b]) => a !== b && c._isSameLocation(a.location, b.location));
    assert.equal(from(T.submit(c.GM, { who: pair[0], kind: '见', to: pair[1], secret: true, text: '密议' })), '会面');
  });

  console.log('\n[smoke-actor-acts] ' + passed + ' 过' + (failures.length ? '，' + failures.length + ' 败：' + failures.join('；') : ''));
  process.exit(failures.length ? 1 : 0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
