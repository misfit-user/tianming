#!/usr/bin/env node
// scripts/smoke-referee-signs-office.js — 升迁、致仕、京察、考课、派官：裁判开着，程序不替谁动，条件摆给裁判看（规划稿 0.7）
//
// 官方剧本真开局，收尾真跑满一年，裁判关、开各一局：关着，老样子有人致仕、新进士授官；开着，谁的品级都没动，考课的分、够资历的、年高的、待铨的都摆得出来。
// 用法：node smoke-referee-signs-office.js [剧本]；缺省天启
'use strict';
const assert = require('assert/strict');
const scenario = process.argv[2] || '天启', settle = require('./lib-referee-settle').settler(scenario, 3);

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}

(async () => {
  await test('人事：到了年份、够了资历，程序不替谁升降、致仕、京察、派官，条件摆着', async () => {
    const year = (c) => { // 年底；两样缺省关的开关打开，添一个等着授官的新进士
      const G = c.GM; c.P.conf.officePersonnelTurnoverEnabled = c.P.conf.officeJingchaEnabled = true;
      const olds = [...G.chars].filter((x) => x.alive !== false && !x.isPlayer && !/后|妃|嫔/.test(x.officialTitle || '') && c.TM.Referee.Office.seatsOf(G, x).length).slice(0, 5); olds.forEach((x) => { x.age = 75; }); c.__olds = olds.map((x) => x.name);
      const home = (G.facs.find((f) => f.isPlayer) || {}).name, fresh = [...G.chars].filter((x) => x.alive !== false && !x.isPlayer && !olds.includes(x)).sort((x, y) => (x.officialTitle ? 1 : 0) - (y.officialTitle ? 1 : 0))[0];
      Object.assign(fresh, { faction: home || fresh.faction, title: '', officialTitle: '', officialTitles: [], concurrentTitles: [] }); c.__fresh = fresh.name;
      G._kejuPendingAssignment = [{ name: fresh.name, enrollTurn: 1, rank: 1 }];
    };
    const who = (r, n) => r.G.chars.find((x) => x.name === n), ranks = (r) => JSON.stringify([...r.G.chars].filter((x) => x.alive !== false).map((x) => [x.name, x.rankLevel, !!x._retired]));
    const a = await settle(false, year, (c) => c.turnsForDuration('year')), b = await settle(true, year, 1); // 头一回收尾把品级折成十八级，两种模式都折，从这以后看
    const start = new Map(JSON.parse(ranks(b)).map((x) => [x[0], x]));
    for (let i = 1; i < b.c.turnsForDuration('year'); i++) await b.c._endTurn_updateSystems(1 / 12, '', { silent: true }); // 走满一年
    assert(a.c.__olds.some((n) => who(a, n)._retired), '关着的那一局该有人致仕：' + a.c.__olds); assert(who(a, a.c.__fresh).officialTitle, '关着的那一局该授他官');
    assert(!b.c.__olds.some((n) => who(b, n)._retired)); assert(!who(b, b.c.__fresh).officialTitle); assert.equal(b.G._kejuPendingAssignment.length, 1);
    assert.deepEqual(JSON.parse(ranks(b)).filter((x) => start.has(x[0]) && JSON.stringify(start.get(x[0])) !== JSON.stringify(x)), [], '有人的品级动了');
    const court = b.c.TM.Referee.World.facet(b.G, 'facet-court');
    assert.match(court, /到了一年一度考课的时候.*由你判/); assert.match(court, /年过66还在任的 \d+ 人：/); assert.match(court, new RegExp('等着授官的 1 人：' + b.c.__fresh));
    if (scenario === '天启') assert.match(court, /功绩、资历够了下一阶的，.*（从九品，可到正九品）/);
    assert(![...b.G.evtLog].slice(b.n).some((e) => ['铨选', '考课', '人事'].includes(e.type)));
  });
  console.log(pass + ' 过，' + fail + ' 不过');
  process.exit(fail ? 1 : 0);
})();
