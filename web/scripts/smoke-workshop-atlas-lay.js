#!/usr/bin/env node
// 剧本工坊 · 铺图（web/workshop-atlas/scroll-atlas-lay.js）：一份州县名单，借一幅底图，铺成整幅新图。
//   名单一行一处，几种写法都认；没写名字、没写经纬的说得出是哪一行。
//   旧地谁近归谁，挤着的从中裁开，指明了的整块占；太远的留着没主，夹在中间的小块不留空。
//   印到新纸上：治所照经纬落在原处，游戏与山水底图都认这副经纬；两边各画各的界，并到一处不留裂缝。
//   写进稿子：地块、省道、四邻、区划、势力名下的单子一起立起来，体检没有病；口数写明的照写明的，说了总数的照底图摊。
//   原先写好的州县照名字认回来；重铺一回，撤下的跟着撤，作者改过的数留着。
//   同一笔重放还是那幅图，撤得回；原卷与底图一个字不动。官方的图不整幅换。
//   照旧图起（borrow）：底图上认得出都城；各方点一处治所，旧地归离得最近的一方；铺出来的正是先前看着的那几处。
//   白纸：在空图上绘一块地，纸就是正式游戏里的那片山川，头一块地就落在它的经纬上。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { isDeepStrictEqual } = require('util');
const L = require('../workshop-atlas/scroll-atlas-lay.js');
const { ROWS, COLS, box, lot, base, at, cold } = require('./lib/workshop-fake-ground.js');
const M = require('../workshop-atlas/scroll-atlas-model.js'), C = require('../workshop-atlas/scroll-atlas-carve.js'), V = M.survey, S = M.shape;

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-atlas-lay] FAIL ' + msg);
  passed++;
}
const J = JSON.stringify, near = (a, b, d) => Math.abs(a - b) <= d, close = (a, b, d) => a.length === b.length && a.every((x, i) => near(x, b[i], d));
const why = (run) => { try { run(); } catch (err) { return err.message; } return ''; };

// ———— 名单一行 ————
{
  const read = (said) => { const r = L.line(said); return [r.name, r.aliases.join('、'), r.at && r.at.join(), r.of.join('+'), r.people].join('|'); };
  const same = {
    '襄阳||112.13,32.02||0': ['襄阳 112.13,32.02', '襄阳　１１２．１３，３２．０２', '襄阳 东经112.13° 北纬32.02°', '襄阳 112.13E 32.02N', '襄阳 32.02,112.13', '襄阳 (112.13, 32.02)', { name: '襄阳', at: [112.13, 32.02] }, { name: '襄阳', at: '112.13,32.02' }],
    '襄阳|岘首、樊城|112.13,32.02||320000': ['襄阳（岘首、樊城） 112.13,32.02 320000', '襄阳(岘首,樊城) 112.13,32.02 32万口', { name: '襄阳', at: [112.13, 32.02], aka: ['岘首', '樊城'], people: 320000 }],
    '京兆|||京兆府+同州|0': ['京兆=京兆府+同州', '京兆 ＝ 京兆府＋同州', '京兆=京兆府、同州', { name: '京兆', of: ['京兆府', '同州'] }],
    '京兆|三辅|108.95,34.27|京兆府+同州|1500000': ['京兆（三辅）=京兆府+同州 108.95,34.27 150万'],
    '京兆|||京兆府|900000': ['京兆=京兆府 900000']
  };
  for (const [want, says] of Object.entries(same)) for (const said of says) check(read(said) === want, '名单「' + (typeof said === 'string' ? said : J(said)) + '」读成 ' + read(said));
  check(why(() => L.line('112.13,32.02')).includes('没写名字') && why(() => L.line('襄阳')).includes('「襄阳」没写经纬') && why(() => L.line('襄阳 1')).includes('「襄阳」的经纬没看懂'), '缺名字、缺经纬、数目不对：说得出是哪一行');
}

// ———— 底图：六列四行，一格经纬各一度；最右边隔着海有一座岛 ————
const ground = cold(base());
// 两方：甲（主角）在西，乙在东
const blank = (more) => ({ id: 'new', name: '新卷', factions: [{ id: 'fa', name: '甲方', territories: [], provinceIds: [] }, { id: 'fb', name: '乙方' }], playerInfo: { factionId: 'fa', factionName: '甲方' }, adminHierarchy: {}, ...more });
const spot = (name, where, more) => ({ name, at: Array.isArray(where) ? where : at(where), ...more });
const circuit = (name, ownerId, places, more) => ({ name, ownerId, places, ...more });
const region = (sc, name) => sc.map.regions.find((r) => r.name === name);
const area = (r) => S.polygons(r).reduce((s, poly) => s + poly.reduce((t, ring, i) => t + (i ? -1 : 1) * Math.abs(S.area(ring)), 0), 0);
// 走一笔：铺、写、体检、重放、撤回；原卷与底图不动
function deed(sc, want, from = ground, make = M.lay) {
  cold(sc);
  const was = J(sc) + J(from), { op, told } = make(sc, from, want), p = M.plan(sc, op), now = J(p.next);
  check(J(M.audit(p.next).problems) === '[]' && J(M.audit(p.next).warnings) === '[]', p.detail + '：体检没有病：' + J(M.audit(p.next)));
  check(J(M.plan(sc, JSON.parse(J(op))).next) === now && J(M.copyFrom(p.next, sc, p.paths)) === J(sc) && J(sc) + J(from) === was, p.detail + '：同一笔重放还是那幅图，照路径撤得回，原卷与底图没被改动');
  return { sc: p.next, op, told, p, k: op.sheet.projection.scaleX / 100 };
}

