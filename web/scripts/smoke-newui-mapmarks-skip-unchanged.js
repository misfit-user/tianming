#!/usr/bin/env node
'use strict';
// 新前端舆图标记（web/ui/screens/mapmarks.js）逐帧去重：
//   ① 镜头位姿、视口、字号与数据均未变化时，整帧跳过：0 次 worldToScreen、0 次 --mk-s/transform/visibility/d 写入；
//   ② 仅平移（target 动、dist 不变）时，更新旗位与行军线，不重写父层 --mk-s（免触发整棵旗子树样式重算）；
//   ③ 缩放（dist 变化）时，更新 --mk-s 一次；
//   ④ refresh() / preview() 调用后失效缓存，下一帧重新投影落位；
//   ⑤ 窗口变了：舞台的尺寸比窗口晚一帧跟上，跟上以后诸旗要重摆（原先认窗口的尺寸，旗停在旧处，镜头不动就不归位）；
//   ⑥ 提纲上指着一支军（point）：圈出它那面旗；诸旗重画、并进邻近一面，圈都跟得上。
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const UI = path.resolve(__dirname, '../ui');
let passed = 0;
function ok(cond, msg) { if (!cond) throw new Error('[smoke-newui-mapmarks-skip-unchanged] FAIL ' + msg); passed++; }

class FakeNode {}

