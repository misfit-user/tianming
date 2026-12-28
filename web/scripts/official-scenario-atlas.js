'use strict';
// 官方剧本派生：一卷从哪儿开场——主角此刻所在的府州，落到山河境的世界坐标（2100×1540）。启幕的榜题照它立在图上。
// 地名怎么认、地图怎么配准，都装进 vm 跑正式游戏的那两份（tm-map-locations.js、tm-shanhe-runtime.js），这里不另写一套。
const fs = require('fs');
const path = require('path');
const vm = require('vm');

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
const load = () => (kernel = kernel || { places: run('tm-map-locations.js').TMMapLocations, projection: run('tm-shanhe-runtime.js').TMShanheRuntime.projection });

// 主角写明的所在认得出府州，就是那里；认不出，用本方势力的都城；都没有（或舆图没有经纬）便没有
function openingSeat(data) {
  const map = data && data.map;
  if (!map || !Array.isArray(map.regions) || !map.regions.length) return null;
  const { places, projection } = load();
  const frame = projection(map);
  if (!frame) return null;
  const info = data.playerInfo || {};
  const hero = (data.characters || []).find((c) => c && c.isPlayer) || (data.characters || []).find((c) => c && c.name === info.characterName);
  const side = (data.factions || []).find((f) => f && (f.name === info.factionName || f.id === info.factionId));
  for (const text of [hero && hero.location, side && side.capital]) {
    const [id] = text ? places.placeRegionIds(text, data) : [];
    const region = id && map.regions.find((r) => String(r.id) === String(id));
    const at = region && (region.referenceSeat || region.center || region.centroid);
    if (!at) continue;
    const [x, y] = Array.isArray(at) ? at : [at.x, at.y], m = frame.world;
    return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f].map((v) => Math.round(v * 10) / 10);
  }
  return null;
}

module.exports = { openingSeat };
