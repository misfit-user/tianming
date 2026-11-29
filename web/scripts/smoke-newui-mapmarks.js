#!/usr/bin/env node
// 新界面舆图军旗（web/ui/screens/mapmarks.js）别类的旗同处撞上了往右让（dodgeX）：
// 同处两面的，后摆那面让一格；三面的依次让一格、两格；至多让两回。镜头一点点挪（屏上 x 一点点变），让几格始终不变，
// 不在一格、两格之间来回跳（原先挪一格后再比「近过一格」，正压门槛，看浮点舍入）。离一格的不算撞上；竖着挨得不近的、同类的不让（同类的并作一堆，不归这里）。
// 模块是 ES 模块：拷进临时目录（目录标成 ES 模块），照仓里的相对位置摆；界面器物（kit）一载入就要 window，用桩（这里只用到 tiao）。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-mapmarks] FAIL ' + msg);
  passed++;
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-mapmarks-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    for (const f of ['screens/mapmarks.js', 'core/dom.js', 'core/numerals.js', 'scene/map/politics.js', 'scene/map/looks.js']) {
      fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
      fs.copyFileSync(path.join(WEB, 'ui', f), path.join(dir, f));
    }
    fs.mkdirSync(path.join(dir, 'kit'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'kit', 'index.js'), 'export const tiao = () => {};\n');
    const { dodgeX } = await import(pathToFileURL(path.join(dir, 'screens', 'mapmarks.js')).href);

    // 与舆图每帧取的同一个算法：让开大半面兵数牌宽（4 rem × 远近比例 × 0.75），竖着挨得近过旗杆连牌高的六成算撞上。
    // 根字号取 16 与 1600×900 时的 13.33，远近比例取 1、0.85、0.72；屏上 x 从 150 一点点挪到快 300（跨过 256，浮点的末位换一档）
    const gaps = (got, sx, step) => [...new Set(got.map((x, i) => Math.round((x - sx[i]) / step)))].sort().join('、');
    for (const rem of [16, 900 / 1080 * 16]) {
      for (const s of [1, 0.85, 0.72]) {
        const step = 4 * rem * s * 0.75, rise = 4.3 * rem * s * 0.6, sy = 68.1;
        const sx = Array.from({ length: 40000 }, (_, i) => 150 + i * 0.00371);
        const tag = `根字号 ${rem.toFixed(2)}、比例 ${s}`;
        const two = sx.map((x) => dodgeX([{ kind: 'army', sx: x, sy }], 'foe:郑', x, sy, step, rise));
        check(two.every((x, i) => Math.abs(x - sx[i] - step) < 1e-6), `同处两面旗（${tag}）：镜头怎么挪，后摆那面都只让一格（让过 ${gaps(two, sx, step)} 格）`);
        const three = sx.map((x, i) => dodgeX([{ kind: 'army', sx: x, sy }, { kind: 'foe:郑', sx: two[i], sy }], 'foe:荷', x, sy, step, rise));
        check(three.every((x, i) => Math.abs(x - sx[i] - 2 * step) < 1e-6), `同处三面旗（${tag}）：第三面让两格（让过 ${gaps(three, sx, step)} 格）`);
        const four = sx.map((x, i) => dodgeX([{ kind: 'army', sx: x, sy }, { kind: 'foe:郑', sx: two[i], sy }, { kind: 'foe:荷', sx: three[i], sy }], 'rebel', x, sy, step, rise));
        check(four.every((x, i) => Math.abs(x - sx[i] - 2 * step) < 1e-6), `同处四面旗（${tag}）：第四面也至多让两格（让过 ${gaps(four, sx, step)} 格）`);
      }
    }

    const step = 40, rise = 32, own = [{ kind: 'army', sx: 300, sy: 100 }];
    check(dodgeX([], 'foe:郑', 300, 100, step, rise) === 300, '没有先摆的旗：不让');
    check(dodgeX(own, 'foe:郑', 300 + step, 100, step, rise) === 300 + step && dodgeX(own, 'foe:郑', 300 - step, 100, step, rise) === 300 - step, '左右离一格的不算撞上');
    check(dodgeX(own, 'foe:郑', 320, 100, step, rise) === 320 + step, '偏右半格的：让一格（让到离先摆那面一格半）');
    check(dodgeX(own, 'foe:郑', 290, 100, step, rise) === 290 + 2 * step, '偏左一点的：让一格还近，再让一格');
    check(dodgeX(own, 'foe:郑', 300, 100 + rise, step, rise) === 300 && dodgeX(own, 'foe:郑', 300, 100 - rise + 1, step, rise) === 300 + step, '竖着离旗杆连牌高六成的不让，近过的让');
    check(dodgeX(own, 'army', 300, 100, step, rise) === 300, '同类的不让（同类的并作一堆，不归这里）');
    console.log(`[smoke-newui-mapmarks] PASS ${passed} 项`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
