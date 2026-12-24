#!/usr/bin/env node
// 剧本工坊舆图上的题名（web/workshop-atlas/scroll-atlas-titles.js 与它派活的 scroll-atlas-title-worker.js）。
//   几十万个点压成整数串交给排字的那一头，拆开来排：排出的每个字都落在自己那块地里；
//   只换了归属，地界没动的不再投一遍；动过地界的那一块重投；
//   翻到一张空图，旧的题名撤干净；翻回来照用排好的，不必重排。
// 排字的那一头装在另一个 vm 里跑真代码，画布换成记下「哪个字写在哪儿」的替身。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIR = path.resolve(__dirname, '..', 'workshop-atlas');
const read = (f) => fs.readFileSync(path.join(DIR, f.split('?')[0]), 'utf8');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-titles] FAIL ' + msg);
  passed++;
}

// 平面上的仿射变换，写法同浏览器的 DOMMatrix
class Matrix {
  constructor([a, b, c, d, e, f]) { Object.assign(this, { a, b, c, d, e, f }); }
  inverse() { const { a, b, c, d, e, f } = this, k = a * d - b * c; return new Matrix([d / k, -b / k, -c / k, a / k, (c * f - d * e) / k, (b * e - a * f) / k]); }
  transformPoint({ x, y }) { return { x: this.a * x + this.c * y + this.e, y: this.b * x + this.d * y + this.f }; }
}
const posted = [];
class Hand {
  postMessage(data) {
    posted.push(data.rows);
    const box = vm.createContext({ console, atob, setTimeout });
    box.self = box;
    box.importScripts = (...files) => files.forEach((f) => vm.runInContext(read(f), box));
    box.close = () => {};
    box.postMessage = (out) => this.onmessage({ data: out });
    vm.runInContext(read('scroll-atlas-title-worker.js'), box);
    box.onmessage({ data: structuredClone(data) });
  }
  terminate() {}
}

(async () => {
  Object.assign(globalThis, { window: globalThis, DOMMatrix: Matrix, Worker: Hand, document: { currentScript: { src: 'http://local/workshop-atlas/scroll-atlas-titles.js' } } });
  globalThis.TMAtlasTitleCore = require(path.join(DIR, 'scroll-atlas-title-core.js'));
  const M = require(path.join(DIR, 'scroll-atlas-model.js'));
  require(path.join(DIR, 'scroll-atlas-titles.js'));

  const NAMES = ['青石', '白水', '赤城', '玄武', '黄陵', '紫溪'];
  const land = (i) => { const x = (i % 3) * 100, y = i > 2 ? 100 : 0, p = [[x, y], [x + 100, y], [x + 100, y + 100], [x, y + 100], [x, y]]; return { id: 'c' + i, name: NAMES[i], owner: i < 4 ? 'e' : 'w', factionId: i < 4 ? 'e' : 'w', terrain: 'plains', geometry: { type: 'Polygon', coordinates: [p] }, points: p }; };
  const sc = { factions: [{ id: 'e', name: '东国' }, { id: 'w', name: '西国' }], map: { width: 300, height: 200, regions: NAMES.map((_n, i) => land(i)) } };
  // 同画幅一样：地界没动的，还是原来那一份轮廓
  const kept = new Map();
  const itemsOf = (s) => M.index(s).cells.map((cell) => {
    const key = cell.r.geometry.coordinates, polys = kept.get(key) || M.shape.polygons(cell.r), b = M.shape.bbox(polys);
    kept.set(key, polys);
    return { cell, polys, box: b, center: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], area: 10000, active: true };
  });
  const canvas = { dataset: {} }, titles = globalThis.TM.ScrollAtlasTitles.create(canvas, () => {});
  const show = async (s, level = 2, Z = 16) => {
    const items = itemsOf(s);
    titles.update({ map: s.map }, items, null, [0, 0, 300, 200], s);
    for (let i = 0; i < 400 && canvas.dataset.groundTitles !== 'ready'; i++) await new Promise((r) => setTimeout(r, 10));
    check(canvas.dataset.groundTitles === 'ready', '题名排好了');
    // 写在哪儿：画布放大到州县（level 2）、势力（level 0）的名看得清
    const said = [], stack = []; let at = [0, 0];
    const g = { save: () => stack.push(at), restore: () => { at = stack.pop(); }, translate: (x, y) => { at = [at[0] + x, at[1] + y]; }, rotate() {}, strokeText() {}, fillText: (c) => said.push([c, at[0] / Z, at[1] / Z]) };
    titles.draw(g, items, { level }, { width: 300 * Z, height: 200 * Z, scale: Z, scopeFit: Z, toScreen: ([x, y]) => [x * Z, y * Z] }, []);
    return { items, said };
  };

  const one = await show(sc);
  check(one.items.every(({ cell, box }) => [...cell.label].every((c) => one.said.some(([d, x, y]) => d === c && x > box[0] && x < box[2] && y > box[1] && y < box[3]))), '六处州县的名，字字写在自己那块地里：' + JSON.stringify(one.said.slice(0, 4)));

  const moved = Object.assign({}, sc, { map: Object.assign({}, sc.map, { regions: sc.map.regions.map((r, i) => (i === 3 ? Object.assign({}, r, { owner: 'w', factionId: 'w' }) : r)) }) });
  canvas.dataset.groundTitles = '';
  await show(moved);
  check(posted.length === 2 && posted[1][3].owner === 'w' && posted[1].every((r, i) => r.poly === posted[0][i].poly), '只换了归属：各块的轮廓还用投过的那一份');

  const p = [[0, 0], [100, 0], [120, 50], [100, 100], [0, 100], [0, 0]];
  const cut = Object.assign({}, moved, { map: Object.assign({}, moved.map, { regions: moved.map.regions.map((r, i) => (i === 0 ? Object.assign({}, r, { geometry: { type: 'Polygon', coordinates: [p] }, points: p }) : r)) }) });
  canvas.dataset.groundTitles = '';
  await show(cut);
  check(posted[2][0].poly.length === 12 && posted[2][0].poly !== posted[1][0].poly && posted[2].every((r, i) => !i || r.poly === posted[1][i].poly), '动过地界的那一块重投，别的照用');

  const far = async (s) => (await show(s, 0, 3)).said.map(([c]) => c).join('');
  check(/东国/.test(await far(cut)) && (await far({ ...cut, map: { ...cut.map, regions: [] } })) === '', '翻到空图：旧的题名不留在白纸上');
  check(/东国/.test(await far(cut)) && posted.length === 3, '翻回来：题名还在，没有再排一遍');
  titles.dispose();
  console.log('[smoke-workshop-newui-titles] PASS ' + passed + ' 项');
})().catch((err) => { console.error(err && err.stack || err); process.exit(1); });
