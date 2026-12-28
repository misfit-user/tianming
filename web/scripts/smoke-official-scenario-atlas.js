#!/usr/bin/env node
'use strict';
// 官方剧本派生的「从哪儿开场」（scripts/official-scenario-atlas.js）：主角此刻所在的府州，落到山河境的世界坐标。
// 认地名、配准都是正式游戏的那两份代码，这里给它一张小图，看落点对不对
const assert = require('assert/strict');
const { openingSeat } = require('./official-scenario-atlas.js');

// 一张等距经纬的小图：西北角在东经一百度、北纬四十度，一度二十像素；两处治所各写一种记法
const region = (id, name, lon, lat, extra) => ({ id, name, factionId: 'f', points: [[0, 0], [1, 0], [1, 1]], ...extra, center: [(lon - 100) * 20, (40 - lat) * 20] });
const book = (hero, more = {}) => ({
  playerInfo: { characterName: '某', factionName: '甲朝' },
  characters: [{ name: '旁人', location: '东城' }, { name: '某', isPlayer: true, faction: '甲朝', ...hero }],
  factions: [{ id: 'f', name: '甲朝', capital: '东城' }],
  map: {
    width: 400, height: 400, projection: { type: 'equirectangular', bbox: [100, 20, 120, 40], scale: 20, offset: [0, 0] },
    regions: [region('r1', '西城', 104, 35), region('r2', '东城', 114, 32, { referenceSeat: [290, 150] })]
  },
  ...more
});
const world = (lon, lat) => [(lon - 55) * 20, (67 - lat) * 20];

assert.deepEqual(openingSeat(book({ location: '西城·行宫·东阁' })), world(104, 35), '主角写明的所在，拆开认得出府州的就是那里');
assert.deepEqual(openingSeat(book({ location: '某山深处' })), world(114.5, 32.5), '认不出的，用本方都城；都城写了治所的照治所');
assert.deepEqual(openingSeat(book({ isPlayer: false, location: '西城' })), world(104, 35), '没标主角的，照开局所写的姓名找');
assert.equal(openingSeat(book({ location: '某山深处' }, { factions: [{ id: 'f', name: '甲朝' }] })), null, '都没有，就没有');
const flat = book({ location: '西城' });
delete flat.map.projection;
assert.equal(openingSeat(flat), null, '舆图没有经纬，落不到山河境上');
assert.equal(openingSeat({ characters: [] }), null, '没有舆图的一卷');
console.log('[smoke-official-scenario-atlas] PASS');
