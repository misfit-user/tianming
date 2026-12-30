#!/usr/bin/env node
// scripts/smoke-referee-local-stores.js — 地方的库只有一本：在最底下那一层，道、省的数是加起来的
//
// 起因：开局只给省、道立了库，府州没立，头一次汇总就把省里的存粮存银盖成零；裁判从省、道的库落的账，过一回结算又变回来；
//   天启的府州另抄了一份名录，账本当成重名，认不出是哪一处。
// 三部剧本真开局：各方每一处都认得、都有数，合计等于剧本写的；从省里支、给省里拨、指明一府支，结算几回、存一回再读，数都在，只动一回。
'use strict';
const assert = require('assert/strict');
const { open, desk, stock } = require('./lib-referee-opening');

let fails = 0;
const RES = ['money', 'grain', 'cloth'], kids = (n) => ['divisions', 'children', 'subs', 'subRegions'].flatMap((k) => (Array.isArray(n[k]) ? n[k] : []));
const leaves = (n) => (kids(n).length ? kids(n).flatMap(leaves) : [n]);
const sideOf = (c, key) => { const root = c.GM.adminHierarchy[key]; return key === 'player' ? c.GM.facs.find((f) => f.isPlayer) : c.GM.facs.find((f) => f.id === (root.factionId || key) || f.name === key); };

async function run(scenario) {
  const c = await open(scenario), G = c.GM, B = c.TM.FactionBooks, me = sideOf(c, 'player'), mine = G.adminHierarchy.player.divisions;
  const test = (name, fn) => { try { fn(); console.log('PASS ' + scenario + '·' + name); } catch (e) { fails++; console.error('FAIL ' + scenario + '·' + name + '\n' + String(e && e.stack || e).slice(0, 700)); } };
  const settle = () => { c.IntegrationBridge.aggregateRegionsToVariables(); c.IntegrationBridge.init(); };
  const at = (n, k, side) => stock(c, (side || me).name, 'province:' + n.id, k);
  const adds = (n, k) => leaves(n).reduce((s, x) => s + ((x.publicTreasury && x.publicTreasury[k] && x.publicTreasury[k].stock) || 0), 0);
  const province = mine.filter((n) => kids(n).length > 2 && at(n, 'grain') > 50000).sort((a, b) => at(b, 'grain') - at(a, 'grain'))[0], one = leaves(province).sort((a, b) => at(b, 'grain') - at(a, 'grain'))[0];

  test('各方每一处的库都认得，省、道的数是底下加起来的，和剧本写的一样', () => {
    const bad = [];
    Object.keys(G.adminHierarchy).forEach((key) => {
      const fac = sideOf(c, key), root = G.adminHierarchy[key]; if (!fac || !root || !Array.isArray(root.divisions)) return;
      root.divisions.forEach((top) => {
        leaves(top).forEach((n) => { const r = B.account(G, { id: fac.id }, 'province:' + n.id); if (!r.ok) bad.push(fac.name + '·' + n.name + '：' + r.reason); });
        if (!top.publicTreasuryInit || !kids(top).length || !B.account(G, { id: fac.id }, 'province:' + top.id).ok) return;
        RES.forEach((k) => { if (at(top, k, fac) !== adds(top, k)) bad.push(top.name + k); const wrote = leaves(top).reduce((s, x) => s + ((x.publicTreasuryInit || {})[k] || 0), 0); if (key === 'player' && top.publicTreasury[k].stock !== wrote) bad.push(top.name + '底下剧本共写 ' + k + ' ' + wrote + '，开局成了 ' + top.publicTreasury[k].stock); });
      });
    });
    // 易了主的地方归现在的主人，别的都该认得
    assert.deepEqual(bad.filter((t) => !/不归该势力|无法确认地方库的现属势力/.test(t)), []);
  });

  test('从省里支粮：分到各处，结算几回、存读一回都在，只扣一回；事件里写地名、只写一条', () => {
    const was = at(province, 'grain'), elsewhere = mine.reduce((s, n) => s + (n === province ? 0 : adds(n, 'grain')), 0), log = G.evtLog.length;
    const r = desk(c).call('treasury', { kind: '支出', account: province.name, resource: '粮', amount: 12345, name: '开仓赈饥', reason: '奉诏' });
    assert(r.ok, r.text); assert.match(r.text, /分在 \d+ 处：/);
    const said = G.evtLog.slice(log).filter((e) => e.type === '财政');
    assert.deepEqual([said.length, said[0].text], [1, province.name + '库出粮 12345（开仓赈饥）']);
    for (let i = 0; i < 3; i++) settle();
    assert.deepEqual([at(province, 'grain'), province.publicTreasury.grain.stock, mine.reduce((s, n) => s + (n === province ? 0 : adds(n, 'grain')), 0)], [was - 12345, was - 12345, elsewhere]);
    G.adminHierarchy = JSON.parse(JSON.stringify(G.adminHierarchy)); settle();
    const back = G.adminHierarchy.player.divisions.find((n) => n.id === province.id);
    assert.equal(back.publicTreasury.grain.stock, was - 12345);
  });

  test('指明一府支，只动那一府；往省里拨，两头相等；不够的不落', () => {
    const top = G.adminHierarchy.player.divisions.find((n) => n.id === province.id), leaf = leaves(top).find((n) => n.id === one.id);
    const was = at(leaf, 'grain'), whole = at(top, 'grain'), d = desk(c), money = at(top, 'money'), here = stock(c, me.name, 'guoku', 'money');
    assert(d.call('treasury', { kind: '支出', account: leaf.id, resource: '粮', amount: 777, name: '给军', reason: '奉诏' }).ok);
    settle();
    assert.deepEqual([at(leaf, 'grain'), at(top, 'grain')], [was - 777, whole - 777]);
    const sent = Math.min(1001, here);
    const r = d.call('treasury', { kind: '调拨', account: '国库', to: top.name, resource: '银', amount: sent, name: '解银', reason: '奉诏' }); assert(r.ok, r.text);
    settle();
    assert.deepEqual([at(top, 'money'), stock(c, me.name, 'guoku', 'money')], [money + sent, here - sent]);
    const short = d.call('treasury', { kind: '支出', account: top.name, resource: '粮', amount: at(top, 'grain') + 1, name: '再支', reason: '奉诏', again: '另一批' });
    assert.equal(short.ok, false); assert.match(short.text, /现存粮 \d+/);
  });

  test('旧档已经记了地方收支的，不照剧本再补一份', () => {
    const top = G.adminHierarchy.player.divisions.find((n) => n.id === province.id), leaf = leaves(top).find((n) => n.id === one.id), keep = leaf.publicTreasury;
    leaf.publicTreasury = { money: { stock: 5 }, grain: { stock: 6 }, cloth: { stock: 7 } }; settle();
    assert.deepEqual(RES.map((k) => leaf.publicTreasury[k].stock), [5, 6, 7]);
    leaf.publicTreasury = keep; settle();
  });
}
(async () => {
  for (const s of process.argv[2] ? [process.argv[2]] : ['天启', '绍宋', '晚唐']) await run(s);
  console.log('\nsmoke-referee-local-stores: ' + (fails ? fails + ' failed' : '全过'));
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
