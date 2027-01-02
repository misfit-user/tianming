#!/usr/bin/env node
// scripts/smoke-actor-model.js — 演3 演员调模型：拼他的请求、读他交回的主意（推演两分·人物线）
//
// 官方剧本真开局，钟照真的走；请求照游戏的多轮调法真发出去，只有接口那头的回答是夹具。查的都是真发出去的请求、真落下的账。
// 运行：node web/scripts/smoke-actor-model.js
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
const log = (c, ch) => c.GM.actors.log.filter((r) => r.who === ch.id).slice(-1)[0];
const section = (text, head) => { const at = text.indexOf('【' + head); return at < 0 ? '' : text.slice(at, (text.indexOf('\n\n【', at + 1) + 1 || text.length + 1) - 1); };
const quietDown = (c) => { c.P.conf.actorFloors = { 奏疏: 0, 文事: 0, 来信: 0, 求见: 0 }; c.TM.Actors.LIMITS.turnDays = 9999; delete c.GM.actors; };
const go = (c, n) => A.go(c, n, { call: null });

(async () => {
  const c = await A.open('天启'), G = c.GM, hu = A.who(c, '胡廷宴'), yang = A.who(c, '杨鹤'), me = A.player(c);
  let say = (who) => A.block(who);
  const seen = A.model(c, (who, req, n) => say(who, req, n));
  quietDown(c);

  await test('一封诏令到了他手里：真请求发出去，主意照落；请求里是他一个人的东西，开头是规矩', async () => {
    const paranoid = c.TRAIT_LIBRARY.paranoid.name;
    hu.traitIds = ['paranoid'].concat(hu.traitIds || []);             // 只在特质库里有的缺陷，剧本自己没定义
    assert.ok(!c.P.traitDefinitions.some((d) => d.id === 'paranoid'));
    say = (who) => A.block(who, {
      thought: '他怕担干系，先拣稳的办', inner: '缓征的干系我担不起', note: '延安请赈，先发三千石', handoff: '仓已开，等延安府回文；提防杨鹤越级上告',
      acts: [{ kind: '文', sub: '奏疏', title: '奏开仓事', to: [me.name], text: '臣胡廷宴谨奏：奉旨开仓，先发三千石，不敢稽延。' }, { kind: '自由', title: '查延安饥户', text: '差人去延安点验饥户，造册上来' }],
      toward: [{ who: '杨鹤', dir: -1, deg: '轻', why: '他拿缓征来难我' }], standing: [{ on: '信', from: '杨鹤', do: '不回', days: 30, why: '缓征没定以前不搭理他' }]
    });
    const [l] = A.letter(c, hu, '延安饥，着速议开仓。', { letterType: 'formal_edict' });
    await go(c, l._deliveryDay - A.day(c) + 1);
    assert.equal(seen.length, 1); assert.equal(seen[0].who, '胡廷宴');
    const q = seen[0];
    assert.ok(q.system.startsWith('你扮演一个人'));
    for (const t of ['只扮这一回', '照他的性子演', '缺陷照演', '一个人只有一个他', '常例', '人毕>>>', '平行历史']) assert.ok(q.system.includes(t), '规矩里要有：' + t);
    assert.match(section(q.user, '他是谁'), new RegExp('特质：.*' + paranoid), '特质库里的缺陷按中文名写');
    assert.ok(section(q.user, '他是谁').includes(String(hu.personality || '').slice(0, 6)));
    assert.match(section(q.user, '这回到他手里的'), /件1（交办，朱由检（皇帝）给你的）[^]*延安饥，着速议开仓。/);
    assert.equal(q.user.split('延安饥，着速议开仓').length, 2, '手上这件只写一遍，言行里不重复');
    assert.ok(!/上回留给你的交接/.test(q.user), '头一回扮他，没有交接');
    assert.match(section(q.user, '手上有什么'), /陕西布政使司的库（编号 div_[^）]+）：粮 /);
    assert.ok(q.all.length > 3000 && q.all.length < 12000, '一次六千到一万字上下，实得 ' + q.all.length);
    assert.ok(rows(c, hu, '文')[0].receipt.ok); assert.ok(c.TM.Acts.pending(G).some((m) => JSON.stringify(m).includes('点验饥户') || m.act === rows(c, hu, '自由')[0].id), '成不成进裁判的案');
    assert.equal(P(c, hu).handoff.text, '仓已开，等延安府回文；提防杨鹤越级上告'); assert.equal(P(c, hu).standing[0].do, '不回');
    assert.ok(hu._eventOpinions.some((o) => /他拿缓征来难我/.test(o.reason || o.event || JSON.stringify(o))));
    assert.ok(log(c, hu).raw.includes('人毕>>>'), '原样的回答留在日志里');
  });

  await test('下回扮他：头一段是上回的交接和扮演想法，一字不改；别人的请求里查不到这些', async () => {
    say = (who) => A.block(who);
    const before = seen.length;
    const [l] = A.letter(c, hu, '仓粮发到何处了？'), [m] = A.letter(c, yang, '陕西近况如何？', { urgency: 'extreme' });
    await go(c, Math.max(l._deliveryDay, m._deliveryDay) - A.day(c) + 1);
    const his = seen.slice(before).filter((s) => s.who === '胡廷宴')[0], other = seen.slice(before).filter((s) => s.who === '杨鹤')[0];
    assert.ok(his && other);
    assert.match(his.user, /^【上回留给你的交接（你上回扮他时写的，\d+日前）】\n仓已开，等延安府回文；提防杨鹤越级上告\n\n【上回扮他时的想法】\n他怕担干系，先拣稳的办\n\n【他留着的常例】\n· 杨鹤的信一概不回/);
    assert.equal(his.user.split('仓已开，等延安府回文').length, 2, '交接只写一遍');
    assert.ok(his.user.includes('缓征的干系我担不起'), '自己的念头记得'); assert.ok(his.user.includes('奉旨开仓，先发三千石'), '自己奏过的记得');
    for (const secret of ['仓已开，等延安府回文', '先拣稳的办', '缓征的干系我担不起', '一概不回', '他拿缓征来难我', '先发三千石']) assert.ok(!other.all.includes(secret), '杨鹤的请求里不该有：' + secret);
  });

  await test('坏一行只坏一行；没缘由的不落；漏交的记着，下回提醒；旧记忆只添不改', async () => {
    const old = JSON.stringify((hu._memory || []).map((x) => x.event || x.text)), opinions = hu._eventOpinions.length;
    say = (who) => (who !== '胡廷宴' ? A.block(who) : A.block(who, {
      thought: null, note: '如今想来，三千石还是少了', handoff: '等户部回文',
      acts: ['{"kind":"书","to":["毕自严"],"text":"少了一个括号', { kind: '书', to: ['查无此人'], text: '托你一事' }, '{"kind":"书",\n "to":["毕自严"],\n "text":"辽饷之外，尚乞留意秦中。"}'],
      toward: [{ who: '毕自严', dir: 1, deg: '轻' }, { who: '杨鹤', dir: -1, deg: '中', why: '又来催' }], standing: [{ on: '信', do: '骂回去', why: '烦' }]
    }));
    const [l] = A.letter(c, hu, '三千石够否？');
    await go(c, l._deliveryDay - A.day(c) + 1);
    const r = Array.from(log(c, hu).rows, (x) => [x.part, x.line, x.ok, x.why]);
    assert.equal(r.filter((x) => x[0] === '做').length, 3);
    assert.match(r[0][3], /不是完整的 JSON/); assert.equal(r[1][2], false); assert.equal(r[2][2], true);
    assert.ok(rows(c, hu, '书').some((x) => x.text === '辽饷之外，尚乞留意秦中。'));
    assert.deepEqual(r.filter((x) => x[0] === '对人').map((x) => [x[2], x[3]]), [[false, '缺缘由'], [true, '']]); assert.equal(hu._eventOpinions.length, opinions + 1);
    assert.match(r.filter((x) => x[0] === '常例')[0][3], /应法只有/);
    assert.deepEqual(Array.from(log(c, hu).lost), ['扮演想法']);
    const now = JSON.stringify((hu._memory || []).map((x) => x.event || x.text));
    assert.ok(now.startsWith(old.slice(0, -1)), '旧的一条没动'); assert.ok(now.includes('三千石还是少了'));
    say = (who) => A.block(who);
    G.actors.quota = [];                                             // 同一对人 30 日三轮，前头用完了
    const n = seen.length, [k] = A.letter(c, hu, '户部可有回文？');
    await go(c, k._deliveryDay - A.day(c) + 1);
    const q = seen.slice(n).filter((s) => s.who === '胡廷宴')[0].user;
    assert.match(section(q, '上回没办成的'), /做第1行：[^]*做第2行：[^]*对人第1行：缺缘由/); assert.match(q, /上回漏了扮演想法，这回别漏/);
    assert.match(q, /【上回扮他时的想法】\n照他的性子演\n/, '没交新的，还是上一次的');
    // 先压下、到日再摆到他手里的：信早进了他的言行，手上既给了全文，言行里就不再抄一遍
    G.actors.quota = []; c.TM.CourierLetters.hold(G, k.id, A.day(c) + 2, '等户部'); const m = seen.length;
    await go(c, 3);
    const again = seen.slice(m).filter((s) => s.who === '胡廷宴')[0].user;
    assert.match(section(again, '这回到他手里的'), /户部可有回文？/); assert.equal(again.split('户部可有回文？').length, 2);
  });

  await test('读不出、扮错人、网断了：改本地判断，不追问；写完了才被截断的照收', async () => {
    const outs = { 毕自严: () => '臣以为……', 孙承宗: () => A.block('袁崇焕', { note: '扮错了' }), 徐光启: () => { throw Error('网断了'); }, 杨鹤: (n) => ({ text: A.block(n, { note: '写完了' }) + '\n此外还想说', finish: 'length' }) };
    say = (who) => (outs[who] ? outs[who](who) : A.block(who));
    const names = Object.keys(outs), n = seen.length, ls = names.map((x) => A.letter(c, A.who(c, x), '各陈所见。', { urgency: 'extreme' })[0]);
    await go(c, Math.max(...ls.map((l) => l._deliveryDay)) - A.day(c) + 2);
    const of = (x) => G.actors.log.filter((r) => r.name === x && r.got.some((g) => ls.some((l) => 'letter:' + l.id === g.ref)))[0];
    assert.match(of('毕自严').failed, /没有照格式/); assert.match(of('孙承宗').failed, /扮成了别人：袁崇焕/); assert.ok(of('徐光启').failed); assert.equal(of('杨鹤').failed, undefined);
    for (const x of ['毕自严', '孙承宗']) assert.equal(seen.slice(n).filter((s) => s.who === x).length, 1, x + '只问一次');
    ls.slice(0, 3).forEach((l, i) => assert.ok(l._replyLetterId || l._replyDeclined || l._heldUntilDay != null, names[i] + '照例应了'));
    assert.ok(!JSON.stringify(A.who(c, '孙承宗')._memory || []).includes('扮错了'));
  });

  await test('各凭各的：没去过的地方出的事、发给别人的密信、别人的打算，他的请求里没有；明发的诏令过几日才听说', async () => {
    const d = await A.open('天启'), D = d.GM, X = d.TM.ActorModel, sun = A.who(d, '孙承宗'), wang = A.who(d, '王承恩');
    A.model(d, (who) => A.block(who)); quietDown(d);
    const f = { id: 'x', items: [{ id: 'i', ref: 'r', kind: '例行', day: 0, from: {}, title: '想一想', text: '没事' }] }, ask = (ch) => X.request(D, ch, f);
    d.TM.Acts.submit(D, { who: wang, kind: '自由', secret: true, title: '私藏信物', text: '王承恩把先帝遗诏的抄本藏进佛龛' });
    d.TM.Acts.byPlayer(D, { kind: '文', sub: '诏令', to: [{ type: 'realm', name: '有司' }], text: '蠲免陕西今年田赋', args: { carries: true } }, { call: 'edict:1' });
    assert.ok(!ask(sun).user.includes('佛龛')); assert.ok(ask(wang).user.includes('佛龛'), '自己做的自己记得');
    assert.ok(ask(wang).user.includes('蠲免陕西'), '就在京里，当日就听说');
    const far = D.chars.filter((x) => x.alive !== false && x.faction === sun.faction && ((n) => n > 8 && n < 20)(d.calcLetterDays(A.player(d).location, x.location, 'normal')) && !x._travelTo)[0];
    assert.ok(!ask(far).user.includes('蠲免陕西'), far.name + '在' + far.location + '，还没听说');
    await go(d, 25);
    assert.ok(ask(far).user.includes('蠲免陕西'), '过些日子听说了');
    // 消息册装上以后：先读它的，两边说的是同一件就不重写
    X.hearFrom((ch) => ({ world: [{ text: '蠲免陕西今年田赋' }], local: ch === far ? [{ text: '河堤决了口' }] : [] }));
    assert.equal(ask(far).user.split('蠲免陕西').length, 2); assert.match(section(ask(far).user, '当地都知道的'), /河堤决了口/); assert.ok(!ask(wang).user.includes('河堤'));
    X.hearFrom(null);
  });

  await test('手上有什么就能办什么：请求里给了库的编号，照抄回来就立得成单子；管一道的，下头州府的仓也归他管，不算越权', async () => {
    const d = await A.open('晚唐'), D = d.GM, K = d.TM.ActKinds, hold = (x) => (x.publicTreasury && x.publicTreasury.grain && x.publicTreasury.grain.stock) || 0;
    const ch = D.chars.filter((x) => x.alive !== false && !x.isPlayer && x.location).filter((x) => { const s = d.TM.Seat.of(x.id, D); return s && !s.ruler && s.charges.regions.length && K.storesOf(D, s).filter((r) => hold(r) > 9000).length > 1; })[0];
    assert.ok(ch); let store = '', sent = null;
    const got = A.model(d, (who, q) => {
      if (who !== ch.name) return A.block(who);
      const all = [...section(q.user, '手上有什么').matchAll(/的库（编号 ([^）]+)）：粮 /g)].map((m) => m[1]); store = all.slice(-1)[0];
      assert.ok(all.length > 1 && all.length <= 5); assert.match(section(q.user, '他能做的'), /"sub":"开仓"/);
      return A.block(who, { acts: [sent = { kind: '动', sub: '开仓', args: { store }, to: [{ type: 'region', name: ch.location }], amounts: { grain: 1200 }, text: '青黄不接，先赈饥户' }] });
    });
    quietDown(d);
    d.TM.CourierLetters.dispatch(D, { fromChar: A.player(d), toChar: ch, content: '所部饥，可便宜赈济。', letterType: 'formal_edict', urgency: 'extreme' });
    for (let i = 0; i < 20 && !rows(d, ch, '动').length; i++) await go(d, 1);
    const act = rows(d, ch, '动')[0];
    assert.ok(act && act.receipt.ok, JSON.stringify([got.length, sent, act && act.receipt.whyNot, D.actors && D.actors.log.slice(-1)[0]])); assert.equal(act.args.store, store);
    assert.equal(act.receipt.over, undefined); assert.match(d.TM.Acts.pending(D).find((p) => p.act.id === act.id).suspense.title, /^开仓1200石粮.*办成怎样$/);
    assert.notEqual(store, d.TM.Seat.of(ch.id, D).charges.regions[0].id, '开的是下头那一处');
  });

  await test('往哪去、贴在哪写成字串也认；裁判先前替他拿过的主意，他自己认账', async () => {
    const d = await A.open('天启'), D = d.GM, wei = A.who(d, '魏忠贤'), huang = A.who(d, '皇太极');
    D._refereeMoves = [{ turn: 1, who: '魏忠贤', faction: '明朝廷', what: '遣人把厂库账册另抄一份', open: true, outcome: '还没有了' }, { turn: 1, who: '后金', faction: '后金', what: '后金遣使探朝鲜口风', open: false, outcome: '了了：使者已回' }];
    const got = A.model(d, (who) => A.block(who, who !== '魏忠贤' ? {} : { acts: [{ kind: '行', to: ['通州'], text: '出京避一避风头' }, { kind: '文', sub: '告示', title: '禁谣言', to: ['京师'], text: '京师内外，毋得妄传。' }] }));
    quietDown(d);
    d.TM.CourierLetters.dispatch(D, { fromChar: A.player(d), toChar: huang, content: '通好。', letterType: 'personal', urgency: 'extreme' });
    d.TM.CourierLetters.dispatch(D, { fromChar: huang, toChar: wei, content: '闻公久矣。', letterType: 'personal', urgency: 'extreme' });
    for (let i = 0; i < 40 && !(got.some((g) => g.who === '魏忠贤') && got.some((g) => g.who === '皇太极')); i++) await go(d, 1);
    await go(d, 1);
    const ask = (n) => got.filter((g) => g.who === n)[0].user;
    assert.match(ask('魏忠贤'), /拿主意：「遣人把厂库账册另抄一份（还没有了）」/); assert.match(ask('皇太极'), /后金遣使探朝鲜口风/); assert.ok(!ask('魏忠贤').includes('探朝鲜口风'));
    assert.deepEqual(Array.from(rows(d, wei), (r) => [r.kind, r.receipt.ok, r.receipt.whyNot || '']), [['行', true, ''], ['文', true, '']]);
  });

  await test('一个人只有一份人设：开了自己动，问对、上朝扮他读的也是这一份', async () => {
    assert.equal(c.TM.Person.on(), true); assert.notEqual(c.P.conf.personUnifiedEnabled, true);
    c.P.conf.actorsEnabled = false; assert.equal(c.TM.Person.on(), false); c.P.conf.actorsEnabled = true;
    const core = c.TM.Person.coreText(hu);
    assert.ok(seen.filter((s) => s.who === '胡廷宴').slice(-1)[0].user.includes(core.split('\n')[1])); assert.ok(c.TM.Person.brief(hu, { occasion: 'wendui', detail: 'full' }).includes(core.split('\n')[1]));
  });

  await test('录制接在下一回合上：点「过回合」时收口，钟再走另起一段；关着「人物自己动」一样都不录', async () => {
    const R = c.TM.TurnRecorder, before = R.lead();
    assert.ok(before && before.calls.length > 3);
    assert.equal(R.begin({ transactionId: 't' }), true); R.finish('committed', { transactionId: 't' });
    assert.equal(R.last().lead, before); assert.ok(before.toDay >= before.fromDay); assert.equal(R.lead(), null);
    c.P.conf.actorsEnabled = false; await A.go(c, 2, { call: null }); assert.equal(R.lead(), null);
    c.P.conf.actorsEnabled = true; await go(c, 1); assert.ok(R.lead().fromDay > before.fromDay);
  });

  console.log('\n[smoke-actor-model] ' + passed + ' 过' + (failures.length ? '，' + failures.length + ' 没过：' + failures.join('；') : ''));
  process.exit(failures.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