// 几处占的地：各自多大（底图上的平方像素）；彼此不压着，合起来多大
const sizes = (r) => Object.fromEntries(r.sc.map.regions.map((c) => [c.name, Math.round(area(c) / r.k ** 2 / 100) * 100]));
const apart = (r) => { const l = r.sc.map.regions.map((c) => S.polygons(c)), all = C.weld(l, V.grid(r.sc.map)); return near(all.reduce((s, poly) => s + poly.reduce((t, ring, i) => t + (i ? -1 : 1) * Math.abs(S.area(ring)), 0), 0), r.sc.map.regions.reduce((s, c) => s + area(c), 0), 5); };
const want = (list, more) => ({ ground: '底图', circuits: list, ...more });

// ———— 谁近归谁 ————
{
  const r = deed(blank(), want([circuit('西郡', 'fa', [spot('西城', '丑二', { aliases: ['旧西都'] })]), circuit('东郡', 'fb', [spot('东城', '丑五')])])), w = region(r.sc, '西城'), e = region(r.sc, '东城');
  check(J(sizes(r)) === J({ 西城: 120000, 东城: 123600 }) && w.geometry.type === 'Polygon' && e.geometry.type === 'MultiPolygon' && e.points.length === e.geometry.coordinates[0][0].length, '东西各占一半，隔海的岛跟着东边；轮廓的几份抄本说的是大的那一片：' + J(sizes(r)));
  check(w.population === 1200000 && e.population === 1300000 && w.prosperity === 53 && w.terrain === '平原', '口数、富庶、地形照底图那片地合起来');
  check(J(w.neighbors) === J([e.id]) && J(e.neighbors) === J([w.id]) && r.sc.map.edges.length === 1 && near(r.sc.map.edges[0].sharedBoundaryLength, 400 * r.k, .1) && !r.sc.map.roads.length, '两处相邻，共着四格长的界');
  // 治所照经纬落在原处；四边的白一样宽，长边一千六百
  const m = r.sc.map, q = m.projection, put = ([x, y]) => [(x - q.bbox[0]) * q.scaleX + q.offset[0], (q.bbox[3] - y) * q.scaleY + q.offset[1]];
  check(close(w.geographicCenter, [101.5, 32.5], 1e-6) && close(put(w.geographicCenter), w.center, .01) && close(put(e.geographicCenter), e.referenceSeat, .01), '治所落在它的经纬上');
  const b = S.bbox(m.regions.flatMap((c) => S.polygons(c)));
  check(close([b[0], b[1], m.width - b[2], m.height - b[3]], [48, 48, 48, 48], 1) && near(Math.max(b[2] - b[0], b[3] - b[1]), 1600, .1), '新纸裁到有地的范围');
  check(J(w.aliases) === J(['旧西都']) && w.d === undefined && w.path.startsWith('M'), '别名记在地块上');
  // 区划：主角一方挂在 player 名下，别方照编号；省道记着治所
  const h = r.sc.adminHierarchy, west = h.player.divisions[0], town = west.children[0];
  check(J(Object.keys(h)) === J(['player', 'fb']) && h.player.factionId === 'fa' && west.name === '西郡' && west.capitalChildId === town.id && town.mapRegionId === w.id && w.adminBinding === town.id && town.population === 1200000 && town.populationDetail.households === 240000, '省道、州县随图立起，主角一方在 player 名下');
  check(J(r.sc.factions[0].territories) === J(['西城']) && J(r.sc.factions[0].provinceIds) === J([w.id]) && r.sc.factions[1].territories === undefined, '势力名下的辖地单子跟着写，本来没有的不硬添');
  check(r.p.brief === '2 处，隶 2 道：甲方 1、乙方 1' && r.sc.map.ground === '底图' && J(r.told) === J({ reach: 500, moved: [], idle: [], links: [], dropped: [] }), '说得出铺了什么：' + r.p.brief);
}

