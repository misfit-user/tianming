#!/usr/bin/env node
'use strict';
// 卷中舆图（ui/scene/juantu.js）：本方的疆土整个在画里，不叫两头的字盖了去；哪一国在画上占着哪一块，与渲图那一镜照出来的分毫不差。
// 镜头用真的（three、scene/map/rig.js），舆图的外壳只记下怎么铺、怎么渲
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-juantu-'));
const put = (from, to) => {
  fs.mkdirSync(path.dirname(path.join(dir, to)), { recursive: true });
  fs.copyFileSync(path.join(ROOT, from), path.join(dir, to));
};
fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
for (const f of ['ui/scene/juantu.js', 'ui/scene/map/rig.js', 'ui/scene/map/looks.js']) put(f, f);
for (const f of ['three.module.js', 'three.core.js', 'addons/controls/OrbitControls.js']) put('vendor/three/' + f, 'node_modules/three/' + f);
fs.writeFileSync(path.join(dir, 'node_modules/three/package.json'),
  JSON.stringify({ name: 'three', type: 'module', exports: { '.': './three.module.js', './addons/*': './addons/*' } }));
globalThis.window = { addEventListener() {}, removeEventListener() {} };

const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

(async () => {
  const at = (f) => import(pathToFileURL(path.join(dir, f)).href);
  const THREE = await at('node_modules/three/three.module.js');
  const { OrbitControls } = await at('node_modules/three/addons/controls/OrbitControls.js');
  const { createRig } = await at('ui/scene/map/rig.js');
  const { juantu } = await at('ui/scene/juantu.js');

  const camera = new THREE.PerspectiveCamera(30, 1, 5, 20000), rig = createRig({ camera, controls: new OrbitControls(camera, null), w: 2100, h: 1540 });
  let world = null, shot = null;
  const map = { setWorld: async (o) => { world = o; }, renderView: async (o) => { shot = o; return { width: o.width, height: o.height }; } };
  // 渲图那一镜（舆图 renderView 照这几样摆镜头）照出来，一处落在画上哪里
  const seen = ([x, y], w, h) => {
    Object.assign(camera, { fov: shot.fov, aspect: shot.width / shot.height });
    camera.updateProjectionMatrix();
    rig.setPose({ target: [shot.target[0], 0, shot.target[1]], dist: shot.dist, polar: shot.polar, az: 0 });
    camera.updateMatrixWorld(true);
    const v = new THREE.Vector3(x, 0, y).project(camera);
    return [(v.x * .5 + .5) * w, (-v.y * .5 + .5) * h];
  };

  const vast = { own: '大国', heart: [1140, 720], realms: [{ name: '大国', color: '#d6b25e', rings: [box(1500, 700, 1510, 710), box(950, 560, 1290, 880)] }, { name: '邻国', color: '', rings: [box(1290, 560, 1500, 700)] }] };
  const flat = { own: '横国', heart: null, realms: [{ name: '横国', color: '#446688', rings: [box(760, 700, 1460, 800)] }] }, steep = { own: '纵国', heart: null, realms: [{ name: '纵国', color: '#446688', rings: [box(1100, 480, 1250, 940)] }] };
  const tiny = { own: '小邑', heart: null, realms: [{ name: '小邑', color: '#446688', rings: [box(1100, 700, 1112, 712)] }] };
  const lost = { own: '（无此方）', heart: null, realms: vast.realms };

  for (const [w, h, clear] of [[1568, 696, [.2, .81]], [868, 474, [.38, .77]], [2208, 696, [.12, .87]], [1000, 500, undefined]]) {
    const pic = await juantu(map, vast, { w, h, dpr: 2, clear }), [from, to] = clear || [0, 1];
    assert.deepEqual([shot.width, shot.height, pic.canvas.width], [w * 2, h * 2, w * 2], '照画幅渲，dpr 倍细');
    assert.deepEqual(pic.shot, { target: shot.target, dist: shot.dist, polar: shot.polar, az: 0, fov: shot.fov }, '渲它的那一镜交出来，入图从这里接着俯下去');
    const within = (vol) => { for (const [x, y] of vol.realms[0].rings.at(-1).map((p) => seen(p, w, h))) assert.ok(x > w * from && x < w * to && y > 0 && y < h, `${w}×${h}：${vol.own}的地方都在没有字的那一段里（${x.toFixed(0)}, ${y.toFixed(0)}）`); };
    within(vast);
    const heart = seen(vast.heart, w, h)[0];
    assert.ok(Math.abs(heart - w * (from + to) / 2) < 1, `${w}×${h}：重心在那一段的正中`);
    // 外廓与画面对得上
    const d = pic.edge(vast.realms[0]);
    assert.equal(d.split('M').length - 1, 2, '几块地几圈');
    const pts = d.match(/-?[\d.]+ -?[\d.]+/g).map((s) => s.split(' ').map(Number)), want = vast.realms[0].rings.flat().map((p) => seen(p, w, h));
    const off = Math.max(...pts.map((p, i) => Math.hypot(p[0] - want[i][0], p[1] - want[i][1])));
    assert.ok(off < .15, `${w}×${h}：外廓与画上最多差 ${off.toFixed(2)} 像素`);
    for (const vol of [flat, steep]) { await juantu(map, vol, { w, h, clear }); within(vol); }
  }

  // 铺给舆图的：一方一块，大的在前（国名写在那块上），没写色的也有个色，本方是主
  await juantu(map, vast, { w: 1000, h: 500 });
  const { regions, factions, primary } = world.regions;
  assert.deepEqual([primary, regions.map((r) => r.faction), regions[0].poly.length, regions[0].poly[0]], ['大国', ['大国', '邻国'], 4, [950, 560]], '国名写在最大的那一块上');
  assert.ok(Object.values(factions).every((f) => /^#[0-9a-f]{6}$/i.test(f.color)), '没写代表色的也铺得出');

  await juantu(map, tiny, { w: 1000, h: 500 });
  const side = Math.hypot(...[0, 1].map((k) => seen([1112, 712], 1000, 500)[k] - seen([1100, 700], 1000, 500)[k]));
  assert.ok(side > 4 && side < 60, `弹丸小邑也看得见四邻，不拉到只剩它自己（${side.toFixed(0)} 像素）`);
  await juantu(map, lost, { w: 1000, h: 500 });
  assert.ok(Number.isFinite(shot.dist) && seen([1225, 720], 1000, 500)[0] > 0, '没写入的是哪一方，就照图上各方取景');
  console.log('[smoke-newui-juantu] PASS');
})().catch((err) => { console.error(err); process.exitCode = 1; }).finally(() => fs.rmSync(dir, { recursive: true, force: true }));
