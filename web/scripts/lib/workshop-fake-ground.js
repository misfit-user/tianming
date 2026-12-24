'use strict';
// 一幅合成的底图，铺图的几支测试共用。六列四行，一格经纬各一度、一百像素见方，左三列西道、右三列东道；
// 最右边隔着海有一座岛，与丑六通海路。地块名「丑二」＝第二行第二列，编号前头加 old-，区划条目加 d-old-。
// 都是整数，铺出来占多大、摊多少口可以手算着核。
const ROWS = ['子', '丑', '寅', '卯'], COLS = ['一', '二', '三', '四', '五', '六'];
const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
const lot = (name, rings, circuit, neighbors, more) => ({ id: 'old-' + name, adminBinding: 'd-old-' + name, name, owner: 'old', factionId: 'old', circuitId: circuit, circuitName: circuit, parentId: circuit, terrain: '平原', geometry: { type: 'Polygon', coordinates: rings }, neighbors: neighbors.map((n) => 'old-' + n), ...more });
// people(名) 每格口数；bend 把哪几格换成别的形状
function base({ people = () => 100000, bend = {} } = {}) {
  const regions = [];
  ROWS.forEach((r, i) => COLS.forEach((c, j) => {
    const kin = [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]].filter(([a, b]) => ROWS[a] && COLS[b]).map(([a, b]) => ROWS[a] + COLS[b]);
    regions.push(lot(r + c, bend[r + c] || [box(j * 100, i * 100, 100, 100)], j < 3 ? '西道' : '东道', r + c === '丑六' ? [...kin, '岛'] : kin));
  }));
  regions.push(lot('岛', [box(700, 110, 60, 60)], '东道', ['丑六'], { terrain: '岛屿' }));
  const ids = (w) => regions.filter((r) => r.circuitId === w).map((r) => r.id), leaf = (r) => ({ id: 'd-' + r.id, name: r.name, mapRegionId: r.id, population: people(r.name), prosperity: r.name === '丑二' ? 80 : 50, children: [] });
  return { id: 'base', factions: [{ id: 'old', name: '旧主' }],
    map: { id: 'base-map', width: 800, height: 400, projection: { type: 'equirectangular', bbox: [100, 30, 108, 34], scale: 100, offset: [0, 0] }, regions,
      circuitRegistry: ['西道', '东道'].map((w) => ({ id: w, key: w, name: w, memberRegionIds: ids(w) })), roads: [{ id: 'sea', from: 'old-丑六', to: 'old-岛', type: 'sea', distance: 1 }] },
    adminHierarchy: { old: { factionId: 'old', factionName: '旧主', divisions: ['西道', '东道'].map((w) => ({ id: 'p-' + w, name: w, level: 'province', mapRegionId: w, children: regions.filter((r) => r.circuitId === w).map(leaf) })) } } };
}
// 一格的正中，经纬
const at = (name) => [100.5 + COLS.indexOf(name[1]), 33.5 - ROWS.indexOf(name[0])];
// 工作本与国师的草稿交来的卷是冻住的：哪一步就地写了，当场报错
const cold = (v) => { if (v === null || typeof v !== 'object' || Object.isFrozen(v)) return v; for (const k in v) cold(v[k]); return Object.freeze(v); };

module.exports = { ROWS, COLS, box, lot, base, at, cold };