// ———— 挤着的裁开、指明了的整块占、远的留着、夹着的不留空 ————
{
  // 丑二里挤着三处；寅五写明只占两格
  const r = deed(blank(), want([circuit('西郡', 'fa', [spot('甲城', [101.2, 32.8]), spot('乙城', [101.8, 32.7]), spot('丙城', [101.4, 32.2])]), circuit('东郡', 'fb', [{ name: '丁城', own: ['old-寅五', 'old-寅六'] }])], { reach: 130 }));
  const cells = r.sc.map.regions;
  check(apart(r) && cells.every((c) => V.inside(S.polygons(c), c.center)) && region(r.sc, '丁城').geometry.type === 'Polygon' && near(area(region(r.sc, '丁城')) / r.k ** 2, 20000, 1), '挤在一格里的三处各得一片，治所都在自己界内；写明占哪几格的，不多不少正是那几格');
  const trio = ['甲城', '乙城', '丙城'].map((n) => region(r.sc, n));
  check(trio.every((a) => trio.every((b) => a === b || a.neighbors.includes(b.id))), '挤着的三处彼此相邻');
  check(r.told.idle.length > 0 && r.told.idle.every((x) => !['丑二', '寅五', '寅六'].includes(x.name)) && close(r.told.idle[0].at, at(r.told.idle[0].name), .51), '管不到的旧地报出名字与所在：' + r.told.idle.map((x) => x.name));
  check(r.told.links.length === 1 && r.told.links[0].type === 'land' && r.sc.map.roads.length === 1 && r.sc.map.roads[0].distanceKm === r.told.links[0].km, '东西两片不挨着：拣最近的两处连一条路，图不断成两截');
}
{
  // 只看挤着的那一格：人一半照地、一半照处数摊；裁出来的界，北边那一处也跟着点点对得上
  const r = deed(blank(), want([circuit('郡', 'fa', [spot('甲城', [101.05, 32.9]), spot('乙城', [101.2, 32.8]), spot('丙城', [101.9, 32.1]), { name: '北邻', own: ['old-子二'] }])], { reach: 1 }));
  const cells = r.sc.map.regions, trio = cells.slice(0, 3), half = trio.map((c) => 1e5 * (area(c) / r.k ** 2 / 10000 + 1 / 3) / 2);
  check(near(trio.reduce((s, c) => s + area(c), 0) / r.k ** 2, 10000, 1) && Math.min(...half) < 30000 && trio.every((c, i) => near(c.population, half[i], 200)), '挤在一格里的，人不全照地摊：' + trio.map((c) => c.population));
  const met = C.borders(cells.map((c) => [c.name, S.polygons(c)]), V.grid(r.sc.map)).filter((e) => e.key === '北邻' && e.other).reduce((s, e) => s + Math.hypot(e.a[0] - e.b[0], e.a[1] - e.b[1]), 0);
  check(near(met / r.k, 100, .1), '裁开以后，与旧邻的界两边一个点一个点都对得上');
}
{
  // 围成一圈的八处，中间那一格谁都没写
  const ring = ['子一', '子二', '子三', '丑一', '丑三', '寅一', '寅二', '寅三'];
  const r = deed(blank(), want([circuit('环', 'fa', ring.map((n) => ({ name: n + '城', own: ['old-' + n] })))]));
  check(Object.values(sizes(r)).reduce((a, b) => a + b, 0) === 90000 && Object.values(sizes(r)).filter((x) => x === 20000).length === 1 && !r.told.idle.some((x) => x.name === '丑二'), '夹在中间没人要的一格，归挨着的一处，不留空洞');
}
{
  // 整道要来：那一道的六格各归各，里头另写了一处的让给它；别道的不带
  const west = ROWS.flatMap((r) => COLS.slice(0, 3).map((c) => r + c)), soft = west.map((n) => ({ name: n, own: ['old-' + n], soft: true }));
  const r = deed(blank(), want([circuit('西郡', 'fa', soft), circuit('新郡', 'fb', [spot('新城', [101.5, 32.4], { terrain: '盆地' })])]));
  check(r.sc.map.regions.length === 12 && !region(r.sc, '丑二') && region(r.sc, '新城').owner === 'fb' && region(r.sc, '新城').terrain === '盆地' && near(area(region(r.sc, '新城')) / r.k ** 2, 10000, 1), '整道要来的，里头另写了一处的让给那一处');
}
{
  // 落在水里的挪上岸；离岸太远的一次说全；同一点上的两处裁不开
  const r = deed(blank(), want([circuit('海', 'fa', [spot('海口', [106.3, 32.5]), spot('内城', '丑四')])]));
  check(r.told.moved.length === 1 && r.told.moved[0].name === '海口' && near(r.told.moved[0].km, 28, 1) && close(region(r.sc, '海口').geographicCenter, [105.95, 32.5], .04), '落在海里的挪到最近的岸上，离水边留一点；说得出挪了多远：' + region(r.sc, '海口').geographicCenter);
  const say = (list, more) => why(() => M.lay(blank(), ground, want([circuit('郡', 'fa', list)], more)));
  check(/太远.*「极西」（85,32）\d+ 千米、「极东」（125,32）\d+ 千米/.test(say([spot('极西', [85, 32]), spot('极东', [125, 32]), spot('内城', '丑四')])), '离地太远的几处一次说全');
  check(say([spot('甲', '丑四'), spot('乙', '丑四')]).includes('「丑四」里挤着 2 处（甲、乙），挨得太近'), '同一点上的两处：说清挤在哪儿');
  check(say([{ name: '甲', own: ['old-丑四'] }, { name: '乙', own: ['old-丑四'] }]).includes('「丑四」同时派给了「甲」和「乙」') && say([spot('甲', '丑四'), spot('甲', '丑五')]).includes('「甲」报了两回') && say([]).includes('名单是空的'), '一格派给两处、一名报两回、空名单：各有话说');
}

