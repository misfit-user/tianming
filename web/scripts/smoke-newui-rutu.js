#!/usr/bin/env node
'use strict';
// 落座入图（ui/scene/rutu.js 怎么走、ui/scene/transitions.js 的 enter 怎么办）：案面淡去的时候看不出换了画，落定那一镜分毫不差，
// 一路不跳不顿；中途出了岔子，舆图不卡在半空。镜头用真的（three、scene/map/rig.js），画那一镜用真的（scene/juantu.js）
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-rutu-'));
const put = (from, to) => {
  fs.mkdirSync(path.dirname(path.join(dir, to)), { recursive: true });
  fs.copyFileSync(path.join(ROOT, from), path.join(dir, to));
};
fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
for (const f of ['ui/scene/rutu.js', 'ui/scene/juantu.js', 'ui/scene/transitions.js', 'ui/scene/world.js', 'ui/scene/study/shots.js', 'ui/scene/map/rig.js', 'ui/scene/map/looks.js']) put(f, f);
for (const f of ['three.module.js', 'three.core.js', 'addons/controls/OrbitControls.js']) put('vendor/three/' + f, 'node_modules/three/' + f);
fs.writeFileSync(path.join(dir, 'node_modules/three/package.json'),
  JSON.stringify({ name: 'three', type: 'module', exports: { '.': './three.module.js', './addons/*': './addons/*' } }));
globalThis.window = { addEventListener() {}, removeEventListener() {} };
const root = { dataset: { motion: 'full' } };
globalThis.document = { documentElement: root };
let now = 0;
Object.defineProperty(globalThis, 'performance', { value: { now: () => now }, configurable: true });
const due = [];
globalThis.requestAnimationFrame = (fn) => due.push(fn);

const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const near = (a, b, d, what) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) <= d, `${what}：${a.map((x) => x.toFixed(1))} 应在 ${b.map((x) => x.toFixed(1))}`);

