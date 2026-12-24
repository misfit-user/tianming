#!/usr/bin/env node
// 剧本工坊 · 踏勘（web/workshop-atlas/scroll-atlas-survey.js）：一块地在哪里、多大、四邻各在哪一面、临不临水、什么形状。
//   三卷官方图都换得出经纬，几处名城落在该在的地方；对照点对不上的不认，说成百分之几；
//   面积照球面算；治所记错了地方的不用；弯月形、缺了口的地，地心仍在地上；
//   四邻说得出方位和共界占几成；包在里头的说「四面」；湖不算临海；轮廓拣要紧的拐点。
'use strict';
const fs = require('fs');
const path = require('path');
const M = require('../workshop-atlas/scroll-atlas-model.js'), V = M.survey;

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-atlas-survey] FAIL ' + msg);
  passed++;
}
const close = (a, b, d) => a.every((x, i) => Math.abs(x - b[i]) <= d);
const ROOT = path.resolve(__dirname, '..', '..', 'scenarios');
const official = (head) => JSON.parse(fs.readFileSync(path.join(ROOT, fs.readdirSync(ROOT).find((f) => f.startsWith(head) && f.endsWith('（官方）.json'))), 'utf8'));
const cell = (idx, name) => idx.byName.get(name)[0];

// ———— 合成的一幅：左右两块夹着中间一块，中间那块里包着一小块、挖着一片湖 ————
const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const poly = (id, rings, more) => Object.assign({ id, name: id, owner: 'f', geometry: { type: 'Polygon', coordinates: rings } }, more);
const sheet = (more) => ({ width: 200, height: 100, regions: [
  poly('左', [box(0, 0, 50, 100)], { neighbors: ['中'] }),
  poly('中', [box(50, 0, 100, 100), box(80, 40, 10, 10), box(110, 40, 20, 20)], { neighbors: ['左', '右', '心'], center: [125, 50] }),
  poly('右', [box(150, 0, 50, 100)], { neighbors: ['中'] }),
  poly('心', [box(80, 40, 10, 10)], { neighbors: ['中', '左'] })
], ...more });
{
  const idx = M.index({ factions: [{ id: 'f', name: '一方' }], map: sheet() }), at = (n) => cell(idx, n), f = V.frame(idx.map);
  check(!f.geo && close(f.place([50, 25]), [25, 25], 0) && close(f.point([25, 25]), [50, 25], 1e-9), '没有经纬的图：位置说成自左、自上百分之几，换得回去');
  const around = V.around(idx, at('中')), row = (n) => around.rows.find((r) => r.cell.id === n);
  check(row('左').wind === '西' && row('右').wind === '东' && Math.abs(row('左').share - .25) < 1e-9, '四邻：左在西、右在东，共界各占一圈的四分之一');
  check(row('心').wind === '西' && Math.abs(around.open.share - .5) < 1e-9, '包在里头偏西的一块在西；临图边的占一半，里头的湖不算');
  check(around.open.winds.includes('北') && around.open.winds.includes('南'), '临图边的在南北两面');
  const inner = V.around(idx, at('心'));
  check(inner.rows[0].cell.id === '中' && inner.rows[0].wind === '四面' && Math.abs(inner.rows[0].share - 1) < 1e-9, '从里头那一块看，外头的那块在四面');
  check(inner.rows.find((r) => r.cell.id === '左').share === 0 && inner.rows.find((r) => r.cell.id === '左').wind === '西' && inner.open.share === 0, '名单里写着相邻、图上不挨着的：共界是零，方位照两处的位置说');
  check(V.inside(M.shape.polygons(at('中').r), V.seat(at('中').r)) && !close(V.seat(at('中').r), [125, 50], 1), '记着的中心掉在湖里：不用它，另找地上的一点');
  const sizes = V.sizes(idx);
  check(sizes.get(at('左')) === 1 && sizes.get(at('中')) === 1.9 && sizes.get(at('心')) === .02, '大小说成中等一块地的几倍，湖不算在内');
}
// ———— 两边各画各的界：隔着一线、压着一线，点也对不上 ————
{
  const map = { width: 200, height: 100, regions: [
    poly('西', [[[0, 0], [100, 0], [100.05, 30], [99.95, 60], [100, 100], [0, 100]]], { neighbors: ['东', '远'] }),
    poly('东', [[[100, 0], [160, 0], [160, 100], [100, 100], [99.95, 45], [100.05, 75]]], { neighbors: ['西'] }),
    poly('远', [box(170, 0, 30, 100)], { neighbors: ['西'] }),
    poly('南', [box(20, 100.1, 40, 50)]),
    poly('叠', [box(100.06, 62, 20, 10)])
  ], ...{ height: 160 } };
  const idx = M.index({ factions: [], map }), a = V.around(idx, cell(idx, '西')), row = (n) => a.rows.find((r) => r.cell.id === n);
  check(Math.abs(row('东').share - .25) < .01 && row('东').wind === '东' && row('远').share === 0 && !a.open.winds.includes('东'), '界是两边各画各的：照样算共界，不当成临海；隔着一段的不算');
  check(row('南').loose && row('南').wind === '南' && Math.abs(row('南').share - .1) < .01 && !row('东').loose, '没登记成邻州、图上却隔着一线的，也列出来');
  check(!row('叠'), '两块地在那儿压着：算登记过的那一州的');
}
// ———— 弯月：重心在外头 ————
{
  const moon = [[[[0, 0], [60, 0], [60, 60], [0, 60], [0, 50], [50, 50], [50, 10], [0, 10]]]];
  check(V.inside(moon, V.heart(moon)), '重心落在外头的弯月形，地心取在地上');
}
// ———— 经纬：写明投影的照它；留着对照点的回推；对不上的不认 ————
{
  const geo = { projection: { type: 'equirectangular', bbox: [100, 0, 120, 60], scaleX: 10, scaleY: 10, offset: [0, 0] }, width: 200, height: 600 };
  const one = (lat) => M.index({ factions: [], map: { ...geo, regions: [poly('方', [box(50, (60 - lat) * 10 - 10, 10, 10)])] } });
  const land = (lat) => { const idx = one(lat); return V.sizes(idx).get(idx.cells[0]); };
  check(land(0) === 12000 && land(59) === 6300, '赤道上一度见方约一万二千平方千米，北纬五十九度只剩一半');
  const refs = (bend) => Array.from({ length: 12 }, (_, i) => ({ lonLat: [100 + i, 20 + (i * 7) % 12], xy: [(100 + i) * 9 - 800 + (i === 5 ? bend : 0), 600 - (20 + (i * 7) % 12) * 9] }));
  const f = V.frame({ width: 300, height: 600, geographicReferences: refs(0) });
  check(f.geo && close(f.place([109 * 9 - 800, 600 - 27 * 9]), [109, 27], .01), '没写投影、留着对照点的，回推得出经纬');
  check(!V.frame({ width: 300, height: 600, geographicReferences: refs(3) }).geo && !V.frame({ width: 300, height: 600, geographicReferences: refs(0).slice(0, 5) }).geo, '对照点有一处对不上，或只有寥寥几处，都不认');
}
// ———— 轮廓 ————
{
  // 一百见方的一块，每边一百个点，边上带着细碎的曲折
  const ring = Array.from({ length: 400 }, (_, i) => { const k = i % 100, j = k ? Math.sin(i * 7.3) * .6 : 0; return [[k, j], [100 + j, k], [100 - k, 100 + j], [j, 100 - k]][i / 100 | 0]; });
  const out = V.outline([[box(500, 0, 5, 5)], [ring]], 24);
  check(out.length === 24 && [0, 100, 200, 300].every((i) => out.some((p) => close(p, ring[i], 2.5))), '轮廓取大的那一片，只留二十四个拐点，四个角都在');
  check(V.outline([[box(0, 0, 9, 9)]], 24).length === 4, '本来就没几个角的，原样');
}
// ———— 三卷官方图 ————
for (const [head, cities] of [
  ['天启', { 顺天府: [116.4, 39.9], 琼州府: [110.35, 20.0] }], ['晚唐', { 广州: [113.26, 23.13], 商州: [109.94, 33.87] }], ['绍宋', { 尉氏县: [114.19, 34.41] }]
]) {
  const idx = M.index(official(head)), f = V.frame(idx.map);
  check(f.geo && Object.entries(cities).every(([n, at]) => close(f.place(V.seat(cell(idx, n).r)), at, .06)), head + '：' + Object.keys(cities).join('、') + ' 落在该在的经纬上');
  check(idx.cells.every((c) => V.inside(M.shape.polygons(c.r), V.seat(c.r))), head + '：每块地的治所都在自己界内');
  for (const c of idx.cells.filter((_, i) => i % 40 === 0)) {
    const a = V.around(idx, c), sum = a.rows.reduce((s, r) => s + r.share, 0) + a.open.share;
    check(Math.abs(sum - 1) < .02 || c.r.geometry.coordinates.length > 1 || sum > 1, head + '·' + c.label + '：四邻各占的几成，加上临外的，合成一圈（' + sum.toFixed(3) + '）');
  }
}
{
  const idx = M.index(official('天启')), c = cell(idx, '琼州府'), size = V.sizes(idx).get(c);
  check(size > 27000 && size < 42000, '海南岛量出来约三万平方千米（' + size + '）');
  const winds = new Map(V.around(idx, cell(idx, '顺天府')).rows.map((r) => [r.cell.label, r.wind]));
  check(winds.get('永平府') === '东' && winds.get('河间府') === '南' && winds.get('保定府') === '西' && winds.get('宣府塞外牧地') === '北', '顺天府的四邻：永平在东，河间在南，保定在西，塞外在北');
  const xu = V.around(idx, cell(idx, '徐州')), he = V.around(idx, cell(idx, '河间府'));
  check(xu.open.share < .03 && xu.rows.some((r) => r.loose && r.cell.label === '兖州府') && he.rows.find((r) => r.cell.label === '武定州').share > .2 && he.open.share < .15, '徐州四面是陆地，连图上没登记的兖州府也认得；河间府与武定州的界是两边各画的，也认得');
  const a = V.around(idx, c);
  check(a.open.share > .99 && a.open.winds.length >= 6, '四面临海');
}
console.log('✅ smoke-workshop-atlas-survey 通过 ' + passed + ' 项');