// ———— 口数 ————
{
  const own = (name, lots, more) => ({ name, own: lots.map((n) => 'old-' + n), ...more }), west = circuit('西郡', 'fa', [own('甲', ['丑一'], { people: 700000 }), own('乙', ['丑二', '丑三'])], { people: 1000000 }), east = circuit('东郡', 'fb', [own('丙', ['丑四']), own('丁', ['丑五', '丑六'])]);
  const heads = (r) => r.sc.map.regions.map((c) => c.population), rich = cold(base({ people: (n) => (n === '丑四' ? 700000 : 100000) }));
  const a = heads(deed(blank(), want([west, east], { people: 3000000 }), rich));
  check(J(a) === J([700000, 300000, 1560000, 444000]), '写明的照写明的；道有总数的，余下的归没写的；全图有总数的，再余下的照底图那片地的多寡摊：' + a);
  const b = heads(deed(blank(), want([east]), rich));
  check(J(b) === J([700000, 200000]), '都没说的，照底图：' + b);
  const bare = heads(deed(blank(), want([east]), cold({ ...base(), adminHierarchy: {} })));
  check(near(bare[0], 80000, 8000) && near(bare[1], 160000, 16000), '底图也没记口数的，照一平方千米八口算：' + bare);
  check(why(() => M.lay(blank(), rich, want([circuit('西郡', 'fa', [spot('甲', '丑一', { people: 900000 }), spot('乙', '丑三')], { people: 800000 })]))).includes('「西郡」的口数 800000'), '写明的几处已经超过总数：说出来，不凑');
}

// ———— 原先写好的区划认回来；重铺一回 ————
{
  const sc = blank({ adminHierarchy: {
    甲方: { factionName: '甲方', divisions: [{ id: 'd1', name: '西郡', officialPosition: '郡守', population: 5, description: '旧有的郡', children: [
      { id: 'd11', name: '甲城', officialPosition: '甲城令', population: 40000, prosperity: 90, children: [] }, { id: 'd12', name: '山寨', population: 300, children: [] }] }] },
    fb: { factionId: 'fb', divisions: [{ id: 'd2', name: '乙城', officialPosition: '乙城尉', children: [] }] } } });
  const a = deed(sc, want([circuit('西郡', 'fa', [spot('甲城', '丑一'), spot('乙城', '丑三')])])), h = a.sc.adminHierarchy, west = h.甲方.divisions[0];
  check(J(Object.keys(h)) === J(['甲方', 'fb']) && west.id === 'd1' && west.officialPosition === '郡守' && west.description === '旧有的郡' && J(west.children.map((n) => n.id)) === J(['d11', 'd2', 'd12']) && !h.fb.divisions.length, '同名的省道、州县认回来：官长、说明都在，归了别方的挪过去，图上没有的原样留着');
  check(west.children[0].population === 40000 && west.children[0].prosperity === 90 && west.children[1].officialPosition === '乙城尉' && west.children[1].population > 1e5 && west.population === 40300 + west.children[1].population && region(a.sc, '甲城').adminBinding === 'd11', '区划里写着的口数、富庶照旧，没写的照底图；郡的合计重合一遍');

  // 重铺：甲城还在，乙城换成丙城；作者在两回之间把甲城的口数改过
  const mid = JSON.parse(J(a.sc)); mid.adminHierarchy.甲方.divisions[0].children[0].population = 55555;
  const b = deed(mid, want([circuit('西郡', 'fa', [spot('甲城', '丑一')]), circuit('北郡', 'fb', [spot('丙城', '丑三')])]));
  const kids = b.sc.adminHierarchy.甲方.divisions[0].children;
  check(region(b.sc, '甲城').id === region(a.sc, '甲城').id && b.sc.map.id === a.sc.map.id && !region(b.sc, '乙城') && J(kids.map((n) => n.name)) === J(['甲城', '山寨']), '重铺：同名的沿用旧编号，撤下的州县连它的区划一起撤，本来不在图上的留着');
  check(b.p.brief.endsWith('；撤下旧图 1 处：乙城') && b.p.detail.endsWith('，撤下旧图 1 处') && J(b.told.dropped) === J(['乙城']) && !a.p.brief.includes('撤下') && !a.told.dropped.length, '撤了旧图上哪几处，说得明白：' + b.p.brief);
  check(kids[0].population === 55555 && b.sc.adminHierarchy.fb.divisions[0].name === '北郡', '作者改过的口数留着');
  const c = deed(JSON.parse(J(b.sc)), want([circuit('北郡', 'fb', [spot('丙城', '丑二')])])), left = c.sc.adminHierarchy;
  check(J(left.甲方.divisions.map((d) => [d.name, d.children.map((n) => n.name)])) === J([['西郡', ['山寨']]]) && left.fb.divisions[0].children.length === 1 && region(c.sc, '丙城').population > region(b.sc, '丙城').population, '再铺：上一回摊上去、没人动过的口数跟着新地重摊');
}
{
  // 一口气铺了两回，只重放后一回：还是那幅图，连图的编号都一样
  const a = deed(blank(), want([circuit('西郡', 'fa', [spot('甲城', '丑一'), spot('乙城', '丑三')])])), b = deed(a.sc, want([circuit('西郡', 'fa', [spot('甲城', '丑二')]), circuit('东郡', 'fb', [spot('丙城', '丑四')])])), once = M.plan(blank(), b.op).next;
  check(isDeepStrictEqual(once, b.sc), '铺两回，只重放后一回，还是同一幅');
}
{
  // 一道分给两方：省道只登记一个，两方名下各有一条
  const r = deed(blank(), want([circuit('荆', 'fa', [spot('南', '寅二')]), circuit('荆', 'fb', [spot('北', '子二')])])), h = r.sc.adminHierarchy;
  check(r.sc.map.circuitRegistry.length === 1 && r.sc.map.circuitRegistry[0].memberRegionIds.length === 2 && h.player.divisions[0].name === '荆' && h.fb.divisions[0].name === '荆' && h.player.divisions[0].id !== h.fb.divisions[0].id, '一道分属两方');
  // 主角是谁照铺图那一刻的记：先铺图、后换主角，重放出来还是同一幅
  const early = deed(blank({ playerInfo: {} }), want([circuit('荆', 'fa', [spot('南', '寅二')])]));
  check(J(Object.keys(early.sc.adminHierarchy)) === J(['fa']) && J(Object.keys(M.plan(blank(), early.op).next.adminHierarchy)) === J(['fa']), '还没定主角的，照势力编号立区划；重放时不看后来定了谁');
}

