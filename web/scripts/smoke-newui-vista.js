#!/usr/bin/env node
'use strict';
// 启幕、选卷那幅望远的山川（ui/scene/vista.js）借的是局里的舆图：借去是什么样，还回来还是什么样；
// 窗子窄了，立在两边的榜题也还在画里；镜头动着，榜题照着这一帧的镜头摆，不落后一帧。镜头与推拉用真的（three、scene/map/rig.js）
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-vista-'));
const put = (from, to) => {
  fs.mkdirSync(path.dirname(path.join(dir, to)), { recursive: true });
  fs.copyFileSync(path.join(ROOT, from), path.join(dir, to));
};
fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
for (const f of ['ui/scene/vista.js', 'ui/scene/map/rig.js', 'ui/scene/map/looks.js']) put(f, f);
for (const f of ['three.module.js', 'three.core.js', 'addons/controls/OrbitControls.js']) put('vendor/three/' + f, 'node_modules/three/' + f);
fs.writeFileSync(path.join(dir, 'node_modules/three/package.json'),
  JSON.stringify({ name: 'three', type: 'module', exports: { '.': './three.module.js', './addons/*': './addons/*' } }));

const on = {};
globalThis.window = { addEventListener: (t, f) => { on[t] = f; }, removeEventListener: (t, f) => { if (on[t] === f) delete on[t]; } };
const root = { dataset: { motion: 'full' } };
globalThis.document = { documentElement: root };
globalThis.innerWidth = 1920;
globalThis.innerHeight = 1080;
let now = 0;
Object.defineProperty(globalThis, 'performance', { value: { now: () => now }, configurable: true });

