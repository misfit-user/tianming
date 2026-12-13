#!/usr/bin/env node
// scripts/smoke-vassal-liege-record.js — 宗主只记一处：liege（封臣那本）
//
// 宗主原先记两处：封臣那本的 liege（称臣、脱离改它），三系统扩展另抄一份 suzerainFaction（只在空着时照 liege 抄一次）。
// 脱离、改奉之后抄本不跟，过回合给模型看的「势力运行时态」照抄本报宗主，报的是旧的那家；「承认独立」只清抄本，真宗藩没解。
// 这里把封臣那本、三系统扩展、过回合的局势、势力互动的真代码装进 vm，照游戏里的先后走：开局扩展字段，脱离、改奉，
// 每回合再扩展一遍，看局势里报的宗主；承认独立看真宗藩解了没有。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert/strict');

const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}

function load(world) {
  const toasts = [], events = [];
  const c = {
    console: { log() {}, warn() {}, error() {}, info() {} },
    toast(msg) { toasts.push(msg); }, addEB(kind, text) { events.push(kind + '：' + text); },
    EndTurnHooks: { register() {} }, SettlementPipeline: { register() {} },
    GM: world, P: { playerInfo: { factionName: '明' } }
  };
  c.window = c; c.globalThis = c;
  vm.createContext(c);
  for (const f of ['tm-feudal.js', 'tm-relations.js', 'tm-three-systems-ext.js', 'tm-endturn-ai-context.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c, { filename: f });
  }
  // 游戏里开局就建好势力的名字索引（封臣那本照它认势力）
  world._indices = { facByName: new Map(world.facs.map((f) => [f.name, f])) };
  c.toasts = toasts; c.events = events;
  return c;
}
// 照天启开局的样子：朝鲜奉明为宗主（剧本的 vassalRelations 开局进封臣那本）
function world() {
  return {
    turn: 5,
    facs: [
      { name: '明', strength: 70, vassals: ['朝鲜'], liege: null },
      { name: '后金', strength: 60, vassals: [], liege: null },
      { name: '朝鲜', strength: 30, vassals: [], liege: '明', tributeRate: 0.1 }
    ],
    factionRelations: [], factionRelationsMap: {}
  };
}
const extendAll = (c) => c.GM.facs.forEach((f) => c.ThreeSystemsExt.extendFactionFields(f));
// 过回合给模型看的势力运行时态里，某个势力那一行
function stateLine(c, name) {
  const text = c.TM.EndTurnAIContext.appendPromptPolicyContext('', { GM: c.GM });
  return text.split('\n').find((l) => l.indexOf('  - ' + name + ' ') === 0) || '';
}
const fac = (c, name) => c.GM.facs.find((f) => f.name === name);

test('脱离、改奉之后，过回合的局势报的宗主跟着封臣那本走（不照开局抄的那份报旧宗主）', () => {
  const c = load(world());
  extendAll(c); // 开局
  assert.match(stateLine(c, '朝鲜'), / 宗主=明/);
  assert.equal(c.breakVassalage('朝鲜'), true); // 脱离
  extendAll(c); // 下一回合
  assert.ok(stateLine(c, '朝鲜'), '局势里有朝鲜那一行');
  assert.doesNotMatch(stateLine(c, '朝鲜'), /宗主=/, '脱离了就不报宗主');
  assert.equal(c.establishVassalage('朝鲜', '后金', 'tributary'), true); // 改奉后金
  extendAll(c);
  assert.match(stateLine(c, '朝鲜'), / 宗主=后金/);
  assert.doesNotMatch(stateLine(c, '朝鲜'), /宗主=明/);
});

test('承认独立：宗主承认的，经封臣那本解真宗藩（两边的名单都改）；不是它宗主的只记承认', () => {
  const c = load(world());
  extendAll(c);
  c.applyFactionInteraction('后金', '朝鲜', 'recognize_independence');
  assert.equal(fac(c, '朝鲜').liege, '明', '后金不是朝鲜的宗主，宗藩不动');
  assert.ok(c.events.some((e) => e === '外交：后金承认朝鲜独立'), c.events.join(' | '));
  c.applyFactionInteraction('明', '朝鲜', 'recognize_independence');
  assert.equal(fac(c, '朝鲜').liege, null);
  assert.deepEqual([...fac(c, '明').vassals], []);
  assert.ok(c.events.some((e) => e === '外交：明承认朝鲜独立·解除附庸'), c.events.join(' | '));
  extendAll(c);
  assert.doesNotMatch(stateLine(c, '朝鲜'), /宗主=/);
});

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
