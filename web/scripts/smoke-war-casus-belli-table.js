#!/usr/bin/env node
'use strict';
// smoke-war-casus-belli-table — 宣战理由表与剧本的表对得上
//   剧本的理由表（P.warConfig.casusBelliTypes）有缺「无端开衅」的（天启：自定编号）、有只写名字的（绍宋：一串字符串）。
//   以前 findCB 只照编号找剧本的表，找不到再找 none，还找不到就拿 null 去读名字——宣战整段抛错，过回合的回写跟着断。
//   这里装真的 tm-feudal-warfare.js，照几种表宣战，看落下的战事认的是哪种理由；再拿仓里的官方剧本逐个宣一遍。
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const WEB = path.resolve(__dirname, '..');
const ROOT = path.resolve(WEB, '..');
const SOURCE = fs.readFileSync(path.join(WEB, 'tm-feudal-warfare.js'), 'utf8');

let passed = 0;
function ok(cond, msg) { if (!cond) throw new Error('[smoke-war-casus-belli-table] ' + msg); passed += 1; console.log('  ✓ ' + msg); }

function world(warConfig) {
  const c = { console, Math, JSON, Date, Object, Array, String, Number, Error };
  c.GM = { turn: 3, facs: [], activeWars: [], treaties: [] };
  c.P = warConfig === undefined ? {} : { warConfig: JSON.parse(JSON.stringify(warConfig)) };
  c.EB = [];
  c.addEB = (kind, text) => c.EB.push(kind + '：' + text);
  let n = 0;
  c.uid = () => 'w' + (++n);
  c._dbg = () => {};
  c.clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  c.turnsForMonths = (m) => m;
  c.SettlementPipeline = { register() {} };
  vm.createContext(c);
  vm.runInContext(SOURCE, c, { filename: 'tm-feudal-warfare.js' });
  return c;
}
function declare(c, a, b, cb) {
  c.__args = [a, b, cb];
  return vm.runInContext('CasusBelliSystem.declareWar(__args[0], __args[1], __args[2])', c);
}
function war(c, a, b) { return c.GM.activeWars.find((w) => w.attacker === a && w.defender === b) || null; }
function cbOf(c, a, b) { const w = war(c, a, b); return w ? [w.casusBelli, w.casusBelliName, w.truceMonths].join('/') : 'none-landed'; }
function prompt(c) { return vm.runInContext('CasusBelliSystem.getPromptInjection()', c); }

console.log('smoke-war-casus-belli-table');

// ── 天启那样：自定编号，没有「无端开衅」 ──
const own = { casusBelliTypes: [
  { id: 'rebellion', name: '平叛讨逆', legitimacyCost: 0, truceMonths: 12 },
  { id: 'sacred', name: '天子讨不臣', legitimacyCost: 5, truceMonths: 36 },
  { id: 'pirate', name: '剿海寇', legitimacyCost: 0, truceMonths: 12 }
] };
{
  const c = world(own), before = JSON.stringify(c.P.warConfig);
  const r = declare(c, '甲', '乙');
  ok(r.success === true && cbOf(c, '甲', '乙') === 'none/无端开衅/60', '表里没有无端开衅、宣战没写理由 → 照内置的无端开衅落（以前抛错）');
  declare(c, '甲', '丙', 'holy');
  ok(cbOf(c, '甲', '丙') === 'sacred/天子讨不臣/36', '写内置编号 holy、表里有同名的「天子讨不臣」→ 用剧本那一项');
  declare(c, '甲', '丁', '剿海寇');
  ok(cbOf(c, '甲', '丁') === 'pirate/剿海寇/12', '写名字也认');
  declare(c, '甲', '戊', 'border');
  ok(cbOf(c, '甲', '戊') === 'border/边境争端/12', '表里没有的内置编号照内置那种');
  declare(c, '甲', '己', '莫须有');
  ok(cbOf(c, '甲', '己') === 'none/无端开衅/60', '认不出的理由照无端开衅');
  ok(JSON.stringify(c.P.warConfig) === before, '剧本的表不被改动');
  const p = prompt(c);
  ok(p.indexOf('undefined') < 0 && !/威望[-－]|最高惩罚/.test(p) && p.endsWith('可用理由: 平叛讨逆 | 天子讨不臣 | 剿海寇'),
    '提示里的理由按剧本原序列全，不印 undefined，同名也不补没有实际扣除的威望');
}

// ── 绍宋那样：只写名字的一串字符串 ──
{
  const c = world({ casusBelliTypes: ['复仇 (靖康)', '北复中原', '抗金'] });
  const r = declare(c, '宋', '金', '抗金');
  ok(r.success === true && cbOf(c, '宋', '金') === '抗金/抗金/12', '只写名字的表：名字当编号，停战期没写照十二个月');
  declare(c, '金', '西夏');
  ok(cbOf(c, '金', '西夏') === 'none/无端开衅/60', '只写名字的表、宣战没写理由 → 无端开衅（以前抛错）');
  ok(prompt(c).indexOf('复仇 (靖康) | 北复中原 | 抗金') >= 0, '提示里列的是这几样名字');
}

// ── 空表、没给表 ──
{
  const c = world({ casusBelliTypes: [] });
  declare(c, '甲', '乙', 'border');
  ok(cbOf(c, '甲', '乙') === 'border/边境争端/12' && prompt(c).endsWith('可用理由: 平叛讨逆 | 边境争端 | 宣称领土 | 天子讨不臣 | 武力征服 | 无端开衅') && !/威望[-－]|最高惩罚/.test(prompt(c)),
    '给了空表照内置六种：宣战认得，提示里也列（以前空表什么都找不到、抛错，提示里一种不列）');
  const d = world(undefined);
  declare(d, '甲', '乙', '边境争端');
  ok(cbOf(d, '甲', '乙') === 'border/边境争端/12', '没给表照内置六种，写名字也认（以前照名字找不到、落成无端开衅）');
}

// ── 仓里的官方剧本：照它们的表，各种写法宣战都落得下 ──
{
  const files = fs.readdirSync(path.join(ROOT, 'scenarios')).filter((f) => /（官方）\.json$/.test(f));
  ok(files.length >= 3, '找到官方剧本 ' + files.length + ' 个');
  files.forEach((f) => {
    const sc = JSON.parse(fs.readFileSync(path.join(ROOT, 'scenarios', f), 'utf8'));
    const table = sc.warConfig && Array.isArray(sc.warConfig.casusBelliTypes) ? sc.warConfig.casusBelliTypes : [];
    const names = table.map((t) => (typeof t === 'string' ? t : t && (t.name || t.id))).filter(Boolean);
    const asks = [undefined, 'none', 'holy', 'rebellion', 'border', 'claim', 'subjugation'].concat(names);
    const bad = [];
    asks.forEach((cb, i) => {
      const c = world(sc.warConfig);
      let r;
      try { r = declare(c, '甲', '乙' + i, cb); } catch (e) { bad.push(String(cb) + ' 抛错 ' + e.message); return; }
      const w = war(c, '甲', '乙' + i);
      if (!r || r.success !== true || !w || !w.casusBelliName) bad.push(String(cb) + ' 没落下');
    });
    const p = prompt(world(sc.warConfig));
    if (p.indexOf('undefined') >= 0) bad.push('提示里有 undefined');
    ok(bad.length === 0, f + '：' + asks.length + ' 种写法宣战都落下' + (bad.length ? '；' + bad.join('；') : ''));
  });
}

console.log('smoke-war-casus-belli-table: ' + passed + ' passed');