(async () => {
  const at = (f) => import(pathToFileURL(path.join(dir, f)).href);
  const THREE = await at('node_modules/three/three.module.js');
  const { OrbitControls } = await at('node_modules/three/addons/controls/OrbitControls.js');
  const { createRig } = await at('ui/scene/map/rig.js');
  const { createVista, FAR } = await at('ui/scene/vista.js');
  const { LOOK_QINGLV, LOOK_QINGLV_AGED } = await at('ui/scene/map/looks.js');

  // 舆图的外壳：镜头、推拉是真的；底下的地是平的，别的只记下谁来改过
  const camera = new THREE.PerspectiveCamera(30, 1, 5, 20000), hooks = new Set(), tmp = new THREE.Vector3();
  const rig = createRig({ camera, controls: new OrbitControls(camera, null), w: 2100, h: 1540, held: () => false });
  const v = (value) => ({ value }), said = { look: LOOK_QINGLV, bare: false, active: true, interactive: true, chosen: 47 };
  const size = { w: 1920, h: 1080 };
  const map = {
    camera, size, scene: { background: 'desk' },
    uniforms: { uFogColor: v({ x: .91, y: .87, z: .78 }), uLayer: v(1), uFocus: v(.5), uFogNear: v(0), uFogFar: v(0), uRelief: v(1.2), uCam: v(new THREE.Vector3()) },
    pose: rig.pose, setPose: rig.setPose, onFrame: (fn) => { hooks.add(fn); return () => hooks.delete(fn); },
    resize(w, h) { camera.aspect = w / h; camera.updateProjectionMatrix(); },
    setInteractive: (x) => { said.interactive = x; }, setActive: (x) => { said.active = x; }, setBare: (x) => { said.bare = x; }, setLook: (x) => { said.look = x; }, select: (x) => { said.chosen = x; },
    worldToScreen(x, y) { tmp.set(x, 2, y).project(camera); return [(tmp.x * .5 + .5) * size.w, (-tmp.y * .5 + .5) * size.h, tmp.z > 1]; }
  };
  const frame = (dt = 1 / 60) => { now += dt * 1000; rig.update(dt, said.interactive); for (const fn of hooks) fn(0, camera, dt); };
  const eye = () => [...camera.projectionMatrix.elements, ...camera.position.toArray(), ...camera.quaternion.toArray()].map((x) => +x.toFixed(6));
  const window_ = (w, h) => { Object.assign(size, { w, h }); map.resize(w, h); };

  // ———— 有借有还 ————
  window_(1920, 1080);
  rig.setPose({ target: [1190, 0, 690], dist: 820, polar: .8, az: 0 });
  for (let i = 0; i < 400; i++) frame();                                 // 局里俯角自己会落定
  const before = eye(), vista = createVista({ stage: {}, map });
  vista.open();
  frame();
  assert.ok(vista.opened && said.bare && !said.active && !said.interactive && said.chosen === null && said.look === LOOK_QINGLV_AGED && camera.fov < 20, '望远时图上的疆界、题名、点选都撤了，换成长焦与旧绢设色');
  assert.ok(map.scene.background.isColor && map.uniforms.uLayer.value === 0 && map.uniforms.uRelief.value === FAR.relief, '天是雾色，看法的底色不留，地势拔高');
  for (let i = 0; i < 20; i++) frame();
  vista.close();
  frame();
  assert.deepEqual(eye(), before, '还回来的镜头同借去时一样（机位、视野、画面不再往下推）');
  assert.ok(!vista.opened && !hooks.size && !on.pointermove && !said.bare && said.look === LOOK_QINGLV, '底下的诸件照旧，不再每帧来动镜头');
  assert.ok(map.scene.background === 'desk' && map.uniforms.uLayer.value === 1 && map.uniforms.uFocus.value === .5, '天色、看法与辖区的浓淡照旧');

  // ———— 立在图上的 ————
  root.dataset.motion = 'less';
  const seats = [[1228, 541.8], [1215.6, 662.6], [1078.8, 654.6]];      // 京师、亳州、长安
  for (const [w, h] of [[1920, 1080], [2560, 1080], [1366, 768], [1024, 768], [844, 390]]) {
    window_(w, h);
    vista.open();
    frame();
    const out = seats.map(([x, y]) => vista.spot(x, y)).filter(([x, y, behind]) => behind || x < w * .05 || x > w * .95 || y < h * .4 || y > h * .97);
    assert.deepEqual(out, [], `${w}×${h}：三处都在画里`);
    vista.close();
  }

  // ———— 飞 ————
  root.dataset.motion = 'full';
  window_(1920, 1080);
  vista.open();
  const lag = [];                                                        // 画的那一刻 three 自己会把镜头更新到底，拿那时的位置比
  let seen = null;
  vista.onFrame(() => { seen = vista.spot(...seats[0]); });
  const goal = { target: [1230, 0, 560], dist: 520, polar: 1.2, az: .4 };
  let landed = 0, last = null, leap = 0;
  const flying = (sec, to) => { vista.fly(to, 2).then(() => { landed++; }); for (let i = 0; i < sec * 60; i++) { frame(); camera.updateMatrixWorld(); const p = vista.spot(...seats[0]); lag.push(Math.hypot(p[0] - seen[0], p[1] - seen[1])); if (last) leap = Math.max(leap, Math.abs(vista.pose.dist - last)); last = vista.pose.dist; } };
  flying(1, goal);
  flying(2.1, { dist: 700 });                                            // 半路改了主意
  await null;
  assert.ok(Math.abs(vista.pose.dist - 700) < 1e-6 && leap < 12, `自半路接着飞，不回头也不跳（一帧最多走 ${leap.toFixed(1)}）`);
  assert.ok(Math.max(...lag) < .01, `镜头动着，图上立的不落后（最多差 ${Math.max(...lag).toFixed(2)} 像素）`);
  assert.equal(landed, 1, '只有飞到了的那一趟算到');
  vista.lift(4);
  frame();
  assert.ok(map.uniforms.uFogFar.value < vista.pose.dist * .8, '出山之前满幅是雾');
  for (let i = 0; i < 250; i++) frame();
  assert.ok(Math.abs(vista.pose.far - FAR.far) < 1e-6 && Math.abs(vista.pose.near - FAR.near) < 1e-6, '雾散到该散的地方');

  // ———— 动静收到最少 ————
  root.dataset.motion = 'less';
  let done = false;
  vista.fly({ dist: 950 }, 3).then(() => { done = true; });
  await null;
  const one = (frame(), eye());
  for (let i = 0; i < 600; i++) frame();
  assert.ok(done && vista.pose.dist === 950, '一步到位');
  assert.deepEqual(eye(), one, '镜头不自己走');
  console.log('[smoke-newui-vista] PASS');
})().catch((err) => { console.error(err); process.exitCode = 1; }).finally(() => fs.rmSync(dir, { recursive: true, force: true }));
