#!/usr/bin/env node
// scripts/smoke-referee-signs.js — 收尾里从前程序自己编的事，裁判开着时只摆条件、不动手；起事这些由裁判落（规划稿 0.7）
//
// 官方剧本真开局，收尾真跑（_endTurn_updateSystems），同一局一回裁判关、一回裁判开：
//   关着，老样子：自己添来犯的军、自己起民变、自己劫沿海、自己断盛衰；开着，一样都没有，条件写成苗头摆着，年月照走、账照算。
//   真过一回合：裁判起一股、再把它了结、再起一股打下城立号、让一个官据州反了，都真落在军册、户口、势力、地图上。
// 用法：node smoke-referee-signs.js [剧本]；缺省天启
'use strict';
const assert = require('assert/strict');
const T = require('./lib-referee-turn');

const scenario = process.argv[2] || '天启', TURNS = 3;
// 程序自己拿主意时在事件簿上用的分类；裁判开着，收尾里一条都不该有
const MADE_UP = ['边患', '沿海袭击', '时代演化', '时代趋势', '历史事件', '封臣危机', '叛乱', '民变', '国变'];

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}
const names = (list) => [...list].map((x) => x.name);
async function settle(on, before) {
  const c = await T.start(scenario, true), G = c.GM, n = G.evtLog.length;
  c.P.conf.refereeModeEnabled = on; c.openGenericModal = () => {};
  const had = { armies: names(G.armies), facs: names(G.facs), wars: (G.activeWars || []).length };
  if (before) before(c);
  const wrote = G.evtLog.length;
  for (let i = 0; i < TURNS; i++) { G.month = 8; await c._endTurn_updateSystems(1 / 12, '', { silent: true }); } // 八月：夏秋风季，从前海寇来得最多的时候
  const made = {}; [...G.evtLog].slice(wrote).forEach((e) => { if (MADE_UP.includes(e.type)) made[e.type] = (made[e.type] || 0) + 1; });
  return { c, G, made, n, newArmies: names(G.armies).filter((x) => !had.armies.includes(x)), newFacs: names(G.facs).filter((x) => !had.facs.includes(x)), newWars: (G.activeWars || []).length - had.wars, revolts: [...((G.minxin || {}).revolts || [])].filter((r) => r.status === 'ongoing') };
}
// 各处的账：沿海商税的底子、国势、民心
const coast = (c) => { let sum = 0; Object.keys(c.GM.adminHierarchy).forEach((k) => (c.IntegrationBridge.getLeafDivisions(c.GM.adminHierarchy, k) || []).forEach((l) => { const e = l.economyBase || {}; sum += Number(e.maritimeTradeVolume) || 0; })); return sum; };

