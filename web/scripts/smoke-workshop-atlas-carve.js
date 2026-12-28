#!/usr/bin/env node
// 剧本工坊 · 裁地（web/workshop-atlas/scroll-atlas-carve.js）：几块并成一块、一块割成两片、一片划给邻州。
//   并：共用的界抵掉；两边各画各的（压着一线、错着一线）也并得拢；湖还是湖，湖心岛还是岛。
//   割：朝着说的那一面、占说的那几成；两片合起来还是原来那块；共用的新界两边点点对得上；同一名目割出来总是一个样；
//       小岛不拦腰切开；割到治所跟前收得弯一点。
//   划：贴着两州的共界往里割，并过去的连成一气；挨不着的那一面划不过去。
//   三卷真图上抽着试：面积不差，圈都干净，原来的界点一个不少。
'use strict';
const fs = require('fs');
const path = require('path');
const M = require('../workshop-atlas/scroll-atlas-model.js'), C = require('../workshop-atlas/scroll-atlas-carve.js');
const V = M.survey, S = M.shape;

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-atlas-carve] FAIL ' + msg);
  passed++;
}
const near = (a, b, d = 1e-6) => Math.abs(a - b) <= d * Math.max(1, Math.abs(a), Math.abs(b));
const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const grid = () => V.grid({ width: 400, height: 400 });
const keys = (polys, node) => new Set(polys.flat(2).map(node));
// 两块之间的界：主人各是一方，数得出有几段是两边对得上的、几段只有一边有
const seam = (a, b, node) => { const e = C.borders([['a', a], ['b', b]], node); return { met: e.filter((x) => x.key === 'a' && x.other === 'b'), all: e }; };

// ———— 并 ————
{
  const node = grid(), one = C.weld([[[box(0, 0, 10, 10)]], [[box(10, 0, 10, 10)]]], node);
  check(one.length === 1 && one[0].length === 1 && near(V.area(one), 200), '两方挨着的并成一方');
  check(!V.inside([[box(0, 0, 9.9, 10)]], [10, 5]) && V.inside(one, [10, 5]), '原先的界成了腹地');
  // 右边那块的西界自己画，跟左边的东界错着：一处压着、一处缺着
  const rough = C.weld([[[box(0, 0, 100, 100)]], [[[[100, 0], [200, 0], [200, 100], [100, 100], [100.04, 66], [99.96, 33]]]]], grid());
  check(rough.length === 1 && rough[0].length === 1 && near(V.area(rough), 20000, 1e-3), '两边各画各的界，也并成一整块，不留细缝');
  const hair = C.weld([[[[[0, 0], [10, 0], [10, 2], [10, 10], [0, 10]]]], [[[[10, 0], [20, 0], [20, 10], [10, 10], [10.01, 5], [10, 2]]]]], grid());
  check(hair.length === 1 && hair[0].length === 1, '有一段对得上、余下的差着一丝：那一丝抹平，不留成一个洞');
  const dotted = C.weld([[[box(0, 0, 100, 100)]], [[[[100, 0], [200, 0], [200, 100], [100, 100], [100.000002, 50]]]]], grid());
  check(dotted.length === 1 && dotted[0].length === 1, '一边画成一条直线、另一边沿着它点了几点（差在小数第六位）：也并成一片');
  check(C.borders([[0, [[box(0, 0, 10, 10)]]], [0, [[box(10, 0, 10, 10)]]]], grid()).length === 6, '同主的两方，中间那一段不算界');
  const lake = [[box(0, 0, 100, 100), [...box(40, 40, 20, 20)].reverse()]], isle = [[box(47, 47, 6, 6)]], full = [[box(40, 40, 20, 20)]];
  const kept = C.weld([lake, isle], grid());
  check(kept.length === 2 && kept[0].length === 2 && near(V.area(kept), 10000 - 400 + 36), '湖还是湖，湖心的岛另成一片');
  const filled = C.weld([lake, full], grid());
  check(filled.length === 1 && filled[0].length === 1 && near(V.area(filled), 10000), '湖里填的正是那一块：并了就没有湖了');
  const nest = C.shut([box(0, 0, 100, 100), [...box(20, 20, 60, 60)].reverse(), box(30, 30, 40, 40), [...box(45, 45, 10, 10)].reverse()]);
  check(nest.length === 2 && nest.every((p) => p.length === 2) && near(V.area([nest[0]]), 6400) && near(V.area([nest[1]]), 1500), '湖里有岛、岛上有塘：塘归岛，湖归外头那一圈');
  check(near(C.within(lake, box(0, 0, 100, 50)), 5000 - 200), '量一框里有多少地，湖不算');
}

