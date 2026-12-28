#!/usr/bin/env node
'use strict';
// 舆图推拉、俯角跟着变的每一帧，旗与题签拿来投影的镜头就是这一帧画面用的镜头（ui/scene/map/rig.js）
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..');
const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-map-rig-'));
const put = (from, to) => {
  fs.mkdirSync(path.dirname(path.join(stage, to)), { recursive: true });
  fs.copyFileSync(path.join(ROOT, from), path.join(stage, to));
};
fs.writeFileSync(path.join(stage, 'package.json'), '{"type":"module"}');
for (const f of ['ui/scene/map/rig.js', 'ui/scene/map/looks.js']) put(f, f);
for (const f of ['three.module.js', 'three.core.js', 'addons/controls/OrbitControls.js']) put('vendor/three/' + f, 'node_modules/three/' + f);
fs.writeFileSync(path.join(stage, 'node_modules/three/package.json'),
  JSON.stringify({ name: 'three', type: 'module', exports: { '.': './three.module.js', './addons/*': './addons/*' } }));

const on = {};
globalThis.window = { addEventListener: (t, f) => { on[t] = f; }, removeEventListener: (t) => { delete on[t]; } };
let now = 0;
Object.defineProperty(globalThis, 'performance', { value: { now: () => now }, configurable: true });

(async () => {
  const at = (f) => import(pathToFileURL(path.join(stage, f)).href);
  const THREE = await at('node_modules/three/three.module.js');
  const { OrbitControls } = await at('node_modules/three/addons/controls/OrbitControls.js');
  const { createRig } = await at('ui/scene/map/rig.js');
  const W = 1600, H = 900;
  const camera = new THREE.PerspectiveCamera(30, W / H, 5, 20000);
  const controls = new OrbitControls(camera, null);
  let held = false;
  const rig = createRig({ camera, controls, w: 2100, h: 1540, held: () => held });

  // 图上几处治所此刻投在屏上何处：一份照旗的投法（拿眼下的镜头），一份照画面（矩阵全部算新）
  const seats = [[1190, 690], [1000, 560], [1400, 820], [1215, 650]];
  const project = (cam) => seats.map(([x, y]) => { const v = new THREE.Vector3(x, 0, y).project(cam); return [(v.x * .5 + .5) * W, (-v.y * .5 + .5) * H]; });
  const drift = () => {
    const seen = project(camera), truth = camera.clone();
    truth.updateMatrixWorld(true);
    return Math.max(...project(truth).map((p, i) => Math.hypot(p[0] - seen[i][0], p[1] - seen[i][1])));
  };
  const run = (frames) => { let worst = 0; for (let i = 0; i < frames; i++) { now += 1000 / 60; rig.update(1 / 60, true); worst = Math.max(worst, drift()); } return worst; };

  rig.setPose({ target: [1190, 0, 690], dist: 2000, polar: .35, az: 0 });
  rig.zoomTo(430);
  const zoom = run(150);
  assert.ok(zoom < .01, `推近时旗离治所最多差 ${zoom.toFixed(1)} 像素`);
  const near = rig.pose();
  assert.ok(Math.abs(near.dist - 430) < 1 && near.polar > .85, `推到府州一档，俯角斜下来（${near.dist.toFixed(0)}、${near.polar.toFixed(2)}）`);

  on.keydown({ code: 'KeyD', target: null });
  const pan = run(30);
  on.keyup({ code: 'KeyD' });
  assert.ok(pan < .01 && rig.pose().target[0] > near.target[0] + 50, '按着键平移也一样，图是往右走的');
  held = true;
  const still = rig.pose().target[0];
  on.keydown({ code: 'KeyD', target: null });
  run(10);
  assert.equal(rig.pose().target[0], still, '开着册页、展卷时键盘不挪图');
  console.log('[smoke-newui-map-rig] PASS');
})().catch((e) => { console.error('[smoke-newui-map-rig] FAIL', e); process.exitCode = 1; })
  .finally(() => fs.rmSync(stage, { recursive: true, force: true }));
