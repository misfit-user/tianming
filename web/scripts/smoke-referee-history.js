#!/usr/bin/env node
// scripts/smoke-referee-history.js — 裁判的成史（推演两分·推5）
//
// 天启真开局，令真落账，看史官拿到什么、写出来的进没进史记册。史官是桩：断言的是给他的素材（只有传到玩家这里的）、交回来怎么收、
// 写了账上没有的事怎么退、调不通怎么照账直书、路远的事到了那天才进史、不是君主的人只看得见他知道的。末了真过一回合看史记册。
'use strict';
const assert = require('assert/strict');
const { open, who } = require('./lib-referee-opening');
const T = require('./lib-referee-turn');

let pass = 0, fail = 0;
const only = process.argv[2];
async function test(name, fn) {
  if (only && !name.includes(only)) return;
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}
const SCROLL = { 标题: '逐珰起旧安朝局，减赋赈饥慰远黎', 时政记: '陛下本回合颁诏二道：其一起用韩爌，其二发内帑赈陕。【朝政】韩爌入阁为首辅，代黄立极。【民生】内帑银十万两发往陕西，巡抚胡廷宴奏称饥民渐有生意。', 总结: '枢机易手，赈使在途', 实录: '是月，上以韩爌为首辅。发内帑银十万两赈陕西。', 史臣曰: '去一相而朝局动色，发一帑而秦民望生。', 一句话: '韩爌入阁，内帑赈陕', 近况: '新阁初立，阉党侧目', 内心: '朕能信他几分？' };
const scroll = (more) => ({ ok: true, usage: { input: 10, output: 5 }, text: Object.entries(Object.assign({}, SCROLL, more)).map(([k, v]) => '<<<' + k + '>>>\n' + v).join('\n') });

/** 一局、一张案单：items 立案，会写账的调用照件办 */
function court(c, items) {
  const R = c.TM.Referee, w = R.Writes.create(), docket = R.Docket.create(items);
  const book = R.seenBook(() => true); let seq = 0;
  const on = (id) => (name, input) => {
    docket.activate(id);
    const ctx = () => { const rid = 'r' + (++seq); return { docket, round: seq, receiptId: rid, seen: book.bind(rid, seq) }; }, tool = w.tools.find((t) => t.name === name), arg = Object.assign({ reason: '奉诏' }, input);
    let r = tool.handler(arg, ctx()); if (!r.ok && /写前先看/.test(r.reason)) r = tool.handler(arg, ctx());
    assert(r.ok && r.changed, r.reason); return r;
  };
  const close = (id, account, more) => { const r = w.closeMatter({ docket, round: ++seq, receiptId: 'c' + seq }, id, Object.assign({ account, result: '已办' }, more)); assert(r.ok, r.reason); };
  const history = async (historian) => { const asked = []; const out = await R.Harness.compileHistory(c.GM, { meta: {}, input: {} }, { docket, writes: w }, { historianCall: async (conv) => { asked.push(JSON.parse(JSON.stringify(conv))); return historian(asked.length, conv); } }, null); return { out, asked, seen: asked.length ? asked[0].messages[0].text : '' }; };
  return { on, close, history, w, docket };
}
const ORDER = { id: 'm1', title: '玩家诏令', kind: 'order', known: true, orders: ['起用韩爌为内阁首辅；发内帑银十万两赈济陕西'] };
const obey = (k) => {
  k.on('m1')('office', { kind: '任命', who: '韩爌', post: '内阁首辅', replace: '黄立极' });
  k.on('m1')('treasury', { kind: '支出', account: '内帑', resource: '银', amount: 100000, name: '赈济陕西' });
};