// ———— 添界点 ————
{
  const node = grid(), sq = [[box(0, 0, 10, 10)]], more = C.stud(sq, [[10, 4], [10, 7], [4, 4], [10, 0]], node);
  check(more[0][0].length === 6 && near(V.area(more), 100), '落在边上的两点添进去，腹地里的、本来就有的不添；形状不变');
  check(JSON.stringify(more[0][0].slice(1, 4)) === '[[10,0],[10,4],[10,7]]', '几点落在同一条边上，照走向排');
  check(C.stud(sq, [[4, 4]], node) === sq, '没有要添的，原样还回来');
}

// ———— 割 ————
{
  const land = [[box(0, 0, 200, 200)]], east = { side: [1, 0], share: .3, seed: '东' }, node = grid(), got = C.cut(land, { ...east, node });
  check(Math.abs(got.share - .3) <= .01 && near(V.area(got.taken) / 40000, got.share), '割三成，量下来就是三成');
  check(near(V.area(got.taken) + V.area(got.left), 40000) && got.taken.length === 1 && got.left.length === 1, '两片合起来还是原来那块，各连成一片');
  check(V.heart(got.taken)[0] > 150 && V.heart(got.left)[0] < 100, '割的是东面');
  const s = seam(got.taken, got.left, node);
  check(s.met.length > 8 && s.met.every((e) => e.twin) && C.weld([got.taken, got.left], node).length === 1, '新界两边点点对得上，并回去还是一块');
  const again = C.cut(land, { ...east, node: grid() }), other = C.cut(land, { ...east, seed: '别的名目', node: grid() });
  check(JSON.stringify(again) === JSON.stringify(got) && JSON.stringify(other) !== JSON.stringify(got), '同一名目割出来一个样，换个名目另是一条弯法');
  const run = (r, n) => seam(r.taken, r.left, n).met.reduce((x, e) => x + Math.hypot(e.a[0] - e.b[0], e.a[1] - e.b[1]), 0), flat = grid(), calm = C.cut(land, { ...east, bend: 0, node: flat });
  check(near(run(calm, flat), 200) && run(got, node) > 201, '收着弯就是一条直线，平常带几分曲折');
  const corner = C.cut(land, { from: [200, 200], share: .2, seed: '角', node: grid() });
  check(Math.abs(corner.share - .2) <= .01 && V.inside(corner.taken, [195, 195]) && !V.inside(corner.taken, [195, 20]) && !V.inside(corner.taken, [20, 195]), '从一点圈出去：割的是那一角');
}
{
  const main = [box(0, 0, 200, 200)], far = [box(230, 40, 30, 30)], back = [box(-60, 40, 30, 30)], got = C.cut([main, far, back], { side: [1, 0], share: .3, seed: '岛', node: grid() });
  const whole = (list, x) => list.some((p) => JSON.stringify(p) === JSON.stringify(x));
  check(whole(got.taken, far) && whole(got.left, back) && Math.abs(got.share - .3) <= .01, '小岛不拦腰切开：东面的岛整座归东，西面的整座留下，占比连岛一起算');
  const mid = [box(80, -60, 40, 40)], half = C.cut([main, mid], { side: [1, 0], share: .5, seed: '岛', node: grid() });
  check(whole(half.taken, mid) !== whole(half.left, mid) && half.taken.length + half.left.length === 3, '界正从岛上过：岛也整座归一边');
}