(async () => {
  const at = (f) => import(pathToFileURL(path.join(dir, f)).href);
  const THREE = await at('node_modules/three/three.module.js');
  const { OrbitControls } = await at('node_modules/three/addons/controls/OrbitControls.js');
  const { createRig } = await at('ui/scene/map/rig.js');
  const { juantu } = await at('ui/scene/juantu.js');
  const { course } = await at('ui/scene/rutu.js');
  const { createDive } = await at('ui/scene/transitions.js');
  const { LOOK_QINGLV, LOOK_QINGLV_AGED, RELIEF } = await at('ui/scene/map/looks.js');

  const camera = new THREE.PerspectiveCamera(30, 1, 5, 20000), controls = new OrbitControls(camera, null), rig = createRig({ camera, controls, w: 2100, h: 1540 });
  const size = { w: 1920, h: 1080 }, v = new THREE.Vector3();
  const resize = (w, h) => { camera.aspect = w / h; camera.updateProjectionMatrix(); };
  // 活舆图此刻把一处照在屏上哪里
  const live = ([x, y]) => { camera.updateMatrixWorld(true); v.set(x, 0, y).project(camera); return [(v.x * .5 + .5) * size.w, (-v.y * .5 + .5) * size.h]; };
  const stand = (s) => { camera.fov = s.fov; camera.setViewOffset(1, 1, ...s.shift, 1, 1); resize(size.w, size.h); rig.setPose(s.pose); };

  // 画：本方居中、四邻几处；同一处在画上哪里，照渲画那一镜算
  const realm = { own: '大国', heart: [1140, 720], realms: [{ name: '大国', color: '#d6b25e', rings: [box(950, 560, 1290, 880)] }, { name: '邻国', color: '', rings: [box(1300, 560, 1400, 700)] }] };
  const painter = { setWorld: async () => {}, renderView: async (o) => o };
  const onPaper = (spot, box, shot) => {
    camera.clearViewOffset();
    camera.fov = shot.fov;
    resize(box.width, box.height);
    rig.setPose({ target: [shot.target[0], 0, shot.target[1]], dist: shot.dist, polar: shot.polar, az: shot.az });
    camera.updateMatrixWorld(true);
    v.set(spot[0], 0, spot[1]).project(camera);
    return [box.x + (v.x * .5 + .5) * box.width, box.y + (-v.y * .5 + .5) * box.height];
  };

  // ———— 一程的算法 ————
  for (const [w, h, frame, dist] of [[1920, 1080, { x: 190, y: 190, width: 1400, height: 648 }, 820], [1280, 620, { x: 60, y: 70, width: 1010, height: 250 }, 820], [844, 390, { x: 30, y: 30, width: 560, height: 220 }, 460], [1920, 1080, { x: 190, y: 190, width: 1400, height: 648 }, 5200]]) {
    Object.assign(size, { w, h });
    const { shot } = await juantu(painter, realm, { w: frame.width, h: frame.height, clear: [.2, .8] });
    const spot = [1228, 642], home = { target: spot, dist, polar: .8, az: .04, fov: 30 }, go = course({ box: frame, shot, home, w, h }), mark = `${w}×${h}`;
    const places = [spot, [950, 560], [1290, 880], [1350, 600], [1140, 720]], paper = places.map((s) => onPaper(s, frame, shot));
    const first = go(0);
    assert.deepEqual([first.z, first.x, first.y, first.a, first.look].map((x) => +x.toFixed(6) + 0), [1, 0, 0, 1, 0], '起步时案面是平的，设色还是画上的');
    let last = null, lastGrow = 0, seenOver = 0;
    for (let i = 0; i <= 240; i++) {
      const t = i / 240, s = go(t), moved = paper.map(([x, y]) => [x * s.z + s.x, y * s.z + s.y]);
      stand(s);
      near(live(spot), moved[0], .05, `${mark} 走到 ${t.toFixed(2)}：所落之处始终与画上那一处叠着`);
      // 案面还看得见的时候，别处也与放大的画叠着；越淡越不必较真
      if (s.a > 0) { seenOver++; places.forEach((p, n) => near(live(p), moved[n], s.a === 1 ? .05 : 40 * (1 - s.a) * h / 1080, `${mark} 走到 ${t.toFixed(2)}：${p} 与画对得上`)); }
      const a = live([spot[0] - 1, spot[1]]), b = live([spot[0] + 1, spot[1]]), grow = (b[0] - a[0]) / 2, eye = camera.position.toArray();
      if (last) {
        assert.ok(s.a <= last.s.a && s.look >= last.s.look, '案面只淡不浓，设色只往鲜里去');
        assert.ok(Math.abs(Math.log(grow / lastGrow)) < .03, `${mark} 走到 ${t.toFixed(2)}：大小不跳`);
        near(live(spot), last.p, Math.max(w, h) * .02, `${mark} 走到 ${t.toFixed(2)}：位置不跳`);
        assert.ok(Math.hypot(...eye.map((x, n) => x - last.eye[n])) < shot.dist * .04, `${mark} 走到 ${t.toFixed(2)}：镜头不跳`);
        assert.ok(Math.sign(grow - lastGrow) * Math.sign(h / 2 / Math.tan(Math.PI / 12) / dist - last.first) >= 0 || Math.abs(grow - lastGrow) < 1e-6, '大小一路往落定那么大走，不回头');
      }
      last = { s, p: live(spot), eye, first: last ? last.first : grow };
      lastGrow = grow;
    }
    assert.ok(seenOver > 120 && last.s.a === 0, '走到后半程案面才淡尽');
    const end = go(1);
    assert.deepEqual([end.pose.target, end.shift.map((x) => +x.toFixed(9) + 0), end.look, end.a], [[spot[0], 0, spot[1]], [0, 0], 1, 0], '落定：正对所落之处，画面摆正，设色全新');
    assert.ok([end.pose.dist - dist, end.pose.polar - .8, end.pose.az - .04, end.fov - 30].every((x) => Math.abs(x) < 1e-9), '落定那一镜分毫不差');
  }

  // ———— 一路怎么办 ————
  Object.assign(size, { w: 1920, h: 1080 });
  const log = [], hooks = new Set(), said = {};
  const stage = {
    frozen: true, freeze() { this.frozen = true; log.push('歇'); }, thaw() { this.frozen = false; log.push('醒'); },
    show(name) { log.push('台上 ' + name); }, fadeTo: async () => {}, nextFrames: async (n) => { assert.ok(!stage.frozen, '舞台歇着等不来新画面'); log.push('画 ' + n); }
  };
  const map = {
    camera, controls, size, uniforms: { uCam: { value: new THREE.Vector3() } }, relief: 3, resize, pose: rig.pose, setPose: rig.setPose,
    setLook: (x) => { said.look = x; }, setInteractive: (x) => { said.mine = x; }, setActive: (x) => { said.active = x; }, onFrame: (fn) => { hooks.add(fn); return () => hooks.delete(fn); }
  };
  const clouds = [0, 1].map(() => ({ animate: (frames) => { log.push('云'); said.cloud = frames; } }));
  const study = { MAP_SHEET: { w: 500 }, setSheetGlow() {} };
  const dive = createDive({ stage, study, map, clouds, fov: 30, onMode: (m) => log.push('·' + m) });
  // 走一格：歇着的时候案面自己走，醒着的时候随舆图的画面走
  const tick = async (ms = 100) => { now += ms; for (const fn of due.splice(0)) fn(now); if (!stage.frozen) for (const fn of [...hooks]) fn(0, camera, ms / 1000); await new Promise((r) => setImmediate(r)); };
  const { shot } = await juantu(painter, realm, { w: 1400, h: 648, clear: [.2, .8] });
  const sat = [], cover = { ready: async () => { log.push('收拾停当'); return { box: { x: 190, y: 190, width: 1400, height: 648 }, shot }; }, near: (s) => sat.push(s), lift: () => log.push('撤案') };

  // 走到落定为止；多少格还没走到，就是走不到了
  async function enter(point, dist, from, most = 60) {
    let over = false, i = 0;
    const going = dive.enter(point, dist, from).then(() => { over = true; });
    for (; i < most && !over; i++) await tick();
    assert.ok(over, `${most} 格之内走到落定`);
    await going;
    return i;
  }
  await enter([1228, 642], 820, cover);
  assert.deepEqual(log.filter((x) => x !== '云'), ['·flying', '台上 study', '醒', '画 1', '台上 map', '画 1', '画 1', '歇', '收拾停当', '醒', '·map', '撤案', '·settled'], '先在案面底下备好，再等案上收拾停当，才俯下去；撤案只撤一回');
  assert.ok(sat.length > 10 && sat[0].z === 1 && sat.at(-1).a === 0 && sat.every((s, i) => !i || s.z >= sat[i - 1].z), '案面一路近前，淡尽为止');
  assert.equal(log.filter((x) => x === '云').length, 2, '一片云掠过，只一回');
  assert.ok(+/scale\((.+?)\)/.exec(said.cloud[0].transform.replace('scaleX(-1) ', ''))[1] < +/scale\((.+?)\)/.exec(said.cloud.at(-1).transform.replace('scaleX(-1) ', ''))[1], '往下俯，云迎面而来，越来越大');
  assert.ok(dive.mode === 'map' && !dive.busy && said.mine && said.active && said.look === LOOK_QINGLV && map.relief === RELIEF && !camera.view.enabled && camera.fov === 30 && !hooks.size, '落定：舆图交给人操控，镜头上不留挪开的画面');
  const end = rig.pose();
  assert.ok(Math.abs(end.dist - 820) < 1e-6 && Math.abs(end.polar - .8) < 1e-9 && end.target[0] === 1228 && end.target[2] === 642, '落在所掌之地的上空');

  // 没有画的：案面照样近前、淡去，从高处落下来
  await dive.leave();
  log.length = sat.length = 0; stage.frozen = true;
  await enter(null, 460, { ...cover, ready: async () => null });
  const wide = () => { const p = rig.pose(); return [p.target[0], p.target[2], p.dist, p.polar].map((x) => +x.toFixed(6)).join(); };
  assert.ok(sat.at(-1).a === 0 && sat.at(-1).z > 1.1 && wide() === '1190,690,1500,0.52', '没有画、没有落处的：看天下 ' + wide());
  await dive.leave();
  stage.frozen = true;
  await enter([1400, 600], 1500, cover);
  assert.equal(wide(), '1400,600,1500,0.52', '看全境的：自家疆土居中，镜头一样端正');

  // 界面动静收到最少：一步到位，不起云
  await dive.leave();
  log.length = sat.length = 0; stage.frozen = true; root.dataset.motion = 'less';
  await enter([1228, 642], 820, cover, 4);
  assert.ok(sat.length === 1 && sat[0].a === 0 && !log.includes('云') && log.includes('撤案') && dive.mode === 'map', '动静收到最少：一步到位');

  // 出了岔子：不卡在半空，离得开、再来得了
  await dive.leave();
  root.dataset.motion = 'full'; stage.frozen = true;
  await assert.rejects(dive.enter([1228, 642], 820, { ...cover, ready: async () => { throw new Error('笔折了'); } }), /笔折了/);
  assert.ok(!dive.busy && !camera.view.enabled && camera.fov === 30 && !hooks.size, '镜头摆正，不再占着');
  await dive.leave();

  assert.ok(LOOK_QINGLV_AGED);
  console.log('[smoke-newui-rutu] PASS');
})().catch((err) => { console.error(err); process.exitCode = 1; }).finally(() => fs.rmSync(dir, { recursive: true, force: true }));
