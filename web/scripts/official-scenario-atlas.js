'use strict';
// 官方剧本派生：选卷时那一卷手卷上要的几样（opening）。整卷有十几到几十兆，开卷才载；先看的这些随目录一起生成：
//   own、hero   入的是哪一方、谁的世：主角的姓名、名位、年岁、像
//   realms      开场时的天下：图上各方的名、色、主、国势名次与外廓，坐标是山河境的世界坐标（2100×1540）
//   heart       本方府州的重心：图照它取景
//   needs       这一卷对模型的要求，开卷前先说与人听
// 地图怎么配准，装进 vm 跑正式游戏的那一份（tm-shanhe-runtime.js），这里不另写一套。自家的卷在游戏里现取同样的几样：ui/adapter/volume.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { outlines } = require('./official-scenario-outline.js');

const WEB_ROOT = path.resolve(__dirname, '..');

function run(file) {
  // 山河境的运行时还管着旧界面的画布与按钮：开头碰到的那些网页物件给个空壳，只取它的配准
  const any = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k in t ? t[k] : any()), set: () => true, apply: () => any(), construct: () => any() });
  class DOMMatrix { constructor(m) { [this.a, this.b, this.c, this.d, this.e, this.f] = m; } }
  const watcher = class { observe() {} disconnect() {} };
  const w = {
    URL, URLSearchParams, console, setTimeout, clearTimeout, DOMMatrix, MutationObserver: watcher, addEventListener() {}, requestAnimationFrame() {}, cancelAnimationFrame() {},
    location: { search: '', href: 'file:///game/index.html' },
    document: { currentScript: { src: 'file:///game/' + file }, createElement: any, getElementById: () => null, querySelector: () => null, head: any(), body: any(), addEventListener() {} }
  };
  w.window = w;
  vm.runInNewContext(fs.readFileSync(path.join(WEB_ROOT, file), 'utf8'), w, { filename: file });
  return w;
}

let kernel = null;
const frameOf = (map) => (kernel = kernel || run('tm-shanhe-runtime.js').TMShanheRuntime).projection(map);

const mapOf = (data) => (data && data.map && Array.isArray(data.map.regions) && data.map.regions.length ? data.map : null);
const heroOf = (data) => {
  const all = data.characters || [], name = String((data.playerInfo || {}).characterName || '').replace(/[（(].*$/, '').trim();
  return all.find((c) => c && c.isPlayer) || (name && all.find((c) => c && c.name === name)) || null;
};

const shapesOf = (r) => {
  const geo = r.geometry || {}, all = geo.type === 'Polygon' ? geo.coordinates : geo.type === 'MultiPolygon' ? geo.coordinates.flat() : [], many = (ring) => Array.isArray(ring) && ring.length > 2;
  return all.some(many) ? all.filter(many) : [r.points].filter(many);
};
// 一圈外廓写成一串字：起一个 m，先是起点，往后逐点写差，半个世界像素为一。读的那头是 ui/adapter/volume.js 的 ringsOf
const trace = (ring) => {
  let px = 0, py = 0;
  return 'm' + ring.flatMap(([x, y]) => { const d = [Math.round(x * 2) - px, Math.round(y * 2) - py]; px += d[0]; py += d[1]; return d; }).map((v, i) => (i && v >= 0 ? ' ' : '') + v).join('');
};

// 府州照归属并成一方一方：[名, 色, 主, 名次, 外廓]。名与代表色照游戏读舆图的那套取（ui/adapter/select.js regionsOf），名次照势力志窗的算法（国势比它强的有几家，没写国势的记 0）
function world(data) {
  const map = mapOf(data), frame = map && frameOf(map);
  if (!frame) return null;
  const m = frame.world, at = (p) => { const [x, y] = Array.isArray(p) ? p : [p.x, p.y]; return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]; };
  const own = (data.playerInfo || {}).factionName, sides = (data.factions || []).filter(Boolean), might = (s) => Number(s.strength) || 0;
  const realms = new Map(), areas = [], seats = [];
  for (const r of map.regions) {
    const id = r.factionId || r.owner, rings = shapesOf(r), f = (map.factions || {})[id] || {}, center = r.center || r.centroid;
    if (!id || !rings.length) continue;
    if (!realms.has(id)) realms.set(id, { row: realms.size + 1, ids: [id, f.scenarioFactionId], name: f.name || r.factionName || r.ownerName || id, color: f.color || r.factionColor || r.color || '' });
    const realm = realms.get(id);
    areas.push({ owner: realm.row, rings: rings.map((ring) => ring.map(at)) });
    if (center && realm.name === own) seats.push(at(center));
  }
  const drawn = outlines(areas);
  return {
    realms: [...realms.values()].map(({ row, ids, name, color }) => {
      const side = sides.find((s) => ids.includes(s.id) || s.name === name) || {}, k = might(side);
      return [name, color, side.leader || '', k ? 1 + sides.filter((s) => might(s) > k).length : 0, (drawn.get(row) || []).map(trace).join('')];
    }).filter((x) => x[4]),
    heart: seats.length ? [0, 1].map((k) => Math.round(seats.reduce((sum, p) => sum + p[k], 0) / seats.length)) : null
  };
}

function opening(data) {
  const info = data.playerInfo || {}, hero = heroOf(data), w = world(data);
  return {
    own: info.factionName || '', heart: w && w.heart, needs: data.modelRequirements || null,
    hero: hero ? { name: hero.name, title: hero.title || hero.officialTitle || '', age: Number(hero.age) || 0, portrait: hero.portrait || '' } : null,
    // 存成 JSON 字串：选卷时才解析；manifest.json 缩进时也不会把它摊开
    realms: w ? JSON.stringify(w.realms) : ''
  };
}

module.exports = { opening, frameOf };
