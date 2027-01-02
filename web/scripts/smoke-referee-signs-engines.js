#!/usr/bin/env node
// scripts/smoke-referee-signs-engines.js — 各引擎里掷骰出事、替人上疏的段落：裁判开着，一样都不出，条件摆给裁判看（规划稿 0.7 第三批）
//
// 官方剧本真开局，把局面摆到最坏（皇威坠地、权臣操柄、贪墨满朝、公库倒欠、军心溃散、地力伤尽），骰子一律掷到最小（凡是碰运气的都碰上），
// 收尾真跑三期，裁判关、开各一局：关着，老样子一件接一件；开着，一件不出，没人被程序斩了、抓了、罢了，账照算，苗头写得出来。
// 用法：node smoke-referee-signs-engines.js [剧本]；缺省天启
'use strict';
const assert = require('assert/strict'), vm = require('vm');
const scenario = process.argv[2] || '天启', settle = require('./lib-referee-settle').settler(scenario, 3);

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + String(e && e.stack || e).slice(0, 2500)); }
}
// 程序自己编事时在事件簿上用的分类；分类跟算账的事共用的，认那几句写定的话
const KINDS = ['暗流', '谋反', '兵变', '构陷', '宫变', '国变', '反奏', '奏疏', '权臣', '抗疏', '天象', '谶纬', '风闻', '告状', '风议', '密札', '耳报', '疫病', '瘟疫', '破产', '捐纳', '侨置', '末世', '腐败', '暴露', '环境', '生态', '升迁', '黄册', '兵权', '央地'];
const LINES = /漕弊：|盗窃成风|朝贡渐稀|哗变，|殴夺民产|暴君觉醒|久未处置|无人详察|因舞弊被斩|起（[轻中重]）|徭役惨烈|竣工奏到/;

/** 局面摆到最坏 */
function worst(c) {
  const G = c.GM, lords = new Set([...G.facs].map((f) => f.leader)), me = G.chars.find((x) => x.isPlayer);
  vm.runInContext('(function(){var n=0;Math.random=function(){n=(n+1)%97;return n/1e5;};})()', c); // 骰子一律掷到最小
  const pm = G.chars.find((x) => x.alive !== false && !x.isPlayer && x.officialTitle && x.faction === me.faction && !lords.has(x.name) && c.TM.Referee.Office.seatsOf(G, x).length && !/后|妃|嫔/.test(x.officialTitle));
  G.huangquan.index = 20; G.huangquan.powerMinister = { id: pm.id, characterId: pm.id, name: pm.name, mode: 'legacy', controlLevel: 0.95, faction: [], interceptions: 0, counterEdicts: 0, activatedTurn: 1 };
  (function walk(ds) { (ds || []).forEach((d) => { (d.positions || []).forEach((p) => { if (p.holder === pm.name) Object.assign(p, { powerMinisterEligible: true, powers: Object.assign({}, p.powers, { appointment: true }) }); }); walk(d.subs); }); })(G.officeTree); // 有实权的位子，才算得上权臣
  c.AuthorityEngines.setHuangwei ? c.AuthorityEngines.setHuangwei(15, '试') : (G.huangwei.index = 15);
  G.huangwei.lostAuthorityCrisis = { active: true, activatedTurn: 0, objectionFrequency: 5, foreignEmboldened: 0.6 };
  ['central', 'provincial', 'military', 'fiscal', 'judicial', 'imperial'].forEach((k) => { G.corruption.subDepts[k].true = 85; }); G.corruption.supervision.level = 80;
  const regs = Object.keys(G.environment.byRegion); regs.forEach((id) => { const s = G.environment.byRegion[id]; s.ecoScars = Object.assign(s.ecoScars || {}, { riverSilting: 0.9, deforestation: 0.9 }); });
  const rogue = G.chars.find((x) => x.alive !== false && !x.isPlayer && x !== pm && x.officialTitle && x.faction === me.faction && !lords.has(x.name)); rogue.ambition = 95; rogue.loyalty = 5; c.__rogue = rogue.name;
  const army = [...G.armies].find((a) => a.faction === me.faction && a.soldiers > 5000); army.morale = 5; c.__army = army.name; c.__pm = pm.name;
  G._pendingMemorials = [{ id: 'm1', status: 'drafted', subject: '请罢矿税', turn: 1 }];
  G._imperialPromises = [{ npc: pm.name, kind: 'promote', detail: '加太保', promiseTurn: -9 }];
  (c.PhaseA.init || (() => {}))(); G.auditSystem.activeAudits.push({ id: 'a1', region: Object.keys(G.fiscal.regions)[0], intensity: 'normal', startTurn: 0, expectedReturnTurn: 1, inspectors: 1, status: 'in_progress' });
  G._activeCorveeProjects = [{ id: 'p1', name: '修陵', status: 'completed', deaths: 300 }];
  c.__fate = fates(G);
}
const fates = (G) => new Map([...G.chars].map((x) => [x.name, [x.alive !== false, !!x._imprisoned, !!x._fled, !!x._deposed, x.officialTitle || ''].join()]));
const made = (r) => { const out = {}; [...r.G.evtLog].slice(r.wrote).forEach((e) => { if (KINDS.includes(e.type) || LINES.test(e.text)) (out[e.type] = out[e.type] || []).push(String(e.text).slice(0, 40)); }); return out; };

