#!/usr/bin/env node
// scripts/smoke-referee-ledger-turn.js — 真过一回合：裁判立的册子留得住，下一回合开卷就认得（推演两分·推2b，对照 #168 补的四样）
//
// 官方剧本真开局 → 真的过一回合（_endTurnInternal，裁判模式），只有模型是桩。裁判在这回合里立两本册子，一本凭玩家的令公开、一本只自己看，
// 接着记、改，再看一遍这回合落的账。回合末：两本都在；史记里不见册名和没公开的条目；玩家的诸般数目里只有公开那本；下一回合的开卷列着两本。
'use strict';
const assert = require('assert/strict');
const T = require('./lib-referee-turn');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}
const SECRET = '仓大使私粜与晋商范家';

(async () => {
  const run = await T.turn((n, api) => {
    const edit = (reason, ...edits) => ['edit', { matter: api.order, reason, edits }], last = (tool) => (api.said.filter((r) => r[0] === tool).pop() || [])[1] || '';
    if (n === 1) return [edit('诏籍义军', { path: 'customLedgers.义军名册', op: 'set', value: { description: '各路义军的头领与兵数', data: [{ name: '王二', 所在: '白水', 兵数: 800 }] } }),
      edit('密访所得', { path: 'customLedgers.仓亏密单', op: 'set', value: { description: '密访所得各仓亏空', data: { 永丰仓: { 亏空石数: 42000, 经手: SECRET } } } })];
    if (n === 2) return [['inspect_path', { path: 'customLedgers.义军名册.data' }], ['inspect_path', { path: 'customLedgers.义军名册' }]];
    if (n === 3) return [edit('续报', { path: 'customLedgers.义军名册.data', op: 'push', value: { name: '高迎祥', 所在: '安塞', 兵数: 3000 } }, { path: 'customLedgers.义军名册.data.王二.兵数', op: 'set', value: 1300 })];
    if (n === 4 && /写前先看/.test(last('edit'))) return [edit('续报', { path: 'customLedgers.义军名册.data', op: 'push', value: { name: '高迎祥', 所在: '安塞', 兵数: 3000 } }, { path: 'customLedgers.义军名册.data.王二.兵数', op: 'set', value: 1300 })];
    if (!api.said.some((r) => r[0] === 'setMeasureVisibility') || /写前先看/.test(last('setMeasureVisibility'))) return [['setMeasureVisibility', { matter: api.order, name: '义军名册', visibility: 'public', publicDescription: '朝廷所知各路义军', reason: '诏令所籍' }]];
    if (!api.said.some((r) => r[0] === 'viewDocket')) return [['viewDocket', { changes: '全部' }]];
    if (!api.said.some((r) => r[0] === 'closeMatter')) return [['closeMatter', { matter: api.order, account: '各路义军头领、所在、兵数已籍录成册。', result: '已办' }]];
    return null;
  }, { order: '籍录各路义军头领、所在、兵数，造册呈览。' });
  const { c, G } = run, R = c.TM.Referee, plain = (v) => JSON.parse(JSON.stringify(v));

  await test('过了一回合两本册子都在，记的一样不少', async () => {
    assert.deepEqual(plain(G.customLedgers.义军名册.data), [{ name: '王二', 所在: '白水', 兵数: 1300 }, { name: '高迎祥', 所在: '安塞', 兵数: 3000 }], T.results(run, 'edit').join('\n'));
    assert.equal(G.customLedgers.仓亏密单.data.永丰仓.经手, SECRET);
    assert.deepEqual([G.customLedgers.义军名册.visibility, G.customLedgers.仓亏密单.visibility], ['public', 'hidden']);
  });
  await test('看这回合落的账：四笔都在，公开那一笔也在', async () => {
    const said = T.results(run, 'viewDocket')[0];
    assert.match(said, /【这回合落的账】共 4 笔：/);
    ['customLedgers.义军名册', 'customLedgers.仓亏密单', '高迎祥', '「义军名册」正式向玩家公开'].forEach((x) => assert(said.includes(x), '少了 ' + x + '：' + said));
  });
  await test('史记、事件簿里不见册名和没公开的条目；玩家的诸般数目里有公开那本、没有密单', async () => {
    const out = JSON.stringify([run.history, G.evtLog, G.qijuHistory, G.jishiRecords, G.biannianItems]);
    [SECRET, '仓亏密单', 'customLedgers', '永丰仓', '高迎祥'].forEach((x) => assert(!out.includes(x), '漏了「' + x + '」')); // 高迎祥只记在册里，没有谁奏过
    const box = { innerHTML: '' }, find = c.document.getElementById;
    c.document.getElementById = (id) => (id === 'all-vars-body' ? box : find.call(c.document, id));
    c._renderAllVarsBody();
    c.document.getElementById = find;
    const seen = box.innerHTML;
    assert(seen.includes('义军名册') && seen.includes('高迎祥：所在 安塞，兵数 3000') && seen.includes('朝廷所知各路义军'), seen.slice(-800));
    assert(!seen.includes('仓亏密单') && !seen.includes(SECRET) && !seen.includes('各路义军的头领与兵数'));
  });
  await test('下一回合开卷：两本册子都列着，写明玩家看不看得见；头一回合的开卷没有这一段', async () => {
    const next = R.Casebook.assemble(G, c.P, {}).firstMessage;
    assert.match(next, /· customLedgers\.义军名册（2 条，全局，玩家看得见，第 \d+ 期记到）：各路义军的头领与兵数/);
    assert.match(next, /· customLedgers\.仓亏密单（1 条，全局，只有你看得见，第 \d+ 期记到）：密访所得各仓亏空/);
    assert(!run.first.includes('你以前立的册子'));
  });
  console.log(`\nsmoke-referee-ledger-turn: ${pass} pass, ${fail} fail`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
