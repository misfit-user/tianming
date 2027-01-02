// scripts/lib-referee-settle.js — 收尾里的步骤，裁判开着和关着各跑一局来比（规划稿 0.7）
'use strict';
const T = require('./lib-referee-turn');

// 程序自己拿主意时在事件簿上用的分类；裁判开着，收尾里一条都不该有
const MADE_UP = ['边患', '沿海袭击', '时代演化', '时代趋势', '历史事件', '封臣危机', '叛乱', '民变', '国变'];
const names = (list) => [...list].map((x) => x.name);
/** 官方剧本真开局，收尾真跑（_endTurn_updateSystems）几回；turns 不给就跑 TURNS 回、都当八月（夏秋风季，从前海寇来得最多的时候） */
function settler(scenario, TURNS) {
  return async function settle(on, before, turns) {
    const c = await T.start(scenario, true), G = c.GM, from = G.evtLog.length;
    c.P.conf.refereeModeEnabled = on; c.openGenericModal = () => {};
    const had = { armies: names(G.armies), facs: names(G.facs), wars: (G.activeWars || []).length };
    if (before) before(c);
    const wrote = G.evtLog.length;
    const n = typeof turns === 'function' ? turns(c) : turns || TURNS;
    for (let i = 0; i < n; i++) { if (!turns) G.month = 8; await c._endTurn_updateSystems(1 / 12, '', { silent: true }); } // 八月：夏秋风季，从前海寇来得最多的时候
    const made = {}; [...G.evtLog].slice(wrote).forEach((e) => { if (MADE_UP.includes(e.type)) made[e.type] = (made[e.type] || 0) + 1; });
    return { c, G, made, n: from, wrote, newArmies: names(G.armies).filter((x) => !had.armies.includes(x)), newFacs: names(G.facs).filter((x) => !had.facs.includes(x)), newWars: (G.activeWars || []).length - had.wars, revolts: [...((G.minxin || {}).revolts || [])].filter((r) => r.status === 'ongoing') };
  };
}
module.exports = { settler, MADE_UP };