(async () => {
  const c = await open('天启');

  await test('史官拿到的：诏令原文和着落、落了账的实数、臣下的奏报、公开的消息；暗案、心性、别家的事、编号都不给', async () => {
    const k = court(c, [ORDER, { id: 'm2', title: '陕西大饥荒', known: true }, { id: 'm3', title: '某人密谋', known: false }, { id: 'm4', title: '边事', known: true }]);
    obey(k);
    k.on('m1')('edit', { edits: [{ path: 'fiscalConfig.customTaxes.辽饷加派.nominalRate', op: 'set', value: 0.008 }] });
    k.on('m2')('edit', { edits: [{ path: 'place.西安府.minxin', op: 'add', value: 3 }] });
    k.on('m2')('edit', { edits: [{ path: 'chars.胡廷宴.loyalty', op: 'add', value: -3 }] });
    k.on('m3')('edit', { edits: [{ path: 'place.太原府.minxin', op: 'add', value: -4 }] });
    k.on('m4')('edit', { edits: [{ path: 'armies.后金·两黄旗(汗亲领).morale', op: 'add', value: 1 }, { path: 'armies.关宁军主力.morale', op: 'add', value: 4 }] });
    k.on('m4')('affinity', { a: '崔呈秀', b: '杨鹤', way: '疏远', degree: '中', reason: '暗中结怨' });
    k.on('m4')('message', { layer: 'world', text: '户部张榜减派', origin: '户部', evidence: '诏令' });
    k.close('m1', '韩爌任内阁首辅，内帑银十万两已发。', { report: '黄立极奏称首辅之位愿让贤，户部奏称赈银已出京' });
    k.close('m2', '赈济稍缓，民心略回。'); k.close('m3', '密谋未发。', { report: '密谋者自云事秘' }); k.close('m4', '边军操练。');
    const { seen, asked, out } = await k.history(() => scroll());
    assert.equal(asked.length, 1);
    [/起用韩爌为内阁首辅；发内帑银十万两赈济陕西」：已办/, /韩爌任内阁·首辅/, /内帑支银 100000 两（赈济陕西）/, /辽饷加派·税率由 0\.009 改为 0\.008/, /奏称：黄立极奏称首辅之位愿让贤/, /陕西大饥荒：西安府·民心由 \d+ 改为 \d+/,
      /关宁军主力·士气由/, /户部：户部张榜减派/, /内帑：期初银|内帑：现存银/].forEach((re) => assert.match(seen, re));
    [/密谋|太原府/, /两黄旗/, /胡廷宴·|忠诚/, /崔呈秀|杨鹤/, /fiscalConfig|customTaxes|r\d+〕|morale/, /引擎照/].forEach((re) => assert.doesNotMatch(seen, re));
    assert.equal(out.historianFallback, false);
    assert.deepEqual([out.result.szjTitle, out.result.shiluText, out.result.zhengwen, out.result.playerStatus], [SCROLL.标题, SCROLL.实录, SCROLL.史臣曰, SCROLL.近况]);
    assert(out.result.shizhengji.startsWith(SCROLL.时政记));
    assert(out.result.personnelChanges.some((p) => p.name === '韩爌' && /首辅/.test(p.change)));
  });

  await test('写了账上没有的事：退回去点明哪几处，改好的收；屡改不掉的照收，标「史笔待核」', async () => {
    const lie = { 时政记: SCROLL.时政记 + '【吏治】崔呈秀伏诛，发太仓银五十万两犒赏三军。' };
    const k = court(c, [Object.assign({}, ORDER, { orders: ['发内帑银一万两赈济陕西'] })]);
    k.on('m1')('treasury', { kind: '支出', account: '内帑', resource: '银', amount: 100000, name: '再赈陕西' });
    k.close('m1', '内帑银已发。');
    const honest = { 时政记: '陛下本回合颁诏一道，发内帑赈陕西。【民生】内帑银十万两发往陕西，户部奏称已出京，途中驿马艰难，尚无回文。', 实录: '发内帑银十万两赈陕西。', 史臣曰: '' };
    const good = await k.history((n) => scroll(n === 1 ? Object.assign({}, honest, { 时政记: honest.时政记 + '发太仓银五十万两犒赏三军。' }) : honest));
    assert.equal(good.asked.length, 2);
    assert.match(good.asked[1].messages[2].text, /账上没有，不能写成发生过：.*500000 两/);
    assert.deepEqual([...good.out.historyDoubts], []); assert.doesNotMatch(good.out.result.shizhengji, /五十万/);
    const bad = await k.history(() => scroll(Object.assign({}, honest, { 时政记: honest.时政记 + lie.时政记.slice(-30) })));
    assert.equal(bad.asked.length, 2);
    assert(bad.out.historyDoubts.length >= 1);
    assert.match(c.TM.Referee.Harness.formatOutcomeBadge({ docketSummary: { total: 1, closed: 1 }, historyDoubts: bad.out.historyDoubts }), /史笔待核 \d 处/);
  });

  await test('没办成的令，史官不写也写在篇末；断在半截的接着写完；调不通、交不出来的照账直书', async () => {
    const make = () => { const k = court(c, [Object.assign({}, ORDER, { orders: ['发内帑银九万两赈济山西'] })]); k.close('m1', '内廷把持，未能奉行。', { result: '未办成', report: '司礼监奏称内库空虚' }); return k; };
    const a = await make().history(() => scroll({ 时政记: '陛下本回合颁诏发帑赈晋。司礼监奏称内库空虚，诏书留于内廷，至月终未见一两出库，晋省守臣日日望赈。', 实录: '', 史臣曰: '' }));
    assert.match(a.seen, /未办成；没有落实的：拨银 90000 两/); assert.match(a.out.result.shizhengji, /诏令「发内帑银九万两赈济山西」未办成，没有落实的：拨银 90000 两/);
    const b = await make().history((n) => (n === 1 ? { ok: true, stop: 'max_tokens', text: '<<<标题>>>\n甲乙\n<<<时政记>>>\n陛下本回合颁诏发帑赈晋，司礼监奏称内库空虚，诏书留于内廷，至月终未见一两出库，' } : { ok: true, stop: 'end_turn', text: '晋省守臣日日望赈。\n<<<实录>>>\n诏赈山西，未行。' }));
    assert.match(b.out.result.shizhengji, /未见一两出库，\s*晋省守臣日日望赈。/); assert.equal(b.out.result.shiluText, '诏赈山西，未行。');
    for (const broken of [() => { throw Error('断网'); }, () => ({ ok: true, text: '不成卷' }), () => ({ ok: false })]) {
      const x = await make().history(broken);
      assert.equal(x.out.historianFallback, true); assert(x.out.historianError);
      assert.match(x.out.result.shizhengji, /诏令「发内帑银九万两赈济山西」未办成。奏称：司礼监奏称内库空虚/); assert.doesNotMatch(x.out.result.shizhengji, /〔|m1/);
    }
  });

  await test('路远的事：这一段到不了京，不进这篇；到了那天才进史，只进一次', async () => {
    c.GM._refereeLateNews = [];
    const k = court(c, [{ id: 'm1', title: '南疆', known: true }]);
    k.on('m1')('edit', { edits: [{ path: 'place.云南府.minxin', op: 'add', value: 2 }, { path: 'place.保定府.minxin', op: 'add', value: 2 }] }); k.close('m1', '滇中稍安。');
    const now = await k.history(() => scroll());
    assert.match(now.seen, /保定府/); assert.doesNotMatch(now.seen, /云南府/);
    assert.equal(c.GM._refereeLateNews.length, 1);
    const clock = c.TM.SimTime.now, later = () => court(c, [{ id: 'm1', title: '别事', known: true }]).history(() => scroll());
    c.TM.SimTime.now = (g) => clock(g) + 30;
    try { assert.match((await later()).seen, /云南府驿报迟到.*云南府·民心由/); assert.equal(c.GM._refereeLateNews.length, 0); } finally { c.TM.SimTime.now = clock; }
  });

  await test('玩家不是君主：写本人年谱，只给他知道的，国库的数不给', async () => {
    const hu = who(c, '胡廷宴'), old = c.GM.chars.find((x) => x.isPlayer), wasInfo = c.GM.playerInfo, wasId = c.GM.playerCharacterId;
    old.isPlayer = false; hu.isPlayer = true; c.GM.playerCharacterId = hu.id; c.GM.playerInfo = Object.assign({}, wasInfo || c.P.playerInfo, { characterId: String(hu.id), characterName: hu.name, playerRole: '地方官', leaderIsPlayer: false });
    try {
      assert.equal(c.TM.PerspectiveInfer.isSovereignMode(c.GM), false);
      const k = court(c, [Object.assign({}, ORDER, { orders: ['开仓放赈'] }), { id: 'm2', title: '辽东边事', known: true }]);
      k.on('m2')('edit', { edits: [{ path: 'armies.关宁军主力.morale', op: 'add', value: 1 }] }); k.close('m1', '仓已开。', { report: '同知回禀已开仓' }); k.close('m2', '辽东练兵。');
      const { seen } = await k.history(() => scroll());
      assert.match(seen, /本人年谱/); assert.match(seen, /开仓放赈/); assert.doesNotMatch(seen, /关宁军|国库：/);
    } finally { old.isPlayer = true; hu.isPlayer = false; c.GM.playerInfo = wasInfo; c.GM.playerCharacterId = wasId; }
  });

  await test('真过一回合：史官写的进了史记册——标题、时政记、实录、史臣曰、近况、人事，各归各的', async () => {
    const act = (n, api) => {
      if (n === 1) return [['office', { kind: '任命', who: '韩爌', post: '内阁首辅', replace: '黄立极', reason: '奉诏起用' }], ['treasury', { kind: '支出', account: '内帑', resource: '银', amount: 100000, name: '赈济陕西', reason: '奉诏' }]];
      return T.results({ said: api.said }, 'closeMatter').length ? null : [['closeMatter', { matter: api.order, account: '韩爌任内阁首辅，内帑银十万两已发。', result: '已办', report: '陕西巡抚胡廷宴奏称饥民渐有生意' }]];
    };
    const r = await T.turn(act, { order: ORDER.orders[0], looks: [['inspect_politics', { kind: 'office', ref: '内阁' }], ['inspect_politics', { kind: 'fiscal' }], ['inspect_person', { who: '韩爌' }]], historian: () => scroll() });
    assert.match(r.asked[0].messages[0].text, /奏称：陕西巡抚胡廷宴奏称饥民渐有生意/);
    const h = r.history;
    assert.deepEqual([h.szjTitle, h.szjSummary, h.shilu, h.zhengwen, h.playerStatus], [SCROLL.标题, SCROLL.总结, SCROLL.实录, SCROLL.史臣曰, SCROLL.近况]);
    assert(h.shizhengji.startsWith(SCROLL.时政记) && h.html.includes('韩爌入阁为首辅'));
    assert(JSON.stringify(h.personnel).includes('韩爌'));
    assert.doesNotMatch(r.badge, /待核/);
  });

  console.log('\nsmoke-referee-history: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