(async () => {
  const off = await settle(false, worst), on = await settle(true, worst);
  await test('裁判关着：老样子，坏事一件接一件（不然下面就是白比）', async () => {
    const kinds = Object.keys(made(off));
    for (const k of ['暗流', '反奏', '抗疏', '天象', '告状']) assert(kinds.includes(k), k + ' 没出：' + kinds);
    assert(kinds.length >= 8, kinds.join('、'));
  });
  await test('裁判开着：同样的局面、同样的骰子，一件不出', async () => { assert.deepEqual(made(on), {}); assert.equal(on.G.turn, off.G.turn, '年月照走'); });
  await test('裁判开着：没人被程序斩、抓、赶、废、罢官；奏疏没被截，也没替谁上疏', async () => {
    const now = fates(on.G), moved = [...on.c.__fate].filter(([n, f]) => now.get(n) !== f).map(([n]) => n).filter((n) => on.G.chars.find((x) => x.name === n).alive !== false);
    assert.deepEqual(moved, []); assert.deepEqual([...on.G._pendingMemorials].map((m) => [m.id, !!m.intercepted]), [['m1', false]]);
    assert.equal(on.G._activePlots.length, 0); assert.equal(on.G.huangquan.powerMinister.controlLevel, 0.95);
  });
  await test('条件写成苗头，各在各的那一面', async () => {
    const W = on.c.TM.Referee.World, at = (f) => W.facet(on.G, f), court = at('facet-court');
    assert.match(court, new RegExp(on.c.__rogue + '（.*） 野心 \\d+、忠心 \\d+')); assert.match(court, /苗头·由头[\s\S]*看人/);
    assert.match(court, new RegExp('权柄在' + on.c.__pm + '手里约 10 成')); assert.match(court, /皇威坠地（\d+），已 \d+ 期，外邦轻慢约 \d+ 成/);
    assert.match(court, new RegExp('许过' + on.c.__pm + '「加太保」，\\d+ 期了'));
    assert.match(at('facet-fiscal'), /贪墨重的：.* \d+；监察 \d+/); assert.match(at('facet-fiscal'), /的御史回京了，查出什么、办不办谁，由你判/);
    assert.match(at('facet-local'), /天时：这个月份/); assert.match(at('facet-local'), /河道淤积 \d+ 成/);
    assert.match(at('facet-military'), new RegExp(on.c.__army + '（.*）军心 \\d+，兵 \\d+，照旧例到了哗变的地步'));
  });
  console.log(pass + ' 过，' + fail + ' 不过');
  process.exit(fail ? 1 : 0);
})();