// ———— 底图两边各画各的界：并到一处不留裂缝，也不留针眼 ————
{
  const lotOf = (x, y, ring) => [...ring, ring[0]].map((q) => [q[0] + x, q[1] + y]);
  // 丑二的右边：上半截与丑三严丝合缝，中间凹进去针眼大的一格，下半截缩开一线，一直开口到底
  const loose = lotOf(100, 100, [[0, 0], [100, 0], [100, 30], [99.6, 30], [99.6, 30.4], [100, 30.4], [100, 60], [99.9, 100], [0, 100]]);
  const r = deed(blank(), want([circuit('郡', 'fa', [{ name: '大城', own: ['old-丑二', 'old-丑三'] }, spot('小城', '子六')])], { reach: 60 }), cold(base({ bend: { 丑二: [loose] } })));
  const g = region(r.sc, '大城').geometry, turn = g.coordinates[0].slice(0, -1), sharp = turn.filter((q, i, l) => { const a = l[(i || l.length) - 1], b = l[(i + 1) % l.length], u = [a[0] - q[0], a[1] - q[1]], v = [b[0] - q[0], b[1] - q[1]]; return (u[0] * v[0] + u[1] * v[1]) / Math.hypot(...u) / Math.hypot(...v) > .99; });
  check(g.type === 'Polygon' && g.coordinates.length === 1 && !sharp.length && near(area(region(r.sc, '大城')) / r.k ** 2, 20000, 5), '并成一处以后没有针眼，也没有钻进去又原路退回来的细缝：' + J(turn));
  // 针眼大的飞地另有其主的，洞与地都留着
  const from = base({ bend: { 丑二: [box(100, 100, 100, 100), box(150, 150, .5, .5)] } }), heart = lot('心', [box(150, 150, .5, .5)], '西道', ['丑二']);
  from.map.regions.push(heart); from.adminHierarchy.old.divisions[0].children.push({ id: 'd-old-心', name: '心', mapRegionId: 'old-心', population: 10, children: [] });
  const e = deed(blank(), want([circuit('郡', 'fa', [{ name: '大城', own: ['old-丑二'] }]), circuit('客', 'fb', [{ name: '飞地', own: ['old-心'] }, spot('小城', '子六')])], { reach: 60 }), cold(from));
  check(region(e.sc, '大城').geometry.coordinates.length === 2 && region(e.sc, '飞地').neighbors.includes(region(e.sc, '大城').id) && area(region(e.sc, '飞地')) < 5, '里头另有一处的小洞留着');
}

