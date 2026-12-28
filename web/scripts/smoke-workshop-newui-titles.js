#!/usr/bin/env node
// 剧本工坊舆图上的题名（web/workshop-atlas/scroll-atlas-titles.js 与它派活的 scroll-atlas-title-worker.js）。
//   几十万个点压成整数串交给排字的那一头，拆开来排：排出的每个字都落在自己那块地里；
//   只换了归属，地界没动的不再投一遍；动过地界的那一块重投；
//   翻到一张空图，旧的题名撤干净；翻回来照用排好的，不必重排。
//   远近与档位同一把尺子：什么也没选、推近到「省道」一档，题的是省道名；还没有主的地，写着省道的也题；
//   挑地方时（照旧图起）：归了谁的题势力名、墨淡些，没归谁的题省道名，治所的名总写着、不压在势力名的字上；还没排好时先用素墨照这样题着。
//   两处的名字不骑在界上、不连着读成一处；州县的名字写在自己地里：治所上不立城楼，不必往下让，地界弯折的另找写得下的地方。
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
  // 一方的都城，地方不大、治所在正当中：图上不立城楼，名字不往下让，写在自己地里
  const small = (id, name, l, t, r, b) => ({ id, name, owner: 'e', factionId: 'e', terrain: 'plains', center: [(l + r) / 2, (t + b) / 2], geometry: { type: 'Polygon', coordinates: [[[l, t], [r, t], [r, b], [l, b], [l, t]]] } });
  const court = { factions: [{ id: 'e', name: '东国', capital: '应天府' }], adminHierarchy: { player: { factionId: 'e', children: [{ name: '应天府' }] } }, map: { width: 300, height: 200, regions: [small('a', '应天府', 150, 100, 155, 102.5), small('b', '太平府', 150, 102.5, 155, 107)] } };
  canvas.dataset.groundTitles = '';
  const seated = (await show(court)).said.filter(([c]) => '应天'.includes(c));
  check(seated.length === 2 && seated.every(([, , y]) => Math.abs(y - 101.25) < .6), '都城的名字写在自己地里，不为治所往下让到邻府去：' + JSON.stringify(seated));
  titles.dispose();

  // ———— 档位与题名；挑地方 ————
  // 东国三道五处里头，青石、白水、玄武属北路，赤城属东路；黄陵、紫溪属西川，还没有主
  const roads = ['北路', '北路', '东路', '北路', '西川', '西川'];
  const plot = { factions: [{ id: 'e', name: '东国' }], map: { width: 300, height: 200, regions: sc.map.regions.map((r, i) => ({ ...r, owner: i < 4 ? 'e' : '', factionId: i < 4 ? 'e' : '', circuitId: roads[i], circuitName: roads[i] })) } };
  const write = (hand, items, scene, cam) => {
    const said = [], stack = [], Z = 3; let at = [0, 0];
    const g = { save: () => stack.push(at), restore: () => { at = stack.pop(); }, translate: (x, y) => { at = [at[0] + x, at[1] + y]; }, rotate() {}, strokeText() {}, fillText: (c) => said.push({ c, x: at[0], y: at[1], px: Number(/([\d.]+)px/.exec(g.font)[1]), ink: g.globalAlpha }) };
    hand.draw(g, items, scene, { width: 300 * Z, height: 200 * Z, scale: Z, toScreen: ([x, y]) => [x * Z, y * Z], ...cam }, []);
    return said;
  };
  const words = (said) => ['东国', '北路', '东路', '西川', ...NAMES].filter((n) => [...n].every((c) => said.some((s) => s.c === c))).join();
  const slate = { dataset: {} }, plain = globalThis.TM.ScrollAtlasTitles.create(slate, () => {}), items = itemsOf(plot);
  items[3].area = 12000;   // 素墨题势力名，拣它最大的一块地
  plain.update({ map: plot.map }, items, null, [0, 0, 300, 200], plot);
  // scopeTier 0、scopeFit：整幅收拢时有多大；近 = 眼下比整幅推近了几倍
  const near = (k) => ({ scopeTier: 0, scopeFit: 3 / k }), pick = (level, i = 0) => ({ level, marks: { pick: true, on: new Map([[i, 'e']]), named: new Set([i]) } });
  check(slate.dataset.groundTitles === 'loading' && words(write(plain, items, pick(0), near(1))) === '东国,青石' && words(write(plain, items, pick(1), near(2))) === '东国,西川,青石', '还没排好，先用素墨题着：归了谁的题势力名，没归谁的（推近了）题省道名，治所的名总写着：' + slate.dataset.groundTitles + words(write(plain, items, pick(0), near(1))) + ' / ' + words(write(plain, items, pick(1), near(2))));
  for (let i = 0; i < 400 && slate.dataset.groundTitles !== 'ready'; i++) await new Promise((r) => setTimeout(r, 10));
  check(words(write(plain, items, { level: 0 }, near(1))) === '东国' && words(write(plain, items, { level: 1 }, near(2))) === '北路,东路,西川', '什么也没选：整幅题势力名，推近两倍（省道一档）题省道名，没有主的地也题：' + words(write(plain, items, { level: 1 }, near(2))));
  const far1 = write(plain, items, pick(0), near(1)), near2 = write(plain, items, pick(1), near(2)), loud = write(plain, items, { level: 0 }, near(1));
  check(words(far1) === '东国,青石' && words(near2) === '东国,西川,青石', '挑地方时：远近都题势力名，没归谁的才题省道名：' + words(far1) + ' / ' + words(near2));
  const [dong] = near2.filter((s) => s.c === '东'), [bold] = loud.filter((s) => s.c === '东'), seat = near2.filter((s) => '青石'.includes(s.c));
  check(dong.ink < bold.ink && dong.px <= 40 && seat.length === 2 && seat.every((s) => s.px >= 12 && s.ink > dong.ink), '势力名的墨淡些，治所的名写得清');
  // 治所换着坐，坐在哪一处，名字都不压在别的字上；地太小写不下的，写到旁边，字不缩得看不清
  const over = (i, list = items) => { const said = write(plain, list, pick(1, i), near(2)), own = said.filter((s) => NAMES[i].includes(s.c)); return own.length !== 2 || own.some((s) => s.px < 12 || said.some((r) => !own.includes(r) && Math.abs(r.x - s.x) < (r.px + s.px) * .5 && Math.abs(r.y - s.y) < (r.px + s.px) * .5)); };
  check([0, 1, 2, 3].every((i) => !over(i)), '治所的名不压在别的字上：' + [0, 1, 2, 3].filter((i) => over(i)).map((i) => NAMES[i]));
  const plat = (...ring) => [[[...ring, ring[0]]]];
  const [cx, cy] = items[0].center, tiny = [{ ...items[0], area: 36, box: [cx - 3, cy - 3, cx + 3, cy + 3], polys: plat([cx - 3, cy - 3], [cx + 3, cy - 3], [cx + 3, cy + 3], [cx - 3, cy + 3]) }, ...items.slice(1)], beside = write(plain, tiny, pick(1), near(2)).filter((s) => '青石'.includes(s.c));
  check(!over(0, tiny) && beside.every((s) => Math.abs(s.y - cy * 3) > 9 || Math.abs(s.x - cx * 3) > 9), '小得写不下名字的一处：写在它旁边，字还看得清');
  // 一齐圈着的两处，治所只隔一道界：名字各写在自己地里，不骑在界上，当中空得出一个字，不会连着读成一处
  const both = { level: 1, marks: { named: new Set([0, 1]) } };
  const spell = (a, b) => { const said = write(plain, [{ ...items[0], ...a }, { ...items[1], ...b }, ...items.slice(2)], both, near(2)); return [0, 1].map((i) => said.filter((s) => NAMES[i].includes(s.c))); };
  const [west, east] = spell({ center: [96, 50] }, { center: [106, 50] }), apart = (a, b) => a.every((s) => b.every((r) => Math.abs(s.y - r.y) >= (s.px + r.px) / 2 || Math.abs(r.x - s.x) - (s.px + r.px) / 2 >= Math.min(s.px, r.px) - .01));
  check(west.length === 2 && east.length === 2 && west.every((s) => s.x + s.px / 2 <= 300) && east.every((s) => s.x - s.px / 2 >= 300) && [...west, ...east].every((s) => Math.abs(s.y - 150) < 30), '治所贴着界的两处：名字挨着治所写，都不骑在界上：' + JSON.stringify([west, east]));
  check(apart(west, east), '两处的名字当中空得出一个字：' + JSON.stringify([west, east]));
  // 小得写不下的一处，名字写到旁边：旁边那一行上有别处的名字，也要空得出一个字
  const [out, near2nd] = spell({ center: [104, 41], area: 36, box: [101, 38, 107, 44], polys: plat([101, 38], [107, 38], [107, 44], [101, 44]) }, { center: [115.5, 50] });
  check(out.length === 2 && near2nd.length === 2 && apart(out, near2nd), '写到旁边的名字，不跟别处的名字连着：' + JSON.stringify([out, near2nd]));
  // 当中割出去一块，剩个凹字：名字让开豁口
  const bay = plat([0, 0], [30, 0], [30, 60], [70, 60], [70, 0], [100, 0], [100, 100], [0, 100]);
  const [bent] = spell({ center: [28, 30], polys: bay }, {});
  check(bent.length === 2 && bent.every((s) => s.x + s.px / 2 <= 90 || s.x - s.px / 2 >= 210 || s.y - s.px / 2 >= 180), '凹进来的地界：名字不写到豁口里去：' + JSON.stringify(bent));
  // 整块地都让势力名的一个大字压着：名字压着大字写，不写到别家地里去
  const [big] = loud.filter((s) => s.c === '东'), [u, v] = [big.x / 3, big.y / 3 + 7];
  const under = { ...items[0], area: 112, center: [u, v], box: [u - 8, v - 4, u + 8, v + 4], polys: plat([u - 8, v - 4], [u + 8, v - 4], [u + 8, v + 4], [u - 8, v + 4]) };
  const atop = write(plain, [under, ...items.slice(1)], { level: 0, marks: { named: new Set([0]) } }, near(1)).filter((s) => '青石'.includes(s.c));
  check(atop.length === 2 && atop.every((s) => Math.abs(s.x / 3 - u) + 2 < 8 && Math.abs(s.y / 3 - v) < 4), '整块地让大字压着：名字还写在自己地里：' + JSON.stringify([big, atop]));
  plain.dispose();

  // ———— 州县的名字写在自己地里（直接交给排字的那一头；坐标就是它的像素）————
  const core = globalThis.TMAtlasTitleCore;
  const inside = ([x, y], ring) => ring.reduce((yes, [x1, y1], i) => { const [x0, y0] = ring[(i || ring.length) - 1]; return (y0 > y) !== (y1 > y) && x < x0 + (x1 - x0) * (y - y0) / (y1 - y0) ? !yes : yes; }, false);
  // 每个字取当中与四角；在自己地里的几个点、在别家地里的几个点
  const stand = (lands, name) => {
    const rows = lands.map(([n, ring, rank = 0], slot) => ({ owner: 'e', realm: '东国', scope: 'e/' + n, circuit: '', slot, name: n, poly: ring, rank }));
    const i = lands.findIndex(([n]) => n === name), t = core.layout(rows, null, 'custom').find((l) => l.k >= 3 && l.slot === i);
    if (!t) return null;
    const pts = t.glyphs.flatMap(({ x, y, rot }) => [[0, 0], [-.4, -.4], [.4, -.4], [.4, .4], [-.4, .4]].map(([u, v]) => [x + (u * Math.cos(rot) - v * Math.sin(rot)) * t.size, y + (u * Math.sin(rot) + v * Math.cos(rot)) * t.size]));
    return { own: pts.filter((q) => inside(q, lands[i][1])).length, away: pts.filter((q) => lands.some(([, ring], j) => j !== i && inside(q, ring))).length, all: pts.length, size: t.size };
  };
  const box = (l, t, r, b) => [[l, t], [r, t], [r, b], [l, b]], X = 1000, Y = 700;
  // 当中割出去一府，剩下的绕着它拐：底下那一道只有三格高，照中线排要骑两边的界，名字竖着写进一条腿里
  const ring = [[0, 0], [12, 0], [12, 27], [40, 27], [40, 0], [52, 0], [52, 30], [0, 30]].map(([x, y]) => [X + x, Y + y]);
  const rest = ['顺天府', ring, 2], bite = ['通州', box(X + 12, Y, X + 40, Y + 27)];
  const bend = stand([rest, bite, ['河间府', box(X, Y + 30, X + 52, Y + 60)]], '顺天府');
  check(bend.away === 0 && bend.own === bend.all, '绕着拐的一府：名字另找写得下的一段：' + JSON.stringify(bend));
  const coast = stand([rest, bite], '顺天府');
  check(coast.away === 0 && coast.own === coast.all, '底下临海：陆上写得下，不写到海里：' + JSON.stringify(coast));
  // 四面是邻县、哪儿都写不下的小地方，名字照旧写着
  const fort = stand([['松山堡', box(X, Y, X + 4, Y + 4)], ['锦州', box(X + 4, Y - 20, X + 40, Y + 30)], ['义州', box(X - 40, Y - 20, X, Y + 30)], ['杏山', box(X, Y - 20, X + 4, Y)], ['塔山', box(X, Y + 4, X + 4, Y + 30)]], '松山堡');
  check(fort?.all === 15, '哪儿都写不下的，名字不丢');
  console.log('[smoke-workshop-newui-titles] PASS ' + passed + ' 项');
})().catch((err) => { console.error(err && err.stack || err); process.exit(1); });