// ———— 划给邻州 ————
{
  const from = [[box(0, 0, 100, 100)]], to = [[box(100, 0, 100, 100)]], node = grid(), line = seam(from, to, node).met, how = { line, share: .25, seed: '划', node };
  const got = C.cede(from, to, how);
  check(got && near(V.area(got.left), 7500, .012) && near(V.area(got.left) + V.area(got.to), 20000) && got.to.length === 1 && got.left.length === 1, '划四分之一过去：邻州长了多少，这边就少了多少');
  check(V.inside(got.to, [85, 50]) && V.inside(got.left, [40, 50]), '割的是挨着邻州的那一面');
  const north = C.cede(from, to, { ...how, side: [0, -1], node: grid() });
  check(north && V.inside(north.to, [20, 5]) && V.inside(north.left, [20, 90]) && north.to.length === 1, '指定割北面：北面那一条连着邻州，划得过去');
  check(C.cede(from, to, { ...how, side: [-1, 0], node: grid() }) === null, '指定割西面：挨不着东边的邻州，划不过去');
  const small = [[box(100, 80, 20, 20)]], wide = [[[[0, 0], [100, 0], [100, 80], [100, 100], [0, 100]]]], bit = C.cede(wide, small, { line: seam(wide, small, grid()).met, share: .1, seed: '小', node: grid() });
  check(bit && V.inside(bit.to, [97, 90]) && V.inside(bit.left, [97, 10]) && bit.to.length === 1, '两州只挨着一小段：以那一段为心圈一片出来，不割整整一面');
}

// ———— 三卷真图 ————
const ROOT = path.resolve(__dirname, '..', '..', 'scenarios');
for (const [head, step] of [['天启', 23], ['晚唐', 48], ['绍宋', 47]]) {
  const sc = JSON.parse(fs.readFileSync(path.join(ROOT, fs.readdirSync(ROOT).find((f) => f.startsWith(head) && f.endsWith('（官方）.json'))), 'utf8'));
  const idx = M.index(sc), sound = (polys) => polys.every((p) => p.every((r) => S.sound(r, idx.map.width, idx.map.height)));
  let cuts = 0, cedes = 0, wide = 0;
  for (const c of idx.cells.filter((_, i) => i % step === 5)) {
    const polys = S.polygons(c.r), all = V.area(polys), node = V.grid(idx.map), whole = polys.filter((p) => V.area([p]) >= all * .2).length;
    const got = C.cut(polys, { side: cuts % 2 ? [1, 0] : [0, 1], share: .4, seed: c.id, node });
    check(near(V.area(got.taken) + V.area(got.left), all, 2e-3) && near(V.area(got.taken) / all, got.share, 2e-3) && Math.abs(got.share - .4) < .15, head + '·' + c.label + '：割四成，合起来面积不差，报的占比就是量出来的');
    if (Math.abs(got.share - .4) > .02) wide++;
    const big = (list) => list.filter((p) => V.area([p]) >= all * .02).length;
    check(sound(got.taken) && sound(got.left) && (whole > 1 || big(got.taken) === 1 || polys.length > 1), head + '·' + c.label + '：圈都干净，割下来的连成一片');
    const kept = keys([...got.taken, ...got.left], node);
    // 天启原图上有几处自己折回去的细刺，割的时候抹平了；晚唐、绍宋没有
    const lost = [...keys(polys, node)].filter((k) => !kept.has(k)).length;
    check(lost <= (head === '天启' ? 3 : 0), head + '·' + c.label + '：原来的界点都在（四邻的界还对得上），少了 ' + lost);
    cuts++;
    const mate = V.around(idx, c).rows.find((r) => !r.loose && r.share > .12);
    if (!mate) continue;
    const next = C.cede(polys, S.polygons(mate.cell.r), { line: mate.line, share: .2, seed: c.id + mate.cell.id, node });
    if (!next) continue;
    check(near(V.area(next.left) + V.area(next.to), all + V.area(S.polygons(mate.cell.r)), 2e-3) && sound(next.left) && sound(next.to), head + '·' + c.label + '划给' + mate.cell.label + '：两州合起来面积不差');
    cedes++;
  }
  check(cuts > 9 && cedes > 6 && wide <= 2, head + '：割了、划了好几处（' + cuts + '、' + cedes + '），地形别扭割不准的只一两处（' + wide + '）');
}

console.log('[smoke-workshop-atlas-carve] PASS assertions=' + passed);