function makeEl(tag, ns) {
  const classes = new Set();
  const attrs = new Map();
  const styleProps = new Map();
  const stats = { setProp: 0, setPropNames: [], setAttr: 0, setTransform: 0, setVis: 0, setZ: 0 };
  const el = Object.assign(new FakeNode(), {
    nodeType: 1,
    tagName: String(tag || 'div').toUpperCase(),
    ns: ns || null,
    children: [],
    dataset: {},
    hidden: false,
    _text: '',
    get textContent() { return this._text; },
    set textContent(v) { this._text = String(v ?? ''); },
    set innerHTML(_v) {},
    classList: {
      add(...cs) { cs.forEach((c) => classes.add(c)); },
      remove(...cs) { cs.forEach((c) => classes.delete(c)); },
      toggle(c, force) { const on = force === undefined ? !classes.has(c) : !!force; if (on) classes.add(c); else classes.delete(c); return on; },
      contains(c) { return classes.has(c); }
    },
    setAttribute(k, v) { stats.setAttr++; attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    append(...nodes) { for (const n of nodes) if (n && typeof n === 'object') { n.parentNode = el; el.children.push(n); } },
    replaceChildren(...nodes) { el.children = []; el.append(...nodes); },
    remove() { if (el.parentNode) el.parentNode.children = el.parentNode.children.filter((x) => x !== el); },
    querySelectorAll(sel) {
      const out = [];
      const cls = sel.startsWith('.') ? sel.slice(1) : null;
      const walk = (n) => { for (const c of n.children || []) { if (cls && (c.getAttribute('class') || '').split(/\s+/).includes(cls)) out.push(c); walk(c); } };
      walk(el);
      return out;
    },
    addEventListener() {},
    removeEventListener() {},
    _stats: stats,
    style: {
      _transform: '',
      _visibility: '',
      _zIndex: '',
      get transform() { return this._transform; },
      set transform(v) { stats.setTransform++; this._transform = String(v); },
      get visibility() { return this._visibility; },
      set visibility(v) { stats.setVis++; this._visibility = String(v); },
      get zIndex() { return this._zIndex; },
      set zIndex(v) { stats.setZ++; this._zIndex = String(v); },
      setProperty(k, v) { stats.setProp++; stats.setPropNames.push(k); styleProps.set(k, String(v)); },
      getPropertyValue(k) { return styleProps.get(k) || ''; }
    }
  });
  return el;
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-mapmarks-skip-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    for (const rel of ['screens/mapmarks.js', 'screens/mojian.js', 'kit/components/jing.js', 'core/dom.js', 'core/rand.js', 'core/numerals.js', 'scene/map/politics.js', 'scene/map/looks.js']) {
      const dst = path.join(dir, rel);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(path.join(UI, rel), dst);
    }
    fs.writeFileSync(path.join(dir, 'kit/index.js'), "export const tiao = (el) => el;\nexport { jing, menOn, tierOf } from './components/jing.js';\n");

    globalThis.Node = FakeNode;
    globalThis.document = {
      documentElement: makeEl('html'),
      createElement: (tag) => makeEl(tag),
      createElementNS: (ns, tag) => makeEl(tag, ns),
      createTextNode: (t) => Object.assign(new FakeNode(), { nodeType: 3, textContent: String(t) })
    };
    globalThis.window = globalThis;
    globalThis.innerWidth = 1536;
    globalThis.innerHeight = 864;
    globalThis.getComputedStyle = () => ({ fontSize: '16px' });
    globalThis.addEventListener = () => {};

    const { createMapMarks } = await import(pathToFileURL(path.join(dir, 'screens/mapmarks.js')).href);
    const layer = makeEl('div');
    let frameCb = null;
    let projections = 0;
    const poseState = { target: [500, 0, 400], dist: 1500, polar: 0.7, az: 0 };
    const size = { w: 1536, h: 864 };
    const map = {
      tier: 'realm',
      size,
      relief: 1,
      uniforms: { uRelief: { value: 1 } },
      labelStats: { rev: 1 },
      labelsPlaced: [],
      pose: () => ({ target: poseState.target.slice(), dist: poseState.dist, polar: poseState.polar, az: poseState.az }),
      worldToScreen: (x, y) => { projections++; return [x - poseState.target[0] + 600 * size.w / 1536, y - poseState.target[2] + 400 * size.h / 864, false]; },
      onFrame: (fn) => { frameCb = fn; },
      realmColorOf: () => '#9e382e'
    };
    const rA = { id: 'rA', name: '应天', center: [520, 420] };
    const rB = { id: 'rB', name: '汴京', center: [620, 360] };
    const game = {
      army: {
        roster: () => ({ groups: [{ rows: [{ key: 'a1', name: '御营中军', soldiers: 12000, surname: '岳', location: '应天', site: { ids: ['rA'], exact: true }, march: { to: '汴京', toIds: ['rB'] } }] }] }),
        foreign: () => [],
        rebels: () => [],
        battles: () => ({ active: [] })
      }
    };

    let placed = (ids) => (ids[0] === 'rA' ? rA : ids[0] === 'rB' ? rB : null);
    const mm = createMapMarks({
      layer, map, game,
      isLive: () => true,
      placeOf: (n) => (n === '应天' ? rA : n === '汴京' ? rB : null),
      regionOf: (ids) => placed(ids),
      knows: () => 'exact',
      sightOfFoes: null,
      onArmy: () => {}, onFoe: () => {}, onRebels: () => {}
    });
    mm.refresh();
    ok(typeof frameCb === 'function', 'registered onFrame callback');
    const pinEl = layer.children[1].children[0];
    const routeEl = layer.children[0].children[0].children[0];      // 头一道行军线的墨形
    const own = pinEl._stats.setProp;      // 立旌时写的（斜向去处），不是逐帧写的

    // ① 首帧：正常写 --mk-s、投影、transform、zIndex、d（不写旗上 CSS 变量 --mk-z）
    frameCb();
    ok(layer._stats.setProp === 1 && layer._stats.setPropNames[0] === '--mk-s', '首帧写入一次 --mk-s');
    ok(projections > 0 && pinEl._stats.setTransform === 1 && pinEl._stats.setZ === 1 && pinEl._stats.setProp === own && routeEl._stats.setAttr >= 1, '首帧落位旗与行军线且直写 zIndex 不写自定义属性');
    ok(!pinEl.classList.contains('mk-off'), '屏内旗不带 mk-off');

    // ② 空闲第二帧：一切未变，整帧跳过
    projections = 0;
    const p1 = layer._stats.setProp, t1 = pinEl._stats.setTransform, v1 = pinEl._stats.setVis, z1 = pinEl._stats.setZ, a1 = routeEl._stats.setAttr;
    frameCb();
    ok(projections === 0, '空闲帧不做 worldToScreen 投影');
    ok(layer._stats.setProp === p1 && pinEl._stats.setTransform === t1 && pinEl._stats.setVis === v1 && pinEl._stats.setZ === z1 && routeEl._stats.setAttr === a1, '空闲帧零样式与属性写入');

    // ③ 平移帧（target 动、dist 不变）：更新旗位与行军线，但绝不重写 --mk-s
    poseState.target[0] += 30;
    frameCb();
    ok(projections > 0, '平移帧重新投影');
    ok(layer._stats.setProp === p1, '平移帧 dist 未变时不重写父层 --mk-s');
    ok(pinEl._stats.setTransform === t1 + 1, '平移帧更新旗 transform');
    ok(routeEl._stats.setAttr === a1 + 1, '平移帧更新行军线 d');

    // ④ 缩放帧（dist 变化）：更新 --mk-s 一次
    poseState.dist = 800;
    frameCb();
    ok(layer._stats.setProp === p1 + 1, '缩放帧 dist 改变后写入一次 --mk-s');

    // ⑤ 移出视口：加 mk-off（暂停摆动动画）并隐藏；移回视口后恢复
    poseState.target[0] = 5000;
    frameCb();
    ok(pinEl.style.visibility === 'hidden' && pinEl.classList.contains('mk-off'), '移出视口时隐藏并挂 mk-off 暂停动画');
    poseState.target[0] = 500;
    frameCb();
    ok(pinEl.style.visibility === '' && !pinEl.classList.contains('mk-off'), '移回视口后恢复可见并去掉 mk-off');

    // ⑥ refresh() 使缓存失效，即使位姿不动也会重新落位
    projections = 0;
    mm.refresh();
    frameCb();
    ok(projections > 0, 'refresh 后下一帧重新投影落位');
    const routeNow = layer.children[0].children[0].children[0], drawn = routeNow._stats.setAttr;
    mm.preview([]);
    frameCb();
    ok(routeNow._stats.setAttr === drawn, '重算了但形没变的行军线不重写');

    // ⑦ 窗口变小：这一帧窗口已是新尺寸、舞台还是旧的；下一帧舞台跟上，镜头没动，旗也要挪到新处
    const pin = layer.children[1].children[0];
    globalThis.innerWidth = 1024;
    frameCb();
    size.w = 1024;
    frameCb();
    ok(pin.style.transform.startsWith(`translate(${(520 - 500 + 600 * 1024 / 1536).toFixed(1)}px`), `窗口变小以后旗跟着归位（落在 ${pin.style.transform}）`);

    // ⑧ 提纲上指着一支军：拱州厢军挨着应天那面旗，先并在里头；后来驻地挪远了，各立各的
    const rC = { id: 'rC', name: '拱州', center: [528, 424] }, rows = [...game.army.roster().groups[0].rows, { key: 'a2', name: '拱州厢军', soldiers: 900, surname: '赵', location: '拱州', site: { ids: ['rC'], exact: true } }];
    game.army.roster = () => ({ groups: [{ rows }] });
    const ringed = () => layer.children[1].children.filter((el) => el.classList.contains('zhi')).map((el) => el.getAttribute('aria-label')).join();
    ok(mm.spot('a2') === null, '没立旗的，问不出在哪');
    const regions = { rA, rB, rC };
    placed = (ids) => regions[ids[0]] || null;
    mm.refresh();
    frameCb();
    ok(String(mm.spot('a2')) === '528,424', '问得出那支军的旗立在哪');
    mm.point('a2');
    ok(ringed() === '应天驻军', '并进邻近一面里的，圈那一面：' + ringed());
    rC.center = [700, 300];
    mm.refresh();
    frameCb();
    ok(ringed() === '拱州驻军', '重画以后各立各的，圈跟到它自己那面：' + ringed());
    poseState.target[0] += 5000;
    frameCb();
    ok(ringed() === '', '出了屏的不圈');
    poseState.target[0] -= 5000;
    frameCb();
    mm.point('a1');
    ok(ringed() === '应天驻军', '回到屏里又指别的一支：只圈那一支');
    mm.point('');
    ok(ringed() === '', '不指了就撤');

    // ⑨ 落座：诸军的旗自西向东一面面插下
    rC.center = [300, 300];
    mm.refresh();
    const planted = [];
    for (const el of layer.children[1].children) el.children[0].animate = (_frames, o) => planted.push([el.getAttribute('aria-label'), o.delay]);
    mm.plant();
    planted.sort((a, b) => a[1] - b[1]);
    ok(planted.map((x) => x[0]).join() === '拱州驻军,应天驻军' && planted[0][1] < planted[1][1], '靠西的先插：' + planted.join(' '));

    console.log(JSON.stringify({ suite: 'newui-mapmarks-skip-unchanged', passed }));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