// ———— 照旧图起 ————
{
  const B = M.borrow, read = (cap) => B.capitalOf({ capital: cap });
  check(J([read('丑二（行在）'), read('洛阳、长安'), read(' 许都 '), read(''), read(null), read(['邺']), read('一二三四五六七八九十一二三')]) === J(['丑二', '洛阳', '许都', '', '', '', '']), '势力写着的都城：注文、并列的第二处不算，写成一长句的不算');
  // 底图上的几处改个叫法：带「府」的、一处两名的、记着别名的、同名异级的
  const from = base(), name = (a, b, more) => Object.assign(from.map.regions.find((r) => r.name === a), { name: b }, more);
  name('丑二', '成都府'); name('寅一', '京兆府·长安'); name('子三', '相州', { aliases: ['邺城', '邺'] }); name('卯一', '许州'); name('卯二', '许县');
  from.map.geographicReferences = [{ name: '建业', lonLat: at('寅五') }, { name: '龙编', lonLat: at('卯六'), accepted: false }];
  const idx = M.index(cold(from)), hall = (s) => B.seatOf(idx, s)?.label;
  check(J(['成都', '长安', '京兆', '邺', '建业'].map(hall)) === J(['成都府', '京兆府·长安', '京兆府·长安', '相州', '寅五']), '都城认得出：差一个「府」字、一处两名、别名、图上另记着经纬的旧地名');
  check([hall('许'), hall('龙编'), hall('新都'), hall('')].every((x) => !x), '两处都像、不算数的旧地名、底图上没有的：认不出，不乱猜');
  check(B.seatAt(idx, at('丑四')).label === '丑四' && B.seatAt(idx, [106.3, 32.5]).label === '丑六' && !B.seatAt(idx, [125, 32]) && close(B.lonLatOf(idx, B.seatAt(idx, at('丑四'))), at('丑四'), .01), '照经纬认：落在水里的认最近的岸，离得太远的不认');
}
{
  // 三方：甲方写着都城「丑二」，乙方写着底图上没有的「新都」，丙方没写
  const three = () => blank({ factions: [{ id: 'fa', name: '甲方', capital: '丑二' }, { id: 'fb', name: '乙方', capital: '新都', territories: [] }, { id: 'fc', name: '丙方', capital: '' }] });
  const B = M.borrow, idx = M.index(ground), owner = { 丑二: 'fa', 丑五: 'fb', 卯三: 'fc' }, seats = Object.entries(owner).map(([n, id]) => ({ ownerId: id, id: 'old-' + n }));
  const land = (got) => Object.fromEntries(idx.cells.filter((c) => got.owners.has(c.i)).map((c) => [c.label, got.owners.get(c.i)])), a = B.divide(idx, seats), mine = land(a);
  check(Object.entries(owner).every(([n, id]) => mine[n] === id) && mine.子一 === 'fa' && mine.子六 === 'fb' && mine.岛 === 'fb' && new Set(Object.values(mine)).size === 3, '旧地归离得最近的一方：' + J(mine));
  check(a.reach % 20 === 0 && J(land(B.divide(idx, seats, { reach: a.reach }))) === J(mine) && Object.keys(land(B.divide(idx, seats, { reach: 100 }))).length < Object.keys(mine).length, '没定远近的照疏密定；人拉尺子拉到同一个数，分出来一样；拉近了，分得少');
  const near2 = [seats[0], { ownerId: 'fb', id: 'old-丑四' }], b = B.divide(idx, near2);
  check(b.reach === 420 && J(land(B.divide(idx, near2, { reach: 420 }))) === J(land(b)), '治所挨得近的，管得近些，也是整数：' + b.reach);
  check(B.divide(idx, []).owners.size === 0 && why(() => B.divide(idx, [...seats, { ownerId: 'fd', id: 'old-丑二' }])).includes('「丑二」已是别家的治所') && why(() => B.divide(idx, [{ ownerId: 'fa', id: '没有' }])).includes('没有这一处'), '还没点的不分地；一处坐不了两家，底图上没有的坐不了');
  const bald = base(); delete bald.map.projection;
  check(why(() => B.divide(M.index(cold(bald)), [])).includes('没有经纬'), '没有经纬的图借不了，一上来就说');
  const heads = B.peopleOf(ground, idx), look = M.index(B.mock(three(), idx, a.owners), 'map');
  check(heads.get(idx.byName.get('丑二')[0].i) === 1e5 && look.cells.every((c) => (c.owner === 'unowned' ? !(c.label in mine) : mine[c.label] === c.owner)) && look.cells.length === 25, '没写之前看一眼：底图的地，归了谁的写谁的名');
  const kin = blank({ factions: [{ id: 'fa', name: '甲方' }, { id: 'old', name: '旧主' }] });
  check(M.index(B.mock(kin, idx, B.divide(idx, seats.slice(0, 1)).owners), 'map').cells.every((c) => c.owner !== 'old'), '本卷也有一方与底图的旧主同号：没点它的治所，就没有它的地');

  const r = deed(three(), { ground: '底图', seats }, ground, B.compose), cells = r.sc.map.regions, old = (c) => (c.name === '新都' ? '丑五' : c.name);
  check(J(Object.fromEntries(cells.map((c) => [old(c), c.owner]).sort())) === J(Object.fromEntries(Object.entries(mine).sort())) && r.sc.map.ground === '底图', '铺出来的正是先前看着的那几处，各归各家');
  check(J(region(r.sc, '新都').aliases) === J(['丑五']) && !region(r.sc, '丑五') && J(r.sc.factions.map((f) => f.capital)) === J(['丑二', '新都', '卯三']), '治所叫势力写着的都城名，旧名作别名；没写都城的，记上这处治所');
  const later = three(); later.factions[2].capital = '丙都';
  check(M.plan(cold(later), r.op).next.factions[2].capital === '丙都', '这一笔落下之前，作者自己写上了都城的，不改它');
  const tree = r.sc.adminHierarchy, seat = (id, n) => { const root = tree[id === 'fa' ? 'player' : id]; return root.divisions.find((d) => d.children.some((k) => k.name === n)); };
  check(J(cells.map((c) => c.circuitName).sort()) === J(idx.cells.filter((c) => c.label in mine).map((c) => c.slice.label).sort()) && seat('fb', '新都').children.length > 1, '省道照底图');
  check(cells.reduce((s, c) => s + c.population, 0) === cells.length * 1e5 && deed(three(), { ground: '底图', seats, people: 5e6 }, ground, B.compose).sc.map.regions.reduce((s, c) => s + c.population, 0) === 5e6, '口数照底图；说了全图共多少的，照份数摊');
}
{
  // 底图上同名的两处分开写；写着的都城名已是底图上别处的名，不去抢；一道的治所照底图
  const from = base(); from.map.regions.find((r) => r.name === '丑五').name = '丑二'; from.adminHierarchy.old.divisions[1].capitalChildId = 'd-old-寅五';
  const sc = blank({ factions: [{ id: 'fa', name: '甲方', capital: '子一' }] }), r = deed(sc, { ground: '底图', seats: [{ ownerId: 'fa', id: 'old-寅二' }], reach: 900 }, cold(from), M.borrow.compose);
  check(J(r.sc.map.regions.filter((c) => c.name.startsWith('丑二')).map((c) => c.name).sort()) === J(['丑二', '丑二（东道）']) && region(r.sc, '寅二') && r.sc.map.regions.filter((c) => c.name === '子一').length === 1, '同名的两处添上省道分开；都城名叫别处占着的，治所仍叫旧名');
  const east = r.sc.adminHierarchy.player.divisions.find((d) => d.name === '东道');
  check(east.children.find((d) => d.id === east.capitalChildId).name === '寅五', '一道的治所，还是底图上那一处');
  check(why(() => M.plan(blank(), { ...r.op, courts: [{ ownerId: 'fa', id: '没有' }] })).includes('不完整'), '都城指到没有的一处，不写');
}

