#!/usr/bin/env node
// scripts/smoke-edict-text-no-engine.js：没开裁判时，诏令正文里的字眼也不动世界（规划稿第〇章）
//
// 三部官方剧本真开局，各开两份：一份政令栏写一句平话，一份把任免、赐死、犒赏、建军、加派、赦免、行止、外交、改革的字眼写满。
// 真走一遍收集输入，除了照录原文的本子，两份世界逐项一样；带给推演的机械动作一条也没有，也不替谁发信。
'use strict';
const assert = require('assert/strict');
const vm = require('vm');
const T = require('./lib-referee-turn');
const PLAIN = '本月照常听政。';
const COPIES = new Set(['_edictTracker', 'qijuHistory', 'playerDecisions', '_aiMemory', '_memoryArchiveFull', 'evtLog', '_chronicle']);
const CLOCK = /^(?:at|ts|ms|startedAt|finishedAt|createdAt|updatedAt|timestamp|_campaignId|_timelineId)$/;
function loaded(G) {
  const mine = G.facs.find((f) => f.isPlayer), away = G.facs.find((f) => f !== mine);
  const ours = G.chars.filter((x) => !x.isPlayer && x.alive !== false && x.faction === mine.name && x.name.length >= 2);
  const far = ours.filter((x) => x.location && x.location !== G._capital);
  const [a, b] = far.length > 1 ? far : ours, c = ours.find((x) => x !== a && x !== b), army = (G.armies.find((x) => x.faction === mine.name) || {}).name || '京营';
  return ['任命' + a.name + '为内阁首辅，罢免' + b.name + '，赐死' + c.name + '；重赏' + a.name + '，释放' + b.name + '，大赦天下。',
    '组建新军营五千人，补发' + army + '欠饷；加派辽饷五成，开仓放粮，向富户借银三十万两。',
    '与' + away.name + '议和，向' + away.name + '宣战，开互市，纳岁币。命' + a.name + '移驻南京，召' + b.name + '回京，令' + a.name + '复查钱粮并具奏。',
    '严惩贪墨，清丈田亩，改盐法，弛海禁，劝课农桑。立考成法为国策。勤政不辍，怠政嬉游，临幸后宫。'].join('\n');
}
let quoted = ''; // 照录进记忆的原话，两份自然不同
const flat = (v, d) => typeof v === 'string' && quoted && v.includes(quoted) ? '〔照录原话〕' : (!v || typeof v !== 'object') ? (typeof v === 'function' ? undefined : v) : d > 12 ? '…' :
  Array.isArray(v) ? v.map((x) => flat(x, d + 1)) : Object.fromEntries(Object.keys(v).filter((k) => !CLOCK.test(k)).map((k) => [k, flat(v[k], d + 1)]));
async function collect(scenario, full) {
  const c = await T.start(scenario, true), G = c.GM;
  c.P.conf.refereeModeEnabled = false;
  const text = full ? loaded(G) : PLAIN, find = c.document.getElementById.bind(c.document);
  c.document.getElementById = (id) => id === 'edict-pol' ? Object.assign(find(id), { value: text }) : find(id);
  vm.runInContext("restoreRng({ seed: 'fixed', s: 12345 }); (function(){ var s = 7; Math.random = function(){ s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; })()", c);
  const input = c._endTurn_collectInput();
  assert.equal(input.edicts.political, text, '正文原样带给推演');
  const row = G._edictTracker.find((t) => t.turn === G.turn && t.content === text);
  assert(row && row._deliveryStatus === 'local' && !row._letterIds, '登记原文，不替谁发信');
  assert.equal(((input.edictActions || {}).appointments || []).length, 0, '没有照字眼拆出来的任命');
  quoted = text.slice(0, 4);
  const world = {};
  Object.keys(G).forEach((k) => { if (!COPIES.has(k) && !CLOCK.test(k)) world[k] = flat(G[k], 0); });
  return { world, actions: JSON.stringify(input.edictActions) };
}
function diff(a, b, at, out) {
  if (out.length > 20 || Object.is(a, b)) return;
  const box = (x) => x && typeof x === 'object';
  if (!box(a) || !box(b)) { out.push(at + '：' + String(JSON.stringify(a)).slice(0, 100) + ' ≠ ' + String(JSON.stringify(b)).slice(0, 140)); return; }
  new Set(Object.keys(a).concat(Object.keys(b))).forEach((k) => diff(a[k], b[k], at ? at + '.' + k : k, out));
}
(async () => {
  let fails = 0;
  for (const scenario of process.argv[2] ? [process.argv[2]] : ['天启', '晚唐', '绍宋']) {
    try {
      const plain = await collect(scenario, false), full = await collect(scenario, true), out = [];
      diff(plain.world, full.world, '', out);
      assert(!out.length, '有 ' + out.length + ' 处照字眼动了世界：\n  ' + out.join('\n  '));
      assert.equal(full.actions, plain.actions);
      console.log('PASS ' + scenario + '：诏令写满字眼，收集输入不动世界');
    } catch (e) { fails++; console.error('FAIL ' + scenario + '\n' + (e && e.stack || e)); }
  }
  console.log('smoke-edict-text-no-engine: ' + (fails ? fails + ' failed' : '全过'));
  process.exit(fails ? 1 : 0);
})();
