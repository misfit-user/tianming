#!/usr/bin/env node
// scripts/smoke-actor-persons.js — 人物的志向、立场由他自己定；裁判动了他的心思照落，他本人认得（推演两分·演5d）
//
// 官方剧本真开局，钟照真的走；请求、解析、目标那本账、裁判的写口都是游戏自己的，只有接口那头的回答是夹具。末一条真过一回合。
// 运行：node web/scripts/smoke-actor-persons.js
'use strict';
const assert = require('node:assert/strict');
const A = require('./lib-actor-opening'), T = require('./lib-referee-turn');

let passed = 0;
const failures = [];
async function test(name, fn) {
  const began = Date.now();
  try { await fn(); passed++; console.log('PASS ' + name + '（' + ((Date.now() - began) / 1000).toFixed(1) + 's）'); }
  catch (e) { failures.push(name); console.log('FAIL ' + name + '\n  ' + String((e && e.stack) || e).split('\n').slice(0, 7).join('\n  ')); }
}

(async () => {
  const c = await A.open('天启'), G = c.GM, me = A.player(c), who = (n) => A.who(c, n), wei = who('魏忠贤'), cui = who('崔呈秀'), bi = who('毕自严');
  let say = {}, n = 0;
  const seen = A.model(c, (name, row, k) => A.block(name, say[name] ? say[name](row, k) : {}));
  c.P.conf.actorFloors = { 奏疏: 0, 文事: 0, 来信: 0, 求见: 0 }; c.TM.Actors.LIMITS.turnDays = 9999;
  const run = (k) => A.go(c, k, { call: null }), asked = (ch) => seen.filter((r) => r.who === ch.name), last = (ch) => asked(ch).slice(-1)[0].user;
  // 叫他想一回：名额清掉，手上放一件，等他想完落地
  const think = async (ch) => { G.actors.quota = []; const was = asked(ch).length; assert.equal(c.TM.Actors.hand(G, ch, { id: 'test:' + (++n), title: '有人来问他的打算', text: '问他往后怎么办。' }), true); await run(4); assert.ok(asked(ch).length > was, ch.name + '没轮上'); return last(ch); };
  const rows = (ch) => G.actors.log.filter((l) => l.who === ch.id).slice(-1)[0].rows.filter((r) => r.part === '志向'), own = (ch) => c.TM.OwnRecord.text(G, ch, { said: 20 });

  await test('志向、立场他自己定：写了缘由的落在他身上，没写的、认不出的不落；不上大事记；问对、下回扮他读的是同一份，别人看不见', async () => {
    await run(1); const aim0 = wei.personalGoal; assert.ok(aim0, '剧本里记着一句'); delete wei.personalGoals; // 绍宋那样只记一句的 
    say = { 魏忠贤: () => ({ will: [{ do: '进展', goal: '志1', way: '进', degree: '中', step: '先稳住司礼监', why: '新君还没动手' }, { do: '立志', aim: '保住外甥一家的性命', sort: '守护', priority: 9, why: '风声不对' },
      { do: '立场', stance: '以退为进', why: '硬顶没有好处' }, { do: '立志', aim: '再掌东厂' }, { do: '弃志', goal: '志7', why: '想开了' }, { do: '成仙', why: '想开了' }] }) };
    const first = await think(wei); assert.ok(first.includes('【他的志向】\n· 志1：' + aim0), first.slice(0, 900));
    assert.deepEqual(Array.from(wei.personalGoals, (g) => [g.longTerm, g.shortTerm, g.progress, g.priority]), [[aim0, '先稳住司礼监', 5, 5], ['保住外甥一家的性命', '', 0, 9]]); assert.equal(wei.personalGoal, aim0); assert.equal(wei.stance, '以退为进');
    assert.deepEqual(Array.from(rows(wei), (r) => r.ok), [true, true, true, false, false, false]); assert.match(rows(wei).map((r) => r.why).join('|'), /缺缘由\|写明是哪一个志向[^|]*\|志向只有/);
    say = { 魏忠贤: () => ({ will: [{ do: '弃志', goal: '志1', why: '大势去了' }, { do: '遂志', goal: '志2', why: '外甥已经出京' }] }) };
    const next = await think(wei); assert.match(next, /志1：[^\n]*眼前：先稳住司礼监；走到 5 分[^\n]*\n· 志2：保住外甥一家的性命；走到 0 分（满一百），要紧 9/); assert.match(next, /拿定了[^\n]*立场改成「以退为进」，因为硬顶没有好处/);
    assert.equal(wei.personalGoals.length, 0, '一回里撤两个，志2 认的还是请求里那个志2'); assert.ok(!Array.from(G.evtLog || []).some((e) => JSON.stringify(e).includes('保住外甥')), '他心里的事不上大事记');
    assert.match(c.TM.Person.brief(wei, { occasion: 'wendui', detail: 'full' }), /【立场】以退为进/); assert.match(own(wei), /遂了愿，因为外甥已经出京/); assert.doesNotMatch(await think(cui), /以退为进|外甥/);
  });

  await test('正想着的时候推演改过他的志向：他写的志2 还是当时那个；撤掉了的认不出，不动别的', async () => {
    const goals = (ch) => Array.from(ch.personalGoals, (g) => g.longTerm); bi.personalGoals = ['清理欠赋', '请辞归里', '整顿盐课'].map((t, i) => ({ id: 'g' + i, type: 'custom', longTerm: t, shortTerm: '', progress: 10, priority: 5 }));
    say = { 毕自严: () => { say = {}; bi.personalGoals = bi.personalGoals.filter((g) => g.id !== 'g0'); return { will: [{ do: '弃志', goal: '志2', why: '国事如此，走不得' }, { do: '遂志', goal: '志1', why: '清完了' }] }; } };
    await think(bi); assert.deepEqual(goals(bi), ['整顿盐课']); assert.deepEqual(Array.from(rows(bi), (r) => r.ok), [true, false]);
  });

  // 裁判的工具照装配的来，案单上一件
  const R = c.TM.Referee, docket = R.Docket.create([{ id: 'm1', title: '查办阉党', originId: 'morg:1', kind: 'matter', known: false }]), book = R.seenBook(() => true), kit = () => R.Casebook.assemble(G, c.P, { includeFacets: false });
  let seq = 0;
  const tool = (name, input) => { const go = () => { const id = 'r' + (++seq); return kit().tools.find((t) => t.name === name).handler(Object.assign({ matter: 'm1' }, input), { docket, round: seq, receiptId: id, seen: book.bind(id, seq), receipts: () => [] }); }; let r = go(); if (!r.ok && /写前先看/.test(r.reason)) r = go(); assert.ok(r.ok && r.changed, r.reason || r.text); return r.text; };
  docket.activate('m1');
  await test('裁判动了他的心思：照落不拦，回执说明白；他下回看得到变成怎样，看不到裁判写的缘由；只提一回，往后还记得', async () => {
    cui.personalGoals = cui.personalGoals.slice(0, 1); const was = cui.loyalty, secret = '陛下已密令锦衣卫监视他';
    assert.match(tool('person', { who: '崔呈秀', kind: '心性', items: [{ what: '忠诚', dir: '降', degree: '重' }], reason: secret }), /崔呈秀的心思平日由他自己拿：这笔照落/); assert.ok(cui.loyalty < was);
    tool('person', { who: '崔呈秀', kind: '立场', stance: '自谋退路', reason: secret }); tool('person', { who: '崔呈秀', kind: '立志', aim: '留一条后路', sort: '守护', reason: secret });
    assert.match(tool('affinity', { a: '崔呈秀', b: '魏忠贤', way: '疏远', degree: '中', reason: secret }), /魏忠贤、崔呈秀的心思/);
    say = {}; const q = await think(cui), part = q.split('【这些日子他心里变了的')[1].split('\n\n')[0];
    assert.match(part, /对主上的忠心减了10分/); assert.match(part, /立场成了「自谋退路」/); assert.match(part, /有了志向「留一条后路」/); assert.match(part, /和魏忠贤的交情减了5分/); assert.ok(!q.includes('监视'), '裁判写的缘由他不知道');
    assert.match(await think(wei), /和崔呈秀的交情减了5分/); const again = await think(cui); assert.doesNotMatch(again, /【这些日子他心里变了的/); assert.match(again, /心里变了[^\n]*立场成了「自谋退路」/);
  });

  await test('平常的事不算心思；玩家所扮的人不记；关着「人物自己动」，回执和他身上都没有这些', async () => {
    const book0 = (ch) => JSON.stringify((G.actors.people[ch.id] || {}).shifts || []), b0 = book0(bi); assert.doesNotMatch(tool('person', { who: '毕自严', kind: '记功', degree: '中', reason: '理财有方' }), /心思/); assert.equal(book0(bi), b0);
    assert.deepEqual(Array.from(c.TM.ActorMind.fated(G, [{ field: 'char_updates', row: { characterId: me.id, name: me.name, ambition_delta: 5 } }], 'x')), []);
    c.P.conf.actorsEnabled = false; const w0 = book0(wei); assert.doesNotMatch(tool('person', { who: '魏忠贤', kind: '心性', items: [{ what: '野心', dir: '升', degree: '中' }], reason: '反复' }), /心思/); assert.equal(book0(wei), w0);
    const rule = () => R.Prompt.buildSystemPrompt(G, c.P, {}); assert.doesNotMatch(rule(), /人物自己拿主意/); c.P.conf.actorsEnabled = true; assert.match(rule(), /【人物自己拿主意】[^\n]*不必替他起意、代他表态/);
  });

  await test('真过一回合：除了人物自己那一份和裁判、各方动议、史官，没有别处再替有名有姓的人拿主意、写记忆', async () => {
    const other = []; let mind = '';
    const out = await T.turn((k, api) => k <= 2 ? [['person', { who: '魏忠贤', kind: '立场', stance: '惶惶自保', reason: '言官交章', matter: api.order }]] : k === 3 ? [['closeMatter', { matter: api.order, account: '科道交章论劾，内外侧目。', told: '知道了。', result: '已办' }]] : null,
      { order: '着科道官直言无隐。', before(w) {
        Object.assign(w.P.conf, { actorsEnabled: true }); w.TM.Clock.enable(w.GM, { autoPause: { monthly: false } });
        for (const k of ['callAI', 'callAISmart', 'callAIMessages', 'callAIWithTools']) w[k] = async (q) => { other.push(typeof q === 'string' ? q : JSON.stringify(q)); throw Error('offline'); };
      } });
    await A.delay(1500); const G2 = out.G; mind = G2.chars.find((x) => x.name === '魏忠贤');
    assert.equal(mind.stance, '惶惶自保'); assert.match(T.results(out, 'person').join('\n'), /魏忠贤的心思平日由他自己拿/); assert.deepEqual(Array.from(G2.actors.people[mind.id].shifts, (x) => x.text), ['立场成了「惶惶自保」']);
    // 外患归裁判线另改（〇章 0.7），开不开科问的是礼部这个衙门，党派头一回立身份只写纲领底线：都不是替哪个人
    assert.deepEqual(other.filter((q) => !/外患演绎官|是否应该举办科举|须为下列党派\/阶层立真身份/.test(q)).map((q) => q.slice(0, 80)), []);
  });

  console.log('\nsmoke-actor-persons: ' + passed + ' passed, ' + failures.length + ' failed');
  process.exit(failures.length ? 1 : 0);
})();