// ———— 白纸 ————
// 一幅图的经纬，正式游戏（tm-shanhe-runtime.js）与工坊的山水底图（scroll-atlas-relief.js）怎么认：装进 vm 里跑真代码
const any = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k in t ? t[k] : any()), set: () => true, apply: () => any(), construct: () => any() });
const run = (file, more) => { const w = { URL, URLSearchParams, location: { search: '', href: 'file:///game/index.html' }, console, setTimeout, clearTimeout, addEventListener() {}, TM: {}, ...more, document: { currentScript: { src: 'file:///game/' + file }, createElement: any, getElementById: () => null, querySelector: () => null, head: any(), body: any(), addEventListener() {} } }; w.window = w; vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), w, { filename: file }); return w; };
const projection = run('tm-shanhe-runtime.js', { DOMMatrix: class {}, MutationObserver: class { observe() {} disconnect() {} }, requestAnimationFrame() {}, cancelAnimationFrame() {} }).TMShanheRuntime.projection;
const relief = run('workshop-atlas/scroll-atlas-relief.js', { Image: class {} }).TM.ScrollAtlasRelief.frame;
{
  const old = { regions: [], width: 1200, height: 720, source: 'tm-atlas', atlasSchema: 'tm-atlas/1' };   // 早先铺开过的空图
  for (const [what, sc] of [['没有舆图这一键的', blank()], ['铺开过空图的', blank({ map: old })], ['舆图是空对象的', blank({ map: {} })]]) {
    cold(sc);
    const paper = M.index(sc), f = V.frame(paper.map), pt = f.point([113.6, 34.8]);
    check(paper.map.width === 2100 && f.geo && close(f.exact([1050, 770]), [107.5, 28.5], 1e-9), what + '一卷：白纸就是正式游戏里的那片山川');
    const one = M.plan(sc, { kind: 'draw', id: '', name: '甲城', ownerId: 'fa', circuitName: '西郡', points: [[pt[0] - 40, pt[1] - 40], [pt[0] + 40, pt[1] - 40], [pt[0] + 40, pt[1] + 40], [pt[0] - 40, pt[1] + 40]] });
    const m = one.next.map, plate = relief(m), w = projection(m)?.forward || [];
    check(M.audit(one.next).ok && plate && close([...plate], [1, 0, 0, 1, 0, 0], 1e-9) && close([w[0] * 113.6 + w[2] * 34.8 + w[4], w[1] * 113.6 + w[3] * 34.8 + w[5]], pt, 1e-6), what + '一卷：绘下头一块地，工坊的山川底图与正式游戏都认得它在哪儿：' + J([plate, w]));
    check(J(M.copyFrom(one.next, sc, one.paths)) === J(sc), '撤得干净');
  }
  // 自己写着经纬的空图，不当白纸
  const mine = { regions: [], width: 900, height: 500, projection: { type: 'equirectangular', bbox: [100, 20, 118, 30], scale: 50, offset: [0, 0] }, source: 'tm-atlas', atlasSchema: 'tm-atlas/1' }, sc = cold(blank({ map: mine }));
  const { next } = M.plan(sc, { kind: 'draw', id: '', name: '甲城', ownerId: 'fa', circuitName: '西郡', points: [[100, 100], [200, 100], [200, 200], [100, 200]] });
  check(M.index(sc).map === sc.map && J([next.map.width, next.map.height, next.map.projection]) === J([900, 500, mine.projection]), '自己写着经纬的空图：幅面、经纬照它自己的');
}

