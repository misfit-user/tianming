#!/usr/bin/env node
// scripts/smoke-referee-write-edit-fold.js — 窄工具并进通用改账以后，原来能改的照样改得动（推演两分·推2b 做减法）
//
// 三部官方剧本真开局。党派、灾异、户口、实力、取士名额原来各有一个小工具，现在都走 edit，照主人的门落：
//   两本账一起写的两本都动，两头都记的两头都有；认不出的、不合规矩的整笔不落，回执说得出缘由。
// 末了核一遍颁诏时附的原意摆进了案单：诏文写得再花，数照附的办。
'use strict';
const assert = require('assert/strict');
const { open, desk } = require('./lib-referee-opening');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}
const has = (list, name) => (list || []).some((x) => (x && x.name || x) === name);

(async () => {
  for (const scenario of ['天启', '绍宋', '晚唐']) {
    const c = await open(scenario), G = c.GM, PLACE = 'place.' + { 天启: '顺天府', 绍宋: '开封府', 晚唐: '京兆府·长安' }[scenario];
    const edit = (path, op, value) => desk(c).call('edit', { edits: [Object.assign({ path, op }, value === undefined ? {} : { value })], reason: '奉诏' });
    const ok = (...a) => { const r = edit(...a); assert(r.ok && r.changed, a[0] + '：' + r.text); return r.text; };
    const no = (why, ...a) => { const was = JSON.stringify([G.parties, G.partyState, G.facs, G.adminHierarchy, c.P.keju]); const r = edit(...a); assert(!r.ok, a[0] + ' 不该落'); assert.match(r.text, why); assert.equal(JSON.stringify([G.parties, G.partyState, G.facs, G.adminHierarchy, c.P.keju]), was, a[0] + '：没落也动了账'); };
    const party = (n) => G.parties.find((p) => p.name === n), book = (n) => G.partyState[n];
    const A = G.parties[0].name, B = G.parties.find((p) => p.name !== A && !['allies', 'enemies', 'rivals'].some((k) => (G.parties[0][k] || []).some((x) => String(x && x.name || x).startsWith(p.name.split(/[（(]/)[0]))) &&
      !(book(A).alliedWith || []).concat(book(A).conflictWith || []).includes(p.name)).name;

    await test(scenario + '·党派：势力两本账一起动；盟敌两头都记、撤了两头都撤；主张立成居首的目标；党魁换人连位阶一起换；没有的党、没有的人不落', async () => {
      const was = party(A).influence;
      ok('parties.' + A + '.influence', 'add', -6);
      assert.deepEqual([party(A).influence, book(A).influence, book(A)._synced_influence], [was - 6, was - 6, was - 6]);
      ok('parties.' + A + '.allies', 'push', B);
      assert(has(party(A).allies, B) && has(party(B).allies, A) && has(book(A).alliedWith, B) && has(book(B).alliedWith, A), '结盟没有两头都记');
      ok('parties.' + A + '.allies.' + B, 'remove');
      assert(![party(A).allies, book(A).alliedWith].some((l) => has(l, B)) && ![party(B).allies, book(B).alliedWith].some((l) => has(l, A)), '散盟没有两头都撤');
      no(/没有「无此党」这一党；写党名，有：/, 'parties.' + A + '.enemies', 'push', '无此党');
      ok('parties.' + A + '.currentAgenda', 'set', '请罢边饷加派');
      const top = party(A).goals.filter((x) => x.kind === 'currentAgenda').sort((x, y) => y.priority - x.priority)[0];
      assert.deepEqual([party(A).currentAgenda, top.text], ['请罢边饷加派', '请罢边饷加派']);
      const old = party(A).leader, heir = G.chars.find((x) => x.alive !== false && x.party && x.name !== old && String(x.party).startsWith(A.split(/[（(]/)[0])).name;
      ok('parties.' + A + '.leader', 'set', heir);
      const chiefs = G.chars.filter((x) => /^(?:党魁|首领|魁首)/.test(x.partyRank || '') && String(x.party || '').startsWith(A.split(/[（(]/)[0])).map((x) => x.name);
      assert.deepEqual([party(A).leader, ...chiefs], [heir, heir], old + '卸了，位阶上也只该有一个党魁');
      no(/没有「无名氏」这个在世的人/, 'parties.' + A + '.leader', 'set', '无名氏');
    });

    await test(scenario + '·实力：照常加减；归零指给 fall；已经亡了的不收；会战里引擎扣过的不再扣一遍，加还是可以加', async () => {
      const mine = c.TM.Referee.Writes.playerFac(), f = G.facs.find((x) => x !== mine && x.strength > 20).name, at = 'facs.' + f + '.strength', side = () => G.facs.find((x) => x.name === f), was = side().strength;
      ok(at, 'add', -3);
      assert.equal(side().strength, was - 3);
      no(/归零就是亡了，用 fall/, at, 'set', 0);
      G._battleSettledFactions = [{ faction: f, turn: G.turn, strengthDelta: -4 }];
      no(/会战里已经扣过了/, at, 'add', -3);
      ok(at, 'add', 2);
      delete G._battleSettledFactions;
      side().destroyed = true;
      no(/已经亡了/, at, 'add', 1);
      delete side().destroyed;
    });

    await test(scenario + '·一处的户口：口数动，丁、户照比例跟着动；负数不收', async () => {
      const at = PLACE, read = () => c.TM.Referee.Paths.find(G, at).hits[0].value.populationDetail, was = JSON.parse(JSON.stringify(read())), half = Math.round(was.mouths / 2);
      ok(at + '.populationDetail.mouths', 'set', half);
      const now = read();
      assert.equal(now.mouths, half);
      ['ding', 'households'].forEach((k) => assert(Math.abs(now[k] - was[k] * half / was.mouths) <= 1, k + ' 没跟着动：' + was[k] + ' → ' + now[k]));
      no(/口数写整数，不小于 0|同类没有负数/, at + '.populationDetail.mouths', 'set', -5);
    });

    await test(scenario + '·灾异：立进区划状态那本账，有期限；同名的不重立，缺名的不收；撤得掉', async () => {
      const at = PLACE, div = () => c.TM.Referee.Paths.find(G, at).hits[0].value, list = () => c.TM.RegionStatus.list(div()).map((x) => [x.name, x.kind, x.econPct, x.expiresDay != null || x.expiresTurn != null]);
      const drought = { name: '大旱', kind: 'disaster', econPct: -0.3, minxinPerTurn: -1, durationDays: 180 };
      ok(at + '.statusEffects', 'push', drought);
      assert.deepEqual([...list().filter((x) => x[0] === '大旱')].map((x) => [...x]), [['大旱', 'disaster', -0.3, true]]);
      no(/已有「大旱」/, at + '.statusEffects', 'push', drought);
      no(/写成 \{name/, at + '.statusEffects', 'push', { kind: 'disaster' });
      ok(at + '.statusEffects.大旱', 'remove');
      assert.equal(list().filter((x) => x[0] === '大旱').length, 0);
    });

    await test(scenario + '·取士名额：剧本写没写都改得动，写成字的不收', async () => {
      const was = c.P.keju.quotaPerExam;
      assert.equal(was === undefined, scenario === '绍宋', '开局的样子变了，这条要重看');
      ok('keju.quotaPerExam', 'set', 400);
      ok('keju.quotaPerExam', 'add', -10);
      assert.equal(c.P.keju.quotaPerExam, 390);
      no(/原来是数/, 'keju.quotaPerExam', 'set', '四百');
    });

    if (scenario === '天启') await test('颁诏时附的原意摆进案单：诏文没写数，材料里写着从多少改到多少、改哪一处；没附的不写', async () => {
      const I = c.TM.EdictConfirmedIntent, text = '国家取士，务在得人。其令礼部酌增科额，以广贤路。';
      G.running = true;
      const review = I.open(G), token = I.prepare(review.ticket, { kind: 'quota', to: 450 }, text);
      const rec = { id: 'edict-' + G.turn + '-1766966400000-1', buildingOrderRefs: [], buildingBindingText: '', turn: G.turn, time: '天启七年', text, status: 'promulgated', source: 'polish', style: 'elegant', styleLabel: '典雅', polishVersion: 1, _chainEffects: [] };
      rec._confirmedEdictIntent = I.bind(token, rec);
      G.edicts = (G.edicts || []).concat([rec]);
      c.TM.EdictOutcomes.collect(G, { decree: text }, G.turn);
      const of = (t) => c.TM.Referee.Orders.rows(G, { decree: t }).map((r) => r.materials.join('\n')).join('\n');
      assert.match(of(text), /颁诏时附的原意，照这个办】每科取士 390 人改为 450 人（edit set keju\.quotaPerExam）/);
      assert.doesNotMatch(of('着礼部整饬学政。'), /附的原意/);
    });
  }
  console.log('[smoke-referee-write-edit-fold] ' + pass + ' pass / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
