// 舆图视图：同一份真地形、剧本府州，青绿山水画法，挂到舞台上。
// 输入的府州数据是纯数据（由适配层从内核取）：{ regions: [{ name, poly, center, faction, … }], factions: { id: { name, color, short } } }，
// 坐标为舆图世界坐标（2100×1540）。府州易主后调 setOwnership 重画疆界。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { W, H, loadImage, decodeDem, coastField, waterMask, landSampler, waterSampler, regionIdMap, fillSlivers, realms as computeRealms, blur, createBorderWriter, localRange } from './terrain.js';
import { buildFieldsGPU, waterTexture } from './fields.js';
import { createLines } from './lines.js';
import { terrainVertex, terrainFragment, spriteVertex, spriteFragment } from './shaders.js';
import { spriteAtlas, SPRITE, ATLAS, localSprite, seatSpriteOf } from './sprites.js';
import { createTowns, createScatter, townModel, townFoot, LANDMARK_MODEL, SCATTER_KINDS, localKind, seatKind, fitSeats } from './towns3d.js';
import { createLabels, realmTitle } from './labels.js';
import { LOOK_QINGLV, LOOK_QINGLV_AGED, LOOK_COLORS, RELIEF, BACKGROUND, VIEWS, hexRgb } from './looks.js';
import { createPainter, noiseTex } from './paint.js';
import { adjacency, politicsOf } from './politics.js';
import { quality } from '../../core/quality.js';
import { loadScriptResilient } from '../../core/net.js';
import { SHEET_EXTENT } from '../world.js';
import { createDesk } from './desk.js';

const ASSETS = new URL('../../assets/map/', import.meta.url).href;
const ENV_URL = new URL('../../../vendor/shanhe25d/environment.js', import.meta.url).href;
const INFO_W = 4096, PALETTE_W = 256;

// 只比较画面真正消费的派生值，不能比较源数据对象引用（数组可能就地修改）。
// 等第与损毁的回差仍在上游逐回合算。城郭占地决定树木避让，反过来则不需要重建城郭。
function settlementView(regions, labels, list) {
  if (!list || list.length !== regions.length) return null;
  return Array.from(list, (s, i) => {
    const r = regions[i];
    const city = [r.id, r.center[0], r.center[1], labels.capitals.has(i), labels.important.has(i)];
    if (s) city.push(s.style, s.culture, s.tier, s.ruined, s.markets, s.port, s.portBuilt, ...(s.landmarks || []));
    return { city, village: s?.village };
  });
}
function settlementRedraw(previous, next) {
  const all = { cities: true, trees: true };
  if (!previous || !next || next.length !== previous.length) return all;
  let trees = false;
  for (let i = 0; i < next.length; i++) {
    const a = previous[i], b = next[i];
    if (a.city.length !== b.city.length || a.city.some((value, j) => value !== b.city[j])) return all;
    if (a.village !== b.village) trees = true;
  }
  return { cities: false, trees };
}

// ---------- 层级（照 CK3）：随镜头远近，天下 → 省道 → 府州 ----------
// 天下：各势力整片设色、地势压平如纸图；省道：一国之内各省道一族深浅、题省道名；府州：设色褪去，露出沙盘地形与府州名。
// 中间都是渐变（交叉淡换），不跳。dist 为镜头到注视点的距离（世界单位）
const ramp = (d, a, b) => { const t = Math.min(1, Math.max(0, (d - a) / (b - a))); return t * t * (3 - 2 * t); };
export const TIERS = {
  realm: { name: '天下', dist: 2000 },
  circuit: { name: '省道', dist: 1000 },
  pref: { name: '府州', dist: 430 }
};
export function tierAt(dist) { return dist >= 1350 ? 'realm' : dist >= 680 ? 'circuit' : 'pref'; }
const fillAt = (dist) => ramp(dist, 560, 790);                  // 势力设色浓淡：府州档无、省道档起满
const circuitAt = (dist) => 1 - ramp(dist, 1250, 1450);         // 设色按省道（1）还是按势力（0）
const reliefAt = (dist) => 1.45 - 1.1 * ramp(dist, 260, 1500);  // 起伏倍率：近看沙盘拔高、远看压平

// ---------- 地形场：与剧本无关 ----------
// 入料（dem.png、山河境矢量）全页只载一次；场在显卡上算（fields.js），不支持浮点离屏的设备退回 CPU 算。
let sourcePromise = null;
function loadEnvironment() {
  return loadScriptResilient(ENV_URL, {
    attempts: 3,
    timeoutMs: 35000,
    readyCheck: () => window.TM_SHANHE_ENV
  }).catch((err) => {
    throw new Error('山河境环境数据载入失败' + (err && err.message ? '（' + err.message + '）' : ''));
  });
}
export function loadTerrainSource(onProgress) {
  if (!sourcePromise) {
    sourcePromise = Promise.all([loadImage(ASSETS + 'dem.png', onProgress), loadEnvironment()])
      .then(([dem, env]) => ({ dem, env }))
      .catch((err) => { sourcePromise = null; throw err; });
  }
  return sourcePromise;
}

function halfTexture(channels, w, h, format) {
  const count = channels.length;
  const out = new Uint16Array(w * h * count);
  for (let i = 0; i < w * h; i++) for (let c = 0; c < count; c++) out[i * count + c] = THREE.DataUtils.toHalfFloat(channels[c][i]);
  const t = new THREE.DataTexture(out, w, h, format, THREE.HalfFloatType);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// CPU 退路：与 fields.js 同一算法，逐像素在主线程算（慢，十秒上下）
function buildFieldsCPU(demImg, env, { hiRes }) {
  const dem = decodeDem(demImg);
  const height = Float32Array.from(dem.lo, (v) => Math.max(v, 0));
  const depth = blur(Float32Array.from(dem.lo, (v) => Math.max(-v, 0)), W, H, 6, 3);
  const heightSmall = blur(height, W, H, 1, 2);
  const heightWide = blur(height, W, H, 28, 3);
  const massifRaw = Float32Array.from(height, (v, i) => Math.min(1, Math.max(0, (v - heightWide[i]) / 0.10)));
  const massif = blur(massifRaw, W, H, 2, 2);
  const range = localRange(height, W, H, 12, 6), rangeWide = localRange(height, W, H, 30, 14);
  const water = waterMask(env, 2);
  const relief = Float32Array.from(rangeWide.hi, (v, i) => v - rangeWide.lo[i]);
  return {
    textures: {
      terrain: halfTexture([height, heightSmall, heightWide, new Float32Array(W * H)], W, H, THREE.RGBAFormat),
      aux: halfTexture([massif, depth], W, H, THREE.RGFormat),
      coast: halfTexture([coastField(env)], W, H, THREE.RedFormat),
      range: halfTexture([range.lo, range.hi, rangeWide.lo, rangeWide.hi], W, H, THREE.RGBAFormat),
      water: waterTexture(water),
      heightHi: hiRes ? halfTexture([Float32Array.from(dem.hi, (v) => Math.max(v, 0))], dem.width, dem.height, THREE.RedFormat) : halfTexture([height], W, H, THREE.RedFormat),
      hiW: hiRes ? dem.width : W, hiH: hiRes ? dem.height : H
    },
    cpu: { heightSmall, massif, relief, height, water },
    targets: []
  };
}

const fieldsByRenderer = new WeakMap();
export async function terrainFields(renderer, { hiRes = true, onProgress } = {}) {
  if (!fieldsByRenderer.has(renderer)) {
    const p = (async () => {
      const { dem, env } = await loadTerrainSource(onProgress);
      const gpu = !window.__tmForceCpuFields && renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float');
      const fields = gpu ? await buildFieldsGPU(renderer, dem, env, { hiRes }) : buildFieldsCPU(dem, env, { hiRes });
      fields.env = env;
      fields.path = gpu ? 'gpu' : 'cpu';
      return fields;
    })().catch((err) => {
      fieldsByRenderer.delete(renderer);
      throw err;
    });
    fieldsByRenderer.set(renderer, p);
  }
  return fieldsByRenderer.get(renderer);
}

function gridGeometry(cols, rows) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array((cols + 1) * (rows + 1) * 3);
  const uv = new Float32Array((cols + 1) * (rows + 1) * 2);
  let p = 0, q = 0;
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      pos[p++] = i / cols * W; pos[p++] = 0; pos[p++] = j / rows * H;
      uv[q++] = i / cols; uv[q++] = j / rows;
    }
  }
  const idx = new Uint32Array(cols * rows * 6);
  let k = 0;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, dd = c + 1;
      idx[k++] = a; idx[k++] = c; idx[k++] = b;
      idx[k++] = b; idx[k++] = c; idx[k++] = dd;
    }
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

// 点景层：items 为 [x, 高度(0~1), y, 世界尺寸, 图集格号]。aOut 每个小图一字节：近看换成立体占了几成（林木、村舍那层由 towns3d.js createScatter 写，别的层一直是 0）
function spriteLayer(items, uniforms) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(items.length * 3), size = new Float32Array(items.length), type = new Float32Array(items.length);
  items.forEach(([x, h, y, s, t], i) => {
    pos[i * 3] = x; pos[i * 3 + 1] = h; pos[i * 3 + 2] = y;
    size[i] = s; type[i] = t;
  });
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aType', new THREE.BufferAttribute(type, 1));
  geo.setAttribute('aOut', new THREE.BufferAttribute(new Uint8Array(items.length), 1, true).setUsage(THREE.DynamicDrawUsage));
  const pts = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms, vertexShader: spriteVertex, fragmentShader: spriteFragment,
    defines: { ATLAS_COLS: ATLAS.cols.toFixed(1), ATLAS_ROWS: ATLAS.rows.toFixed(1) },
    transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor
  }));
  pts.frustumCulled = false;
  pts.renderOrder = 20;
  return pts;
}
let atlasTexture = null;
function atlas() {
  if (atlasTexture) return atlasTexture;
  atlasTexture = new THREE.CanvasTexture(spriteAtlas());
  atlasTexture.colorSpace = THREE.NoColorSpace;
  atlasTexture.flipY = false;
  atlasTexture.premultiplyAlpha = false;
  atlasTexture.minFilter = THREE.LinearMipmapLinearFilter;
  atlasTexture.generateMipmaps = true;
  atlasTexture.anisotropy = 4;
  return atlasTexture;
}


