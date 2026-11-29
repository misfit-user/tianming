#!/usr/bin/env node
// 新界面舆图军旗（web/ui/screens/mapmarks.js）别类的旗同处撞上了往右让（dodgeX）：
// 同处两面的，后摆那面让一格；三面的依次让一格、两格；至多让两回。镜头一点点挪（屏上 x 一点点变），让几格始终不变，
// 不在一格、两格之间来回跳（原先挪一格后再比「近过一格」，正压门槛，看浮点舍入）。离一格的不算撞上；竖着挨得不近的、同类的不让（同类的并作一堆，不归这里）。
// 又（11-29 让国名）：旗各件的框（flagParts）、盖住国名单字几成（nameCover）、让与复原的两道门槛（yieldStep）——
// 兵数牌正压一个字的要让，小旗不挂牌的不算牌那一块，远处的字不算；盖的成数在门槛上下晃时只换一回，不一闪一闪。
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
    const { dodgeX, flagParts, nameCover, yieldStep, YIELD_ON, YIELD_OFF } = await import(pathToFileURL(path.join(dir, 'screens', 'mapmarks.js')).href);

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

    // 让国名：天下一档（远近比例 0.72）、1600×900 的根字号；旗杆脚落在 (500, 300)
    const R = 900 / 1080 * 16, far = { rem: R, s: 0.72 };
    const wide = (b) => b[2] - b[0];
    const t2 = flagParts(500, 300, { ...far, tier: 't2', plate: '二万四' });
    const plate = t2[2] || [0, 0, 0, 0];
    check(t2.length === 3 && plate[1] > 300 && Math.abs((plate[0] + plate[2]) / 2 - 500) < 1e-9, `中旗挂兵数牌：杆、旗面、牌三件，牌在杆脚下、左右对着旗杆（牌 ${plate.map((v) => v.toFixed(1)).join('、')}）`);
    check(flagParts(500, 300, { ...far, tier: 't2' }).length === 2, '不挂牌的（天下一档的小旗）只有杆与旗面两件');
    check(t2[0][1] < t2[1][1] && t2[1][3] < 300 && t2[1][0] > 500, `旗面在杆脚之上、杆的右手，杆顶比旗面高（杆 ${t2[0][1].toFixed(1)}、旗面 ${t2[1][1].toFixed(1)}～${t2[1][3].toFixed(1)}）`);
    check(wide(flagParts(500, 300, { ...far, tier: 't3' })[1]) > wide(t2[1]) && wide(t2[1]) > wide(flagParts(500, 300, { ...far, tier: 't1' })[1]), '旗面随三等由小到大');
    check(wide(flagParts(500, 300, { ...far, tier: 't2', stack: true })[1]) > wide(t2[1]), '叠旗的旗面连着旗影，宽些');
    check(flagParts(500, 300, { ...far, tier: 't2', badge: '三' }).length === 3, '旗角记部数的多一件');
    check(wide(flagParts(500, 300, { ...far, plate: '十二万五' })[2]) > wide(plate) && wide(plate) > wide(flagParts(500, 300, { ...far, plate: '二万' })[2]),
      '兵数牌随字数变宽');
    check(wide(flagParts(500, 300, { ...far, plate: '1.8万' })[2]) < wide(flagParts(500, 300, { ...far, plate: '一万八' })[2]), '阿拉伯数字的牌比汉字的窄');

    // 一个国名单字（40 像素见方）正在杆脚下：中旗的兵数牌压住它四成多，要让；同一处的小旗不挂牌，只杆脚碰着一线，不让
    const under = [480, 300, 520, 340];
    const cov = nameCover(t2, [under]);
    check(cov >= YIELD_ON && cov < 0.6, `兵数牌正压一个字：盖住 ${(cov * 100).toFixed(0)}%，过两成要让`);
    check(nameCover(flagParts(500, 300, { ...far, tier: 't1' }), [under]) < YIELD_OFF, '小旗不挂牌：杆脚下那个字不算被盖');
    // 字在旗面那一块：旗面盖住它
    const cloth = t2[1], onCloth = [cloth[0] + 1, cloth[1] + 1, cloth[2] - 1, cloth[3] - 1];
    check(nameCover(t2, [onCloth]) > 0.9, '旗面整个罩住的字：盖住九成以上');
    check(nameCover(t2, [[900, 600, 940, 640]]) === 0 && nameCover(t2, []) === 0, '远处的字、没有字：不盖');
    check(nameCover(t2, [[900, 600, 940, 640], under]) === cov && nameCover(t2, [under, [900, 600, 940, 640]]) === cov, '几个字里取盖得最多的那个（先后不论）');
    check(nameCover(t2, [[480, 300, 480, 340]]) === 0, '零宽的框不算（不除以零）');
    // 杆与旗面之间的空处不算：字落在杆脚上方、旗面底下那一截（杆右手）
    const gap = [500 + 0.3 * R, cloth[3] + 1, cloth[2], 299];        // 杆宽三分之一 rem 上下，杆右手外起
    check(nameCover(t2, [gap]) === 0, '杆与旗面之间的空处不算盖');

    // 两道门槛：过两成才让，退到一成二以下才复原
    check(!yieldStep(false, YIELD_ON - 0.01) && yieldStep(false, YIELD_ON), '没让的：过两成才让');
    check(yieldStep(true, YIELD_OFF + 0.01) && !yieldStep(true, YIELD_OFF - 0.01), '让着的：退到一成二以下才复原');
    // 镜头挪着：盖的成数在两成上下晃三分，只换一回；只一道门槛的话来回换几百回
    let yielded = false, flips = 0, naive = 0, prevNaive = false;
    for (let i = 0; i < 2000; i++) {
      const c = YIELD_ON + 0.03 * Math.sin(i * 0.7);
      const next = yieldStep(yielded, c);
      if (next !== yielded) flips++;
      yielded = next;
      const n = c >= YIELD_ON;
      if (n !== prevNaive) naive++;
      prevNaive = n;
    }
    check(flips === 1 && naive > 100, `盖的成数在两成上下晃：让与不让只换 ${flips} 回（只一道门槛的话换 ${naive} 回）`);
    console.log(`[smoke-newui-mapmarks] PASS ${passed} 项`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