(async () => {
  const off = await settle(false), on = await settle(true);
  await test('裁判关着：老样子，程序自己编事（不然下面就是白比）', async () => {
    assert(off.made['沿海袭击'] > 0, JSON.stringify(off.made));
    if (scenario === '天启') assert(off.newArmies.some((x) => /犯边之师/.test(x)), off.newArmies.join('、'));
  });
  await test('裁判开着：三个月收尾，程序一样都不编', async () => {
    assert.deepEqual(on.made, {});
    assert.deepEqual(on.newArmies, []); assert.deepEqual(on.newFacs, []); assert.equal(on.newWars, 0); assert.equal(on.revolts.length, 0);
    assert.equal(on.G.turn, off.G.turn, '年月照走');
    assert(on.G.eraStateHistory.length >= TURNS, '国势走势照记');
    assert.equal(on.c.GM._postTurnJobs && JSON.stringify(on.c.GM._postTurnJobs).includes('borderInvasionAI'), on.c.GM._postTurnJobs ? false : on.c.GM._postTurnJobs);
  });
  await test('条件摆得出来：开卷一份大概，五面各给各的', async () => {
    const S = on.c.TM.Referee.Signs, W = on.c.TM.Referee.World, brief = W.brief(on.G);
    assert(brief.includes(S.TITLE), '开卷没有苗头这一段');
    assert.match(W.facet(on.G, 'facet-military'), /苗头·海路/);
    assert.match(W.facet(on.G, 'facet-court'), /苗头·国势/);
    if (scenario !== '天启') return;
    assert.match(W.facet(on.G, 'facet-military'), /明朝廷 边警高的 \d+ 处：锦州城 \d+（连 3 期）/);
    assert.match(W.facet(on.G, 'facet-military'), /为敌的：后金（往来 -\d+，国力 \d+，军册上兵 \d+）/);
    assert.match(W.facet(on.G, 'facet-local'), /延安府 民心 \d+，饥荒.*主官.*照旧例一个月闹起来的机会约 \d+%/);
    assert.match(W.facet(on.G, 'facet-diplomacy'), /朝鲜（宗主后金.*低过会起兵的线/);
  });
  await test('账照算：裁判开着，沿海的海贸没有被程序扣过', async () => {
    const fresh = await T.start(scenario, true);
    assert.equal(coast(on.c), coast(fresh)); assert(coast(off.c) < coast(fresh), '关着的那一局该被劫过');
  });
  if (scenario === '天启') {
    const RISE = { kind: '起事', region: '延安府', leader: '王嘉胤', followers: 8000, reason: '连年大饥，官府催科不止', slogan: '不当差、不纳粮' };
    await test('裁判起一股，再了结：军册、户口、首领都真动', async () => {
      const run = await T.turn((n, api) => {
        const on = (x) => Object.assign({ matter: api.order }, x);
        if (n <= 2) return [['rising', on(RISE)], ['rising', on({ kind: '起事', region: '辽阳', reason: '别方境内的也想起' })]];
        if (n === 3 || n === 4) return [['rising', on({ kind: '了结', band: '王嘉胤', end: '剿平', fate: '伏诛', by: '延绥镇', reason: '官军四面合围，粮尽而溃' })]];
        return null;
      }, { order: '照常听政。' });
      const said = T.results(run, 'rising'), r = [...run.G.minxin.revolts].find((x) => x.leaderName === '王嘉胤');
      assert(said.some((x) => /延安府：王嘉胤聚众 8000 人起事/.test(x)), said.join('\n'));
      assert(said.some((x) => /用 establish/.test(x)), '别方境内的没有指路');
      assert(said.some((x) => /王嘉胤一股剿平，首领伏诛/.test(x)), said.join('\n'));
      assert.equal(r.followers, 8000); assert.equal(r.status, 'suppressed'); assert.equal(r.declaredBy, 'referee');
      assert.equal(run.G.chars.find((x) => x.name === '王嘉胤').alive, false);
    });
    await test('打下城立号、官将据州自立：势力、地、军都归过去', async () => {
      const general = (G) => G.chars.find((c) => c.alive !== false && !c.isPlayer && G.armies.some((a) => a.commander === c.name && a.faction === '明朝廷' && a.soldiers > 5000) && c.location && !/北京|顺天/.test(c.location));
      let who = '', before = 0;
      const run = await T.turn((n, api) => {
        const on = (x) => Object.assign({ matter: api.order }, x);
        if (n <= 2) return [['rising', on(RISE)]];
        if (n === 3 || n === 4) return [['rising', on({ kind: '成势', band: '王嘉胤', cities: ['延安府'], name: '横天王', reason: '府城守军溃散，开门迎入' })]];
        if (n === 5 || n === 6) return [['rising', on({ kind: '自立', leader: who, region: '太原府', reason: '朝廷猜忌，欠饷年余' })]];
        return null;
      }, { order: '照常听政。', before(c) { who = general(c.GM).name; before = c.GM.facs.length; } });
      const said = T.results(run, 'rising').join('\n'), own = (place) => run.c.TM.FactionMembership.regionInfo(place).owner;
      assert.match(said, /王嘉胤一股占住延安府，立号「横天王」/); assert.match(said, new RegExp(who + '据太原府自立'));
      assert.equal(own('延安府'), '横天王'); assert.notEqual(own('太原府'), '明朝廷');
      assert.equal(run.G.facs.length, before + 2);
      assert(run.G.armies.some((a) => a.faction === '横天王' && a.soldiers > 0), '军没有跟过去');
      assert.deepEqual([...run.seat(who)], [], '反了的人还坐在原来的官位上');
    });
    await test('京师丢了：程序只记下，君上去向由裁判定，只定一次', async () => {
      const run = await T.turn((n, api) => {
        const on = (x) => Object.assign({ matter: api.order }, x);
        if (n <= 2) return [['capitalFall', on({ fate: '出走', scene: '城破之夜，帝易服出正阳门，南奔保定，诏天下勤王。' })]];
        return n === 3 ? [['capitalFall', on({ fate: '殉国', scene: '又说他在煤山自尽，宫人皆哭。' })]] : null;
      }, { order: '照常听政。', before(c) {
        const CF = c.TM.CapitalFall, info = CF.capitalInfo(c.GM);
        CF.check(c.GM);
        c.TM.FactionMembership.applyProvinceTransfers([{ regionRef: info.id, newOwner: '后金', reason: '测试' }], { reason: '测试' });
        CF.check(c.GM);
        assert.equal(c.GM._capitalFallen, true); assert(!c.GM._capitalFall.fate, '程序自己定了生死');
        assert.match(c.TM.Referee.World.facet(c.GM, 'facet-court'), /京师已在第 \d+ 期归了后金.*何去何从还没有定/);
      } });
      const said = T.results(run, 'capitalFall');
      assert(said.some((x) => /君上出走/.test(x)), said.join('\n')); assert(said.some((x) => /已经定了，不再定一次/.test(x)), said.join('\n'));
      assert.equal(run.G._capitalFall.fate, 'escaped'); assert(run.G.chars.find((x) => x.isPlayer).alive !== false);
    });
  }
  console.log(pass + ' 过，' + fail + ' 不过');
  process.exit(fail ? 1 : 0);
})();
