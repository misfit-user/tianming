#!/usr/bin/env node
// scripts/smoke-referee-doer-told.js — 人物自己办的事，结案给他一句他能知道的结果
//
// 天启真开局，真的案卷和防泄闸。单子册由演员线管（GM.acts），这里照它的样子摆两张单子。
// 锁：编号和数照原样进案卷；是谁办的认单子上的人；裁判写的那句记在件上；夹带他不知道的内情就不记、别的照结；他自己的暗事说得；没写也不拦。
'use strict';
const assert = require('assert/strict');
const { open } = require('./lib-referee-opening');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}
(async () => {
  const c = await open('天启'), G = c.GM, R = c.TM.Referee;
  const [he, other] = G.chars.filter((x) => !x.isPlayer && x.alive !== false && x.name.length === 3);
  const slip = (n, who, title, text, secret) => ({ key: 'act:t:' + n + '#s1', act: { id: 'act:t:' + n, who: { id: who.id, name: who.name } }, title, text, secret });
  const slips = [slip(0, he, '开仓3000石粮赈延安', '单子 act:t:0 当天只立了案，粮一样没动。单子上写明：grain 3000，store div_pref_ming_11_15'), slip(1, other, '夜遣心腹', '单子 act:t:1 暗中办的，遣人往码头毁掉三箱私盐账册', true)];
  const real = c.TM.Matters.inspect;
  G.acts = { rows: slips.map((s) => ({ id: s.act.id, who: s.act.who, receipt: { suspense: [{ id: '#s1', state: '待判' }] } })) };
  c.TM.Matters.inspect = function(g, o) {
    const got = real.call(c.TM.Matters, g, o);
    got.candidates = got.candidates.concat(slips.map((s) => ({ key: 'act:' + s.key, status: 'open', title: s.act.who.name + '·' + s.title, summary: s.text, materials: [], origin: { kind: 'actor', source: 'act', ref: s.key }, stakeholders: [], keys: ['act:' + s.key], secret: !!s.secret })));
    return got;
  };
  const start = () => {
    const asm = R.Casebook.assemble(G, c.P, { edicts: { 政务: '着诸司各守其职。' }, includeFacets: false, requireMemo: false });
    const ctx = { docket: asm.docket, receipts: () => [], book: {}, note() {} }, tool = (n) => asm.tools.find((t) => t.name === n);
    const of = (word) => asm.docket.items().find((i) => i.title.includes(word));
    return { asm, of, call: async (n, input) => tool(n).handler(input, ctx) };
  };

  await test('案卷里编号和数照原样；写明是谁自己办的', async () => {
    const d = start(), it = d.of('开仓3000石'), r = await d.call('openMatter', { matter: it.id });
    assert(r.ok, r.reason); assert.match(r.text, /act:t:0 /); assert.match(r.text, /store div_pref_ming_11_15/); assert.match(r.text, new RegExp(he.name + '自己办的事，还不知道结果'));
    assert.deepEqual(JSON.parse(JSON.stringify(it.doers)), [{ id: he.id, name: he.name }]); assert.deepEqual(d.of('各守其职').doers.length, 0);
  });

  await test('没写 told 不拦，只提一句；写了的记在件上，改口照后一次的', async () => {
    const d = start(), id = d.of('开仓3000石').id;
    let r = await d.call('closeMatter', { matter: id, account: '粮发了一半，书吏私匿账页。', result: '部分落实' });
    assert(r.ok, r.text); assert.match(r.text, new RegExp(he.name + '还不知道结果')); assert.equal(d.asm.docket.get(id).status, 'closed');
    r = await d.call('closeMatter', { matter: id, account: '粮发了一半，书吏私匿账页。', result: '部分落实', told: '粮只发下去一半，延安还在催。' });
    assert.doesNotMatch(r.text, /不知道结果/); assert.equal(d.asm.docket.get(id).told, '粮只发下去一半，延安还在催。');
    r = await d.call('closeMatter', { matter: d.of('各守其职').id, account: '无事', result: '已办', told: '这句没有人要看' });
    assert.equal(d.asm.docket.get(d.of('各守其职').id).told, '');
  });

  await test('夹带他不知道的内情，那一句不记，别的照结；他自己的暗事说得，旁人听不得', async () => {
    (other._memory = other._memory || []).push({ event: '与商人密约八月十五夜焚毁南仓粮册', type: 'scheme', secret: true, turn: G.turn });
    const d = start(), mine = d.of('开仓3000石').id, dark = d.of('夜遣心腹').id;
    for (const said of ['粮发了，只是有人与商人密约八月十五夜焚毁南仓粮册。', '粮发了。听说有人遣人往码头毁掉三箱私盐账册。']) {
      const r = await d.call('closeMatter', { matter: mine, account: '照发', result: '已办', told: said });
      assert(r.ok); assert.match(r.text, /不该知道的内情/); assert.deepEqual([d.asm.docket.get(mine).status, d.asm.docket.get(mine).told], ['closed', '']);
    }
    const r = await d.call('closeMatter', { matter: dark, account: '没有人察觉', result: '已办', told: '遣人往码头毁掉三箱私盐账册，办妥了，与商人密约八月十五夜焚毁南仓粮册的事也没有走漏。' });
    assert(r.ok); assert.doesNotMatch(r.text, /不该知道/); assert.match(d.asm.docket.get(dark).told, /办妥了/);
    assert.equal(d.asm.docket.get(dark).known, false);
  });
  console.log('\nsmoke-referee-doer-told: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
