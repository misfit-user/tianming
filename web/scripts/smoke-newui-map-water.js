#!/usr/bin/env node
'use strict';
// 舆图上的水：江河落在画出来的那张地面上（ui/scene/map/terrain.js meshSurface、lines.js ribbon）；
// 大江的两岸接成一圈才当水面填，接不上的归水系作河线（terrain.js greatRivers、lines.js riverNetwork）
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..');
const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-map-water-'));
const put = (from, to) => {
  fs.mkdirSync(path.dirname(path.join(stage, to)), { recursive: true });
  fs.copyFileSync(path.join(ROOT, from), path.join(stage, to));
};
fs.writeFileSync(path.join(stage, 'package.json'), '{"type":"module"}');
for (const f of ['ui/scene/map/terrain.js', 'ui/scene/map/lines.js', 'ui/scene/map/trunks.js', 'ui/core/net.js']) put(f, f);
for (const f of ['three.module.js', 'three.core.js']) put('vendor/three/' + f, 'node_modules/three/' + f);
fs.writeFileSync(path.join(stage, 'node_modules/three/package.json'), JSON.stringify({ name: 'three', type: 'module', main: './three.module.js' }));

(async () => {
  const at = (f) => import(pathToFileURL(path.join(stage, f)).href);
  const T = await at('ui/scene/map/terrain.js');
  const { ribbon, riverNetwork } = await at('ui/scene/map/lines.js');
  const { W, H } = T;

  // ---------- 贴地 ----------
  // 一道南北向的深谷：谷底窄过网格一格，照高程贴地的线比画出来的面低，会埋进土里
  const valley = (x) => Math.min(1, Math.abs(x - 1003.7) / 6);
  const cols = 420, rows = 308, cw = W / cols, ch = H / rows;
  const ground = T.meshSurface(valley, cols, rows);
  for (const [i, j] of [[200, 100], [201, 101], [0, 0], [419, 307]]) assert.ok(Math.abs(ground(i * cw, j * ch) - valley(i * cw)) < 1e-6, '格点上与高程相同');
  const x0 = 200 * cw, mid = ground(x0 + cw * 0.25, 40 * ch + ch * 0.25), end = (valley(x0) * 0.75 + valley(x0 + cw) * 0.25);
  assert.ok(Math.abs(mid - end) < 1e-6, '格里头照那片三角插值');
  assert.ok(ground(1003.7, 700) > 0.1 && valley(1003.7) === 0, '谷底：画出来的面高过高程');
  // 一格四角只有右下一角高：左上那片三角是平的，右下那片才斜上去（网格就是这么分的）
  const corner = T.meshSurface((x, y) => (x > 10.5 * cw && y > 10.5 * ch ? 1 : 0), cols, rows), inCell = (u, v) => corner((10 + u) * cw, (10 + v) * ch);
  assert.ok(Math.abs(inCell(0.5, 0.4)) < 1e-6 && Math.abs(inCell(0.6, 0.8) - 0.4) < 1e-6, '一格分成两片，分在右上到左下那条对角线上');

  const river = { pts: [[1003.7, 600], [1003.7, 640], [1030, 655]], w: [1, 2, 4], f: [10, 50, 90] };
  const ring = { pts: [[900, 600], [930, 600], [930, 630]], closed: true };
  const g = ribbon([river, ring, { pts: [[5, 5]] }], ground, 1.25);
  const pos = g.getAttribute('position').array, next = g.getAttribute('aNext').array, along = g.getAttribute('aAlong').array;
  const wide = g.getAttribute('aW').array, flow = g.getAttribute('aFlow').array, side = g.getAttribute('aSide').array;
  let buried = 0, longest = 0, ends = 0;
  for (let v = 0; v < along.length; v += 2) {
    const p = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
    if (Math.abs(p[1] - ground(p[0], p[2])) > 1e-5) buried++;
    if (along[v + 2] > along[v]) longest = Math.max(longest, along[v + 2] - along[v]); else ends++;
    assert.ok(side[v] === -1 && side[v + 1] === 1, '一处两点，分在两边');
  }
  assert.equal(buried, 0, '每一节都落在画出来的面上');
  assert.ok(longest <= 1.2501, `长的一段分细了，最长一节 ${longest.toFixed(2)}`);
  assert.equal(ends, 2, '只有一个点的不成线');
  const half = [...along].findIndex((s, v) => v % 2 === 0 && Math.abs(s - 20) < 0.7);
  assert.ok(Math.abs(wide[half] - 1.5) < 0.03 && Math.abs(flow[half] - 30) < 1, '分细处的宽窄、流量也是渐变的');
  const last = along.length - 1;
  assert.deepEqual([pos[last * 3], pos[last * 3 + 2]], [900, 600], '闭合的一圈回到起点');
  assert.ok(Math.hypot(next[last * 3] - 900, next[last * 3 + 1] - 600) < 1.3, '收口处接着往下一节转，不留缺口');

  // ---------- 大江 ----------
  const d = (pts) => 'M' + pts.map((p) => p.join(',')).join('L');
  const loop = [[100, 100], [140, 90], [141, 92], [100, 102], [100, 100]];            // 两岸本是一圈
  const west = [[300, 0], [310, 40], [330, 80]], east = [[304, 0], [314, 40], [330, 80]];   // 两岸分作两段，在 (330,80) 相接、出图处隔着江面
  const north = [[400, 50], [440, 60]], south = [[440, 61], [400, 53]];                  // 也是两段，这一段首尾正好接着走
  const bend = [[600, 300], [606, 340], [612, 300], [618, 340]];                       // 一根弯河线，首尾离得远
  const env = { rivers: [loop, west, east, north, south, bend].map((p) => ({ d: d(p), major: true })).concat({ d: d([[700, 300], [760, 300]]), major: false }) };
  const { faces, lines } = T.greatRivers(env);
  const area = (p) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2);
  assert.equal(faces.length, 3, '一圈的一条、两段接成的两条');
  assert.ok(faces.every((p) => area(p) < 400), `水面只有江面那么宽（${faces.map((p) => area(p).toFixed(0)).join('、')}）`);
  assert.ok(faces.every((p) => p.every((a, i) => Math.hypot(a[0] - p[(i + 1) % p.length][0], a[1] - p[(i + 1) % p.length][1]) < 60)), '顺着一岸下去、沿另一岸回来，中间不横穿');
  assert.equal(lines.length, 1, '接不上的是河线，不是水面');
  assert.deepEqual(lines[0][0], [600, 300]);
  const net = riverNetwork(env, () => 0.1, () => false);
  assert.ok(net.some((r) => r.pts.some((p) => p[0] > 595 && p[0] < 620 && p[1] > 320)), '河线归水系去画');
  assert.ok(!net.some((r) => r.pts.some((p) => p[0] < 500)), '两岸不当河线再画一遍');

  console.log('[smoke-newui-map-water] 江河落在画出来的地面上，长段分细、宽窄渐变；大江接成一圈才填，河线归水系');
})().then(() => { fs.rmSync(stage, { recursive: true, force: true }); }, (e) => { fs.rmSync(stage, { recursive: true, force: true }); console.error(e); process.exit(1); });