// ———— 游戏与山水底图认这副经纬 ————
{
  const r = deed(blank(), want([circuit('西郡', 'fa', ['子一', '丑二', '寅三', '卯一'].map((n) => spot(n + '城', n))), circuit('东郡', 'fb', ['子五', '卯四', '寅六'].map((n) => spot(n + '城', n)))]));
  const p = projection(r.sc.map);
  check(p && p.checks === 7 && p.maxError < .02 && !p.centerOffsets && near(p.sx, r.k * 100, .001), '正式游戏照经纬把新图摆到真山水上，七处治所都对得上：' + (p && p.maxError));
  const plate = relief(r.sc.map);
  const [a, b, c, d, e, f] = plate || [], town = region(r.sc, '卯四城'), [x, y] = [(town.geographicCenter[0] - 55) * 20, (67 - town.geographicCenter[1]) * 20];
  check(plate && close([a * x + c * y + e, b * x + d * y + f], town.center, .02), '工坊的山水底图也认，山川落在该在的地方');
}

// ———— 真底图：晚唐 ————
{
  const ROOT = path.resolve(__dirname, '..', '..', 'scenarios'), official = (head) => cold(JSON.parse(fs.readFileSync(path.join(ROOT, fs.readdirSync(ROOT).find((f) => f.startsWith(head) && f.endsWith('（官方）.json'))), 'utf8')));
  const tang = official('晚唐'), idx = M.index(tang), pick = (n) => idx.byName.get(n)[0].id;
  const list = { 司隶: ['洛阳 112.45,34.62', '河内 112.95,35.1', '弘农 110.9,34.52', '长安 108.95,34.27', '冯翊 109.94,34.79', '扶风 107.88,34.37'], 豫州: ['许都 113.85,34.02', '汝南 114.35,33', '陈国 115.05,33.63', '沛国 116.8,33.95'],
    荆州: ['襄阳 112.13,32.02', '江陵 112.2,30.35', '江夏 114.3,30.55', '长沙 112.95,28.2', '桂阳 113.03,25.78'], 扬州: ['建业 118.78,32.05', '吴郡 120.62,31.3', '会稽 120.58,30', '柴桑 115.95,29.7', '庐陵 115,27.1'] };
  const r = deed(blank(), want([...Object.entries(list).map(([name, rows], i) => circuit(name, i < 2 ? 'fa' : 'fb', rows.map((s) => { const { of, ...row } = L.line(s); return { ...row, own: of }; }))), circuit('河东', 'fa', [{ name: '河东', own: [pick('河中府'), pick('绛州')] }])]), tang);
  const cells = r.sc.map.regions, node = V.grid(r.sc.map), seen = new Set();
  for (const e of C.borders(cells.map((c) => [c.id, S.polygons(c)]), node)) if (e.other) seen.add(e.key + ' ' + e.other);
  check(cells.length === 21 && cells.every((c) => V.inside(S.polygons(c), c.center)) && apart(r), '二十一处，治所都在自己界内，彼此不压着');
  check([...seen].every((k) => { const [a, b] = k.split(' '); return cells.find((c) => c.id === a).neighbors.includes(b); }) && cells.every((c) => c.neighbors.length), '图上挨着的都登记了相邻，没有孤零零的一处');
  check(cells.every((c) => c.population > 0 && c.terrain) && S.pathOf(S.polygons(cells[0])) === cells[0].path, '处处有口数、有地形');
  // 照旧图起：四方各点一处，看着归了谁的，铺出来就是那几处
  const four = { fa: '许州', fb: '江州', fc: '襄州', fd: '成都府' }, seats = Object.entries(four).map(([ownerId, n]) => ({ ownerId, id: pick(n) }));
  const sc = cold(blank({ factions: Object.keys(four).map((id) => ({ id, name: id })) })), seen4 = M.borrow.divide(idx, seats).owners, laid = M.plan(sc, M.borrow.compose(sc, tang, { ground: '晚唐', seats }).op).next;
  const rows = (list, name, who) => J(list.map((c) => name(c) + ' ' + who(c)).sort());
  check(seen4.size > 100 && rows(laid.map.regions, (c) => c.name, (c) => c.owner) === rows(idx.cells.filter((c) => seen4.has(c.i)), (c) => c.label, (c) => seen4.get(c.i)) && M.audit(laid).ok, '借晚唐的州县起头：' + seen4.size + ' 处，看着的就是铺上的');
  // 三卷官方图连着自家的账目：不整幅换；别的改法照常
  check(!M.canLay(tang) && why(() => M.plan(tang, r.op)).includes('不能整幅重铺') && M.canLay(blank()) && M.canLay({ name: '白纸' }) && M.canLay(r.sc), '官方的图不整幅换；白纸、铺出来的可以再铺');
}
console.log('[smoke-workshop-atlas-lay] PASS ' + passed + ' checks');
