#!/usr/bin/env node
'use strict';
// smoke-treaty-type-table — 条约表与剧本的表对得上
//   剧本的条约表（P.diplomacyConfig.treatyTypes）有只写名字的（绍宋：一串字符串），有只列几种的（崇祯：没有互不侵犯等）。
//   以前 createTreaty 只照编号找剧本的表，找不到就返回 null：绍宋立什么约都落空，讲和、结盟、外交成约一概立不起来。
//   这里装真的 tm-feudal-warfare.js，照几种表立约，看立下的约是哪种、多久；再拿仓里的官方剧本逐个立一遍。
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const WEB = path.resolve(__dirname, '..');
const ROOT = path.resolve(WEB, '..');
const SOURCE = fs.readFileSync(path.join(WEB, 'tm-feudal-warfare.js'), 'utf8');

let passed = 0;
function ok(cond, msg) { if (!cond) throw new Error('[smoke-treaty-type-table] ' + msg); passed += 1; console.log('  ✓ ' + msg); }

function world(diplomacyConfig) {
  const c = { console, Math, JSON, Date, Object, Array, String, Number, Error };
  c.GM = { turn: 7, facs: [], activeWars: [], treaties: [] };
  c.P = diplomacyConfig === undefined ? {} : { diplomacyConfig: JSON.parse(JSON.stringify(diplomacyConfig)) };
  c.addEB = () => {};
  let n = 0;
  c.uid = () => 't' + (++n);
  c._dbg = () => {};
  c.clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  c.turnsForMonths = (m) => m;
  c.SettlementPipeline = { register() {} };
  vm.createContext(c);
  vm.runInContext(SOURCE, c, { filename: 'tm-feudal-warfare.js' });
  return c;
}
function make(c, type, a, b) {
  c.__args = [type, a, b];
  return vm.runInContext('TreatySystem.createTreaty(__args[0], __args[1], __args[2])', c);
}
function sum(t) { return t ? [t.type, t.typeName, t.durationTurns, t.expiryTurn, t.mutual_defense].join('/') : 'null'; }
function has(c, a, b, type) { c.__args = [a, b, type]; return vm.runInContext('TreatySystem.hasTreaty(__args[0], __args[1], __args[2])', c); }

console.log('smoke-treaty-type-table');

// ── 绍宋那样：只写名字的一串字符串 ──
{
  const c = world({ treatyTypes: ['岁币', '议和', '互市', '羁縻 (西夏)'] }), before = JSON.stringify(c.P.diplomacyConfig);
  ok(sum(make(c, 'truce', '宋', '金')) === 'truce/停战/12/19/false', '表里没有停战这一种 → 照内置的停战立（以前返回 null）');
  ok(sum(make(c, 'trade', '宋', '西夏')) === 'trade/互市/12/19/false' && has(c, '宋', '西夏', 'trade'),
    '写内置编号 trade、表里有同名的「互市」→ 立的是互市，期限剧本没写照内置补');
  ok(sum(make(c, '岁币', '宋', '金')) === '岁币/岁币/0/0/false', '写名字也认；只写名字、内置没有这种的，不限期');
  ok(sum(make(c, 'alliance', '宋', '高丽')) === 'alliance/同盟/36/43/true', '同盟照内置的立，带共同防御');
  ok(make(c, '莫须有', '宋', '金') === null, '认不出的约照旧不立（返回 null）');
  ok(JSON.stringify(c.P.diplomacyConfig) === before, '剧本的表不被改动');
}

// ── 崇祯那样：只列了几种 ──
{
  const c = world({ treatyTypes: [
    { id: 'alliance', name: '同盟', durationMonths: 24, mutual_defense: true },
    { id: 'heqin', name: '和亲', durationMonths: 120 }
  ] }), before = JSON.stringify(c.P.diplomacyConfig);
  ok(sum(make(c, 'nonaggression', '甲', '乙')) === 'nonaggression/互不侵犯/12/19/false', '表里没列的内置编号照内置那种（外交成约的互不侵犯以前立不起）');
  ok(sum(make(c, 'alliance', '甲', '丙')) === 'alliance/同盟/24/31/true', '表里列了的照剧本的期限');
  ok(sum(make(c, 'marriage', '甲', '丁')) === 'marriage/和亲/120/127/false', '写内置编号、表里有同名不同编号的 → 用剧本那一项的期限');
  ok(JSON.stringify(c.P.diplomacyConfig) === before, '剧本的表不被改动（剧本没写的几样补在抄本上）');
}

// ── 空表、没给表 ──
{
  ok(sum(make(world({ treatyTypes: [] }), 'truce', '甲', '乙')) === 'truce/停战/12/19/false', '给了空表照内置九种（以前空表什么都立不起）');
  ok(sum(make(world(undefined), '和亲', '甲', '乙')) === '和亲/和亲/0/0/false', '没给表照内置九种，写名字也认');
}

// ── 仓里的官方剧本：照它们的表，内置九种和表里每一种都立得起 ──
{
  const files = fs.readdirSync(path.join(ROOT, 'scenarios')).filter((f) => /（官方）\.json$/.test(f));
  ok(files.length >= 3, '找到官方剧本 ' + files.length + ' 个');
  files.forEach((f) => {
    const sc = JSON.parse(fs.readFileSync(path.join(ROOT, 'scenarios', f), 'utf8'));
    const table = sc.diplomacyConfig && Array.isArray(sc.diplomacyConfig.treatyTypes) ? sc.diplomacyConfig.treatyTypes : [];
    const names = table.map((t) => (typeof t === 'string' ? t : t && (t.name || t.id))).filter(Boolean);
    const asks = ['alliance', 'truce', 'nonaggression', 'joint_action', 'deal', 'ultimatum', 'tribute', 'marriage', 'trade'].concat(names);
    const bad = asks.filter((type) => { const t = make(world(sc.diplomacyConfig), type, '甲', '乙'); return !t || !t.typeName; });
    ok(bad.length === 0, f + '：' + asks.length + ' 种约都立得起' + (bad.length ? '；立不起：' + bad.join('、') : ''));
  });
}

console.log('smoke-treaty-type-table: ' + passed + ' passed');
