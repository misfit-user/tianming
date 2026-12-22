#!/usr/bin/env node
// 纸纹（web/ui/kit/ornaments.js）要能平铺：铺开的两块相接处，浓淡得接得上，不然大张的纸面上看得出一格一格的方块。
// 实跑 installOrnaments，画布换成记账的一张：每一团淡斑记下圆心、半径、浓淡和当时的平移，再按点算叠出来的浓淡，
// 左边沿比右边沿、上边沿比下边沿。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-paper-grain] FAIL ' + msg);
  passed++;
}

const sheets = [];
function canvas() {
  const c = { width: 0, height: 0, blots: [], toDataURL: () => 'sheet-' + sheets.indexOf(c) };
  let dx = 0, dy = 0;
  const g = {
    setTransform: (_a, _b, _c, _d, e, f) => { dx = e; dy = f; },
    createRadialGradient: (x, y, _r0, _x1, _y1, rad) => ({ x, y, rad, a: 0, addColorStop(at, color) { if (at === 0) this.a = Number(/,([\d.e-]+)\)$/.exec(color)[1]); } }),
    fillRect() { if (g.fillStyle && g.fillStyle.rad) c.blots.push({ x: g.fillStyle.x + dx, y: g.fillStyle.y + dy, rad: g.fillStyle.rad, a: g.fillStyle.a }); }
  };
  c.getContext = () => new Proxy(g, { get: (o, k) => (k in o ? o[k] : () => ({ data: new Uint8ClampedArray(4), addColorStop() {} })), set: (o, k, v) => { o[k] = v; return true; } });
  sheets.push(c);
  return c;
}

(async () => {
  const props = new Map();
  globalThis.document = { createElement: canvas, documentElement: { style: { setProperty: (k, v) => props.set(k, v) } } };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-paper-grain-'));
  try {
    for (const f of ['kit/ornaments.js', 'core/rand.js']) {
      fs.mkdirSync(path.join(dir, path.dirname(f)), { recursive: true });
      fs.copyFileSync(path.join(WEB, 'ui', f), path.join(dir, f));
    }
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    (await import(pathToFileURL(path.join(dir, 'kit/ornaments.js')).href)).installOrnaments();
    const paper = sheets[Number(/sheet-(\d+)/.exec(props.get('--paper-grain'))[1])];
    check(paper.blots.length > 10 && paper.width === paper.height, '纸纹画出来了：' + paper.blots.length + ' 团');
    const at = (x, y) => paper.blots.reduce((sum, b) => sum + b.a * Math.max(0, 1 - Math.hypot(x - b.x, y - b.y) / b.rad), 0);
    let worst = 0;
    for (let i = 0; i <= paper.width; i += 4) worst = Math.max(worst, Math.abs(at(0, i) - at(paper.width, i)), Math.abs(at(i, 0) - at(i, paper.width)));
    check(worst < 1e-9, '相接处的浓淡接得上，最大差 ' + worst.toFixed(4));
    console.log('[smoke-newui-paper-grain] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().then(() => process.exit(0), (err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