export async function createMapView(stage, { regions = [], factions = {}, labelLayer = null, view = 'world', fov = 30, primary } = {}) {
  const q = quality();
  const renderer = stage.renderer;
  const F = await terrainFields(renderer, { hiRes: q.mapHiRes });
  const d = { env: F.env, ...F.cpu };
  const data = { regions, factions };
  const scene = new THREE.Scene();
  scene.background = new THREE.Color().setRGB(...hexRgb(BACKGROUND).map((v) => v / 255), THREE.LinearSRGBColorSpace);
  const camera = new THREE.PerspectiveCamera(fov, stage.size.w / stage.size.h, 5, 20000);
  const controls = new OrbitControls(camera, stage.canvas);
  controls.enabled = false;
  controls.enableDamping = true;
  controls.screenSpacePanning = false;
  controls.minDistance = 70;                    // 立体城郭近看才显出城楼街巷（照 CK3 能推到很近）
  controls.maxDistance = 2600;
  controls.minPolarAngle = 0.12;
  controls.maxPolarAngle = 1.2;
  // 照 CK3 的手感：左键拖动平移、滚轮朝指针处缩放、中键拖动转向；右键留给「可为」单。触屏单指平移、双指缩放转向
  controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: null };
  controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
  controls.zoomToCursor = true;
  controls.zoomSpeed = 1.2;
  controls.panSpeed = 1.0;
  // 俯角随远近：拉远近乎正俯视（看大势），推近斜下来（看山川起伏）
  const tiltFor = (dist) => { const t = Math.min(1, Math.max(0, (dist - 150) / 1850)); return 0.95 - 0.6 * t * t * (3 - 2 * t); };
  const keysDown = new Set();
  const KEY_PAN = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
  const typing = (t) => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  const onKeyDown = (e) => { if (KEY_PAN[e.code] && !typing(e.target) && !e.ctrlKey && !e.altKey && !e.metaKey) keysDown.add(e.code); };
  const onKeyUp = (e) => keysDown.delete(e.code);
  const onBlur = () => keysDown.clear();
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  // 每帧：键盘平移（随远近定速）、俯角跟着远近缓缓走、镜头中心夹在图内
  const panTmp = new THREE.Vector3(), offTmp = new THREE.Vector3(), sph = new THREE.Spherical();
  function steer(dt) {
    const dist = camera.position.distanceTo(controls.target);
    if (keysDown.size && !document.querySelector('.q-juan-veil, .ce-ov.on, .q-kewei')) {
      let dx = 0, dz = 0;
      for (const k of keysDown) { dx += KEY_PAN[k][0]; dz += KEY_PAN[k][1]; }
      const az = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
      const v = dist * 0.9 * dt;
      panTmp.set((dx * Math.cos(az) + dz * Math.sin(az)) * v, 0, (-dx * Math.sin(az) + dz * Math.cos(az)) * v);
      controls.target.add(panTmp);
      camera.position.add(panTmp);
    }
    // 夹住中心：别拖出图外
    const cx = Math.min(W - 60, Math.max(60, controls.target.x)), cz = Math.min(H - 60, Math.max(60, controls.target.z));
    if (cx !== controls.target.x || cz !== controls.target.z) {
      panTmp.set(cx - controls.target.x, 0, cz - controls.target.z);
      controls.target.add(panTmp);
      camera.position.add(panTmp);
    }
    offTmp.subVectors(camera.position, controls.target);
    sph.setFromVector3(offTmp);
    const want = tiltFor(sph.radius);
    if (Math.abs(sph.phi - want) > 1e-4) {
      sph.phi += (want - sph.phi) * Math.min(1, dt * 6);
      offTmp.setFromSpherical(sph);
      camera.position.copy(controls.target).add(offTmp);
      camera.lookAt(controls.target);
    }
  }

  // ---------- 府州与势力 ----------
  // 府州编号图（2 倍分辨率，编号写成两字节）。开局前没有剧本时为空，开局或读档后 setRegions 换上。
  // 沿海缩进、府间细缝这类陆上无主的小块按最近的府州补上（terrain.fillSlivers）
  const landOf = landSampler(d.water);
  const idMap = (list) => { const m = regionIdMap(list, 2); if (list.length) fillSlivers(m, landOf); return m; };
  let ids = idMap(regions);
  // 落点校正：剧本给的治所（referenceSeat）常落在本府轮廓边上、甚至海里。不在本府陆上的，就近挪到本府陆上
  // （离岸两三像素，旗与城郭不压在海岸线上）。改的是传进来的府州对象的 center——题名、城郭、图上标记都按它落
  function settleCenters() {
    const own = (k, x, y) => {
      const ix = Math.floor(x * 2), iy = Math.floor(y * 2);
      return ix >= 0 && iy >= 0 && ix < ids.width && iy < ids.height && ids.data[iy * ids.width + ix] === k + 1;
    };
    const inland = (x, y, r) => landOf(x + r, y) > 0.5 && landOf(x - r, y) > 0.5 && landOf(x, y + r) > 0.5 && landOf(x, y - r) > 0.5;
    const ok = (k, x, y) => own(k, x, y) && landOf(x, y) > 0.5 && inland(x, y, 1.2) && inland(x, y, 2.4);
    regions.forEach((r, k) => {
      if (!r.center || ok(k, r.center[0], r.center[1])) return;
      const [cx, cy] = r.center;
      for (let rad = 0.5; rad <= 24; rad += 0.5) {
        let best = null;
        const n = Math.max(8, Math.round(rad * 12));
        for (let j = 0; j < n; j++) {
          const a = j / n * Math.PI * 2, x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
          if (ok(k, x, y)) { best = [x, y]; break; }
        }
        if (best) { r.center = [Math.round(best[0] * 100) / 100, Math.round(best[1] * 100) / 100]; return; }
      }
    });
  }
  settleCenters();
  const idBytes = new Uint8Array(ids.data.length * 2);
  const writeIds = () => {
    for (let i = 0; i < ids.data.length; i++) { idBytes[i * 2] = ids.data[i] & 255; idBytes[i * 2 + 1] = ids.data[i] >> 8; }
  };
  writeIds();
  const regionTex = new THREE.DataTexture(idBytes, ids.width, ids.height, THREE.RGFormat, THREE.UnsignedByteType);
  regionTex.magFilter = THREE.NearestFilter;
  regionTex.minFilter = THREE.NearestFilter;
  regionTex.needsUpdate = true;
  // 府州信息表：R 势力下标、G 辖区、B 省道下标（255 无）
  const info = new Uint8Array(INFO_W * 4);
  const infoTex = new THREE.DataTexture(info, INFO_W, 1, THREE.RGBAFormat);
  // 省道设色：每府州一色（所属省道的色）
  const fillData = new Uint8Array(INFO_W * 4);
  const fillTex = new THREE.DataTexture(fillData, INFO_W, 1, THREE.RGBAFormat);
  // 看法设色（民情、财赋……）：每府州一色，A 为有无
  const layerData = new Uint8Array(INFO_W * 4);
  const layerTex = new THREE.DataTexture(layerData, INFO_W, 1, THREE.RGBAFormat);
  const paletteData = new Uint8Array(PALETTE_W * 4);
  const paletteTex = new THREE.DataTexture(paletteData, PALETTE_W, 1, THREE.RGBAFormat);
  // 到分界的距离：R 势力之间、G 省道之间；按四分之一世界像素记成一字节（六十多像素以外都算远）
  const borderTex = new THREE.DataTexture(new Uint8Array(W * H * 2), W, H, THREE.RGFormat, THREE.UnsignedByteType);
  borderTex.magFilter = THREE.LinearFilter;
  borderTex.minFilter = THREE.LinearFilter;
  // 世界坐标处是哪个府州（下标，-1 无）：取编号图
  const regionIndexAt = (x, y) => {
    const ix = Math.floor(x * 2), iy = Math.floor(y * 2);
    if (ix < 0 || iy < 0 || ix >= ids.width || iy >= ids.height) return -1;
    return ids.data[iy * ids.width + ix] - 1;
  };
  let realmList = [];
  let realmByRegion = [];                     // 府州下标 → 势力编号（线层分国界用）
  let realmColors = [];                       // 势力下标 → 设色
  let circuits = [], circuitOf = new Int16Array(0);
  let pairs = null;                           // 府州相邻对（换府州时重算）
  let colorMemo = { realm: new Map(), circuit: new Map() };   // 配过的色：易主后各国各道照旧（换府州时清）
  let lines = null;
  let focusSet = [];                          // 辖区（身份视野）：府州下标
  let primaryRe = primary ? new RegExp(primary) : undefined;
  // 换府州时带来的主势力名：名同或题名同（明朝廷／大明）即是
  const primaryOf = (name) => ({ test: (n) => n === name || realmTitle(n) === realmTitle(name) });
  const writeBorders = createBorderWriter();
  function applyPolitics() {
    realmList = computeRealms(data);
    const realmIndex = new Map(realmList.map((r, i) => [r.id, i]));
    const regionRealm = new Int16Array(regions.length + 1).fill(-1);
    regions.forEach((r, i) => { regionRealm[i + 1] = realmIndex.has(r.faction) ? realmIndex.get(r.faction) : -1; });
    realmByRegion = regions.map((_, i) => regionRealm[i + 1]);
    if (!pairs) pairs = adjacency(ids, regions.length);
    ({ realmColors, circuits, circuitOf } = politicsOf({ regions, realmList, realmByRegion, pairs, memo: colorMemo, ...(primaryRe ? { primary: primaryRe } : {}) }));
    realmList.forEach((r, i) => { r.ink = realmColors[i]; r.circuits = circuits.filter((c) => c.realm === i).length; });
    info.fill(0);
    fillData.fill(0);
    for (let i = 1; i < regionRealm.length && i < INFO_W; i++) {
      info[i * 4] = regionRealm[i] >= 0 ? regionRealm[i] : 255;
      const c = circuitOf[i - 1];
      info[i * 4 + 2] = c >= 0 && c < 255 ? c : 255;
      if (c >= 0) fillData.set([...hexRgb(circuits[c].color), 255], i * 4);
    }
    for (const k of focusSet) if (k + 1 < INFO_W) info[(k + 1) * 4 + 1] = 255;
    infoTex.needsUpdate = true;
    fillTex.needsUpdate = true;
    paletteData.fill(0);
    realmList.forEach((r, i) => { if (i < PALETTE_W) paletteData.set([...hexRgb(realmColors[i]), 255], i * 4); });
    paletteTex.needsUpdate = true;
    lines?.setPolitics(realmByRegion);
    const regionCircuit = new Int16Array(regions.length + 1).fill(-1);
    for (let i = 0; i < regions.length; i++) regionCircuit[i + 1] = circuitOf[i];
    if (writeBorders(ids, regionRealm, regionCircuit, borderTex.image.data)) borderTex.needsUpdate = true;
  }
  applyPolitics();
  // 某府州所在的那一级（天下：整个势力；省道：整道；府州：本府州）：{ tier, key, name, regions: [下标] }
  function groupOf(index, tier) {
    if (index == null || index < 0 || !regions[index]) return null;
    if (tier === 'realm' && realmByRegion[index] >= 0) {
      const k = realmByRegion[index], r = realmList[k];
      return { tier, key: k, name: r.name, faction: r.id, color: realmColors[k], regions: regions.map((_, i) => i).filter((i) => realmByRegion[i] === k), circuits: r.circuits };
    }
    if (tier === 'circuit' && circuitOf[index] >= 0) {
      const k = circuitOf[index], c = circuits[k];
      return { tier, key: k, name: c.name, title: c.title, faction: realmList[c.realm].id, color: c.color, regions: c.regions.slice() };
    }
    return { tier: 'pref', key: index + 1, name: regions[index].name, faction: regions[index].faction, regions: [index] };
  }
  // 着色器里比的键：天下比势力下标、省道比省道下标、府州比编号（下标 + 1）
  const MODE = { pref: 0, circuit: 1, realm: 2 };

  const uniforms = {
    uTerrain: { value: F.textures.terrain },
    uBorder: { value: borderTex },
    uAux: { value: F.textures.aux },
    uCoast: { value: F.textures.coast },
    uWater: { value: F.textures.water },
    uRegion: { value: regionTex }, uRegionInfo: { value: infoTex }, uPalette: { value: paletteTex },
    uTexel: { value: new THREE.Vector2(1 / W, 1 / H) },
    // 低档不载原分辨率高程，用世界网格那一份代替
    uHeightHi: { value: F.textures.heightHi },
    uTexelHi: { value: new THREE.Vector2(1 / F.textures.hiW, 1 / F.textures.hiH) },
    uRelief: { value: RELIEF }, uTime: { value: 0 }, uZoom: { value: 0 },
    uHover: { value: -1 }, uSelected: { value: -1 }, uHoverMode: { value: 0 }, uSelMode: { value: 0 },
    uFocus: { value: 0 }, uLayer: { value: 0 }, uLayerTex: { value: layerTex }, uCam: { value: new THREE.Vector3() },
    uFill: { value: 1 }, uTierMid: { value: 0 }, uFillTex: { value: fillTex },
    uFogColor: { value: new THREE.Vector3(0.91, 0.87, 0.78) }, uFogNear: { value: 1e6 }, uFogFar: { value: 2e6 }, uPolitical: { value: 1 },
    uPx: { value: stage.size.h / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2))) },
    uRange: { value: F.textures.range },
    uAmp: { value: new THREE.Vector4() }, uBand: { value: new THREE.Vector4() }, uShade: { value: new THREE.Vector4() }
  };
  for (const k of LOOK_COLORS) uniforms[k.u] = { value: new THREE.Vector3() };
  // 底色：今设色、案上旧绢各烘一张（paint.js）
  const painter = createPainter(renderer, F.textures, { hiRes: q.mapHiRes, relief: RELIEF, anisotropy: q.anisotropy });
  await painter.bakeFresh(LOOK_QINGLV);
  await painter.bakeAged(LOOK_QINGLV_AGED);
  await painter.bakeShade(LOOK_QINGLV);
  let bakedFresh = LOOK_QINGLV;
  uniforms.uPaint = { value: painter.fresh.texture };
  uniforms.uPaintAged = { value: painter.aged.texture };
  uniforms.uShadeTex = { value: painter.shade.texture };
  uniforms.uLookT = { value: 1 };
  uniforms.uNoise = { value: noiseTex() };
  // WATER_FX：近看水面起伏与反光（低档机不算）
  const terrain = new THREE.Mesh(gridGeometry(...q.mapGrid), new THREE.ShaderMaterial({ vertexShader: terrainVertex, fragmentShader: terrainFragment, uniforms, defines: { WATER_FX: q.tier === 'low' ? 0 : 1 } }));
  terrain.frustumCulled = false;
  scene.add(terrain);
  // 图外是御案：绫边、黄花梨案面（scene/map/desk.js）；载不下贴图就照旧露底色
  let desk = null;
  try { desk = await createDesk({ w: W, h: H, shared: uniforms }); scene.add(desk); } catch (err) { console.warn('[newui] 舆图案面未载', err); }

  const sample = (field) => (x, y) => field[Math.max(0, Math.min(H - 1, Math.round(y))) * W + Math.max(0, Math.min(W - 1, Math.round(x)))];
  const heightAt = sample(d.heightSmall);
  const massifAt = sample(d.massif);

  // ---------- 线：疆界、省界、府界、海岸、江河 ----------
  // 地面高（双线性，与地形网格取的同一张微糊高度），线与点景贴地用
  const groundAt = (x, y) => {
    const fx = Math.max(0, Math.min(W - 1.001, x - 0.5)), fy = Math.max(0, Math.min(H - 1.001, y - 0.5));
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, f = d.heightSmall, i = y0 * W + x0;
    return (f[i] * (1 - tx) + f[i + 1] * tx) * (1 - ty) + (f[i + W] * (1 - tx) + f[i + W + 1] * tx) * ty;
  };
  lines = createLines({ env: d.env, shared: uniforms, land: landSampler(d.water), water: waterSampler(d.water), heightAt: groundAt, size: stage.size });
  lines.setRegions(regions, regionIndexAt);
  lines.setPolitics(realmByRegion);
  scene.add(lines.group);
  // ---------- 点景：山上的树（山河境的树位）、平原湿润处的村舍 ----------
  // 中、高画质另有一层立体的（towns3d.js createScatter）：远处仍画点景小图（几万处画成点最省），推近到小图屏上宽过二十二像素就换立体的，
  // 窄过十八像素换回小图，其间照上一帧（towns3d.js SCATTER_PX）。每处按舆图的钟换：小图淡出、立体的以抖点淡入，约三分之一秒换完（小图那层的 aOut 由它写）
  const SCATTER_K = { pine: 0.8, dot: 0.85, jia: 0.9, grove: 0.9, willow: 0.9, hamlet: 1, hamletB: 1 };   // 点景小图大小 → 模型比例（树的小图四边留白多，立体的缩一点才一般大）
  for (const kd of SCATTER_KINDS) if (!(kd in SCATTER_K)) SCATTER_K[kd] = 1;     // 日本、朝鲜、大越、南洋的村舍与原样一般大
  const SCATTER_OF = { [SPRITE.pine]: 'pine', [SPRITE.dot]: 'dot', [SPRITE.jia]: 'jia', [SPRITE.grove]: 'grove', [SPRITE.willow]: 'willow', [SPRITE.hamlet]: 'hamlet', [SPRITE.hamletB]: 'hamletB' };
  const scatter = q.trees && q.tier !== 'low' ? createScatter({
    uRelief: uniforms.uRelief, uPx: uniforms.uPx, uCam: uniforms.uCam, uFogNear: uniforms.uFogNear, uFogFar: uniforms.uFogFar,
    uFogColor: uniforms.uFogColor, uLookT: uniforms.uLookT
  }, SCATTER_K) : null;
  if (scatter) scene.add(scatter.group);
  const spriteUniforms = {
    uRelief: uniforms.uRelief, uPx: uniforms.uPx, uHalfView: uniforms.uHalfView, uCam: uniforms.uCam,
    uFogNear: uniforms.uFogNear, uFogFar: uniforms.uFogFar, uFogColor: uniforms.uFogColor,
    uDpr: { value: stage.size.dpr || 1 }, uFadePx: { value: new THREE.Vector2(7, 12) }, uMaxPx: { value: 34 }, uAtlas: { value: atlas() }
  };
  let trees = null;                           // 点景远看都小过数像素、淡尽了，整层不画
  let treeItems = [];                         // 林木（开局按地形定死）
  // 村舍候选：[x, 高, y, 大小, 样子, 门槛]。门槛小于所在府州的疏密（settle[i].village，原样为 1）才画，见 villagesNow
  const villageCands = [];
  const VILLAGE_MAX = 1.6;
  let vs = 977;
  const vrnd = () => ((vs = (vs * 1664525 + 1013904223) >>> 0) / 4294967296);
  let drawnSettlement = null;
  let settle = null;                          // 聚落等第（府州下标对齐 regions），setSettlements 给
  let footprints = [];                        // 立体城郭的占地 [x0, z0, x1, z1]：林木、村舍落在里头的不画（buildCities 给）
  if (q.trees) {
    let s = 41;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const forested = (x, y) => {
      const i = Math.max(0, Math.min(W - 1, Math.round(x))) + Math.max(0, Math.min(H - 1, Math.round(y))) * W;
      return d.relief[i] > 0.12 && d.height[i] < 0.6;
    };
    const KIND = [SPRITE.pine, SPRITE.dot, SPRITE.jia, SPRITE.grove];
    const items = d.env.trees.filter((t) => massifAt(t[0], t[1]) > 0.08 && forested(t[0], t[1]))
      .map((t) => [t[0], heightAt(t[0], t[1]), t[1], 1.5 * t[2] * (0.75 + 0.5 * rnd()), KIND[t[3] % 4]]);
    // 村舍：湿润低平处（北纬 20～40 度、海拔三四百米以下、不在水上）按网格抖动散布；
    // 成片聚落（低频噪声）与傍水处密，别处稀，免得撒成均匀的一层；近水处间以柳
    const landAt = landSampler(d.water), wetAt = waterSampler(d.water);
    const cluster = (x, y) => { const v = Math.sin(x * 0.031 + 1.7) * Math.sin(y * 0.027 + 0.4) + Math.sin(x * 0.011 - y * 0.013 + 2.2) * 0.6; return Math.max(0, Math.min(1, (v + 0.4) / 1.4)); };
    for (let y = 3; y < H; y += 5) {
      const lat = 67 - y / 20;
      if (lat < 20 || lat > 40.5) continue;
      for (let x = 3; x < W; x += 5) {
        const px = x + (rnd() - 0.5) * 4.5, py = y + (rnd() - 0.5) * 4.5;
        if (landAt(px, py) < 0.5 || wetAt(px, py) || heightAt(px, py) > 0.06 || massifAt(px, py) > 0.05) continue;
        const byRiver = lines.nearRiver(px, py);
        // 疏密随府州户口密度乘一个数（至多 VILLAGE_MAX）：这里把至多那么多倍的候选都留下，画哪些由 villagesNow 挑。
        // 原本就有的那些照旧取主随机数（后面林木的位置一点不变），多留的取另一路随机数
        const accept = 0.02 + 0.22 * cluster(px, py) ** 2 + (byRiver ? 0.22 : 0);
        const roll = rnd();
        if (roll > accept * VILLAGE_MAX) continue;
        const pick = roll <= accept ? rnd : vrnd;
        const nearWater = byRiver || wetAt(px + 2, py) || wetAt(px - 2, py) || wetAt(px, py + 2) || wetAt(px, py - 2);
        villageCands.push([px, heightAt(px, py), py, 1.5 + pick() * 0.6, nearWater && pick() < 0.3 ? SPRITE.willow : SPRITE.hamlet, roll / accept]);
      }
    }
    // 林：沙盘上一丛丛的树——丘陵山坡与湿润处成片（江南、西南、关东密，中原、塞外稀），树线以上、水上不长。
    // 成片与否看一张低频值噪声；格距二点六像素，各点抖开
    const lattice = Float32Array.from({ length: 66 * 50 }, rnd);
    const vnoise = (x, y) => {
      const gx = x / 34, gy = y / 34, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
      const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), at = (i, j) => lattice[(j % 50) * 66 + (i % 66)];
      return (at(x0, y0) * (1 - u) + at(x0 + 1, y0) * u) * (1 - v) + (at(x0, y0 + 1) * (1 - u) + at(x0 + 1, y0 + 1) * u) * v;
    };
    const wetOf = (x, y) => {
      const lat = 67 - y / 20, lon = 55 + x / 20;
      if (lat < 21 || lat > 54 || lon < 97) return 0;
      if (lat < 33.5) return 1;
      if (lon > 117 && lat > 39) return 0.85;
      if (lat < 37) return 0.55;
      return lon > 108 ? 0.28 : 0.08;
    };
    // 丘陵上看大片（格三十四像素的噪声），平地上只在小丛处（格约十像素）
    const ramp01 = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a)));
    const FOREST = [SPRITE.grove, SPRITE.dot, SPRITE.pine, SPRITE.jia];
    for (let gy = 2; gy < H - 2; gy += 2.1) {
      for (let gx = 2; gx < W - 2; gx += 2.1) {
        const px = gx + (rnd() - 0.5) * 2, py = gy + (rnd() - 0.5) * 2;
        const wet = wetOf(px, py);
        if (!wet) continue;
        const i = Math.round(px) + Math.round(py) * W;
        const h = d.height[i];
        if (h > 0.5) continue;
        const hilly = ramp01(d.massif[i], 0.03, 0.16);
        const k = wet * Math.max(hilly * ramp01(vnoise(px, py), 0.4, 0.6), (1 - hilly) * ramp01(vnoise(px * 3.4 + 911, py * 3.4 + 377), 0.72, 0.84) * 0.9);
        if (rnd() > k || landAt(px, py) < 0.5 || wetAt(px, py)) continue;
        const kind = h > 0.25 || (py < 520 && rnd() < 0.6) ? SPRITE.pine : FOREST[Math.floor(rnd() * 4)];
        items.push([px, heightAt(px, py), py, (hilly > 0.5 ? 1.25 : 1.05) + rnd() * 0.5, kind]);
      }
    }
    treeItems = items;
    buildTrees();
  }
  // 村舍：疏密照所在府州（settle[i].village）；人烟稠处一部分换成大村（庄）。末一位记所在府州的地域（立体的那层按它换当地的村舍）
  function villagesNow() {
    const out = [];
    for (const c of villageCands) {
      let f = 1, culture = null;
      if (settle) {
        const i = regionIndexAt(c[0], c[2]), st = i >= 0 ? settle[i] : null;
        if (st && st.village != null) f = st.village;
        if (st) culture = st.culture || null;
      }
      if (c[5] >= f) continue;
      out.push([c[0], c[1], c[2], c[3], c[4] === SPRITE.hamlet && f > 1.05 && c[5] < (f - 1.05) * 1.2 ? SPRITE.hamletB : c[4], culture]);
    }
    return out;
  }
  // 落在立体城郭占地里的点景去掉（树、村舍不从城里的屋顶上冒出来）。占地按八个世界像素一格分好再查
  function outsideTowns(list) {
    if (!footprints.length) return list;
    const G = 8, grid = new Map();
    for (const f of footprints) {
      for (let gx = Math.floor(f[0] / G); gx <= Math.floor(f[2] / G); gx++) {
        for (let gz = Math.floor(f[1] / G); gz <= Math.floor(f[3] / G); gz++) { const k = gx * 4096 + gz; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(f); }
      }
    }
    return list.filter((t) => { const fs = grid.get(Math.floor(t[0] / G) * 4096 + Math.floor(t[2] / G)); return !fs || !fs.some((f) => t[0] > f[0] && t[0] < f[2] && t[2] > f[1] && t[2] < f[3]); });
  }
  function buildTrees() {
    if (!q.trees) return;
    if (trees) { scene.remove(trees); trees.geometry.dispose(); trees.material.dispose(); trees = null; }
    // 由北往南排（镜头多朝北看，远的先画、近的压上去）
    const all = outsideTowns(treeItems.concat(villagesNow())).sort((a, b) => a[2] - b[2]);
    // 小图那层：日本、朝鲜、大越、南洋诸处的村舍远看也换当地的小图（sprites.js localSprite），树与柳照旧
    trees = spriteLayer(all.map((t) => (t[5] ? [t[0], t[1], t[2], t[3], localSprite(SCATTER_OF[t[4]], t[5], t[4])] : t)), spriteUniforms);
    scene.add(trees);
    if (!scatter) return;
    // 立体的那层：同一批位置（si 记着是小图那层第几个，换立体时它按钟写那个小图淡出几成）。树随手转个向；村舍大体坐北朝南，只偏一点，
    // 日本、朝鲜、大越、南洋诸处换当地的村舍（localKind）
    const list = [];
    all.forEach(([x, h, y, size, t, culture], si) => {
      const base = SCATTER_OF[t];
      if (!base) return;
      const r = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
      list.push({ kind: localKind(base, culture), x, z: y, h, size, si, yaw: base.startsWith('hamlet') ? (r - 0.5) * 0.7 : r * Math.PI * 2 });
    });
    scatter.set(list, trees.geometry.getAttribute('aOut'));
  }

  // ---------- 聚落：府州治所的城郭（按繁华分档，见 model/settlement.js）、市镇、港、营造地标；近看才显 ----------
  // 中、高画质画立体城郭与营造地标（towns3d.js，照 CK3 地图上的领地模型与特殊建筑）；低画质照旧画点景小图。
  // 没给分档时（舆图台、开局读数之前）：京城，要府大一号，其余小一号（立体的画府城、小城）
  const cityUniforms = { ...spriteUniforms, uFadePx: { value: new THREE.Vector2(9, 15) }, uMaxPx: { value: 72 } };
  // 立体城郭占地宽在屏上窄过十二像素收掉、宽过十五像素显出（其间照上一帧；显出、收掉约三分之一秒淡完，见 towns3d.js createTowns）
  const towns = q.tier === 'low' ? null : createTowns({
    uRelief: uniforms.uRelief, uPx: uniforms.uPx, uCam: uniforms.uCam, uFogNear: uniforms.uFogNear, uFogFar: uniforms.uFogFar,
    uFogColor: uniforms.uFogColor, uLookT: uniforms.uLookT, uFadePx: { value: new THREE.Vector2(12, 15) }
  });
  if (towns) scene.add(towns.group);
  // 营造地标（settle[i].landmarks 里的样子 → 图，低画质用；立体的见 towns3d.js LANDMARK_MODEL）；半损的画一小片残垣（借残城那张，画小）
  const LANDMARK_SPRITE = {
    academy: SPRITE.academy, granary: SPRITE.granary, waterworks: SPRITE.waterworks, workshop: SPRITE.workshop, fort: SPRITE.fort, beacon: SPRITE.beacon,
    temple: SPRITE.temple, shrine: SPRITE.shrine, church: SPRITE.shrine, relay: SPRITE.relay, yamen: SPRITE.yamen, bridge: SPRITE.bridge, scaffold: SPRITE.scaffold,
    ruin: SPRITE.ruin, port: SPRITE.port
  };
  const LANDMARK_SIZE = { fort: 3.1, scaffold: 2.6, ruin: 2.5, port: 3.0 };    // 其余 2.8
  const wetOf = waterSampler(d.water);
  const spotMemo = new Map();                 // 府州下标 → 市镇、港、河埠的落点（算一回留着；档变了只换显不显）
  const ringMemo = new Map();                 // 「府州下标|城郭大小」→ 地标的落点
  let cities = null;
  // 治所画哪一样：点景小图（低画质）见 sprites.js seatSpriteOf，立体城郭见 towns3d.js seatKind（城郭四档各两种街巷，按府州下标单双取）。
  // 京城那一套只给繁华到大府以上的城郭之都；草原上的汗庭画牙帐、山寨之地画大寨；日本、朝鲜、大越、南洋、西洋据点照当地的样子，残城也是
  const seatSprite = (i, k) => seatSpriteOf(settle && settle[i], k);
  const seatModel = (i, k) => seatKind(settle && settle[i], k, i % 2);
  const TOWN_SCALE = 0.85;                    // 模型比例：江南府州挨得紧，再大城与城就碰上了
  const KIND_SCALE = { yurtS: 1.5, yurtL: 1.35, stockS: 1.2, stockL: 1.1 };   // 帐、寨本身小，放大些与城郭相当（一处牧地、一处土司也是一方之治）
  const LANDMARK_SCALE = 1.3;                 // 营造地标：模型本身比城郭小一圈，摆出来放大些（镜头最近时五十来像素宽，与先前点景小图相当，看得出是什么）
  // 落脚处的地面高：占地四角与正中取最高（坡地上城不陷进山里，低的那边墙往下伸）
  function groundOf(x, z, hw) {
    let h = heightAt(x, z);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) h = Math.max(h, heightAt(x + sx * hw * 0.7, z + sz * hw * 0.7));
    return h;
  }
  // 治所的城郭挪到 (x, y)（南沿正中）、半宽 hw、进深 D 行不行：南沿正中与城心落在本府州里，四角、正中都在陆上、不在河湖海里，
  // 也不压着本府州的市镇、港（四角可以伸进邻府，邻府的城郭 fitSeats 自会让开）。
  // upright 是低画质的治所小图（竖在地上，往北那半截在半空）：只看下沿正中落在本府州里、下沿三点在陆上不在水上，也不压市镇、港
  function seatFree(i, x, y, hw, D, upright = false) {
    if (regionIndexAt(x, y) !== i || (!upright && regionIndexAt(x, y - D / 2) !== i)) return false;
    const pts = upright ? [[x, y], [x - hw, y], [x + hw, y]] : [[x, y], [x - hw, y], [x + hw, y], [x - hw, y - D], [x + hw, y - D], [x, y - D / 2]];
    for (const [px, py] of pts) if (landOf(px, py) < 0.5 || wetOf(px, py)) return false;
    const st = settle && settle[i];
    if (!st || (!st.markets && !st.port)) return true;
    const sp = spotsOf(i), spots = sp.markets.slice(0, st.markets).concat(st.port && sp.port ? [sp.port] : []);
    return spots.every(([mx, my]) => mx + 1.3 < x - hw || mx - 1.3 > x + hw || my + 1.3 < y - D || my - 1.3 > y);
  }
  // 治所挨得太近、彼此叠着的，后摆的缩、挪着让开（towns3d.js fitSeats）：京城、要府先摆，城郭先于寨、帐。寻常府州实在摆不下的不画（府州名、军旗照旧）
  let seatsFitted = [];
  const rankOf = (i, k) => k * 2 + (/^(yurt|stock)/.test(seatModel(i, k)) ? 0 : 1);
  function noteFitted(list, at) {
    seatsFitted = [];
    at.forEach((a, j) => {
      if (a.f < 1 || a.x !== list[j].x || a.y !== list[j].y) seatsFitted.push({ i: j, name: regions[j].name, dx: +(a.x - list[j].x).toFixed(2), dy: +(a.y - list[j].y).toFixed(2), f: a.f });
    });
  }
  // 各府州治所的立体城郭照原样（让开之前）：哪一样、多大、治所在哪。dims 给模型的占地：中、高画质 townModel（要画），低画质 townFoot（只量不搭）
  function townSeats(caps, seats, dims) {
    return regions.map((r, i) => {
      const k = caps.has(i) ? 2 : seats.has(i) ? 1 : 0;
      const kind = seatModel(i, k), capital = kind === 'capital' || kind.endsWith('Cap'), mdl = dims(kind);
      const s = TOWN_SCALE * (KIND_SCALE[kind] || 1) * (k >= 1 && !capital ? 1.08 : 1);
      return { kind, mdl, s, x: r.center[0], y: r.center[1], hw: mdl.hw * s, depth: (mdl.north + mdl.south) * s, rank: rankOf(i, k) };
    });
  }
  const fitTowns = (list) => fitSeats(list, (j, x, y, f) => seatFree(j, x, y, list[j].hw * f, list[j].depth * f));
  // 各府州治所的立体城郭：哪一样、多大、南沿落在哪。回每府州 { kind, mdl（模型）, s（比例，0 为不画）, x, y }
  function seatTowns(caps, seats) {
    const list = townSeats(caps, seats, townModel), at = fitTowns(list);
    noteFitted(list, at);
    return list.map((t, j) => ({ kind: t.kind, mdl: t.mdl, s: t.s * at[j].f, x: at[j].x, y: at[j].y }));
  }
  // 低画质的治所小图：哪一格、多大、下沿落在哪，同样让开。占地取小图里画着东西的那一块（宽约八成、高约四分之三）。
  // 画哪几座照立体城郭那一档定，两档画质画出来的城是同一批：立体摆不下、不画的寻常府州（台湾北线尾），小图也不画——小图竖着、只看下沿，
  // 立体放不下的地方它往往放得下；立体画了的，小图摆不下也缩到最小摆着。回每府州 { sprite（图集格号）, size（世界尺寸，0 为不画）, x, y }
  const SPRITE_FOOT = { hw: 0.4, depth: 0.75 };
  function seatSprites(caps, seats) {
    const drawn = fitTowns(townSeats(caps, seats, townFoot)).map((a) => a.f > 0);
    const list = regions.map((r, i) => {
      const k = caps.has(i) ? 2 : seats.has(i) ? 1 : 0;
      const [sprite, size] = seatSprite(i, k);
      return { sprite, size, x: r.center[0], y: r.center[1], hw: size * SPRITE_FOOT.hw, depth: size * SPRITE_FOOT.depth, rank: rankOf(i, k), draw: drawn[i] };
    });
    const at = fitSeats(list, (j, x, y, f) => seatFree(j, x, y, list[j].hw * f, list[j].depth * f, true));
    noteFitted(list, at);
    return list.map((t, j) => ({ sprite: t.sprite, size: t.size * at[j].f, x: at[j].x, y: at[j].y }));
  }
  function buildCities() {
    if (cities) { scene.remove(cities); cities.geometry.dispose(); cities.material.dispose(); cities = null; }
    if (!regions.length) { if (towns) towns.set([]); footprints = []; seatsFitted = []; return; }
    const caps = labels.capitals, seats = labels.important;
    const items = [], solid = [], foot = [];
    const fit = towns ? seatTowns(caps, seats) : seatSprites(caps, seats);
    regions.forEach((r, i) => {
      let seat;
      if (towns) {
        // 立体城郭往北挪，南沿落在治所那一点：府州名、军旗都在治所下方，不压着城（挨得太近让开过的，南沿落在让开那一处）
        const { kind, mdl, s, x: tx, y: ty } = fit[i], zc = ty - mdl.south * s;
        if (s > 0) {
          solid.push({ kind, x: tx, z: zc, h: groundOf(tx, zc, mdl.hw * s), yaw: 0, scale: s });
          foot.push([tx - mdl.hw * s - 0.5, zc - mdl.north * s - 0.5, tx + mdl.hw * s + 0.5, ty + 0.5]);
        }
        seat = { hw: mdl.hw * s, depth: (mdl.north + mdl.south) * s, at: [tx, ty] };
      } else {
        // 治所小图下沿落在治所（让开过的落在让开那一处）
        const { sprite, size, x: tx, y: ty } = fit[i];
        if (size > 0) items.push([tx, heightAt(tx, ty), ty, size, sprite]);
        seat = { size, at: [tx, ty] };
      }
      const st = settle && settle[i];
      const marks = (st && st.landmarks) || [];
      if (!st || (!st.markets && !st.port && !marks.length)) return;
      const sp = spotsOf(i);
      // 市镇、港、地标跟着城郭的地域换样子（日本的町与湊、朝鲜的场市、西洋据点的广场与教堂……，见 towns3d.js localKind）
      const culture = st.culture;
      sp.markets.slice(0, st.markets).forEach(([mx, my], j) => {
        if (!towns) { items.push([mx, heightAt(mx, my), my, 2.5, localSprite('market', culture)]); return; }
        solid.push({ kind: localKind('market', culture), x: mx, z: my, h: groundOf(mx, my, 1.1), yaw: ((i + j) % 4) * Math.PI / 2, scale: TOWN_SCALE });
        foot.push([mx - 1.3, my - 1.3, mx + 1.3, my + 1.3]);
      });
      // 港：近海设在海岸（栈桥朝海）；不近海而真建了港（漕运码头、渡口）设在河边；近处连河也没有，就摆在治所旁
      const portAt = st.port ? sp.port || (st.portBuilt ? sp.wharf : null) : null;
      if (portAt && towns) {
        const sea = portAt === sp.port, dir = sea ? sp.portDir : [0, 1];
        solid.push({ kind: localKind(sea ? 'port' : 'wharf', culture), x: portAt[0] + dir[0] * (sea ? 0.45 : 0), z: portAt[1] + dir[1] * (sea ? 0.45 : 0), h: heightAt(portAt[0], portAt[1]), yaw: sea ? Math.atan2(dir[0], dir[1]) : (i % 4) * Math.PI / 2, scale: TOWN_SCALE });
        foot.push([portAt[0] - 1.1, portAt[1] - 1.1, portAt[0] + 1.1, portAt[1] + 1.1]);
      } else if (portAt) items.push([portAt[0], heightAt(portAt[0], portAt[1]), portAt[1], 3.0, localSprite('port', culture)]);
      const ringed = st.portBuilt && !portAt ? ['port', ...marks] : marks;
      const ring = ringed.length ? ringOf(i, seat) : [];
      ringed.forEach((kk, j) => {
        const at = ring[j];
        if (!at) return;
        if (towns) {
          // 立体地标坐北朝南不转（河埠按府州转个向）；占地记下，林木、村舍不从里头冒出来
          const base = LANDMARK_MODEL[kk];
          if (!base) return;
          const kind = localKind(base, culture), wharf = base === 'wharf', mdl = townModel(kind), s = wharf ? TOWN_SCALE : LANDMARK_SCALE, yaw = wharf ? (i % 4) * Math.PI / 2 : 0;
          solid.push({ kind, x: at[0], z: at[1], h: groundOf(at[0], at[1], mdl.hw * s), yaw, scale: s });
          const e = Math.max(mdl.hw, mdl.north, mdl.south) * s;
          foot.push(yaw ? [at[0] - e, at[1] - e, at[0] + e, at[1] + e] : [at[0] - mdl.hw * s, at[1] - mdl.north * s, at[0] + mdl.hw * s, at[1] + mdl.south * s]);
          return;
        }
        if (LANDMARK_SPRITE[kk] != null) items.push([at[0], heightAt(at[0], at[1]), at[1], LANDMARK_SIZE[kk] || 2.8, localSprite(kk, culture, LANDMARK_SPRITE[kk])]);
      });
    });
    footprints = foot;
    if (towns) towns.set(solid);
    if (!items.length) return;
    items.sort((a, b) => a[2] - b[2]);
    cities = spriteLayer(items, cityUniforms);
    cities.renderOrder = 21;
    scene.add(cities);
  }
  // 市镇落在本府州里傍河、低平处（离治所四个世界像素以外，彼此也隔开；傍河处找不够再找别处）；
  // 港落在离治所最近的海岸（九个世界像素以内，没有就不设）。按府州下标定随机数，每回落点一样
  function spotsOf(i) {
    if (spotMemo.has(i)) return spotMemo.get(i);
    const r = regions[i];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const ring of r.rings || [r.poly]) for (const [x, y] of ring) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    let seed = (7919 + i * 104729) >>> 0;
    const rr = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const [cx, cy] = r.center;
    const flat = (x, y) => regionIndexAt(x, y) === i && landOf(x, y) >= 0.5 && !wetOf(x, y) && heightAt(x, y) < 0.08;
    // 立体城郭占着治所往北一大片（照这一处可能长到的最大一样留空：京城或都会）
    let away = (x, y) => Math.hypot(x - cx, y - cy) >= 4;
    if (towns) {
      const big = townModel(labels.capitals.has(i) ? 'capital' : 'metro0'), ex = [cx - big.hw - 1.6, cy - big.north - big.south - 1.6, cx + big.hw + 1.6, cy + 1.8];
      away = (x, y) => !(x > ex[0] && x < ex[2] && y > ex[1] && y < ex[3]);
    }
    const markets = [];
    for (const needRiver of [true, false]) {
      for (let t = 0; t < 120 && markets.length < 3; t++) {
        const x = x0 + rr() * (x1 - x0), y = y0 + rr() * (y1 - y0);
        if (!flat(x, y) || !away(x, y) || markets.some(([mx, my]) => Math.hypot(mx - x, my - y) < 4)) continue;
        if (needRiver && !lines.nearRiver(x, y)) continue;
        markets.push([x, y]);
      }
    }
    let port = null, portDir = null, best = Infinity;
    for (let a = 0; a < 24; a++) {
      const dx = Math.cos(a * Math.PI / 12), dy = Math.sin(a * Math.PI / 12);
      for (let dd = 0.5; dd <= 9; dd += 0.5) {
        if (landOf(cx + dx * dd, cy + dy * dd) >= 0.5) continue;
        if (dd < best) { best = dd; port = [cx + dx * (dd - 0.7), cy + dy * (dd - 0.7)]; portDir = [dx, dy]; }
        break;
      }
    }
    // 河埠（不近海而建了港时用）：治所近处本府州里的河边，由近及远找
    let wharf = null;
    for (let dd = 2.5; dd <= 9 && !wharf; dd += 1.5) {
      for (let a = 0; a < 16; a++) {
        const x = cx + Math.cos(a * Math.PI / 8) * dd, y = cy + Math.sin(a * Math.PI / 8) * dd;
        if (regionIndexAt(x, y) === i && landOf(x, y) >= 0.5 && lines.nearRiver(x, y)) { wharf = [x, y]; break; }
      }
    }
    const out = { markets, port, portDir, wharf };
    spotMemo.set(i, out);
    return out;
  }
  // 营造地标的落点：绕治所摆开，离城郭半宽一截。先西、东两侧（略偏北，让开治所下方——府州名压着城郭时挪到城郭下方，竖写的挪到右边），
  // 再往外的西、东，再西北、东北（半藏在城后），再西南、东南，更外的西、东，正南最后。要落在本府州的陆上、不在水上，
  // 与市镇、港、河埠、彼此都隔开；落不下的跳过。落点只看府州与城郭大小，同一处地标回回落在同一处
  // 立体城郭（seat 给 { hw 半宽, depth 南北进深 }，城在治所以北）：先城的东西两侧靠南、靠北，再往外，再西南、东南，城北最后
  const RING_SLOTS = [[0, Math.PI + 0.17], [0, -0.17], [2.8, Math.PI + 0.1], [2.8, -0.1], [0.6, Math.PI + 0.85], [0.6, -0.85],
    [1.5, Math.PI - 0.6], [1.5, 0.6], [5.6, Math.PI], [5.6, 0], [2.2, Math.PI / 2]];
  const ringSlots = (seat) => {
    if (seat.hw != null) {
      const { hw, depth: D } = seat;
      return [[-(hw + 2.2), -0.3 * D], [hw + 2.2, -0.3 * D], [-(hw + 2.2), -0.75 * D], [hw + 2.2, -0.75 * D], [-(hw + 5.6), -0.4 * D], [hw + 5.6, -0.4 * D],
        [-(hw + 2.0), 2.1], [hw + 2.0, 2.1], [0, -(D + 2.3)]];
    }
    const R = seat.size / 2 + 1.5;
    return RING_SLOTS.map(([dr, a]) => [Math.cos(a) * (R + dr), Math.sin(a) * (R + dr)]);
  };
  // seat：立体城郭 { hw, depth, at }，低画质的治所小图 { size, at }；at 是城南沿（小图下沿）正中，挨得太近让开过的，地标绕着让开以后的城摆
  function ringOf(i, seat) {
    const solid = seat.hw != null, [cx, cy] = seat.at;
    const key = `${i}|${solid ? `${seat.hw.toFixed(2)}|${seat.depth.toFixed(2)}` : seat.size.toFixed(2)}|${cx.toFixed(2)}|${cy.toFixed(2)}`;
    if (ringMemo.has(key)) return ringMemo.get(key);
    const sp = spotsOf(i);
    const taken = [...sp.markets, sp.port, sp.wharf].filter(Boolean);
    const out = [], gap = solid ? 3.2 : 2.8;   // 立体地标摆出来比点景小图宽，彼此多隔一点
    for (const [dx, dy] of ringSlots(seat)) {
      if (out.length >= 7) break;
      const x = cx + dx, y = cy + dy;
      if (regionIndexAt(x, y) !== i || landOf(x, y) < 0.5 || wetOf(x, y)) continue;
      if (taken.concat(out).some(([tx, ty]) => Math.hypot(tx - x, ty - y) < gap)) continue;
      out.push([x, y]);
    }
    ringMemo.set(key, out);
    return out;
  }

  // ---------- 题名（写在地面上，见 labels.js） ----------
  const labels = createLabels({ shared: uniforms, landAt: landOf, heightAt: groundAt });
  scene.add(labels.group);
  const labelData = () => ({ regions, realms: realmList, circuits, realmByRegion, circuitOf, ids });
  labels.setData(labelData());
  buildCities();
  if (towns) buildTrees();                    // 林木、村舍先于城郭撒下，城郭占地定了再筛一回
  const tmp = new THREE.Vector3();

  // ---------- 层级：随镜头远近定设色浓淡、按势力还是省道设色、起伏倍率；跨档时通知 ----------
  let reliefBase = RELIEF;                    // 入图时由 0 升到 RELIEF（转场改的是它）；实际起伏再乘远近倍率
  let tier = null;
  const tierHooks = new Set();
  function applyZoom(dist, silent = false) {
    uniforms.uFill.value = fillAt(dist);
    uniforms.uTierMid.value = circuitAt(dist);
    uniforms.uRelief.value = reliefBase * reliefAt(dist);
    const t = tierAt(dist);
    if (t !== tier && !silent) { tier = t; for (const fn of tierHooks) fn(t); }
  }
  applyZoom(camera.position.distanceTo(controls.target) || 1500);

  let currentLook = LOOK_QINGLV;
  // 设色：烘好的两套之间按比例插（入图、起身时由旧转新）；别的设色（少用）重烘今设色那张
  function lookT(look) {
    if (look === bakedFresh) return 1;
    if (look === LOOK_QINGLV_AGED) return 0;
    const m = look.mix;
    if (m && m[0] === LOOK_QINGLV_AGED && m[1] === bakedFresh) return m[2];
    if (m && m[1] === LOOK_QINGLV_AGED && m[0] === bakedFresh) return 1 - m[2];
    return null;
  }
  function setLook(look) {
    currentLook = look;
    let t = lookT(look);
    if (t == null) { bakedFresh = look; painter.bakeFresh(look); t = 1; }
    uniforms.uLookT.value = t;
    for (const k of LOOK_COLORS) {
      const c = look[k.key];
      if (c) uniforms[k.u].value.set(...(typeof c === 'string' ? hexRgb(c) : c).map((v) => v / 255));
    }
    if (look.amp) uniforms.uAmp.value.set(...look.amp);
    if (look.band) uniforms.uBand.value.set(...look.band);
    if (look.shade) uniforms.uShade.value.set(...look.shade);
  }
  setLook(LOOK_QINGLV);

  function spherical(p) {
    return [p.target[0] + p.dist * Math.sin(p.polar) * Math.sin(p.az), p.dist * Math.cos(p.polar), p.target[2] + p.dist * Math.sin(p.polar) * Math.cos(p.az)];
  }
  function setPose(p) {
    const def = typeof p === 'string' ? VIEWS[p] : p;
    controls.target.set(...def.target);
    camera.position.set(...spherical(def));
    camera.lookAt(...def.target);
  }
  function pose() {
    const off = new THREE.Vector3().subVectors(camera.position, controls.target);
    const dist = off.length();
    return { target: controls.target.toArray(), dist, polar: Math.acos(Math.min(1, off.y / dist)), az: Math.atan2(off.x, off.z) };
  }
  setPose(view);

  // ---------- 悬停与点选 ----------
  const ray = new THREE.Raycaster();
  const mouse = new THREE.Vector2(-9, -9);
  let interactive = false, hoverCb = null, active = false;
  const onMove = (ev) => {
    const rect = stage.canvas.getBoundingClientRect();
    mouse.set((ev.clientX - rect.left) / rect.width * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
  };
  const onLeave = () => mouse.set(-9, -9);
  stage.canvas.addEventListener('pointermove', onMove);
  stage.canvas.addEventListener('pointerleave', onLeave);
  function pickAt(m) {
    if (m.x < -2) return -1;
    ray.setFromCamera(m, camera);
    const o = ray.ray.origin, dir = ray.ray.direction;
    let y = 0, p = null;
    for (let it = 0; it < 3; it++) {
      const t = (y - o.y) / dir.y;
      if (!(t > 0)) return -1;
      p = o.clone().addScaledVector(dir, t);
      y = heightAt(p.x, p.z) * uniforms.uRelief.value;
    }
    const ix = Math.floor(p.x * 2), iy = Math.floor(p.z * 2);
    if (ix < 0 || iy < 0 || ix >= ids.width || iy >= ids.height) return -1;
    return ids.data[iy * ids.width + ix] || -1;
  }

  // ---------- 案上那幅绢图：同一画法正俯视渲一张，题上势力名 ----------
  // extent：画世界里的哪一块（默认案上那幅的范围），宽高比须与 width/height 一致。
  // 离屏渲一帧读回成 canvas（四倍多重采样再解出；读回的行自下而上，翻正）
  // 复用离屏 blit 网格与着色器（方志小景、案上绢图每次 shoot 不再重编一遍着色器）
  let shootBlit = null;
  function getShootBlit() {
    if (!shootBlit) {
      const geo = new THREE.PlaneGeometry(2, 2);
      const mat = new THREE.ShaderMaterial({
        uniforms: { t: { value: null } }, depthTest: false,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: 'uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = texture2D(t, vUv); }'
      });
      const blitScene = new THREE.Scene();
      blitScene.add(new THREE.Mesh(geo, mat));
      shootBlit = { scene: blitScene, geo, mat, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
    }
    return shootBlit;
  }
  function shoot(width, height) {
    const rt = new THREE.WebGLRenderTarget(width, height, { samples: 4 });
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
    const resolve = new THREE.WebGLRenderTarget(width, height);
    renderer.setRenderTarget(resolve);
    const b = getShootBlit();
    b.mat.uniforms.t.value = rt.texture;
    renderer.render(b.scene, b.cam);
    b.mat.uniforms.t.value = null;
    const px = new Uint8Array(width * height * 4);
    renderer.readRenderTargetPixels(resolve, 0, 0, width, height, px);
    renderer.setRenderTarget(null);
    rt.dispose();
    resolve.dispose();
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const g = c.getContext('2d');
    const img = g.createImageData(width, height);
    for (let y = 0; y < height; y++) img.data.set(px.subarray((height - 1 - y) * width * 4, (height - y) * width * 4), y * width * 4);   // 读回的行是自下而上
    g.putImageData(img, 0, 0);
    return c;
  }

  // 势力名就用图上那一套（地面上弯写的字），俯身入图时字不跳
  async function renderSheet({ look, width = 2100, height = 1540, names = true, extent = SHEET_EXTENT } = {}) {
    if (names) await labels.ready;
    const saved = { pose: pose(), fov: camera.fov, aspect: camera.aspect, px: uniforms.uPx.value, look: currentLook, focus: uniforms.uFocus.value };
    if (look) setLook(look);
    uniforms.uFocus.value = 0;                    // 案上绢图不描辖区：俯身入图之后才浮出来
    if (desk) desk.visible = false;               // 绢图只要图心
    const fog = [uniforms.uFogNear.value, uniforms.uFogFar.value];
    uniforms.uFogNear.value = 1e6;                // 绢图正俯视，不要远雾
    uniforms.uFogFar.value = 2e6;
    camera.fov = 20;
    uniforms.uPx.value = height / (2 * Math.tan(THREE.MathUtils.degToRad(10)));   // 点叶、线宽按这张图的像素算大小
    lines.setViewport(width, height);
    lines.transient(false);
    const dpr = spriteUniforms.uDpr.value;
    spriteUniforms.uDpr.value = 1;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    setPose({ target: [extent.x0 + extent.w / 2, 0, extent.y0 + extent.h / 2], dist: (extent.h / 2) / Math.tan(THREE.MathUtils.degToRad(10)), polar: 0.0001, az: 0 });
    applyZoom(Math.max(2000, pose().dist), true);     // 案上那幅是天下档：整片设色、地势压平
    labels.group.visible = names;
    labels.update(Math.max(2000, pose().dist));
    const m = 40 * extent.w / width;                  // 画框以内（框线在边上二十二像素处）
    labels.setClip([extent.x0 + m, extent.y0 + m, extent.x0 + extent.w - m, extent.y0 + extent.h - m]);
    uniforms.uCam.value.copy(camera.position);
    lines.update(pose().dist * 1.6);
    uniforms.uZoom.value = 0;
    if (towns) towns.update(camera);              // 城郭按这一镜重挑
    if (scatter) scatter.update(camera);          // 林木、村舍的立体版也是
    const c = shoot(width, height);
    const g = c.getContext('2d');
    g.strokeStyle = 'rgba(40,24,14,0.7)';
    g.lineWidth = 3;
    g.strokeRect(22 * width / W, 22 * height / H, width - 44 * width / W, height - 44 * height / H);
    lines.setViewport(stage.size.w, stage.size.h);
    lines.transient(true);
    spriteUniforms.uDpr.value = dpr;
    camera.fov = saved.fov;
    camera.aspect = saved.aspect;
    camera.updateProjectionMatrix();
    setPose(saved.pose);
    applyZoom(saved.pose.dist, true);
    labels.group.visible = true;
    labels.setClip(null);
    uniforms.uPx.value = saved.px;
    uniforms.uFocus.value = saved.focus;
    [uniforms.uFogNear.value, uniforms.uFogFar.value] = fog;
    if (desk) desk.visible = true;
    setLook(saved.look);
    return c;
  }

  // 小景：从活舆图斜看一处，作方志、通志卷首的图（照 CK3、EU5 地块页卷首那幅画）。target 世界坐标 [x, y]；
  // outline 府州下标，描金（点选那一道）；题名照留。镜头、远近档、线宽、雾都借一下，渲完原样还回去，不惊动层级
  async function renderView({ width = 640, height = 280, target, dist = 420, polar = 0.86, az = 0, fov = 28, outline = [], names = true, look = null } = {}) {
    if (names) await labels.ready;
    const saved = { pose: pose(), fov: camera.fov, aspect: camera.aspect, px: uniforms.uPx.value, focus: uniforms.uFocus.value, hover: uniforms.uHover.value, sel: uniforms.uSelected.value, look: currentLook };
    if (look) setLook(look);
    const fog = [uniforms.uFogNear.value, uniforms.uFogFar.value];
    uniforms.uFocus.value = 0;
    uniforms.uHover.value = -1;
    uniforms.uSelected.value = -1;
    camera.fov = fov;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    uniforms.uPx.value = height / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)));
    const dpr = spriteUniforms.uDpr.value;
    spriteUniforms.uDpr.value = 1;
    lines.setViewport(width, height);
    lines.setHover([]);
    lines.setPicked(outline);
    setPose({ target: [target[0], 0, target[1]], dist, polar, az });
    applyZoom(dist, true);
    labels.group.visible = names;
    labels.update(dist);
    uniforms.uCam.value.copy(camera.position);
    uniforms.uFogNear.value = dist * 1.35;
    uniforms.uFogFar.value = dist * 3.6;
    const zoom = uniforms.uZoom.value;
    uniforms.uZoom.value = 1 - Math.min(1, Math.max(0, (dist - 700) / 700));
    lines.update(dist);
    if (towns) towns.update(camera);              // 城郭按这一镜重挑
    if (scatter) scatter.update(camera);          // 林木、村舍的立体版也是
    const c = shoot(width, height);
    uniforms.uZoom.value = zoom;
    lines.setViewport(stage.size.w, stage.size.h);
    lines.setPicked(pickedList);
    spriteUniforms.uDpr.value = dpr;
    camera.fov = saved.fov;
    camera.aspect = saved.aspect;
    camera.updateProjectionMatrix();
    setPose(saved.pose);
    applyZoom(saved.pose.dist, true);
    labels.group.visible = true;
    uniforms.uPx.value = saved.px;
    uniforms.uFocus.value = saved.focus;
    uniforms.uHover.value = saved.hover;
    uniforms.uSelected.value = saved.sel;
    [uniforms.uFogNear.value, uniforms.uFogFar.value] = fog;
    if (look) setLook(saved.look);
    return c;
  }

  let time = 0;
  const hooks = new Set();
  let hoverKey = '', pickKey = '';
  let pickedList = [];               // 点亮那几块（小景渲完还回去）
  const pickTier = () => (uniforms.uLayer.value > 0 ? 'pref' : tier);
  // 镜头推拉到某个距离（注视点不动，俯角由 steer 跟着远近走），约 0.8 秒
  let zoomTween = null;
  function zoomTo(to, ms = 800) {
    const from = camera.position.distanceTo(controls.target), t0 = performance.now();
    zoomTween = () => {
      const k = Math.min(1, (performance.now() - t0) / ms), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      offTmp.subVectors(camera.position, controls.target).setLength(from + (to - from) * e);
      camera.position.copy(controls.target).add(offTmp);
      if (k >= 1) zoomTween = null;
    };
  }
  // 隐藏缩放档（林木、城郭、村舍）初始 visible=false，首次推近才同步编着色器会卡一两百毫秒；建完后异步预编译，不改画面。
  // 返回受时间上限保护的 Promise，供进局/读档墨幕（loadWorld）在撤幕前一次性等齐，游玩首次推近零停顿。
  function precompile() {
    if (typeof renderer.compileAsync !== 'function') return Promise.resolve();
    try {
      const p = Promise.resolve(renderer.compileAsync(scene, camera)).catch(() => { /* 并行编译不可用时照旧按需编译 */ });
      return Promise.race([p, new Promise((r) => setTimeout(r, 4000))]);
    } catch (_e) { /* 同步预编译异常时照旧按需编译 */ return Promise.resolve(); }
  }
  const mapView = {
    name: 'map',
    scene, camera, controls, uniforms,
    get regions() { return regions; },
    get realms() { return realmList; },
    update(t, dt) {
      time += dt;
      uniforms.uTime.value = time;
      if (interactive) { controls.update(); steer(Math.min(dt, 0.05)); }
      uniforms.uCam.value.copy(camera.position);
      const dist = camera.position.distanceTo(controls.target);
      // 远雾：斜看时远处融进绢色（正俯视时各处离镜头差不多远，等于没有）
      uniforms.uFogNear.value = dist * 1.35;
      uniforms.uFogFar.value = dist * 3.6;
      uniforms.uZoom.value = 1 - Math.min(1, Math.max(0, (dist - 700) / 700));
      if (zoomTween) zoomTween(dist);
      applyZoom(dist);
      // 悬停随层级：天下档点亮整个势力、省道档整道、府州档本府州（看法设色时各档都按府州）
      const id = interactive ? pickAt(mouse) : -1;
      const g = id > 0 ? groupOf(id - 1, pickTier()) : null;
      const hk = g ? MODE[g.tier] + ':' + g.key : '';
      lines.update(dist, tier);
      if (trees) trees.visible = dist < 1100;
      if (towns) { towns.group.visible = dist < 1400; if (towns.group.visible) towns.update(camera, time); }   // 再远最大的京城也小过十一像素，整层不画；显出收掉、近看远看两份按舆图的钟换
      // 林木、村舍：再远点景小图都没长到该换立体的大小，整层不画；仍每帧挑（拉远时画着立体的那些小图要还原全显），小图、立体按舆图的钟换
      if (scatter) { scatter.group.visible = dist < 700; scatter.update(camera, time); }
      if (hk !== hoverKey) {
        hoverKey = hk;
        uniforms.uHover.value = g ? g.key : -1;
        uniforms.uHoverMode.value = g ? MODE[g.tier] : 0;
        lines.setHover(g && hk !== pickKey ? g.regions : []);
        hoverCb?.(g ? { index: id - 1, ...regions[id - 1], tier: g.tier, group: g } : null);
      }
      for (const fn of hooks) fn(time, camera, dt);
      labels.update(dist);
    },
    render(r, target) {
      r.setRenderTarget(target);
      r.render(scene, camera);
    },
    resize(w, h) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      uniforms.uPx.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      lines.setViewport(w, h);
      spriteUniforms.uDpr.value = stage.size.dpr || 1;
    },
    onFrame(fn) { hooks.add(fn); return () => hooks.delete(fn); },
    onHover(fn) { hoverCb = fn; },
    setInteractive(on) { interactive = on; controls.enabled = on; if (!on) mouse.set(-9, -9); },
    setActive(on) { active = on; if (labelLayer) labelLayer.style.visibility = on ? '' : 'hidden'; },
    get active() { return active; },
    setLook, setPose, pose, renderSheet, renderView,
    setPolitical(on) { uniforms.uPolitical.value = on ? 1 : 0; },
    // 点选：index 府州下标；tier 定点亮哪一级（不给即当前层级）
    select(index, at = pickTier()) {
      const g = index == null ? null : groupOf(index, at);
      pickKey = g ? MODE[g.tier] + ':' + g.key : '';
      uniforms.uSelected.value = g ? g.key : -1;
      uniforms.uSelMode.value = g ? MODE[g.tier] : 0;
      pickedList = g ? g.regions : [];
      lines.setPicked(pickedList);
      if (g && hoverKey === pickKey) lines.setHover([]);
      return g;
    },
    // 只描一下：窗里的列表指到哪一州，图上亮哪一州，不动镜头、不算选中；给 null 撤
    peek(index, at = 'pref') {
      // 指针刚从图上挪到窗里那一下，帧循环还记着图上的悬停，下一帧会把这里描的清掉：先把它了结
      if (hoverKey) { hoverKey = ''; hoverCb?.(null); }
      const g = index == null ? null : groupOf(index, at);
      lines.setHover(g && MODE[g.tier] + ':' + g.key !== pickKey ? g.regions : []);
      uniforms.uHover.value = g ? g.key : -1;
      uniforms.uHoverMode.value = g ? MODE[g.tier] : 0;
    },
    // 层级：当前档、跨档通知、飞到某档、某府州所在的那一级
    get tier() { return tier; },
    onTier(fn) { tierHooks.add(fn); return () => tierHooks.delete(fn); },
    flyTier(name) { if (TIERS[name]) zoomTo(TIERS[name].dist); },
    zoomTo,
    groupOf,
    realmColorOf(factionId) { const k = realmList.findIndex((r) => r.id === factionId); return k >= 0 ? realmColors[k] : null; },
    // 起伏（入图、起身时由转场升降）；实际起伏再乘远近倍率
    get relief() { return reliefBase; },
    set relief(v) { reliefBase = v; applyZoom(camera.position.distanceTo(controls.target), true); },
    // 看法设色：colors[府州下标] = '#rrggbb' 或空（不染）；浓淡由 uniforms.uLayer（0～1）定，给空数组就撤
    setLayer(colors) {
      layerData.fill(0);
      (colors || []).forEach((c, k) => {
        if (!c || k + 1 >= INFO_W) return;
        const [r, g, b] = hexRgb(c);
        layerData.set([r, g, b, 255], (k + 1) * 4);
      });
      layerTex.needsUpdate = true;
    },
    // 辖区视野：一组府州描金边、其余褪色（府州信息表 G 通道）。浓淡由 uniforms.uFocus（0～1）定，调用方按镜头渐变；给空就撤
    setFocus(indices) {
      focusSet = (indices || []).filter((k) => k >= 0 && k < regions.length);
      for (let i = 1; i < INFO_W; i++) info[i * 4 + 1] = 0;
      for (const k of focusSet) if (k + 1 < INFO_W) info[(k + 1) * 4 + 1] = 255;
      infoTex.needsUpdate = true;
      lines.setFocus(focusSet);
      if (!focusSet.length) uniforms.uFocus.value = 0;
    },
    // 府州易主：changes = { 府州下标: 新势力 id }
    // 换一套府州（开局、读档、换剧本）：编号图、疆界、题名一并重做
    // 进局、读档批量装载（一次收齐府州、京城、要府与聚落等第，只建 1 遍立体城郭与 1 遍林木，免原先四连重建；返回预编译 Promise）
    setWorld({ regions: next, capitals = [], important = [], settlements = null } = {}) {
      drawnSettlement = null;
      regions = (next && next.regions) || [];
      factions = (next && next.factions) || {};
      if (next && next.primary) primaryRe = primaryOf(next.primary);
      data.regions = regions;
      data.factions = factions;
      ids = idMap(regions);
      settleCenters();
      writeIds();
      regionTex.needsUpdate = true;
      uniforms.uHover.value = -1;
      uniforms.uSelected.value = -1;
      hoverKey = pickKey = '';
      pairs = null;
      colorMemo = { realm: new Map(), circuit: new Map() };
      focusSet = [];
      uniforms.uFocus.value = 0;
      lines.setRegions(regions, regionIndexAt);
      lines.setFocus([]);
      lines.setHover([]);
      lines.setPicked([]);
      applyPolitics();
      labels.setCapitals(Array.isArray(capitals) ? capitals : []);
      labels.setImportant(Array.isArray(important) ? important : []);
      labels.setData(labelData());
      settle = Array.isArray(settlements) && settlements.length === regions.length ? settlements : null;
      spotMemo.clear();
      ringMemo.clear();
      buildCities();
      buildTrees();
      drawnSettlement = settlementView(regions, labels, settle);
      return precompile();
    },
    precompile,
    setRegions(next) {
      drawnSettlement = null;
      regions = (next && next.regions) || [];
      factions = (next && next.factions) || {};
      if (next && next.primary) primaryRe = primaryOf(next.primary);
      data.regions = regions;
      data.factions = factions;
      ids = idMap(regions);
      settleCenters();
      writeIds();
      regionTex.needsUpdate = true;
      uniforms.uHover.value = -1;
      uniforms.uSelected.value = -1;
      hoverKey = pickKey = '';
      pairs = null;
      colorMemo = { realm: new Map(), circuit: new Map() };
      focusSet = [];
      uniforms.uFocus.value = 0;
      lines.setRegions(regions, regionIndexAt);
      lines.setFocus([]);
      lines.setHover([]);
      lines.setPicked([]);
      applyPolitics();
      labels.setCapitals([]);
      labels.setImportant([]);
      labels.setData(labelData());
      settle = null;
      spotMemo.clear();
      ringMemo.clear();
      buildCities();
      buildTrees();
      precompile();
    },
    setOwnership(changes) {
      for (const [i, fac] of Object.entries(changes)) if (regions[i]) regions[i].faction = fac;
      applyPolitics();
      labels.setData(labelData());
    },
    // 京城、要府（府州下标）：题名先占位、字大；城郭京城两重楼、要府大一号
    setCapitals(list) { drawnSettlement = null; labels.setCapitals(list); buildCities(); },
    // 聚落等第（府州下标对齐 regions，每项 { style, tier, ruined, markets, port, portBuilt, landmarks, village } 或 null）：城郭、市镇、港、地标、四郊村舍照它重画。
    // 给 null 或长短对不上就收回，照旧画
    setSettlements(list) {
      settle = Array.isArray(list) && list.length === regions.length ? list : null;
      const next = settlementView(regions, labels, settle);
      const work = settlementRedraw(drawnSettlement, next);
      drawnSettlement = null;
      if (work.cities) buildCities();
      if (work.trees) buildTrees();
      if (work.cities || work.trees) precompile();
      drawnSettlement = next;
    },
    setImportant(list) { drawnSettlement = null; labels.setImportant(list); buildCities(); },
    get labelsReady() { return labels.ready; },
    get labelStats() { return labels.stats; },
    get townStats() { return towns ? towns.stats : null; },          // 立体城郭：几座、多少面、几座正淡入淡出或换着份（低画质为 null）
    get seatsFitted() { return seatsFitted; },                       // 治所挨得太近、城郭（低画质为治所小图）让开过的：府州下标、名、挪了多远、缩到几成（0 为放不下、不画）
    get scatterStats() { return scatter ? scatter.stats : null; },   // 林木、村舍的立体版：几处、分几块、上一帧画了几处多少面、几处正换着、几处小图淡着（低画质为 null）
    get labelsPlaced() { return labels.placed; },
    // 舆图世界坐标落在屏幕上的位置（高度取地形）；第三项为真＝这点在镜头背后（或远过远截面），投出来的位置会翻到画面另一头，不可用
    worldToScreen(x, y) {
      tmp.set(x, heightAt(x, y) * uniforms.uRelief.value + 2, y).project(camera);
      return [(tmp.x * 0.5 + 0.5) * stage.size.w, (-tmp.y * 0.5 + 0.5) * stage.size.h, tmp.z > 1];
    },
    pickScreen(clientX, clientY) {
      const rect = stage.canvas.getBoundingClientRect();
      const id = pickAt(new THREE.Vector2((clientX - rect.left) / rect.width * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1));
      if (id <= 0) return null;
      const g = groupOf(id - 1, pickTier());
      return { index: id - 1, ...regions[id - 1], tier: g.tier, group: g };
    },
    heightAt,
    dispose() {
      stage.canvas.removeEventListener('pointermove', onMove);
      stage.canvas.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      controls.dispose();
      for (const t of [regionTex, infoTex, paletteTex, borderTex, layerTex, fillTex]) t.dispose();   // 地形场归渲染器共用，不在这里释放
      lines.dispose();
      painter.dispose();
      scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
      labels.dispose();
      if (cities) { cities.geometry.dispose(); cities.material.dispose(); }
      if (shootBlit) { shootBlit.geo.dispose(); shootBlit.mat.dispose(); shootBlit = null; }
    }
  };
  return mapView;
}
