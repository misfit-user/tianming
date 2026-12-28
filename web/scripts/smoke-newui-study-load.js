#!/usr/bin/env node
'use strict';
// 书房的光照贴图与模型在网页版（https）上取得回来：页面的内容策略不许 fetch blob:，取回的字节得就地解开
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..');
const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-study-load-'));
const put = (from, to) => {
  fs.mkdirSync(path.dirname(path.join(stage, to)), { recursive: true });
  fs.copyFileSync(path.join(ROOT, from), path.join(stage, to));
};
fs.writeFileSync(path.join(stage, 'package.json'), '{"type":"module"}');
for (const f of ['ui/core/net.js', 'ui/scene/study/load.js']) put(f, f);
for (const f of ['three.module.js', 'three.core.js', 'addons/loaders/GLTFLoader.js', 'addons/loaders/RGBELoader.js', 'addons/utils/BufferGeometryUtils.js']) {
  put('vendor/three/' + f, 'node_modules/three/' + f);
}
fs.writeFileSync(path.join(stage, 'node_modules/three/package.json'),
  JSON.stringify({ name: 'three', type: 'module', exports: { '.': './three.module.js', './addons/*': './addons/*' } }));

// 四点宽两点高的一张 Radiance 图：头一点红 128、绿 64、蓝 32，指数 129（乘二）
const px = [128, 64, 32, 129];
const HDR = Buffer.concat([Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 2 +X 4\n', 'latin1'), Buffer.from([...px, ...new Array(28).fill(0)])]);
const GLTF = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'desk' }] }));
const SITE = { 'https://game.example/ui/assets/study/room-lightmap.hdr': HDR, 'https://game.example/ui/assets/study/room.glb': GLTF };

globalThis.fetch = async (req) => {
  const url = typeof req === 'string' ? req : req.url;
  if (!/^https:/.test(url)) throw new TypeError('Failed to fetch');       // index.html 的 connect-src 只许 https 与本机
  return SITE[url] ? new Response(SITE[url]) : new Response('', { status: 404 });
};

(async () => {
  const load = await import(pathToFileURL(path.join(stage, 'ui/scene/study/load.js')).href);
  const THREE = await import(pathToFileURL(path.join(stage, 'node_modules/three/three.module.js')).href);

  const map = await load.loadHdr('https://game.example/ui/assets/study/room-lightmap.hdr');
  assert.deepEqual([map.image.width, map.image.height], [4, 2]);
  const light = [...map.image.data.slice(0, 3)].map((v) => THREE.DataUtils.fromHalfFloat(v));
  px.slice(0, 3).forEach((v, i) => assert.ok(Math.abs(light[i] - v * 2 / 255) < .002, `头一点的亮度 ${light}`));
  assert.deepEqual([map.type, map.colorSpace, map.minFilter, map.magFilter, map.flipY, map.generateMipmaps],
    [THREE.HalfFloatType, THREE.LinearSRGBColorSpace, THREE.LinearFilter, THREE.LinearFilter, true, false]);
  assert.ok(map.version > 0, '要送上显卡');

  const room = await load.loadGltf('https://game.example/ui/assets/study/room.glb', 'https://game.example/ui/assets/study/');
  assert.equal(room.scene.children[0].name, 'desk');

  await assert.rejects(load.loadHdr('https://game.example/ui/assets/study/none.hdr'), /404/);
  console.log('[smoke-newui-study-load] PASS');
})().catch((e) => { console.error('[smoke-newui-study-load] FAIL', e); process.exitCode = 1; })
  .finally(() => fs.rmSync(stage, { recursive: true, force: true }));
